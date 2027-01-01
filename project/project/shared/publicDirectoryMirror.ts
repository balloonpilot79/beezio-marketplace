import {directoryCacheTarget,boundedDirectoryPayload} from './publicDirectoryRead';
const ROOT='/__beezio-directory-mirror/';
const MAX_MIRROR=256_000;
const SHA=/^[a-f0-9]{64}$/;
const SCOPE=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const unavailable=()=>new Response(null,{status:503,headers:{'cache-control':'no-store'}});
const missing=()=>new Response(null,{status:404,headers:{'cache-control':'no-store'}});
export function mirrorScope(path:string){return path.split('/')[0].replace(/^town-seo-preview-/,'');}
/** Asset-only reads for a mirrored scope; once declared, never fall back to
 upstream (even on a broken asset). An undeclared scope uses existing reader. */
export function createDirectoryMirrorReader(assetFetch:(path:string)=>Promise<Response>,fallback:typeof fetch):typeof fetch{
 const entries=new Map<string,{promise:Promise<unknown>,expires:number}>();
 const load=(path:string)=>{
  const existing=entries.get(path);
  let promise=existing&&existing.expires>Date.now()?existing.promise:undefined;
  if(!promise){
   promise=(async()=>{
    const response=await assetFetch(ROOT+path);
    const text=await boundedDirectoryPayload(response,undefined,MAX_MIRROR);
    if(text===undefined)throw new Error('Mirror asset unavailable');
    return JSON.parse(text);
   })();
   entries.set(path,{promise,expires:Date.now()+(path.endsWith("index.json")?30_000:600_000)});while(entries.size>12)entries.delete(entries.keys().next().value!);
   promise.catch(()=>{if(entries.get(path)?.promise===promise)entries.delete(path);});
  }
  return promise;
 };
 return async(input,init)=>{
  const url=input instanceof Request?input.url:String(input),target=directoryCacheTarget(url);
  if(!target)return fallback(input,init);
  const headers=new Headers(input instanceof Request?input.headers:undefined);new Headers(init?.headers).forEach((v,k)=>headers.set(k,v));
  const method=(init?.method||(input instanceof Request?input.method:'GET')).toUpperCase();
  if(method!=='GET'||init?.body||['authorization','cookie','apikey','range'].some(h=>headers.has(h)))return unavailable();
  const scope=mirrorScope(target.path);if(!SCOPE.test(scope))return unavailable();
  try{
   const coverage=await load('index.json') as {schema?:number;scopes?:string[]};
   if(coverage.schema!==1||!Array.isArray(coverage.scopes)||coverage.scopes.some(s=>typeof s!=='string'||!SCOPE.test(s)))return unavailable();
   if(!coverage.scopes.includes(scope))return fallback(input,init);
   const index=await load(scope+'/index.json') as {schema?:number;objects?:Record<string,string>};
   if(index.schema!==1||!index.objects||typeof index.objects!=='object')return unavailable();
   const shard=Object.hasOwn(index.objects,target.path)?index.objects[target.path]:undefined;
   if(!shard)return missing();if(!SHA.test(shard))return unavailable();
   const data=await load(scope+'/'+shard+'.json') as Record<string,string>;
   if(!data||!Object.hasOwn(data,target.path)||typeof data[target.path]!=='string')return unavailable();
   const response=new Response(data[target.path],{headers:{'content-type':'application/json; charset=utf-8','cache-control':target.immutable?'public, max-age=3600':'public, max-age=30','x-beezio-directory-mirror':'1'}});
   const body=await boundedDirectoryPayload(response.clone());if(body===undefined)return unavailable();return response;
  }catch{return unavailable();}
 };
}
