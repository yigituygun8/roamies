import { act, renderHook, waitFor } from '@testing-library/react-native';

import { fetchProfile } from '@/lib/profile';
import { supabase } from '@/lib/supabase';
import {
  addPlaceToTrip,
  buildTripInviteLink,
  clearGeneratedTripItineraries,
  createTrip,
  deleteTrip,
  deriveTripStatus,
  formatDateLabel,
  formatFriendCount,
  getTripStatusView,
  getVoteProgress,
  joinTripByCode,
  mapTripRowToTrip,
  markTripItineraryState,
  parseRoamieQrUserId,
  parseTripInviteCode,
  pickNextUp,
  removePlaceFromTrip,
  updateTripDates,
  updateTripDetails,
  useTrip,
  useTrips,
} from '@/lib/trips';
import type { Trip, TripMember, TripStatus } from '@/types/trip';

jest.mock('@/lib/profile', () => ({
  fetchProfile: jest.fn(),
  getAvatarUrl: jest.fn(() => null),
}));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getUser: jest.fn() },
    from: jest.fn(),
    rpc: jest.fn(),
  },
}));

function makeMember(
  id: string,
  finishedVoting: boolean,
  name = `User ${id}`,
): TripMember {
  return {
    id,
    name,
    initials: name.slice(0, 2).toUpperCase(),
    finishedVoting,
  };
}

function makeTrip(
  overrides: Partial<Trip> & { status?: TripStatus } = {},
): Trip {
  return {
    id: 'trip-1',
    city: 'Vienna',
    country: 'Austria',
    dateLabel: '10-14 May',
    startDate: '2027-05-10',
    endDate: '2027-05-14',
    status: 'voting',
    cover: null,
    placesLeft: 2,
    members: [makeMember('u1', false), makeMember('u2', true)],
    ...overrides,
  };
}

describe('pickNextUp', () => {
  it('returns null when trips array is empty', () => {
    expect(pickNextUp([])).toBeNull();
  });

  it('picks the highest-priority status (voting > no-dates > no-places > waiting > building > ready > past)', () => {
    const past = makeTrip({ id: 'past', status: 'past' });
    const ready = makeTrip({ id: 'ready', status: 'ready' });
    const building = makeTrip({ id: 'building', status: 'building' });
    const waiting = makeTrip({ id: 'waiting', status: 'waiting' });
    const noPlaces = makeTrip({ id: 'no-places', status: 'no-places' });
    const noDates = makeTrip({ id: 'no-dates', status: 'no-dates' });
    const voting = makeTrip({ id: 'voting', status: 'voting' });

    expect(pickNextUp([past, ready, building, waiting, noPlaces, noDates])?.id).toBe(
      'no-dates',
    );
    expect(pickNextUp([past, ready, building, waiting, noPlaces])?.id).toBe(
      'no-places',
    );
    expect(pickNextUp([past, waiting, building])?.id).toBe('waiting');
    expect(pickNextUp([past, ready, building])?.id).toBe('building');
    expect(pickNextUp([past, ready])?.id).toBe('ready');
    expect(pickNextUp([past, voting, noDates])?.id).toBe('voting');
  });

  it('does not mutate the input trips array order', () => {
    const trips = [
      makeTrip({ id: 'first-past', status: 'past' }),
      makeTrip({ id: 'second-voting', status: 'voting' }),
    ];

    const picked = pickNextUp(trips);

    expect(picked?.id).toBe('second-voting');
    expect(trips.map((t) => t.id)).toEqual(['first-past', 'second-voting']);
  });
});

describe('getVoteProgress', () => {
  it('counts members who finished voting out of total members', () => {
    const trip = makeTrip({
      members: [
        makeMember('1', true),
        makeMember('2', false),
        makeMember('3', true),
      ],
    });

    expect(getVoteProgress(trip)).toEqual({ done: 2, total: 3 });
  });

  it('handles a trip with zero members', () => {
    const trip = makeTrip({ members: [] });
    expect(getVoteProgress(trip)).toEqual({ done: 0, total: 0 });
  });
});

describe('formatFriendCount', () => {
  it('uses singular only for 1 and plural for 0 or > 1', () => {
    expect(formatFriendCount(0)).toBe('0 friends');
    expect(formatFriendCount(1)).toBe('1 friend');
    expect(formatFriendCount(2)).toBe('2 friends');
    expect(formatFriendCount(10)).toBe('10 friends');
  });
});

describe('getTripStatusView', () => {
  const members = [
    makeMember('1', true),
    makeMember('2', true),
    makeMember('3', false),
  ];

  it('returns expected copy and tone for all 7 trip statuses', () => {
    expect(
      getTripStatusView(makeTrip({ status: 'no-dates', members })),
    ).toEqual({
      heroChip: 'No dates yet',
      cardChip: 'Pick dates',
      tone: 'accent',
      action: { label: 'Set dates', variant: 'accent' },
    });

    expect(
      getTripStatusView(makeTrip({ status: 'no-places', members })),
    ).toEqual({
      heroChip: 'No places yet',
      cardChip: 'Add places',
      tone: 'accent',
      action: { label: 'Add activities', variant: 'accent' },
    });

    expect(getTripStatusView(makeTrip({ status: 'voting', members }))).toEqual({
      heroChip: '2 of 3 Roamies voted',
      cardChip: '2 of 3 voted',
      tone: 'accent',
      action: { label: 'Continue swiping', variant: 'accent' },
    });

    expect(getTripStatusView(makeTrip({ status: 'waiting', members }))).toEqual(
      {
        heroChip: '2 of 3 voted',
        cardChip: '2 of 3 voted',
        tone: 'muted',
        action: { label: 'View votes', variant: 'accent' },
      },
    );

    expect(
      getTripStatusView(makeTrip({ status: 'building', members })),
    ).toEqual({
      heroChip: 'Building your plan',
      cardChip: 'Building plan',
      tone: 'muted',
      action: { label: 'Building your plan', variant: 'accent', busy: true },
    });

    clearGeneratedTripItineraries();

    expect(getTripStatusView(makeTrip({ status: 'ready', members }))).toEqual({
      heroChip: 'All votes counted',
      cardChip: 'Votes counted',
      tone: 'accent',
      action: { label: 'View itinerary', variant: 'accent' },
    });

    expect(
      getTripStatusView(makeTrip({ status: 'ready', hasItinerary: true, members })),
    ).toEqual({
      heroChip: 'Your plan is ready',
      cardChip: 'Plan ready',
      tone: 'accent',
      action: { label: 'See route', variant: 'accent' },
    });

    markTripItineraryState('trip-1', true);
    expect(getTripStatusView(makeTrip({ id: 'trip-1', status: 'ready', members }))).toEqual({
      heroChip: 'Your plan is ready',
      cardChip: 'Plan ready',
      tone: 'accent',
      action: { label: 'See route', variant: 'accent' },
    });
    clearGeneratedTripItineraries();

    expect(getTripStatusView(makeTrip({ status: 'past', members }))).toEqual({
      heroChip: 'Last trip',
      cardChip: 'Past trip',
      tone: 'muted',
      action: { label: 'Relive your memories', variant: 'accent' },
    });
  });
});

describe('parseRoamieQrUserId', () => {
  it('extracts userId from a valid roamies QR payload and trims surrounding whitespace', () => {
    expect(parseRoamieQrUserId('roamies://user/u-123')).toBe('u-123');
    expect(
      parseRoamieQrUserId('  roamies://user/550e8400-e29b-41d4-a716-446655440000  '),
    ).toBe('550e8400-e29b-41d4-a716-446655440000');
  });

  it('returns null for non-roamies URLs, empty userId, or nested paths', () => {
    expect(parseRoamieQrUserId('')).toBeNull();
    expect(parseRoamieQrUserId('   ')).toBeNull();
    expect(parseRoamieQrUserId('https://roamies.app/user/123')).toBeNull();
    expect(parseRoamieQrUserId('roamies://trip/123')).toBeNull();
    expect(parseRoamieQrUserId('roamies://user/')).toBeNull();
    expect(parseRoamieQrUserId('roamies://user/   ')).toBeNull();
    expect(parseRoamieQrUserId('roamies://user/123/extra')).toBeNull();
  });
});

describe('formatDateLabel', () => {
  it('formats same-month and cross-month date ranges and returns null when incomplete', () => {
    expect(formatDateLabel('2027-05-14', '2027-05-18')).toBe('14-18 May');
    expect(formatDateLabel('2027-05-30', '2027-06-02')).toBe('30 May - 2 Jun');
    expect(formatDateLabel(null, '2027-05-18')).toBeNull();
    expect(formatDateLabel('2027-05-14', null)).toBeNull();
  });
});

describe('deriveTripStatus', () => {
  const doneMember = makeMember('u1', true);
  const pendingMember = makeMember('u2', false);

  it('derives no-dates, past, no-places, voting, waiting, and ready statuses', () => {
    expect(
      deriveTripStatus({
        startDate: null,
        endDate: null,
        placesLeft: 0,
        members: [doneMember],
        todayIso: '2027-01-01',
      }),
    ).toBe('no-dates');

    expect(
      deriveTripStatus({
        startDate: '2026-04-12',
        endDate: '2026-04-16',
        placesLeft: 3,
        members: [pendingMember],
        todayIso: '2027-01-01',
      }),
    ).toBe('past');

    expect(
      deriveTripStatus({
        startDate: '2027-05-14',
        endDate: '2027-05-18',
        placesLeft: 0,
        members: [pendingMember],
        hasPlaces: false,
        todayIso: '2027-01-01',
      }),
    ).toBe('no-places');

    expect(
      deriveTripStatus({
        startDate: '2027-05-14',
        endDate: '2027-05-18',
        placesLeft: 2,
        members: [pendingMember],
        todayIso: '2027-01-01',
      }),
    ).toBe('voting');

    expect(
      deriveTripStatus({
        startDate: '2027-05-14',
        endDate: '2027-05-18',
        placesLeft: 0,
        members: [doneMember, pendingMember],
        todayIso: '2027-01-01',
      }),
    ).toBe('waiting');

    expect(
      deriveTripStatus({
        startDate: '2027-05-14',
        endDate: '2027-05-18',
        placesLeft: 0,
        members: [doneMember],
        todayIso: '2027-01-01',
      }),
    ).toBe('ready');
  });
});

describe('mapTripRowToTrip', () => {
  it('maps Supabase trip row, member profiles, and vote counts into Trip', () => {
    const trip = mapTripRowToTrip({
      row: {
        id: 't1',
        name: 'Paris Spring',
        city: 'Paris',
        country: 'France',
        start_date: '2027-05-14',
        end_date: '2027-05-18',
        cover_url: null,
        invite_code: 'PARI27',
      },
      memberUserIds: ['u1', 'u2'],
      profilesById: new Map([
        ['u1', { id: 'u1', full_name: 'Yigit' }],
        ['u2', { id: 'u2', full_name: 'Test User' }],
      ]),
      totalPlacesInCity: 5,
      voteCountsByUserId: new Map([
        ['u1', 2],
        ['u2', 5],
      ]),
      currentUserId: 'u1',
      todayIso: '2027-01-01',
    });

    expect(trip.city).toBe('Paris');
    expect(trip.country).toBe('France');
    expect(trip.inviteCode).toBe('PARI27');
    expect(trip.dateLabel).toBe('14-18 May');
    expect(trip.placesLeft).toBe(3);
    expect(trip.status).toBe('voting');
    expect(trip.members).toEqual([
      {
        id: 'u1',
        name: 'Yigit',
        username: null,
        initials: 'YI',
        avatarUrl: null,
        role: 'member',
        finishedVoting: false,
      },
      {
        id: 'u2',
        name: 'Test User',
        username: null,
        initials: 'TU',
        avatarUrl: null,
        role: 'member',
        finishedVoting: true,
      },
    ]);
  });

  it('sets status to no-places when a trip has no explicit places', () => {
    const trip = mapTripRowToTrip({
      row: {
        id: 't2',
        name: 'Dolomites Hike',
        city: 'Dolomites',
        country: 'Italy',
        start_date: '2027-07-20',
        end_date: '2027-07-24',
        cover_url: null,
        invite_code: 'DOLO27',
      },
      memberUserIds: ['u1', 'u2'],
      profilesById: new Map(),
      totalPlacesInCity: 0,
      voteCountsByUserId: new Map(),
      currentUserId: 'u1',
      hasExplicitPlaces: false,
      todayIso: '2027-01-01',
    });

    expect(trip.status).toBe('no-places');
    expect(trip.placesLeft).toBe(0);
    expect(trip.members.every((m) => !m.finishedVoting)).toBe(true);
  });

  it('sets status to ready when a trip only has must-visit places', () => {
    const trip = mapTripRowToTrip({
      row: {
        id: 't3',
        name: 'Vienna Musts',
        city: 'Vienna',
        country: 'Austria',
        start_date: '2027-07-20',
        end_date: '2027-07-24',
        cover_url: null,
        invite_code: 'VIEN27',
      },
      memberUserIds: ['u1', 'u2'],
      profilesById: new Map(),
      totalPlacesInCity: 0,
      voteCountsByUserId: new Map(),
      currentUserId: 'u1',
      hasExplicitPlaces: true,
      todayIso: '2027-01-01',
    });

    expect(trip.status).toBe('ready');
    expect(trip.placesLeft).toBe(0);
    expect(trip.members.every((m) => m.finishedVoting)).toBe(true);
  });
});

describe('Supabase trip mutations', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('createTrip returns error when not signed in', async () => {
    (supabase.auth.getUser as jest.Mock).mockResolvedValue({
      data: { user: null },
      error: null,
    });

    const res = await createTrip({ name: 'Paris', city: 'Paris' });
    expect(res).toEqual({
      ok: false,
      error: 'You must be signed in to create a trip.',
    });
  });

  it('joinTripByCode calls join_trip_by_code RPC and returns tripId', async () => {
    (supabase.rpc as jest.Mock).mockResolvedValue({
      data: '00000000-0000-4000-8000-000000000003',
      error: null,
    });

    const res = await joinTripByCode('DOLO27');
    expect(supabase.rpc).toHaveBeenCalledWith('join_trip_by_code', {
      p_code: 'DOLO27',
    });
    expect(res).toEqual({
      ok: true,
      tripId: '00000000-0000-4000-8000-000000000003',
    });
  });

  it('updateTripDates updates start_date and end_date on trips', async () => {
    const eq = jest.fn().mockResolvedValue({ error: null });
    const update = jest.fn().mockReturnValue({ eq });
    (supabase.from as jest.Mock).mockReturnValue({ update });

    const res = await updateTripDates('trip-1', '2027-08-01', '2027-08-05');
    expect(supabase.from).toHaveBeenCalledWith('trips');
    expect(update).toHaveBeenCalledWith({
      start_date: '2027-08-01',
      end_date: '2027-08-05',
    });
    expect(eq).toHaveBeenCalledWith('id', 'trip-1');
    expect(res).toEqual({ ok: true });
  });
});

describe('trip invite link helpers', () => {
  it('buildTripInviteLink uppercases and trims the invite code', () => {
    expect(buildTripInviteLink(' dolo27 ')).toBe(
      'roamies://trips/join?code=DOLO27',
    );
  });

  it('parseTripInviteCode extracts codes from deep links, legacy links, and raw strings', () => {
    expect(parseTripInviteCode('roamies://trips/join?code=dolo27')).toBe('DOLO27');
    expect(
      parseTripInviteCode('roamies://trip/join?tripId=123&code=PARI27'),
    ).toBe('PARI27');
    expect(parseTripInviteCode('  vien27  ')).toBe('VIEN27');
    expect(parseTripInviteCode('roamies://user/123')).toBeNull();
    expect(parseTripInviteCode('too-short')).toBeNull();
    expect(parseTripInviteCode('')).toBeNull();
  });

  it('updateTripDetails updates all editable trip columns and notifies listeners', async () => {
    const eq = jest.fn().mockResolvedValue({ error: null });
    const update = jest.fn().mockReturnValue({ eq });
    (supabase.from as jest.Mock).mockReturnValue({ update });

    const res = await updateTripDetails('trip-1', {
      name: '  Spring in Vienna  ',
      city: 'Vienna',
      country: 'Austria',
      description: '  Museums and coffee  ',
      startDate: '2027-05-10',
      endDate: '2027-05-14',
    });

    expect(update).toHaveBeenCalledWith({
      name: 'Spring in Vienna',
      city: 'Vienna',
      country: 'Austria',
      description: 'Museums and coffee',
      start_date: '2027-05-10',
      end_date: '2027-05-14',
    });
    expect(eq).toHaveBeenCalledWith('id', 'trip-1');
    expect(res).toEqual({ ok: true });
  });

  it('addPlaceToTrip and removePlaceFromTrip call their RPCs', async () => {
    (supabase.rpc as jest.Mock).mockResolvedValueOnce({
      data: 'osm-n-1',
      error: null,
    });

    const addRes = await addPlaceToTrip('trip-1', {
      placeId: 'osm-n-1',
      city: 'Vienna',
      name: "St. Stephen's Cathedral",
      category: 'landmark',
      lat: 48.2085,
      lng: 16.3731,
      isMust: false,
    });
    expect(supabase.rpc).toHaveBeenCalledWith('add_place_to_trip', {
      p_trip_id: 'trip-1',
      p_place_id: 'osm-n-1',
      p_city: 'Vienna',
      p_name: "St. Stephen's Cathedral",
      p_category: 'landmark',
      p_lat: 48.2085,
      p_lng: 16.3731,
      p_is_must: false,
      p_opening_hours: null,
      p_description: null,
      p_image_url: null,
      p_image_credit: null,
    });
    expect(addRes).toEqual({ ok: true, placeId: 'osm-n-1' });

    (supabase.rpc as jest.Mock).mockResolvedValueOnce({
      data: null,
      error: null,
    });
    const removeRes = await removePlaceFromTrip('trip-1', 'osm-n-1');
    expect(supabase.rpc).toHaveBeenCalledWith('remove_place_from_trip', {
      p_trip_id: 'trip-1',
      p_place_id: 'osm-n-1',
    });
    expect(removeRes).toEqual({ ok: true });
  });

  it('deleteTrip deletes the trip by id', async () => {
    const eq = jest.fn().mockResolvedValue({ error: null });
    const del = jest.fn().mockReturnValue({ eq });
    (supabase.from as jest.Mock).mockReturnValue({ delete: del });

    const res = await deleteTrip('trip-1');
    expect(supabase.from).toHaveBeenCalledWith('trips');
    expect(del).toHaveBeenCalled();
    expect(eq).toHaveBeenCalledWith('id', 'trip-1');
    expect(res).toEqual({ ok: true });
  });
});

describe('useTrips and useTrip refresh behavior', () => {
  const TRIP_ID = '11111111-1111-4111-8111-111111111111';
  const USER_ID = '22222222-2222-4222-8222-222222222222';

  function mockTripQueries(getTripResult: () => Promise<{ data: unknown; error: unknown }>) {
    (supabase.auth.getUser as jest.Mock).mockResolvedValue({
      data: { user: { id: USER_ID, email: 'test@roamies.app' } },
      error: null,
    });
    (fetchProfile as jest.Mock).mockResolvedValue({
      id: USER_ID,
      fullName: 'Ada Lovelace',
      username: 'ada',
      email: 'test@roamies.app',
      avatarPath: null,
      avatarUrl: null,
      bio: '',
      homeCity: 'Vienna',
      travelStyle: null,
      dietaryPreferences: [],
    });
    (supabase.rpc as jest.Mock).mockResolvedValue({ data: [], error: null });
    (supabase.from as jest.Mock).mockImplementation((table: string) => {
      if (table === 'trips') {
        return {
          select: () => ({
            order: getTripResult,
            eq: () => ({ maybeSingle: getTripResult }),
          }),
        };
      }
      if (table === 'trip_members') {
        return {
          select: () => ({
            in: async () => ({
              data: [{ trip_id: TRIP_ID, user_id: USER_ID }],
              error: null,
            }),
          }),
        };
      }
      if (table === 'trip_places') {
        return {
          select: () => ({
            in: async () => ({
              data: [{ trip_id: TRIP_ID, is_must: false }],
              error: null,
            }),
          }),
        };
      }
      if (table === 'places') {
        return {
          select: () => ({
            in: async () => ({ data: [], error: null }),
          }),
        };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            in: async () => ({
              data: [{ id: USER_ID, full_name: 'Ada Lovelace' }],
              error: null,
            }),
          }),
        };
      }
      return { select: () => ({ in: async () => ({ data: [], error: null }) }) };
    });
  }

  it('useTrips.refresh toggles refreshing, updates no-dates -> voting without loading flash, and keeps data on error', async () => {
    const noDatesRow = {
      id: TRIP_ID,
      name: 'Vienna',
      city: 'Vienna',
      country: 'Austria',
      start_date: null,
      end_date: null,
      cover_url: null,
      created_by: USER_ID,
    };
    const datedRow = {
      ...noDatesRow,
      start_date: '2027-05-10',
      end_date: '2027-05-14',
    };

    let resolveNext: ((val: { data: unknown; error: unknown }) => void) | null = null;
    let callCount = 0;

    mockTripQueries(() => {
      callCount += 1;
      if (callCount === 1) {
        return Promise.resolve({ data: [noDatesRow], error: null });
      }
      return new Promise((resolve) => {
        resolveNext = resolve;
      });
    });

    const { result } = await renderHook(() => useTrips());

    await waitFor(() => {
      expect(result.current.status).toBe('ready');
    });
    expect(result.current.trips[0].status).toBe('no-dates');
    expect(result.current.refreshing).toBe(false);

    // Pull-to-refresh should set refreshing=true without reverting status to 'loading'.
    let refreshPromise!: Promise<void>;
    await act(async () => {
      refreshPromise = result.current.refresh();
    });
    expect(result.current.refreshing).toBe(true);
    expect(result.current.status).toBe('ready');

    await act(async () => {
      resolveNext?.({ data: [datedRow], error: null });
      await refreshPromise;
    });

    expect(result.current.refreshing).toBe(false);
    expect(result.current.status).toBe('ready');
    expect(result.current.trips[0].status).toBe('voting');
    expect(result.current.trips[0].dateLabel).toBe('10-14 May');

    // Refresh error preserves already-loaded trips.
    await act(async () => {
      refreshPromise = result.current.refresh();
    });
    await act(async () => {
      resolveNext?.({ data: null, error: { message: 'offline' } });
      await refreshPromise;
    });
    expect(result.current.refreshing).toBe(false);
    expect(result.current.status).toBe('ready');
    expect(result.current.trips[0].status).toBe('voting');

    // Silent refresh updates data without setting refreshing=true.
    await act(async () => {
      refreshPromise = result.current.refresh({ silent: true });
    });
    expect(result.current.refreshing).toBe(false);
    await act(async () => {
      resolveNext?.({ data: [noDatesRow], error: null });
      await refreshPromise;
    });
    expect(result.current.trips[0].status).toBe('no-dates');
  });

  it('useTrip.refresh updates trip state without flashing loading and preserves data on error', async () => {
    const noDatesRow = {
      id: TRIP_ID,
      name: 'Vienna',
      city: 'Vienna',
      country: 'Austria',
      start_date: null,
      end_date: null,
      cover_url: null,
      created_by: USER_ID,
    };
    const datedRow = {
      ...noDatesRow,
      start_date: '2027-06-01',
      end_date: '2027-06-05',
    };

    let resolveNext: ((val: { data: unknown; error: unknown }) => void) | null = null;
    let callCount = 0;

    mockTripQueries(() => {
      callCount += 1;
      if (callCount === 1) {
        return Promise.resolve({ data: noDatesRow, error: null });
      }
      return new Promise((resolve) => {
        resolveNext = resolve;
      });
    });

    const { result } = await renderHook(() => useTrip(TRIP_ID));

    await waitFor(() => {
      expect(result.current.status).toBe('ready');
    });
    expect(result.current.trip?.status).toBe('no-dates');

    let refreshPromise!: Promise<void>;
    await act(async () => {
      refreshPromise = result.current.refresh();
    });
    expect(result.current.refreshing).toBe(true);
    expect(result.current.status).toBe('ready');

    await act(async () => {
      resolveNext?.({ data: datedRow, error: null });
      await refreshPromise;
    });
    expect(result.current.refreshing).toBe(false);
    expect(result.current.trip?.status).toBe('voting');

    // Silent refresh error preserves existing trip.
    await act(async () => {
      refreshPromise = result.current.refresh({ silent: true });
    });
    expect(result.current.refreshing).toBe(false);
    await act(async () => {
      resolveNext?.({ data: null, error: { message: 'timeout' } });
      await refreshPromise;
    });
    expect(result.current.status).toBe('ready');
    expect(result.current.trip?.status).toBe('voting');
  });

  it('useTrips resolves an empty trip_places result to no-places without querying public.places', async () => {
    const datedRow = {
      id: TRIP_ID,
      name: 'Empty Vienna',
      city: 'Vienna',
      country: 'Austria',
      start_date: '2027-05-10',
      end_date: '2027-05-14',
      cover_url: null,
      created_by: USER_ID,
    };

    const queriedTables: string[] = [];
    (fetchProfile as jest.Mock).mockResolvedValue({
      id: USER_ID,
      fullName: 'Ada Lovelace',
    });
    (supabase.rpc as jest.Mock).mockResolvedValue({ data: [], error: null });
    (supabase.from as jest.Mock).mockImplementation((table: string) => {
      queriedTables.push(table);
      if (table === 'trips') {
        return {
          select: () => ({
            order: async () => ({ data: [datedRow], error: null }),
          }),
        };
      }
      if (table === 'trip_members') {
        return {
          select: () => ({
            in: async () => ({
              data: [{ trip_id: TRIP_ID, user_id: USER_ID, role: 'admin' }],
              error: null,
            }),
          }),
        };
      }
      if (table === 'trip_places') {
        return {
          select: () => ({
            in: async () => ({ data: [], error: null }),
          }),
        };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            in: async () => ({
              data: [{ id: USER_ID, full_name: 'Ada Lovelace' }],
              error: null,
            }),
          }),
        };
      }
      return { select: () => ({ in: async () => ({ data: [], error: null }) }) };
    });

    const { result } = await renderHook(() => useTrips());

    await waitFor(() => {
      expect(result.current.status).toBe('ready');
    });

    expect(queriedTables).not.toContain('places');
    expect(result.current.trips[0].status).toBe('no-places');
    expect(result.current.trips[0].placesLeft).toBe(0);
  });
});

describe('multi-admin role mapping and permissions', () => {
  const TRIP_ID = '11111111-1111-4111-8111-111111111111';
  const CREATOR_ID = '22222222-2222-4222-8222-222222222222';
  const PROMOTED_ID = '33333333-3333-4333-8333-333333333333';
  const MEMBER_ID = '44444444-4444-4444-8444-444444444444';

  function mockMultiMemberTrip(activeUserId: string) {
    (supabase.auth.getUser as jest.Mock).mockResolvedValue({
      data: { user: { id: activeUserId, email: 'test@roamies.app' } },
      error: null,
    });
    (fetchProfile as jest.Mock).mockResolvedValue({
      id: activeUserId,
      fullName: 'Active User',
      username: 'active',
      email: 'test@roamies.app',
      avatarPath: null,
      avatarUrl: null,
      bio: '',
      homeCity: 'Vienna',
      travelStyle: null,
      dietaryPreferences: [],
    });
    (supabase.rpc as jest.Mock).mockResolvedValue({ data: [], error: null });
    (supabase.from as jest.Mock).mockImplementation((table: string) => {
      if (table === 'trips') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: TRIP_ID,
                  name: 'Vienna',
                  city: 'Vienna',
                  country: 'Austria',
                  start_date: '2027-05-10',
                  end_date: '2027-05-14',
                  cover_url: null,
                  created_by: CREATOR_ID,
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'trip_members') {
        return {
          select: () => ({
            in: async () => ({
              data: [
                { trip_id: TRIP_ID, user_id: CREATOR_ID, role: 'admin' },
                { trip_id: TRIP_ID, user_id: PROMOTED_ID, role: 'admin' },
                { trip_id: TRIP_ID, user_id: MEMBER_ID, role: 'member' },
              ],
              error: null,
            }),
          }),
        };
      }
      if (table === 'profiles') {
        return {
          select: () => ({
            in: async () => ({
              data: [
                { id: CREATOR_ID, full_name: 'Ada Creator', username: 'ada' },
                { id: PROMOTED_ID, full_name: 'Mia Admin', username: 'mia' },
                { id: MEMBER_ID, full_name: 'Jonas Member', username: 'jonas' },
              ],
              error: null,
            }),
          }),
        };
      }
      return {
        select: () => ({
          in: async () => ({ data: [], error: null }),
        }),
      };
    });
  }

  it('maps role and username onto TripMember and distinguishes creator, admin, and member', async () => {
    mockMultiMemberTrip(PROMOTED_ID);
    const { result } = await renderHook(() => useTrip(TRIP_ID));

    await waitFor(() => {
      expect(result.current.status).toBe('ready');
    });

    expect(result.current.currentUserId).toBe(PROMOTED_ID);
    expect(result.current.isAdmin).toBe(true);
    expect(result.current.isCreator).toBe(false);
    expect(result.current.trip?.members.map((m) => ({ username: m.username, role: m.role }))).toEqual([
      { username: 'ada', role: 'admin' },
      { username: 'mia', role: 'admin' },
      { username: 'jonas', role: 'member' },
    ]);

    mockMultiMemberTrip(CREATOR_ID);
    const creatorHook = await renderHook(() => useTrip(TRIP_ID));
    await waitFor(() => expect(creatorHook.result.current.status).toBe('ready'));
    expect(creatorHook.result.current.isAdmin).toBe(true);
    expect(creatorHook.result.current.isCreator).toBe(true);

    mockMultiMemberTrip(MEMBER_ID);
    const memberHook = await renderHook(() => useTrip(TRIP_ID));
    await waitFor(() => expect(memberHook.result.current.status).toBe('ready'));
    expect(memberHook.result.current.isAdmin).toBe(false);
    expect(memberHook.result.current.isCreator).toBe(false);
  });
});
