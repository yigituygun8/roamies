import AsyncStorage from '@react-native-async-storage/async-storage';

import { fetchProfile, getAvatarUrl, saveProfile } from '@/lib/profile';
import { supabase } from '@/lib/supabase';
import type { UserProfile } from '@/types/profile';

describe('getAvatarUrl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns null for null, undefined, or empty string', () => {
    expect(getAvatarUrl(null)).toBeNull();
    expect(getAvatarUrl(undefined)).toBeNull();
    expect(getAvatarUrl('')).toBeNull();
  });

  it('passes through http, https, and file URIs without calling Supabase storage', () => {
    expect(getAvatarUrl('https://cdn.example.com/a.jpg')).toBe(
      'https://cdn.example.com/a.jpg',
    );
    expect(getAvatarUrl('http://localhost/a.jpg')).toBe(
      'http://localhost/a.jpg',
    );
    expect(getAvatarUrl('file:///tmp/avatar.jpg')).toBe(
      'file:///tmp/avatar.jpg',
    );
    expect(supabase.storage.from).not.toHaveBeenCalled();
  });

  it('resolves relative storage paths via Supabase avatars bucket', () => {
    const getPublicUrl = jest.fn(() => ({
      data: { publicUrl: 'https://proj.supabase.co/storage/v1/avatars/u1.jpg' },
    }));
    (supabase.storage.from as jest.Mock).mockReturnValueOnce({ getPublicUrl });

    expect(getAvatarUrl('u1/avatar.jpg')).toBe(
      'https://proj.supabase.co/storage/v1/avatars/u1.jpg',
    );
    expect(supabase.storage.from).toHaveBeenCalledWith('avatars');
    expect(getPublicUrl).toHaveBeenCalledWith('u1/avatar.jpg');
  });
});

describe('fetchProfile', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  function mockSupabaseSelect(result: { data: unknown; error: unknown }) {
    const maybeSingle = jest.fn().mockResolvedValueOnce(result);
    const eq = jest.fn(() => ({ maybeSingle }));
    const select = jest.fn(() => ({ eq }));
    (supabase.from as jest.Mock).mockReturnValueOnce({ select });
  }

  it('fetches from Supabase, maps snake_case to camelCase, and caches locally', async () => {
    (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce(null);
    (supabase.storage.from as jest.Mock).mockReturnValueOnce({
      getPublicUrl: jest.fn(() => ({
        data: { publicUrl: 'https://cdn.test/u1.jpg' },
      })),
    });
    mockSupabaseSelect({
      data: {
        id: 'u-1',
        full_name: 'Osman Yigit',
        username: 'osman',
        avatar_path: 'u-1/a.jpg',
        bio: 'Traveler',
        home_city: 'Ankara',
        travel_style: 'foodie',
        dietary_preferences: ['halal'],
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-02T00:00:00Z',
      },
      error: null,
    });

    const profile = await fetchProfile('u-1', 'osman@roamies.app');

    expect(profile).toEqual({
      id: 'u-1',
      fullName: 'Osman Yigit',
      username: 'osman',
      email: 'osman@roamies.app',
      avatarPath: 'u-1/a.jpg',
      avatarUrl: 'https://cdn.test/u1.jpg',
      bio: 'Traveler',
      homeCity: 'Ankara',
      travelStyle: 'foodie',
      dietaryPreferences: ['halal'],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-02T00:00:00Z',
    });
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      '@roamies/user_profile_cache_u-1',
      JSON.stringify(profile),
    );
  });

  it('falls back to cached AsyncStorage profile when Supabase returns an error', async () => {
    const cachedProfile: UserProfile = {
      id: 'u-1',
      fullName: 'Cached User',
      username: 'cached',
      email: 'cached@roamies.app',
      avatarPath: null,
      avatarUrl: null,
      bio: '',
      homeCity: 'Vienna',
      travelStyle: 'culture',
      dietaryPreferences: [],
    };
    (AsyncStorage.getItem as jest.Mock).mockResolvedValueOnce(
      JSON.stringify(cachedProfile),
    );
    mockSupabaseSelect({ data: null, error: { message: 'DB offline' } });

    await expect(fetchProfile('u-1')).resolves.toEqual(cachedProfile);
  });

  it('falls back to DEFAULT_PROFILE with provided userId and emailHint when both cache and Supabase fail', async () => {
    (AsyncStorage.getItem as jest.Mock).mockRejectedValueOnce(
      new Error('corrupt cache'),
    );
    (supabase.from as jest.Mock).mockImplementationOnce(() => {
      throw new Error('Network error');
    });

    const profile = await fetchProfile('u-99', 'test@bilkent.edu.tr');

    expect(profile.id).toBe('u-99');
    expect(profile.email).toBe('test@bilkent.edu.tr');
    expect(profile.fullName).toBe('Julia Yu');
  });
});

describe('saveProfile', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('normalizes username (trims, strips leading @, lowercases) and caches updated profile', async () => {
    const single = jest.fn().mockResolvedValueOnce({
      data: { avatar_path: null },
      error: null,
    });
    const select = jest.fn(() => ({ single }));
    const upsert = jest.fn(() => ({ select }));
    (supabase.from as jest.Mock).mockReturnValueOnce({ upsert });

    const saved = await saveProfile(
      'u-1',
      {
        fullName: '  Osman Yigit  ',
        username: '  @OsmanY  ',
        bio: '  Mobile & QA  ',
        homeCity: '  Hagenberg  ',
        travelStyle: 'active',
        dietaryPreferences: ['vegetarian'],
      },
      'https://existing.test/avatar.jpg',
    );

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'u-1',
        full_name: 'Osman Yigit',
        username: 'osmany',
        bio: 'Mobile & QA',
        home_city: 'Hagenberg',
        travel_style: 'active',
        dietary_preferences: ['vegetarian'],
      }),
    );
    expect(saved.username).toBe('osmany');
    expect(saved.avatarUrl).toBe('https://existing.test/avatar.jpg');
    expect(AsyncStorage.setItem).toHaveBeenCalledWith(
      '@roamies/user_profile_cache_u-1',
      JSON.stringify(saved),
    );
  });

  it('does not leak DEFAULT_PROFILE email and survives AsyncStorage.setItem failure', async () => {
    const single = jest.fn().mockResolvedValueOnce({
      data: { avatar_path: null },
      error: null,
    });
    const select = jest.fn(() => ({ single }));
    const upsert = jest.fn(() => ({ select }));
    (supabase.from as jest.Mock).mockReturnValueOnce({ upsert });
    (AsyncStorage.setItem as jest.Mock).mockRejectedValueOnce(
      new Error('Storage full'),
    );

    const saved = await saveProfile('u-1', {
      fullName: 'Osman Yigit',
      username: 'osman',
      bio: '',
      homeCity: 'Ankara',
      travelStyle: null,
      dietaryPreferences: [],
    });

    expect(saved.email).not.toBe('julia.yu@roamies.app');
  });

  it('throws when Supabase upsert returns an error instead of silently succeeding', async () => {
    const single = jest.fn().mockResolvedValueOnce({
      data: null,
      error: { message: 'permission denied for table profiles' },
    });
    const select = jest.fn(() => ({ single }));
    const upsert = jest.fn(() => ({ select }));
    (supabase.from as jest.Mock).mockReturnValueOnce({ upsert });

    await expect(
      saveProfile('u-1', {
        fullName: 'Osman Yigit',
        username: 'osman',
        bio: 'bio',
        homeCity: 'Vienna',
        travelStyle: null,
        dietaryPreferences: [],
      }),
    ).rejects.toThrow('permission denied for table profiles');
  });
});
