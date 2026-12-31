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

  it('keeps the held advertiser intake route unavailable until its privilege fix is incorporated', () => {
    expect(allowedFreeApiNames.has('business-advertising-inquiries')).toBe(false);
    expect(classifyFreeApi('business-advertising-inquiries','POST','submit',true)).toBe('deny');
  });

  it('keeps referral summary read-only, non-public, and never allows payout or write dispatch', () => {
    expect(classifyFreeApi('referral-account-summary','GET','',true)).toBe('account');
    expect(classifyFreeApi('referral-account-summary','GET','',false)).toBe('deny');
    expect(classifyFreeApi('referral-account-summary','POST','payout',true,'payout')).toBe('deny');
    expect(classifyFreeApi('referral-account-summary','POST','',true)).toBe('deny');
  });
});
