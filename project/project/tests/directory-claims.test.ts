import { afterEach, describe, expect, it, vi } from 'vitest';
import { claimPlans } from '../shared/directoryClaim';
import { approvalUrl, createDirectorySubscription, directoryPayPalConfig, directoryPayPalPayoutConfig, verifyDirectoryPayPalEvent } from '../netlify/functions/_lib/directoryPayPal';

afterEach(() => vi.unstubAllEnvs());

function config() {
  vi.stubEnv('PAYPAL_LIVE_CLIENT_ID', 'fixture');
  vi.stubEnv('PAYPAL_LIVE_CLIENT_SECRET', 'fixture');
  vi.stubEnv('PAYPAL_DIRECTORY_WEBHOOK_ID', 'fixture');
  vi.stubEnv('PAYPAL_DIRECTORY_GROWTH_PLAN_ID', 'P-GROWTH');
  vi.stubEnv('PAYPAL_DIRECTORY_DOMINANCE_PLAN_ID', 'P-DOMINANCE');
  vi.stubEnv('DIRECTORY_PAYPAL_MODE', 'live');
  vi.stubEnv('CONTEXT', 'production');
  return directoryPayPalConfig('https://beezio.co/.netlify/functions/directory-claims')!;
}
const reservation = { checkout_id: '10000000-0000-4000-8000-000000000002', checkout_plan: 'growth' as const };
const valid = {
  id: 'P-GROWTH', status: 'ACTIVE',
  billing_cycles: [{ tenure_type: 'REGULAR', total_cycles: 0, frequency: { interval_unit: 'MONTH', interval_count: 1 },
    pricing_scheme: { fixed_price: { currency_code: 'USD', value: '29.00' } } }],
};

describe('directory PayPal checkout', () => {
  it('uses the approved monthly amount and binds the reservation to the subscription', async () => {
    expect(Object.values(claimPlans).map(plan => plan.price)).toEqual([0, 29, 99]);
    const approve = 'https://www.paypal.com/webapps/billing/subscriptions?ba_token=test';
    const request = vi.fn().mockResolvedValueOnce(valid).mockResolvedValueOnce({ links: [{ rel: 'approve', href: approve }] });
    const result = await createDirectorySubscription(request, config(), reservation, reservation.checkout_id);
    expect(approvalUrl(result, config())).toBe(approve);
    expect(request).toHaveBeenNthCalledWith(2, 'billing/subscriptions', expect.objectContaining({
      plan_id: 'P-GROWTH', custom_id: reservation.checkout_id,
    }), reservation.checkout_id);
    expect(() => approvalUrl({ links: [{ rel: 'approve', href: approve.replace('paypal.com', 'paypal.com.example.org') }] }, config())).toThrow();
  });

  it('does not use live configuration from a deploy preview or for a scheduled staging payout', () => {
    config();
    expect(directoryPayPalConfig('https://preview--beezio-marketplace.netlify.app')).toBeUndefined();
    expect(directoryPayPalConfig('https://beezio.co.attacker.example')).toBeUndefined();
    vi.stubEnv('URL', 'https://beezio.co');
    expect(directoryPayPalPayoutConfig()?.apiOrigin).toBe('https://api-m.paypal.com');
    for (const mode of ['sandbox', 'disabled']) {
      vi.stubEnv('DIRECTORY_PAYPAL_MODE', mode);
      expect(directoryPayPalPayoutConfig()).toBeUndefined();
    }
    vi.stubEnv('DIRECTORY_PAYPAL_MODE', 'live');
    vi.stubEnv('URL', 'https://staging.beezio.co');
    expect(directoryPayPalPayoutConfig()).toBeUndefined();
  });

  it('permits sandbox only with isolated configuration and never falls back to live credentials', () => {
    config();
    const preview = 'https://preview--beezio-marketplace.netlify.app';
    const ref = 'abcdefghijklmnopqrst';
    vi.stubEnv('DIRECTORY_PAYPAL_MODE', 'sandbox');
    vi.stubEnv('CONTEXT', 'deploy-preview');
    vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_RETURN_ORIGIN', preview);
    vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_DB_REF', ref);
    vi.stubEnv('SUPABASE_URL', 'https://' + ref + '.supabase.co');
    vi.stubEnv('VITE_SUPABASE_URL', 'https://' + ref + '.supabase.co');
    vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_WEBHOOK_ID', 'fixture');
    vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_GROWTH_PLAN_ID', 'P-SANDBOXGROWTH');
    vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_DOMINANCE_PLAN_ID', 'P-SANDBOXDOMINANCE');
    vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_CLIENT_ID', '');
    vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_CLIENT_SECRET', '');
    expect(directoryPayPalConfig(preview)).toBeUndefined();
    vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_CLIENT_ID', 'sandbox-fixture');
    vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_CLIENT_SECRET', 'sandbox-fixture');
    const sandbox = directoryPayPalConfig(preview)!;
    expect(sandbox.apiOrigin).toEqual('https://api-m.sandbox.paypal.com');
    expect(directoryPayPalConfig('https://beezio.co')).toBeUndefined();
    expect(() => approvalUrl({ links: [{ rel: 'approve', href: 'https://www.paypal.com/webapps/billing/subscriptions' }] }, sandbox)).toThrow();
    expect(() => approvalUrl({ links: [{ rel: 'approve', href: 'not a valid link' }] }, sandbox)).toThrow();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://jzciypbdqkuwrepbfipx.supabase.co');
    expect(directoryPayPalConfig(preview)).toBeUndefined();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://' + ref + '.supabase.co');
    vi.stubEnv('CONTEXT', 'production');
    expect(directoryPayPalConfig(preview)).toBeUndefined();
  });

  it('refuses a setup fee even when the monthly amount matches', async () => {
    const request = vi.fn().mockResolvedValue({ ...valid, payment_preferences: { setup_fee: { value: '1.00' } } });
    await expect(createDirectorySubscription(request, config(), reservation, reservation.checkout_id)).rejects.toThrow('temporarily unavailable');
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('requires PayPal signature verification before trusting event data', async () => {
    const request = vi.fn().mockResolvedValue({ verification_status: 'SUCCESS' });
    const event = { event_type: 'BILLING.SUBSCRIPTION.ACTIVATED' };
    expect(await verifyDirectoryPayPalEvent(request, 'hook', {}, event)).toBe(false);
    const headers = Object.fromEntries(['auth-algo', 'cert-url', 'transmission-id', 'transmission-sig', 'transmission-time']
      .map(key => ['PayPal-' + key, 'fixture']));
    expect(await verifyDirectoryPayPalEvent(request, 'hook', headers, event)).toBe(true);
    expect(request).toHaveBeenCalledWith('notifications/verify-webhook-signature', expect.objectContaining({ webhook_id: 'hook', webhook_event: event }));
  });
});
