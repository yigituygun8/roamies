import { supabase } from './supabase';

export type AuthResult =
  | { status: 'success' }
  | { status: 'error'; message: string };

export type SignUpResult =
  | AuthResult
  | { status: 'confirm_email'; message: string };

/** Sign in an existing user with email and password. */
export async function signInWithEmail(
  email: string,
  password: string,
): Promise<AuthResult> {
  try {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      return { status: 'error', message: toFriendlyAuthError(error.message) };
    }

    return { status: 'success' };
  } catch (err) {
    const raw = err instanceof Error ? err.message : '';
    return { status: 'error', message: toFriendlyAuthError(raw) };
  }
}

/**
 * Create a new account with email and password.
 *
 * When Supabase email confirmation is enabled, `data.session` is `null` until
 * the user clicks the verification link, so we surface `confirm_email`.
 */
export async function signUpWithEmail(
  email: string,
  password: string,
): Promise<SignUpResult> {
  try {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });

    if (error) {
      return { status: 'error', message: toFriendlyAuthError(error.message) };
    }

    if (!data?.session) {
      return {
        status: 'confirm_email',
        message: 'Check your email to confirm your account before logging in.',
      };
    }

    return { status: 'success' };
  } catch (err) {
    const raw = err instanceof Error ? err.message : '';
    return { status: 'error', message: toFriendlyAuthError(raw) };
  }
}

/** End the current Supabase session. */
export async function signOut(): Promise<AuthResult> {
  try {
    const { error } = await supabase.auth.signOut();
    if (error) {
      return { status: 'error', message: toFriendlyAuthError(error.message) };
    }
    return { status: 'success' };
  } catch (err) {
    const raw = err instanceof Error ? err.message : '';
    return { status: 'error', message: toFriendlyAuthError(raw) };
  }
}

function toFriendlyAuthError(raw: string): string {
  if (/invalid login credentials/i.test(raw)) {
    return 'Incorrect email or password.';
  }
  if (/email not confirmed/i.test(raw)) {
    return 'Please confirm your email address before logging in.';
  }
  if (/user already registered|already been registered/i.test(raw)) {
    return 'An account with this email already exists.';
  }
  if (/password.*at least|weak_password/i.test(raw)) {
    return 'Password must be at least 8 characters.';
  }
  if (/invalid.*email|email.*invalid|unable to validate email/i.test(raw)) {
    return 'Enter a valid email address.';
  }
  if (/rate limit|too many requests/i.test(raw)) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (/network|fetch/i.test(raw)) {
    return 'Connection error. Check your internet and try again.';
  }
  return 'Authentication failed. Please try again.';
}
