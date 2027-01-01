import { describe,it,expect,vi } from 'vitest';
import { freePages,allowedFreeApiNames,readOnlyPreviewPublicApiNames } from './free-pages';
import { publicFreeHandlers,privateFreeHandlers,accountFreeHandlers } from './free-api';
const asset={ASSETS:{fetch:vi.fn(async()=>new Response('asset'))}};
describe('independent free Cloudflare routing',()=>{
it('keeps the API allowlist aligned with the backend',()=> expect([...allowedFreeApiNames].sort()).toEqual([...publicFreeHandlers,...privateFreeHandlers,...accountFreeHandlers].sort()));
it('review server allowlist matches backend explicit anonymous public reads',()=>expect([...readOnlyPreviewPublicApiNames].sort()).toEqual([...publicFreeHandlers].sort()));
it('review mode denies methods or private/auth reads before provider or DB calls',async()=>{
 const preview={...asset,BEEZIO_READ_ONLY_PREVIEW:'true'};
 const upstream=vi.fn(async(_input:RequestInfo|URL,_init?:RequestInit)=>Response.json({ok:true}));
 for(const [method,path] of [['POST','/.netlify/functions/seller-add-product'],['POST','/api/public/store/get'],['PUT','/api/unknown'],['DELETE','/directory/ia/ottumwa'],['OPTIONS','/api/public/store/get']]){
  const r=await freePages(new Request('https://review.beezio-coupon-review.pages.dev'+path,{method}),preview,upstream);
  expect(r.status).toBe(405);expect(r.headers.get('cache-control')).toBe('no-store');
 }
 for(const path of ['/.netlify/functions/account-owned-products','/.netlify/functions/referral-account-summary','/.netlify/functions/business-advertising-inquiries?action=mine','/.netlify/functions/business-follows?action=announcement','/.netlify/functions/directory-claims?action=listing','/api/signup/bootstrap','/.netlify/functions/public-stores?token=example']){
  expect((await freePages(new Request('https://review.beezio-coupon-review.pages.dev'+path),preview,upstream)).status).toBe(403);
 }
 for(const headers of [{Authorization:'Bearer fixture'},{Cookie:'session=fixture'},{apikey:'fixture'}]){
  expect((await freePages(new Request('https://review.beezio-coupon-review.pages.dev/.netlify/functions/public-stores',{headers}),preview,upstream)).status).toBe(403);
 }
 expect(upstream).not.toHaveBeenCalled();
 const publicRead=await freePages(new Request('https://review.beezio-coupon-review.pages.dev/.netlify/functions/public-stores'),preview,upstream);
 expect(publicRead.status).toBe(200);expect(upstream).toHaveBeenCalledTimes(1);
 expect(new Headers(upstream.mock.calls[0][1]?.headers).has('authorization')).toBe(false);
});
it('baked review modes cannot be reopened by absent/false runtime bindings or a wrong host',async()=>{
 const upstream=vi.fn(async()=>Response.json({ok:true}));
 for(const flag of ['__BEEZIO_READ_ONLY_BUILD_PREVIEW__','__BEEZIO_ISOLATED_CACHE_PREVIEW__']){
  vi.stubGlobal(flag,true);
  try{
   const env={...asset,BEEZIO_READ_ONLY_PREVIEW:'false',DIRECTORY_EDGE_PROXY_ENABLED:'false'};
   for(const host of ['beezio.co','beezio-coupon-review.pages.dev','lookalike.beezio-coupon-review.pages.dev.evil.test']){
    expect((await freePages(new Request('https://'+host+'/__beezio/health'),env,upstream)).status).toBe(403);
   }
   const base='https://immutable.beezio-coupon-review.pages.dev';
   expect((await freePages(new Request(base+'/.netlify/functions/seller-add-product',{method:'POST',body:'{}'}),env,upstream)).status).toBe(405);
   expect((await freePages(new Request(base+'/.netlify/functions/referral-account-summary'),env,upstream)).status).toBe(403);
   expect((await freePages(new Request(base+'/.netlify/functions/business-advertising-inquiries?action=mine'),env,upstream)).status).toBe(403);
   expect((await freePages(new Request(base+'/__beezio/health'),env,upstream)).status).toBe(200);
   if(flag==='__BEEZIO_READ_ONLY_BUILD_PREVIEW__'){
    expect((await freePages(new Request(base+'/__beezio/directory-public/ottumwa-ia/manifest.json'),env,upstream)).status).toBe(404);
   }
  }finally{vi.unstubAllGlobals();}
 }
 expect(upstream).not.toHaveBeenCalled();
});
it('restores coarse Cloudflare-only location with no provider calls, no persistence and no trusted header override',async()=>{
 const upstream=vi.fn(async()=>Response.json({ok:true}));
 const endpoint='https://beezio.co/.netlify/functions/shopping-area';
 for(const [metadata,expected] of [
  [{country:'US',city:'Ottumwa',regionCode:'IA',postalCode:'52501',latitude:'40.9',longitude:'-92.4'}, {city:'Ottumwa',state:'IA',zip:''}],
  [{country:'US',city:'Daytona Beach',regionCode:'FL'}, {city:'Daytona Beach',state:'FL',zip:''}],
  [{country:'CA',city:'Ottumwa',regionCode:'IA'},null],
  [{country:'US',city:'<script>',regionCode:'IA'},null],
  [{country:'US',city:'Ottumwa',regionCode:'ZZ'},null], [undefined,null],
 ] as const){
   const request=new Request(endpoint,{headers:{'cf-ipcity':'Ottumwa','cf-ipcountry':'US','x-forwarded-for':'192.0.2.1'}});
   if(metadata)Object.defineProperty(request,'cf',{value:metadata});
   const response=await freePages(request,asset,upstream);
   expect(response.status).toBe(200);expect(await response.json()).toEqual(expected);
   expect(response.headers.get('cache-control')).toBe('private, no-store');
   expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
 }
 const preview=new Request('https://immutable.beezio-coupon-review.pages.dev/.netlify/functions/shopping-area');
 const result=await freePages(preview,{...asset,BEEZIO_READ_ONLY_PREVIEW:'true'},upstream);
 expect(result.status).toBe(200);expect(await result.json()).toBeNull();
 expect((await freePages(new Request(endpoint,{method:'POST'}),asset,upstream)).status).toBe(405);
 expect(upstream).not.toHaveBeenCalled();
});
it('never sends payment/unknown APIs upstream',async()=>{
 const fetcher=vi.fn();for(const path of ['/api/paypal/create-order','/.netlify/functions/paypal-webhook','/api/unknown']){
 expect((await freePages(new Request('https://beezio.co'+path,{method:'POST',body:'{}'}),asset,fetcher)).status).toBe(503);}
 expect(fetcher).not.toHaveBeenCalled();
});
it('routes known public and verified-user API traffic only to the fixed backend',async()=>{
 const fetcher=vi.fn(async()=>new Response('{"ok":true}',{headers:{'Content-Type':'application/json'}}));
 const result=await freePages(new Request('https://beezio.co/api/public/store/resolve?slug=christiansicecream'),asset,fetcher);
 expect(result.status).toBe(200);expect(String(fetcher.mock.calls[0][0])).toBe('https://jzciypbdqkuwrepbfipx.supabase.co/functions/v1/beezio-free-api/public-store-resolve?slug=christiansicecream');
 await freePages(new Request('https://beezio.co/.netlify/functions/seller-add-product',{method:'POST',body:'{}',headers:{Authorization:'Bearer test',Cookie:'private'}}),asset,fetcher);
 const headers=(fetcher.mock.calls[1][1] as RequestInit).headers as Headers;expect(headers.get('Authorization')).toBe('Bearer test');expect(headers.get('Cookie')).toBeNull();
});
});
