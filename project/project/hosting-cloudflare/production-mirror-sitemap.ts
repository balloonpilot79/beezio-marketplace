import { createDirectoryMirrorReader } from '../shared/publicDirectoryMirror';
import { townSeoStorage, townSitemapUrls } from '../shared/townSeo';
import { countyPath, isCountyPath } from '../shared/granvilleGuide';
import { townReviewedEventSitemapUrls } from '../shared/townReviewedEvents';
import { townDirectDealSitemapUrls, townIndividualDealSitemapUrls } from '../shared/townDirectDeals';
import publicLandingPages from '../shared/publicLandingPages.json';
import { SEARCH_ORIGIN, escapeHtml } from '../shared/searchMetadata';
import { createBusinessSitemapHandler } from '../netlify/functions/public-business-sitemap';
type Assets={ASSETS:{fetch(request:Request):Promise<Response>}};
export async function productionMirrorSitemap(request:Request,env:Assets,business:boolean){
 const url=new URL(request.url);
 const reader=createDirectoryMirrorReader(path=>env.ASSETS.fetch(new Request(new URL(path,url.origin))),async()=>new Response(null,{status:404}));
 const reply=(status:number,body:string,xml=false)=>new Response(request.method==='HEAD'?null:body,{status,headers:{'Content-Type':xml?'application/xml; charset=utf-8':'text/plain; charset=utf-8','Cache-Control':status===200?'public,max-age=300':'no-store'}});
 if(!['GET','HEAD'].includes(request.method))return reply(405,'Method not allowed');
 if(business){
   if([...url.searchParams.keys()].some(k=>k!=='town')||url.searchParams.getAll('town').length>1)return reply(404,'Sitemap not found');
   const town=url.searchParams.get('town');
   const result=await createBusinessSitemapHandler(reader)({httpMethod:request.method,queryStringParameters:town===null?{}:{town}} as never,{} as never);
   if(!result||typeof result!=='object'||!('statusCode' in result))return reply(503,'Business sitemap unavailable');
   return new Response(request.method==='HEAD'?null:result.body||'',{status:result.statusCode,headers:result.headers as HeadersInit});
 }
 if(url.search)return reply(404,'Sitemap not found');
 try{
  const response=await reader(townSeoStorage+'town-seo-sitemap/manifest.json');
  if(!response.ok)throw Error('Sitemap source unavailable');
  const ready=townSitemapUrls(await response.json());
  if(!ready.length)throw Error('No indexed ready towns');
  const urls=new Set([...Object.keys(publicLandingPages).map(path=>SEARCH_ORIGIN+path),SEARCH_ORIGIN+'/stores',SEARCH_ORIGIN+'/site-index',SEARCH_ORIGIN+countyPath,...ready.filter(value=>{const p=new URL(value).pathname;const [,,state,town]=p.split('/');return !isCountyPath(state,town)||p===countyPath;}),...townDirectDealSitemapUrls(),...townIndividualDealSitemapUrls(),...townReviewedEventSitemapUrls()]);
  // Only the separately reviewed existing public catalog sitemap capture can
  // contribute store/product URLs; never infer them from directory listings.
  const catalog=await env.ASSETS.fetch(new Request(new URL('/data/public-catalog-sitemap.json',url.origin)));
  if(!catalog.ok)throw Error('Missing public catalog sitemap receipt');
  const raw=await catalog.text();if(raw.length>5*1024*1024)throw Error(' oversized catalog receipt');
  const c=JSON.parse(raw);
  const verified=Date.parse(c.verifiedAt),expires=Date.parse(c.expiresAt),now=Date.now();
  if(c.schema!==1||c.source!==SEARCH_ORIGIN+'/sitemap.xml'||!/^[a-f0-9]{64}$/.test(c.sourceSha256)||!Number.isFinite(verified)||!Number.isFinite(expires)||expires-verified!==7*86400000||verified>now||!Array.isArray(c.paths)||c.paths.length>50000||new Set(c.paths).size!==c.paths.length||c.paths.some((p:unknown)=>typeof p!=='string'||!(/^(?:\/store\/[a-z0-9][a-z0-9-]{0,99}|\/product\/[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12})$/.test(p))||p.toLowerCase()==='/product/721f1a14-645b-4aee-97b2-ec9ae780eeca'))throw Error('Invalid public catalog sitemap receipt');
  // A stale capture may not advertise withdrawn products. Directory SEO remains
  // available; a new reviewed catalog capture is required to restore catalog URLs.
  if(now<expires)c.paths.forEach((p:string)=>urls.add(SEARCH_ORIGIN+p));
  if(urls.size>50000)throw Error('Sitemap limit exceeded');
  return reply(200,'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+[...urls].map(v=>'<url><loc>'+escapeHtml(v)+'</loc></url>').join('\n')+'\n</urlset>\n',true);
 }catch{return reply(503,'Sitemap temporarily unavailable');}
}
