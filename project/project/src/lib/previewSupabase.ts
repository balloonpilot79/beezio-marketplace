import { eventFields,promotionFields } from '../../shared/publicBusinessActivity';
import { directoryCacheTarget } from '../../shared/publicDirectoryRead';
import { PROMOTION_FIELDS } from '../utils/promotionKit';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const commaFields=(fields:string)=>new Set(fields.split(','));
type Rule={fields:Set<string>;keys:Set<string>;validate:(q:URLSearchParams)=>boolean};
const boundedTime=(v:string|null,prefix:string)=>Boolean(v?.startsWith(prefix)&&Number.isFinite(Date.parse(v.slice(prefix.length))));
const eqUuid=(v:string|null)=>Boolean(v?.startsWith('eq.')&&uuid.test(v.slice(3)));
const state=(v:string|null)=>Boolean(v&&/^eq\.[A-Z]{2}$/.test(v));
const baseKeys=['select','order','limit'];
const rules:Record<string,Rule>={
 public_directory_promotions:{
  fields:commaFields(promotionFields+',placement,directory_spotlight_eligible'),
  keys:new Set([...baseKeys,'placement','cancelled','starts_at','ends_at','owner_user_id','state','city']),
  validate:q=>q.get('cancelled')==='eq.false'&&boundedTime(q.get('starts_at'),'lte.')&&boundedTime(q.get('ends_at'),'gt.')&&
    /^in\.\((?:daily_deal|featured)(?:,(?:daily_deal|featured))?\)$/.test(q.get('placement')||''),
 },
 business_events:{
  fields:commaFields(eventFields),keys:new Set([...baseKeys,'status','ends_at','owner_user_id','state','city']),
  validate:q=>q.get('status')==='eq.published'&&boundedTime(q.get('ends_at'),'gt.'),
 },
 public_directory_town_homepage_media:{
  fields:commaFields('photo_url,photo_alt,featured_business_owner_id'),keys:new Set([...baseKeys,'state','city_key']),
  validate:q=>state(q.get('state'))&&Boolean(q.get('city_key')?.startsWith('eq.')&&q.get('city_key')!.length>3&&q.get('city_key')!.length<=123),
 },
 business_menu_items:{
  fields:commaFields('id,name,category,description,price_cents,published,image_url'),keys:new Set([...baseKeys,'owner_user_id','published']),
  validate:q=>q.get('published')==='eq.true'&&eqUuid(q.get('owner_user_id')),
 },
 buyer_products:{
  fields:commaFields(PROMOTION_FIELDS),keys:new Set([...baseKeys,'id']),
  validate:q=>{const v=q.get('id')||'';if(!v.startsWith('in.(')||!v.endsWith(')'))return false;const ids=v.slice(4,-1).split(',');return ids.length<=12&&ids.every(id=>uuid.test(id));},
 },
};
const denied=()=>Response.json({message:'Read-only preview: this request is not enabled.',code:'BEEZIO_PREVIEW_READ_ONLY'},{status:403,headers:{'cache-control':'no-store'}});
/** Defense for the preview application's own Supabase SDK transport.
 * Existing anonymous RLS remains authoritative. Not a modification to the
 * actual Supabase project's public permissions or an external network firewall.
 */
export function createPreviewSupabaseFetch(project:string,publicAnon:string,fetcher:typeof fetch=fetch):typeof fetch{
 const origin=new URL(project).origin;
 return async(input,init)=>{
  try{
   const request=input instanceof Request?input:undefined;
   const url=new URL(request?request.url:String(input));
   const method=(init?.method||request?.method||'GET').toUpperCase();
   if(!['GET','HEAD'].includes(method)||init?.body||request?.body||url.origin!==origin||url.username||url.password||url.hash||!publicAnon)return denied();
   const headers=new Headers(request?.headers);new Headers(init?.headers).forEach((v,k)=>headers.set(k,v));
   if(headers.has('cookie')||headers.has('x-real-ip')||headers.has('x-forwarded-for')||
     (headers.has('authorization')&&headers.get('authorization')!=='Bearer '+publicAnon)||
     (headers.has('apikey')&&headers.get('apikey')!==publicAnon)||
     ['accept-profile','content-profile'].some(k=>headers.has(k)&&headers.get(k)!=='public'))return denied();
   const table=/^\/rest\/v1\/([a-z_]+)$/.exec(url.pathname)?.[1];
   if(table){
    const rule=Object.prototype.hasOwnProperty.call(rules,table)?rules[table]:undefined;
    if(!rule)return denied();
    const q=url.searchParams;const select=q.get('select');
    if(!select||select.split(',').some(field=>!rule.fields.has(field))||!rule.validate(q))return denied();
    for(const key of q.keys())if(!rule.keys.has(key)||q.getAll(key).length!==1)return denied();
    const limit=q.get('limit');if(limit&&(!/^\d+$/.test(limit)||Number(limit)<1||Number(limit)>500))return denied();
    if(!limit)q.set('limit','500');
   }else if(!directoryCacheTarget(url))return denied();
   // Do not forward unknown caller headers or session credentials. SDK
   // requests use the explicitly provided project publishable anon key.
   const safe=new Headers({apikey:publicAnon,Authorization:'Bearer '+publicAnon});
   for(const k of ['accept','accept-profile','prefer','range','range-unit','x-client-info']){
    if(headers.has(k))safe.set(k,headers.get(k)!);
   }
   return await fetcher(url,{method,headers:safe,credentials:'omit',redirect:'error',signal:init?.signal||request?.signal});
  }catch{return denied();}
 };
}
export function previewSupabaseOptions(project:string,publicAnon:string,fetcher:typeof fetch=fetch){
 return {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'beezio-read-only-review-session'},
  global:{fetch:createPreviewSupabaseFetch(project,publicAnon,fetcher)}};
}
