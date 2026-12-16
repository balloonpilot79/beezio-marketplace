import { activityPath, isActivityId, type PublicActivity } from '../../shared/publicBusinessActivity.ts';
import { DEFAULT_PUBLIC_SHARE_IMAGE, escapeHtml, injectSearchPage, plainText, SEARCH_ORIGIN } from '../../shared/searchMetadata.ts';

export default async (request: Request, context: { next: () => Promise<Response> }) => {
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const [, kind, id] = /^\/(deals|events|business-updates)\/([^/]+)\/?$/.exec(url.pathname) || [];
  if (!id || !isActivityId(id)) return;
  const announcement = kind === 'business-updates';
  const response = await context.next();
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return response;

  try {
    const api = new URL(announcement ? '/.netlify/functions/business-follows' : '/.netlify/functions/public-business-activity', url.origin);
    api.search = new URLSearchParams(announcement ? { action: 'announcement', id } : { kind, id }).toString();
    const result = await fetch(api, { signal: AbortSignal.timeout(2500) });
    if (!result.ok && result.status !== 404) return response;
    const payload = result.ok ? await result.json() : null;
    const row: (PublicActivity & { body?: string }) | null = payload?.[announcement ? 'announcement' : 'activity'] ?? null;
    const label = announcement ? 'Business update' : kind === 'events' ? 'Event' : 'Deal';
    const title = row ? plainText(row.title) : label + ' unavailable';
    const location = row ? [row.city, row.state].filter(Boolean).join(', ') : '';
    const summary = row ? [location, plainText(announcement ? row.body : row.description)].filter(Boolean).join(' · ') : 'This listing is no longer available.';
    const description = summary || `View this ${label.toLowerCase()} on Beezio.`;
    const image = row?.image_url && /^https:\/\//i.test(row.image_url) ? row.image_url : DEFAULT_PUBLIC_SHARE_IMAGE;
    const html = injectSearchPage(await response.clone().text(), {
      title: title + ' | Beezio',
      description: description.slice(0, 300),
      canonical: SEARCH_ORIGIN + (announcement ? '/business-updates/' + id : activityPath(kind === 'events' ? 'events' : 'deals', id)),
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

export const config = { path: ['/deals/:id', '/events/:id', '/business-updates/:id'], onError: 'bypass' };
