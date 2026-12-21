import { countyPath, isCountyPath } from '../../shared/granvilleGuide';
import { townReviewedEventSitemapUrls } from "../../shared/townReviewedEvents";
import { townDirectDealSitemapUrls, townIndividualDealSitemapUrls } from '../../shared/townDirectDeals';
import { loadPublicSearchStores } from './_lib/publicSearchStores';
import { isPublicMarketplaceProduct } from '../../shared/publicProductVisibility';
import publicLandingPages from "../../shared/publicLandingPages.json";
import { SEARCH_ORIGIN, storeSearchUrl, escapeHtml } from '../../shared/searchMetadata';
import { townSeoStorage, townSitemapUrls } from '../../shared/townSeo';
import type { Handler } from '@netlify/functions';
import { createSupabaseAdmin } from './_lib/supabase';

// Only list public, active physical products; never expose private drafts.
const handler: Handler = async () => {
  try {
    const db = createSupabaseAdmin();
    const [stores, towns] = await Promise.all([
      loadPublicSearchStores(db),
      fetch(townSeoStorage + 'town-seo-sitemap/manifest.json', { signal: AbortSignal.timeout(3200) })
        .then(response => response.ok ? response.json() : null).then(townSitemapUrls).catch(() => []),
    ]);
    const urls = new Set([
      ...Object.keys(publicLandingPages).map(path => SEARCH_ORIGIN + path),
      SEARCH_ORIGIN + '/stores',
      SEARCH_ORIGIN + '/site-index',
      SEARCH_ORIGIN + countyPath,
      ...towns.filter(url => { const [, , state, town] = new URL(url).pathname.split('/'); return !isCountyPath(state, town) || new URL(url).pathname === countyPath; }),
      ...townDirectDealSitemapUrls(),
      ...townIndividualDealSitemapUrls(),
      ...townReviewedEventSitemapUrls(),
      ...stores.map(store => storeSearchUrl(store.slug)),
    ]);
    const maxUrls = 50_000;
    const pageSize = 500;
    for (let offset = 0; offset < 49000 && urls.size < maxUrls; offset += pageSize) {
      const { data, error } = await db.from('products')
        .select('id,is_digital,is_active,status,is_promotable,affiliate_enabled,direct_marketplace_listing,stock_quantity,total_inventory,in_stock,track_inventory')
        .eq('is_active', true)
        .eq('status', 'active')
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      for (const product of data || []) {
        if (isPublicMarketplaceProduct(product) && /^[0-9a-f-]{36}$/i.test(product.id)) {
          urls.add(SEARCH_ORIGIN + '/product/' + product.id);
          if (urls.size >= maxUrls) break;
        }
      }
      if (!data || data.length < pageSize) break;
    }
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      Array.from(urls).slice(0, maxUrls).map(url => '  <url><loc>' + escapeHtml(url) + '</loc></url>').join('\n') +
      '\n</urlset>\n';
    return { statusCode: 200, headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' }, body: xml };
  } catch (error) {
    console.error('Sitemap generation failed', error);
    return { statusCode: 503, headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }, body: 'Sitemap temporarily unavailable' };
  }
};
export { handler };
