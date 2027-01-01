import { productionMirrorSitemap } from './production-mirror-sitemap';
import { isBeezioProductionHost, isImmutableBeezioReviewHost, isBeezioMainPagesHost } from '../shared/releaseHostPolicy';
import { publicDirectoryProxy } from './public-directory-cache';
import { aliases } from './aliases';
import { couponSeo } from '../cloudflare/coupon-seo';
import { publicSearch } from './public-search';
import { normalizeUsState } from '../src/utils/locationMatching';
export const allowedFreeApiNames = new Set([
 'public-marketplace-products','public-product-get','public-store-resolve','public-store-get','public-stores',
 'public-business-activity','public-affiliate-store-get','public-recruit-resolve','product-variants-public',
 'public-sitemap','public-business-sitemap','referral-account-summary','account-owned-products','seller-dashboard-sales','buyer-orders',
 'business-follows','business-engagement','business-community','business-advertising-inquiries','directory-claims','seller-add-product',
 'seller-activate-product','affiliate-products-list','affiliate-add-product','affiliate-link','store-remove-products',
]);
// Keep review API surface aligned with the backend's explicit public reads.
export const readOnlyPreviewPublicApiNames=new Set([
 'public-marketplace-products','public-product-get','public-store-resolve','public-store-get','public-stores',
 'public-business-activity','public-affiliate-store-get','public-recruit-resolve','product-variants-public',
 'public-sitemap','public-business-sitemap',
]);
const fixedApiRoot = 'https://jzciypbdqkuwrepbfipx.supabase.co/functions/v1/beezio-free-api/';
const primaryHost=isBeezioProductionHost;
const json=(status:number,body:unknown)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
type Env={ASSETS:{fetch(request:Request):Promise<Response>};DIRECTORY_EDGE_PROXY_ENABLED?:string;BEEZIO_READ_ONLY_PREVIEW?:string};
declare const __BEEZIO_ISOLATED_CACHE_PREVIEW__:boolean;
declare const __BEEZIO_READ_ONLY_BUILD_PREVIEW__:boolean;
declare const __BEEZIO_ISOLATED_CACHE_DIAGNOSTIC__:boolean;
declare const __BEEZIO_PRODUCTION_STATIC_MIRROR__:boolean;
declare const __BEEZIO_DIRECTORY_STATIC_MIRROR__:boolean;
// Cloudflare-provided, coarse city metadata only: no IP, coordinates,
 // lookup, persistence, or forwarded/request-header estimates.
export function shoppingArea(request:Request):Response {
 const meta=(request as Request & {cf?:{country?:unknown;city?:unknown;regionCode?:unknown}}).cf;
 const city=typeof meta?.city==='string'?meta.city.trim():'';
 const state=typeof meta?.regionCode==='string'?normalizeUsState(meta.regionCode):null;
 const value=meta?.country==='US'&&state&&/^\p{L}[\p{L}\p{M} .'-]{0,79}$/u.test(city)?{city,state,zip:''}:null;
 const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','Content-Type':'application/json'};
 if(!['GET','HEAD'].includes(request.method))return new Response(JSON.stringify({error:'Method not allowed'}),{status:405,headers});
 return new Response(request.method==='HEAD'?null:JSON.stringify(value),{headers});
}
async function freePagesInternal(request:Request,env:Env,fetcher:typeof fetch){
 const url=new URL(request.url),path=url.pathname;
 const isolated=typeof __BEEZIO_ISOLATED_CACHE_PREVIEW__!=='undefined'&&__BEEZIO_ISOLATED_CACHE_PREVIEW__;
 const bakedReadOnly=typeof __BEEZIO_READ_ONLY_BUILD_PREVIEW__!=='undefined'&&__BEEZIO_READ_ONLY_BUILD_PREVIEW__;
 if((isolated||bakedReadOnly)&&!isImmutableBeezioReviewHost(url.hostname))return json(403,{error:'Isolated review host required'});
 const productionMirror=typeof __BEEZIO_PRODUCTION_STATIC_MIRROR__!=='undefined'&&__BEEZIO_PRODUCTION_STATIC_MIRROR__;
 if(productionMirror&&!primaryHost(url.hostname)&&!isImmutableBeezioReviewHost(url.hostname)&&!isBeezioMainPagesHost(url.hostname))return json(403,{error:'Unrecognized Beezio release host'});
 if(productionMirror&&!(typeof __BEEZIO_DIRECTORY_STATIC_MIRROR__!=='undefined'&&__BEEZIO_DIRECTORY_STATIC_MIRROR__))return json(503,{error:'Production mirror missing'});
 const diagnostic=isolated&&typeof __BEEZIO_ISOLATED_CACHE_DIAGNOSTIC__!=='undefined'&&__BEEZIO_ISOLATED_CACHE_DIAGNOSTIC__;
 const readOnlyPreview=isolated||bakedReadOnly||env.BEEZIO_READ_ONLY_PREVIEW==='true'||(productionMirror&&!primaryHost(url.hostname));
 // Unlike client preview UI, this is a server-enforced gate. No provider
 // call can occur for a mutation (including unusual methods) in review mode.
 if(readOnlyPreview&&!['GET','HEAD'].includes(request.method))return json(405,{error:'Read-only release preview'});

 const directory=await publicDirectoryProxy(request,!productionMirror&&(isolated||env.DIRECTORY_EDGE_PROXY_ENABLED==='true'),fetcher,undefined,diagnostic);if(directory)return directory;
 if(path==='/__beezio/health')return json(200,{ok:true,host:'cloudflare',mode:'free-no-payment'});
 if(path.startsWith('/api/placeholder/'))return Response.redirect(new URL('/bumblebee.svg',url),302);
 if(path==='/api/health')return json(200,{ok:true,host:'cloudflare'});
 if(path==='/.netlify/functions/shopping-area')return shoppingArea(request);
 if(path==='/api/paypal/status')return json(200,{enabled:false,configured:false,reason:'Payments are paused'});
 const name=aliases[path]??(/^\/\.netlify\/functions\/([a-z0-9-]+)$/.exec(path)?.[1]);
 if(name||path.startsWith('/api/')||path.startsWith('/.netlify/functions/')){
  if(readOnlyPreview&&(!name||!readOnlyPreviewPublicApiNames.has(name)||
    ['authorization','cookie','apikey'].some(header=>request.headers.has(header))||
    [...url.searchParams.keys()].some(key=>/^(?:token|access_token|refresh_token|authorization|apikey|password|cookie)$/i.test(key))))
    return json(403,{error:'Only anonymous public reads are enabled in this release preview'});

  if(!name||!allowedFreeApiNames.has(name))return json(503,{error:'This feature is not enabled in the free release.'});
  if(!['GET','HEAD','POST'].includes(request.method))return json(405,{error:'Method not allowed'});
  if(productionMirror&&(name==='public-sitemap'||name==='public-business-sitemap'))return productionMirrorSitemap(request,env,name==='public-business-sitemap');
  const upstream=new URL(name,fixedApiRoot);upstream.search=url.search;
  const headers=new Headers();
  for(const field of ['Authorization','Content-Type','Accept']){const value=request.headers.get(field);if(value)headers.set(field,value);}
  // No client-supplied hostname, service credentials, cookie, or impersonated user IP.
  const sendBody=request.method==='POST';
  if(sendBody&&Number(request.headers.get('content-length')||0)>256000)return json(413,{error:'Request too large'});
  try{
    const body=sendBody?await request.text():undefined;
    if(body&&body.length>256000)return json(413,{error:'Request too large'});
    const response=await fetcher(upstream,{method:request.method,headers,body,redirect:'error'});
    const out=new Headers(response.headers);
    out.delete('Set-Cookie');out.delete('Content-Length');out.delete('Content-Encoding');
    if(request.headers.get('authorization')||sendBody)out.set('Cache-Control','no-store');
    if(!primaryHost(url.hostname))out.set('X-Robots-Tag','noindex, nofollow');
    return new Response(request.method==='HEAD'?null:response.body,{status:response.status,headers:out});
  }catch{return json(503,{error:'Service temporarily unavailable.'});}
 }
 if(path==='/coupon-sitemap.xml'||/^\/directory\/[a-z]{2}\/[^/]+\/deals(?:\/|$)/i.test(path))return couponSeo(request,env);
 const search=await publicSearch(request,env,fetcher);if(search)return search;
 return env.ASSETS.fetch(request);
}
export async function freePages(request:Request,env:Env,fetcher:typeof fetch=fetch){
 const response=await freePagesInternal(request,env,fetcher);
 if(primaryHost(new URL(request.url).hostname))return response;
 const headers=new Headers(response.headers);
 headers.set('X-Robots-Tag','noindex, nofollow, noarchive');
 return new Response(request.method==='HEAD'?null:response.body,{status:response.status,statusText:response.statusText,headers});
}
export default {fetch(request:Request,env:Env){return freePages(request,env)}};
