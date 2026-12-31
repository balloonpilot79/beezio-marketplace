import { describe, expect, it, vi } from 'vitest';
import { freePages, allowedFreeApiNames } from './free-pages';
import { classifyFreeApi, freeApi, publicFreeHandlers, privateFreeHandlers, accountFreeHandlers } from './free-api';

const assets = { ASSETS: { fetch: vi.fn(async () => new Response('asset')) } };
const closedNetwork = () => vi.fn(async () => { throw new Error('Attempted external upstream'); });
const blocked = [
  'paypal-create-order','paypal-capture-order','paypal-webhook','business-ad-checkout',
  'business-ad-campaign-review','business-billing-checkout','business-ad-controls',
  'payouts-run-batch','campaign-collector','campaign-collect','campaign-observation',
];

describe('integrated free-release routing', () => {
  it('keeps the fixed Pages allowlist exactly aligned with authenticated free backend handlers', () => {
    expect([...allowedFreeApiNames].sort()).toEqual([...publicFreeHandlers,...privateFreeHandlers,...accountFreeHandlers].sort());
  });

  it('keeps PayPal runtime status false and every paid, quote or collector handler outside free dispatch', async () => {
    const fetcher = closedNetwork();
    const status = await freePages(new Request('https://beezio.co/api/paypal/status'), assets, fetcher);
    expect(await status.json()).toMatchObject({enabled:false,configured:false});
    for (const endpoint of blocked) {
      expect(allowedFreeApiNames.has(endpoint)).toBe(false);
      expect(classifyFreeApi(endpoint,'POST','capture',true,'capture')).toBe('deny');
      expect((await freePages(new Request('https://beezio.co/.netlify/functions/'+endpoint,{method:'POST',headers:{Authorization:'Bearer synthetic'},body:'{}'}), assets, fetcher)).status).toBe(503);
      expect((await freeApi(new Request('https://qa/functions/v1/beezio-free-api/'+endpoint,{method:'POST',headers:{Authorization:'Bearer synthetic'},body:'{}'}))).status).toBe(503);
    }
    for(const path of ['/api/paypal/create-order','/api/paypal/capture-order','/api/campaign-observation','/api/campaign/collect']){
      expect((await freePages(new Request('https://beezio.co'+path,{method:'POST',body:'{}'}),assets,fetcher)).status).toBe(503);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('allows only signed-in inquiry submit, own list, admin-review/status dispatch; no payment action', () => {
    for (const [method, action] of [['GET','mine'],['GET','review'],['POST','submit'],['POST','status']]) {
      expect(classifyFreeApi('business-advertising-inquiries',method,action,false)).toBe('deny');
      expect(classifyFreeApi('business-advertising-inquiries',method,action,true)).toBe('account');
    }
    for(const action of ['checkout','capture','create','pay','subscribe','activate','payout','']){
      expect(classifyFreeApi('business-advertising-inquiries','POST',action,true,action)).toBe('deny');
    }
    // Account classification is not identity or admin authorization; the
    // handler independently verifies JWT, active roles and owner scope.
  });

  it('keeps referral summary read-only, non-public, and never allows payout or write dispatch', () => {
    expect(classifyFreeApi('referral-account-summary','GET','',true)).toBe('account');
    expect(classifyFreeApi('referral-account-summary','GET','',false)).toBe('deny');
    expect(classifyFreeApi('referral-account-summary','POST','payout',true,'payout')).toBe('deny');
    expect(classifyFreeApi('referral-account-summary','POST','',true)).toBe('deny');
  });
});
