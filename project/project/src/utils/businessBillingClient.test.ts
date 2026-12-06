import { describe, expect, it, vi } from 'vitest';
vi.mock('../lib/supabase', () => ({ supabase: {} }));
import { b2bSignupPath, businessOnboardingReturn, isBusinessCheckoutId, isVerifiedBusinessEnrollment, plansForBusiness, trustedPayPalApproval, type BillingPlan } from './businessBillingClient';

const plan = (plan_slug: string, business_type: BillingPlan['business_type'], price_cents: number): BillingPlan => ({
  plan_slug, business_type, price_cents, display_name: plan_slug, currency: 'USD', affiliate_commission_bps: 0,
  zero_platform_fee: false, weekly_boost_credits: 0, monthly_boost_credits: 0, perks: {},
});

describe('business billing navigation', () => {
  it('shows the matching paid plans and free option for each business type', () => {
    const catalog = [plan('pro_retailer', 'retail', 2900), plan('free_seller', 'retail', 0), plan('free_directory', 'all', 0), plan('re_agent', 'real_estate', 4900)];
    expect(plansForBusiness(catalog, 'retail').map(p => p.plan_slug)).toEqual(['free_seller', 'pro_retailer']);
    expect(plansForBusiness(catalog, 'real_estate').map(p => p.plan_slug)).toEqual(['free_directory', 're_agent']);
  });
  it('treats verified free enrollment as active, but only grants paid benefits in an active paid period', () => {
    const free = plan('free_seller', 'retail', 0);
    const paid = plan('pro_retailer', 'retail', 2900);
    const entitlement = { plan_slug: free.plan_slug, status: 'free', period_end: null, zero_platform_fee: false,
      max_listings: null, max_towns: 1, weekly_boost_credits: 0, monthly_boost_credits: 0, category_pin_slots: 0, free_daily_deals: false };
    expect(isVerifiedBusinessEnrollment(entitlement, free, 1000)).toBe(true);
    expect(isVerifiedBusinessEnrollment({ ...entitlement, plan_slug: paid.plan_slug, status: 'active', period_end: new Date(500).toISOString() }, paid, 1000)).toBe(false);
    expect(isVerifiedBusinessEnrollment({ ...entitlement, plan_slug: paid.plan_slug, status: 'active', period_end: new Date(2000).toISOString() }, paid, 1000)).toBe(true);
  });
  it('preserves type and plan without forwarding client checkout commands across signup', () => {
    expect(businessOnboardingReturn('/join-business?business=retail&plan=pro_retailer&paypal=approved&email=private')).toBe('/join-business?business=retail&plan=pro_retailer');
    expect(businessOnboardingReturn('//third-party.example/join-business')).toBeNull();
    expect(new URLSearchParams(b2bSignupPath('/join-business?business=auto').split('?')[1]).get('next')).toBe('/join-business?business=auto');
  });
  it('accepts a verified checkout ID shape without treating payment IDs as internal checkout IDs', () => {
    expect(isBusinessCheckoutId('a9860716-522b-466c-8b29-4ebcb903d887')).toBe(true);
    expect(isBusinessCheckoutId('I-PPAYPAL')).toBe(false);
  });
  it('accepts only exact PayPal approval hosts and paths', () => {
    expect(trustedPayPalApproval('https://www.paypal.com/checkoutnow?token=abc')).toBe('https://www.paypal.com/checkoutnow?token=abc');
    expect(trustedPayPalApproval('https://www.sandbox.paypal.com/webapps/billing/subscriptions?ba_token=abc')).toContain('ba_token=abc');
    for (const invalid of ['https://www.paypal.com.evil.test/checkoutnow','https://www.paypal.com@evil.test/checkoutnow','https://www.paypal.com/unexpected']) {
      expect(() => trustedPayPalApproval(invalid)).toThrow();
    }
  });
});
