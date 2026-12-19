import { supabase } from '@/lib/supabase';

export interface MediaPhotoResult {
  imageUrl: string;
  imageCredit: string;
}

interface WikipediaSummaryResponse {
  thumbnail?: { source?: string };
  originalimage?: { source?: string };
}

interface WikidataEntityResponse {
  entities?: Record<
    string,
    {
      sitelinks?: {
        enwiki?: { title?: string };
      };
      claims?: {
        P18?: {
          mainsnak?: {
            datavalue?: {
              value?: string;
            };
          };
        }[];
      };
    }
  >;
}

const photoCache = new Map<string, MediaPhotoResult | null>();

function toCommonsFileUrl(fileName: string): string {
  const normalized = fileName.trim().replace(/\s+/g, '_');
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(normalized)}`;
}

async function fetchWikipediaSummaryPhoto(
  title: string,
  signal?: AbortSignal,
): Promise<MediaPhotoResult | null> {
  const cleaned = title.trim();
  if (!cleaned) return null;

  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(cleaned)}`;
  const res = await fetch(url, {
    signal,
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Roamies/1.0',
    },
  });

  if (!res.ok) return null;
  const data = (await res.json()) as WikipediaSummaryResponse;
  const imageUrl = data.originalimage?.source ?? data.thumbnail?.source ?? null;
  if (!imageUrl) return null;

  return {
    imageUrl,
    imageCredit: 'Wikimedia Commons',
  };
}

async function fetchWikidataPhoto(
  wikidataId: string,
  signal?: AbortSignal,
): Promise<MediaPhotoResult | null> {
  const qid = wikidataId.trim().toUpperCase();
  if (!/^Q\d+$/.test(qid)) return null;

  const url = `https://www.wikidata.org/wiki/Special:EntityData/${encodeURIComponent(qid)}.json`;
  const res = await fetch(url, {
    signal,
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Roamies/1.0',
    },
  });

  if (!res.ok) return null;
  const data = (await res.json()) as WikidataEntityResponse;
  const entity = data.entities?.[qid];
  if (!entity) return null;

  const enTitle = entity.sitelinks?.enwiki?.title;
  if (enTitle) {
    const wikiPhoto = await fetchWikipediaSummaryPhoto(enTitle, signal);
    if (wikiPhoto) return wikiPhoto;
  }

  const commonsFile = entity.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
  if (commonsFile) {
    return {
      imageUrl: toCommonsFileUrl(commonsFile),
      imageCredit: 'Wikimedia Commons',
    };
  }

  return null;
}

/**
 * Fetches a default city photo from Wikipedia/Wikimedia Commons with no API key.
 */
export async function fetchCityPhoto(
  city: string,
  country?: string | null,
  signal?: AbortSignal,
): Promise<MediaPhotoResult | null> {
  const cleanedCity = city.trim();
  if (!cleanedCity) return null;

  const cacheKey = `city:${cleanedCity.toLowerCase()}:${(country ?? '').trim().toLowerCase()}`;
  if (photoCache.has(cacheKey)) {
    return photoCache.get(cacheKey) ?? null;
  }

  try {
    const candidates = country
      ? [`${cleanedCity}, ${country.trim()}`, cleanedCity]
      : [cleanedCity];

    for (const candidate of candidates) {
      const photo = await fetchWikipediaSummaryPhoto(candidate, signal);
      if (photo) {
        photoCache.set(cacheKey, photo);
        return photo;
      }
    }

    photoCache.set(cacheKey, null);
    return null;
  } catch {
    return null;
  }
}

/**
 * Fetches a default activity/place photo via Wikidata Q-ID or Wikipedia summary.
 */
export async function fetchPlacePhoto(
  name: string,
  city?: string | null,
  wikidataId?: string | null,
  signal?: AbortSignal,
): Promise<MediaPhotoResult | null> {
  const cleanedName = name.trim();
  if (!cleanedName && !wikidataId) return null;

  const cacheKey = `place:${(wikidataId ?? '').trim().toUpperCase()}:${cleanedName.toLowerCase()}:${(city ?? '').trim().toLowerCase()}`;
  if (photoCache.has(cacheKey)) {
    return photoCache.get(cacheKey) ?? null;
  }

  try {
    if (wikidataId) {
      const byWikidata = await fetchWikidataPhoto(wikidataId, signal);
      if (byWikidata) {
        photoCache.set(cacheKey, byWikidata);
        return byWikidata;
      }
    }

    const candidates = city
      ? [`${cleanedName}, ${city.trim()}`, cleanedName]
      : [cleanedName];

    for (const candidate of candidates) {
      const photo = await fetchWikipediaSummaryPhoto(candidate, signal);
      if (photo) {
        photoCache.set(cacheKey, photo);
        return photo;
      }
    }

    photoCache.set(cacheKey, null);
    return null;
  } catch {
    return null;
  }
}

/**
 * Uploads a custom trip cover image to Supabase Storage bucket 'trip-covers'
 * under `{tripId}/cover_<timestamp>.<ext>` and returns its public URL.
 */
export async function uploadTripCover(
  tripId: string,
  localUri: string,
  base64: string,
): Promise<{ coverPath: string; coverUrl: string }> {
  const extension = localUri.split('.').pop()?.toLowerCase() || 'jpg';
  const normalizedExt = extension === 'jpeg' ? 'jpg' : extension;
  const coverPath = `${tripId}/cover_${Date.now()}.${normalizedExt}`;

  const binaryData = atob(base64);
  const bytes = new Uint8Array(binaryData.length);
  for (let index = 0; index < binaryData.length; index += 1) {
    bytes[index] = binaryData.charCodeAt(index);
  }

  const { error: uploadError } = await supabase.storage
    .from('trip-covers')
    .upload(coverPath, bytes, {
      contentType: normalizedExt === 'png' ? 'image/png' : 'image/jpeg',
      upsert: true,
    });

  if (uploadError) throw uploadError;

  const { data } = supabase.storage.from('trip-covers').getPublicUrl(coverPath);
  if (!data?.publicUrl) {
    throw new Error('Could not resolve the uploaded trip cover URL.');
  }

  return { coverPath, coverUrl: data.publicUrl };
}