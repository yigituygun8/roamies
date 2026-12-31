import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

import { getAvatarUrl } from '@/lib/profile';
import { supabase } from '@/lib/supabase';
import { hasGeneratedTripItinerary, syncTripVoteProgress } from '@/lib/trips';
import type { LobbyCta, Place, PlaceCategory, PlaceVoter, PlaceWithVote } from '@/types/place';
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

export function formatVoterLabel(
  voter: Pick<PlaceVoter, 'username' | 'fullName'>,
): string {
  const handle = voter.username?.trim();
  if (handle) return `@${handle}`;
  const firstName = voter.fullName?.trim().split(/\s+/)[0];
  return firstName || 'Roamie';
}

interface LikeCountRow {
  place_id: string;
  like_count: number | string | null;
}

interface VoterRow {
  place_id: string;
  user_id: string;
  username: string | null;
  full_name: string | null;
  avatar_path: string | null;
  liked: boolean;
}

interface LoadedPlaces {
  places: Place[];
  /** Real per-place like counts from `get_trip_place_like_counts` (empty while blind). */
  likeCounts: Record<string, number>;
  /** Individual voters from `get_trip_place_voters` (empty while blind). */
  votersByPlace: Record<string, PlaceVoter[]>;
}

async function loadLikeCounts(tripId: string): Promise<Record<string, number>> {
  try {
    const { data, error } = await supabase.rpc('get_trip_place_like_counts', {
      p_trip_id: tripId,
    });
    if (error || !Array.isArray(data)) return {};
    const counts: Record<string, number> = {};
    (data as LikeCountRow[]).forEach((row) => {
      counts[row.place_id] = Number(row.like_count ?? 0);
    });
    return counts;
  } catch {
    return {};
  }
}

async function loadPlaceVoters(tripId: string): Promise<Record<string, PlaceVoter[]>> {
  try {
    const { data, error } = await supabase.rpc('get_trip_place_voters', {
      p_trip_id: tripId,
    });
    if (error || !Array.isArray(data)) return {};
    const byPlace: Record<string, PlaceVoter[]> = {};
    (data as VoterRow[]).forEach((row) => {
      const voter: PlaceVoter = {
        userId: row.user_id,
        username: row.username?.trim() || null,
        fullName: row.full_name?.trim() || 'Roamie',
        avatarUrl: getAvatarUrl(row.avatar_path),
        liked: Boolean(row.liked),
      };
      if (!byPlace[row.place_id]) byPlace[row.place_id] = [];
      byPlace[row.place_id].push(voter);
    });
    return byPlace;
  } catch {
    return {};
  }
}

async function loadPlacesForTrip(
  tripId: string,
  includeGroupLikes: boolean,
): Promise<LoadedPlaces> {
  if (!UUID_REGEX.test(tripId)) {
    return { places: [], likeCounts: {}, votersByPlace: {} };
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

    const [likeCounts, votersByPlace] = includeGroupLikes
      ? await Promise.all([loadLikeCounts(tripId), loadPlaceVoters(tripId)])
      : [{}, {}];

    return { places, likeCounts, votersByPlace };
  } catch {
    return { places: [], likeCounts: {}, votersByPlace: {} };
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
 * Places for a trip plus the current user's votes, read from Supabase.
 *
 * Once voting is revealed (`isBlind === false`) the hook also loads real
 * per-place like counts through `get_trip_place_like_counts`; while blind
 * `groupLikes` is `null`. `castVote` updates every mounted Lobby/Swipe consumer
 * immediately and keeps the trip's vote progress in sync. Votes are read-only
 * once voting is revealed or the trip is past.
 */
export function useTripPlaces(trip: Trip | null): TripPlacesState {
  const tripId = trip?.id ?? null;
  const city = trip?.city ?? null;
  const status = trip?.status ?? null;
  const groupTotal = trip?.members.length ?? 0;

  const hasPlan = trip
    ? Boolean(trip.hasItinerary || hasGeneratedTripItinerary(trip.id))
    : false;
  const isBlind = status ? isBlindVotingStatus(status, hasPlan) : true;

  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const hasFocusedOnceRef = useRef(false);
  const isBlindRef = useRef(isBlind);
  useEffect(() => {
    isBlindRef.current = isBlind;
  }, [isBlind]);

  const usesSupabaseRef = useRef(false);
  const [refreshing, setRefreshing] = useState(false);
  const [, rerender] = useReducer((value: number) => value + 1, 0);

  const tripKey = tripId && city ? `${tripId}::${city}` : null;
  const [loaded, setLoaded] = useState<{
    key: string;
    places: Place[];
    likeCounts: Record<string, number>;
    votersByPlace: Record<string, PlaceVoter[]>;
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
    async (mode: 'refresh' | 'silent') => {
      if (!tripKey || !tripId) {
        if (mode === 'refresh' && mountedRef.current) setRefreshing(false);
        return;
      }

      const reqId = (requestIdRef.current += 1);
      if (mode === 'refresh') {
        setRefreshing(true);
      }

      try {
        const next = await loadPlacesForTrip(tripId, !isBlindRef.current);
        if (!mountedRef.current || reqId !== requestIdRef.current) return;
        usesSupabaseRef.current = UUID_REGEX.test(tripId);
        setLoaded({
          key: tripKey,
          places: next.places,
          likeCounts: next.likeCounts,
          votersByPlace: next.votersByPlace,
        });
      } finally {
        if (mode === 'refresh' && mountedRef.current && reqId === requestIdRef.current) {
          setRefreshing(false);
        }
      }
    },
    [tripKey, tripId],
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

  // Re-runs when `isBlind` flips (e.g. itinerary just generated) so the real
  // like counts are fetched without the user leaving the screen.
  useEffect(() => {
    if (!tripKey || !tripId) return;
    let cancelled = false;
    const reqId = (requestIdRef.current += 1);

    loadPlacesForTrip(tripId, !isBlind).then((next) => {
      if (cancelled || !mountedRef.current || reqId !== requestIdRef.current) return;
      usesSupabaseRef.current = UUID_REGEX.test(tripId);
      setLoaded({
        key: tripKey,
        places: next.places,
        likeCounts: next.likeCounts,
        votersByPlace: next.votersByPlace,
      });
    });

    return () => {
      cancelled = true;
    };
  }, [tripKey, tripId, isBlind]);

  const isReady = tripKey !== null && loaded?.key === tripKey;
  const placesStatus: TripPlacesStatus = isReady ? 'ready' : 'loading';

  const places: PlaceWithVote[] =
    tripId && isReady && loaded
      ? loaded.places.map((place) => ({
          ...place,
          userVote: resolveUserVote(tripId, place.id),
          groupLikes: isBlind ? null : (loaded.likeCounts[place.id] ?? 0),
          groupTotal,
          voters: isBlind ? null : (loaded.votersByPlace[place.id] ?? []),
        }))
      : [];

  const votedCount = places.reduce(
    (count, place) => (place.userVote === null ? count : count + 1),
    0,
  );

  async function castVote(placeId: string, liked: boolean | null) {
    // Voting is only open while blind; revealed and past trips are read-only.
    if (!tripId || !isBlind || status === 'past') return;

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
