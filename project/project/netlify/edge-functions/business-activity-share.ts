import { activityPath, isActivityId, type PublicActivity } from '../../shared/publicBusinessActivity.ts';
import { escapeHtml, injectSearchPage, plainText, SEARCH_ORIGIN } from '../../shared/searchMetadata.ts';

export default async (request: Request, context: { next: () => Promise<Response> }) => {
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const [, kind, id] = /^\/(deals|events)\/([^/]+)\/?$/.exec(url.pathname) || [];
  if ((kind !== 'deals' && kind !== 'events') || !id || !isActivityId(id)) return;
  const response = await context.next();
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return response;

  try {
    const api = new URL('/.netlify/functions/public-business-activity', url.origin);
    api.search = new URLSearchParams({ kind, id }).toString();
    const result = await fetch(api, { signal: AbortSignal.timeout(2500) });
    if (!result.ok && result.status !== 404) return response;
    const row: PublicActivity | null = result.ok ? (await result.json()).activity : null;
    const label = kind === 'events' ? 'Event' : 'Deal';
    const title = row ? plainText(row.title) : label + ' unavailable';
    const location = row ? [row.city, row.state].filter(Boolean).join(', ') : '';
    const summary = row ? [location, plainText(row.description)].filter(Boolean).join(' · ') : 'This listing is no longer available.';
    const description = summary || `View this ${label.toLowerCase()} on Beezio.`;
    const image = row?.image_url && /^https:\/\//i.test(row.image_url) ? row.image_url : SEARCH_ORIGIN + '/beezio-icon-512.png';
    const html = injectSearchPage(await response.clone().text(), {
      title: title + ' | Beezio',
      description: description.slice(0, 300),
      canonical: SEARCH_ORIGIN + activityPath(kind, id),
      content: `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p>`,
      image,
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

export const config = { path: ['/deals/:id', '/events/:id'], onError: 'bypass' };
