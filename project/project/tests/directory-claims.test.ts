import { afterEach, describe, expect, it, vi } from 'vitest';
import { claimPlans } from '../shared/directoryClaim';
import { approvalUrl, createDirectorySubscription, directoryPayPalConfig, verifyDirectoryPayPalEvent } from '../netlify/functions/_lib/directoryPayPal';

afterEach(() => vi.unstubAllEnvs());

function config() {
  vi.stubEnv('PAYPAL_LIVE_CLIENT_ID', 'fixture');
  vi.stubEnv('PAYPAL_LIVE_CLIENT_SECRET', 'fixture');
  vi.stubEnv('PAYPAL_DIRECTORY_WEBHOOK_ID', 'fixture');
  vi.stubEnv('PAYPAL_DIRECTORY_GROWTH_PLAN_ID', 'P-GROWTH');
  vi.stubEnv('PAYPAL_DIRECTORY_DOMINANCE_PLAN_ID', 'P-DOMINANCE');
  return directoryPayPalConfig()!;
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
    expect(approvalUrl(result)).toBe(approve);
    expect(request).toHaveBeenNthCalledWith(2, 'billing/subscriptions', expect.objectContaining({
      plan_id: 'P-GROWTH', custom_id: reservation.checkout_id,
    }), reservation.checkout_id);
    expect(() => approvalUrl({ links: [{ rel: 'approve', href: approve.replace('paypal.com', 'paypal.com.example.org') }] })).toThrow();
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
