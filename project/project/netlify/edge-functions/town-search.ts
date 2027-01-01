import {localShareVariant} from '../../shared/localShareCard.ts';
import { countyPath,countySeo,isCountyPath } from '../../shared/granvilleGuide.ts';
import { businessSearchPage } from '../../shared/directoryBusinessSeo.ts';
import { ClaimError, resolvePublicDirectoryListing } from '../../shared/publicDirectoryListing.ts';
import { townDirectDeals, townDirectDealSearchData } from '../../shared/townDirectDeals.ts';
import { townReviewedEvents, townReviewedEventSearchData } from '../../shared/townReviewedEvents.ts';
import { injectSearchPage } from '../../shared/searchMetadata.ts';
import { townSearchData, townSeoStorage, validTownSeoPreview } from '../../shared/townSeo.ts';
import { townSeoCategoryRefresh } from '../../shared/townSeoCategoryRefresh.ts';
import { loadLegacyTownPreview, readTownObject } from '../../shared/townSeoLegacy.ts';

export default async (request: Request, context: { next: () => Promise<Response> }, fetcher: typeof fetch = fetch) => {
  if (request.method !== 'GET') return;
  const path = new URL(request.url).pathname;
  const directDeals = /^\/directory\/([a-zA-Z]{2})\/([a-z0-9]+(?:-[a-z0-9]+)*)\/(deals|events)(?:\/([a-z0-9]+(?:-[a-z0-9]+)*))?\/?$/.exec(path);
  if (directDeals && directDeals[2].length <= 97 && (directDeals[4]?.length ?? 0) <= 120) {
    const [, state, city, kind, id] = directDeals;
    const page = kind === 'events' ? townReviewedEventSearchData(state, city, Date.now(), id)
      : townDirectDealSearchData(state, city, Date.now(), id);
    const response = await context.next();
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return response;
    const headers = new Headers(response.headers);
    if (!page) {
      headers.set('x-robots-tag', 'noindex, follow');
      return new Response(response.body, { status: response.status, headers });
    }
    for (const key of ['content-length', 'content-encoding', 'etag', 'x-robots-tag']) headers.delete(key);
    headers.set('cache-control', 'public, max-age=60');
    if (page.noindex) headers.set('x-robots-tag', 'noindex, follow');
    return new Response(injectSearchPage(await response.text(), {...page,social:id&&!page.missing?localShareVariant(page,new URL(request.url)):undefined}), { status: page.missing ? 404 : response.status, headers });
  }
  const individual = /^\/directory\/([a-z]{2})\/([a-z0-9]+(?:-[a-z0-9]+)*)\/((?:node|way|relation)-[0-9]{1,20})\/?$/.exec(path);
  if (individual && individual[2].length <= 97) {
    const requestUrl = new URL(request.url);
    const market = individual[2] + '-' + individual[1];
    // Read the same public, version-checked snapshot directly. Avoid a nested
    // functions invocation, cold start and competing timeout budgets.
    const signal = AbortSignal.timeout(6200);
    const readSnapshot = async (url: string) => {
      const result = await fetcher(url, { signal });
      if (!result.ok) throw new ClaimError(503, 'Directory storage unavailable.');
      return result.json();
    };
    const [response, result] = await Promise.all([
      context.next(),
      resolvePublicDirectoryListing({
        stable: '1', market, listing: individual[3],
        category: requestUrl.searchParams.get('category') || '', page: requestUrl.searchParams.get('page') || '',
      }, townSeoStorage, readSnapshot)
        .then(value => ({ row: value.snapshot, status: 200 }))
        .catch(error => ({ row: undefined, status: error instanceof ClaimError ? error.status : 503 })),
    ]);
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return response;
    const row = result.row ?? undefined;
    const page = businessSearchPage(market, individual[3], row);
    if (!page) return response;
    const headers = new Headers(response.headers);
    for (const key of ['content-length', 'content-encoding', 'etag', 'x-robots-tag']) headers.delete(key);
    // Do not serve another user's claim query/referral from shared cache.
    headers.set('cache-control', 'no-store');
    if (page.noindex) headers.set('x-robots-tag', 'noindex, follow');
    return new Response(injectSearchPage(await response.text(), {...page,social:row?localShareVariant(page,requestUrl):undefined}), {
      status: row ? response.status : result.status === 404 ? 404 : 503, headers,
    });
  }
  // Match only the town itself. Claims, dashboards, and content shares keep
  // their own handling; query/referral parameters never enter the canonical.
  const match = /^\/directory\/([a-zA-Z]{2})\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(path);
  if (!match || match[2].length > 97) return;
  if (isCountyPath(match[1],match[2])) {
    if(match[2]!=='granville-county'){const u=new URL(request.url);u.pathname=countyPath;u.hash=match[2];return Response.redirect(u,302)}
    const response=await context.next();if(!response.ok||!response.headers.get('content-type')?.includes('text/html'))return response;
    const headers=new Headers(response.headers);for(const k of ['content-length','content-encoding','etag','x-robots-tag'])headers.delete(k);headers.set('cache-control','public, max-age=60');
    return new Response(injectSearchPage(await response.text(),countySeo()),{status:response.status,headers});
  }
  const slug = match[2] + '-' + match[1].toLowerCase();
  const signal = AbortSignal.timeout(3200);
  const read = (name: string) => readTownObject(townSeoStorage + name, signal, fetcher);
  const [response, saved, nearby] = await Promise.all([
    context.next(),
    read(`town-seo-preview-${slug}/manifest.json`),
    read(`town-seo-nearby-${match[1].toLowerCase()}/manifest.json`),
  ]);
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return response;
  const legacyBudget = () => {
    const legacySignal = AbortSignal.timeout(6200);
    return loadLegacyTownPreview(slug, name => readTownObject(townSeoStorage + name, legacySignal, fetcher));
  };
  const preview = validTownSeoPreview(slug, saved) ? saved : await legacyBudget();
  // undefined means incomplete/error, not empty. Keep the previous app
  // response on outages or unfinished backfills; never demote affected towns.
  if (preview === undefined) return response;
  // Only replace the known, fully populated single-category previews. Do not
  // promote thin/missing towns or override a newer mixed-category snapshot.
  const refresh = townSeoCategoryRefresh[slug];
  const needsRefresh = validTownSeoPreview(slug, preview) && preview.rows.length === 24 &&
    preview.rows.every(row => Array.isArray(row) && row[1] === 'automotive');
  const balanced = needsRefresh && validTownSeoPreview(slug, refresh) ? refresh : preview;
  const page = townSearchData(slug, balanced, nearby);
  if (!page) return response;
  const directPage = townDirectDeals(match[1], match[2]);
  if (directPage?.deals.length) {
    page.content += `<nav aria-label="Shopping in town"><a href="${directPage.path}">Direct deals in town</a></nav>`;
  }
  const eventsPage = townReviewedEvents(match[1], match[2]);
  if (eventsPage?.events.length) page.content += `<p><a href="${eventsPage.path}">Upcoming events in town</a></p>`;
  const headers = new Headers(response.headers);
  ['content-length', 'content-encoding', 'etag'].forEach(name => headers.delete(name));
  headers.set('cache-control', 'public, max-age=60');
  return new Response(injectSearchPage(await response.text(), page), { status: response.status, headers });
};

export const config = { path: '/directory/*', onError: 'bypass' };
