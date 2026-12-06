import { supabase } from '../lib/supabase';

export const billingFlags = {
  billing_enabled: 'Billing',
  paid_boosts_enabled: 'Paid boosts',
  paid_subscriptions_enabled: 'Paid subscriptions',
  paid_daily_deals_enabled: 'Paid Daily Deals',
  referral_commissions_enabled: 'New referral commissions',
} as const;
export type BillingFlag = keyof typeof billingFlags;
export type BillingSettings = Record<BillingFlag, boolean>;
export type BusinessType = 'retail' | 'local_service' | 'real_estate' | 'auto';
export const businessTypes: Record<BusinessType, string> = {
  retail: 'Retail Store', local_service: 'Local Service / Contractor', real_estate: 'Real Estate', auto: 'Auto Dealership',
};
export type BillingPlan = {
  plan_slug: string; business_type: BusinessType | 'all'; display_name: string; price_cents: number;
  currency: string; affiliate_commission_bps: number; zero_platform_fee: boolean;
  weekly_boost_credits: number; monthly_boost_credits: number; perks: unknown;
};
export type BoostProduct = {
  product_slug: string; display_name: string; price_cents: number; currency: string;
  duration_days: number; affiliate_commission_bps: number; kind: string;
};
export type Entitlement = {
  plan_slug: string; status: string; zero_platform_fee: boolean; max_listings: number | null;
  max_towns: number | null; weekly_boost_credits: number; monthly_boost_credits: number;
  category_pin_slots: number; free_daily_deals: boolean; period_end: string | null;
};
export function isVerifiedBusinessEnrollment(entitlement: Entitlement | null, plan: BillingPlan | undefined, now = Date.now()) {
  if (!entitlement || !plan) return false;
  if (plan.price_cents === 0) return entitlement.status === 'free';
  return entitlement.status === 'active' && !!entitlement.period_end && Date.parse(entitlement.period_end) > now;
}
type BillingResponse = {
  entitlement?: Entitlement | null; registryReady?: boolean; checkoutUrl?: string; checkoutId?: string; paid?: boolean; error?: string;
};

const endpoint = '/.netlify/functions/business-billing-checkout';

export async function businessBillingRequest(action: 'join' | 'status' | 'purchase' | 'capture', payload: Record<string, unknown> = {}, signal?: AbortSignal): Promise<BillingResponse> {
  const { data } = await supabase.auth.getSession();
  if (!data.session?.access_token) throw new Error('Sign in before continuing.');
  const response = await fetch(endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify({ ...payload, action }), signal,
  });
  const result: BillingResponse | null = await response.json().catch(() => null);
  if (!response.ok || !result || result.error) {
    throw new Error(typeof result?.error === 'string' ? result.error.slice(0, 240) : 'Business billing is temporarily unavailable.');
  }
  return result;
}

export function trustedPayPalApproval(url: string) {
  const value = new URL(url);
  if (!['https://www.paypal.com', 'https://www.sandbox.paypal.com'].includes(value.origin) ||
    !['/checkoutnow', '/webapps/billing/subscriptions'].includes(value.pathname) ||
    value.username || value.password) throw new Error('PayPal checkout could not be opened.');
  return value.href;
}

export const isBusinessCheckoutId = (value: string) => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

export const cents = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value / 100);
export const isBusinessType = (value: string): value is BusinessType => Object.prototype.hasOwnProperty.call(businessTypes, value);
export function plansForBusiness(plans: BillingPlan[], type: BusinessType) {
  return plans.filter(plan => plan.currency === 'USD' && (plan.business_type === type ||
    (type !== 'retail' && plan.plan_slug === 'free_directory'))).sort((a, b) => a.price_cents - b.price_cents);
}

export function businessOnboardingReturn(value: string): string | null {
  if (!/^\/join-business(?:\?|$)/.test(value) || /[\\\u0000-\u001f]/.test(value)) return null;
  const input = new URL(value, 'https://beezio.co').searchParams;
  const output = new URLSearchParams();
  const type = input.get('business') || '';
  const plan = input.get('plan') || '';
  if (isBusinessType(type)) output.set('business', type);
  if (/^[a-z_]{1,45}$/.test(plan)) output.set('plan', plan);
  return '/join-business' + (output.size ? '?' + output : '');
}

export function b2bSignupPath(target: string) {
  const business = businessOnboardingReturn(target);
  return '/signup?' + new URLSearchParams(business ? { intent: 'community', next: business } : { role: 'affiliate', next: '/affiliate' });
}
