import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { signInWithGoogle } from '@/lib/oauth';
import { supabase } from '@/lib/supabase';

jest.mock('expo-linking', () => ({
  createURL: jest.fn(() => 'roamies:///'),
  parse: jest.fn(),
}));

jest.mock('expo-web-browser', () => ({
  openAuthSessionAsync: jest.fn(),
}));

describe('signInWithGoogle', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('completes PKCE flow and returns success when auth code exchange succeeds', async () => {
    (supabase.auth.signInWithOAuth as jest.Mock).mockResolvedValueOnce({
      data: { url: 'https://supabase.test/auth/google' },
      error: null,
    });
    (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValueOnce({
      type: 'success',
      url: 'roamies:///?code=pkce-code-123',
    });
    (Linking.parse as jest.Mock).mockReturnValueOnce({
      queryParams: { code: 'pkce-code-123' },
    });
    (supabase.auth.exchangeCodeForSession as jest.Mock).mockResolvedValueOnce({
      error: null,
    });

    await expect(signInWithGoogle()).resolves.toEqual({ status: 'success' });
    expect(supabase.auth.exchangeCodeForSession).toHaveBeenCalledWith(
      'pkce-code-123',
    );
  });

  it('returns cancelled when the user dismisses the browser sheet', async () => {
    (supabase.auth.signInWithOAuth as jest.Mock).mockResolvedValueOnce({
      data: { url: 'https://supabase.test/auth/google' },
      error: null,
    });
    (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValueOnce({
      type: 'cancel',
    });

    await expect(signInWithGoogle()).resolves.toEqual({ status: 'cancelled' });
    expect(supabase.auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('maps provider-disabled error from Supabase to a friendly message', async () => {
    (supabase.auth.signInWithOAuth as jest.Mock).mockResolvedValueOnce({
      data: { url: null },
      error: { message: 'Unsupported provider: provider is not enabled' },
    });

    await expect(signInWithGoogle()).resolves.toEqual({
      status: 'error',
      message: 'Google sign-in is not configured yet.',
    });
  });

  it('maps redirect-not-allowed error from callback query params to a friendly message', async () => {
    (supabase.auth.signInWithOAuth as jest.Mock).mockResolvedValueOnce({
      data: { url: 'https://supabase.test/auth/google' },
      error: null,
    });
    (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValueOnce({
      type: 'success',
      url: 'roamies:///?error_description=Redirect+URL+is+not+allowed',
    });
    (Linking.parse as jest.Mock).mockReturnValueOnce({
      queryParams: { error_description: 'Redirect URL is not allowed' },
    });

    await expect(signInWithGoogle()).resolves.toEqual({
      status: 'error',
      message: 'The sign-in redirect is not configured.',
    });
    expect(supabase.auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('returns error when callback URL is missing the PKCE code', async () => {
    (supabase.auth.signInWithOAuth as jest.Mock).mockResolvedValueOnce({
      data: { url: 'https://supabase.test/auth/google' },
      error: null,
    });
    (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValueOnce({
      type: 'success',
      url: 'roamies:///',
    });
    (Linking.parse as jest.Mock).mockReturnValueOnce({ queryParams: {} });

    await expect(signInWithGoogle()).resolves.toEqual({
      status: 'error',
      message: 'Google sign-in did not finish. Please try again.',
    });
  });

  it('returns generic friendly error when exchangeCodeForSession fails', async () => {
    (supabase.auth.signInWithOAuth as jest.Mock).mockResolvedValueOnce({
      data: { url: 'https://supabase.test/auth/google' },
      error: null,
    });
    (WebBrowser.openAuthSessionAsync as jest.Mock).mockResolvedValueOnce({
      type: 'success',
      url: 'roamies:///?code=expired-code',
    });
    (Linking.parse as jest.Mock).mockReturnValueOnce({
      queryParams: { code: 'expired-code' },
    });
    (supabase.auth.exchangeCodeForSession as jest.Mock).mockResolvedValueOnce({
      error: { message: 'Invalid auth code' },
    });

    await expect(signInWithGoogle()).resolves.toEqual({
      status: 'error',
      message: 'Sign-in failed. Please try again.',
    });
  });

  it('returns error without opening browser when signInWithOAuth returns null url', async () => {
    (supabase.auth.signInWithOAuth as jest.Mock).mockResolvedValueOnce({
      data: { url: null },
      error: null,
    });

    await expect(signInWithGoogle()).resolves.toEqual({
      status: 'error',
      message: 'Sign-in failed. Please try again.',
    });
    expect(WebBrowser.openAuthSessionAsync).not.toHaveBeenCalled();
  });
});
