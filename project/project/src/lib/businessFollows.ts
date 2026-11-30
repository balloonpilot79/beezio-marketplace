import { supabase } from './supabase';

export async function businessFollowsApi<T>(store?: string, following?: boolean, signal?: AbortSignal): Promise<T> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Sign in to follow businesses.');
  const response = await fetch('/.netlify/functions/business-follows' + (store ? '?' + new URLSearchParams({ store }) : ''), {
    method: following === undefined ? 'GET' : 'POST',
    headers: { Authorization: 'Bearer ' + data.session.access_token, 'Content-Type': 'application/json' },
    body: following === undefined ? undefined : JSON.stringify({ following }),
    signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || 'Could not load business follows.');
  return result;
}
