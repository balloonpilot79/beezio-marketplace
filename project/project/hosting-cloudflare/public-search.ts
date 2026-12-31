// Preserve the already-tested public directory search renderers on Cloudflare.
// The exact same route and content are served to browsers and crawlers.
import townSearch from '../netlify/edge-functions/town-search';
import siteIndexSearch from '../netlify/edge-functions/site-index-search';
import storeSearch from '../netlify/edge-functions/store-search';
import { currentSavings, savingsValueRank } from '../shared/savingsCatalog';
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
  const offerCards=offers.map(x=>`<article><h3>${escapeHtml(x.title)}</h3><p>${escapeHtml(x.merchant)} · ${x.states?'Regional':'Nationwide'} · ${x.kind.startsWith('reported-')?'Reported — confirm in cart':'Confirm participation and eligibility'}</p><p>${escapeHtml(x.terms)}</p><p><a href="${escapeHtml(x.url)}">Official merchant source</a></p></article>`).join('');
  const travelCards=travel.map(x=>`<article><h3>${escapeHtml(x.title)}</h3><p>${escapeHtml(x.merchant)} · ${escapeHtml(x.destination.city)}, ${escapeHtml(x.destination.state)}</p><p>${escapeHtml(x.description)}</p><p>${escapeHtml(x.availabilityLabel||'')}</p><p><a href="${escapeHtml(x.sourceUrl)}">View official attraction offer</a></p></article>`).join('');
  return {title:'National & Regional Savings, Fuel Prices & Coupons | Beezio',description:'Find current restaurant deals, shopping savings, fuel offers and real vacation and attraction deals across America.',canonical:SEARCH_ORIGIN+'/national-deals',image:DEFAULT_PUBLIC_SHARE_IMAGE,noindex:!offers.length&&!travel.length,content:`<h1>National &amp; Regional Savings</h1><p>Redeem offers with the merchant. Select a participating location and check eligibility before buying.</p><nav><a href="/site-index">Find your town</a> · <a href="/marketplace">Shop the marketplace</a> · <a href="/sell">Open a free store</a></nav><section><h2>Daily Deals</h2>${offerCards||'<p>No current chain offers listed.</p>'}</section><section id="travel-deals"><h2>Vacation, hotel &amp; attraction savings</h2><p>Destination deals, not offers in your hometown.</p>${travelCards||'<p>No current destination deals listed.</p>'}</section>`};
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
  let response:Response|undefined;
  if(path==='/national-deals'){
    const shell=await next();if(!shell.ok||!shell.headers.get('content-type')?.includes('text/html'))return shell;
    const page=nationalSearchData(now);const headers=htmlHeaders(shell);headers.set('cache-control','public, max-age=60');
    if(preview||page.noindex)headers.set('x-robots-tag',preview?'noindex, nofollow':'noindex, follow');
    response=new Response(injectSearchPage(await shell.text(),{...page,noindex:preview||page.noindex}),{status:200,headers});
  }else if(town) response=await townSearch(get,{next});
  else if(siteIndex) response=await siteIndexSearch(get,{next});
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
