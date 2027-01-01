import {describe,it,expect,vi,afterEach} from 'vitest';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {freePages} from './free-pages';
import {releasePreviewPolicy} from '../shared/releaseHostPolicy';
import {previewSupabaseOptions} from '../src/lib/previewSupabase';
const prod='https://beezio.co',review='https://immutable.beezio-coupon-review.pages.dev';
const root='/__beezio-directory-mirror/';
const town='ottumwa-ia',version='a'.repeat(24),p='town-seo-preview-'+town+'/manifest.json',sha='b'.repeat(64);
const preview={schema:1,slug:town,state:'IA',name:'Ottumwa',rows:Array.from({length:16},(_,i)=>['Fixture '+i,'retail',i+' Main St'])};
const catalogFixture=()=>{const now=Date.now()-60000;return ({schema:1,source:prod+'/sitemap.xml',sourceSha256:sha,verifiedAt:new Date(now).toISOString(),expiresAt:new Date(now+7*86400000).toISOString(),paths:['/store/example','/product/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee']});};
const shell='<html><head><title>Beezio</title></head><body><div id="root"><h1>Welcome to Beezio</h1><p>Setting up your marketplace...</p></div></body></html>';
const assets=()=>{
 const files:Record<string,unknown>={['/data/public-catalog-sitemap.json']:catalogFixture(),[root+'index.json']:{schema:1,scopes:[town,'town-seo-nearby-ia','town-seo-sitemap','business-seo-sitemap']},[root+town+'/index.json']:{schema:1,objects:{[p]:sha}},[root+town+'/'+sha+'.json']:{[p]:JSON.stringify(preview)},[root+'town-seo-nearby-ia/index.json']:{schema:1,objects:{}},[root+'town-seo-sitemap/index.json']:{schema:1,objects:{'town-seo-sitemap/manifest.json':sha}},[root+'town-seo-sitemap/'+sha+'.json']:{'town-seo-sitemap/manifest.json':JSON.stringify({schema:1,processed:{'ottumwa-ia':1,'held-ia':0}})},[root+'business-seo-sitemap/index.json']:{schema:1,objects:{'business-seo-sitemap/manifest.json':sha}},[root+'business-seo-sitemap/'+sha+'.json']:{'business-seo-sitemap/manifest.json':JSON.stringify({schema:2,states:{IA:1}})}};
 return {ASSETS:{fetch:vi.fn(async(req:Request)=>files[new URL(req.url).pathname]?Response.json(files[new URL(req.url).pathname]):new Response(shell,{headers:{'content-type':'text/html'}}))},DIRECTORY_EDGE_PROXY_ENABLED:'true',BEEZIO_READ_ONLY_PREVIEW:'false'};
};
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('production-capable static mirror: exact same source and explicit host guard',()=>{
 it('recognizes exact production only; baked protected preview never opens',async()=>{
  for(const host of ['beezio.co','www.beezio.co'])expect(releasePreviewPolicy(host,false,true)).toBe(false);
  for(const host of ['','immutable.beezio-coupon-review.pages.dev','beezio-main.pages.dev','evil.beezio.co','beezio.co.evil.test','localhost'])expect(releasePreviewPolicy(host,false,true)).toBe(true);
  expect(releasePreviewPolicy('beezio.co',true,true)).toBe(true);
 });
 it('blocks unknown host/preview account or credentialed requests, retains production account routes and payment lock',async()=>{
  vi.stubGlobal('__BEEZIO_PRODUCTION_STATIC_MIRROR__',true);vi.stubGlobal('__BEEZIO_DIRECTORY_STATIC_MIRROR__',true);
  const env=assets(),upstream=vi.fn(async()=>Response.json({ok:true}));
  for(const host of ['https://beezio-coupon-review.pages.dev','https://beezio.co.evil.test','https://lookalike.beezio-coupon-review.pages.dev.evil.test']){
   const res=await freePages(new Request(host+'/__beezio/health'),env,upstream);expect(res.status).toBe(403);expect(res.headers.get('x-robots-tag')).toContain('noindex');
  }
  for(const host of [review,'https://beezio-main.pages.dev','https://immutable.beezio-main.pages.dev']){
   const denied=await freePages(new Request(host+'/.netlify/functions/seller-add-product',{method:'POST',body:'{}'}),env,upstream);
   expect(denied.status).toBe(405);expect(denied.headers.get('x-robots-tag')).toContain('noindex');
   expect((await freePages(new Request(host+'/.netlify/functions/account-owned-products'),env,upstream)).status).toBe(403);
   expect((await freePages(new Request(host+'/.netlify/functions/public-stores',{headers:{Authorization:'Bearer fixture'}}),env,upstream)).status).toBe(403);
  }
  // Even an accidentally enabled paired runtime proxy cannot bypass static data.
  expect((await freePages(new Request(prod+'/__beezio/directory-public/ottumwa-ia/manifest.json'),env,upstream)).status).toBe(404);
  expect(upstream).not.toHaveBeenCalled();
  expect(await (await freePages(new Request(prod+'/api/paypal/status'),env,upstream)).json()).toMatchObject({enabled:false});
  expect((await freePages(new Request(prod+'/api/paypal/create-order',{method:'POST',body:'{}'}),env,upstream)).status).toBe(503);
  expect(upstream).not.toHaveBeenCalled();
  // Only a fixture observes legitimate production route permissiveness; no real write.
  expect((await freePages(new Request(prod+'/.netlify/functions/seller-add-product',{method:'POST',body:'{}',headers:{Authorization:'Bearer fixture'}}),env,upstream)).status).toBe(200);
  expect(upstream).toHaveBeenCalledTimes(1);
  expect((await freePages(new Request(prod+'/signup'),env,upstream)).status).toBe(200);
 });
 it('renders same raw town data with canonical on both hosts, only preview noindexed, no provider directory reads',async()=>{
  vi.stubGlobal('__BEEZIO_PRODUCTION_STATIC_MIRROR__',true);vi.stubGlobal('__BEEZIO_DIRECTORY_STATIC_MIRROR__',true);
  const env=assets(),origin=vi.fn(async()=>{throw Error('No external provider in fixture')});
  for(const host of [prod,review]){
   const r=await freePages(new Request(host+'/directory/ia/ottumwa'),env,origin);
   expect(r.status).toBe(200);const html=await r.text();
   expect(html).toContain('Fixture 15');expect(html).not.toContain('Setting up your marketplace...');
   expect(html).toContain('rel="canonical" href="https://beezio.co/directory/ia/ottumwa"');
   expect(Boolean(r.headers.get('x-robots-tag')?.includes('noindex'))).toBe(host===review);
   expect(html.includes('content="noindex,nofollow"')).toBe(host===review);
  }
  const sitemap=await freePages(new Request(prod+'/sitemap.xml'),env,origin);expect(sitemap.status).toBe(200);const xml=await sitemap.text();expect(xml).toContain('https://beezio.co/directory/ia/ottumwa');expect(xml).not.toContain('/ia/held');expect(xml).toContain('/store/example');expect(xml).toContain('/product/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
  for(const host of [prod,review]){const alias=await freePages(new Request(host+'/.netlify/functions/public-sitemap'),env,origin);expect(alias.status).toBe(200);expect(await alias.text()).toBe(xml);expect(Boolean(alias.headers.get('x-robots-tag')?.includes('noindex'))).toBe(host===review);const head=await freePages(new Request(host+'/.netlify/functions/public-sitemap',{method:'HEAD'}),env,origin);expect(head.status).toBe(200);expect(await head.text()).toBe('');}
  const coupon=await freePages(new Request(review+'/coupon-sitemap.xml'),env,origin);
  expect(coupon.headers.get('x-robots-tag')).toContain('noindex');expect(await coupon.text()).not.toContain('<loc>');
  expect(origin).not.toHaveBeenCalled();
 });
 it('fails closed when production mode is compiled without the static reader',async()=>{
  vi.stubGlobal('__BEEZIO_PRODUCTION_STATIC_MIRROR__',true);vi.stubGlobal('__BEEZIO_DIRECTORY_STATIC_MIRROR__',false);
  const origin=vi.fn(async()=>Response.json({ok:true}));
  expect((await freePages(new Request(prod+'/__beezio/health'),assets(),origin)).status).toBe(503);
  expect(origin).not.toHaveBeenCalled();
 });
 it.skipIf(!process.env.BEEZIO_TEST_SEALED_MIRROR)('verified retained 312-town sitemap and raw HTML use only asset bytes',async()=>{
  vi.stubGlobal('__BEEZIO_PRODUCTION_STATIC_MIRROR__',true);vi.stubGlobal('__BEEZIO_DIRECTORY_STATIC_MIRROR__',true);
  const origin=vi.fn(async()=>{throw Error('external access forbidden')});
  const env={ASSETS:{fetch: async(req:Request)=>{
    const path=new URL(req.url).pathname;
    if(path==='/data/public-catalog-sitemap.json')return Response.json(catalogFixture());
    if(!path.startsWith(root))return new Response(shell,{headers:{'content-type':'text/html'}});
    try{return new Response(await readFile(join(process.env.BEEZIO_TEST_SEALED_MIRROR!,path.slice(root.length)),'utf8'),{headers:{'content-type':'application/json'}});}catch{return new Response(null,{status:404});}
  }}};
  for(const host of [prod,review]){
   const r=await freePages(new Request(host+'/sitemap.xml'),env,origin);
   expect(r.status).toBe(200);const xml=await r.text();
   // County guide is separately curated, not part of the city readiness catalog.
   const towns=[...xml.matchAll(/<loc>https:\/\/beezio.co\/directory\/[a-z]{2}\/[^<\/]+<\/loc>/g)].filter(x=>!x[0].includes('granville-county'));
   expect(towns.length).toBe(286);
   const b=await freePages(new Request(host+'/business-sitemap.xml'),env,origin);
   expect(b.status).toBe(200);const bx=await b.text();expect([...bx.matchAll(/town=/g)]).toHaveLength(310);
   const detail=await freePages(new Request(host+'/business-sitemap.xml?town=ottumwa-ia'),env,origin);
   expect(detail.status).toBe(200);expect(await detail.text()).toMatch(/https:\/\/beezio.co\/directory\/ia\/ottumwa\/(?:node|way|relation)-/);
   expect(Boolean(r.headers.get('x-robots-tag')?.includes('noindex'))).toBe(host===review);
  }
  expect(origin).not.toHaveBeenCalled();
 });
 it('client signup is enabled on real production, not a Pages review; no actual SDK auth request',async()=>{
  vi.stubEnv('VITE_PRODUCTION_STATIC_MIRROR','true');vi.stubEnv('VITE_RELEASE_PREVIEW','false');vi.stubEnv('VITE_FREE_HOSTING_SIGNUP','true');vi.stubEnv('VITE_PAYMENTS_ENABLED','false');
  const provider=vi.fn(async()=>Response.json({ok:true}));const options=previewSupabaseOptions('https://fixture.supabase.co','test-public',provider);
  const denied=await options.global.fetch('https://fixture.supabase.co/auth/v1/signup',{method:'POST',body:'{}'});
  expect(denied.status).toBe(403);expect(provider).not.toHaveBeenCalled();expect(options.auth.persistSession).toBe(false);
  vi.stubGlobal('location',{hostname:'immutable.beezio-coupon-review.pages.dev'});vi.resetModules();
  let signup=await import('../src/utils/freeHostingSignup');
  expect(signup.freeHostingSignup).toBe(false);expect(signup.paymentsAvailable).toBe(false);
  vi.stubGlobal('location',{hostname:'beezio.co'});vi.resetModules();signup=await import('../src/utils/freeHostingSignup');
  expect(signup.freeHostingSignup).toBe(true);expect(signup.paymentsAvailable).toBe(false);
 });
});
