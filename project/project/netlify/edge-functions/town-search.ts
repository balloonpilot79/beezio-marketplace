import { injectSearchPage } from '../../shared/searchMetadata.ts';
import { townSearchData, townSeoStorage } from '../../shared/townSeo.ts';

export default async (request: Request, context: { next: () => Promise<Response> }) => {
  const path = new URL(request.url).pathname;
  const match = /^\/directory\/([a-z]{2})\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/i.exec(path);
  if (!match || request.method !== 'GET' || match[2] !== match[2].toLowerCase()) return;
  const slug = match[2] + '-' + match[1].toLowerCase();
  const read = (path: string) => fetch(townSeoStorage + path, { signal: AbortSignal.timeout(1600) })
    .then(result => result.ok ? result.json() : null).catch(() => null);
  const [response, preview, nearby] = await Promise.all([
    context.next(),
    read(`town-seo-preview-${slug}/manifest.json`),
    read(`town-seo-nearby-${match[1].toLowerCase()}/manifest.json`),
  ]);
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return response;
  const page = townSearchData(slug, preview, nearby);
  if (!page) return response;
  const headers = new Headers(response.headers);
  ['content-length', 'content-encoding', 'etag'].forEach(name => headers.delete(name));
  headers.set('cache-control', 'public, max-age=60');
  return new Response(injectSearchPage(await response.text(), page), { status: response.status, headers });
};

export const config = { path: '/directory/*', onError: 'bypass' };
