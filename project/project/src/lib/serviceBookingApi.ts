import { supabase } from './supabase';

export async function serviceBookingApi<T>(query: Record<string, string>, body?: Record<string, unknown>): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  const response = await fetch('/.netlify/functions/service-bookings?' + new URLSearchParams(query), {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(session ? { Authorization: 'Bearer ' + session.access_token } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || 'Could not load service bookings.');
  return result;
}
