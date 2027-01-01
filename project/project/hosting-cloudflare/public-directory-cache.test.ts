import { describe,it,expect,vi,afterEach } from 'vitest';
import {directoryCacheTarget,MAX_DIRECTORY_JSON,boundedDirectoryJson} from '../shared/publicDirectoryRead';
import {publicDirectoryCachedFetch,publicDirectoryProxy,allowDirectoryProxyMiss} from './public-directory-cache';
import {freePages} from './free-pages';
import {browserDirectoryUrl,readPublicDirectory,reportDirectoryDiagnostic} from '../src/utils/publicDirectoryBrowserCache';
import {shouldRefreshPublicActivity,currentPublicActivity} from '../src/utils/publicActivityRefresh';
const root='https://jzciypbdqkuwrepbfipx.supabase.co/storage/v1/object/public/directory-public/v1/';
const path='ottumwa-ia/'+'a'.repeat(24)+'/restaurants/1.json';
const mutable='town-seo-preview-ottumwa-ia/manifest.json';
const proxy='https://beezio.co/__beezio/directory-public/';
const fake=()=>{
 const entries=new Map<string,Response>();
 return {match:vi.fn(async(k:Request)=>entries.get(k.url)?.clone()),put:vi.fn(async(k:Request,r:Response)=>{entries.set(k.url,r.clone());})};
};
afterEach(()=>vi.unstubAllGlobals());
describe('public directory cache isolation',()=>{
 it('accepts only canonical known public bucket paths; blocks arbitrary URLs, credentials, query and signed/private objects',()=>{
  expect(directoryCacheTarget(root+path)?.immutable).toBe(true);
  expect(directoryCacheTarget(root+mutable)?.immutable).toBe(false);
  for(const url of [root+path+'?token=x',root+path+'#x',root+'ottumwa-ia/'+'.'.repeat(5)+'/manifest.json',root+'directory-source/raw.json',root+'ottumwa-ia/business-credentials.json',root.replace('public/directory-public','sign/directory-source')+path,root.replace('supabase.co','supabase.co.evil.test')+path,root.replace('https:','http:')+path])expect(directoryCacheTarget(url),url).toBeUndefined();
 });
 it('reuses exact public version and short TTL current pointers without query or cookie propagation',async()=>{
  const cache=fake(),originFetch=vi.fn(async()=>Response.json([{id:'node-1'}]));
  const reader=publicDirectoryCachedFetch('https://beezio.co',originFetch as typeof fetch,cache);
  for(let i=0;i<2;i++)expect(await (await reader(root+path)).json()).toEqual([{id:'node-1'}]);
  expect(originFetch).toHaveBeenCalledTimes(1);
  expect(cache.put).toHaveBeenCalledTimes(1);
  expect(cache.put.mock.calls[0][1].headers.get('cache-control')).toBe('public, max-age=21600');
  await reader(root+mutable);expect(cache.put.mock.calls[1][1].headers.get('cache-control')).toBe('public, max-age=60');
  expect(originFetch.mock.calls[0][1]).toMatchObject({method:'GET',credentials:'omit',redirect:'error'});
 });
 it('actual town SSR shares public source objects across ref queries without exposing session headers',async()=>{
  const cache=fake();vi.stubGlobal('caches',{default:cache});
  const f=vi.fn(async()=>Response.json({schema:1,slug:'ottumwa-ia',state:'IA',name:'Ottumwa',rows:Array.from({length:16},(_,i)=>['Real Shop '+i,'retail',i+' Main'])}));
  const env={ASSETS:{fetch:async()=>new Response('<html><head><title>Beezio</title></head><body><div id="root">Loading</div></body></html>',{headers:{'content-type':'text/html'}})}};
  for(const ref of ['one','two']){
   const response=await freePages(new Request('https://beezio.co/directory/ia/ottumwa?ref='+ref,{headers:{Cookie:'session=private'}}),env,f as typeof fetch);
   expect(response.status).toBe(200);const html=await response.text();expect(html).toContain('Real Shop 15');expect(html).not.toContain('session=private');
  }
  expect(f).toHaveBeenCalledTimes(2);
  expect(f.mock.calls.every((args:any)=>!new Headers(args[1].headers).has('cookie'))).toBe(true);
 });
 it('never writes shared cache for bearer/session, cookie, range, wrong method, private or error response',async()=>{
  const cache=fake(),f=vi.fn(async()=>Response.json({error:'nope'},{status:503}));
  const reader=publicDirectoryCachedFetch('https://beezio.co',f as typeof fetch,cache);
  for(const init of [{headers:{Authorization:'Bearer secret'}},{headers:{Cookie:'session=secret'}},{headers:{Range:'bytes=0-5'}},{method:'POST'}])await reader(root+path,init);
  await reader(root.replace('public/directory-public','authenticated/directory-source')+path);
  await reader(root+path);
  expect(cache.put).not.toHaveBeenCalled();
  expect(cache.match).toHaveBeenCalledTimes(1);
 });
 it('rejects no-store/private, oversized, malformed and personalized upstream results',async()=>{
  for(const response of [Response.json({x:1},{headers:{'cache-control':'private'}}),Response.json({x:1},{headers:{'set-cookie':'auth=a'}}),new Response('x'.repeat(MAX_DIRECTORY_JSON+1),{headers:{'content-type':'application/json'}}),new Response('not json',{headers:{'content-type':'application/json'}})])expect(await boundedDirectoryJson(response)).toBeUndefined();
 });
 it('proxy defaults OFF, no arbitrary or mixed-auth route, preserves missing and returns safe CORS only for known public JSON',async()=>{
  const cache=fake(),f=vi.fn(async()=>Response.json([{id:'node-1'}]));
  expect((await publicDirectoryProxy(new Request(proxy+path),false,f as typeof fetch,cache))?.status).toBe(404);
  expect((await publicDirectoryProxy(new Request(proxy+path,{headers:{authorization:'Bearer x'}}),true,f as typeof fetch,cache))?.status).toBe(400);
  expect((await publicDirectoryProxy(new Request(proxy+path+'?key=x'),true,f as typeof fetch,cache))?.status).toBe(400);
  expect((await publicDirectoryProxy(new Request(proxy+'../../private.json'),true,f as typeof fetch,cache))).toBeUndefined();
  expect(f).not.toHaveBeenCalled();
  const out=await publicDirectoryProxy(new Request(proxy+path),true,f as typeof fetch,cache);expect(out?.status).toBe(200);expect(out?.headers.get('access-control-allow-origin')).toBe('*');expect(f).toHaveBeenCalledTimes(1);
  const miss=await publicDirectoryProxy(new Request(proxy+mutable),true,vi.fn(async()=>Response.json({statusCode:'404'},{status:400})) as typeof fetch,cache);expect(miss?.status).toBe(404);expect(miss?.headers.get('cache-control')).toBe('no-store');
 });
 it('isolated diagnostic returns only fixed non-sensitive reason enums; never forwards rejected requests',async()=>{
  const cache=fake(),f=vi.fn(async()=>Response.json({schema:1}));
  for(const [header,reason] of [['authorization','authorization-present'],['cookie','cookie-present'],['apikey','apikey-present'],['range','range-present']]){
   const req=new Request(proxy+path,{headers:{[header]:'secret-fixture-never-output'}});
   const normal=await publicDirectoryProxy(req,true,f as typeof fetch,cache);
   expect(normal?.status).toBe(400);expect(await normal?.text()).toBe('');
   const d=await publicDirectoryProxy(req,true,f as typeof fetch,cache,true);
   expect(d?.status).toBe(400);expect(await d?.json()).toEqual({reason});
   expect(d?.headers.get('cache-control')).toBe('no-store');expect(d?.headers.get('x-robots-tag')).toContain('noindex');
  }
  const denied=await publicDirectoryProxy(new Request(proxy+path+'?x=private'),true,f as typeof fetch,cache,true);
  expect(await denied?.json()).toEqual({reason:'search'});
  expect(f).not.toHaveBeenCalled();expect(cache.put).not.toHaveBeenCalled();
  const fresh=await publicDirectoryProxy(new Request(proxy+path),true,f as typeof fetch,cache,true);
  expect(fresh?.headers.get('x-beezio-directory-diagnostic')).toBe('miss');
  const repeated=await publicDirectoryProxy(new Request(proxy+path),true,f as typeof fetch,cache,true);
  expect(repeated?.headers.get('x-beezio-directory-diagnostic')).toBe('hit');expect(f).toHaveBeenCalledTimes(1);
  const normal=await publicDirectoryProxy(new Request(proxy+path),true,f as typeof fetch,cache);
  expect(normal?.headers.has('x-beezio-directory-diagnostic')).toBe(false);
  const bad=await publicDirectoryProxy(new Request(proxy+mutable),true,vi.fn(async()=>Response.json({secret:'never output'},{status:403})) as typeof fetch,cache,true);
  expect(bad?.status).toBe(503);expect(await bad?.json()).toEqual({reason:'upstream-status'});
  const invalid=await publicDirectoryProxy(new Request(proxy+mutable),true,vi.fn(async()=>new Response('invalid body secret')) as typeof fetch,cache,true);
  expect(await invalid?.json()).toEqual({reason:'payload-content-type'});
 });
 it('real Ottumwa manifest fixture remains usable without caching when public origin metadata forbids sharing',async()=>{
  const actualManifest={attribution:'© OpenStreetMap contributors',categories:{automotive:{count:39,pages:['c21e046ede7261e90bb56e3a/automotive/1.json']},'real-estate':{count:3,pages:['c21e046ede7261e90bb56e3a/real-estate/1.json']},restaurants:{count:57,pages:['c21e046ede7261e90bb56e3a/restaurants/1.json','c21e046ede7261e90bb56e3a/restaurants/2.json']},retail:{count:58,pages:['c21e046ede7261e90bb56e3a/retail/1.json','c21e046ede7261e90bb56e3a/retail/2.json']},services:{count:67,pages:['c21e046ede7261e90bb56e3a/services/1.json','c21e046ede7261e90bb56e3a/services/2.json']},'things-to-do':{count:22,pages:['c21e046ede7261e90bb56e3a/things-to-do/1.json']},vehicles:{count:14,pages:['c21e046ede7261e90bb56e3a/vehicles/1.json']}},fetched_at:'2026-12-05T04:54:29+00:00',license_url:'https://www.openstreetmap.org/copyright',listing_count:259,market:{boundary_vintage:2025,estimate_vintage:2025,geoid:'1960465',id:'place-1960465',name:'Ottumwa',point:{lat:41.0309545,lon:-92.4116665779832},population:25319,slug:'ottumwa-ia',state:'IA',state_fips:'19',state_name:'Iowa'},schema_version:1,source_extract:{provider:'Geofabrik',replication_timestamp:'2026-12-04T21:21:30Z',source_url:'https://download.geofabrik.de/north-america/us/iowa/iowa-261204.osm.pbf'},version:'c21e046ede7261e90bb56e3a'};
  const url=proxy+'ottumwa-ia/manifest.json',cache=fake();
  const exact=vi.fn(async()=>Response.json(actualManifest,{headers:{'content-type':'application/json','content-length':'1356','cache-control':'max-age=60'}}));
  const first=await publicDirectoryProxy(new Request(url),true,exact as typeof fetch,cache,true);
  expect(await first?.json()).toEqual(actualManifest);expect(first?.headers.get('x-beezio-directory-diagnostic')).toBe('miss');
  const repeat=await publicDirectoryProxy(new Request(url),true,exact as typeof fetch,cache,true);
  expect(repeat?.headers.get('x-beezio-directory-diagnostic')).toBe('hit');expect(exact).toHaveBeenCalledTimes(1);
  for(const [name,value,reason] of [['set-cookie','fixture-secret','set-cookie'],['cache-control','private, no-store','cache-control'],['vary','Authorization, Cookie','vary']]){
   const local=fake(), f=vi.fn(async()=>Response.json(actualManifest,{headers:{'content-length':'1356',[name]:value}}));
   const out=await publicDirectoryProxy(new Request(url),true,f as typeof fetch,local,true);
   expect(out?.status).toBe(200);expect(await out?.json()).toEqual(actualManifest);
   expect(out?.headers.get('cache-control')).toBe('no-store');expect(out?.headers.has('set-cookie')).toBe(false);expect(out?.headers.has('vary')).toBe(false);
   expect(out?.headers.get('x-beezio-directory-diagnostic')).toBe('uncached-'+reason);expect(local.put).not.toHaveBeenCalled();expect(f).toHaveBeenCalledTimes(1);
   expect(String(f.mock.calls[0][0])).toBe(root+'ottumwa-ia/manifest.json');expect(f.mock.calls[0][1]).toMatchObject({method:'GET',credentials:'omit',headers:{Accept:'application/json'}});
   await publicDirectoryProxy(new Request(url,{headers:{Cookie:'real-session'}}),true,f as typeof fetch,local,true);expect(f).toHaveBeenCalledTimes(1);
   await publicDirectoryProxy(new Request(url),true,f as typeof fetch,local,true);expect(f).toHaveBeenCalledTimes(2);expect(local.put).not.toHaveBeenCalled();
  }
  const rejectBad=vi.fn(async()=>new Response('invalid',{headers:{'content-type':'application/json','cache-control':'no-store'}}));
  const bad=await publicDirectoryProxy(new Request(url),true,rejectBad as typeof fetch,fake(),true);expect(bad?.status).toBe(503);expect(await bad?.json()).toEqual({reason:'payload-invalid-json'});
  const oversize=vi.fn(async()=>new Response('x'.repeat(MAX_DIRECTORY_JSON+1),{headers:{'content-type':'application/json','cache-control':'no-store'}}));
  const tooLarge=await publicDirectoryProxy(new Request(url),true,oversize as typeof fetch,fake(),true);expect(tooLarge?.status).toBe(503);expect(await tooLarge?.json()).toEqual({reason:'payload-size'});
 });
 it('client diagnostics report only status and an allowlisted enum, never arbitrary upstream text',async()=>{
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{}), info=vi.spyOn(console,'info').mockImplementation(()=>{});
  try{
   await reportDirectoryDiagnostic(Response.json({reason:'cookie-present',value:'secret'},{status:400}));
   await reportDirectoryDiagnostic(Response.json({reason:'arbitrary-secret'},{status:503}));
   await reportDirectoryDiagnostic(Response.json({anything:'private'},{headers:{'x-beezio-directory-diagnostic':'hit'}}));
   expect(warn.mock.calls).toEqual([['[Beezio directory diagnostic]',400,'cookie-present'],['[Beezio directory diagnostic]',503,'unclassified']]);
   expect(info.mock.calls).toEqual([['[Beezio directory diagnostic]',200,'hit']]);
  }finally{warn.mockRestore();info.mockRestore();}
 });
 it('free Pages routes proxy only with paired flag; browser URL conversion stays disabled by default',async()=>{
  const f=vi.fn(async()=>Response.json({schema:1}));
  const env={ASSETS:{fetch:async()=>new Response('asset')}};
  expect((await freePages(new Request(proxy+path),env,f as typeof fetch)).status).toBe(404);
  expect(f).not.toHaveBeenCalled();
  expect((await freePages(new Request(proxy+path),{...env,DIRECTORY_EDGE_PROXY_ENABLED:'true'},f as typeof fetch)).status).toBe(503);
  vi.stubGlobal('caches',{default:fake()});
  expect((await freePages(new Request(proxy+path),{...env,DIRECTORY_EDGE_PROXY_ENABLED:'true'},f as typeof fetch)).status).toBe(200);
  expect(browserDirectoryUrl(root+path,false,'beezio.co')).toBe(root+path);
  expect(browserDirectoryUrl(root+path,true,'beezio.co')).toBe('/__beezio/directory-public/'+path);
  expect(browserDirectoryUrl(root+path,true,'evil.example')).toBe(root+path);
 });
 it('bounds cold upstream misses in one isolate without charging cache hits',async()=>{
  const now=1234567890000;
  for(let i=0;i<120;i++)expect(allowDirectoryProxyMiss(now)).toBe(true);
  expect(allowDirectoryProxyMiss(now)).toBe(false);
  expect(allowDirectoryProxyMiss(now+60_000)).toBe(true);
  const cache=fake();const f=vi.fn(async()=>Response.json({schema:1}));
  const reader=publicDirectoryCachedFetch('https://beezio.co',f as typeof fetch,cache,()=>false);
  expect((await reader(root+path)).status).toBe(429);expect(f).not.toHaveBeenCalled();
 });
 it('deduplicates real client fetches, including simultaneous reads and aborting one subscriber',async()=>{
  const distinct=root+'ottumwa-ia/'+'b'.repeat(24)+'/retail/2.json';const f=vi.fn(async()=>Response.json([{id:'node-2'}]));vi.stubGlobal('fetch',f);
  const controller=new AbortController();
  const a=readPublicDirectory(distinct,controller.signal);const b=readPublicDirectory(distinct);controller.abort();
  await expect(a).rejects.toThrow();expect(await (await b).json()).toEqual([{id:'node-2'}]);
  expect(await (await readPublicDirectory(distinct)).json()).toEqual([{id:'node-2'}]);expect(f).toHaveBeenCalledTimes(1);
 });
 it('polls public events/deals no more than every five visible minutes and still filters expired offers locally',()=>{
  expect(shouldRefreshPublicActivity(0,60_000,true)).toBe(false);
  expect(shouldRefreshPublicActivity(0,300_000,false)).toBe(false);
  expect(shouldRefreshPublicActivity(0,300_000,true)).toBe(true);
  const rows=[{starts_at:'2026-01-01T00:00:00Z',ends_at:'2026-01-02T00:00:00Z'},{starts_at:'2026-01-02T00:00:00Z',ends_at:'2026-01-04T00:00:00Z'}] as any;
  expect(currentPublicActivity(rows,'daily_deal',Date.parse('2026-01-02T00:00:00Z'))).toEqual([rows[1]]);
 });
});
