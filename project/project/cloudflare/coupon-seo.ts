import { nationalDealSitemapUrls } from '../shared/nationalDealSeoPaths';
import { dealCardAsset,DEAL_SHARE_INVITE,DEAL_SHARE_RETURN } from '../shared/dealShareCards';
import { townDirectDealSearchData, townDirectDealSitemapUrls, townIndividualDealSitemapUrls } from '../shared/townDirectDeals';
import { injectSearchPage, escapeHtml } from '../shared/searchMetadata';
type Env = { ASSETS: { fetch(request: Request): Promise<Response> } };
const pathPattern = /^\/directory\/([a-z]{2})\/([a-z0-9]+(?:-[a-z0-9]+)*)\/deals(?:\/([a-z0-9]+(?:-[a-z0-9]+)*))?\/?$/i;
const productionHost = (host:string) => host === 'beezio.co' || host === 'www.beezio.co';
export async function couponSeo(request: Request, env: Env, now=Date.now()): Promise<Response> {
  const url = new URL(request.url);
  const preview = !productionHost(url.hostname);
  const method = request.method;
  if (method !== 'GET' && method !== 'HEAD') return env.ASSETS.fetch(request);
  if (url.pathname === '/coupon-sitemap.xml') {
    const urls = preview ? [] : [...new Set([...townDirectDealSitemapUrls(now), ...townIndividualDealSitemapUrls(now), ...nationalDealSitemapUrls(now)])];
    return new Response(method === 'HEAD' ? null : '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.map(u=>'<url><loc>'+escapeHtml(u)+'</loc></url>').join('')+'</urlset>',{headers:{'content-type':'application/xml; charset=utf-8','cache-control':'public, max-age=60',...(preview?{'x-robots-tag':'noindex, nofollow'}:{})}});
  }
  const match = pathPattern.exec(url.pathname);
  if (!match || match[2].length > 97 || (match[3]?.length ?? 0) > 120) return env.ASSETS.fetch(request);
  // Fetch the same app shell without user cookies, query tokens or request body.
  const response = await env.ASSETS.fetch(new Request(new URL('/',url.origin),{method:'GET'}));
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return response;
  const page=townDirectDealSearchData(match[1],match[2],now,match[3]);
  const headers=new Headers(response.headers);
  for(const key of ['content-length','content-encoding','etag','last-modified']) headers.delete(key);
  headers.set('cache-control','public, max-age=60');
  if(preview || !page || page.noindex) headers.set('x-robots-tag',preview?'noindex, nofollow, noarchive':'noindex, follow');
  // Never override an existing deployment-level noindex header.
  const noindex = preview || !page || page.noindex || /noindex/i.test(headers.get('x-robots-tag')||'');
  if (!page) return new Response(method==='HEAD'?null:await response.text(),{status:404,headers});
  const asset=match[3]&&!page.missing?dealCardAsset(url.pathname):null;
  let image=page.image;
  if(asset){const exists=await env.ASSETS.fetch(new Request(new URL(asset,url.origin),{method:'HEAD'}));if(exists.ok&&exists.headers.get('content-type')?.startsWith('image/'))image=new URL(asset,'https://beezio.co').href;}
  const html=injectSearchPage(await response.text(),{...page,image,noindex,description:match[3]&&!page.missing?page.description+' '+DEAL_SHARE_INVITE+' '+DEAL_SHARE_RETURN:page.description});
  return new Response(method==='HEAD'?null:html,{status:page.missing?404:200,headers});
}
// Cloudflare supplies ExecutionContext as its third argument, not a timestamp.
export default {fetch(request: Request, env: Env){return couponSeo(request,env);}};
