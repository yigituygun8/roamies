import { act, renderHook, waitFor } from '@testing-library/react-native';

import { useTripActivities } from '@/lib/activity';
import { supabase } from '@/lib/supabase';

const RAW_ACTIVITY_1 = {
  id: 'act-1',
  trip_id: 'trip-1',
  actor_id: 'user-1',
  event_type: 'member_joined',
  metadata: {},
  created_at: '2026-12-21T10:00:00Z',
};

const RAW_ACTIVITY_2 = {
  id: 'act-2',
  trip_id: 'trip-1',
  actor_id: 'user-1',
  event_type: 'voting_finished',
  metadata: {},
  created_at: '2026-12-21T09:00:00Z',
};

function mockSupabaseActivityQueries(activityRows: unknown[]) {
  (supabase.from as jest.Mock).mockImplementation((table: string) => {
    if (table === 'trip_activities') {
      return {
        select: () => ({
          order: () => ({
            range: async () => ({ data: activityRows, error: null }),
          }),
        }),
        delete: () => ({
          eq: async () => ({ error: null }),
        }),
      };
    }
    if (table === 'profiles') {
      return {
        select: () => ({
          in: async () => ({
            data: [{ id: 'user-1', full_name: 'Leyla', avatar_path: null }],
            error: null,
          }),
        }),
      };
    }
    if (table === 'trips') {
      return {
        select: () => ({
          in: async () => ({
            data: [{ id: 'trip-1', name: 'Vienna', city: 'Vienna', cover_url: null }],
            error: null,
          }),
        }),
      };
    }
    return {};
  });
}

describe('useTripActivities list stability', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('keeps loadMore referentially stable across item updates and silent refresh preserves unchanged item references', async () => {
    mockSupabaseActivityQueries([RAW_ACTIVITY_1, RAW_ACTIVITY_2]);

    const { result } = await renderHook(() => useTripActivities());
    const initialLoadMore = result.current.loadMore;

    await waitFor(() => {
      expect(result.current.status).toBe('ready');
    });

    expect(result.current.items).toHaveLength(2);
    expect(result.current.loadMore).toBe(initialLoadMore);

    const firstItemBeforeRefresh = result.current.items[0];
    const refreshingStates: boolean[] = [];

    // Silent refresh (used on tab focus) must not toggle refreshing=true and must preserve unchanged row refs
    await act(async () => {
      const promise = result.current.refresh({ silent: true });
      refreshingStates.push(result.current.refreshing);
      await promise;
    });

    expect(refreshingStates).toEqual([false]);
    expect(result.current.refreshing).toBe(false);
    expect(result.current.items[0]).toBe(firstItemBeforeRefresh);
    expect(result.current.loadMore).toBe(initialLoadMore);
  });
});
