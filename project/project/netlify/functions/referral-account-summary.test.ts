import { describe, expect, it, beforeEach, vi } from 'vitest';
const { auth, admin } = vi.hoisted(() => ({ auth: vi.fn(), admin: vi.fn() }));
vi.mock('./_lib/auth', () => ({
  getAuthedUser: auth,
  assertEmailVerified: (user: any) => { if (!user.email_confirmed_at) throw Object.assign(new Error('unverified'), { statusCode: 403 }); },
}));
vi.mock('./_lib/supabase', () => ({ createSupabaseAdmin: admin }));
import { handler } from './referral-account-summary';

const owner = { id: 'auth-a', email_confirmed_at: '2026-12-01' };
const paidOrder = (id: string, payment_status='paid') => ({ id, payment_status, status: 'fulfilled', provider_capture_id: 'capture', paid_at: '2026-12-03' });
const record = (id: string, order_id: string, payee_user_id: string, payee_role:string, status:string, amount:number) =>
  ({ id, order_id, payee_user_id, payee_role, status, amount, created_at: '2026-12-04' });
const dataset = {
  profiles: [{ id: 'profile-a', user_id: owner.id }, { id: 'profile-b', user_id: 'auth-b' }],
  influencer_referrals: [
    { id: '1', influencer_profile_id: 'profile-a', recruited_profile_id: 'shopper-x', recruited_role: 'buyer' },
    { id: '2', influencer_profile_id: 'profile-a', recruited_profile_id: 'shopper-x', recruited_role: 'buyer' },
    { id: '3', influencer_profile_id: 'profile-a', recruited_profile_id: 'biz-x', recruited_role: 'seller' },
    { id: '4', influencer_profile_id: 'profile-a', recruited_profile_id: 'biz-x', recruited_role: 'affiliate' },
    { id: '5', influencer_profile_id: 'profile-b', recruited_profile_id: 'private', recruited_role: 'buyer' },
  ],
  payout_snapshots: [
    record('1', 'one', 'profile-a', 'INFLUENCER', 'PENDING_HOLD', 1),
    record('2', 'one', owner.id, 'INFLUENCER', 'READY_TO_PAY', .5),
    record('3', 'two', owner.id, 'INFLUENCER', 'PAID', 1),
    record('4', 'three', owner.id, 'INFLUENCER', 'ON_HOLD_DISPUTE', .5),
    record('5', 'four', owner.id, 'INFLUENCER', 'PAID', 9),
    record('6', 'missing', owner.id, 'INFLUENCER', 'READY_TO_PAY', 4),
    record('7', 'one', 'profile-b', 'INFLUENCER', 'PAID', 99),
    record('8', 'one', owner.id, 'SELLER', 'PAID', 500),
    record('9', 'five', owner.id, 'INFLUENCER', 'READY_TO_PAY', 8),
    record('10', 'six', owner.id, 'INFLUENCER', 'ON_HOLD_DISPUTE', 3),
  ],
  orders: [paidOrder('one'), paidOrder('two'), paidOrder('three'), paidOrder('four', 'refunded'), paidOrder('five', 'pending'), { ...paidOrder('six', 'refund_pending'), dispute_status:'OPEN' }],
};
const Db = (failedTable?: string) => ({
  from: vi.fn((table: keyof typeof dataset) => {
    let rows = [...dataset[table]] as any[];
    const q: any = {};
    q.select = vi.fn(() => q);
    q.eq = vi.fn((k: string, v: unknown) => { rows = rows.filter(row => row[k] === v); return q; });
    q.in = vi.fn((k: string, v: unknown[]) => { rows = rows.filter(row => v.includes(row[k])); return q; });
    q.order = vi.fn(() => q);
    const result = (data: any[]) => ({ data, error: table === failedTable ? new Error('backend disconnected') : null });
    q.limit = vi.fn((n: number) => Promise.resolve(result(rows.slice(0, n))));
    q.range = vi.fn((start: number, end: number) => Promise.resolve(result(rows.slice(start, end + 1))));
    return q;
  }),
});
async function request(method='GET', headers:any={ authorization: 'Bearer owner-jwt' }, query:any={}) {
  const response = await handler({ httpMethod: method, headers, queryStringParameters: query } as any, {} as any, () => {});
  if (!response) throw Error('No response');
  return { status: response.statusCode, body: JSON.parse(response.body || '{}'), headers: response.headers };
}
beforeEach(() => { vi.clearAllMocks(); auth.mockResolvedValue({ user: owner }); admin.mockReturnValue(Db()); });
describe('referral account safe read-only endpoint', () => {
  it('binds queries to verified owner and shows only qualified persisted orders', async () => {
    const { status, body, headers } = await request();
    expect(status).toBe(200);
    expect(headers?.['Cache-Control']).toBe('no-store');
    expect(body).toMatchObject({ referredShoppers: 1, referredBusinesses: 1, qualifyingOrders: 2,
      balances: { pending:100, disputed:350, ready:50, paid:100, review:2100 }, paidBeforeReviewCents:900 });
    expect(JSON.stringify(body)).not.toMatch(/private|profile-b|profile-a|auth-a|shopper-x|biz-x|capture/);
    expect(body.recentActivity).toHaveLength(8);
  });
  it('rejects attempts to pay, supply a victim ID or omit a verified JWT', async () => {
    expect((await request('POST')).status).toBe(405);
    expect((await request('GET', {})).status).toBe(401);
    expect((await request('GET', { authorization: 'Bearer owner' }, { profileId:'profile-b' })).status).toBe(400);
    expect(admin).not.toHaveBeenCalled();
    auth.mockResolvedValueOnce({ user: null });
    expect((await request()).status).toBe(401);
    auth.mockResolvedValueOnce({ user: { id: owner.id } });
    expect((await request()).status).toBe(403);
    expect(admin).not.toHaveBeenCalled();
  });
  it('fails closed on incomplete accounting reads rather than inventing zero balances', async () => {
    admin.mockReturnValueOnce(Db('orders'));
    const response = await request();
    expect(response.status).toBe(503);
    expect(response.body).not.toHaveProperty('balances');
    expect(response.body.error).not.toContain('backend disconnected');
  });
});

it('preserves paid historical entries but does not treat terminal or inconsistent states as earned', async()=>{
  const {buildReferralAccountSummary}=await import('../../shared/referralAccountSummary');
  for(const status of ['refunded','reversed','canceled','declined','voided','chargeback','disputed']){
    const result=buildReferralAccountSummary([], [{id:'snapshot',order_id:'order',status:'PAID',amount:1,created_at:'2026-12-04'}],
      [{...paidOrder('order'),status}]);
    expect(result.qualifyingOrders,status).toBe(0);
    expect(result.balances.paid,status).toBe(0);
    expect(result.paidBeforeReviewCents,status).toBe(100);
    expect(result.balances.review,status).toBe(100);
  }
});
