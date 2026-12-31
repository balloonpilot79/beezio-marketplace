import { boundedDirectoryJson,directoryCacheTarget } from '../shared/publicDirectoryRead';
type EdgeCache={match(request:Request):Promise<Response|undefined>;put(request:Request,response:Response):Promise<void>};
const edgeCache=()=> (globalThis.caches as unknown as {default?:EdgeCache}|undefined)?.default;

// Existing SSR subrequests gain caching with no extra Worker invocation.
// Optional browser proxy shares the same exact public paths/cache; per colo.
export function publicDirectoryCachedFetch(siteOrigin:string,fetcher:typeof fetch=fetch,cache:EdgeCache|undefined=edgeCache(),allowMiss:()=>boolean=()=>true):typeof fetch{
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
  try{const hit=await cache?.match(key);if(hit?.status===200&&hit.headers.get('x-beezio-public-directory-cache')==='1'&&hit.headers.get('content-type')?.startsWith('application/json')&&!hit.headers.has('set-cookie'))return hit;}catch{/* cache unavailable */}
  if(!allowMiss())return reject(429);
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

export async function publicDirectoryProxy(request:Request,enabled:boolean,fetcher:typeof fetch=fetch,cache?:EdgeCache):Promise<Response|undefined>{
 const u=new URL(request.url);
 if(!u.pathname.startsWith(proxyPrefix))return;
 if(!enabled)return reject(404);
 if(request.method!=='GET')return reject(405);
 if(u.search||u.hash||request.headers.has('authorization')||request.headers.has('cookie')||
   request.headers.has('apikey')||request.headers.has('range'))return reject(400);
 const target=directoryCacheTarget(sourcePrefix+u.pathname.slice(proxyPrefix.length));
 if(!target)return reject(404);
 const sharedCache=cache??edgeCache();if(!sharedCache)return reject(503);
 try{
  const response=await publicDirectoryCachedFetch(u.origin,fetcher,sharedCache,allowDirectoryProxyMiss)(target.url,{signal:request.signal});
  // Preserve exact missing-object semantics expected by the existing reader.
  if(response.status===429)return reject(429);
  if(response.status===404)return reject(404);
  if(response.status===400){
    const missing=await response.json().catch(()=>null);
    if(String(missing?.statusCode)==='404')return reject(404);
  }
  if(response.status!==200)return reject(503);
  const body=await boundedDirectoryJson(response);
  if(body===undefined)return reject(503);
  return new Response(body,{headers:{'content-type':'application/json; charset=utf-8','cache-control':'public, max-age='+(target.immutable?3600:30),'access-control-allow-origin':'*','x-content-type-options':'nosniff'}});
 }catch{return reject(503);}
}
