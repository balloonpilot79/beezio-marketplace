import {describe,expect,it} from 'vitest';
import recover,{config} from '../netlify/edge-functions/giveaway-link-recovery';
import townEdge from '../netlify/edge-functions/town-search';
import {townDirectDeals} from '../shared/townDirectDeals';

const origin='https://beezio.co';
const routes=[
 '/directory/fl/orlando/deals/sushi-saint-bites',
 '/directory/fl/tampa/deals/stones-tacos',
 '/directory/fl/daytona-beach/deals/hard-deck-half-price-pizza',
];
const get=(p:string,method='GET')=>recover(new Request(origin+p,{method}));
const malformed=(p:string)=>'/giveawayshttps://beezio.co'+p;
const pattern=new RegExp(config.pattern);

describe('rescue malformed existing giveaway+deal links without an open redirect',()=>{
 it.each(routes)('redirects %s to its normal town item route',async(path)=>{
  const bad=malformed(path);
  expect(pattern.test(bad)).toBe(true);
  const response=get(bad);
  expect(response?.status).toBe(302);
  expect(response?.headers.get('location')).toBe(path);
  expect(response?.headers.get('cache-control')).toBe('no-store');
  const [, ,state,city,,id]=path.split('/');
  // Follow the target through the existing production metadata edge handler.
  // The existing handler, not this rescue, controls availability and 404s.
  const current=townDirectDeals(state,city);
  const active=current?.deals.some(row=>row.id===id);
  const html='<html><head><title>App</title></head><body><div id="root"></div></body></html>';
  const target=await townEdge(new Request(origin+response!.headers.get('location')),{next:async()=>new Response(html,{headers:{'content-type':'text/html'}})});
  expect(target?.status).toBe(active ? 200 : 404);
  expect(await target?.text()).toContain(origin+path);
 });
 it('also handles one normalized slash, preserves referral / campaign / Facebook / variant data, and drops unsafe controls',()=>{
  const path='/giveawayshttps:/beezio.co'+routes[0];
  expect(pattern.test(path)).toBe(true);
  const response=get(path+'?utm_source=facebook&utm_campaign=Local+offer&bzshare=3&bzsv=4&ref=partner&fbclid=click123&next=https%3A%2F%2Fevil.example&redirect=%2F%2Fevil.example&bzcard=1');
  const redirected=new URL(response!.headers.get('location')!,origin);
  expect(redirected.origin).toBe(origin);expect(redirected.pathname).toBe(routes[0]);
  expect(Object.fromEntries(redirected.searchParams)).toEqual({utm_source:'facebook',utm_campaign:'Local offer',bzshare:'3',bzsv:'4',ref:'partner',fbclid:'click123'});
  expect(get(path,'HEAD')?.status).toBe(302);
  expect(get(path,'POST')).toBeUndefined();
 });
 it.each([
  '/giveaways','/giveaways/','/directory/fl/orlando/deals/sushi-saint-bites',
  '/giveawayshttps://elsewhere.example/directory/fl/orlando/deals/a',
  '/giveawayshttps://beezio.co.evil.example/directory/fl/orlando/deals/a',
  '/giveawayshttps://beezio.co@evil.example/directory/fl/orlando/deals/a',
  '/giveawayshttps://beezio.co//evil.example/directory/fl/orlando/deals/a',
  '/giveawayshttps://beezio.co/admin/secret',
  '/giveawayshttps://beezio.co/directory/fl/orlando/deals/a%2f%2fevil.example',
  '/giveawayshttps://beezio.co/directory/fl/orlando/deals/a/extra',
 ])('never matches %s',path=>{expect(pattern.test(path)).toBe(false);expect(get(path)).toBeUndefined()});
});
