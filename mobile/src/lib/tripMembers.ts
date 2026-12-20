import { getAvatarUrl } from '@/lib/profile';
import { supabase } from '@/lib/supabase';
import { notifyTripListeners } from '@/lib/trips';
import type { TripMember, TripMemberRole } from '@/types/trip';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface UserSearchResult {
  id: string;
  fullName: string;
  username: string;
  initials: string;
  avatarUrl?: string | null;
}

interface AddMemberRpcRow {
  user_id: string;
  full_name: string | null;
  username: string | null;
  already_member: boolean;
}

function toInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RM';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function normalizeUsername(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

function escapeIlikePattern(value: string): string {
  return value.replace(/[%_\\]/g, (char) => `\\${char}`);
}

/**
 * Searches registered Roamies profiles by username (case-insensitive).
 * Prefix matches are ranked ahead of substring matches.
 */
export async function searchUsersByUsername(
  rawQuery: string,
): Promise<{ ok: true; users: UserSearchResult[] } | { ok: false; error: string }> {
  const cleaned = normalizeUsername(rawQuery);
  if (!cleaned) {
    return { ok: true, users: [] };
  }

  const escaped = escapeIlikePattern(cleaned);
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, username, avatar_path')
    .not('username', 'is', null)
    .ilike('username', `%${escaped}%`)
    .limit(8);

  if (error) {
    return { ok: false, error: error.message };
  }

  const rows = (data ?? []) as {
    id: string;
    full_name: string | null;
    username: string | null;
    avatar_path?: string | null;
  }[];

  const users: UserSearchResult[] = rows
    .filter(
      (
        row,
      ): row is {
        id: string;
        full_name: string | null;
        username: string;
        avatar_path?: string | null;
      } => Boolean(row.id && row.username),
    )
    .map((row) => {
      const fullName = row.full_name?.trim() || row.username;
      return {
        id: row.id,
        fullName,
        username: row.username,
        initials: toInitials(fullName),
        avatarUrl: getAvatarUrl(row.avatar_path),
      };
    })
    .sort((a, b) => {
      const aPrefix = a.username.toLowerCase().startsWith(cleaned) ? 0 : 1;
      const bPrefix = b.username.toLowerCase().startsWith(cleaned) ? 0 : 1;
      if (aPrefix !== bPrefix) return aPrefix - bPrefix;
      return a.username.localeCompare(b.username);
    });

  return { ok: true, users };
}

/**
 * Adds a registered user to a trip by their `@username` (admin-only RPC).
 */
export async function addMemberByUsername(
  tripId: string,
  rawUsername: string,
): Promise<
  | { ok: true; member: TripMember; alreadyMember: boolean }
  | { ok: false; error: string }
> {
  if (!UUID_REGEX.test(tripId)) {
    return { ok: false, error: 'Invalid trip identifier.' };
  }

  const cleaned = normalizeUsername(rawUsername);
  if (!cleaned) {
    return { ok: false, error: 'Enter a username to add.' };
  }

  const { data, error } = await supabase.rpc('add_trip_member_by_username', {
    p_trip_id: tripId,
    p_username: cleaned,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  const row = (Array.isArray(data) ? data[0] : data) as AddMemberRpcRow | null | undefined;
  if (!row?.user_id) {
    return { ok: false, error: 'User not found.' };
  }

  const displayName = row.full_name?.trim() || row.username || 'Roamie';
  notifyTripListeners();

  return {
    ok: true,
    alreadyMember: Boolean(row.already_member),
    member: {
      id: row.user_id,
      name: displayName,
      username: row.username ?? cleaned,
      initials: toInitials(displayName),
      role: 'member',
      finishedVoting: false,
    },
  };
}

/**
 * Promotes or demotes a trip member (Creator > Admin > Member enforced in DB).
 */
export async function setTripMemberRole(
  tripId: string,
  userId: string,
  role: TripMemberRole,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!UUID_REGEX.test(tripId) || !UUID_REGEX.test(userId)) {
    return { ok: false, error: 'Invalid trip or user identifier.' };
  }

  const { error } = await supabase.rpc('set_trip_member_role', {
    p_trip_id: tripId,
    p_user_id: userId,
    p_role: role,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  notifyTripListeners();
  return { ok: true };
}

/**
 * Removes a member from a trip (Creator > Admin > Member enforced in DB).
 */
export async function removeTripMember(
  tripId: string,
  userId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!UUID_REGEX.test(tripId) || !UUID_REGEX.test(userId)) {
    return { ok: false, error: 'Invalid trip or user identifier.' };
  }

  const { error } = await supabase.rpc('remove_trip_member', {
    p_trip_id: tripId,
    p_user_id: userId,
  });

  if (error) {
    return { ok: false, error: error.message };
  }

  notifyTripListeners();
  return { ok: true };
}

/**
 * Removes the currently signed-in user from a trip.
 * Creators cannot leave their own trip (enforced by RLS).
 * Avoids chaining `.select()` because PostgREST RETURNING re-evaluates SELECT RLS
 * after the user's membership row is deleted.
 */
export async function leaveTrip(
  tripId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!UUID_REGEX.test(tripId)) {
    return { ok: false, error: 'Invalid trip identifier.' };
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { ok: false, error: 'You must be signed in to leave a trip.' };
  }

  const { error, count } = await supabase
    .from('trip_members')
    .delete({ count: 'exact' })
    .eq('trip_id', tripId)
    .eq('user_id', user.id);

  if (error) {
    return { ok: false, error: error.message };
  }

  if (typeof count === 'number' && count === 0) {
    return { ok: false, error: 'Could not leave this trip.' };
  }

  notifyTripListeners();
  return { ok: true };
}
