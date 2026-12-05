import { beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  user: { id: '00000000-0000-4000-8000-000000000001' },
  rows: {} as Record<string, any>,
  rate: { fees_waived: true, price_cents: 200, duration_days: 1 },
  paypal: vi.fn(),
  rpc: vi.fn(),
}));
vi.mock('../../netlify/functions/_lib/auth', () => ({
  assertEmailVerified: () => {},
  extractAuthHeader: () => 'token',
  getAuthedUser: async () => ({ user: mocks.user }),
  requireSellerOrAdmin: async () => ({ profileId: mocks.user.id }),
}));
vi.mock('../../netlify/functions/_lib/paypal', () => ({
  getPayPalEnv: async () => 'sandbox',
  getPayPalBaseUrl: async () => 'https://api-m.sandbox.paypal.com',
  getPayPalAccessToken: async () => 'token',
  isPayPalEnabled: () => true,
}));
vi.mock('../../netlify/functions/_lib/supabase', () => ({
  createSupabaseAdmin: () => ({
    rpc: mocks.rpc,
    from: (table: string) => {
      const where: Record<string, string | null> = {};
      let update: object | undefined;
      const query = {
        select: () => query,
        eq: (key: string, value: string) => { where[key] = value; return query; },
        is: (key: string, value: null) => { where[key] = value; return query; },
        single: async () => ({ data: mocks.rate, error: null }),
        maybeSingle: async () => {
          const row = mocks.rows[where.id || ''];
          if (!row || Object.entries(where).some(([key, value]) => (row[key] ?? null) !== value)) return { data: null, error: null };
          if (update) Object.assign(row, update);
          return { data: row, error: null };
        },
        insert: async (row: { id: string }) => {
          expect(table).toBe('business_ad_checkouts');
          mocks.rows[row.id] = { ...row, expires_at: new Date(Date.now() + 3600000).toISOString() };
          return { error: null };
        },
        update: (data: object) => { update = data; return query; },
      };
      return query;
    },
  }),
}));

import { handler } from '../../netlify/functions/business-ad-checkout';
import { handleAdPayPalWebhook } from '../../netlify/functions/_lib/business-ad-payment';

const id = '00000000-0000-4000-8000-000000000002';
const body = {
  action: 'create', id, placement: 'daily_deal', count: 3, expected_cents: 600,
  title: 'Local deals', city: 'Ottumwa', state: 'IA', zip: '52501', start: '2030-01-01T00:00:00Z',
};
const call = async (input: object) => {
  const result = await handler({ httpMethod: 'POST', headers: {}, body: JSON.stringify(input) } as never, {} as never, () => {});
  if (!result) throw new Error('Missing checkout response');
  return { status: result.statusCode, body: JSON.parse(result.body || '{}') };
};
const amount = { currency_code: 'USD', value: '6.00' };
const completed = {
  id: 'ORDER', status: 'COMPLETED',
  purchase_units: [{ reference_id: id, payments: { captures: [{ id: 'CAPTURE', amount, status: 'COMPLETED' }] } }],
};
const reply = (data: object) => new Response(JSON.stringify(data));

beforeEach(() => {
  mocks.rows = {};
  mocks.rate.fees_waived = true;
  mocks.paypal.mockReset();
  mocks.rpc.mockReset();
  vi.stubGlobal('fetch', mocks.paypal);
});

it('leaves PayPal untouched during a waiver and rejects browser-supplied rate changes', async () => {
  expect((await call(body)).status).toBe(409);
  mocks.rate.fees_waived = false;
  expect((await call({ ...body, expected_cents: 200 })).status).toBe(409);
  expect(mocks.paypal).not.toHaveBeenCalled();
  expect(mocks.rows).toEqual({});
});

it('quotes the regular rate, reuses approval, and captures only the matching approved PayPal order', async () => {
  mocks.rate.fees_waived = false;
  const link = 'https://www.sandbox.paypal.com/checkoutnow?token=ORDER';
  mocks.paypal.mockResolvedValueOnce(reply({ id: 'ORDER', links: [{ rel: 'payer-action', href: link }] }));
  expect(await call(body)).toEqual({ status: 200, body: { approval_url: link } });
  expect(await call(body)).toEqual({ status: 200, body: { approval_url: link } });
  expect(mocks.paypal).toHaveBeenCalledTimes(1);
  const create = mocks.paypal.mock.calls[0][1];
  expect(JSON.parse(create.body).purchase_units[0]).toMatchObject({ reference_id: id, amount });
  expect(create.headers['PayPal-Request-Id']).toBe(id + '-1');

  mocks.paypal.mockResolvedValueOnce(reply({ id: 'ORDER', status: 'APPROVED', purchase_units: [{ reference_id: id }] }));
  mocks.paypal.mockResolvedValueOnce(reply(completed));
  mocks.rpc.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ error: null });
  expect(await call({ action: 'capture', id })).toEqual({ status: 200, body: { paid: true } });
  expect(mocks.paypal.mock.calls[2][1].headers['PayPal-Request-Id']).toBe(id + '-2');
  expect(mocks.rpc).toHaveBeenCalledWith('record_business_ad_capture', expect.objectContaining({
    p_checkout: id, p_order: 'ORDER', p_capture: 'CAPTURE', p_gross: 600,
  }));
});

it('reconciles a signed advertising webhook through advertising accounting only', async () => {
  const resource = { ...completed.purchase_units[0].payments.captures[0], supplementary_data: { related_ids: { order_id: 'ORDER' } } };
  const chain = {
    select: () => chain, eq: () => chain,
    maybeSingle: async () => ({ data: { id, total_cents: 600, paypal_order_id: 'ORDER' }, error: null }),
  };
  const db = { from: vi.fn(() => chain), rpc: mocks.rpc };
  mocks.rpc.mockResolvedValue({ error: null });
  expect(await handleAdPayPalWebhook(db as never, 'PAYMENT.CAPTURE.COMPLETED', resource, 'event')).toBe(true);
  expect(db.from).toHaveBeenCalledExactlyOnceWith('business_ad_checkouts');
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('record_business_ad_capture', expect.objectContaining({ p_gross: 600 }));
});

it('does not charge for new standalone Featured placements but reconciles a legacy capture in flight', async () => {
  mocks.rate.fees_waived = false;
  const rejected = await call({ ...body, placement: 'featured' });
  expect(rejected.status).toBe(403);
  expect(rejected.body.error).toContain('cannot be purchased separately');
  expect(mocks.paypal).not.toHaveBeenCalled();

  mocks.rows[id] = {
    id, owner_user_id: mocks.user.id, placement: 'featured', paypal_env: 'sandbox',
    total_cents: 600, paypal_order_id: 'ORDER', capture_started_at: null,
  };
  expect((await call({ action: 'capture', id })).status).toBe(403);
  expect(mocks.paypal).not.toHaveBeenCalled();
  mocks.rows[id].capture_started_at = new Date().toISOString();
  mocks.paypal.mockResolvedValueOnce(reply(completed));
  mocks.rpc.mockResolvedValueOnce({ error: null });
  expect(await call({ action: 'capture', id })).toEqual({ status: 200, body: { paid: true } });
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('record_business_ad_capture', expect.objectContaining({ p_checkout: id }));
});
