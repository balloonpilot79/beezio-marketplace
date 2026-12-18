import {afterEach, beforeEach, expect, it, vi} from 'vitest';
const auth=vi.hoisted(()=>vi.fn());
vi.mock('../netlify/functions/_lib/auth',()=>({requireSellerOrAdmin:auth}));
import {handler} from '../netlify/functions/giveaway-sponsor-pricing';
const event=(method='GET')=>({httpMethod:method,headers:{}} as any);
beforeEach(()=>{auth.mockReset();vi.stubEnv('BEEZIO_GIVEAWAY_SPONSOR_PRICING','[{"prize_cents":1200,"fee_cents":300}]')});
afterEach(()=>vi.unstubAllEnvs());
it('never returns prices to unsigned visitors or unauthorized buyers',async()=>{
 for(const statusCode of [401,403]) {
  auth.mockRejectedValueOnce(Object.assign(new Error('Denied'),{statusCode}));
  const result:any=await handler(event(),{} as any);
  expect(result.statusCode).toBe(statusCode);
  expect(result.body).not.toContain('fee_cents');
  expect(result.headers['Cache-Control']).toContain('no-store');
 }
});
it('returns only configured private tiers for a business',async()=>{
 auth.mockResolvedValue({accessRole:'seller'});
 const result:any=await handler(event(),{} as any);
 expect(result.statusCode).toBe(200);expect(JSON.parse(result.body)).toEqual({tiers:[{prize_cents:1200,fee_cents:300}]});
 expect(result.headers['Vary']).toBe('Authorization');
});
it('fails closed on invalid pricing and rejects writes',async()=>{
 auth.mockResolvedValue({accessRole:'admin'});vi.stubEnv('BEEZIO_GIVEAWAY_SPONSOR_PRICING','[]');
 expect((await handler(event(),{} as any) as any).statusCode).toBe(503);
 expect((await handler(event('POST'),{} as any) as any).statusCode).toBe(405);
});
