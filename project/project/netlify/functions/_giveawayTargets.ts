import { resolveClaimListing } from './_lib/directoryClaims';
import { townPath } from '../../shared/townSeo';

const marketOkay=(v:string)=>v.length<=100&&/^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z]{2}$/.test(v);
const cityKey=(v:string)=>v.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
export type GiveawayTarget={id:string;title:string;url:string;market:string};
export async function resolveGiveawayTarget(raw:Record<string,unknown>,deps={resolveClaimListing,fetch}):Promise<GiveawayTarget>{
 const market=text(raw.market),listing=text(raw.listing),store=text(raw.store);
 if(!marketOkay(market)||!!listing===!!store)throw Error('Choose a published town business');
 const parent=townPath(market);if(!parent)throw Error('Invalid town');
 if(listing){
  if(!/^(?:node|way|relation)-\d{1,20}$/.test(listing))throw Error('Invalid directory listing');
  const data=await deps.resolveClaimListing({market,listing,category:text(raw.category),page:text(raw.page),stable:'1'});
  if(data.market!==market||data.sourceId!==listing||!data.snapshot.name)throw Error('Listing not verified');
  const query=new URLSearchParams({category:String(data.snapshot.category),page:String(data.snapshot.page)});
  return {id:market+':'+listing,title:data.snapshot.name,url:'https://beezio.co'+parent+'/'+listing+'?'+query,market};
 }
 if(!/^[a-z0-9][a-z0-9-]{0,100}$/.test(store))throw Error('Invalid storefront');
 // Same canonical public data source as the town photo cards, not a caller-supplied title or URL.
 // Existing public-stores response has a 60-second cache; no full database scan per ticket in this function.
 const r=await deps.fetch('https://beezio.co/.netlify/functions/public-stores',{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Store directory unavailable');
 const payload=await r.json();const entry=Array.isArray(payload.stores)?payload.stores.find((s:any)=>s.slug===store&&s.storePath==='/store/'+encodeURIComponent(store)&&s.businessOwnerId&&s.directory?.state===market.slice(-2).toUpperCase()&&cityKey(text(s.directory?.city))===market.slice(0,-3)):null;
 if(!entry||!text(entry.name))throw Error('Storefront unavailable in this town');
 return {id:'store:'+store,title:text(entry.name).slice(0,150),url:'https://beezio.co'+entry.storePath,market};
}
