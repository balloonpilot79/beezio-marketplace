// The directory publisher writes public, versioned OSM JSON and current
// manifest pointers. This intentionally does NOT cover any REST/API, signed
// Storage URL, private bucket, media asset or arbitrary user-supplied URL.
const origin='https://jzciypbdqkuwrepbfipx.supabase.co';
const prefix='/storage/v1/object/public/directory-public/v1/';
const state='[a-z]{2}';
const market='[a-z0-9]+(?:-[a-z0-9]+)*-'+state;
const mutable=new RegExp('^(?:'+market+'|site-index(?:-state-'+state+')?|town-seo-preview-'+market+'|town-seo-nearby-'+state+'|town-seo-sitemap|business-seo-sitemap(?:-'+state+')?)/manifest\\.json$');
const immutable=new RegExp('^'+market+'/[a-f0-9]{24}/(?:(?:restaurants|retail|services|automotive|vehicles|real-estate|things-to-do|lodging)/[1-9][0-9]{0,3}\\.json|business-index(?:-[0-9]{1,5})?\\.json)$');
export type DirectoryCacheTarget={path:string;immutable:boolean;url:string};
export function directoryCacheTarget(input:string|URL):DirectoryCacheTarget|undefined {
 try{
  const u=new URL(input); if(u.origin!==origin||u.username||u.password||u.search||u.hash||!u.pathname.startsWith(prefix))return;
  const path=u.pathname.slice(prefix.length);
  if(path.length>180||!/^[-a-z0-9/.]+$/.test(path))return;
  if(immutable.test(path))return {path,immutable:true,url:origin+prefix+path};
  if(mutable.test(path))return {path,immutable:false,url:origin+prefix+path};
 }catch{/* invalid */}
}
export const MAX_DIRECTORY_JSON=100_000;
export async function boundedDirectoryJson(response:Response):Promise<string|undefined>{
 if(response.status!==200||!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')||'')||
    response.headers.has('set-cookie')||/\b(?:private|no-store)\b/i.test(response.headers.get('cache-control')||'')||
    /(?:cookie|authorization|\*)/i.test(response.headers.get('vary')||''))return;
 const length=response.headers.get('content-length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_DIRECTORY_JSON))return;
 const reader=response.body?.getReader();if(!reader)return;
 const parts:Uint8Array[]=[];let total=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_DIRECTORY_JSON){void reader.cancel().catch(()=>{});return;}parts.push(value);}
  const bytes=new Uint8Array(total);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);const data=JSON.parse(text);
  if(data!==null&&typeof data==='object')return text;
 }catch{/* not valid bounded directory JSON */}
 finally{reader.releaseLock();}
}
