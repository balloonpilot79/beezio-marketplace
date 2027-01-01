import { describe, it, expect } from 'vitest';
import worker, { couponSeo } from './coupon-seo';
const shell='<html><head><title>Beezio</title></head><body><div id="root"><div>Loading</div></div></body></html>';
let calls:string[]=[];
const env={ASSETS:{fetch:async (r:Request)=>{calls.push(r.url);return new Response(shell,{headers:{'content-type':'text/html','etag':'old'}});}}};
const now=Date.parse('2026-12-30T16:00:00Z');
describe('Cloudflare local deal search response',()=>{
 it('renders real offer text and canonical link without JavaScript, preserving preview noindex',async()=>{
  const r=await couponSeo(new Request('https://review.beezio-coupon-review.pages.dev/directory/ia/ottumwa/deals?token=private'),env,now);
  const html=await r.text();
  expect(r.status).toBe(200);expect(html).toContain('Taco John');expect(html).toContain('Coupons &amp; Deals in Ottumwa');expect(html).toContain('https://beezio.co/directory/ia/ottumwa/deals');expect(html).toContain('noindex,follow');expect(r.headers.get('x-robots-tag')).toContain('noindex');expect(calls.at(-1)).not.toContain('token');
 });
 it('serves 404/noindex for missing and expired offer ids',async()=>{
  const r=await couponSeo(new Request('https://beezio.co/directory/ia/ottumwa/deals/not-a-real-offer'),env,now);
  expect(r.status).toBe(404);expect(r.headers.get('x-robots-tag')).toContain('noindex');expect(await r.text()).toContain('Offer no longer listed');
 });
 it('excludes preview URLs and uses only currently indexable production coupon paths',async()=>{
  const p=await couponSeo(new Request('https://review.beezio-coupon-review.pages.dev/coupon-sitemap.xml'),env,now);expect(await p.text()).not.toContain('<loc>');
  const r=await couponSeo(new Request('https://beezio.co/coupon-sitemap.xml'),env,now);const xml=await r.text();expect(xml).toContain('https://beezio.co/directory/ia/ottumwa/deals');expect(xml).toContain('https://beezio.co/national-deals?coupon=mcd-fries');expect(xml).not.toContain('boot_');expect(xml).not.toContain('coupon=fuel-prices');
 });
 it('worker entry never treats execution context as an offer date',async()=>{const r=await worker.fetch(new Request('https://review.beezio-coupon-review.pages.dev/directory/ia/ottumwa/deals'),env);expect(r.status).toBe(200);expect(await r.text()).toContain('Coupons &amp; Deals in Ottumwa');});
 it('leaves unrelated routes untouched',async()=>{
  await couponSeo(new Request('https://beezio.co/directory/ia/ottumwa'),env,now);expect(calls.at(-1)).toBe('https://beezio.co/directory/ia/ottumwa');
 });
});
