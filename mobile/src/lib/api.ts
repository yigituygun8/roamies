import { supabase } from './supabase';

function toHeaderRecord(headers?: HeadersInit): Record<string, string> {
  if (!headers) return {};
  if (headers instanceof Headers) return Object.fromEntries(headers.entries());
  if (Array.isArray(headers)) return Object.fromEntries(headers);
  return { ...headers };
}

export async function apiFetch(path: string, init: RequestInit = {}) {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL;
  if (!apiUrl) {
    throw new Error('Missing EXPO_PUBLIC_API_URL environment variable.');
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  const customHeaders = toHeaderRecord(init.headers);
  const hasContentType = Object.keys(customHeaders).some(
    (key) => key.toLowerCase() === 'content-type',
  );

  const headers: Record<string, string> = {
    ...(hasContentType ? {} : { 'Content-Type': 'application/json' }),
    ...customHeaders,
  };
  if (session) headers.Authorization = `Bearer ${session.access_token}`;

  return fetch(`${apiUrl}${path}`, { ...init, headers });
}
