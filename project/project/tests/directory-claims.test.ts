import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { claimPlans } from '../shared/directoryClaim';
import { directoryCheckout, stripeDirectoryConfig, verifyStripeDirectorySignature } from '../netlify/functions/_lib/directoryStripe';

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

function configureStripe() {
  vi.stubEnv('STRIPE_DIRECTORY_SECRET_KEY', 'sk_test_fixture');
  vi.stubEnv('STRIPE_DIRECTORY_WEBHOOK_SECRET', 'whsec_fixture');
  vi.stubEnv('STRIPE_DIRECTORY_GROWTH_PRICE_ID', 'price_Growth');
  vi.stubEnv('STRIPE_DIRECTORY_DOMINANCE_PRICE_ID', 'price_Dominance');
  return stripeDirectoryConfig()!;
}

const reservation = {
  owner_profile_id: '10000000-0000-4000-8000-000000000001',
  checkout_id: '10000000-0000-4000-8000-000000000002',
  checkout_expires_at: '2026-12-04T21:00:00Z',
};

describe('directory plan checkout', () => {
  it('uses server-approved monthly prices and attaches the tenant to the subscription', async () => {
    expect(Object.values(claimPlans).map(plan => plan.price)).toEqual([0, 29, 99]);
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
      active: true, currency: 'usd', unit_amount: 2900, recurring: { interval: 'month', interval_count: 1 },
    }))).mockResolvedValueOnce(new Response(JSON.stringify({ url: 'https://checkout.stripe.com/c/test' })));
    vi.stubGlobal('fetch', fetcher);
    const session = await directoryCheckout(configureStripe(), reservation, reservation.checkout_id, 'growth', 'claim@example.test');
    expect(session.url).toBe('https://checkout.stripe.com/c/test');
    const [url, options] = fetcher.mock.calls[1];
    expect(url).toBe('https://api.stripe.com/v1/checkout/sessions');
    expect(options.body.get('line_items[0][price]')).toBe('price_Growth');
    expect(options.body.get('subscription_data[metadata][beezio_directory_owner]')).toBe(reservation.owner_profile_id);
    expect(options.headers['Idempotency-Key']).toContain(reservation.checkout_id);
  });

  it('refuses a Stripe price that differs from the displayed monthly amount', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      active: true, currency: 'usd', unit_amount: 4900, recurring: { interval: 'month', interval_count: 1 },
    })));
    vi.stubGlobal('fetch', fetcher);
    await expect(directoryCheckout(configureStripe(), reservation, reservation.checkout_id, 'growth', 'claim@example.test'))
      .rejects.toThrow('temporarily unavailable');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('requires a valid, fresh signature over the exact webhook body', () => {
    const payload = '{"type":"customer.subscription.updated"}';
    const timestamp = 1796400000;
    const secret = 'whsec_fixture';
    const mac = createHmac('sha256', secret).update(timestamp + '.' + payload).digest('hex');
    const header = `t=${timestamp},v1=${mac}`;
    expect(verifyStripeDirectorySignature(payload, header, secret, timestamp * 1000)).toBe(true);
    expect(verifyStripeDirectorySignature(payload + ' ', header, secret, timestamp * 1000)).toBe(false);
    expect(verifyStripeDirectorySignature(payload, header, secret, (timestamp + 301) * 1000)).toBe(false);
  });
});
