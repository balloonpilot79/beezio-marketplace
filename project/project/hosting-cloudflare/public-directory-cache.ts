import { boundedDirectoryJson,boundedDirectoryPayload,directoryCachePolicyRejection,directoryCacheTarget,type DirectoryPayloadRejection } from '../shared/publicDirectoryRead';
type EdgeCache={match(request:Request):Promise<Response|undefined>;put(request:Request,response:Response):Promise<void>};
const edgeCache=()=> (globalThis.caches as unknown as {default?:EdgeCache}|undefined)?.default;

// Existing SSR subrequests gain caching with no extra Worker invocation.
// Optional browser proxy shares the same exact public paths/cache; per colo.
export function publicDirectoryCachedFetch(siteOrigin:string,fetcher:typeof fetch=fetch,cache:EdgeCache|undefined=edgeCache(),allowMiss:()=>boolean=()=>true,observe?:(value:"hit"|"miss")=>void):typeof fetch{
 return async(input,init)=>{
  const url=input instanceof Request?input.url:String(input);
  const target=directoryCacheTarget(url);
  // Netlify and unrelated callers keep their existing behavior; never share
  // an authenticated request, cookie, Range, alternate method or body.
  const headers=new Headers(input instanceof Request?input.headers:undefined);
  new Headers(init?.headers).forEach((v,k)=>headers.set(k,v));
  const method=(init?.method||(input instanceof Request?input.method:'GET')).toUpperCase();
  if(!target||method!=='GET'||init?.body||headers.has('authorization')||headers.has('cookie')||
    headers.has('range')||headers.has('apikey'))return fetcher(input,init);
  const key=new Request(new URL('/__directory_subrequest_cache/v1/'+target.path,siteOrigin));
  try{const hit=await cache?.match(key);if(hit?.status===200&&hit.headers.get('x-beezio-public-directory-cache')==='1'&&hit.headers.get('content-type')?.startsWith('application/json')&&!hit.headers.has('set-cookie')){observe?.('hit');return hit;}}catch{/* cache unavailable */}
  if(!allowMiss())return reject(429);
  observe?.("miss");
  // Never forward page cookies, authorization, query arguments or client IP.
  const response=await fetcher(target.url,{method:'GET',headers:{Accept:'application/json'},credentials:'omit',redirect:'error',signal:init?.signal||(input instanceof Request?input.signal:undefined)});
  if(response.status!==200||!cache)return response;
  const text=await boundedDirectoryJson(response.clone());
  if(text===undefined)return response;
  void response.body?.cancel().catch(()=>{});
  // Cache only bounded successful public JSON, not error/redirect responses.
  // Mutable pointers get a short lifetime; versioned data is immutable.
  const ttl=target.immutable?6*3600:60;
  const stored=new Response(text,{headers:{'content-type':'application/json; charset=utf-8','cache-control':'public, max-age='+ttl,'access-control-allow-origin':'*','x-content-type-options':'nosniff','x-beezio-public-directory-cache':'1'}});
  try{await cache?.put(key,stored.clone());}catch{/* caching is optional; keep successful response */}
  return stored;
 };
}

const proxyPrefix='/__beezio/directory-public/';
const sourcePrefix='https://jzciypbdqkuwrepbfipx.supabase.co/storage/v1/object/public/directory-public/v1/';
const reject=(status:number)=>new Response(null,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff',...(status===429?{'retry-after':'60'}:{})}});
// Per-isolate burst ceiling, NOT a global Cloudflare Worker request quota.
// An untrusted client cannot request arbitrary upstream hosts or unbounded
// cold origin reads through one isolate. Cache hits do not consume this cap.
let minute=0,misses=0;
export function allowDirectoryProxyMiss(now=Date.now()){
 const bucket=Math.floor(now/60_000);if(bucket!==minute){minute=bucket;misses=0;}
 if(misses>=120)return false;misses++;return true;
}

type RejectionReason='disabled'|'method'|'search'|'hash'|'authorization-present'|'cookie-present'|'apikey-present'|'range-present'|'invalid-path'|'cache-unavailable'|'origin-cap'|'not-found'|'upstream-status'|'invalid-body'|'upstream-exception'|`payload-${DirectoryPayloadRejection}`;
export async function publicDirectoryProxy(request:Request,enabled:boolean,fetcher:typeof fetch=fetch,cache?:EdgeCache,diagnostic=false):Promise<Response|undefined>{
 const u=new URL(request.url);
 if(!u.pathname.startsWith(proxyPrefix))return;
 // In the compile-bound isolated diagnostic only, expose categorical failure
 // reasons, never headers or values, paths, request IDs or upstream payloads.
 const fail=(status:number,reason:RejectionReason)=>{
  if(!diagnostic)return reject(status);
  const response=reject(status);
  const headers=new Headers(response.headers);headers.set('content-type','application/json');headers.set('x-robots-tag','noindex, nofollow');
  return new Response(JSON.stringify({reason}),{status,headers});
 };
 if(!enabled)return fail(404,'disabled');
 if(request.method!=='GET')return fail(405,'method');
 if(u.search)return fail(400,'search');
 if(u.hash)return fail(400,'hash');
 for(const name of ['authorization','cookie','apikey','range'] as const)if(request.headers.has(name))return fail(400,`${name}-present`);
 const target=directoryCacheTarget(sourcePrefix+u.pathname.slice(proxyPrefix.length));
 if(!target)return fail(404,'invalid-path');
 const sharedCache=cache??edgeCache();if(!sharedCache)return fail(503,'cache-unavailable');
 let cacheResult:'hit'|'miss'|undefined;
 try{
  const response=await publicDirectoryCachedFetch(u.origin,fetcher,sharedCache,allowDirectoryProxyMiss,diagnostic?value=>{cacheResult=value}:undefined)(target.url,{signal:request.signal});
  // Preserve exact missing-object semantics expected by the existing reader.
  if(response.status===429)return fail(429,'origin-cap');
  if(response.status===404)return fail(404,'not-found');
  if(response.status===400){
    const missing=await response.json().catch(()=>null);
    if(String(missing?.statusCode)==='404')return fail(404,'not-found');
  }
  if(response.status!==200)return fail(503,'upstream-status');
  const policy=directoryCachePolicyRejection(response);
  let payloadReason:DirectoryPayloadRejection|undefined;
  const observe=(reason:DirectoryPayloadRejection)=>{payloadReason=reason;};
  const body=policy?await boundedDirectoryPayload(response,observe):await boundedDirectoryJson(response,observe);
  if(body===undefined)return fail(503,payloadReason?`payload-${payloadReason}`:'invalid-body');
  const headers=new Headers({'content-type':'application/json; charset=utf-8','cache-control':policy?'no-store':'public, max-age='+(target.immutable?3600:30),'access-control-allow-origin':'*','x-content-type-options':'nosniff'});
  if(diagnostic){headers.set('x-robots-tag','noindex, nofollow');if(policy)headers.set('x-beezio-directory-diagnostic','uncached-'+policy);else if(cacheResult)headers.set('x-beezio-directory-diagnostic',cacheResult);}
  return new Response(body,{headers});
 }catch{return fail(503,'upstream-exception');}
}
