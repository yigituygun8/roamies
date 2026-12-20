import type { PlaceCategory } from '@/types/place';

import { fetchCityPhoto, fetchPlacePhoto } from '@/lib/media';

export interface DestinationSuggestion {
  label: string;
  city: string;
  country: string | null;
  lat: number | null;
  lng: number | null;
  imageUrl?: string | null;
  imageCredit?: string | null;
}

export interface PlaceSuggestion {
  placeId: string;
  name: string;
  subtitle: string;
  category: PlaceCategory;
  lat: number;
  lng: number;
  wikidataId?: string | null;
  imageUrl?: string | null;
  imageCredit?: string | null;
}

interface PhotonProperties {
  name?: string;
  city?: string;
  state?: string;
  country?: string;
  street?: string;
  district?: string;
  osm_type?: string;
  osm_id?: number | string;
  osm_key?: string;
  osm_value?: string;
  wikidata?: string;
}

interface PhotonFeature {
  geometry?: {
    coordinates?: [number, number];
  };
  properties?: PhotonProperties;
}

interface NominatimPlace {
  display_name: string;
  lat?: string;
  lon?: string;
  class?: string;
  type?: string;
  addresstype?: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    state?: string;
    country?: string;
  };
  extratags?: {
    wikidata?: string;
    wikipedia?: string;
  };
}

const ALLOWED_DEST_TYPES = new Set([
  'country',
  'state',
  'region',
  'province',
  'county',
  'city',
  'town',
  'village',
  'municipality',
  'hamlet',
]);

function isAllowedPhotonDestination(props: PhotonProperties): boolean {
  const osmValue = props.osm_value ?? '';
  const osmKey = props.osm_key ?? '';

  if (!ALLOWED_DEST_TYPES.has(osmValue)) return false;
  if (osmKey && osmKey !== 'place' && osmKey !== 'boundary') return false;

  return Boolean(props.name);
}

function formatPhotonDestinationLabel(props: PhotonProperties): string {
  const parts: string[] = [];
  if (props.name) parts.push(props.name);
  if (props.state && props.state !== props.name) parts.push(props.state);
  if (props.country && props.country !== props.name) parts.push(props.country);
  return parts.join(', ');
}

function isAllowedNominatimDestination(item: NominatimPlace): boolean {
  const kind = item.addresstype ?? item.type ?? '';
  if (!ALLOWED_DEST_TYPES.has(kind)) return false;
  if (item.class && item.class !== 'place' && item.class !== 'boundary') return false;
  return true;
}

export function mapOsmToPlaceCategory(osmKey?: string, osmValue?: string): PlaceCategory {
  const key = (osmKey ?? '').toLowerCase();
  const value = (osmValue ?? '').toLowerCase();

  if (value === 'museum' || value === 'gallery' || value === 'arts_centre') {
    return 'museum';
  }
  if (
    value === 'viewpoint' ||
    value === 'observation_tower' ||
    value === 'peak' ||
    value === 'lookout'
  ) {
    return 'viewpoint';
  }
  if (
    key === 'amenity' &&
    ['restaurant', 'cafe', 'bar', 'pub', 'biergarten', 'bakery', 'food_court', 'ice_cream', 'marketplace'].includes(
      value,
    )
  ) {
    return 'food';
  }
  if (value === 'marketplace' || value === 'bakery') {
    return 'food';
  }
  if (
    key === 'leisure' ||
    value === 'park' ||
    value === 'garden' ||
    value === 'nature_reserve' ||
    value === 'botanical_garden'
  ) {
    return 'park';
  }
  if (
    key === 'historic' ||
    value === 'monument' ||
    value === 'memorial' ||
    value === 'castle' ||
    value === 'palace' ||
    value === 'cathedral' ||
    value === 'church' ||
    value === 'ruins' ||
    value === 'attraction' ||
    value === 'tower'
  ) {
    return 'landmark';
  }
  if (key === 'tourism') {
    return value === 'viewpoint' ? 'viewpoint' : 'landmark';
  }
  return 'activity';
}

function buildPlaceId(props: PhotonProperties, fallbackName: string): string {
  if (props.osm_type && props.osm_id !== undefined && props.osm_id !== null) {
    return `osm-${String(props.osm_type).toLowerCase()}-${String(props.osm_id)}`;
  }
  const slug = fallbackName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 40);
  return `place-${slug || Date.now()}`;
}

async function hydrateDestinationPhotos(
  results: DestinationSuggestion[],
  signal?: AbortSignal,
): Promise<DestinationSuggestion[]> {
  return Promise.all(
    results.map(async (item) => {
      try {
        const photo = await fetchCityPhoto(item.city, item.country, signal);
        return photo
          ? { ...item, imageUrl: photo.imageUrl, imageCredit: photo.imageCredit }
          : { ...item, imageUrl: null, imageCredit: null };
      } catch {
        return { ...item, imageUrl: null, imageCredit: null };
      }
    }),
  );
}

/**
 * Searches destinations (countries, regions, cities, towns) via Photon with
 * automatic Nominatim fallback, returning English labels when available.
 */
export async function searchDestinations(
  query: string,
  signal?: AbortSignal,
): Promise<DestinationSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const photonRes = await fetch(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&lang=en&limit=15`,
    {
      signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Roamies/1.0',
      },
    },
  );

  if (photonRes.ok) {
    const data = await photonRes.json();
    if (Array.isArray(data?.features)) {
      const seen = new Set<string>();
      const results: DestinationSuggestion[] = [];

      for (const feature of data.features as PhotonFeature[]) {
        const props = feature.properties;
        if (!props || !isAllowedPhotonDestination(props)) continue;

        const label = formatPhotonDestinationLabel(props);
        if (!label || seen.has(label)) continue;
        seen.add(label);

        const coords = feature.geometry?.coordinates;
        results.push({
          label,
          city: props.name ?? label.split(',')[0].trim(),
          country: props.country ?? null,
          lat: Array.isArray(coords) && typeof coords[1] === 'number' ? coords[1] : null,
          lng: Array.isArray(coords) && typeof coords[0] === 'number' ? coords[0] : null,
          imageUrl: null,
          imageCredit: null,
        });

        if (results.length >= 6) break;
      }

      if (results.length > 0) return hydrateDestinationPhotos(results, signal);
    }
  }

  const nomRes = await fetch(
    `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
      trimmed,
    )}&limit=20&addressdetails=1&extratags=1`,
    {
      signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Roamies/1.0',
        'Accept-Language': 'en',
      },
    },
  );

  if (nomRes.ok) {
    const nomData: NominatimPlace[] = await nomRes.json();
    if (Array.isArray(nomData)) {
      const mapped: DestinationSuggestion[] = nomData
        .filter(isAllowedNominatimDestination)
        .slice(0, 6)
        .map((item) => {
          const parts = item.display_name.split(',').map((p) => p.trim()).filter(Boolean);
          const latNum = item.lat ? Number(item.lat) : NaN;
          const lngNum = item.lon ? Number(item.lon) : NaN;
          return {
            label: item.display_name,
            city:
              item.address?.city ??
              item.address?.town ??
              item.address?.village ??
              parts[0] ??
              trimmed,
            country: item.address?.country ?? (parts.length > 1 ? parts[parts.length - 1] : null),
            lat: Number.isFinite(latNum) ? latNum : null,
            lng: Number.isFinite(lngNum) ? lngNum : null,
            imageUrl: null,
            imageCredit: null,
          };
        });

      return hydrateDestinationPhotos(mapped, signal);
    }
  }

  return [];
}

/**
 * Searches real POIs/places inside or near a destination city via Photon.
 */
export async function searchCityPlaces(params: {
  query: string;
  city?: string | null;
  coords?: { lat: number; lng: number } | null;
  signal?: AbortSignal;
}): Promise<PlaceSuggestion[]> {
  const trimmed = params.query.trim();
  if (trimmed.length < 2) return [];

  const cityPart = params.city?.trim();
  const fullQuery =
    cityPart && !trimmed.toLowerCase().includes(cityPart.toLowerCase())
      ? `${trimmed} ${cityPart}`
      : trimmed;

  const coordParams =
    params.coords && Number.isFinite(params.coords.lat) && Number.isFinite(params.coords.lng)
      ? `&lat=${encodeURIComponent(String(params.coords.lat))}&lon=${encodeURIComponent(String(params.coords.lng))}`
      : '';

  const res = await fetch(
    `https://photon.komoot.io/api/?q=${encodeURIComponent(fullQuery)}&lang=en&limit=12${coordParams}`,
    {
      signal: params.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Roamies/1.0',
      },
    },
  );

  if (!res.ok) return [];
  const data = await res.json();
  if (!Array.isArray(data?.features)) return [];

  const seen = new Set<string>();
  const results: PlaceSuggestion[] = [];

  for (const feature of data.features as PhotonFeature[]) {
    const props = feature.properties;
    const coords = feature.geometry?.coordinates;
    if (!props?.name || !Array.isArray(coords) || coords.length < 2) continue;

    // Skip macro administrative entries so actual venues/landmarks surface cleanly.
    const osmValue = (props.osm_value ?? '').toLowerCase();
    if (['country', 'state', 'region', 'province', 'county', 'city', 'town'].includes(osmValue)) {
      continue;
    }

    const subtitleParts = [props.street, props.district, props.city, props.country].filter(
      (part): part is string => Boolean(part && part !== props.name),
    );
    const subtitle = subtitleParts.slice(0, 2).join(', ');
    const dedupeKey = `${props.name.toLowerCase()}::${subtitle.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const rawWikidata = props.wikidata;
    const wikidataId =
      typeof rawWikidata === 'string' && /^Q\d+$/i.test(rawWikidata.trim())
        ? rawWikidata.trim().toUpperCase()
        : null;

    results.push({
      placeId: buildPlaceId(props, props.name),
      name: props.name,
      subtitle,
      category: mapOsmToPlaceCategory(props.osm_key, props.osm_value),
      lat: coords[1],
      lng: coords[0],
      wikidataId,
      imageUrl: null,
      imageCredit: null,
    });

    if (results.length >= 6) break;
  }

  return Promise.all(
    results.map(async (item) => {
      try {
        const photo = await fetchPlacePhoto(
          item.name,
          params.city,
          item.wikidataId,
          params.signal,
        );
        return photo
          ? { ...item, imageUrl: photo.imageUrl, imageCredit: photo.imageCredit }
          : item;
      } catch {
        return item;
      }
    }),
  );
}