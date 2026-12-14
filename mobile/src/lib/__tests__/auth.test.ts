import { signInWithEmail, signOut, signUpWithEmail } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

const mockSignInWithPassword = supabase.auth.signInWithPassword as jest.Mock;
const mockSignUp = supabase.auth.signUp as jest.Mock;
const mockSignOut = supabase.auth.signOut as jest.Mock;

describe('auth service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('signInWithEmail', () => {
    it('trims email and returns success when Supabase returns no error', async () => {
      mockSignInWithPassword.mockResolvedValue({ data: { session: {} }, error: null });

      const result = await signInWithEmail('  roamie@email.com  ', 'secret123');

      expect(mockSignInWithPassword).toHaveBeenCalledWith({
        email: 'roamie@email.com',
        password: 'secret123',
      });
      expect(result).toEqual({ status: 'success' });
    });

    it('maps invalid credentials to a friendly error message', async () => {
      mockSignInWithPassword.mockResolvedValue({
        data: { session: null },
        error: { message: 'Invalid login credentials' },
      });

      const result = await signInWithEmail('roamie@email.com', 'wrong');

      expect(result).toEqual({
        status: 'error',
        message: 'Incorrect email or password.',
      });
    });

    it('handles thrown network errors gracefully', async () => {
      mockSignInWithPassword.mockRejectedValue(new Error('Network request failed'));

      const result = await signInWithEmail('roamie@email.com', 'secret123');

      expect(result).toEqual({
        status: 'error',
        message: 'Connection error. Check your internet and try again.',
      });
    });
  });

  describe('signUpWithEmail', () => {
    it('returns success when Supabase immediately issues a session', async () => {
      mockSignUp.mockResolvedValue({
        data: { user: { id: 'u1' }, session: { access_token: 'tok' } },
        error: null,
      });

      const result = await signUpWithEmail('  new@email.com ', 'password123');

      expect(mockSignUp).toHaveBeenCalledWith({
        email: 'new@email.com',
        password: 'password123',
      });
      expect(result).toEqual({ status: 'success' });
    });

    it('returns confirm_email when email confirmation is required (session is null)', async () => {
      mockSignUp.mockResolvedValue({
        data: { user: { id: 'u1' }, session: null },
        error: null,
      });

      const result = await signUpWithEmail('new@email.com', 'password123');

      expect(result).toEqual({
        status: 'confirm_email',
        message: 'Check your email to confirm your account before logging in.',
      });
    });

    it('maps duplicate email error to a friendly message', async () => {
      mockSignUp.mockResolvedValue({
        data: { user: null, session: null },
        error: { message: 'User already registered' },
      });

      const result = await signUpWithEmail('taken@email.com', 'password123');

      expect(result).toEqual({
        status: 'error',
        message: 'An account with this email already exists.',
      });
    });

    it('maps invalid email domain error to a friendly message', async () => {
      mockSignUp.mockResolvedValue({
        data: { user: null, session: null },
        error: { message: 'Email address "user@test.com" is invalid' },
      });

      const result = await signUpWithEmail('user@test.com', 'password123');

      expect(result).toEqual({
        status: 'error',
        message: 'Enter a valid email address.',
      });
    });
  });

  describe('signOut', () => {
    it('returns success when Supabase signOut succeeds', async () => {
      mockSignOut.mockResolvedValue({ error: null });

      const result = await signOut();

      expect(mockSignOut).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ status: 'success' });
    });

    it('returns error when Supabase signOut fails', async () => {
      mockSignOut.mockResolvedValue({ error: { message: 'Unexpected failure' } });

      const result = await signOut();

      expect(result).toEqual({
        status: 'error',
        message: 'Authentication failed. Please try again.',
      });
    });
  });
});
