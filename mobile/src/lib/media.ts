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

interface WikidataSearchResponse {
  search?: {
    id?: string;
  }[];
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

async function searchWikidataEntityId(
  query: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const cleaned = query.trim();
  if (!cleaned) return null;

  const url = `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(
    cleaned,
  )}&language=en&format=json&origin=*`;
  const res = await fetch(url, {
    signal,
    headers: {
      Accept: 'application/json',
      'User-Agent': 'Roamies/1.0',
    },
  });

  if (!res.ok) return null;
  const data = (await res.json()) as WikidataSearchResponse;
  const firstId = data.search?.[0]?.id?.trim().toUpperCase();
  if (!firstId || !/^Q\d+$/.test(firstId)) return null;

  return firstId;
}

async function removeFilesInFolder(bucket: string, folder: string, keepPath?: string) {
  const { data: files, error: listError } = await supabase.storage
    .from(bucket)
    .list(folder, { limit: 100 });

  if (listError || !files?.length) return;

  const pathsToRemove = files
    .filter((f) => f.name && !f.name.endsWith('/'))
    .map((f) => `${folder}/${f.name}`)
    .filter((fullPath) => fullPath !== keepPath);

  if (pathsToRemove.length === 0) return;

  const { error: removeError } = await supabase.storage
    .from(bucket)
    .remove(pathsToRemove);

  if (removeError) {
    console.warn(`[storage cleanup] Failed to remove old files in ${bucket}/${folder}:`, removeError.message);
  }
}

/**
 * Fetches a default city photo via Wikidata Q-ID / search (EN) or English Wikipedia summary.
 */
export async function fetchCityPhoto(
  city: string,
  country?: string | null,
  signal?: AbortSignal,
  wikidataId?: string | null,
): Promise<MediaPhotoResult | null> {
  const cleanedCity = city.trim();
  const cleanedQid = wikidataId?.trim().toUpperCase() || '';
  if (!cleanedCity && !cleanedQid) return null;

  const cacheKey = `city:${cleanedQid}:${cleanedCity.toLowerCase()}:${(country ?? '').trim().toLowerCase()}`;
  if (photoCache.has(cacheKey)) {
    return photoCache.get(cacheKey) ?? null;
  }

  try {
    if (cleanedQid) {
      const byId = await fetchWikidataPhoto(cleanedQid, signal);
      if (byId) {
        photoCache.set(cacheKey, byId);
        return byId;
      }
    }

    const searchQueries = country
      ? [`${cleanedCity} ${country.trim()}`, cleanedCity]
      : [cleanedCity];

    for (const q of searchQueries) {
      const qid = await searchWikidataEntityId(q, signal);
      if (!qid) continue;

      const byWikidata = await fetchWikidataPhoto(qid, signal);
      if (byWikidata) {
        photoCache.set(cacheKey, byWikidata);
        return byWikidata;
      }
    }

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
 * Fetches a default activity/place photo via Wikidata Q-ID, Wikidata search (EN), or English Wikipedia summary.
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

    const searchQueries = city
      ? [`${cleanedName} ${city.trim()}`, cleanedName]
      : [cleanedName];

    for (const q of searchQueries) {
      const qid = await searchWikidataEntityId(q, signal);
      if (!qid) continue;

      const byWikidata = await fetchWikidataPhoto(qid, signal);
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
 * under `{tripId}/cover.<ext>` and deletes any previous covers for that trip.
 */
export async function uploadTripCover(
  tripId: string,
  localUri: string,
  base64: string,
): Promise<{ coverPath: string; coverUrl: string }> {
  const extension = localUri.split('.').pop()?.toLowerCase() || 'jpg';
  const normalizedExt = extension === 'jpeg' ? 'jpg' : extension;
  const coverPath = `${tripId}/cover.${normalizedExt}`;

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

  await removeFilesInFolder('trip-covers', tripId, coverPath);

  const { data } = supabase.storage.from('trip-covers').getPublicUrl(coverPath);
  if (!data?.publicUrl) {
    throw new Error('Could not resolve the uploaded trip cover URL.');
  }

  return { coverPath, coverUrl: `${data.publicUrl}?v=${Date.now()}` };
}