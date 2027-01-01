import { injectSearchPage } from '../../shared/searchMetadata.ts';
import { siteIndexSearchData, siteIndexState } from '../../shared/siteIndexSeo.ts';
import { townSeoStorage } from '../../shared/townSeo.ts';

export default async (request: Request, context: { next: () => Promise<Response> }, fetcher: typeof fetch = fetch) => {
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (!/^\/site-index\/?$/.test(url.pathname)) return;
  const code = siteIndexState(url.searchParams.get('state'));
  const signal = AbortSignal.timeout(3200);
  const read = async (name: string) => {
    try {
      const result = await fetcher(townSeoStorage + name, { signal });
      if (result.ok) return await result.json();
    } catch { /* fallback to the normal public app */ }
  };
  const [response, value, names] = await Promise.all([
    context.next(), read('town-seo-sitemap/manifest.json'),
    code ? read('site-index-state-' + code.toLowerCase() + '/manifest.json') : Promise.resolve(undefined),
  ]);
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return response;
  const page = siteIndexSearchData(value, code, names);
  if (!page) return response;
  const headers = new Headers(response.headers);
  for (const header of ['content-length','content-encoding','etag','x-robots-tag']) headers.delete(header);
  headers.set('cache-control', 'public, max-age=60');
  return new Response(injectSearchPage(await response.text(), page), { status: response.status, headers });
};
export const config = { path: ['/site-index', '/site-index/'], onError: 'bypass' };
