import { storePublicSearchText } from '../../shared/storePublicSearchText.ts';
import { readStorefrontFavorites, favoriteShareMetadata } from '../../shared/storefrontFavorites.ts';
import {localShareVariant} from '../../shared/localShareCard.ts';
import { DEFAULT_PUBLIC_SHARE_IMAGE, publicSocialImage, escapeHtml, injectSearchPage, plainText, SEARCH_ORIGIN, SEARCH_APP_ROUTES, storeSearchUrl } from '../../shared/searchMetadata.ts';

export default async (request: Request, context: { next: () => Promise<Response> }, fetcher: typeof fetch = fetch) => {
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean);
  const directory = url.pathname.replace(/\/$/,'') === '/stores';
  let slug = parts.length === 1 ? parts[0] : parts.length === 2 && ['store','seller'].includes(parts[0]) ? parts[1] : '';
  if (!directory && (!/^[a-z0-9][a-z0-9-]{0,99}$/i.test(slug) || SEARCH_APP_ROUTES.has(slug.toLowerCase()) || ['ambassadors','earn-by-referring','business','store-builder'].includes(slug))) return;
  slug = slug.toLowerCase();
  const response = await context.next();
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return response;
  try {
    const signal = AbortSignal.timeout(4000);
    const result = await fetcher(new URL('/.netlify/functions/public-stores',url.origin), { signal });
    if (!result.ok) return response;
    const payload = await result.json();
    if (!payload.ok || !Array.isArray(payload.stores)) return response;
    const stores = payload.stores;
    const store = stores.find((entry: any) => entry.slug === slug && entry.storePath);
    let page: any;
    let status = 200;
    if (directory) {
      const entries = stores.map((entry: { name: string; description?: string; storePath?: string }) => {
        const name = escapeHtml(entry.name);
        const label = entry.storePath ? `<a href="${escapeHtml(entry.storePath)}">${name}</a>` : name;
        const description = entry.description ? ` — ${escapeHtml(plainText(entry.description).slice(0, 200))}` : '';
        return `<li>${label}${description}</li>`;
      }).join('');
      page = {
        title: 'Business Directory | Beezio',
        description: 'Discover independent businesses and local services on Beezio.', image: DEFAULT_PUBLIC_SHARE_IMAGE,
        canonical: SEARCH_ORIGIN + '/stores',
        content: `<h1>Business directory</h1><p><a href="/site-index">Browse local business directories by town and state</a></p><ul>${entries}</ul>`,
        schema: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'Beezio business directory',
          url: SEARCH_ORIGIN + '/stores',
          mainEntity: {
            '@type': 'ItemList',
            itemListElement: stores.map((entry: { name: string; storePath?: string }, index: number) => ({
              '@type': 'ListItem',
              position: index + 1,
              name: entry.name,
              ...(entry.storePath ? { url: SEARCH_ORIGIN + entry.storePath } : {}),
            })),
          },
        },
      };
    } else if (store) {
      const canonical = storeSearchUrl(store.slug);
      // Keep the verified storefront name in the first HTML even when
      // the full catalog takes longer than this request's time budget.
      const api = new URL('/api/public/store/get', url.origin);
      api.searchParams.set('store', store.slug);
      const detail = await fetcher(api, { signal: AbortSignal.any([signal, AbortSignal.timeout(url.searchParams.has('favorite') ? 2500 : 300)]) }).then(async reply => reply.ok ? await reply.json() : null).catch(() => null);
      const seo=storePublicSearchText(store.name,detail?.seller?.bio || store.description,store.directory);
      const description=seo.bio;
      const products = detail?.ok && Array.isArray(detail.products) ? detail.products.slice(0, 48) : [];
      const listings = products.length
        ? `<h2>Shop the collection</h2><ul>${products.map((product: any) =>
            `<li><a href="/store/${encodeURIComponent(store.slug)}/product/${encodeURIComponent(product.id)}">${escapeHtml(product.title)}</a></li>`
          ).join('')}</ul>`
        : '';
      const favoriteId = url.searchParams.get('favorite');
      const favorite = favoriteId ? readStorefrontFavorites(detail?.seller?.layout_config).find(item => item.id === favoriteId) : undefined;
      if (favoriteId && !favorite) {
        status = detail?.ok ? 404 : 503;
        page = {title:'Favorite unavailable | Beezio',description:'This favorite is no longer listed or could not be loaded. Visit the business for current information.',canonical,noindex:true,content:`<h1>Favorite unavailable</h1><p><a href="${escapeHtml(canonical)}">Visit ${escapeHtml(store.name)}</a></p>`};
      } else if (favoriteId && favorite) {
        const meta = favoriteShareMetadata({ slug:store.slug, name:store.name, location: [store.directory?.city,store.directory?.state].filter(Boolean).join(', ') },favorite);
        page = { ...meta, shareLabel: store.name, content: `<h1>${escapeHtml(favorite.name)} at ${escapeHtml(store.name)}</h1><img src="${escapeHtml(favorite.photo)}" alt="${escapeHtml(favorite.name)}" style="max-width:100%;max-height:400px"/><p>${escapeHtml(meta.description)}</p><p><a href="${escapeHtml(canonical)}">Visit the business</a></p>` };
      } else page = {
        title: seo.title, shareLabel:`Local business: ${store.name}`, description: seo.description, canonical,
        image: publicSocialImage(store.cover, ...(Array.isArray(store.gallery)?store.gallery:[]), store.image) || DEFAULT_PUBLIC_SHARE_IMAGE,
        content: `<section data-beezio-store-preview="${escapeHtml(store.slug)}"><h1>${escapeHtml(store.name)}</h1><p>${escapeHtml(description)}</p>${seo.locality?`<p>Listed in ${escapeHtml(seo.locality)}.</p>`:''}</section>${listings}`,
        schema: {
          '@context': 'https://schema.org',
          '@graph': [
            { '@type': 'CollectionPage', '@id': canonical, name: store.name, description, url: canonical,
              ...(products.length ? { mainEntity: { '@type': 'ItemList', itemListElement: products.map((product: any, index: number) =>
                ({ '@type': 'ListItem', position: index + 1, name: product.title, url: `${canonical}/product/${encodeURIComponent(product.id)}` }))
              } } : {}) },
            { '@type': 'BreadcrumbList', itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Beezio', item: SEARCH_ORIGIN + '/' },
              { '@type': 'ListItem', position: 2, name: 'Stores', item: SEARCH_ORIGIN + '/stores' },
              { '@type': 'ListItem', position: 3, name: store.name, item: canonical },
            ] },
          ],
        },
      };
    } else {
      status = 404;
      page = { title:'Store unavailable | Beezio', description:'This store is currently unavailable.',canonical:storeSearchUrl(slug),content:'<h1>Store unavailable</h1>',noindex:true };
    }
    const html = injectSearchPage(await response.text(),{...page,social:store&&!directory&&!url.searchParams.has('favorite')?localShareVariant(page,url):undefined});
    const headers = new Headers(response.headers);
    for (const key of ['content-length','content-encoding','etag']) headers.delete(key);
    // Never cache referral-bearing HTML; links and the browser URL retain attribution.
    headers.set('cache-control','no-store');
    if (status === 404 || status === 503) headers.set('x-robots-tag','noindex');
    if (status === 503) headers.set('retry-after','120');
    return new Response(html,{status,headers});
  } catch (error) {
    if (!(error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name))) {
      console.error('[store-search] Public search content unavailable', error);
    }
    return response;
  }
};
export const config = { path:['/:slug','/store/:slug','/seller/:slug'], onError:'bypass' };
