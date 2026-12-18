import {localShareVariant} from '../../shared/localShareCard.ts';
import { activityPath, isActivityId, type PublicActivity } from '../../shared/publicBusinessActivity.ts';
import { DEFAULT_PUBLIC_SHARE_IMAGE, publicSocialImage, escapeHtml, injectSearchPage, plainText, SEARCH_ORIGIN } from '../../shared/searchMetadata.ts';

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
    let businessName='';
    if(row&&row.owner_user_id&&!announcement&&(kind==='deals'||!row.venue)){
      // Resolve the public business name only for a share card request; never expose private owner details.
      if(url.searchParams.has('bzcard')||url.searchParams.has('bzshare')){
        try{const storesUrl=new URL('/.netlify/functions/public-stores',url.origin);
          const storesResponse=await fetch(storesUrl,{signal:AbortSignal.timeout(2000)});
          if(storesResponse.ok){const data=await storesResponse.json();const store=Array.isArray(data?.stores)?data.stores.find((entry:any)=>entry.businessOwnerId===row.owner_user_id&&entry.directory?.state===row.state&&String(entry.directory?.city||'').toLowerCase()===String(row.city||'').toLowerCase()):null;businessName=plainText(store?.name||'')}
        }catch{}
      }
    }
    const shareLabel=row?(kind==='events'?(row.venue?'At: '+plainText(row.venue):businessName?'Local business: '+businessName:undefined):businessName?'Local business: '+businessName:undefined):undefined;
    const location = row ? [row.city, row.state].filter(Boolean).join(', ') : '';
    const summary = row ? [location, plainText(announcement ? row.body : row.description)].filter(Boolean).join(' · ') : 'This listing is no longer available.';
    const description = summary || `View this ${label.toLowerCase()} on Beezio.`;
    const image = publicSocialImage(row?.image_url) ?? DEFAULT_PUBLIC_SHARE_IMAGE;
    const page = {
      title: title + ' | Beezio',
      shareLabel,
      description: description.slice(0, 300),
      canonical: SEARCH_ORIGIN + (announcement ? '/business-updates/' + id : activityPath(kind === 'events' ? 'events' : 'deals', id)),
      content: `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p>`,
      image,
      noindex: !row,
    };
    const html=injectSearchPage(await response.clone().text(),{...page,social:row?localShareVariant(page,url):undefined});
    const headers = new Headers(response.headers);
    for (const key of ['content-length', 'content-encoding', 'etag']) headers.delete(key);
    headers.set('cache-control', 'no-store');
    return new Response(html, { status: row ? 200 : 404, headers });
  } catch {
    return response;
  }
};

export const config = { path: ['/deals/:id', '/events/:id', '/business-updates/:id'], onError: 'bypass' };
