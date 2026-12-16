import { listingPath, type Listing } from '../../shared/classifiedListings.ts';
import { isActivityId } from '../../shared/publicBusinessActivity.ts';
import { DEFAULT_PUBLIC_SHARE_IMAGE, escapeHtml, injectSearchPage, plainText, SEARCH_ORIGIN } from '../../shared/searchMetadata.ts';

export default async (request: Request, context: { next: () => Promise<Response> }) => {
  const url = new URL(request.url);
  const [, root, id] = /^\/(real-estate|vehicles)\/([^/]+)\/?$/.exec(url.pathname) || [];
  if (request.method !== 'GET' || !id || !isActivityId(id)) return;
  const response = await context.next();
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return response;
  try {
    const api = new URL('/.netlify/functions/classified-listing', url.origin);
    api.searchParams.set('id', id);
    const result = await fetch(api, { signal: AbortSignal.timeout(2500) });
    if (!result.ok && result.status !== 404) return response;
    const candidate: Listing | null = result.ok ? await result.json() : null;
    const row = candidate && listingPath(candidate.kind, id).startsWith('/' + root + '/') ? candidate : null;
    const title = row ? plainText(row.title) : 'Listing unavailable';
    const description = row ? [row.city + ', ' + row.state, plainText(row.description)].join(' · ').slice(0, 300)
      : 'This listing is currently unavailable.';
    const html = injectSearchPage(await response.clone().text(), {
      title: title + ' | Beezio', description,
      canonical: SEARCH_ORIGIN + '/' + root + '/' + id,
      image: row?.photos[0] || DEFAULT_PUBLIC_SHARE_IMAGE,
      content: `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p>`,
      noindex: !row,
    });
    const headers = new Headers(response.headers);
    for (const key of ['content-length', 'content-encoding', 'etag']) headers.delete(key);
    headers.set('cache-control', 'no-store');
    return new Response(html, { status: row ? 200 : 404, headers });
  } catch {
    return response;
  }
};
export const config = { path: ['/real-estate/:id', '/vehicles/:id'], onError: 'bypass' };
