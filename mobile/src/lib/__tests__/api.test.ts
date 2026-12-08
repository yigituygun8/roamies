import { apiFetch } from '@/lib/api';
import { supabase } from '@/lib/supabase';

describe('apiFetch', () => {
  const originalFetch = global.fetch;
  const mockFetch = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = mockFetch as unknown as typeof fetch;
    mockFetch.mockResolvedValue({ ok: true, status: 200 });
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('attaches Content-Type and Bearer token when a Supabase session exists', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
      data: { session: { access_token: 'secret-jwt-token' } },
    });

    await apiFetch('/trips/123/plan', { method: 'POST' });

    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:8000/trips/123/plan',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer secret-jwt-token',
        },
      },
    );
  });

  it('omits Authorization header when session is null', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
      data: { session: null },
    });

    await apiFetch('/health');

    expect(mockFetch).toHaveBeenCalledWith('http://localhost:8000/health', {
      headers: {
        'Content-Type': 'application/json',
      },
    });
  });

  it('merges custom headers and lets caller override Content-Type', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
      data: { session: { access_token: 'tok' } },
    });

    await apiFetch('/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'multipart/form-data',
        'X-Request-Id': 'req-42',
      },
    });

    expect(mockFetch).toHaveBeenCalledWith('http://localhost:8000/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'multipart/form-data',
        'X-Request-Id': 'req-42',
        Authorization: 'Bearer tok',
      },
    });
  });

  it('propagates network errors from fetch', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
      data: { session: null },
    });
    mockFetch.mockRejectedValueOnce(new Error('Network request failed'));

    await expect(apiFetch('/health')).rejects.toThrow('Network request failed');
  });

  it('preserves headers passed as a Headers instance', async () => {
    (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
      data: { session: null },
    });

    await apiFetch('/health', {
      headers: new Headers({ 'X-Trace-Id': 'trace-99' }),
    });

    expect(mockFetch).toHaveBeenCalledWith('http://localhost:8000/health', {
      headers: expect.objectContaining({
        'Content-Type': 'application/json',
        'x-trace-id': 'trace-99',
      }),
    });
  });

  it('throws a clear error when EXPO_PUBLIC_API_URL is missing', async () => {
    const prev = process.env.EXPO_PUBLIC_API_URL;
    delete process.env.EXPO_PUBLIC_API_URL;

    await expect(apiFetch('/health')).rejects.toThrow(
      'EXPO_PUBLIC_API_URL',
    );

    process.env.EXPO_PUBLIC_API_URL = prev;
  });
});
