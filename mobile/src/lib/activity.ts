import { useCallback, useEffect, useRef, useState } from 'react';

import { getAvatarUrl } from '@/lib/profile';
import { supabase } from '@/lib/supabase';
import type {
  TripActivityEventType,
  TripActivityItem,
  TripActivityMetadata,
} from '@/types/activity';

const PAGE_SIZE = 30;

interface RawActivityRow {
  id: string;
  trip_id: string;
  actor_id: string | null;
  event_type: TripActivityEventType;
  metadata: TripActivityMetadata | null;
  created_at: string;
}

interface RawProfileRow {
  id: string;
  full_name: string | null;
  avatar_path: string | null;
}

interface RawTripRow {
  id: string;
  name: string;
  city: string;
  cover_url: string | null;
}

function shallowEqualMetadata(
  a: TripActivityMetadata,
  b: TripActivityMetadata,
): boolean {
  if (a === b) return true;
  const aRecord = a as Record<string, unknown>;
  const bRecord = b as Record<string, unknown>;
  const aKeys = Object.keys(aRecord);
  const bKeys = Object.keys(bRecord);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (!Object.is(aRecord[key], bRecord[key])) return false;
  }
  return true;
}

function areActivityItemsEqual(a: TripActivityItem, b: TripActivityItem): boolean {
  return (
    a.id === b.id &&
    a.tripId === b.tripId &&
    a.tripName === b.tripName &&
    a.tripCity === b.tripCity &&
    a.tripCoverUrl === b.tripCoverUrl &&
    a.actorId === b.actorId &&
    a.actorName === b.actorName &&
    a.actorAvatarUrl === b.actorAvatarUrl &&
    a.eventType === b.eventType &&
    a.createdAt === b.createdAt &&
    shallowEqualMetadata(a.metadata, b.metadata)
  );
}

function reconcileActivityItems(
  prev: TripActivityItem[],
  next: TripActivityItem[],
): TripActivityItem[] {
  if (prev.length === 0) return next;
  const prevById = new Map<string, TripActivityItem>();
  for (const item of prev) {
    prevById.set(item.id, item);
  }

  let allSame = prev.length === next.length;
  const merged = next.map((item, idx) => {
    const existing = prevById.get(item.id);
    if (existing && areActivityItemsEqual(existing, item)) {
      if (prev[idx] !== existing) allSame = false;
      return existing;
    }
    allSame = false;
    return item;
  });

  return allSame ? prev : merged;
}

export async function fetchTripActivities(options?: {
  offset?: number;
  limit?: number;
}): Promise<{ items: TripActivityItem[]; hasMore: boolean }> {
  const offset = options?.offset ?? 0;
  const limit = options?.limit ?? PAGE_SIZE;

  const { data: authData } = await supabase.auth.getUser();
  const userId = authData?.user?.id ?? null;

  let dismissedIds: string[] = [];
  if (userId) {
    const { data: dismissalRows, error: dismissalError } = await supabase
      .from('trip_activity_dismissals')
      .select('activity_id')
      .eq('user_id', userId);

    if (!dismissalError && Array.isArray(dismissalRows)) {
      dismissedIds = dismissalRows
        .map((row) => (row as { activity_id?: string | null }).activity_id)
        .filter((id): id is string => Boolean(id));
    }
  }

  let query = supabase
    .from('trip_activities')
    .select('id, trip_id, actor_id, event_type, metadata, created_at')
    .order('created_at', { ascending: false });

  if (dismissedIds.length > 0) {
    query = query.not('id', 'in', `(${dismissedIds.join(',')})`);
  }

  const { data, error } = await query.range(offset, offset + limit - 1);

  if (error) {
    console.log('Failed to fetch trip activities', error);
    throw new Error(error.message);
  }

  const rows = (data ?? []) as RawActivityRow[];
  if (rows.length === 0) {
    return { items: [], hasMore: false };
  }

  const actorIds = Array.from(
    new Set(rows.map((r) => r.actor_id).filter((id): id is string => Boolean(id))),
  );
  const tripIds = Array.from(new Set(rows.map((r) => r.trip_id)));

  const [profilesRes, tripsRes] = await Promise.all([
    actorIds.length > 0
      ? supabase
          .from('profiles')
          .select('id, full_name, avatar_path')
          .in('id', actorIds)
      : Promise.resolve({ data: [] as RawProfileRow[], error: null }),
    tripIds.length > 0
      ? supabase
          .from('trips')
          .select('id, name, city, cover_url')
          .in('id', tripIds)
      : Promise.resolve({ data: [] as RawTripRow[], error: null }),
  ]);

  const profilesById = new Map<string, RawProfileRow>();
  for (const profile of (profilesRes.data ?? []) as RawProfileRow[]) {
    profilesById.set(profile.id, profile);
  }

  const tripsById = new Map<string, RawTripRow>();
  for (const trip of (tripsRes.data ?? []) as RawTripRow[]) {
    tripsById.set(trip.id, trip);
  }

  const items: TripActivityItem[] = rows.map((row) => {
    const profile = row.actor_id ? profilesById.get(row.actor_id) : undefined;
    const trip = tripsById.get(row.trip_id);
    return {
      id: row.id,
      tripId: row.trip_id,
      tripName: trip?.name ?? 'Trip',
      tripCity: trip?.city ?? '',
      tripCoverUrl: trip?.cover_url ?? null,
      actorId: row.actor_id,
      actorName: profile?.full_name?.trim() || 'Someone',
      actorAvatarUrl: getAvatarUrl(profile?.avatar_path),
      eventType: row.event_type,
      metadata: row.metadata ?? {},
      createdAt: row.created_at,
    };
  });

  return {
    items,
    hasMore: rows.length === limit,
  };
}

export function formatRelativeTime(isoDate: string): string {
  const timestamp = new Date(isoDate).getTime();
  if (!Number.isFinite(timestamp)) return '';

  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 60) return 'just now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d`;
  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks < 5) return `${diffWeeks}w`;

  return new Date(timestamp).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

function formatShortDate(iso?: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function getActivityCopy(item: TripActivityItem): string {
  const meta = item.metadata ?? {};
  switch (item.eventType) {
    case 'trip_dates_updated': {
      const start = formatShortDate(meta.start_date);
      const end = formatShortDate(meta.end_date);
      if (start && end) {
        return `updated dates for ${item.tripName} to ${start} – ${end}`;
      }
      if (!start && !end) {
        return `cleared the dates for ${item.tripName}`;
      }
      return `updated the dates for ${item.tripName}`;
    }
    case 'place_added':
      return meta.is_must
        ? `added ${meta.place_name ?? 'a place'} as a Must in ${item.tripName}`
        : `added ${meta.place_name ?? 'a place'} to ${item.tripName}`;
    case 'place_removed':
      return `removed ${meta.place_name ?? 'a place'} from ${item.tripName}`;
    case 'member_joined':
      return `joined ${item.tripName}`;
    case 'voting_finished':
      return `finished voting on ${item.tripName}`;
    case 'itinerary_ready':
      return `generated the itinerary for ${item.tripName}`;
    default:
      return `updated ${item.tripName}`;
  }
}

export function useTripActivities() {
  const mountedRef = useRef(true);
  const [items, setItems] = useState<TripActivityItem[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const paginationRef = useRef({
    itemsLength: 0,
    hasMore: false,
    loadingMore: false,
    status: 'loading' as 'loading' | 'ready' | 'error',
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    paginationRef.current = {
      itemsLength: items.length,
      hasMore,
      loadingMore,
      status,
    };
  }, [items.length, hasMore, loadingMore, status]);

  const loadInitial = useCallback(async () => {
    try {
      const result = await fetchTripActivities({ offset: 0, limit: PAGE_SIZE });
      if (!mountedRef.current) return;
      setItems((prev) => reconcileActivityItems(prev, result.items));
      setHasMore(result.hasMore);
      setStatus('ready');
    } catch {
      if (!mountedRef.current) return;
      setStatus('error');
    }
  }, []);

  const retry = useCallback(async () => {
    setStatus('loading');
    await loadInitial();
  }, [loadInitial]);

  const refresh = useCallback(async (options?: { silent?: boolean }) => {
    const isSilent = Boolean(options?.silent);
    if (!isSilent) {
      setRefreshing(true);
    }
    try {
      const result = await fetchTripActivities({ offset: 0, limit: PAGE_SIZE });
      if (!mountedRef.current) return;
      setItems((prev) => reconcileActivityItems(prev, result.items));
      setHasMore(result.hasMore);
      setStatus('ready');
    } catch {
      if (!mountedRef.current) return;
      setStatus((prev) => (prev === 'ready' ? prev : 'error'));
    } finally {
      if (!isSilent && mountedRef.current) {
        setRefreshing(false);
      }
    }
  }, []);

  const loadMore = useCallback(async () => {
    const current = paginationRef.current;
    if (current.loadingMore || !current.hasMore || current.status !== 'ready') {
      return;
    }
    paginationRef.current.loadingMore = true;
    setLoadingMore(true);
    try {
      const result = await fetchTripActivities({
        offset: current.itemsLength,
        limit: PAGE_SIZE,
      });
      if (!mountedRef.current) return;
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const next = result.items.filter((i) => !seen.has(i.id));
        return next.length === 0 ? prev : [...prev, ...next];
      });
      setHasMore(result.hasMore);
    } finally {
      paginationRef.current.loadingMore = false;
      if (mountedRef.current) setLoadingMore(false);
    }
  }, []);

  const deleteActivity = useCallback(async (activityId: string) => {
    let removedItem: TripActivityItem | undefined;
    let removedIndex = -1;

    setItems((prev) => {
      const idx = prev.findIndex((item) => item.id === activityId);
      if (idx === -1) return prev;
      removedIndex = idx;
      removedItem = prev[idx];
      return prev.filter((item) => item.id !== activityId);
    });

    try {
      await deleteTripActivity(activityId);
    } catch (err) {
      if (mountedRef.current && removedItem) {
        const itemToRestore = removedItem;
        setItems((prev) => {
          if (prev.some((item) => item.id === itemToRestore.id)) return prev;
          const next = [...prev];
          const insertAt =
            removedIndex >= 0 ? Math.min(removedIndex, next.length) : next.length;
          next.splice(insertAt, 0, itemToRestore);
          return next;
        });
      }
      throw err;
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) return loadInitial();
    });
    return () => {
      active = false;
    };
  }, [loadInitial]);

  return {
    items,
    status,
    refreshing,
    loadingMore,
    hasMore,
    refresh,
    retry,
    loadMore,
    deleteActivity,
  };
}

export async function deleteTripActivity(activityId: string): Promise<void> {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  const userId = authData?.user?.id ?? null;

  if (authError || !userId) {
    throw new Error(authError?.message ?? 'Not authenticated');
  }

  const { error } = await supabase
    .from('trip_activity_dismissals')
    .upsert(
      { user_id: userId, activity_id: activityId },
      { onConflict: 'user_id,activity_id', ignoreDuplicates: true },
    );

  if (error) {
    throw new Error(error.message);
  }
}
