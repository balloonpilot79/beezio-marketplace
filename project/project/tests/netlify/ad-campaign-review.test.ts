import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reviewOneTimeCampaign } from '../../netlify/functions/_lib/ad-campaign-review';
import { handler } from '../../netlify/functions/business-ad-campaign-review';
const fx = vi.hoisted(() => ({ auth: vi.fn(), verify: vi.fn(), db: vi.fn(), read: vi.fn(), rpc: vi.fn(), writes: vi.fn() }));
vi.mock('../../netlify/functions/_lib/auth', () => ({ getAuthedUser: fx.auth, assertEmailVerified: fx.verify }));
vi.mock('../../netlify/functions/_lib/supabase', () => ({ createSupabaseAdmin: fx.db }));
const uid = '00000000-0000-4000-8000-000000000001';
const pid = '00000000-0000-4000-8000-000000000002';
const bid = '00000000-0000-4000-8000-000000000003';
const other = '00000000-0000-4000-8000-000000000004';
const now = Date.parse('2026-12-31T00:00:00.000Z');
const input = { action: 'review', business_id: bid, start: '2027-05-01T12:00:00.000Z', dealDays: [29, 0, 7, 15], expectedCents: 4900, recurring: false };
const scope = { ownerUserId: uid, profileId: pid, businessId: bid, market: 'IA/Ottumwa', membership: false, dailyDealWaived: true, featuredWaived: true };
let rows: Record<string, any>;
function fakeDb() {
  return {
    from(table: string) {
      let filters: Array<[string, unknown]> = [];
      const forbidden = (...args: unknown[]) => { fx.writes(table, ...args); throw new Error('unexpected write'); };
      const query = {
        select: () => query,
        eq: (col: string, value: unknown) => { filters.push([col,value]); return query; },
        in: () => query,
        maybeSingle: async () => { fx.read(table, filters); return rows[table]; },
        then: (resolve: (data: unknown) => void) => { fx.read(table, filters); return resolve(rows[table]); },
        insert: forbidden, update: forbidden, delete: forbidden, upsert: forbidden,
      }; return query;
    },
    rpc: fx.rpc,
  };
}
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(now);
  vi.stubEnv('BEEZIO_AD_CAMPAIGN_REVIEW_ENABLED','true');
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Real network forbidden'); }));
  rows = {
    profiles: { data: { id: pid, user_id: uid }, error: null },
    directory_crm_businesses: { data: { id: bid, owner_profile_id: pid, market: scope.market }, error: null },
    directory_business_claims: { data: { id: 'claim', business_id: bid, claimant_id: uid, status: 'approved' }, error: null },
    business_promotion_rates: { data: [{ placement: 'daily_deal', fees_waived: true },{ placement: 'featured', fees_waived: true }], error: null },
  };
  fx.auth.mockReset().mockResolvedValue({ user: { id: uid }, error: null });
  fx.verify.mockReset();
  fx.db.mockReset().mockReturnValue(fakeDb());
  fx.read.mockClear(); fx.rpc.mockReset().mockResolvedValue({ data: false, error: null }); fx.writes.mockClear();
});
afterEach(() => {
  expect(fetch).not.toHaveBeenCalled(); expect(fx.writes).not.toHaveBeenCalled();
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs();
});
describe('one-time ad proposal review', () => {
  it('has exactly one 30-day feature and four distinct 24-hour windows, no charge/token', () => {
    const result = reviewOneTimeCampaign(scope,input,now);
    expect(result).toMatchObject({ currency:'USD', proposed_cents:4900, term_days:30, recurring:false, renews:false, free_store_unaffected:true, payment_authorized:false, payment_available:false, review_confirmed:false });
    expect(result.windows).toEqual([
      {placement:'featured',starts_at:'2027-05-01T12:00:00.000Z',ends_at:'2027-05-31T12:00:00.000Z'},
      {placement:'daily_deal',starts_at:'2027-05-01T12:00:00.000Z',ends_at:'2027-05-02T12:00:00.000Z'},
      {placement:'daily_deal',starts_at:'2027-05-08T12:00:00.000Z',ends_at:'2027-05-09T12:00:00.000Z'},
      {placement:'daily_deal',starts_at:'2027-05-16T12:00:00.000Z',ends_at:'2027-05-17T12:00:00.000Z'},
      {placement:'daily_deal',starts_at:'2027-05-30T12:00:00.000Z',ends_at:'2027-05-31T12:00:00.000Z'},
    ]);
    expect(result.blockers).toContain('EXISTING_FREE_PLACEMENT_WAIVER');
  });
  it.each([[], [1,2,3], [1,2,3,3], [0,1,2,30], [0,1,2,-1], [0,1,2,3.5], ['1',2,3,4]])('rejects invalid deal days %j', (...args) => {
    const value = Array.isArray(args[0]) ? args[0] : args;
    expect(() => reviewOneTimeCampaign(scope,{...input,dealDays:value},now)).toThrow();
  });
  it.each([0,200,500,3900,4901,'4900'])('rejects unapproved amount %j', expectedCents => {
    expect(() => reviewOneTimeCampaign(scope,{...input,expectedCents},now)).toThrow();
  });
  it.each([true, undefined, 'false'])('rejects renewal ambiguity %j', recurring => {
    expect(() => reviewOneTimeCampaign(scope,{...input,recurring},now)).toThrow();
  });
  it.each(['2027-05-01','2027-02-30T12:00:00.000Z','2026-12-31T00:10:00.000Z','2027-12-31T00:00:00.000Z','2027-05-01T12:00:00-05:00'])('rejects invalid or ambiguous start %j', start => {
    expect(() => reviewOneTimeCampaign(scope,{...input,start},now)).toThrow();
  });
  it('holds overlapping Q1 campaign and included membership, including partial overlap', () => {
    for (const start of ['2027-01-05T12:00:00.000Z','2027-03-29T12:00:00.000Z','2026-12-31T12:00:00.000Z']) {
      const review = reviewOneTimeCampaign({...scope,membership:true},{...input,start},now);
      expect(review.blockers).toEqual(expect.arrayContaining(['Q1_FREE_ENTITLEMENTS_MUST_BE_HONORED','FEATURED_ALREADY_INCLUDED_WITH_MEMBERSHIP','FEATURED_MEMBERSHIP_POLICY_CONFLICT']));
      expect(review.payment_authorized).toBe(false);
    }
  });
  it('requires identical review digest, invalidating changed business, campaign and existing benefit state; confirmation never authorizes payment', () => {
    const review = reviewOneTimeCampaign(scope,input,now);
    const confirm = {...input,consent:true,reviewDigest:review.review_digest};
    expect(reviewOneTimeCampaign(scope,confirm,now)).toMatchObject({review_confirmed:true,payment_authorized:false});
    expect(() => reviewOneTimeCampaign(scope,{...confirm,dealDays:[1,2,3,4]},now)).toThrow();
    expect(() => reviewOneTimeCampaign({...scope,businessId:other},confirm,now)).toThrow();
    expect(() => reviewOneTimeCampaign({...scope,ownerUserId:other},confirm,now)).toThrow();
    expect(() => reviewOneTimeCampaign({...scope,membership:true},confirm,now)).toThrow();
    expect(() => reviewOneTimeCampaign({...scope,dailyDealWaived:false},confirm,now)).toThrow();
    expect(() => reviewOneTimeCampaign({...scope,featuredWaived:false},confirm,now)).toThrow();
  });
});
async function call(body: object = input, header='Bearer synthetic') {
  const res = await handler({ httpMethod:'POST', headers:header ? {authorization:header} : {}, body:JSON.stringify(body) } as never,{} as never,()=>{});
  if (!res) throw new Error('No response');
  return {status:res.statusCode,body:JSON.parse(res.body||'{}')};
}
describe('actual HTTP campaign review', () => {
  it('defaults off before auth, database or provider', async () => {
    vi.stubEnv('BEEZIO_AD_CAMPAIGN_REVIEW_ENABLED','');
    expect((await call()).status).toBe(503);
    expect(fx.auth).not.toHaveBeenCalled(); expect(fx.db).not.toHaveBeenCalled();
  });
  it.each(['','raw-token','Bearer'])('rejects malformed or anonymous bearer %j', async header => {
    expect((await call({...input,access_token:'fake'},header)).status).toBe(401);
    expect(fx.auth).not.toHaveBeenCalled(); expect(fx.db).not.toHaveBeenCalled();
  });
  it('rejects invalid auth and unverified email before privileged reads', async () => {
    fx.auth.mockResolvedValueOnce({user:null,error:'invalid'});
    expect((await call()).status).toBe(401);
    fx.verify.mockImplementationOnce(()=>{throw Object.assign(new Error('Verify email'),{statusCode:403});});
    expect((await call()).status).toBe(403); expect(fx.db).not.toHaveBeenCalled();
  });
  it.each(['create','capture','subscribe','refund'])('never supports a payment action %j', async action => {
    expect((await call({...input, action})).status).toBe(400);
    expect(fx.db).not.toHaveBeenCalled();
  });
  it('fails closed for spoofed profile or business owner, or absent approved claim', async () => {
    rows.profiles.data.user_id = other;
    expect((await call()).status).toBe(409);
    rows.profiles.data.user_id = uid;
    rows.directory_crm_businesses.data.owner_profile_id = other;
    expect((await call()).status).toBe(404);
    rows.directory_crm_businesses.data.owner_profile_id = pid;
    rows.directory_business_claims.data.status = 'pending';
    expect((await call()).status).toBe(404);
    expect(fx.rpc).not.toHaveBeenCalled();
  });
  it('fails closed for unavailable grants/waivers or membership status', async () => {
    fx.rpc.mockResolvedValueOnce({data:null,error:{message:'unavailable'}});
    expect((await call()).status).toBe(409);
    rows.business_promotion_rates.data = [];
    expect((await call()).status).toBe(409);
  });
  it('uses verified owner and business market; ignores attempt to bypass free benefits or membership', async () => {
    fx.rpc.mockResolvedValue({data:true,error:null});
    const res = await call({...input,business_id:bid,owner_user_id:other,market:'FL/Other',membership:false,dailyDealWaived:false});
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({market:scope.market,payment_available:false,payment_authorized:false});
    expect(res.body.blockers).toContain('FEATURED_ALREADY_INCLUDED_WITH_MEMBERSHIP');
    expect(res.body.blockers).toContain('EXISTING_FREE_PLACEMENT_WAIVER');
    expect(fx.rpc).toHaveBeenCalledExactlyOnceWith('has_directory_powerhouse',{owner_user_id:uid});
    expect(fx.read).toHaveBeenCalledWith('directory_crm_businesses',[['id',bid],['owner_profile_id',pid]]);
  });
});
