import { supabase } from '../lib/supabase';

export async function directoryClaimRequest<T>(action: string, options: {
  body?: Record<string, unknown>; params?: URLSearchParams; signal?: AbortSignal;
} = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const params = new URLSearchParams(options.params);
  params.set('action', action);
  const response = await fetch('/.netlify/functions/directory-claims?' + params, {
    method: options.body ? 'POST' : 'GET',
    signal: options.signal,
    headers: {
      ...(data.session ? { Authorization: 'Bearer ' + data.session.access_token } : {}),
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new Error(result?.error || 'Could not load directory claims. Please try again.');
  return result;
}
