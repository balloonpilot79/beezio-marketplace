import {directoryCacheTarget,boundedDirectoryPayload} from './publicDirectoryRead';
const ROOT='/__beezio-directory-mirror/';
const MAX_MIRROR=256_000;
const SHA=/^[a-f0-9]{64}$/;
const SCOPE=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const GLOBAL_SCOPE=/^(?:site-index(?:-state-[a-z]{2})?|town-seo-nearby-[a-z]{2}|town-seo-sitemap|business-seo-sitemap(?:-[a-z]{2})?)$/;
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
 const read:typeof fetch=async(input,init)=>{
  const url=input instanceof Request?input.url:String(input),target=directoryCacheTarget(url);
  if(!target)return fallback(input,init);
  const headers=new Headers(input instanceof Request?input.headers:undefined);new Headers(init?.headers).forEach((v,k)=>headers.set(k,v));
  const method=(init?.method||(input instanceof Request?input.method:'GET')).toUpperCase();
  if(method!=='GET'||init?.body||['authorization','cookie','apikey','range'].some(h=>headers.has(h)))return unavailable();
  const scope=mirrorScope(target.path);if(!SCOPE.test(scope))return unavailable();
  try{
   const coverage=await load('index.json') as {schema?:number;scopes?:string[]};
   if(coverage.schema!==1||!Array.isArray(coverage.scopes)||coverage.scopes.some(s=>typeof s!=='string'||!SCOPE.test(s)))return unavailable();
   if(!coverage.scopes.includes(scope)){
    // An optional nearby-state manifest may be absent from a complete
    // retained state even when every published town in that state is mirrored.
    // Prove completeness from its verified public state index before declining
    // fallback. A partial/undeclared state keeps the existing reader.
    const nearby=/^town-seo-nearby-([a-z]{2})$/.exec(scope);
    if(nearby){
     const state=nearby[1],stateScope='site-index-state-'+state;
     const hasMirroredTown=coverage.scopes.some(s=>!GLOBAL_SCOPE.test(s)&&s.endsWith('-'+state));
     if(hasMirroredTown&&coverage.scopes.includes(stateScope)){
      const statePath=stateScope+'/manifest.json';
      const stateResponse=await read(target.url.slice(0,-target.path.length)+statePath,{signal:init?.signal});
      if(!stateResponse.ok)return unavailable();
      const stateIndex=await stateResponse.json() as {schema?:number;state?:string;towns?:unknown[]};
      if(stateIndex.schema!==1||stateIndex.state!==state.toUpperCase()||!Array.isArray(stateIndex.towns)||!stateIndex.towns.length||stateIndex.towns.some(t=>!Array.isArray(t)||typeof t[0]!=='string'||!SCOPE.test(t[0])))return unavailable();
      if(stateIndex.towns.every(t=>coverage.scopes!.includes((t as string[])[0]+'-'+state)))return missing();
     }
    }
    return fallback(input,init);
   }
   const index=await load(scope+'/index.json') as {schema?:number;objects?:Record<string,unknown>};
   if(!index.objects||typeof index.objects!=='object'||Array.isArray(index.objects))return unavailable();
   let original:string;
   if(index.schema===2){
    // Compact form is strictly a singleton global public manifest, never
    // a town, immutable page, credentialed response, or cross-scope object.
    const key=scope+'/manifest.json';
    if(!GLOBAL_SCOPE.test(scope)||target.immutable||target.path!==key||Object.keys(index.objects).length!==1||!Object.hasOwn(index.objects,key))return unavailable();
    const inline=index.objects[key] as {sha256?:unknown;body?:unknown};
    if(!inline||typeof inline!=='object'||Array.isArray(inline)||Object.keys(inline).length!==2||
       typeof inline.sha256!=='string'||!SHA.test(inline.sha256)||typeof inline.body!=='string')return unavailable();
    const bytes=new TextEncoder().encode(inline.body);
    // Validate content address before delivering exact original bytes.
    const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
    if(actual!==inline.sha256)return unavailable();
    original=inline.body;
   }else if(index.schema===1){
    const shard=Object.hasOwn(index.objects,target.path)?index.objects[target.path]:undefined;
    if(!shard)return missing();if(typeof shard!=='string'||!SHA.test(shard))return unavailable();
    const data=await load(scope+'/'+shard+'.json') as Record<string,string>;
    if(!data||!Object.hasOwn(data,target.path)||typeof data[target.path]!=='string')return unavailable();
    original=data[target.path];
   }else return unavailable();
   const response=new Response(original,{headers:{'content-type':'application/json; charset=utf-8','cache-control':target.immutable?'public, max-age=3600':'public, max-age=30','x-beezio-directory-mirror':'1'}});
   const body=await boundedDirectoryPayload(response.clone());if(body===undefined)return unavailable();return response;
  }catch{return unavailable();}
 };
 return read;
}
