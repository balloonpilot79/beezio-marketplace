import { supabase } from './supabase';

export type Placement = 'daily_deal' | 'featured';

export type AdvertisingRate = {
  placement: Placement;
  price_cents: number;
  duration_days: number;
  fees_waived: boolean;
};

export const placementLabel: Record<Placement, string> = {
  daily_deal: 'Daily deal',
  featured: 'Featured placement',
};

export const advertisingMoney = (cents: number) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD',
}).format(cents / 100);

export async function advertisingRequest<T>(endpoint: 'checkout' | 'controls', body?: object): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Sign in to continue.');
  const response = await fetch('/.netlify/functions/business-ad-' + endpoint, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || 'Advertising is temporarily unavailable. Try again.');
  return result;
}
