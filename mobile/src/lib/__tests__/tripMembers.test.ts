import { supabase } from '@/lib/supabase';
import {
  addMemberByUsername,
  leaveTrip,
  removeTripMember,
  searchUsersByUsername,
  setTripMemberRole,
} from '@/lib/tripMembers';
import { notifyTripListeners } from '@/lib/trips';

jest.mock('@/lib/profile', () => ({
  getAvatarUrl: jest.fn((path?: string | null) =>
    path ? `https://cdn.test/${path}` : null,
  ),
}));

jest.mock('@/lib/trips', () => ({
  notifyTripListeners: jest.fn(),
}));

const TRIP_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';

describe('tripMembers helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (supabase as unknown as { rpc?: jest.Mock }).rpc = jest.fn();
    (supabase.auth as unknown as { getUser?: jest.Mock }).getUser = jest.fn();
  });

  describe('searchUsersByUsername', () => {
    it('returns empty list without querying when query is blank or only @', async () => {
      expect(await searchUsersByUsername('  @@  ')).toEqual({ ok: true, users: [] });
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it('strips @, escapes wildcards, and ranks prefix matches before substring matches', async () => {
      const limit = jest.fn().mockResolvedValue({
        data: [
          { id: 'u2', full_name: 'Zoe Mia', username: 'zoemia', avatar_path: null },
          {
            id: 'u1',
            full_name: 'Mia Rossi',
            username: 'mia_r',
            avatar_path: 'u1/avatar.jpg',
          },
          { id: 'u3', full_name: 'Missing Handle', username: null, avatar_path: null },
        ],
        error: null,
      });
      const ilike = jest.fn().mockReturnValue({ limit });
      const not = jest.fn().mockReturnValue({ ilike });
      const select = jest.fn().mockReturnValue({ not });
      (supabase.from as jest.Mock).mockReturnValue({ select });

      const res = await searchUsersByUsername('@Mia');
      expect(select).toHaveBeenCalledWith('id, full_name, username, avatar_path');
      expect(ilike).toHaveBeenCalledWith('username', '%mia%');
      expect(res).toEqual({
        ok: true,
        users: [
          {
            id: 'u1',
            fullName: 'Mia Rossi',
            username: 'mia_r',
            initials: 'MR',
            avatarUrl: 'https://cdn.test/u1/avatar.jpg',
          },
          {
            id: 'u2',
            fullName: 'Zoe Mia',
            username: 'zoemia',
            initials: 'ZM',
            avatarUrl: null,
          },
        ],
      });
    });

    it('returns error on Supabase failure', async () => {
      const limit = jest.fn().mockResolvedValue({
        data: null,
        error: { message: 'network error' },
      });
      (supabase.from as jest.Mock).mockReturnValue({
        select: () => ({ not: () => ({ ilike: () => ({ limit }) }) }),
      });

      const res = await searchUsersByUsername('mia');
      expect(res).toEqual({ ok: false, error: 'network error' });
    });
  });

  describe('addMemberByUsername', () => {
    it('rejects invalid trip id or empty username', async () => {
      expect(await addMemberByUsername('bad-id', 'mia')).toEqual({
        ok: false,
        error: 'Invalid trip identifier.',
      });
      expect(await addMemberByUsername(TRIP_ID, ' @ ')).toEqual({
        ok: false,
        error: 'Enter a username to add.',
      });
    });

    it('normalizes @username, handles array RPC result, and notifies trip listeners', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValue({
        data: [
          {
            user_id: USER_ID,
            full_name: 'Mia Rossi',
            username: 'mia_r',
            already_member: false,
          },
        ],
        error: null,
      });

      const res = await addMemberByUsername(TRIP_ID, ' @Mia_R ');
      expect(supabase.rpc).toHaveBeenCalledWith('add_trip_member_by_username', {
        p_trip_id: TRIP_ID,
        p_username: 'mia_r',
      });
      expect(notifyTripListeners).toHaveBeenCalledTimes(1);
      expect(res).toEqual({
        ok: true,
        alreadyMember: false,
        member: {
          id: USER_ID,
          name: 'Mia Rossi',
          username: 'mia_r',
          initials: 'MR',
          role: 'member',
          finishedVoting: false,
        },
      });
    });

    it('returns server error when user is not found or caller is not admin', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValue({
        data: null,
        error: { message: 'User not found' },
      });
      expect(await addMemberByUsername(TRIP_ID, 'nobody')).toEqual({
        ok: false,
        error: 'User not found',
      });
      expect(notifyTripListeners).not.toHaveBeenCalled();
    });
  });

  describe('setTripMemberRole', () => {
    it('rejects invalid UUIDs', async () => {
      expect(await setTripMemberRole('bad', USER_ID, 'admin')).toEqual({
        ok: false,
        error: 'Invalid trip or user identifier.',
      });
    });

    it('calls set_trip_member_role RPC and notifies listeners on success', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValue({ error: null });
      const res = await setTripMemberRole(TRIP_ID, USER_ID, 'admin');
      expect(supabase.rpc).toHaveBeenCalledWith('set_trip_member_role', {
        p_trip_id: TRIP_ID,
        p_user_id: USER_ID,
        p_role: 'admin',
      });
      expect(notifyTripListeners).toHaveBeenCalledTimes(1);
      expect(res).toEqual({ ok: true });
    });

    it('returns error when DB rejects demotion', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValue({
        error: { message: 'Only the trip creator can remove admin permissions' },
      });
      expect(await setTripMemberRole(TRIP_ID, USER_ID, 'member')).toEqual({
        ok: false,
        error: 'Only the trip creator can remove admin permissions',
      });
      expect(notifyTripListeners).not.toHaveBeenCalled();
    });
  });

  describe('removeTripMember', () => {
    it('calls remove_trip_member RPC and notifies listeners on success', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValue({ error: null });
      const res = await removeTripMember(TRIP_ID, USER_ID);
      expect(supabase.rpc).toHaveBeenCalledWith('remove_trip_member', {
        p_trip_id: TRIP_ID,
        p_user_id: USER_ID,
      });
      expect(notifyTripListeners).toHaveBeenCalledTimes(1);
      expect(res).toEqual({ ok: true });
    });

    it('returns error when DB rejects removing creator or admin', async () => {
      (supabase.rpc as jest.Mock).mockResolvedValue({
        error: { message: 'Only the trip creator can remove another admin' },
      });
      expect(await removeTripMember(TRIP_ID, USER_ID)).toEqual({
        ok: false,
        error: 'Only the trip creator can remove another admin',
      });
      expect(notifyTripListeners).not.toHaveBeenCalled();
    });
  });

  describe('leaveTrip', () => {
    it('rejects invalid trip id without calling auth or supabase', async () => {
      expect(await leaveTrip('bad-id')).toEqual({
        ok: false,
        error: 'Invalid trip identifier.',
      });
      expect(supabase.auth.getUser).not.toHaveBeenCalled();
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it('returns error when user is unauthenticated', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValue({
        data: { user: null },
        error: null,
      });

      expect(await leaveTrip(TRIP_ID)).toEqual({
        ok: false,
        error: 'You must be signed in to leave a trip.',
      });
      expect(supabase.from).not.toHaveBeenCalled();
      expect(notifyTripListeners).not.toHaveBeenCalled();
    });

    it('returns error on Supabase delete failure', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValue({
        data: { user: { id: USER_ID } },
        error: null,
      });
      const eqUser = jest.fn().mockResolvedValue({
        error: { message: 'permission denied' },
        count: null,
      });
      const eqTrip = jest.fn().mockReturnValue({ eq: eqUser });
      const del = jest.fn().mockReturnValue({ eq: eqTrip });
      (supabase.from as jest.Mock).mockReturnValue({ delete: del });

      expect(await leaveTrip(TRIP_ID)).toEqual({
        ok: false,
        error: 'permission denied',
      });
      expect(notifyTripListeners).not.toHaveBeenCalled();
    });

    it('returns error when no membership row was deleted (count === 0)', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValue({
        data: { user: { id: USER_ID } },
        error: null,
      });
      const eqUser = jest.fn().mockResolvedValue({ error: null, count: 0 });
      const eqTrip = jest.fn().mockReturnValue({ eq: eqUser });
      const del = jest.fn().mockReturnValue({ eq: eqTrip });
      (supabase.from as jest.Mock).mockReturnValue({ delete: del });

      expect(await leaveTrip(TRIP_ID)).toEqual({
        ok: false,
        error: 'Could not leave this trip.',
      });
      expect(notifyTripListeners).not.toHaveBeenCalled();
    });

    it('deletes the current user membership row with exact count and notifies listeners', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValue({
        data: { user: { id: USER_ID } },
        error: null,
      });
      const eqUser = jest.fn().mockResolvedValue({ error: null, count: 1 });
      const eqTrip = jest.fn().mockReturnValue({ eq: eqUser });
      const del = jest.fn().mockReturnValue({ eq: eqTrip });
      (supabase.from as jest.Mock).mockReturnValue({ delete: del });

      const res = await leaveTrip(TRIP_ID);
      expect(supabase.from).toHaveBeenCalledWith('trip_members');
      expect(del).toHaveBeenCalledWith({ count: 'exact' });
      expect(eqTrip).toHaveBeenCalledWith('trip_id', TRIP_ID);
      expect(eqUser).toHaveBeenCalledWith('user_id', USER_ID);
      expect(notifyTripListeners).toHaveBeenCalledTimes(1);
      expect(res).toEqual({ ok: true });
    });
  });
});
