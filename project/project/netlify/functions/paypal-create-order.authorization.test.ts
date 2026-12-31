/** HTTP authentication boundary for every checkout type: closed-network tests. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handler } from './paypal-create-order';

const fx = vi.hoisted(() => ({
  getUser: vi.fn(), createDb: vi.fn(), enabled: vi.fn(), env: vi.fn(),
  getProvider: vi.fn(), requireAdmin: vi.fn(), writes: vi.fn(),
}));
vi.mock('./_lib/auth', () => ({ getAuthedUser: fx.getUser, requireAdmin: fx.requireAdmin }));
vi.mock('./_lib/supabase', () => ({ createSupabaseAdmin: fx.createDb }));
vi.mock('./_lib/paypal', () => ({
  isPayPalEnabled: fx.enabled, getPayPalEnv: fx.env,
  getPayPalAccessToken: vi.fn(), getPayPalBaseUrl: vi.fn(), paypalRequestId: vi.fn(), verifyPayPalWebhookSignature: vi.fn(),
}));
vi.mock('./_lib/providers', () => ({ getPaymentProvider: fx.getProvider }));

const user = { id: 'auth-owner', email: 'owner@example.test', email_confirmed_at: '2026-01-01T00:00:00Z' };
const owned = { id: 'buyer-profile', user_id: user.id };
let candidate: any, alias: any, reads: string[];
const db = {
  from(table: string) {
    if (table !== 'profiles') throw new Error('Unexpected database table: ' + table);
    let filter = '', value: unknown;
    const forbidden = (...args: unknown[]) => { fx.writes(table, ...args); throw new Error('Unexpected write'); };
    const query = {
      select: () => query,
      eq: (column: string, val: unknown) => { filter = column; value = val; return query; },
      maybeSingle: async () => {
        reads.push(filter + ':' + value);
        return filter === 'id' ? candidate : alias;
      },
      insert: forbidden, update: forbidden, delete: forbidden, upsert: forbidden,
    };
    return query;
  },
  rpc: (...args: unknown[]) => { fx.writes('rpc', ...args); throw new Error('Unexpected RPC'); },
};

beforeEach(() => {
  candidate = { data: owned, error: null }; alias = { data: owned, error: null }; reads = [];
  fx.getUser.mockReset().mockResolvedValue({ user, error: null });
  fx.enabled.mockReset().mockReturnValue(true);
  fx.createDb.mockReset().mockReturnValue(db);
  fx.env.mockReset().mockResolvedValue('sandbox');
  fx.getProvider.mockReset().mockImplementation(() => { throw new Error('Unexpected provider'); });
  fx.requireAdmin.mockReset().mockRejectedValue(new Error('Not admin'));
  fx.writes.mockClear();
  vi.stubEnv('PAYPAL_SANDBOX_CLIENT_ID', 'fixture-not-a-credential');
  vi.stubEnv('PAYPAL_SANDBOX_CLIENT_SECRET', 'fixture-not-a-credential');
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected network'); }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

async function call({ header = 'Bearer synthetic-token', body = { context: { buyer_id: owned.id } } }: any = {}) {
  const response = await handler({ httpMethod: 'POST', headers: header ? { authorization: header } : {}, body: JSON.stringify(body) } as any, {} as any);
  return { status: (response as any).statusCode, body: JSON.parse((response as any).body) };
}
function noPaymentOrWrite() {
  expect(fx.getProvider).not.toHaveBeenCalled();
  expect(fx.writes).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
}
function notPastIdentity() {
  expect(fx.env).not.toHaveBeenCalled();
  expect(fx.requireAdmin).not.toHaveBeenCalled();
  noPaymentOrWrite();
}
describe('actual PayPal create HTTP handler buyer boundary', () => {
  it('keeps existing pause before authentication or privileged work', async () => {
    fx.enabled.mockReturnValue(false);
    expect((await call()).status).toBe(503);
    expect(fx.getUser).not.toHaveBeenCalled();
    expect(fx.createDb).not.toHaveBeenCalled();
    notPastIdentity();
  });
  it.each(['', 'raw-token', 'Bearer', 'Bearer '])('rejects anonymous/malformed authorization %j before DB', async header => {
    expect((await call({ header, body: { context: { buyer_id: owned.id }, access_token: 'body-token' } })).status).toBe(401);
    expect(fx.getUser).not.toHaveBeenCalled();
    expect(fx.createDb).not.toHaveBeenCalled();
    notPastIdentity();
  });
  it('rejects invalid token', async () => {
    fx.getUser.mockResolvedValue({ user: null, error: 'invalid' });
    expect((await call()).status).toBe(401);
    expect(fx.createDb).not.toHaveBeenCalled();
    notPastIdentity();
  });
  it.each([undefined, null, '', ' ', 7])('requires explicit string buyer ID %j', async buyer_id => {
    expect((await call({ body: { context: { buyer_id } } })).status).toBe(400);
    expect(fx.createDb).not.toHaveBeenCalled();
    notPastIdentity();
  });
  it('rejects another profile before configuration or admin override', async () => {
    candidate = { data: { id: 'other-profile', user_id: 'other-user' }, error: null };
    expect((await call({ body: { context: { buyer_id: 'other-profile', fee_overrides: {} } } })).status).toBe(403);
    expect(reads).toEqual(['id:other-profile']);
    notPastIdentity();
  });
  it('does not fall back from an auth-user ID collision with mismatched ownership', async () => {
    candidate = { data: { id: user.id, user_id: 'other-user' }, error: null };
    expect((await call({ body: { context: { buyer_id: user.id } } })).status).toBe(403);
    expect(reads).toEqual(['id:' + user.id]);
    notPastIdentity();
  });
  it.each([{ data: null, error: { message: 'ambiguous' } }, { data: { id: owned.id, user_id: null }, error: null }, { data: null, error: null }])('rejects failed/unowned explicit profile %j', async result => {
    candidate = result;
    expect((await call()).status).toBe(403);
    expect(reads).toEqual(['id:' + owned.id]);
    notPastIdentity();
  });
  it('rejects ambiguous auth-ID alias rather than using supplied identity', async () => {
    candidate = { data: null, error: null };
    alias = { data: null, error: { message: 'ambiguous' } };
    expect((await call({ body: { context: { buyer_id: user.id } } })).status).toBe(403);
    expect(reads).toEqual(['id:' + user.id, 'user_id:' + user.id]);
    notPastIdentity();
  });
  it('allows exact buyer profile through old cart validation without changing payment rules', async () => {
    const result = await call();
    expect(result.status).toBe(400);
    expect(result.body.error).toBe('Missing cart line_items');
    expect(fx.env).toHaveBeenCalledOnce();
    expect(reads).toEqual(['id:' + owned.id]);
    noPaymentOrWrite();
  });
  it('allows exact verified own auth-ID alias with unique profile through old cart validation', async () => {
    candidate = { data: null, error: null };
    const result = await call({ body: { context: { buyer_id: user.id } } });
    expect(result.status).toBe(400);
    expect(result.body.error).toBe('Missing cart line_items');
    expect(reads).toEqual(['id:' + user.id, 'user_id:' + user.id]);
    noPaymentOrWrite();
  });
  it('still rejects fee override by an ordinary authenticated owner', async () => {
    const result = await call({ body: { context: { buyer_id: owned.id, fee_overrides: {} } } });
    expect(result.status).toBe(403);
    expect(result.body.code).toBe('FEE_OVERRIDE_FORBIDDEN');
    expect(fx.requireAdmin).toHaveBeenCalledOnce();
    noPaymentOrWrite();
  });
});
