/**
 * HTTP handler authorization tests with fake auth, a read-only recording DB, and
 * a fake provider. No provider request, live account, or database write.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handler } from './paypal-capture-order';
import { PayPalProviderError } from './_lib/providers/PayPalProvider';

const fx = vi.hoisted(() => ({
  getUser: vi.fn(),
  createDb: vi.fn(),
  enabled: vi.fn(),
  env: vi.fn(),
  getProvider: vi.fn(),
  providerCapture: vi.fn(),
  finalize: vi.fn(),
  writes: vi.fn(),
}));
vi.mock('./_lib/auth', () => ({ getAuthedUser: fx.getUser }));
vi.mock('./_lib/supabase', () => ({ createSupabaseAdmin: fx.createDb }));
vi.mock('./_lib/paypal', () => ({
  isPayPalEnabled: fx.enabled, getPayPalEnv: fx.env,
  getPayPalAccessToken: vi.fn(), getPayPalBaseUrl: vi.fn(), paypalRequestId: vi.fn(), verifyPayPalWebhookSignature: vi.fn(),
}));
vi.mock('./_lib/providers', () => ({ getPaymentProvider: fx.getProvider }));
vi.mock('./_lib/paypal-order-finalization', () => ({ finalizePayPalOrderPayment: fx.finalize }));

const providerId = 'synthetic-provider-order';
const owner = { id: 'auth-owner', email: 'owner@example.test', email_confirmed_at: '2026-01-01T00:00:00Z' };
const other = { id: 'auth-visitor', email: 'visitor@example.test', email_confirmed_at: '2026-01-01T00:00:00Z' };
const admin = { id: 'auth-admin', email: 'administrator@example.test', email_confirmed_at: '2026-01-01T00:00:00Z' };
const saved = { id: 'order', buyer_id: 'buyer-profile', seller_id: 'seller-profile', provider_order_id: providerId,
  payment_provider: 'PAYPAL', status: 'completed', payment_status: 'paid', paid_at: '2026-12-15T15:00:00Z', provider_capture_id: 'synthetic-capture',
  marketplace_pricing_version: 'marketplace-order-v3', total_charged: 20, currency: 'USD' };
const pending = { ...saved, status: 'created', payment_status: 'unpaid', paid_at: null, provider_capture_id: null };
let order: any;
let profile: any;
let activeAdmin: any;
let ledger: any;
let snapshots: any[];
let moneyRows: any[];
let faults: Set<string>;
let reads: Array<{ table: string; filters: Array<[string, unknown]> }>;

function read(table: string, filters: Array<[string, unknown]>, multi: boolean) {
  reads.push({ table, filters });
  if (faults.has(table)) return { data: null, error: { message: 'synthetic unavailable' } };
  let data: unknown;
  switch (table) {
    case 'orders': data = order; break;
    case 'profiles': data = profile; break;
    case 'user_roles': data = activeAdmin; break;
    case 'payout_ledger': data = ledger; break;
    case 'payout_snapshots': data = snapshots; break;
    case 'order_money_ledger': data = moneyRows; break;
    case 'order_items': data = [{ id: 'line', quantity: 1, product_id: 'product' }]; break;
    case 'products': data = [{ id: 'product', inventory_source: 'manual' }]; break;
    default: throw new Error('Unexpected fake database table: ' + table);
  }
  return { data: multi && !Array.isArray(data) ? data ? [data] : [] : data, error: null };
}
const db = {
  from(table: string) {
    const filters: Array<[string, unknown]> = [];
    const forbidden = (...args: unknown[]) => { fx.writes(table, ...args); throw new Error('Unexpected fake database write'); };
    const query = {
      select: (_columns: string) => query,
      eq: (field: string, value: unknown) => { filters.push([field, value]); return query; },
      in: (field: string, value: unknown) => { filters.push([field, value]); return query; },
      limit: (_count: number) => query,
      maybeSingle: async () => read(table, filters, false),
      then: (resolve: (value: unknown) => void) => resolve(read(table, filters, true)),
      insert: forbidden, update: forbidden, delete: forbidden, upsert: forbidden,
    };
    return query;
  },
  rpc: (...args: unknown[]) => { fx.writes('rpc', ...args); throw new Error('Unexpected fake RPC write'); },
};

beforeEach(() => {
  order = { ...saved }; profile = { id: 'buyer-profile', user_id: owner.id }; activeAdmin = null;
  ledger = { id: 'ledger' }; snapshots = [{ id: 'snapshot' }]; moneyRows = [{ id: 'money' }]; faults = new Set(); reads = [];
  fx.getUser.mockReset().mockResolvedValue({ user: owner, error: null });
  fx.createDb.mockReset().mockReturnValue(db);
  fx.enabled.mockReset().mockReturnValue(true);
  fx.env.mockReset().mockResolvedValue('sandbox');
  fx.getProvider.mockReset().mockReturnValue({ captureOrder: fx.providerCapture });
  fx.providerCapture.mockReset().mockRejectedValue(new PayPalProviderError({
    message: 'Synthetic provider approval pending', statusCode: 409, code: 'PAYPAL_APPROVAL_REQUIRED',
  }));
  fx.finalize.mockReset().mockResolvedValue({ ok: true, repaired: true });
  fx.writes.mockClear();
  vi.stubEnv('PAYPAL_SANDBOX_CLIENT_ID', 'fixture-not-a-credential');
  vi.stubEnv('PAYPAL_SANDBOX_CLIENT_SECRET', 'fixture-not-a-credential');
  vi.stubEnv('ADMIN_EMAILS', '');
  vi.stubEnv('BEEZIO_VENDOR_STOCK_RESERVATIONS', 'false');
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected actual network request'); }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

async function call({ header = 'Bearer synthetic-token', body = { orderID: providerId }, method = 'POST' }: any = {}) {
  const response = await handler({ httpMethod: method, headers: header ? { authorization: header } : {}, body: JSON.stringify(body) } as any, {} as any);
  return { status: (response as any).statusCode, body: JSON.parse((response as any).body) };
}

function noPaymentOrWrite() {
  expect(fx.getProvider).not.toHaveBeenCalled();
  expect(fx.providerCapture).not.toHaveBeenCalled();
  expect(fx.finalize).not.toHaveBeenCalled();
  expect(fx.writes).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
}
function readTables() { return reads.map(r => r.table); }

describe('actual PayPal capture HTTP handler', () => {
  it('leaves the existing payment pause gate intact', async () => {
    fx.enabled.mockReturnValue(false);
    expect((await call()).status).toBe(503);
    expect(fx.getUser).not.toHaveBeenCalled();
    expect(fx.createDb).not.toHaveBeenCalled();
    noPaymentOrWrite();
  });

  it.each(['', 'raw-token', 'Bearer', 'Bearer '])('denies anonymous/malformed bearer %j before any order DB access', async header => {
    expect((await call({ header })).status).toBe(401);
    expect(fx.getUser).not.toHaveBeenCalled();
    expect(fx.createDb).not.toHaveBeenCalled();
    noPaymentOrWrite();
  });

  it('denies invalid token before admin client, and does not trust a body token', async () => {
    fx.getUser.mockResolvedValue({ user: null, error: 'invalid fixture token' });
    expect((await call()).status).toBe(401);
    expect(fx.createDb).not.toHaveBeenCalled();
    expect((await call({ header: '', body: { orderID: providerId, access_token: 'fake-body-token' } })).status).toBe(401);
    noPaymentOrWrite();
  });

  it('blocks another signed-in shopper even with an exact provider order ID', async () => {
    fx.getUser.mockResolvedValue({ user: other, error: null });
    expect((await call()).status).toBe(403);
    expect(readTables()).toEqual(['orders', 'profiles']);
    noPaymentOrWrite();
  });

  it('seller or affiliate role does not substitute for buyer-owned order', async () => {
    fx.getUser.mockResolvedValue({ user: { ...other, id: 'seller-profile' }, error: null });
    expect((await call()).status).toBe(403);
    noPaymentOrWrite();
  });

  it.each([
    { buyer_id: null },
    { provider_order_id: 'different-provider' },
    { payment_provider: 'STRIPE' },
    { payment_provider: null },
  ])('rejects missing/mismatched order identity %j', async fields => {
    order = { ...saved, ...fields };
    expect((await call()).status).toBe(403);
    expect(readTables()).toEqual(['orders']);
    noPaymentOrWrite();
  });

  it('fails closed on missing buyer profile, mismatched mapping and profile read error', async () => {
    profile = null;
    expect((await call()).status).toBe(403);
    profile = { id: 'buyer-profile', user_id: other.id };
    expect((await call()).status).toBe(403);
    faults.add('profiles');
    expect((await call()).status).toBe(403);
    noPaymentOrWrite();
  });

  it('denies user-requested forceRepair even for the owning buyer or fake metadata admin', async () => {
    fx.getUser.mockResolvedValue({ user: { ...owner, user_metadata: { role: 'admin' } }, error: null });
    expect((await call({ body: { orderID: providerId, forceRepair: true } })).status).toBe(403);
    expect(readTables()).toEqual(['user_roles']);
    noPaymentOrWrite();
  });

  it('verified owning buyer can get idempotent confirmed result for saved paid order', async () => {
    const result = await call();
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ ok: true, order_id: saved.id, provider_order_id: providerId, provider_capture_id: saved.provider_capture_id, idempotent: true });
    expect(reads.find(v => v.table === 'orders')?.filters).toEqual([['provider_order_id', providerId]]);
    expect(reads.find(v => v.table === 'profiles')?.filters).toEqual([['id', saved.buyer_id]]);
    noPaymentOrWrite();
  });

  it('verified buyer-owned pending order alone reaches the synthetic provider with its exact ID', async () => {
    order = { ...pending }; ledger = null;
    const result = await call();
    expect(result.status).toBe(409);
    expect(fx.providerCapture).toHaveBeenCalledTimes(1);
    expect(fx.providerCapture).toHaveBeenCalledWith(providerId, expect.stringMatching(/^bzo_/), { total: 20, currency: 'USD' });
    expect(fx.finalize).not.toHaveBeenCalled();
    expect(fx.writes).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('normal buyer recovery of a verified paid capture is not administrative forced repair', async () => {
    snapshots = [];
    const result = await call();
    expect(result.status).toBe(200);
    expect(fx.finalize).toHaveBeenCalledTimes(1);
    expect(fx.finalize).toHaveBeenCalledWith(expect.objectContaining({ orderId: saved.id, providerOrderId: providerId, providerCaptureId: saved.provider_capture_id, paidAt: saved.paid_at, forceRepair: false }));
    expect(fx.getProvider).not.toHaveBeenCalled();
    expect(fx.writes).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not convert a partial ledger without verified paid capture evidence into a provider capture', async () => {
    order = { ...pending };
    expect((await call()).status).toBe(409);
    noPaymentOrWrite();
  });

  it('blocks a paid legacy record without saved capture timestamp', async () => {
    order = { ...saved, paid_at: null };
    expect((await call()).status).toBe(409);
    noPaymentOrWrite();
  });

  it('fails closed on order lookup or financial mirror read errors', async () => {
    faults.add('orders');
    expect((await call()).status).toBe(503);
    faults.clear(); faults.add('payout_ledger');
    expect((await call()).status).toBe(503);
    faults.clear(); faults.add('payout_snapshots');
    expect((await call()).status).toBe(503);
    noPaymentOrWrite();
  });

  it('verified active administrator can repair already paid/captured order only, without provider access', async () => {
    fx.getUser.mockResolvedValue({ user: admin, error: null });
    activeAdmin = { user_id: admin.id, role: 'admin', is_active: true };
    ledger = null;
    const result = await call({ body: { orderID: providerId, forceRepair: true } });
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ repaired: true, force_repair: true });
    expect(fx.finalize).toHaveBeenCalledWith(expect.objectContaining({ orderId: saved.id, providerOrderId: providerId, providerCaptureId: saved.provider_capture_id, forceRepair: true }));
    expect(fx.getProvider).not.toHaveBeenCalled();
    expect(fx.env).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('administrator is not allowed to start another buyer capture or force repair unpaid or unowned order', async () => {
    fx.getUser.mockResolvedValue({ user: admin, error: null });
    activeAdmin = { user_id: admin.id, role: 'admin', is_active: true };
    order = { ...pending }; ledger = null;
    expect((await call()).status).toBe(403);
    expect((await call({ body: { orderID: providerId, forceRepair: true } })).status).toBe(409);
    order = { ...saved }; profile = null;
    expect((await call({ body: { orderID: providerId, forceRepair: true } })).status).toBe(403);
    noPaymentOrWrite();
  });

  it('does not repair or recapture a closed/refunded order', async () => {
    order = { ...saved, payment_status: 'refunded' };
    expect((await call()).status).toBe(409);
    fx.getUser.mockResolvedValue({ user: admin, error: null });
    activeAdmin = { user_id: admin.id, role: 'admin', is_active: true };
    expect((await call({ body: { orderID: providerId, forceRepair: true } })).status).toBe(409);
    noPaymentOrWrite();
  });
});
