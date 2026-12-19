import {resolveGiveawayTarget,type GiveawayTarget} from './_giveawayTargets';
import {resolveEventShareTarget} from './_eventShareTarget';
import {townDirectDeals} from '../../shared/townDirectDeals';
import {townPath} from '../../shared/townSeo';
import {contentSlug,validContentId} from '../../shared/townContentPaths';
import {isActivityId,activityPath} from '../../shared/publicBusinessActivity';
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
const keys=['store','listing','event','deal','product'] as const;
export function hasGiveawayEntryTarget(raw:Record<string,unknown>){return keys.some(k=>!!text(raw[k]));}
const origin='https://beezio.co';
const marketOf=(city:unknown,state:unknown)=>{const s=text(state).toLowerCase(),c=contentSlug(text(city));return c&&/^[a-z]{2}$/.test(s)?c+'-'+s:'';};
export async function resolveGiveawayEntryTarget(raw:Record<string,unknown>,fetcher=fetch,now=Date.now()):Promise<GiveawayTarget>{
 const supplied=keys.filter(k=>!!text(raw[k]));if(supplied.length!==1)throw Error('Choose one published Beezio listing');
 const kind=supplied[0],id=text(raw[kind]),market=text(raw.market);
 if(kind==='listing'||kind==='store'&&market)return resolveGiveawayTarget(raw);
 if(kind==='store'){
  if(!/^[a-z0-9][a-z0-9-]{0,100}$/.test(id))throw Error('Invalid storefront');
  const r=await fetcher(origin+'/.netlify/functions/public-stores',{signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('Store unavailable');const p=await r.json();
  const s=Array.isArray(p.stores)?p.stores.find((x:any)=>x.slug===id&&x.storePath==='/store/'+id&&x.businessOwnerId):null;
  const found=marketOf(s?.directory?.city,s?.directory?.state);
  if(!found||!townPath(found)||!text(s.name))throw Error('No verified local storefront');
  return {id:'store:'+id,title:text(s.name).slice(0,150),url:origin+s.storePath,market:found};
 }
 if(kind==='product'){
  if(!isActivityId(id))throw Error('Invalid product');
  const r=await fetcher(origin+'/api/public/product/get?'+new URLSearchParams({id}),{signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error('Product unavailable');const p=await r.json();
  if(p.ok!==true||p.product?.id!==id||!text(p.product.title))throw Error('Product unavailable');
  return {id:'product:'+id,title:text(p.product.title).slice(0,150),url:origin+'/product/'+id,market:'marketplace'};
 }
 if(!validContentId(id))throw Error('Invalid local listing');
 if(isActivityId(id)){
  const type=kind==='event'?'events':'deals';
  const r=await fetcher(origin+'/.netlify/functions/public-business-activity?'+new URLSearchParams({kind:type,id}),{signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('Listing unavailable');const {activity:a}=await r.json();
  const found=marketOf(a?.city,a?.state);
  if(!a||a.id!==id||!text(a.title)||!found||!townPath(found)||(market&&market!==found)||!(Date.parse(a.ends_at)>now)||(kind==='deal'&&!(Date.parse(a.starts_at)<=now)))throw Error('Listing not current or not in town');
  return {id:kind+':'+id,market:found,title:text(a.title).slice(0,150),url:origin+activityPath(type,id)};
 }
 if(!townPath(market))throw Error('Choose a current town listing');
 if(kind==='event')return resolveEventShareTarget(raw,fetcher,now);
 const row=townDirectDeals(market.slice(-2),market.slice(0,-3),now)?.deals.find(x=>x.id===id);
 if(!row?.sharePath)throw Error('Deal expired or unavailable');
 return {id:'deal:'+market+':'+id,market,title:(row.offer+' at '+row.merchant).slice(0,150),url:origin+row.sharePath};
}
