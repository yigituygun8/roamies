import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import type { UserProfile, UpdateProfileInput } from '@/types/profile';

const LOCAL_PROFILE_KEY = '@roamies/user_profile_cache';

const DEFAULT_PROFILE: UserProfile = {
  id: 'demo-placeholder-id',
  fullName: 'Julia Yu',
  username: 'juliayu',
  email: 'julia.yu@roamies.app',
  avatarPath: null,
  avatarUrl: null,
  bio: 'Searching for hidden viewpoints & specialty coffee ☕🎨',
  homeCity: 'Vienna, AT',
  travelStyle: 'culture',
  dietaryPreferences: ['vegetarian'],
};

/**
 * Resolves a storage avatar path to a public CDN URL via Supabase Storage.
 */
export function getAvatarUrl(avatarPath: string | null | undefined): string | null {
  if (!avatarPath) return null;
  if (avatarPath.startsWith('http://') || avatarPath.startsWith('https://') || avatarPath.startsWith('file://')) {
    return avatarPath;
  }
  try {
    const { data } = supabase.storage.from('avatars').getPublicUrl(avatarPath);
    return data?.publicUrl ?? null;
  } catch {
    return null;
  }
}

/**
 * Loads the user profile. Attempts to fetch from Supabase `profiles` table.
 * If the table does not exist yet or there is a network issue, smoothly
 * falls back to AsyncStorage cached profile / defaults.
 */
export async function fetchProfile(userId: string, emailHint?: string): Promise<UserProfile> {
  let cached: UserProfile | null = null;
  try {
    const rawCache = await AsyncStorage.getItem(`${LOCAL_PROFILE_KEY}_${userId}`);
    if (rawCache) {
      cached = JSON.parse(rawCache);
    }
  } catch {
    // ignore cache read error
  }

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error || !data) {
      if (cached) return cached;
      return {
        ...DEFAULT_PROFILE,
        id: userId,
        email: emailHint ?? DEFAULT_PROFILE.email,
      };
    }

    const profile: UserProfile = {
      id: data.id,
      fullName: data.full_name || '',
      username: data.username || '',
      email: emailHint ?? cached?.email ?? '',
      avatarPath: data.avatar_path || null,
      avatarUrl: getAvatarUrl(data.avatar_path),
      bio: data.bio || '',
      homeCity: data.home_city || '',
      travelStyle: data.travel_style || null,
      dietaryPreferences: Array.isArray(data.dietary_preferences) ? data.dietary_preferences : [],
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };

    // Cache locally
    await AsyncStorage.setItem(`${LOCAL_PROFILE_KEY}_${userId}`, JSON.stringify(profile));
    return profile;
  } catch {
    // If DB is offline or not yet migrated, fall back gracefully
    if (cached) return cached;
    return {
      ...DEFAULT_PROFILE,
      id: userId,
      email: emailHint ?? DEFAULT_PROFILE.email,
    };
  }
}

/**
 * Saves profile updates to Supabase (and caches to AsyncStorage).
 */
export async function saveProfile(
  userId: string,
  input: UpdateProfileInput,
  currentAvatarUrl?: string | null,
  emailHint?: string
): Promise<UserProfile> {
  const payload = {
    id: userId,
    full_name: input.fullName.trim(),
    username: input.username.trim().replace(/^@/, '').toLowerCase(),
    bio: input.bio.trim(),
    home_city: input.homeCity.trim(),
    travel_style: input.travelStyle,
    dietary_preferences: input.dietaryPreferences,
    ...(input.avatarPath !== undefined ? { avatar_path: input.avatarPath } : {}),
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('profiles')
    .upsert(payload)
    .select()
    .single();

  if (error) {
    // Surface duplicate username conflicts as a typed error for inline UI handling.
    if (isDuplicateUsernameError(error)) {
      throw new UsernameTakenError();
    }
    throw new Error(error.message);
  }

  const savedAvatarPath = data?.avatar_path ?? input.avatarPath;

  const updatedProfile: UserProfile = {
    id: userId,
    fullName: payload.full_name,
    username: payload.username,
    email: emailHint ?? '',
    avatarPath: savedAvatarPath ?? null,
    avatarUrl: savedAvatarPath ? getAvatarUrl(savedAvatarPath) : (currentAvatarUrl ?? null),
    bio: payload.bio,
    homeCity: payload.home_city,
    travelStyle: payload.travel_style,
    dietaryPreferences: payload.dietary_preferences,
    updatedAt: payload.updated_at,
  };

  try {
    await AsyncStorage.setItem(`${LOCAL_PROFILE_KEY}_${userId}`, JSON.stringify(updatedProfile));
  } catch {
    // Ignore local cache write failures so profile save still succeeds.
  }
  return updatedProfile;
}




/**
 * Thrown when a profile save fails due to a unique constraint on username.
 */
export class UsernameTakenError extends Error {
  readonly code = 'USERNAME_TAKEN';

  constructor(message = 'This username is already taken.') {
    super(message);
    this.name = 'UsernameTakenError';
  }
}



/**
 * Checks whether a Postgres/Supabase error indicates a duplicate username.
 */
function isDuplicateUsernameError(error: {
  code?: string;
  message?: string;
  details?: string;
}): boolean {
  const combined = `${error.message ?? ''} ${error.details ?? ''}`.toLowerCase();
  return (
    error.code === '23505' &&
    (combined.includes('profiles_username_key') || combined.includes('username'))
  );
}




/**
 * Uploads an image file to Supabase Storage bucket 'avatars'.
 * Returns the stored path and resolved public URL.
 */
export async function uploadAvatarImage(
  userId: string,
  localUri: string,
  base64: string
): Promise<{ avatarPath: string; avatarUrl: string }> {
  const extension = localUri.split('.').pop()?.toLowerCase() || 'jpg';
  const fileName = `${userId}/avatar_${Date.now()}.${extension}`;
  const binaryData = atob(base64);
  const bytes = new Uint8Array(binaryData.length);

  for (let index = 0; index < binaryData.length; index += 1) {
    bytes[index] = binaryData.charCodeAt(index);
  }

  const { error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(fileName, bytes, {
      contentType: extension === 'png' ? 'image/png' : 'image/jpeg',
      upsert: true,
    });

  if (uploadError) throw uploadError;

  const avatarUrl = getAvatarUrl(fileName);
  if (!avatarUrl) throw new Error('Could not resolve the uploaded avatar URL.');

  return { avatarPath: fileName, avatarUrl };
}
