import { act, renderHook, waitFor } from '@testing-library/react-native';

import { deleteTripActivity, fetchTripActivities, useTripActivities } from '@/lib/activity';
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

function setupMockAuth(userId = 'user-1') {
  (supabase.auth as unknown as { getUser?: jest.Mock }).getUser = jest
    .fn()
    .mockResolvedValue({
      data: { user: { id: userId } },
      error: null,
    });
}

function mockSupabaseActivityQueries(options: {
  activityRows: unknown[];
  dismissedIds?: string[];
  onNot?: jest.Mock;
  onDismissUpsert?: jest.Mock;
  onActivityDelete?: jest.Mock;
}) {
  const {
    activityRows,
    dismissedIds = [],
    onNot = jest.fn(),
    onDismissUpsert = jest.fn(async () => ({ error: null })),
    onActivityDelete = jest.fn(async () => ({ error: null })),
  } = options;

  (supabase.from as jest.Mock).mockImplementation((table: string) => {
    if (table === 'trip_activity_dismissals') {
      return {
        select: () => ({
          eq: async () => ({
            data: dismissedIds.map((id) => ({ activity_id: id })),
            error: null,
          }),
        }),
        upsert: onDismissUpsert,
      };
    }
    if (table === 'trip_activities') {
      const builder = {
        order: () => builder,
        not: (col: string, op: string, value: string) => {
          onNot(col, op, value);
          return builder;
        },
        range: async () => ({
          data: activityRows.filter(
            (row) => !dismissedIds.includes((row as { id: string }).id),
          ),
          error: null,
        }),
      };
      return {
        select: () => builder,
        delete: () => ({
          eq: onActivityDelete,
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
    setupMockAuth('user-1');
  });

  it('keeps loadMore referentially stable across item updates and silent refresh preserves unchanged item references', async () => {
    mockSupabaseActivityQueries({ activityRows: [RAW_ACTIVITY_1, RAW_ACTIVITY_2] });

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

describe('per-user activity dismissals and safe rollback', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setupMockAuth('user-1');
  });

  it('excludes dismissed activity IDs in fetchTripActivities', async () => {
    const onNot = jest.fn();
    mockSupabaseActivityQueries({
      activityRows: [RAW_ACTIVITY_1, RAW_ACTIVITY_2],
      dismissedIds: ['act-1'],
      onNot,
    });

    const result = await fetchTripActivities({ offset: 0, limit: 30 });

    expect(onNot).toHaveBeenCalledWith('id', 'in', '(act-1)');
    expect(result.items.map((i) => i.id)).toEqual(['act-2']);
  });

  it('dismisses per user via trip_activity_dismissals instead of hard-deleting trip_activities', async () => {
    const onDismissUpsert = jest.fn(async () => ({ error: null }));
    const onActivityDelete = jest.fn(async () => ({ error: null }));
    mockSupabaseActivityQueries({
      activityRows: [RAW_ACTIVITY_1, RAW_ACTIVITY_2],
      onDismissUpsert,
      onActivityDelete,
    });

    await deleteTripActivity('act-1');

    expect(onDismissUpsert).toHaveBeenCalledWith(
      { user_id: 'user-1', activity_id: 'act-1' },
      { onConflict: 'user_id,activity_id', ignoreDuplicates: true },
    );
    expect(onActivityDelete).not.toHaveBeenCalled();
  });

  it('restores only the failed item without overwriting concurrent successful deletions', async () => {
    let rejectFirst!: (err: Error) => void;
    let resolveSecond!: (val: { error: null }) => void;

    const onDismissUpsert = jest.fn((payload: { activity_id: string }) => {
      if (payload.activity_id === 'act-1') {
        return new Promise<{ error: null }>((_res, rej) => {
          rejectFirst = rej;
        });
      }
      return new Promise<{ error: null }>((res) => {
        resolveSecond = res;
      });
    });

    mockSupabaseActivityQueries({
      activityRows: [RAW_ACTIVITY_1, RAW_ACTIVITY_2],
      onDismissUpsert,
    });

    const { result } = await renderHook(() => useTripActivities());
    await waitFor(() => {
      expect(result.current.status).toBe('ready');
    });
    expect(result.current.items.map((i) => i.id)).toEqual(['act-1', 'act-2']);

    let firstPromise!: Promise<void>;
    let secondPromise!: Promise<void>;

    await act(async () => {
      firstPromise = result.current.deleteActivity('act-1');
      secondPromise = result.current.deleteActivity('act-2');
    });
    expect(result.current.items).toEqual([]);

    await act(async () => {
      resolveSecond({ error: null });
      await secondPromise;
    });

    await act(async () => {
      rejectFirst(new Error('network error'));
      await expect(firstPromise).rejects.toThrow('network error');
    });

    // Only act-1 should be restored; act-2 must stay dismissed
    expect(result.current.items.map((i) => i.id)).toEqual(['act-1']);
  });
});
