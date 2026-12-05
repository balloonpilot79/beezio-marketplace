import { loadPublicSearchStores } from './_lib/publicSearchStores';
import { isPublicMarketplaceProduct } from '../../shared/publicProductVisibility';
import publicLandingPages from "../../shared/publicLandingPages.json";
import { SEARCH_ORIGIN, storeSearchUrl, escapeHtml } from '../../shared/searchMetadata';
import type { Handler } from '@netlify/functions';
import { loadStaticTownUrls } from './_lib/publicTownSitemap';
import { createSupabaseAdmin } from './_lib/supabase';

const baseUrls = [...Object.keys(publicLandingPages).map(path => SEARCH_ORIGIN + path), SEARCH_ORIGIN + '/stores'];
function respond(urls: string[]) {
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    [...new Set(urls)].slice(0, 50_000).map(url => '  <url><loc>' + escapeHtml(url) + '</loc></url>').join('\n') +
    '\n</urlset>\n';
  return { statusCode: 200, headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' }, body: xml };
}

// Preserve commerce URLs; new towns are read from one static Storage index, never the database.
const handler: Handler = async () => {
  const townUrls = loadStaticTownUrls();
  try {
    const db = createSupabaseAdmin();
    const stores = await loadPublicSearchStores(db);
    const urls = [
      ...baseUrls,
      ...await townUrls,
      ...stores.map(store => storeSearchUrl(store.slug)),
    ];
    const pageSize = 500;
    for (let offset = 0; offset < 49000; offset += pageSize) {
      const { data, error } = await db.from('products')
        .select('id,is_digital,is_active,status,is_promotable,affiliate_enabled,direct_marketplace_listing,stock_quantity,total_inventory,in_stock,track_inventory')
        .eq('is_active', true)
        .eq('status', 'active')
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      for (const product of data || []) {
        if (isPublicMarketplaceProduct(product) && /^[0-9a-f-]{36}$/i.test(product.id)) {
          urls.push('https://beezio.co/product/' + product.id);
        }
      }
      if (!data || data.length < pageSize) break;
    }
    return respond(urls);
  } catch (error) {
    console.error('Commerce sitemap generation failed', error);
    const fallbackTowns = await townUrls;
    if (fallbackTowns.length) return respond([...baseUrls, ...fallbackTowns]);
    return { statusCode: 503, headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }, body: 'Sitemap temporarily unavailable' };
  }
};
export { handler };
