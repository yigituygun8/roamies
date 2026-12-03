import { useCallback, useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';
import type { CurrentUser, Trip, TripMember, TripStatus } from '@/types/trip';

/**
 * Trip data for the home screen.
 *
 * TEMPORARY: everything below the type imports is mock data so the UI can be
 * built before the Supabase tables exist. `useTrips` is the only thing the
 * screens call, so swapping the mock source for a query (and the member/vote
 * mapping) touches this file and nothing else.
 */

export const MOCK_USER: CurrentUser = { name: 'Osman', initials: 'OS' };

export const mockTrips: Trip[] = [
  {
    id: 'trip-paris-may',
    city: 'Paris',
    country: 'France',
    dateLabel: '14-18 May',
    startDate: '2027-05-14',
    endDate: '2027-05-18',
    status: 'voting',
    cover: require('@/assets/images/auth/welcome.jpg'),
    placesLeft: 3,
    members: [
      { id: 'u-osman', name: 'Osman', initials: 'OS', finishedVoting: false },
      { id: 'u-mia', name: 'Mia', initials: 'MK', finishedVoting: true },
      { id: 'u-jonas', name: 'Jonas', initials: 'JS', finishedVoting: true },
      { id: 'u-nuha', name: 'Nuha', initials: 'ND', finishedVoting: true },
      { id: 'u-deniz', name: 'Deniz', initials: 'DK', finishedVoting: false },
    ],
  },
  {
    id: 'trip-venice-june',
    city: 'Venice',
    country: 'Italy',
    dateLabel: '2-6 Jun',
    startDate: '2027-06-02',
    endDate: '2027-06-06',
    status: 'waiting',
    cover: require('@/assets/images/onboarding/swipe.jpg'),
    placesLeft: 0,
    members: [
      { id: 'u-osman', name: 'Osman', initials: 'OS', finishedVoting: true },
      { id: 'u-mia', name: 'Mia', initials: 'MK', finishedVoting: true },
      { id: 'u-jonas', name: 'Jonas', initials: 'JS', finishedVoting: true },
    ],
  },
  {
    id: 'trip-dolomites-july',
    city: 'Dolomites',
    country: 'Italy',
    dateLabel: '20-24 Jul',
    startDate: '2027-07-20',
    endDate: '2027-07-24',
    status: 'ready',
    cover: require('@/assets/images/onboarding/fair.jpg'),
    placesLeft: 0,
    members: [
      { id: 'u-osman', name: 'Osman', initials: 'OS', finishedVoting: true },
      { id: 'u-mia', name: 'Mia', initials: 'MK', finishedVoting: true },
      { id: 'u-jonas', name: 'Jonas', initials: 'JS', finishedVoting: true },
      { id: 'u-nuha', name: 'Nuha', initials: 'ND', finishedVoting: true },
      { id: 'u-deniz', name: 'Deniz', initials: 'DK', finishedVoting: true },
    ],
  },
  {
    id: 'trip-lisbon-sept',
    city: 'Lisbon',
    country: 'Portugal',
    dateLabel: null,
    startDate: null,
    endDate: null,
    status: 'no-dates',
    cover: null,
    placesLeft: 0,
    members: [
      { id: 'u-osman', name: 'Osman', initials: 'OS', finishedVoting: false },
      { id: 'u-mia', name: 'Mia', initials: 'MK', finishedVoting: false },
      { id: 'u-nuha', name: 'Nuha', initials: 'ND', finishedVoting: false },
      { id: 'u-deniz', name: 'Deniz', initials: 'DK', finishedVoting: false },
    ],
  },
  {
    id: 'trip-vienna-oct',
    city: 'Vienna',
    country: 'Austria',
    dateLabel: '3-7 Oct',
    startDate: '2027-10-03',
    endDate: '2027-10-07',
    status: 'building',
    cover: null,
    placesLeft: 0,
    members: [
      { id: 'u-osman', name: 'Osman', initials: 'OS', finishedVoting: true },
      { id: 'u-mia', name: 'Mia', initials: 'MK', finishedVoting: true },
      { id: 'u-jonas', name: 'Jonas', initials: 'JS', finishedVoting: true },
      { id: 'u-nuha', name: 'Nuha', initials: 'ND', finishedVoting: true },
    ],
  },
  {
    id: 'trip-rome-april',
    city: 'Rome',
    country: 'Italy',
    dateLabel: '12-16 Apr',
    startDate: '2026-04-12',
    endDate: '2026-04-16',
    status: 'past',
    cover: null,
    placesLeft: 0,
    members: [
      { id: 'u-osman', name: 'Osman', initials: 'OS', finishedVoting: true },
      { id: 'u-mia', name: 'Mia', initials: 'MK', finishedVoting: true },
      { id: 'u-jonas', name: 'Jonas', initials: 'JS', finishedVoting: true },
    ],
  },
];

/**
 * DEMO SWITCHES. Change these, reload, and you get a different screen state
 * without touching the components. Delete them together with the mocks.
 */
export type MockScenario = 'populated' | 'empty' | 'loading' | 'error';
export const MOCK_SCENARIO: MockScenario = 'populated';
/** Set to a trip id to force it into the hero, e.g. 'trip-rome-april'. */
export const MOCK_NEXT_UP_ID: string | null = null;
const MOCK_LATENCY_MS = 700;

export type TripsStatus = 'loading' | 'error' | 'ready';

export interface TripsState {
  status: TripsStatus;
  trips: Trip[];
  /** The single trip that needs the user now, or null when there is no trip. */
  nextUp: Trip | null;
  user: CurrentUser;
  retry: () => void;
}

/** "Act now" order: places to swipe beats a missing date beats waiting. */
const NEXT_UP_RANK: Record<TripStatus, number> = {
  voting: 0,
  'no-dates': 1,
  waiting: 2,
  building: 3,
  ready: 4,
  past: 5,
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
 * can never disagree. Labels name the result ("Swipe 3 places left") instead of
 * a vague "Continue".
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
    case 'voting':
      return {
        heroChip: `${done} of ${total} Roamies voted`,
        cardChip: `${done} of ${total} voted`,
        tone: 'accent',
        action: {
          label:
            "Continue swiping",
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
    case 'ready':
      return {
        heroChip: 'Your plan is ready',
        cardChip: 'Plan ready',
        tone: 'accent',
        action: { label: 'See route', variant: 'accent' },
      };
    case 'past':
      return {
        heroChip: 'Last trip',
        cardChip: 'Past trip',
        tone: 'muted',
        action: { label: 'Relive your memories', variant: 'accent' },
      };
  }
}

/**
 * Simulates the data fetch so the loading skeleton is real during demos.
 * Replaced by a Supabase query once the trips tables exist.
 */
export function useTrips(): TripsState {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ status: TripsStatus; trips: Trip[] }>({
    status: 'loading',
    trips: [],
  });

  useEffect(() => {
    const listener = () =>
      setResult((prev) =>
        prev.status === 'ready' && MOCK_SCENARIO === 'populated'
          ? { status: 'ready', trips: [...mockTrips] }
          : prev,
      );
    tripListeners.add(listener);
    return () => {
      tripListeners.delete(listener);
    };
  }, []);

  const retry = useCallback(() => {
    setResult({ status: 'loading', trips: [] });
    setAttempt((value) => value + 1);
  }, []);

  useEffect(() => {
    if (MOCK_SCENARIO === 'loading') return;

    const timer = setTimeout(() => {
      if (MOCK_SCENARIO === 'error') {
        setResult({ status: 'error', trips: [] });
        return;
      }
      setResult({
        status: 'ready',
        trips: MOCK_SCENARIO === 'empty' ? [] : [...mockTrips],
      });
    }, MOCK_LATENCY_MS);

    return () => clearTimeout(timer);
  }, [attempt]);

  const nextUp = MOCK_NEXT_UP_ID
    ? (result.trips.find((trip) => trip.id === MOCK_NEXT_UP_ID) ?? null)
    : pickNextUp(result.trips);

  return {
    status: result.status,
    trips: result.trips,
    nextUp,
    user: MOCK_USER,
    retry,
  };
}

export type TripDetailStatus = 'loading' | 'error' | 'not-found' | 'ready';

export interface TripDetailState {
  status: TripDetailStatus;
  trip: Trip | null;
  retry: () => void;
  addMember: (member: TripMember) => void;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const tripListeners = new Set<() => void>();

function notifyTripListeners() {
  tripListeners.forEach((listener) => listener());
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
 * Adds a scanned user to a trip.
 *
 * Uses Supabase when both `tripId` and `userId` are UUIDs, and falls back to
 * updating the in-memory mock trip during local UI demos.
 */
export async function addMemberFromQr(
  tripId: string,
  userId: string,
): Promise<InviteMemberResult> {
  const mockTrip = mockTrips.find((trip) => trip.id === tripId);
  if (mockTrip) {
    const existing = mockTrip.members.find((member) => member.id === userId);
    if (existing) {
      return { ok: true, member: existing, alreadyMember: true };
    }
  }

  if (UUID_REGEX.test(tripId) && UUID_REGEX.test(userId)) {
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, full_name')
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
    return {
      ok: true,
      alreadyMember,
      member: {
        id: userId,
        name: displayName,
        initials: toInitials(displayName),
        finishedVoting: false,
      },
    };
  }

  // Mock trip fallback when testing with local mock trips (e.g. `trip-paris-may`).
  let displayName = `Friend ${userId.slice(0, 4)}`;
  if (UUID_REGEX.test(userId)) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('id', userId)
      .maybeSingle();
    if (profile?.full_name) {
      displayName = profile.full_name;
    }
  }

  const member: TripMember = {
    id: userId,
    name: displayName,
    initials: toInitials(displayName),
    finishedVoting: false,
  };

  if (mockTrip) {
    const index = mockTrips.indexOf(mockTrip);
    mockTrips[index] = { ...mockTrip, members: [...mockTrip.members, member] };
    notifyTripListeners();
  }

  return { ok: true, member, alreadyMember: false };
}

/**
 * Keeps the mock trip in step with the user's swiping.
 *
 * Updates `placesLeft`, the current user's `finishedVoting` flag, and the
 * `voting`/`waiting`/`ready` status, then notifies listeners so Home, Trip
 * Details and Lobby re-render without a refetch.
 */
export function syncTripVoteProgress(tripId: string, placesLeft: number): void {
  const index = mockTrips.findIndex((item) => item.id === tripId);
  if (index === -1) return;

  const trip = mockTrips[index];
  const safePlacesLeft = Math.max(0, placesLeft);

  // Replace the trip and member objects instead of mutating them: React and the
  // React Compiler memoise by identity, so in-place edits left Home stale.
  const members = trip.members.map((member) =>
    member.name === MOCK_USER.name || member.initials === MOCK_USER.initials
      ? { ...member, finishedVoting: safePlacesLeft === 0 }
      : member,
  );

  let status = trip.status;
  if (status === 'voting' && safePlacesLeft === 0) {
    status = members.every((member) => member.finishedVoting) ? 'ready' : 'waiting';
  } else if (
    safePlacesLeft > 0 &&
    (status === 'waiting' || status === 'ready' || status === 'building')
  ) {
    // Undo after a revealed round must put the trip back into voting.
    status = 'voting';
  }

  mockTrips[index] = { ...trip, placesLeft: safePlacesLeft, status, members };
  notifyTripListeners();
}

/**
 * Loads a single trip by id, matching `useTrips()`'s mock-backed lifecycle
 * so swapping to a Supabase query later stays isolated to this file.
 */
export function useTrip(id: string | undefined): TripDetailState {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ status: TripDetailStatus; trip: Trip | null }>({
    status: 'loading',
    trip: null,
  });

  // Votes mutate `mockTrips` in place; refresh the visible trip immediately so
  // Trip Details never lags behind the lobby.
  useEffect(() => {
    const listener = () =>
      setResult((prev) => {
        const match = id ? mockTrips.find((trip) => trip.id === id) : null;
        if (!match) return prev;
        return { status: 'ready', trip: { ...match, members: [...match.members] } };
      });
    tripListeners.add(listener);
    return () => {
      tripListeners.delete(listener);
    };
  }, [id]);

  const retry = useCallback(() => {
    setResult({ status: 'loading', trip: null });
    setAttempt((value) => value + 1);
  }, []);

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
    if (MOCK_SCENARIO === 'loading') return;

    const timer = setTimeout(() => {
      if (MOCK_SCENARIO === 'error') {
        setResult({ status: 'error', trip: null });
        return;
      }
      if (!id || MOCK_SCENARIO === 'empty') {
        setResult({ status: 'not-found', trip: null });
        return;
      }
      const match = mockTrips.find((trip) => trip.id === id) ?? null;
      setResult({
        status: match ? 'ready' : 'not-found',
        trip: match ? { ...match, members: [...match.members] } : null,
      });
    }, MOCK_LATENCY_MS);

    return () => clearTimeout(timer);
  }, [attempt, id]);

  return {
    status: result.status,
    trip: result.trip,
    retry,
    addMember,
  };
}
