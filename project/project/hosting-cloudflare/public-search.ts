import { nationalCouponPath } from '../shared/nationalDealSeoPaths';
import { publicDirectoryCachedFetch } from './public-directory-cache';
import {createDirectoryMirrorReader} from '../shared/publicDirectoryMirror';
declare const __BEEZIO_DIRECTORY_STATIC_MIRROR__:boolean;
import { dealCardAsset,DEAL_SHARE_INVITE,DEAL_SHARE_RETURN } from '../shared/dealShareCards';
import { currentNationalCoupons } from '../shared/legacyNationalCoupons.js';
// Preserve the already-tested public directory search renderers on Cloudflare.
// The exact same route and content are served to browsers and crawlers.
import townSearch from '../netlify/edge-functions/town-search';
import siteIndexSearch from '../netlify/edge-functions/site-index-search';
import storeSearch from '../netlify/edge-functions/store-search';
import { currentSavings, savingsValueRank } from '../shared/savingsCatalog';
import { isAttractionPhotoHeld, moreAttractionOffersLabel } from '../src/utils/attractionPhotoReview';
import { reviewedDealPhoto, chainDealVisual } from '../src/utils/reviewedDealPhoto';
import { travelRegion, travelRegions } from '../src/utils/travelRegions';
import { nationalTravelSpecials } from '../src/utils/townSpecials';
import { corporateCouponFeed } from '../shared/corporateCouponPolicy';
import { mergeCampaigns } from '../shared/corporateCampaigns';
import curatedFeed from '../public/data/local-specials.json';
import { escapeHtml, injectSearchPage, SEARCH_ORIGIN, DEFAULT_PUBLIC_SHARE_IMAGE } from '../shared/searchMetadata';

type Env={ASSETS:{fetch(request:Request):Promise<Response>}};
const production=(host:string)=>host==='beezio.co'||host==='www.beezio.co';
const apiRoot='https://jzciypbdqkuwrepbfipx.supabase.co/functions/v1/beezio-free-api/';
const onlyStoreReads:Record<string,string>={'/.netlify/functions/public-stores':'public-stores','/api/public/store/get':'public-store-get'};
const htmlHeaders=(response:Response)=>{const h=new Headers(response.headers);for(const k of ['content-length','content-encoding','etag','last-modified'])h.delete(k);return h;};

export function nationalSearchData(now=Date.now()){
  const offers=currentSavings(undefined,now,true).filter(x=>x.kind!=='finder').sort((a,b)=>savingsValueRank(a)-savingsValueRank(b));
  const travel=nationalTravelSpecials(corporateCouponFeed(mergeCampaigns(curatedFeed)),now);
  const offerCards=offers.filter(x=>chainDealVisual(x.merchant,x.photoKey)).map(x=>`<article>${(() => {const p=chainDealVisual(x.merchant,x.photoKey);return p?`<figure><img src="${escapeHtml(p.url)}" alt="${escapeHtml(p.alt)}" width="480" height="360" loading="lazy" style="width:100%;max-width:200px;object-fit:contain"><figcaption style="font-size:11px"><a href="${escapeHtml(p.source||x.url)}">${p.brandMark?'Logo':'Brand sign photo'}: ${escapeHtml(p.credit||'')}</a>${p.license?` · <a href="${escapeHtml(p.license)}">${escapeHtml(p.licenseLabel||'License')}</a>`:''}</figcaption></figure>`:'';})()}<h3><a href="${nationalCouponPath(x.id)}">${escapeHtml(x.title)}</a></h3><p>${escapeHtml(x.merchant)} · ${x.states?'Regional':'Nationwide'} · ${x.kind.startsWith('reported-')?'Reported — confirm in cart':'Confirm participation and eligibility'}</p><p>${escapeHtml(x.terms)}</p><p><a href="${escapeHtml(x.url)}">Official merchant source</a></p></article>`).join('');
  const otherOffers=offers.filter(x=>!chainDealVisual(x.merchant,x.photoKey));
  const otherLinks=otherOffers.length?`<details class="bz-source-list" open><summary>More official offers (${otherOffers.length})</summary><ul>${otherOffers.map(x=>`<li><a href="${nationalCouponPath(x.id)}">${escapeHtml(x.title+' · '+x.merchant)}</a><small>${escapeHtml(x.terms)}</small> · <a href="${escapeHtml(x.url)}">Official merchant source</a></li>`).join('')}</ul></details>`:'';
  const heldTravelLinks=(rows:typeof travel)=>rows.length?`<details class="bz-source-list" data-attraction-source-list open><summary>${moreAttractionOffersLabel} (${rows.length})</summary><p>Current offers from their official sources. Venue photos are not yet approved.</p><ul>${rows.map(x=>`<li data-attraction-source="${escapeHtml(x.id)}"><a href="/national-deals?coupon=${encodeURIComponent(x.id)}">${escapeHtml(x.title+' · '+x.merchant)}</a> · ${escapeHtml(x.destination.city+', '+x.destination.state)} · <a href="${escapeHtml(x.sourceUrl)}">Official offer</a></li>`).join('')}</ul></details>`:'';
  const travelCards=Object.keys(travelRegions).map(region=>{const matches=travel.filter(x=>travelRegion(x.destination.state)===region);return matches.length?`<section><h3>${escapeHtml(region)} destinations</h3>${matches.filter(x=>!isAttractionPhotoHeld(x.id)).map(x=>{const photo=reviewedDealPhoto({id:x.id,offer:x.title});return `<article>${photo?`<figure><img src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.alt)}" width="640" height="360" loading="lazy" style="width:100%;height:auto;max-width:640px"><figcaption style="font-size:11px;line-height:1.25;color:#475569;margin:0;padding:4px 6px;overflow-wrap:anywhere"><a href="${escapeHtml(photo.source||x.sourceUrl)}">Photo: ${escapeHtml(photo.credit||'')}</a>${photo.license?` · <a href="${escapeHtml(photo.license)}">${escapeHtml(photo.licenseLabel||'License')}</a>`:''}</figcaption></figure>`:''}<h4><a href="/national-deals?coupon=${encodeURIComponent(x.id)}">${escapeHtml(x.title)}</a></h4><p>${escapeHtml(x.merchant)} · ${escapeHtml(x.destination.city)}, ${escapeHtml(x.destination.state)}</p><p>${escapeHtml(x.description)}</p><p>${escapeHtml(x.availabilityLabel||'')}</p><p><a href="${escapeHtml(x.sourceUrl)}">View official attraction offer</a></p></article>`}).join('')}${heldTravelLinks(matches.filter(x=>isAttractionPhotoHeld(x.id)))}</section>`:''}).join('');
  return {title:'National & Regional Savings, Fuel Prices & Coupons | Beezio',description:'Find current restaurant deals, shopping savings, fuel offers and real vacation and attraction deals across America.',canonical:SEARCH_ORIGIN+'/national-deals',image:DEFAULT_PUBLIC_SHARE_IMAGE,noindex:!offers.length&&!travel.length,content:`<h1>National &amp; Regional Savings</h1><p>Redeem offers with the merchant. Select a participating location and check eligibility before buying.</p><nav><a href="/site-index">Find your town</a> · <a href="/marketplace">Shop the marketplace</a> · <a href="/sell">Open a free store</a></nav><section><h2>Daily Deals</h2>${offerCards+otherLinks||'<p>No current chain offers listed.</p>'}</section><section id="travel-deals"><h2>Vacation, hotel &amp; attraction savings</h2><p>Destination deals, not offers in your hometown.</p>${travelCards||'<p>No current destination deals listed.</p>'}</section>`};
}

export function selectedNationalDeal(id:string,now=Date.now()){
 const current=currentSavings(undefined,now,true).filter(x=>x.kind!=='finder').find(x=>x.id===id);
 const older=currentNationalCoupons(now).find(x=>x.id===id);
 const travel=nationalTravelSpecials(corporateCouponFeed(mergeCampaigns(curatedFeed)),now).find(x=>x.id===id);
 const row=current?{title:current.title,merchant:current.merchant,terms:current.terms,url:current.url,scope:current.states?'Regional offer':'National offer'}:older?{title:older.offer,merchant:older.merchant,terms:older.terms,url:older.url,scope:'National offer'}:travel?{title:travel.title,merchant:travel.merchant,terms:travel.description,url:travel.sourceUrl,scope:travel.destination.city+', '+travel.destination.state}:undefined;
 if(!row)return null;
 const path=nationalCouponPath(id),canonical=SEARCH_ORIGIN+path;
 return {title:row.title+' at '+row.merchant+' | Beezio',canonical,description:row.terms+' '+DEAL_SHARE_INVITE+' '+DEAL_SHARE_RETURN,image:DEFAULT_PUBLIC_SHARE_IMAGE,asset:dealCardAsset(path),noindex:false,content:`<h1>${escapeHtml(row.title)}</h1><p>${escapeHtml(row.merchant)} · ${escapeHtml(row.scope)}</p><p>${escapeHtml(row.terms)}</p><p>Confirm eligibility and participation before buying. <a href="${escapeHtml(row.url)}">Official offer</a></p><p><a href="/national-deals">See all current deals</a></p>`};
}
export async function publicSearch(request:Request,env:Env,fetcher:typeof fetch=fetch,now=Date.now()):Promise<Response|undefined>{
  if(!['GET','HEAD'].includes(request.method))return;
  const url=new URL(request.url), path=url.pathname.replace(/\/$/,'')||'/';
  const town=/^\/directory\/[a-z]{2}\/[a-z0-9]+(?:-[a-z0-9]+)*(?:\/(?:events(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?|(?:node|way|relation)-[0-9]{1,20}))?$/i.test(path);
  const siteIndex=path==='/site-index';
  const store=path==='/stores'||/^\/(?:store|seller)\/[a-z0-9][a-z0-9-]{0,99}$/i.test(path);
  if(!town&&!siteIndex&&!store&&path!=='/national-deals')return;
  const preview=!production(url.hostname);
  // Existing local-share renderer has not migrated to free hosting. Preserve
  // original public image metadata instead of linking a disabled share image.
  const safeUrl=new URL(url);safeUrl.searchParams.set('bzcard','1');
  const get=new Request(safeUrl,{method:'GET'});
  const next=()=>env.ASSETS.fetch(new Request(new URL('/',url.origin),{method:'GET'}));
  const cachedDirectory=publicDirectoryCachedFetch(url.origin,fetcher);
  const directoryReader=typeof __BEEZIO_DIRECTORY_STATIC_MIRROR__!=='undefined'&&__BEEZIO_DIRECTORY_STATIC_MIRROR__?createDirectoryMirrorReader(path=>env.ASSETS.fetch(new Request(new URL(path,url.origin),{method:'GET'})),cachedDirectory):cachedDirectory;
  let response:Response|undefined;
  if(path==='/national-deals'){
    const shell=await next();if(!shell.ok||!shell.headers.get('content-type')?.includes('text/html'))return shell;
    const requested=url.searchParams.get('coupon');
    const selected=requested?selectedNationalDeal(requested,now):null;
    const page=selected||nationalSearchData(now);const headers=htmlHeaders(shell);headers.set('cache-control','public, max-age=60');
    if(selected?.asset){const result=await env.ASSETS.fetch(new Request(new URL(selected.asset,url.origin),{method:'HEAD'}));if(result.ok&&result.headers.get('content-type')?.startsWith('image/'))page.image=SEARCH_ORIGIN+selected.asset;}
    if(preview||page.noindex||Boolean(requested&&!selected))headers.set('x-robots-tag',preview?'noindex, nofollow':'noindex, follow');
    response=new Response(injectSearchPage(await shell.text(),{...page,noindex:preview||page.noindex||Boolean(requested&&!selected)}),{status:requested&&!selected?404:200,headers});
  }else if(town) response=await townSearch(get,{next},directoryReader);
  else if(siteIndex) response=await siteIndexSearch(get,{next},directoryReader);
  else if(store){
    // Call only known read-only catalog endpoints on the fixed existing backend.
    const publicFetch:typeof fetch=async(input,init)=>{
      const from=new URL(input instanceof Request?input.url:String(input));
      const route=onlyStoreReads[from.pathname];if(from.origin!==url.origin||!route)return Response.json({ok:false},{status:403});
      const to=new URL(route,apiRoot);to.search=from.search;
      return fetcher(to,{method:'GET',signal:init?.signal,redirect:'error'});
    };
    response=await storeSearch(get,{next},publicFetch);
  }
  if(!response)return;
  const headers=htmlHeaders(response);
  if(preview)headers.set('x-robots-tag','noindex, nofollow, noarchive');
  if(!response.headers.get('content-type')?.includes('text/html'))return new Response(request.method==='HEAD'?null:response.body,{status:response.status,headers});
  let body=await response.text();let status=response.status;
  // An upstream data outage is not evidence a directory is empty. Do not
  // return an indexable loading shell as if it were the actual business page.
  if(status===200&&!/<main\s+style="max-width:1100px/i.test(body)){
    status=503;headers.set('Retry-After','120');headers.set('Cache-Control','no-store');
  }
  if(preview)body=body.replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/gi,'<meta name="robots" content="noindex,nofollow" />');
  return new Response(request.method==='HEAD'?null:body,{status,headers});
}
