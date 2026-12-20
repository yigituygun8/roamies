import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

import { supabase } from '@/lib/supabase';
import { hasGeneratedTripItinerary, syncTripVoteProgress } from '@/lib/trips';
import type { LobbyCta, Place, PlaceCategory, PlaceWithVote } from '@/types/place';
import type { Trip, TripStatus } from '@/types/trip';

export const PLACE_CATEGORY_LABELS: Record<PlaceCategory | 'all', string> = {
  all: 'All',
  landmark: 'Landmark',
  museum: 'Museum',
  food: 'Food',
  park: 'Park',
  viewpoint: 'Viewpoint',
  activity: 'Activity',
};

const CATEGORIES: PlaceCategory[] = [
  'museum',
  'landmark',
  'food',
  'park',
  'viewpoint',
  'activity',
];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Blind while the round is open; votes stay hidden and modifiable even after
 * every Roamie finishes swiping until the itinerary is actually generated.
 */
export function isBlindVotingStatus(
  status: TripStatus,
  hasItinerary = false,
): boolean {
  if (status === 'ready') {
    return !hasItinerary;
  }
  return (
    status === 'no-dates' ||
    status === 'no-places' ||
    status === 'voting' ||
    status === 'waiting'
  );
}

export function isTripVotingBlind(trip: Trip): boolean {
  const hasPlan = Boolean(trip.hasItinerary || hasGeneratedTripItinerary(trip.id));
  return isBlindVotingStatus(trip.status, hasPlan);
}

export function getLobbyCta(trip: Trip, votedCount: number, totalCount: number): LobbyCta {
  const hasPlan = Boolean(trip.hasItinerary || hasGeneratedTripItinerary(trip.id));

  switch (trip.status) {
    case 'no-dates':
      return { label: 'Set Dates Before Voting', action: 'none', disabled: true };
    case 'no-places':
      return { label: 'No Places Yet', action: 'none', disabled: true };
    case 'building':
      return { label: 'Building Itinerary…', action: 'none', disabled: true };
    case 'past':
      return { label: 'View Itinerary', action: 'itinerary', disabled: false };
    case 'ready':
      if (hasPlan) {
        return { label: 'View Itinerary', action: 'itinerary', disabled: false };
      }
      return { label: 'Modify Your Votes', action: 'modify', disabled: false };
    default:
      if (totalCount <= 0) {
        return { label: 'No Places Yet', action: 'none', disabled: true };
      }
      if (votedCount === 0) {
        return { label: 'Start Swiping', action: 'swipe', disabled: false };
      }
      if (votedCount < totalCount) {
        return {
          label: `Continue Swiping (${totalCount - votedCount} left)`,
          action: 'swipe',
          disabled: false,
        };
      }
      return { label: 'Modify Your Votes', action: 'modify', disabled: false };
  }
}

type MockPlaceInput = [
  id: string,
  name: string,
  category: PlaceCategory,
  lat: number,
  lng: number,
  openingHours: string | null,
  description: string,
];

function mockPlace(city: string, [id, name, category, lat, lng, openingHours, description]: MockPlaceInput): Place {
  return {
    id,
    city,
    name,
    category,
    lat,
    lng,
    openingHours,
    description,
    imageUrl: null,
    imageCredit: null,
  };
}

const MOCK_PLACES_SOURCE: Record<string, MockPlaceInput[]> = {
  vienna: [
    ['vie-albertina', 'Albertina', 'museum', 48.2047, 16.3685, 'Mo-Su 10:00-18:00', 'Art museum with a large collection of graphic art and a view over the opera.'],
    ['vie-stephansdom', "St. Stephen's Cathedral", 'landmark', 48.2085, 16.3731, 'Mo-Su 06:00-22:00', 'The mosaic roof and south tower dominate the old town skyline.'],
    ['vie-schoenbrunn', 'Schönbrunn Palace', 'landmark', 48.1845, 16.3122, 'Mo-Su 08:30-17:30', 'Baroque summer palace with formal gardens and the Gloriette viewpoint.'],
    ['vie-naschmarkt', 'Naschmarkt', 'food', 48.1983, 16.3622, 'Mo-Sa 06:00-21:00', 'Long market street for produce, spices, and casual lunch stalls.'],
    ['vie-prater', 'Prater', 'park', 48.2167, 16.4, 'Mo-Su 00:00-24:00', 'Huge green park with the landmark Ferris wheel at its edge.'],
    ['vie-kahlenberg', 'Kahlenberg', 'viewpoint', 48.2764, 16.3333, null, 'Hilltop lookout over the Danube and the whole city.'],
    ['vie-belvedere', 'Belvedere', 'museum', 48.1915, 16.3809, 'Mo-Su 09:00-18:00', 'Palace gardens plus Klimt’s The Kiss in the upper gallery.'],
    ['vie-donauinsel', 'Donauinsel', 'activity', 48.229, 16.41, 'Mo-Su 00:00-24:00', 'Long island path for cycling, swimming, and sunset walks.'],
  ],
  lisbon: [
    ['lis-belem', 'Belém Tower', 'landmark', 38.6916, -9.216, 'Tu-Su 09:30-18:00', 'Manueline tower on the riverfront, best seen early before the queues.'],
    ['lis-jeronimos', 'Jerónimos Monastery', 'museum', 38.6979, -9.2063, 'Tu-Su 09:30-17:30', 'Cloisters with carved stonework a short walk from Belém Tower.'],
    ['lis-alfama', 'Alfama', 'activity', 38.7118, -9.1304, null, 'Steep old-quarter lanes made for wandering without a plan.'],
    ['lis-timeout', 'Time Out Market', 'food', 38.7071, -9.1459, 'Su-Th 10:00-23:00, Fr-Sa 10:00-00:00', 'Food hall with many of the city’s best kitchens under one roof.'],
    ['lis-eduardo', 'Parque Eduardo VII', 'park', 38.7283, -9.1533, 'Mo-Su 06:00-24:00', 'Formal park with a long lawn framing the view down to the river.'],
    ['lis-santa-luzia', 'Miradouro de Santa Luzia', 'viewpoint', 38.7118, -9.1298, null, 'Tiled terrace overlooking the rooftops and the Tagus.'],
    ['lis-oceanario', 'Oceanário de Lisboa', 'activity', 38.7635, -9.0937, 'Mo-Su 10:00-20:00', 'Large aquarium with a central ocean tank and sea otters.'],
    ['lis-maat', 'MAAT', 'museum', 38.6957, -9.1943, 'Tu-Su 10:00-19:00', 'Riverside art and architecture museum with a walkable curved roof.'],
  ],
  rome: [
    ['rom-colosseum', 'Colosseum', 'landmark', 41.8902, 12.4922, 'Mo-Su 08:30-19:00', 'The amphitheatre and Roman Forum share one ticket; go at opening time.'],
    ['rom-vatican', 'Vatican Museums', 'museum', 41.9065, 12.4536, 'Mo-Sa 08:00-20:00', 'Long gallery route ending at the Sistine Chapel.'],
    ['rom-trevi', 'Trevi Fountain', 'landmark', 41.9009, 12.4833, null, 'Baroque fountain in a small square, quieter just after sunrise.'],
    ['rom-trastevere', 'Trastevere', 'food', 41.8895, 12.4695, null, 'Cobbled neighbourhood for a slow dinner and late-night gelato.'],
    ['rom-borghese', 'Villa Borghese', 'park', 41.9142, 12.4923, 'Mo-Su 00:00-24:00', 'Gardens, a lake rowboat, and the Galleria Borghese at the centre.'],
    ['rom-gianicolo', 'Gianicolo', 'viewpoint', 41.8917, 12.4617, null, 'Terrace above Trastevere with a wide view over the domes.'],
    ['rom-pantheon', 'Pantheon', 'landmark', 41.8986, 12.4769, 'Mo-Su 09:00-19:00', 'Intact Roman temple with an open oculus in the dome.'],
    ['rom-cooking', 'Pasta making class', 'activity', 41.8955, 12.4705, null, 'Hands-on class in a Trastevere kitchen, usually with lunch included.'],
  ],
  paris: [
    ['par-eiffel', 'Eiffel Tower', 'landmark', 48.8584, 2.2945, 'Mo-Su 09:30-23:00', 'Iron tower and Champ de Mars lawn; the sparkle starts after dark.'],
    ['par-louvre', 'Louvre', 'museum', 48.8606, 2.3376, 'Mo, Th, Sa, Su 09:00-18:00, We, Fr 09:00-21:00', 'Enormous collection; pick two wings instead of trying to see it all.'],
    ['par-montmartre', 'Montmartre', 'activity', 48.8867, 2.3431, null, 'Hilltop lanes, small studios, and the steps up to Sacré-Cœur.'],
    ['par-luxembourg', 'Jardin du Luxembourg', 'park', 48.8462, 2.3372, 'Mo-Su 07:30-21:30', 'Formal gardens with chairs around the pond and a puppet theatre.'],
    ['par-sacre-coeur', 'Sacré-Cœur', 'viewpoint', 48.8867, 2.3431, 'Mo-Su 06:00-22:30', 'Basilica dome with one of the widest views over Paris.'],
    ['par-marais', 'Le Marais food walk', 'food', 48.8575, 2.3622, null, 'Falafel, bakeries, and covered passages in the old Jewish quarter.'],
    ['par-orsay', "Musée d'Orsay", 'museum', 48.86, 2.3266, 'Tu-Su 09:30-18:00', 'Impressionist paintings in a converted railway station.'],
    ['par-seine', 'Seine river cruise', 'activity', 48.8584, 2.2936, 'Mo-Su 10:00-22:00', 'Hour-long boat loop past the islands and the major bridges.'],
  ],
  venice: [
    ['ven-san-marco', "St. Mark's Square", 'landmark', 45.4342, 12.3388, null, 'The city’s main square, framed by the basilica and the campanile.'],
    ['ven-doge', "Doge's Palace", 'museum', 45.4337, 12.3403, 'Mo-Su 09:00-19:00', 'Gothic palace with the Bridge of Sighs and the prison route.'],
    ['ven-rialto', 'Rialto Market', 'food', 45.4408, 12.3358, 'Tu-Sa 07:30-12:00', 'Morning fish and produce market beside the Rialto bridge.'],
    ['ven-gondola', 'Gondola ride', 'activity', 45.4348, 12.3358, 'Mo-Su 09:00-19:00', 'Short canal loop; agree the price and route before stepping in.'],
    ['ven-accademia', "Gallerie dell'Accademia", 'museum', 45.4312, 12.3284, 'Tu-Su 08:15-19:15', 'Venetian painting from Bellini to Tintoretto across the Grand Canal.'],
    ['ven-giardini', 'Giardini della Biennale', 'park', 45.4282, 12.3573, 'Mo-Su 08:00-19:00', 'Leafy waterfront gardens that host the art biennale pavilions.'],
    ['ven-campanile', 'Campanile di San Marco', 'viewpoint', 45.4341, 12.3391, 'Mo-Su 09:30-21:15', 'Tallest bell tower in the city, looking over the lagoon and rooftops.'],
    ['ven-cicchetti', 'Cicchetti crawl', 'food', 45.439, 12.335, null, 'Small plates and a glass of wine standing at the bar, a few stops each.'],
  ],
  dolomites: [
    ['dol-tre-cime', 'Tre Cime di Lavaredo', 'viewpoint', 46.6186, 12.3037, null, 'Three rock towers reached by a toll road and a loop trail.'],
    ['dol-braies', 'Lago di Braies', 'park', 46.6946, 12.0854, null, 'Turquoise alpine lake with a flat hour-long circuit.'],
    ['dol-seceda', 'Seceda', 'viewpoint', 46.6, 11.65, null, 'Ridgeline reached by cable car, with the Odle peaks behind it.'],
    ['dol-siusi', 'Alpe di Siusi', 'activity', 46.55, 11.63, null, 'Europe’s largest high alpine meadow, made for easy walks.'],
    ['dol-cortina', "Cortina d'Ampezzo", 'landmark', 46.5376, 12.1357, null, 'Mountain town base for hikes, lifts, and espresso in the piazza.'],
    ['dol-lumen', 'MMM Lumen', 'museum', 46.5275, 11.9105, 'Tu-Su 10:00-18:00', 'Mountain photography museum on the Kronplatz summit.'],
    ['dol-rifugio', 'Rifugio lunch', 'food', 46.62, 12.3, null, 'Plate of dumplings and a view after a morning on the trail.'],
    ['dol-funes', 'Val di Funes', 'park', 46.6433, 11.7267, null, 'Valley of meadows and wooden barns below the Odle range.'],
  ],
};

const GENERIC_PLACES_SOURCE: MockPlaceInput[] = [
  ['old-town', 'Old Town walk', 'landmark', 0, 0, null, 'Start with the historic centre and its main square.'],
  ['city-museum', 'City museum', 'museum', 0, 0, 'Tu-Su 10:00-18:00', 'Local history and art in a compact collection.'],
  ['central-market', 'Central market', 'food', 0, 0, 'Mo-Sa 07:00-15:00', 'Produce, street food, and a good first stop in the morning.'],
  ['riverside-park', 'Riverside park', 'park', 0, 0, 'Mo-Su 06:00-24:00', 'A green stretch along the water for an easy break.'],
  ['panorama-point', 'Panorama point', 'viewpoint', 0, 0, null, 'Short climb or lift to the best view over the city.'],
  ['cooking-class', 'Local cooking class', 'activity', 0, 0, null, 'Hands-on session with a market visit and lunch.'],
  ['cathedral', 'Cathedral', 'landmark', 0, 0, 'Mo-Su 08:00-18:00', 'The city’s main church, usually with a tower to climb.'],
  ['food-tour', 'Street food tour', 'food', 0, 0, null, 'Guided walk through the best local snacks and stalls.'],
];

const CURATED_MOCK_PLACES: Record<string, Place[]> = Object.fromEntries(
  Object.entries(MOCK_PLACES_SOURCE).map(([city, source]) => [
    city,
    source.map((input) => mockPlace(city, input)),
  ]),
);

export function getMockPlaces(city: string): Place[] {
  const key = city.trim().toLowerCase();
  const curated = CURATED_MOCK_PLACES[key];
  if (curated) return curated;

  const slug = key.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'city';
  return GENERIC_PLACES_SOURCE.map(([id, name, category, lat, lng, openingHours, description]) =>
    mockPlace(city, [`gen-${slug}-${id}`, name, category, lat, lng, openingHours, description]),
  );
}

interface PlaceRow {
  id: string;
  city: string | null;
  name: string;
  category: string | null;
  lat: number | null;
  lng: number | null;
  opening_hours: string | null;
  description: string | null;
  image_url: string | null;
  image_credit: string | null;
}

interface VoteRow {
  place_id: string;
  liked: boolean;
}

function isPlaceCategory(value: string | null): value is PlaceCategory {
  return value !== null && CATEGORIES.includes(value as PlaceCategory);
}

function mapPlaceRow(row: PlaceRow): Place | null {
  if (!row?.id || !row?.name) return null;
  return {
    id: row.id,
    city: row.city ?? '',
    name: row.name,
    category: isPlaceCategory(row.category) ? row.category : null,
    lat: row.lat ?? 0,
    lng: row.lng ?? 0,
    openingHours: row.opening_hours ?? null,
    description: row.description ?? null,
    imageUrl: row.image_url ?? null,
    imageCredit: row.image_credit ?? null,
  };
}

/** Server votes loaded once per trip; edits live in `voteOverridesByTrip`. */
const serverVotesByTrip: Record<string, Record<string, boolean>> = {};
const voteOverridesByTrip: Record<string, Record<string, boolean | null>> = {};
const placeListeners = new Set<() => void>();
const placeRefreshListeners = new Set<(tripId?: string) => void>();

function notifyPlaceListeners() {
  placeListeners.forEach((listener) => listener());
}

/**
 * Triggers a silent Supabase reload in mounted `useTripPlaces` hooks matching
 * `tripId` (or all mounted hooks when omitted).
 */
export function invalidateTripPlaces(tripId?: string): void {
  placeRefreshListeners.forEach((listener) => listener(tripId));
}

function getOverrides(tripId: string): Record<string, boolean | null> {
  const existing = voteOverridesByTrip[tripId];
  if (existing) return existing;
  const created: Record<string, boolean | null> = {};
  voteOverridesByTrip[tripId] = created;
  return created;
}

function resolveUserVote(tripId: string, placeId: string): boolean | null {
  const overrides = voteOverridesByTrip[tripId];
  if (overrides && placeId in overrides) return overrides[placeId];

  const serverVotes = serverVotesByTrip[tripId];
  if (serverVotes && placeId in serverVotes) return serverVotes[placeId];

  return null;
}

/** Per-place write chains so a fast Like → Undo reaches the database in order. */
const voteWriteChains: Record<string, Promise<void>> = {};

function enqueueVoteWrite(key: string, write: () => Promise<void>): void {
  const previous = voteWriteChains[key] ?? Promise.resolve();
  const next = previous.then(write).catch(() => {
    // Offline or unauthenticated: the in-memory vote still drives the UI.
  });
  voteWriteChains[key] = next;
  void next.then(() => {
    if (voteWriteChains[key] === next) delete voteWriteChains[key];
  });
}

/** Stable hash so generated mock values look the same on every reload. */
function stableHash(seed: string): number {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  }
  return hash;
}

/**
 * Stable pseudo-random likes so revealed-mode demos look the same every reload.
 *
 * The tally is clamped around the user's own visible vote: a revealed row can
 * never show "5/5 liked" next to "You passed".
 */
function mockGroupLikes(
  tripId: string,
  placeId: string,
  groupTotal: number,
  userVote: boolean | null,
): number {
  if (groupTotal <= 0) return 0;

  const base = stableHash(`${tripId}:${placeId}`) % (groupTotal + 1);
  const min = userVote === true ? 1 : 0;
  const max = Math.max(min, groupTotal - (userVote === false ? 1 : 0));
  return Math.min(Math.max(base, min), max);
}

/** Mock trips seeded once per app session; reloading must not re-seed real votes. */
const seededMockTrips = new Set<string>();

/**
 * Marks the tail of the mock deck as already voted, so the trip's hand-written
 * `placesLeft` matches what the lobby and the swipe deck actually show.
 */
function seedMockVotes(tripId: string, places: Place[], placesLeft: number | null): void {
  if (placesLeft === null || seededMockTrips.has(tripId)) return;
  seededMockTrips.add(tripId);

  const overrides = getOverrides(tripId);
  if (Object.keys(overrides).length > 0) return;

  const votedCount = Math.max(0, Math.min(places.length, places.length - placesLeft));
  places.slice(places.length - votedCount).forEach((place) => {
    overrides[place.id] = stableHash(`${tripId}:${place.id}:seed`) % 3 !== 0;
  });

  if (votedCount > 0) {
    notifyPlaceListeners();
  }
}

interface LoadedPlaces {
  places: Place[];
  usesSupabase: boolean;
}

async function loadPlacesForTrip(tripId: string, city: string): Promise<LoadedPlaces> {
  if (!UUID_REGEX.test(tripId)) {
    return { places: getMockPlaces(city), usesSupabase: false };
  }

  try {
    const rows: PlaceRow[] = [];

    const { data: tpData, error: tpError } = await supabase
      .from('trip_places')
      .select('is_must, places(*)')
      .eq('trip_id', tripId);

    if (tpError) throw tpError;

    if (Array.isArray(tpData)) {
      for (const item of tpData as { is_must: boolean; places: PlaceRow | PlaceRow[] | null }[]) {
        if (item.is_must) continue;
        const placeRow = Array.isArray(item.places) ? item.places[0] : item.places;
        if (placeRow) rows.push(placeRow);
      }
    }

    let userId: string | null = null;
    try {
      const { data: authData } = await supabase.auth.getUser();
      userId = authData.user?.id ?? null;
    } catch {
      userId = null;
    }

    if (userId) {
      try {
        const { data: voteData, error: voteError } = await supabase
          .from('votes')
          .select('place_id, liked')
          .eq('trip_id', tripId)
          .eq('user_id', userId);
        if (!voteError && voteData) {
          const votes: Record<string, boolean> = {};
          (voteData as VoteRow[]).forEach((row) => {
            votes[row.place_id] = row.liked;
          });
          serverVotesByTrip[tripId] = votes;

          const overrides = voteOverridesByTrip[tripId];
          if (overrides) {
            Object.keys(overrides).forEach((placeId) => {
              if (!voteWriteChains[`${tripId}:${placeId}`]) {
                delete overrides[placeId];
              }
            });
          }
        }
      } catch {
        // Votes are optional; the in-memory state still works.
      }
    }

    const places = rows
      .map(mapPlaceRow)
      .filter((place): place is Place => place !== null);

    return { places, usesSupabase: true };
  } catch {
    // Real trips never fall back to city-wide or mock places.
    return { places: [], usesSupabase: true };
  }
}

export type TripPlacesStatus = 'loading' | 'ready';

export interface TripPlacesState {
  status: TripPlacesStatus;
  places: PlaceWithVote[];
  isBlind: boolean;
  votedCount: number;
  totalCount: number;
  refreshing: boolean;
  castVote(placeId: string, liked: boolean | null): Promise<void>;
  refresh(options?: { silent?: boolean }): Promise<void>;
}

/**
 * Places for a trip's city plus the current user's votes.
 *
 * Reads Supabase when the `places` table has rows for the city and the `votes`
 * table answers; otherwise it uses deterministic mock places and in-memory
 * votes. `castVote` updates every mounted Lobby/Swipe consumer immediately and
 * keeps the trip's vote progress in sync.
 */
export function useTripPlaces(trip: Trip | null): TripPlacesState {
  const tripId = trip?.id ?? null;
  const city = trip?.city ?? null;
  const status = trip?.status ?? null;
  const placesLeft = trip?.placesLeft ?? null;
  const groupTotal = trip?.members.length ?? 0;

  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const hasFocusedOnceRef = useRef(false);
  const placesLeftRef = useRef(placesLeft);

  useEffect(() => {
    placesLeftRef.current = placesLeft;
  }, [placesLeft]);

  const usesSupabaseRef = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [, rerender] = useReducer((value: number) => value + 1, 0);

  const tripKey = tripId && city ? `${tripId}::${city}` : null;
  const [loaded, setLoaded] = useState<{
    key: string;
    places: Place[];
    usesSupabase: boolean;
  } | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const listener = () => rerender();
    placeListeners.add(listener);
    return () => {
      placeListeners.delete(listener);
    };
  }, []);

  const fetchPlaces = useCallback(
    async (mode: 'initial' | 'refresh' | 'silent') => {
      if (!tripKey || !tripId || !city) {
        if (mode === 'refresh' && mountedRef.current) setRefreshing(false);
        return;
      }

      const reqId = (requestIdRef.current += 1);
      if (mode === 'refresh') {
        setRefreshing(true);
      }

      try {
        const next = await loadPlacesForTrip(tripId, city);
        if (!mountedRef.current || reqId !== requestIdRef.current) return;
        usesSupabaseRef.current = next.usesSupabase;
        if (!next.usesSupabase) {
          seedMockVotes(tripId, next.places, placesLeftRef.current);
        }
        setLoaded({ key: tripKey, places: next.places, usesSupabase: next.usesSupabase });
      } catch {
        if (!mountedRef.current || reqId !== requestIdRef.current) return;
        if (mode === 'initial') {
          const fallback = getMockPlaces(city);
          usesSupabaseRef.current = false;
          seedMockVotes(tripId, fallback, placesLeftRef.current);
          setLoaded({ key: tripKey, places: fallback, usesSupabase: false });
        } else {
          setLoaded((prev) => {
            if (prev?.key === tripKey) return prev;
            const fallback = getMockPlaces(city);
            usesSupabaseRef.current = false;
            seedMockVotes(tripId, fallback, placesLeftRef.current);
            return { key: tripKey, places: fallback, usesSupabase: false };
          });
        }
      } finally {
        if (mode === 'refresh' && mountedRef.current && reqId === requestIdRef.current) {
          setRefreshing(false);
        }
      }
    },
    [tripKey, tripId, city],
  );

  useEffect(() => {
    const listener = (targetTripId?: string) => {
      if (targetTripId && targetTripId !== tripId) return;
      void fetchPlaces('silent');
    };
    placeRefreshListeners.add(listener);
    return () => {
      placeRefreshListeners.delete(listener);
    };
  }, [tripId, fetchPlaces]);

  // Votes cast on the swipe screen while Lobby is frozen behind it must show up
  // as soon as Lobby is focused again, and returning to the screen also pulls
  // fresh places/votes from Supabase without double-fetching on mount.
  useFocusEffect(
    useCallback(() => {
      rerender();
      if (!hasFocusedOnceRef.current) {
        hasFocusedOnceRef.current = true;
        return;
      }
      void fetchPlaces('silent');
    }, [fetchPlaces]),
  );

  useEffect(() => {
    if (!tripKey || !tripId || !city) return;
    let cancelled = false;
    const reqId = (requestIdRef.current += 1);

    loadPlacesForTrip(tripId, city)
      .then((next) => {
        if (cancelled || !mountedRef.current || reqId !== requestIdRef.current) return;
        usesSupabaseRef.current = next.usesSupabase;
        if (!next.usesSupabase) {
          seedMockVotes(tripId, next.places, placesLeftRef.current);
        }
        setLoaded({ key: tripKey, places: next.places, usesSupabase: next.usesSupabase });
      })
      .catch(() => {
        if (cancelled || !mountedRef.current || reqId !== requestIdRef.current) return;
        const fallback = getMockPlaces(city);
        usesSupabaseRef.current = false;
        seedMockVotes(tripId, fallback, placesLeftRef.current);
        setLoaded({ key: tripKey, places: fallback, usesSupabase: false });
      });

    return () => {
      cancelled = true;
    };
  }, [tripKey, tripId, city]);

  const hasPlan = trip
    ? Boolean(trip.hasItinerary || hasGeneratedTripItinerary(trip.id))
    : false;
  const isBlind = status ? isBlindVotingStatus(status, hasPlan) : true;
  const isReady = tripKey !== null && loaded?.key === tripKey;
  const placesStatus: TripPlacesStatus = isReady ? 'ready' : 'loading';

  const places: PlaceWithVote[] =
    tripId && isReady && loaded
      ? loaded.places.map((place) => {
          const userVote = resolveUserVote(tripId, place.id);
          return {
            ...place,
            userVote,
            groupLikes: isBlind
              ? null
              : mockGroupLikes(tripId, place.id, groupTotal, userVote),
            groupTotal,
          };
        })
      : [];

  const votedCount = places.reduce(
    (count, place) => (place.userVote === null ? count : count + 1),
    0,
  );

  async function castVote(placeId: string, liked: boolean | null) {
    if (!tripId) return;

    getOverrides(tripId)[placeId] = liked;
    notifyPlaceListeners();

    // Derive progress from the shared store, never from this render's snapshot,
    // so every screen writes the same `placesLeft`.
    const allPlaces = loaded?.places ?? places;
    const nextVoted = allPlaces.reduce(
      (count, place) => (resolveUserVote(tripId, place.id) === null ? count : count + 1),
      0,
    );
    syncTripVoteProgress(tripId, allPlaces.length - nextVoted);

    if (!usesSupabaseRef.current || !UUID_REGEX.test(tripId)) return;

    enqueueVoteWrite(`${tripId}:${placeId}`, async () => {
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id ?? null;
      if (!userId) return;

      if (liked === null) {
        const { error } = await supabase
          .from('votes')
          .delete()
          .eq('trip_id', tripId)
          .eq('user_id', userId)
          .eq('place_id', placeId);
        if (error) console.warn('Could not delete the vote:', error.message);
      } else {
        const { error } = await supabase.from('votes').upsert(
          { trip_id: tripId, user_id: userId, place_id: placeId, liked },
          { onConflict: 'trip_id,user_id,place_id' },
        );
        if (error) console.warn('Could not save the vote:', error.message);
      }
    });
  }

  const refresh = useCallback(
    (options?: { silent?: boolean }) => fetchPlaces(options?.silent ? 'silent' : 'refresh'),
    [fetchPlaces],
  );

  return {
    status: placesStatus,
    places,
    isBlind,
    votedCount,
    totalCount: places.length,
    refreshing,
    castVote,
    refresh,
  };
}
