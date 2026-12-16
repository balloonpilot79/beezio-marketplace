import { townDirectDeals, townDirectDealSearchData } from '../../shared/townDirectDeals.ts';
import { injectSearchPage } from '../../shared/searchMetadata.ts';
import { townSearchData, townSeoStorage, validTownSeoPreview } from '../../shared/townSeo.ts';
import { loadLegacyTownPreview, readTownObject } from '../../shared/townSeoLegacy.ts';

export default async (request: Request, context: { next: () => Promise<Response> }) => {
  if (request.method !== 'GET') return;
  const path = new URL(request.url).pathname;
  const directDeals = /^\/directory\/([a-zA-Z]{2})\/([a-z0-9]+(?:-[a-z0-9]+)*)\/deals\/?$/.exec(path);
  if (directDeals) {
    const page = townDirectDealSearchData(directDeals[1], directDeals[2]);
    const response = await context.next();
    if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return response;
    const headers = new Headers(response.headers);
    if (!page) {
      headers.set('x-robots-tag', 'noindex, follow');
      return new Response(response.body, { status: response.status, headers });
    }
    for (const key of ['content-length', 'content-encoding', 'etag']) headers.delete(key);
    headers.set('cache-control', 'public, max-age=60');
    if (page.noindex) headers.set('x-robots-tag', 'noindex, follow');
    return new Response(injectSearchPage(await response.text(), page), { status: response.status, headers });
  }
  // Match only the town itself. Claims, dashboards, and content shares keep
  // their own handling; query/referral parameters never enter the canonical.
  const match = /^\/directory\/([a-zA-Z]{2})\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(path);
  if (!match || match[2].length > 97) return;
  const slug = match[2] + '-' + match[1].toLowerCase();
  const signal = AbortSignal.timeout(3200);
  const read = (name: string) => readTownObject(townSeoStorage + name, signal);
  const [response, saved, nearby] = await Promise.all([
    context.next(),
    read(`town-seo-preview-${slug}/manifest.json`),
    read(`town-seo-nearby-${match[1].toLowerCase()}/manifest.json`),
  ]);
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return response;
  const legacyBudget = () => {
    const legacySignal = AbortSignal.timeout(6200);
    return loadLegacyTownPreview(slug, name => readTownObject(townSeoStorage + name, legacySignal));
  };
  const preview = validTownSeoPreview(slug, saved) ? saved : await legacyBudget();
  // undefined means incomplete/error, not empty. Keep the previous app
  // response on outages or unfinished backfills; never demote affected towns.
  if (preview === undefined) return response;
  const page = townSearchData(slug, preview, nearby);
  if (!page) return response;
  const directPage = townDirectDeals(match[1], match[2]);
  if (directPage?.deals.length) {
    page.content += `<nav aria-label="Shopping in town"><a href="${directPage.path}">Direct deals in town</a></nav>`;
  }
  const headers = new Headers(response.headers);
  ['content-length', 'content-encoding', 'etag'].forEach(name => headers.delete(name));
  headers.set('cache-control', 'public, max-age=60');
  return new Response(injectSearchPage(await response.text(), page), { status: response.status, headers });
};

export const config = { path: '/directory/*', onError: 'bypass' };
