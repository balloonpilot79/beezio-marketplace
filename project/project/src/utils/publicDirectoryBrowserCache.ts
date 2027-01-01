import {boundedDirectoryJson,directoryCacheTarget} from '../../shared/publicDirectoryRead';
import {createDirectoryMirrorReader} from '../../shared/publicDirectoryMirror';
type Entry={text:string;expires:number};
const MAX_ENTRIES=64;
// OFF unless a paired Pages environment variable and release build flag
// are reviewed against actual Workers quota headroom.
export function browserDirectoryUrl(url:string,enabled:boolean,host:string){
 const target=directoryCacheTarget(url);
 return enabled&&target&&(host==='beezio.co'||host==='www.beezio.co'||host==='beezio-coupon-review.pages.dev'||host.endsWith('.beezio-coupon-review.pages.dev')||host==='beezio-main.pages.dev'||host.endsWith('.beezio-main.pages.dev'))
  ? '/__beezio/directory-public/'+target.path : url;
}
const fetchUrl=(url:string)=>browserDirectoryUrl(url,import.meta.env.VITE_DIRECTORY_EDGE_PROXY_ENABLED==='true',typeof location==='undefined'?'':location.hostname);
const entries=new Map<string,Entry>();
const pending=new Map<string,Promise<Response>>();
const result=(text:string)=>new Response(text,{headers:{'content-type':'application/json; charset=utf-8'}});
function withAbort<T>(promise:Promise<T>,signal?:AbortSignal):Promise<T>{
 if(!signal)return promise;
 if(signal.aborted)return Promise.reject(signal.reason||new DOMException('Aborted','AbortError'));
 return new Promise<T>((resolve,reject)=>{
  const abort=()=>{cleanup();reject(signal.reason||new DOMException('Aborted','AbortError'));};
  const cleanup=()=>signal.removeEventListener('abort',abort);
  signal.addEventListener('abort',abort,{once:true});
  promise.then(v=>{cleanup();resolve(v)},e=>{cleanup();reject(e)});
 });
}
const diagnosticReasons=new Set(['disabled','method','search','hash','authorization-present','cookie-present','apikey-present','range-present','invalid-path','cache-unavailable','origin-cap','not-found','upstream-status','invalid-body','upstream-exception','payload-status','payload-content-type','payload-length-invalid','payload-size','payload-no-body','payload-stream-error','payload-invalid-json','payload-invalid-shape']);
// Local console only, compile disabled in production. Never include URL, header
// values, upstream text or user data. Diagnostic has no extra fetch or sink.
export async function reportDirectoryDiagnostic(response:Response){
 if(response.ok){
   const hit=response.headers.get('x-beezio-directory-diagnostic');
   console.info('[Beezio directory diagnostic]',response.status,hit==='hit'||hit==='miss'||hit==='uncached-set-cookie'||hit==='uncached-cache-control'||hit==='uncached-vary'?hit:'unknown-cache');
 }else{
   const body=await response.clone().json().catch(()=>null);
   console.warn('[Beezio directory diagnostic]',response.status,typeof body?.reason==='string'&&diagnosticReasons.has(body.reason)?body.reason:'unclassified');
 }
}
async function readRemoteDirectory(url:string,signal?:AbortSignal):Promise<Response>{
 const target=directoryCacheTarget(url);
 if(!target)return fetch(url,{signal}); // test/custom provider or non-directory: retain behavior.
 if(signal?.aborted)throw signal.reason||new DOMException('Aborted','AbortError');
 const existing=entries.get(target.url);
 if(existing&&existing.expires>Date.now()){
  entries.delete(target.url);entries.set(target.url,existing);return result(existing.text);
 }
 entries.delete(target.url);
 let request=pending.get(target.url);
 if(!request){
  // Bound in-flight coalescing independently from any one caller's abort.
  // Unknown/missing/unhealthy responses never enter the cache.
  if(pending.size>=16)return fetch(fetchUrl(target.url),{signal,credentials:'omit',redirect:'error'});
  request=(async()=>{
   const response=await fetch(fetchUrl(target.url),{signal:AbortSignal.timeout(8000),credentials:'omit',redirect:'error'});
   if(import.meta.env.VITE_DIRECTORY_DIAGNOSTICS==='true'&&fetchUrl(target.url).startsWith('/__beezio/directory-public/'))await reportDirectoryDiagnostic(response);
   const text=await boundedDirectoryJson(response.clone());
   if(text!==undefined){
    void response.body?.cancel().catch(()=>{});
    entries.set(target.url,{text,expires:Date.now()+(target.immutable?600_000:30_000)});
    while(entries.size>MAX_ENTRIES)entries.delete(entries.keys().next().value!);
    return result(text);
   }
   return response;
  })();
  pending.set(target.url,request);
  const remove=()=>{if(pending.get(target.url)===request)pending.delete(target.url)};
  void request.then(remove,remove);
 }
 return withAbort(request.then(r=>r.clone()),signal);
}

const mirrorReader=createDirectoryMirrorReader(path=>fetch(path,{credentials:'omit',redirect:'error'}),(input,init)=>readRemoteDirectory(input instanceof Request?input.url:String(input),init?.signal||undefined));
export async function readPublicDirectory(url:string,signal?:AbortSignal):Promise<Response>{
 return import.meta.env.VITE_DIRECTORY_STATIC_MIRROR==='true'?mirrorReader(url,{signal}):readRemoteDirectory(url,signal);
}
