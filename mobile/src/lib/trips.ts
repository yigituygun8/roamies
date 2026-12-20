import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchProfile, getAvatarUrl } from '@/lib/profile';
import { supabase } from '@/lib/supabase';
import type { PlaceCategory } from '@/types/place';
import type { CurrentUser, Trip, TripMember, TripMemberRole, TripStatus } from '@/types/trip';

/**
 * Trip data hooks and Supabase queries for Home, Trip Details, Lobby, and QR/code joining.
 */

const DEFAULT_CURRENT_USER: CurrentUser = { name: 'Roamie', initials: 'RM' };
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export interface TripRow {
  id: string;
  name: string;
  city: string;
  country: string | null;
  description?: string | null;
  start_date: string | null;
  end_date: string | null;
  cover_url: string | null;
  invite_code?: string | null;
  created_by?: string | null;
  created_at?: string | null;
}

export interface TripPlaceItem {
  placeId: string;
  name: string;
  category: PlaceCategory;
  lat: number;
  lng: number;
  isMust: boolean;
  imageUrl: string | null;    
  imageCredit: string | null;
}

export interface ProfileSummaryRow {
  id: string;
  full_name: string | null;
  username?: string | null;
  avatar_path?: string | null;
}

export interface VoteCountRow {
  user_id: string;
  vote_count: number | string;
}

export type TripsStatus = 'loading' | 'error' | 'ready';

export interface TripsState {
  status: TripsStatus;
  trips: Trip[];
  /** The single trip that needs the user now, or null when there is no trip. */
  nextUp: Trip | null;
  user: CurrentUser;
  refreshing: boolean;
  refresh: (options?: { silent?: boolean }) => Promise<void>;
  retry: () => void;
}

/** "Act now" order: places to swipe beats a missing date beats waiting. */
const NEXT_UP_RANK: Record<TripStatus, number> = {
  voting: 0,
  'no-dates': 1,
  'no-places': 2,
  waiting: 3,
  building: 4,
  ready: 5,
  past: 6,
};

export function pickNextUp(trips: Trip[]): Trip | null {
  if (trips.length === 0) return null;
  return [...trips].sort((a, b) => NEXT_UP_RANK[a.status] - NEXT_UP_RANK[b.status])[0];
}

export interface VoteProgress {
  done: number;
  total: number;
}

export function getVoteProgress(trip: Trip): VoteProgress {
  return {
    done: trip.members.filter((member) => member.finishedVoting).length,
    total: trip.members.length,
  };
}

export function formatFriendCount(count: number): string {
  return `${count} friend${count === 1 ? '' : 's'}`;
}

export interface TripStatusView {
  /** Chip copy on the hero card. */
  heroChip: string;
  /** Chip copy on a compact trip card. */
  cardChip: string;
  /** Accent reads as "needs you", muted as "nothing to do". */
  tone: 'accent' | 'muted';
  /** The one button the card offers, if any. */
  action: TripAction | null;
}

export interface TripAction {
  label: string;
  variant: 'accent' | 'outline';
  /** Renders a spinner and blocks presses (plan is being built). */
  busy?: boolean;
}

/**
 * Copy for each trip state, in one place so the hero, the card and the chip
 * can never disagree.
 */
export function getTripStatusView(trip: Trip): TripStatusView {
  const { done, total } = getVoteProgress(trip);

  switch (trip.status) {
    case 'no-dates':
      return {
        heroChip: 'No dates yet',
        cardChip: 'Pick dates',
        tone: 'accent',
        action: { label: 'Set dates', variant: 'accent' },
      };
    case 'no-places':
      return {
        heroChip: 'No places yet',
        cardChip: 'Add places',
        tone: 'accent',
        action: { label: 'Add activities', variant: 'accent' },
      };
    case 'voting':
      return {
        heroChip: `${done} of ${total} Roamies voted`,
        cardChip: `${done} of ${total} voted`,
        tone: 'accent',
        action: {
          label: 'Continue swiping',
          variant: 'accent',
        },
      };
    case 'waiting':
      return {
        heroChip: `${done} of ${total} voted`,
        cardChip: `${done} of ${total} voted`,
        tone: 'muted',
        action: { label: 'View votes', variant: 'accent' },
      };
    case 'building':
      return {
        heroChip: 'Building your plan',
        cardChip: 'Building plan',
        tone: 'muted',
        action: { label: 'Building your plan', variant: 'accent', busy: true },
      };
    case 'ready': {
      const planGenerated = Boolean(
        trip.hasItinerary || hasGeneratedTripItinerary(trip.id),
      );
      if (planGenerated) {
        return {
          heroChip: 'Your plan is ready',
          cardChip: 'Plan ready',
          tone: 'accent',
          action: { label: 'See route', variant: 'accent' },
        };
      }
      return {
        heroChip: 'All votes counted',
        cardChip: 'Votes counted',
        tone: 'accent',
        action: { label: 'View itinerary', variant: 'accent' },
      };
    }
    case 'past':
      return {
        heroChip: 'Last trip',
        cardChip: 'Past trip',
        tone: 'muted',
        action: { label: 'Relive your memories', variant: 'accent' },
      };
  }
}

function parseIsoDateParts(iso: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function formatDateLabel(
  startDate: string | null,
  endDate: string | null,
): string | null {
  if (!startDate || !endDate) return null;
  const start = parseIsoDateParts(startDate);
  const end = parseIsoDateParts(endDate);
  if (!start || !end) return null;

  const startMonth = MONTH_SHORT[start.month - 1];
  const endMonth = MONTH_SHORT[end.month - 1];
  if (start.year === end.year && start.month === end.month) {
    return `${start.day}-${end.day} ${startMonth}`;
  }
  return `${start.day} ${startMonth} - ${end.day} ${endMonth}`;
}

export function deriveTripStatus(params: {
  startDate: string | null;
  endDate: string | null;
  placesLeft: number;
  members: TripMember[];
  currentUserFinishedVoting?: boolean;
  hasPlaces?: boolean;
  todayIso?: string;
}): TripStatus {
  const { startDate, endDate, placesLeft, members } = params;
  if (!startDate || !endDate) return 'no-dates';

  const todayIso = params.todayIso ?? new Date().toISOString().slice(0, 10);
  if (endDate < todayIso) return 'past';

  if (params.hasPlaces === false) return 'no-places';

  const finishedVoting = params.currentUserFinishedVoting ?? placesLeft === 0;
  if (placesLeft > 0 || !finishedVoting) return 'voting';
  if (members.length > 0 && members.every((member) => member.finishedVoting)) {
    return 'ready';
  }
  return 'waiting';
}

export function mapTripRowToTrip(params: {
  row: TripRow;
  memberUserIds: string[];
  memberRolesByUserId?: Map<string, TripMemberRole>;
  profilesById: Map<string, ProfileSummaryRow>;
  totalPlacesInCity: number;
  voteCountsByUserId: Map<string, number>;
  currentUserId: string | null;
  hasExplicitPlaces?: boolean;
  todayIso?: string;
}): Trip {
  const {
    row,
    memberUserIds,
    memberRolesByUserId,
    profilesById,
    totalPlacesInCity,
    voteCountsByUserId,
    currentUserId,
    hasExplicitPlaces = false,
    todayIso,
  } = params;

  const onlyMustPlaces = hasExplicitPlaces && totalPlacesInCity === 0;
  const hasPlaces = hasExplicitPlaces || totalPlacesInCity > 0;

  const members: TripMember[] = memberUserIds.map((uid) => {
    const profile = profilesById.get(uid);
    const displayName = profile?.full_name?.trim() || 'Roamie';
    const votes = voteCountsByUserId.get(uid) ?? 0;
    const role: TripMemberRole =
      memberRolesByUserId?.get(uid) ??
      (row.created_by && uid === row.created_by ? 'admin' : 'member');
    return {
      id: uid,
      name: displayName,
      username: profile?.username ?? null,
      initials: toInitials(displayName),
      avatarUrl: getAvatarUrl(profile?.avatar_path),
      role,
      finishedVoting: onlyMustPlaces || (totalPlacesInCity > 0 && votes >= totalPlacesInCity),
    };
  });

  const myVotes = currentUserId ? (voteCountsByUserId.get(currentUserId) ?? 0) : 0;
  const placesLeft =
    totalPlacesInCity > 0 ? Math.max(0, totalPlacesInCity - myVotes) : 0;
  const currentUserFinishedVoting =
    onlyMustPlaces || (totalPlacesInCity > 0 && myVotes >= totalPlacesInCity);

  return {
    id: row.id,
    name: row.name,
    city: row.city,
    country: row.country ?? '',
    description: row.description ?? null,
    createdBy: row.created_by ?? null,
    dateLabel: formatDateLabel(row.start_date, row.end_date),
    startDate: row.start_date,
    endDate: row.end_date,
    status: deriveTripStatus({
      startDate: row.start_date,
      endDate: row.end_date,
      placesLeft,
      members,
      currentUserFinishedVoting,
      hasPlaces,
      todayIso,
    }),
    cover: row.cover_url ? { uri: row.cover_url } : null,
    placesLeft,
    hasItinerary: generatedItineraryTripIds.has(row.id),
    members,
    inviteCode: row.invite_code ?? null,
  };
}

const generatedItineraryTripIds = new Set<string>();

export function hasGeneratedTripItinerary(tripId: string): boolean {
  return generatedItineraryTripIds.has(tripId);
}

export function markTripItineraryState(tripId: string, hasReadyItinerary: boolean): void {
  const alreadyHas = generatedItineraryTripIds.has(tripId);
  if (hasReadyItinerary && !alreadyHas) {
    generatedItineraryTripIds.add(tripId);
    notifyTripListeners();
  } else if (!hasReadyItinerary && alreadyHas) {
    generatedItineraryTripIds.delete(tripId);
    notifyTripListeners();
  }
}

export function clearGeneratedTripItineraries(): void {
  generatedItineraryTripIds.clear();
}

type TripListener = (voteUpdate?: { tripId: string; placesLeft: number }) => void;
const tripListeners = new Set<TripListener>();

export function notifyTripListeners(voteUpdate?: { tripId: string; placesLeft: number }) {
  tripListeners.forEach((listener) => listener(voteUpdate));
}

async function loadCurrentUser(): Promise<{ id: string | null; user: CurrentUser }> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    return { id: null, user: DEFAULT_CURRENT_USER };
  }

  const profile = await fetchProfile(user.id, user.email ?? '');
  const displayName = profile.fullName.trim() || DEFAULT_CURRENT_USER.name;
  return {
    id: user.id,
    user: {
      name: displayName,
      initials: toInitials(displayName),
      avatarUrl: profile.avatarUrl ?? getAvatarUrl(profile.avatarPath),
    },
  };
}

async function hydrateTrips(
  rows: TripRow[],
  currentUserId: string | null,
): Promise<Trip[]> {
  if (rows.length === 0) return [];

  const tripIds = rows.map((row) => row.id);

  const [membersResult, tripPlacesResult, ...voteResults] = await Promise.all([
    supabase
      .from('trip_members')
      .select('trip_id, user_id, role')
      .in('trip_id', tripIds),
    supabase
      .from('trip_places')
      .select('trip_id, is_must')
      .in('trip_id', tripIds),
    ...tripIds.map((tripId) =>
      supabase.rpc('get_trip_vote_counts', { p_trip_id: tripId }),
    ),
  ]);

  if (membersResult.error) {
    throw new Error(membersResult.error.message);
  }
  if (tripPlacesResult.error) {
    throw new Error(tripPlacesResult.error.message);
  }

  const memberRows = (membersResult.data ?? []) as {
    trip_id: string;
    user_id: string;
    role?: string | null;
  }[];
  const memberIdsByTrip = new Map<string, string[]>();
  const memberRolesByTrip = new Map<string, Map<string, TripMemberRole>>();
  const allUserIds = new Set<string>();
  for (const row of memberRows) {
    allUserIds.add(row.user_id);
    const list = memberIdsByTrip.get(row.trip_id) ?? [];
    list.push(row.user_id);
    memberIdsByTrip.set(row.trip_id, list);

    const roleMap = memberRolesByTrip.get(row.trip_id) ?? new Map<string, TripMemberRole>();
    if (row.role === 'admin' || row.role === 'member') {
      roleMap.set(row.user_id, row.role);
    }
    memberRolesByTrip.set(row.trip_id, roleMap);
  }

  const profilesById = new Map<string, ProfileSummaryRow>();
  if (allUserIds.size > 0) {
    const { data: profilesData, error: profilesError } = await supabase
      .from('profiles')
      .select('id, full_name, username, avatar_path')
      .in('id', Array.from(allUserIds));

    if (profilesError) {
      throw new Error(profilesError.message);
    }
    for (const profile of (profilesData ?? []) as ProfileSummaryRow[]) {
      profilesById.set(profile.id, profile);
    }
  }

  const explicitTripIds = new Set<string>();
  const votableCountByTrip = new Map<string, number>();
  if (Array.isArray(tripPlacesResult.data)) {
    for (const tp of tripPlacesResult.data as { trip_id: string; is_must: boolean }[]) {
      explicitTripIds.add(tp.trip_id);
      if (!tp.is_must) {
        votableCountByTrip.set(tp.trip_id, (votableCountByTrip.get(tp.trip_id) ?? 0) + 1);
      }
    }
  }

  return rows.map((row, index) => {
    const voteResult = voteResults[index];
    const voteCountsByUserId = new Map<string, number>();
    if (!voteResult.error && Array.isArray(voteResult.data)) {
      for (const item of voteResult.data as VoteCountRow[]) {
        voteCountsByUserId.set(item.user_id, Number(item.vote_count) || 0);
      }
    }

    const hasExplicitPlaces = explicitTripIds.has(row.id);
    const totalPlacesInTrip = votableCountByTrip.get(row.id) ?? 0;

    return mapTripRowToTrip({
      row,
      memberUserIds: memberIdsByTrip.get(row.id) ?? [],
      memberRolesByUserId: memberRolesByTrip.get(row.id),
      profilesById,
      totalPlacesInCity: totalPlacesInTrip,
      voteCountsByUserId,
      currentUserId,
      hasExplicitPlaces,
    });
  });
}

const TRIP_SELECT_COLUMNS =
  'id, name, city, country, description, start_date, end_date, cover_url, invite_code, created_by, created_at';

async function fetchUserTrips(): Promise<{
  userId: string | null;
  user: CurrentUser;
  trips: Trip[];
}> {
  const { id: userId, user } = await loadCurrentUser();
  if (!userId) {
    return { userId: null, user, trips: [] };
  }

  const { data, error } = await supabase
    .from('trips')
    .select(TRIP_SELECT_COLUMNS)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  const trips = await hydrateTrips((data ?? []) as TripRow[], userId);
  return { userId, user, trips };
}

async function fetchSingleTrip(
  tripId: string,
): Promise<{ userId: string | null; trip: Trip | null }> {
  if (!UUID_REGEX.test(tripId)) {
    return { userId: null, trip: null };
  }

  const { id: userId } = await loadCurrentUser();
  if (!userId) {
    return { userId: null, trip: null };
  }

  const { data, error } = await supabase
    .from('trips')
    .select(TRIP_SELECT_COLUMNS)
    .eq('id', tripId)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }
  if (!data) {
    return { userId, trip: null };
  }

  const [trip] = await hydrateTrips([data as TripRow], userId);
  return { userId, trip: trip ?? null };
}

function applyOptimisticVoteUpdate(
  trip: Trip,
  placesLeft: number,
  currentUserId: string | null,
  currentUser: CurrentUser,
): Trip {
  const safePlacesLeft = Math.max(0, placesLeft);
  const members = trip.members.map((member) => {
    const isMe = currentUserId
      ? member.id === currentUserId
      : member.name === currentUser.name || member.initials === currentUser.initials;
    return isMe ? { ...member, finishedVoting: safePlacesLeft === 0 } : member;
  });

  return {
    ...trip,
    placesLeft: safePlacesLeft,
    members,
    status: deriveTripStatus({
      startDate: trip.startDate,
      endDate: trip.endDate,
      placesLeft: safePlacesLeft,
      members,
    }),
  };
}

/**
 * Loads the signed-in user's trips from Supabase.
 */
export function useTrips(): TripsState {
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const [result, setResult] = useState<{
    status: TripsStatus;
    trips: Trip[];
    user: CurrentUser;
    userId: string | null;
  }>({
    status: 'loading',
    trips: [],
    user: DEFAULT_CURRENT_USER,
    userId: null,
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadTrips = useCallback(async (mode: 'initial' | 'refresh' | 'silent') => {
    const reqId = (requestIdRef.current += 1);

    if (mode === 'initial') {
      setResult((prev) => ({ ...prev, status: 'loading' }));
    } else if (mode === 'refresh') {
      setRefreshing(true);
    }

    try {
      const { userId, user, trips } = await fetchUserTrips();
      if (!mountedRef.current || reqId !== requestIdRef.current) return;
      setResult({ status: 'ready', trips, user, userId });
    } catch {
      if (!mountedRef.current || reqId !== requestIdRef.current) return;
      if (mode === 'initial') {
        setResult((prev) => ({ ...prev, status: 'error', trips: [] }));
      } else {
        setResult((prev) =>
          prev.status === 'ready' ? prev : { ...prev, status: 'error', trips: [] },
        );
      }
    } finally {
      if (mode === 'refresh' && mountedRef.current && reqId === requestIdRef.current) {
        setRefreshing(false);
      }
    }
  }, []);

  const retry = useCallback(() => {
    void loadTrips('initial');
  }, [loadTrips]);

  const refresh = useCallback(
    (options?: { silent?: boolean }) => loadTrips(options?.silent ? 'silent' : 'refresh'),
    [loadTrips],
  );

  useEffect(() => {
    const listener: TripListener = (voteUpdate) => {
      if (voteUpdate) {
        setResult((prev) => {
          if (prev.status !== 'ready') return prev;
          return {
            ...prev,
            trips: prev.trips.map((trip) =>
              trip.id === voteUpdate.tripId
                ? applyOptimisticVoteUpdate(
                    trip,
                    voteUpdate.placesLeft,
                    prev.userId,
                    prev.user,
                  )
                : trip,
            ),
          };
        });
        return;
      }
      void loadTrips('silent');
    };

    tripListeners.add(listener);
    return () => {
      tripListeners.delete(listener);
    };
  }, [loadTrips]);

  useEffect(() => {
    let cancelled = false;
    const reqId = (requestIdRef.current += 1);

    fetchUserTrips()
      .then(({ userId, user, trips }) => {
        if (cancelled || !mountedRef.current || reqId !== requestIdRef.current) return;
        setResult({ status: 'ready', trips, user, userId });
      })
      .catch(() => {
        if (cancelled || !mountedRef.current || reqId !== requestIdRef.current) return;
        setResult((prev) => ({ ...prev, status: 'error', trips: [] }));
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const nextUp = pickNextUp(result.trips);

  return {
    status: result.status,
    trips: result.trips,
    nextUp,
    user: result.user,
    refreshing,
    refresh,
    retry,
  };
}

export type TripDetailStatus = 'loading' | 'error' | 'not-found' | 'ready';

export interface TripDetailState {
  status: TripDetailStatus;
  trip: Trip | null;
  isAdmin: boolean;
  isCreator: boolean;
  currentUserId: string | null;
  refreshing: boolean;
  refresh: (options?: { silent?: boolean }) => Promise<void>;
  retry: () => void;
  addMember: (member: TripMember) => void;
}

/**
 * Builds the deep link encoded in a trip's QR code and Share sheet.
 */
export function buildTripInviteLink(inviteCode: string): string {
  const normalized = inviteCode.trim().toUpperCase();
  return `roamies://trips/join?code=${encodeURIComponent(normalized)}`;
}

/**
 * Extracts a 6-character alphanumeric invite code from a trip QR / deep link
 * (`roamies://trips/join?code=DOLO27`, `roamies://trip/join?...&code=DOLO27`)
 * or a raw 6-character code string. Returns null if invalid.
 */
export function parseTripInviteCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const rawCodeMatch = /^[A-Za-z0-9]{6}$/.exec(trimmed);
  if (rawCodeMatch) {
    return trimmed.toUpperCase();
  }

  const queryMatch = /[?&]code=([A-Za-z0-9]{6})(?:&|$)/i.exec(trimmed);
  if (queryMatch) {
    return queryMatch[1].toUpperCase();
  }

  return null;
}

/**
 * Extracts the user ID from a Roamies profile QR payload (`roamies://user/<id>`).
 * Returns null for any other QR format.
 */
export function parseRoamieQrUserId(raw: string): string | null {
  const trimmed = raw.trim();
  const prefix = 'roamies://user/';
  if (!trimmed.startsWith(prefix)) return null;
  const userId = trimmed.slice(prefix.length).trim();
  if (!userId || userId.includes('/')) return null;
  return userId;
}

function toInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export type InviteMemberResult =
  | { ok: true; member: TripMember; alreadyMember: boolean }
  | { ok: false; error: string };

/**
 * Adds a scanned user to a trip in Supabase.
 */
export async function addMemberFromQr(
  tripId: string,
  userId: string,
): Promise<InviteMemberResult> {
  if (!UUID_REGEX.test(tripId) || !UUID_REGEX.test(userId)) {
    return { ok: false, error: 'Invalid trip or user identifier.' };
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, full_name, avatar_path')
    .eq('id', userId)
    .maybeSingle();

  if (profileError) {
    return { ok: false, error: profileError.message };
  }

  const { error: insertError } = await supabase
    .from('trip_members')
    .insert({ trip_id: tripId, user_id: userId });

  // Postgres 23505 = unique_violation (user is already a member).
  const alreadyMember = insertError?.code === '23505';
  if (insertError && !alreadyMember) {
    return { ok: false, error: insertError.message };
  }

  const displayName = profile?.full_name ?? 'Roamie friend';
  notifyTripListeners();
  return {
    ok: true,
    alreadyMember,
    member: {
      id: userId,
      name: displayName,
      initials: toInitials(displayName),
      avatarUrl: getAvatarUrl(profile?.avatar_path),
      finishedVoting: false,
    },
  };
}

export async function createTrip(input: {
  name: string;
  city: string;
  country?: string | null;
  description?: string | null;
  startDate?: string | null;
  endDate?: string | null;
}): Promise<{ ok: true; tripId: string } | { ok: false; error: string }> {
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    return { ok: false, error: 'You must be signed in to create a trip.' };
  }

  const { data, error } = await supabase
    .from('trips')
    .insert({
      name: input.name.trim(),
      city: input.city.trim(),
      country: input.country?.trim() || null,
      description: input.description?.trim() || null,
      start_date: input.startDate ?? null,
      end_date: input.endDate ?? null,
      created_by: user.id,
    })
    .select('id')
    .single();

  if (error || !data) {
    return { ok: false, error: error?.message ?? 'Could not create trip.' };
  }

  notifyTripListeners();
  return { ok: true, tripId: data.id };
}

export async function updateTripDates(
  tripId: string,
  startDate: string | null,
  endDate: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await supabase
    .from('trips')
    .update({ start_date: startDate, end_date: endDate })
    .eq('id', tripId);

  if (error) {
    return { ok: false, error: error.message };
  }

  notifyTripListeners();
  return { ok: true };
}

export async function updateTripDetails(
  tripId: string,
  input: {
    name: string;
    city: string;
    country: string | null;
    description: string | null;
    startDate: string | null;
    endDate: string | null;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await supabase
    .from('trips')
    .update({
      name: input.name.trim(),
      city: input.city.trim(),
      country: input.country?.trim() || null,
      description: input.description?.trim() || null,
      start_date: input.startDate,
      end_date: input.endDate,
    })
    .eq('id', tripId);

  if (error) {
    return { ok: false, error: error.message };
  }

  notifyTripListeners();
  return { ok: true };
}

export async function fetchTripPlacesList(tripId: string): Promise<TripPlaceItem[]> {
  if (!UUID_REGEX.test(tripId)) return [];

  const { data, error } = await supabase
    .from('trip_places')
    .select('is_must, places(id, name, category, lat, lng, image_url, image_credit)') // CAMBIADO
    .eq('trip_id', tripId);

  if (error || !Array.isArray(data)) return [];

  const items: TripPlaceItem[] = [];
  for (const row of data as {
    is_must: boolean;
    places: {
      id: string;
      name: string;
      category: PlaceCategory;
      lat: number;
      lng: number;
      image_url: string | null;      // NUEVO
      image_credit: string | null;   // NUEVO
    } | {
      id: string;
      name: string;
      category: PlaceCategory;
      lat: number;
      lng: number;
      image_url: string | null;      // NUEVO
      image_credit: string | null;   // NUEVO
    }[] | null;
  }[]) {
    const place = Array.isArray(row.places) ? row.places[0] : row.places;
    if (!place) continue;
    items.push({
      placeId: place.id,
      name: place.name,
      category: place.category,
      lat: place.lat,
      lng: place.lng,
      isMust: Boolean(row.is_must),
      imageUrl: place.image_url ?? null,        // NUEVO
      imageCredit: place.image_credit ?? null,  // NUEVO
    });
  }
  return items;
}

export async function addPlaceToTrip(
  tripId: string,
  place: {
    placeId: string;
    city: string;
    name: string;
    category: PlaceCategory;
    lat: number;
    lng: number;
    isMust: boolean;
    openingHours?: string | null;
    description?: string | null;
    imageUrl?: string | null;
    imageCredit?: string | null;
  },
): Promise<{ ok: true; placeId: string } | { ok: false; error: string }> {
  const { data, error } = await supabase.rpc('add_place_to_trip', {
    p_trip_id: tripId,
    p_place_id: place.placeId,
    p_city: place.city,
    p_name: place.name,
    p_category: place.category,
    p_lat: place.lat,
    p_lng: place.lng,
    p_is_must: place.isMust,
    p_opening_hours: place.openingHours ?? null,
    p_description: place.description ?? null,
    p_image_url: place.imageUrl ?? null,
    p_image_credit: place.imageCredit ?? null,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  notifyTripListeners();
  return { ok: true, placeId: String(data ?? place.placeId) };
}

export async function removePlaceFromTrip(
  tripId: string,
  placeId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await supabase.rpc('remove_place_from_trip', {
    p_trip_id: tripId,
    p_place_id: placeId,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  notifyTripListeners();
  return { ok: true };
}

export async function deleteTrip(
  tripId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const { error } = await supabase.from('trips').delete().eq('id', tripId);

  if (error) {
    return { ok: false, error: error.message };
  }

  notifyTripListeners();
  return { ok: true };
}

export async function joinTripByCode(
  code: string,
): Promise<{ ok: true; tripId: string } | { ok: false; error: string }> {
  const { data, error } = await supabase.rpc('join_trip_by_code', {
    p_code: code,
  });

  if (error || !data) {
    return { ok: false, error: error?.message ?? 'Invalid invite code.' };
  }

  notifyTripListeners();
  return { ok: true, tripId: String(data) };
}

/**
 * Keeps mounted trip hooks in step with the user's swiping.
 */
export function syncTripVoteProgress(tripId: string, placesLeft: number): void {
  notifyTripListeners({ tripId, placesLeft });
}

/**
 * Loads a single trip by id from Supabase.
 */
export function useTrip(id: string | undefined): TripDetailState {
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const [refreshing, setRefreshing] = useState(false);
  const [result, setResult] = useState<{
    id: string | null;
    status: TripDetailStatus;
    trip: Trip | null;
    userId: string | null;
  }>({
    id: null,
    status: 'loading',
    trip: null,
    userId: null,
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadTrip = useCallback(
    async (mode: 'initial' | 'refresh' | 'silent') => {
      if (!id) {
        setRefreshing(false);
        return;
      }

      const reqId = (requestIdRef.current += 1);

      if (mode === 'initial') {
        setResult((prev) => ({ ...prev, id, status: 'loading' }));
      } else if (mode === 'refresh') {
        setRefreshing(true);
      }

      try {
        const { userId, trip } = await fetchSingleTrip(id);
        if (!mountedRef.current || reqId !== requestIdRef.current) return;
        setResult({
          id,
          status: trip ? 'ready' : 'not-found',
          trip,
          userId,
        });
      } catch {
        if (!mountedRef.current || reqId !== requestIdRef.current) return;
        if (mode === 'initial') {
          setResult({ id, status: 'error', trip: null, userId: null });
        } else {
          setResult((prev) =>
            prev.id === id && prev.status === 'ready'
              ? prev
              : { id, status: 'error', trip: null, userId: null },
          );
        }
      } finally {
        if (mode === 'refresh' && mountedRef.current && reqId === requestIdRef.current) {
          setRefreshing(false);
        }
      }
    },
    [id],
  );

  useEffect(() => {
    const listener: TripListener = (voteUpdate) => {
      if (voteUpdate) {
        if (voteUpdate.tripId !== id) return;
        setResult((prev) => {
          if (!prev.trip) return prev;
          return {
            ...prev,
            trip: applyOptimisticVoteUpdate(
              prev.trip,
              voteUpdate.placesLeft,
              prev.userId,
              DEFAULT_CURRENT_USER,
            ),
          };
        });
        return;
      }
      void loadTrip('silent');
    };

    tripListeners.add(listener);
    return () => {
      tripListeners.delete(listener);
    };
  }, [id, loadTrip]);

  const retry = useCallback(() => {
    void loadTrip('initial');
  }, [loadTrip]);

  const refresh = useCallback(
    (options?: { silent?: boolean }) => loadTrip(options?.silent ? 'silent' : 'refresh'),
    [loadTrip],
  );

  const addMember = useCallback((member: TripMember) => {
    setResult((prev) => {
      if (!prev.trip) return prev;
      if (prev.trip.members.some((existing) => existing.id === member.id)) {
        return prev;
      }
      return {
        ...prev,
        trip: {
          ...prev.trip,
          members: [...prev.trip.members, member],
        },
      };
    });
  }, []);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const reqId = (requestIdRef.current += 1);

    fetchSingleTrip(id)
      .then(({ userId, trip }) => {
        if (cancelled || !mountedRef.current || reqId !== requestIdRef.current) return;
        setResult({
          id,
          status: trip ? 'ready' : 'not-found',
          trip,
          userId,
        });
      })
      .catch(() => {
        if (cancelled || !mountedRef.current || reqId !== requestIdRef.current) return;
        setResult({ id, status: 'error', trip: null, userId: null });
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  const matchesId = Boolean(id && result.id === id);
  const currentUserId = matchesId ? result.userId : null;
  const isCreator = Boolean(
    matchesId &&
      result.userId &&
      result.trip?.createdBy &&
      result.userId === result.trip.createdBy,
  );
  const currentMember =
    matchesId && result.userId
      ? result.trip?.members.find((member) => member.id === result.userId)
      : undefined;
  const isAdmin = currentMember?.role ? currentMember.role === 'admin' : isCreator;

  return {
    status: !id ? 'not-found' : matchesId ? result.status : 'loading',
    trip: matchesId ? result.trip : null,
    isAdmin,
    isCreator,
    currentUserId,
    refreshing: !id ? false : refreshing,
    refresh,
    retry,
    addMember,
  };
}
