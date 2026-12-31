import { act, renderHook, waitFor } from '@testing-library/react-native';

import {
  formatVoterLabel,
  getLobbyCta,
  invalidateTripPlaces,
  isBlindVotingStatus,
  useTripPlaces,
} from '@/lib/places';
import { supabase } from '@/lib/supabase';
import type { Trip, TripStatus } from '@/types/trip';

function makeTrip(status: TripStatus, hasItinerary = false): Trip {
  return {
    id: 'trip-1',
    city: 'Vienna',
    country: 'Austria',
    dateLabel: '10-14 May',
    startDate: '2027-05-10',
    endDate: '2027-05-14',
    status,
    cover: null,
    placesLeft: 3,
    hasItinerary,
    members: [],
  };
}

describe('isBlindVotingStatus', () => {
  it('returns true while voting round is open or ready before itinerary is generated', () => {
    expect(isBlindVotingStatus('no-dates')).toBe(true);
    expect(isBlindVotingStatus('no-places')).toBe(true);
    expect(isBlindVotingStatus('voting')).toBe(true);
    expect(isBlindVotingStatus('waiting')).toBe(true);
    expect(isBlindVotingStatus('ready', false)).toBe(true);
  });

  it('returns false once itinerary is building, generated, or trip is past', () => {
    expect(isBlindVotingStatus('building')).toBe(false);
    expect(isBlindVotingStatus('ready', true)).toBe(false);
    expect(isBlindVotingStatus('past')).toBe(false);
  });
});

describe('getLobbyCta', () => {
  it('disables CTA when trip has no dates yet', () => {
    expect(getLobbyCta(makeTrip('no-dates'), 0, 8)).toEqual({
      label: 'Set Dates Before Voting',
      action: 'none',
      disabled: true,
    });
  });

  it('disables CTA when trip has no places status', () => {
    expect(getLobbyCta(makeTrip('no-places'), 0, 0)).toEqual({
      label: 'No Places Yet',
      action: 'none',
      disabled: true,
    });
  });

  it('disables CTA while itinerary is building', () => {
    expect(getLobbyCta(makeTrip('building'), 0, 8)).toEqual({
      label: 'Building Itinerary…',
      action: 'none',
      disabled: true,
    });
  });

  it('keeps Modify Your Votes for ready trips without an itinerary, and View Itinerary once generated or past', () => {
    expect(getLobbyCta(makeTrip('ready', false), 8, 8)).toEqual({
      label: 'Modify Your Votes',
      action: 'modify',
      disabled: false,
    });
    expect(getLobbyCta(makeTrip('ready', true), 8, 8)).toEqual({
      label: 'View Itinerary',
      action: 'itinerary',
      disabled: false,
    });
    expect(getLobbyCta(makeTrip('past'), 8, 8)).toEqual({
      label: 'View Itinerary',
      action: 'itinerary',
      disabled: false,
    });
  });

  it('handles start, partial progress, and completed voting states', () => {
    expect(getLobbyCta(makeTrip('voting'), 0, 8)).toEqual({
      label: 'Start Swiping',
      action: 'swipe',
      disabled: false,
    });

    expect(getLobbyCta(makeTrip('voting'), 3, 8)).toEqual({
      label: 'Continue Swiping (5 left)',
      action: 'swipe',
      disabled: false,
    });

    expect(getLobbyCta(makeTrip('waiting'), 8, 8)).toEqual({
      label: 'Modify Your Votes',
      action: 'modify',
      disabled: false,
    });
  });

  it('handles edge case when votedCount exceeds totalCount', () => {
    expect(getLobbyCta(makeTrip('voting'), 9, 8)).toEqual({
      label: 'Modify Your Votes',
      action: 'modify',
      disabled: false,
    });
  });

  it('disables CTA when there are no places to swipe (totalCount <= 0)', () => {
    expect(getLobbyCta(makeTrip('voting'), 0, 0)).toEqual({
      label: 'No Places Yet',
      action: 'none',
      disabled: true,
    });
  });
});

describe('useTripPlaces refresh and invalidation', () => {
  const TRIP_ID = '33333333-3333-4333-8333-333333333333';

  beforeEach(() => {
    jest.clearAllMocks();
  });

  function makeSupabaseTrip(): Trip {
    return {
      ...makeTrip('voting'),
      id: TRIP_ID,
      city: 'Vienna',
    };
  }

  it('keeps status ready during refresh and reloads when invalidated', async () => {
    const firstPlace = {
      id: 'vie-albertina',
      city: 'Vienna',
      name: 'Albertina',
      category: 'museum',
      lat: 48.2047,
      lng: 16.3685,
      opening_hours: null,
      description: 'Art museum',
      image_url: null,
      image_credit: null,
    };
    const secondPlace = {
      ...firstPlace,
      id: 'vie-belvedere',
      name: 'Belvedere',
    };

    let tripPlaceCalls = 0;
    let resolveNext: ((value: { data: unknown; error: unknown }) => void) | null = null;

    (supabase.auth as unknown as { getUser?: jest.Mock }).getUser = jest
      .fn()
      .mockResolvedValue({
        data: { user: { id: 'user-1' } },
        error: null,
      });

    (supabase.from as jest.Mock).mockImplementation((table: string) => {
      if (table === 'trip_places') {
        tripPlaceCalls += 1;
        if (tripPlaceCalls === 1) {
          return {
            select: () => ({
              eq: async () => ({
                data: [{ is_must: false, places: firstPlace }],
                error: null,
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () =>
              new Promise((resolve) => {
                resolveNext = resolve;
              }),
          }),
        };
      }
      if (table === 'votes') {
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({ data: [], error: null }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          ilike: async () => ({ data: [], error: null }),
        }),
      };
    });

    const trip = makeSupabaseTrip();
    const { result } = await renderHook(() => useTripPlaces(trip));

    await waitFor(() => {
      expect(result.current.status).toBe('ready');
    });
    expect(result.current.totalCount).toBe(1);

    // Manual refresh keeps status='ready' while refreshing=true.
    let refreshPromise!: Promise<void>;
    await act(async () => {
      refreshPromise = result.current.refresh();
    });
    expect(result.current.status).toBe('ready');
    expect(result.current.refreshing).toBe(true);

    await act(async () => {
      resolveNext?.({
        data: [
          { is_must: false, places: firstPlace },
          { is_must: false, places: secondPlace },
        ],
        error: null,
      });
      await refreshPromise;
    });

    expect(result.current.refreshing).toBe(false);
    expect(result.current.totalCount).toBe(2);

    // invalidateTripPlaces triggers a silent reload without setting refreshing=true.
    await act(async () => {
      invalidateTripPlaces(TRIP_ID);
    });
    expect(tripPlaceCalls).toBe(3);
    expect(result.current.refreshing).toBe(false);
    expect(result.current.status).toBe('ready');

    await act(async () => {
      resolveNext?.({
        data: [{ is_must: false, places: firstPlace }],
        error: null,
      });
    });

    await waitFor(() => {
      expect(result.current.totalCount).toBe(1);
    });
  });

  it('returns empty places without querying public.places or mocking when a real trip has no trip_places', async () => {
    const queriedTables: string[] = [];

    (supabase.auth as unknown as { getUser?: jest.Mock }).getUser = jest
      .fn()
      .mockResolvedValue({
        data: { user: { id: 'user-1' } },
        error: null,
      });

    (supabase.from as jest.Mock).mockImplementation((table: string) => {
      queriedTables.push(table);
      if (table === 'trip_places') {
        return {
          select: () => ({
            eq: async () => ({ data: [], error: null }),
          }),
        };
      }
      if (table === 'votes') {
        return {
          select: () => ({
            eq: () => ({
              eq: async () => ({ data: [], error: null }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          ilike: async () => ({ data: [], error: null }),
        }),
      };
    });

    const trip = makeSupabaseTrip();
    const { result } = await renderHook(() => useTripPlaces(trip));

    await waitFor(() => {
      expect(result.current.status).toBe('ready');
    });

    expect(queriedTables).not.toContain('places');
    expect(result.current.places).toEqual([]);
    expect(result.current.totalCount).toBe(0);
  });
});

describe('useTripPlaces real group likes', () => {
  const TRIP_ID = '44444444-4444-4444-8444-444444444444';
  const placeRow = (id: string) => ({
    id,
    city: 'Vienna',
    name: id,
    category: 'museum',
    lat: 48.2,
    lng: 16.3,
    opening_hours: null,
    description: null,
    image_url: null,
    image_credit: null,
  });

  function mockSupabase(rpc: jest.Mock, voteWrites: jest.Mock = jest.fn()) {
    (supabase as unknown as { rpc: jest.Mock }).rpc = rpc;
    (supabase.auth as unknown as { getUser?: jest.Mock }).getUser = jest
      .fn()
      .mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    (supabase.from as jest.Mock).mockImplementation((table: string) => {
      if (table === 'trip_places') {
        return {
          select: () => ({
            eq: async () => ({
              data: [
                { is_must: false, places: placeRow('old-place') },
                { is_must: false, places: placeRow('new-place') },
              ],
              error: null,
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            eq: async () => ({ data: [{ place_id: 'old-place', liked: true }], error: null }),
          }),
        }),
        upsert: voteWrites,
        delete: voteWrites,
      };
    });
  }

  function makeTripWith(status: TripStatus, hasItinerary = false): Trip {
    return {
      ...makeTrip(status, hasItinerary),
      id: TRIP_ID,
      members: [
        { id: 'user-1', name: 'A', initials: 'A', color: '#000', role: 'admin' },
        { id: 'user-2', name: 'B', initials: 'B', color: '#000', role: 'member' },
        { id: 'user-3', name: 'C', initials: 'C', color: '#000', role: 'member' },
      ] as unknown as Trip['members'],
    };
  }

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('hydrates real like counts and voters on a past trip and shows 0 for unvoted places', async () => {
    const rpc = jest.fn().mockImplementation(async (name: string) => {
      if (name === 'get_trip_place_voters') {
        return {
          data: [
            {
              place_id: 'old-place',
              user_id: 'user-1',
              username: 'yigit',
              full_name: 'Osman Yigit',
              avatar_path: null,
              liked: true,
            },
          ],
          error: null,
        };
      }
      return {
        data: [
          { place_id: 'old-place', like_count: 1 },
          { place_id: 'new-place', like_count: '0' },
        ],
        error: null,
      };
    });
    mockSupabase(rpc);

    const { result } = await renderHook(() => useTripPlaces(makeTripWith('past')));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    expect(rpc).toHaveBeenCalledWith('get_trip_place_like_counts', { p_trip_id: TRIP_ID });
    expect(rpc).toHaveBeenCalledWith('get_trip_place_voters', { p_trip_id: TRIP_ID });
    const byId = Object.fromEntries(result.current.places.map((p) => [p.id, p.groupLikes]));
    expect(byId).toEqual({ 'old-place': 1, 'new-place': 0 });
    const oldPlace = result.current.places.find((p) => p.id === 'old-place');
    const newPlace = result.current.places.find((p) => p.id === 'new-place');
    expect(oldPlace?.voters).toEqual([
      {
        userId: 'user-1',
        username: 'yigit',
        fullName: 'Osman Yigit',
        avatarUrl: null,
        liked: true,
      },
    ]);
    expect(newPlace?.voters).toEqual([]);
  });

  it('never calls the RPC and keeps groupLikes and voters null while voting is blind', async () => {
    const rpc = jest.fn();
    mockSupabase(rpc);

    const { result } = await renderHook(() => useTripPlaces(makeTripWith('voting')));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    expect(rpc).not.toHaveBeenCalled();
    expect(result.current.places.every((p) => p.groupLikes === null)).toBe(true);
    expect(result.current.places.every((p) => p.voters === null)).toBe(true);
  });

  it('fetches like counts and voters when isBlind flips after the itinerary is generated', async () => {
    const rpc = jest.fn().mockImplementation(async (name: string) => {
      if (name === 'get_trip_place_voters') {
        return {
          data: [
            {
              place_id: 'old-place',
              user_id: 'user-2',
              username: null,
              full_name: 'Julia Novak',
              avatar_path: null,
              liked: true,
            },
          ],
          error: null,
        };
      }
      return {
        data: [{ place_id: 'old-place', like_count: 2 }],
        error: null,
      };
    });
    mockSupabase(rpc);

    let trip = makeTripWith('ready', false);
    const { result, rerender } = await renderHook(() => useTripPlaces(trip));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(rpc).not.toHaveBeenCalled();

    trip = makeTripWith('ready', true);
    await rerender({});

    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    await waitFor(() => {
      const old = result.current.places.find((p) => p.id === 'old-place');
      expect(old?.groupLikes).toBe(2);
      expect(old?.voters?.[0]?.fullName).toBe('Julia Novak');
    });
  });

  it('formats voter labels as @username with first-name fallback', () => {
    expect(formatVoterLabel({ username: 'yigit', fullName: 'Osman Yigit' })).toBe('@yigit');
    expect(formatVoterLabel({ username: '  ', fullName: 'Julia Novak' })).toBe('Julia');
    expect(formatVoterLabel({ username: null, fullName: '' })).toBe('Roamie');
  });

  it('ignores castVote on a past trip', async () => {
    const writes = jest.fn();
    mockSupabase(jest.fn().mockResolvedValue({ data: [], error: null }), writes);

    const { result } = await renderHook(() => useTripPlaces(makeTripWith('past')));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    await act(async () => {
      await result.current.castVote('new-place', true);
    });

    expect(writes).not.toHaveBeenCalled();
    expect(result.current.places.find((p) => p.id === 'new-place')?.userVote).toBeNull();
  });
});