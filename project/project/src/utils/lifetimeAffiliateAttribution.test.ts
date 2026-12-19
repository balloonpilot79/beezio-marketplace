import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getRecruitSignupPath, buildAmbassadorPrintInvite, withAmbassadorCapture, withRecruitCode } from './referralSharing';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('../lib/supabase', () => ({ supabase: { rpc } }));

const keys = { receipt:'beezio_lifetime_affiliate_v1', provisional:'beezio_lifetime_provisional_v1' };
const now = () => Math.floor(Date.now() / 1000);
const candidate = (suffix: number, observedAt: number) =>
  '10000000-0000-4000-8000-' + String(suffix).padStart(12,'0') + '.' + observedAt + '.' + 'a'.repeat(64);

describe('lifetime affiliate browser capture', () => {
  const values = new Map<string,string>();
  const cookies = new Map<string,string>();
  let location: { search: string; protocol: string; pathname: string };
  beforeEach(() => {
    values.clear();
    cookies.clear();
    rpc.mockReset();
    vi.resetModules();
    location = { search:'', protocol:'https:', pathname:'/' };
    const localStorage = {
      getItem: (key: string) => values.get(key) || null,
      setItem: (key: string, value: string) => values.set(key,value),
      removeItem: (key: string) => values.delete(key),
    };
    vi.stubGlobal('window',{ localStorage, location });
    vi.stubGlobal('document',{
      get cookie() { return [...cookies].map(parts => parts.join('=')).join('; '); },
      set cookie(record: string) {
        expect(record).toContain('Path=/; SameSite=Lax; Secure');
        const [name,value] = record.split(';')[0].split('=');
        cookies.set(name,value);
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('records static arrivals without an RPC then validates in order at sign-up', async () => {
    rpc.mockImplementation((_name,{ referral_code, observed_at })=>({
      abortSignal:async () => ({ data:referral_code==='good_code' ? candidate(1,observed_at) : null, error:null }),
    }));
    const module=await import('./lifetimeAffiliateAttribution');
    location.pathname='/directory/iowa/ottumwa';
    location.search='?ref=bad';
    await module.captureLifetimeAffiliateFromUrl();
    location.pathname='/towns/ottumwa-ia';
    location.search='?ref=good_code';
    await module.captureLifetimeAffiliateFromUrl();
    expect(rpc).not.toHaveBeenCalled();
    expect(JSON.parse(values.get(keys.provisional) || '[]').map((item: {code:string})=>item.code)).toEqual(['bad','good_code']);
    location.pathname='/signup';
    location.search='?ref=latest';
    const receipt=await module.lifetimeAffiliateSignupReceipt();
    expect(rpc.mock.calls.map(([,args])=>args.referral_code)).toEqual(['bad','good_code']);
    expect(values.get(keys.receipt)).toBe(receipt);
    expect(cookies.get(keys.receipt)).toBe(receipt);
    expect(values.has(keys.provisional)).toBe(false);
  });

  it.each(['chooser','seller-qr'])('starts signed first-touch from the actual %s invite and preserves it on signup', async mode => {
    rpc.mockImplementation((_name,{ referral_code, observed_at })=>({
      abortSignal:async () => ({ data:referral_code==='BZO123' ? candidate(1,observed_at) : null, error:null }),
    }));
    const module=await import('./lifetimeAffiliateAttribution');
    const invite=mode==='seller-qr' ? new URL(buildAmbassadorPrintInvite('BZO123')) : new URL('https://beezio.co/i/BZO123');
    const entry=new URL(getRecruitSignupPath(decodeURIComponent(invite.pathname.split('/')[2]),invite.searchParams.get('intent')),invite.origin);
    location.pathname=entry.pathname;location.search=entry.search;
    const initial=await module.lifetimeAffiliateSignupReceipt();
    expect(initial).toBeTruthy();
    expect(rpc.mock.calls[0][1].referral_code).toBe('BZO123');
    const signup=new URL(withAmbassadorCapture(withRecruitCode('/signup?intent=community','BZO123'),'BZO123'),invite.origin);
    location.pathname=signup.pathname;location.search=signup.search;
    expect(await module.lifetimeAffiliateSignupReceipt()).toBe(initial);
    const later=new URL(getRecruitSignupPath('SECOND',null),invite.origin);
    location.pathname=later.pathname;location.search=later.search;
    expect(await module.lifetimeAffiliateSignupReceipt()).toBe(initial);
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('keeps malformed legacy invite separate and fails closed for an unresolved/ambiguous official invite',async()=>{
    const module=await import('./lifetimeAffiliateAttribution');
    rpc.mockImplementation(()=>({abortSignal:async()=>({data:null,error:null})}));
    const invalid=new URL(getRecruitSignupPath('bad&code',null),'https://beezio.co');
    expect(invalid.searchParams.get('recruit')).toBe('bad&code');
    location.pathname=invalid.pathname;location.search=invalid.search;
    expect(await module.lifetimeAffiliateSignupReceipt()).toBeUndefined();
    expect(rpc).not.toHaveBeenCalled();
    const ambiguous=new URL(getRecruitSignupPath('DUPLICATE',null),'https://beezio.co');
    location.pathname=ambiguous.pathname;location.search=ambiguous.search;
    expect(await module.lifetimeAffiliateSignupReceipt()).toBeUndefined();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(values.has(keys.receipt)).toBe(false);
  });

  it('keeps clean town deal arrivals provisional without a database call', async () => {
    const module = await import('./lifetimeAffiliateAttribution');
    location.pathname = '/directory/fl/daytona-beach/deals/';
    location.search = '?ambassador=holiday';
    await module.captureLifetimeAffiliateFromUrl();
    expect(rpc).not.toHaveBeenCalled();
    expect(JSON.parse(values.get(keys.provisional) || '[]')).toMatchObject([{ code: 'holiday' }]);
    expect(module.isStaticTownReferralPath('/directory/fl/daytona-beach/way-7')).toBe(false);
  });

  it('keeps the earlier verified first touch across later valid codes and restores either storage channel', async () => {
    const first=candidate(1,now()-300);
    const second=candidate(2,now()-50);
    cookies.set(keys.receipt,first);
    values.set(keys.receipt,second);
    location.search='?ref=another';
    const module=await import('./lifetimeAffiliateAttribution');
    expect(await module.lifetimeAffiliateSignupReceipt()).toBe(first);
    expect(values.get(keys.receipt)).toBe(first);
    expect(rpc).not.toHaveBeenCalled();
    cookies.clear();
    expect(await module.lifetimeAffiliateSignupReceipt()).toBe(first);
    expect(cookies.get(keys.receipt)).toBe(first);
  });

  it('expires after 60 days and never treats unrelated recruitment as a lifetime referral', async () => {
    const module=await import('./lifetimeAffiliateAttribution');
    expect(module.receiptExpirySeconds(candidate(2,now()-5184000),now())).toBeNull();
    expect(module.receiptExpirySeconds(candidate(2,now()-5183999),now())).toBe(now()+1);
    expect(module.receiptExpirySeconds(candidate(2,now()-3600),now())).not.toBeNull();
    expect(module.lifetimeAffiliateCode(new URLSearchParams('recruit=OTHER&affiliate=promo_1'))).toBeNull();
    expect(module.lifetimeAffiliateCode(new URLSearchParams('ambassador=friend_1&ref=legacy'))).toBe('friend_1');
  });

  it('retains genuine legacy product clicks but never assigns clicks to a generic Share & Earn landing', async () => {
    const tracking=await import('./referralTracking');
    const generic = new URLSearchParams('ref=abc&ambassador=abc');
    expect(tracking.getAffiliateClickToken(generic,'/product/sku')).toBe('');
    expect(tracking.getAffiliateClickToken(new URLSearchParams('ref=abc&ambassador=abc&uid=abc'),'/store/shop/product/sku')).toBe('abc');
    expect(tracking.getAffiliateClickToken(new URLSearchParams('ref=legacy'),'/product/sku')).toBe('legacy');
    expect(tracking.getAffiliateClickToken(new URLSearchParams('ref=generic'),'/stores')).toBe('');
    expect(tracking.getAffiliateClickToken(new URLSearchParams('affiliate=legacy'),'/store/shop')).toBe('legacy');
  });
});
