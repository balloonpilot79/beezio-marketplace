import { afterEach, describe, expect, it, vi } from 'vitest';
import townEdge from '../netlify/edge-functions/town-search';
import { handler as sitemapHandler } from '../netlify/functions/public-sitemap';
import { townSitemapUrls } from '../shared/townSeo';

vi.mock('../netlify/functions/_lib/publicSearchStores', () => ({ loadPublicSearchStores: () => Promise.resolve([]) }));
vi.mock('../netlify/functions/_lib/supabase', () => ({
  createSupabaseAdmin: () => ({ from: () => ({
    select() { return this; },
    eq() { return this; },
    order() { return this; },
    range() { return Promise.resolve({ data: [] }); },
  }) }),
}));

const slug = 'daytona-beach-fl';
const url = 'https://beezio.co/directory/fl/daytona-beach';
const town = { schema: 1, slug, state: 'FL', name: 'Daytona Beach', point: [29.21, -81.02] };
const rows = Array.from({ length: 15 }, (_, i) => [`Shop & ${i}`, 'retail', `${i} Main Street`]);
const next = () => Promise.resolve(new Response('<html><head><title>Beezio</title></head><body><div id="root"></div></body></html>', { headers: { 'Content-Type': 'text/html' } }));
afterEach(() => vi.unstubAllGlobals());

describe('crawlable town directory', () => {
  it('serves unique metadata and genuinely listed businesses in initial HTML', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ ...town, rows })));
    const response = await townEdge(new Request(url + '?ref=example'), { next });
    const html = await response!.text();
    expect(html).toContain('Shop Local in Daytona Beach, FL — Local Businesses &amp; Directory');
    expect(html).toContain(`rel="canonical" href="${url}"`);
    expect(html).toContain('content="index,follow"');
    expect(html).toContain('Shop &amp; 14');
    expect(html).toContain('14 Main Street');
    expect(html).toContain('OpenStreetMap contributors');
    expect(html).toContain('https://beezio.co/share/beezio-local-wordmark-v1.jpg');
    expect(html).toContain('"@type":"CollectionPage"');
    expect(html).not.toContain('ref=example');
  });

  it('uses rendered names in the snippet and links up to five populated nearby towns in distance order', async () => {
    const nearby = { schema: 1, state: 'FL', towns: {
      [slug]: ['Daytona Beach', 29.21, -81.02],
      'miami-fl': ['Miami', 25.76, -80.19],
      'invalid-fl': ['Invalid', 700, 900],
      'fake-ga': ['Fake Georgia', 29.21, -81.02],
      'orlando-fl': ['Orlando', 28.54, -81.38],
      'port-orange-fl': ['Port Orange', 29.138, -80.996],
      'holly-hill-fl': ['Holly Hill', 29.244, -81.037],
      'ormond-beach-fl': ['Ormond Beach', 29.285, -81.056],
      'south-daytona-fl': ['South Daytona', 29.17, -81.004],
      'de-land-fl': ['DeLand', 29.03, -81.30],
    } };
    vi.stubGlobal('fetch', vi.fn(async (path: string) =>
      Response.json(path.includes('town-seo-nearby') ? nearby : { ...town, rows })));
    const html = await (await townEdge(new Request(url), { next }))!.text();
    expect(html).toContain('including Shop &amp; 0, Shop &amp; 1, and Shop &amp; 2.');
    const nearbyHtml = html.match(/<nav aria-label="Nearby town directories">[\s\S]*?<\/nav>/)?.[0] || "";
    const links = Array.from(nearbyHtml.matchAll(/href="(\/directory\/[^"]+)"/g), item => item[1]);
    expect(links).toEqual(['/directory/fl/holly-hill', '/directory/fl/south-daytona',
      '/directory/fl/port-orange', '/directory/fl/ormond-beach', '/directory/fl/de-land']);
  });

  it('repairs the five existing all-automotive previews without changing their canonical URLs', async () => {
    for (const city of ['daytona-beach', 'fort-lauderdale', 'jacksonville', 'miami', 'tampa']) {
      const market = city + '-fl';
      const link = 'https://beezio.co/directory/fl/' + city;
      const old = { schema: 1, slug: market, state: 'FL', name: city,
        rows: Array.from({ length: 24 }, (_, i) => [`Automotive listing ${i}`, 'automotive', '']) };
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(old)));
      const response = await townEdge(new Request(link + '?ref=example'), { next });
      const html = await response!.text();
      expect(html).toContain(`rel="canonical" href="${link}"`);
      expect(html).toContain('content="index,follow"');
      expect(html).toContain(' · Restaurants');
      expect(html).toContain(' · Retail');
      expect(html).toContain(' · Things to Do');
      expect(html).not.toContain('Automotive listing 0');
    }
  });

  it('keeps thin towns usable but non-indexable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ ...town, rows: rows.slice(1) })));
    const response = await townEdge(new Request(url), { next });
    expect(response!.status).toBe(200);
    expect(await response!.text()).toContain('content="noindex,follow"');
  });

  it('preserves the previous response on a Storage outage rather than silently adding noindex', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const response = await townEdge(new Request(url), { next });
    expect(response!.status).toBe(200);
    expect(await response!.text()).not.toContain('noindex');
  });

  it('does not touch the private claim route or unrelated town child routes', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect(await townEdge(new Request('https://beezio.co/business/claim?listing=node-1'), { next })).toBeUndefined();
    expect(await townEdge(new Request(url + '/not-an-imported-listing'), { next })).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reads real legacy public category objects before any SEO backfill', async () => {
    const version = 'c'.repeat(24);
    const rowsFromStorage = rows.map(([name, , line1], i) => ({
      id: 'node-' + i, name, address: { line1, city: town.name, region: town.state },
    }));
    vi.stubGlobal('fetch', vi.fn(async (path: string) => {
      if (path.includes('town-seo-')) return Response.json({ statusCode: '404' }, { status: 400 });
      if (path.endsWith('manifest.json')) return Response.json({
        schema_version: 1, version, market: { slug, name: town.name, state: town.state },
        categories: { retail: { pages: [version + '/retail/1.json'] } },
      });
      return Response.json(rowsFromStorage);
    }));
    const response = await townEdge(new Request(url.replace('/fl/', '/FL/') + '/?ref=test'), { next });
    const html = await response!.text();
    expect(html).toContain(`rel="canonical" href="${url}"`);
    expect(html).toContain('content="index,follow"');
    expect(html).toContain('Shop &amp; 14');
  });

  it('sets noindex on confirmed missing towns but not when an old snapshot is incomplete', async () => {
    const version = 'f'.repeat(24);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    expect(await (await townEdge(new Request(url), { next }))!.text()).toContain('noindex,follow');
    vi.stubGlobal('fetch', vi.fn(async (path: string) => {
      if (path.includes('town-seo-')) return new Response(null, { status: 404 });
      if (path.endsWith('manifest.json')) return Response.json({
        schema_version: 1, version, market: { slug, name: town.name, state: town.state },
        categories: { retail: { pages: [version + '/retail/1.json'] } },
      });
      return new Response(null, { status: 503 });
    }));
    expect(await (await townEdge(new Request(url), { next }))!.text()).not.toContain('noindex');
  });

  it('submits only eligible town paths, not unfinished towns or invalid slugs', () => {
    expect(townSitemapUrls({ schema: 1, processed: { [slug]: 1, 'thin-fl': 0, '../test-fl': 1 } })).toEqual([url]);
  });

  it('returns valid sitemap XML with new eligible routes and omits unqualified routes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ schema: 1, processed: {
      [slug]: 1, 'ottumwa-ia': 1, 'thin-fl': 0, 'unfinished-fl': null, 'oxford-nc': 1, 'granville-county-nc': 1,
    } })));
    const response = await sitemapHandler({} as never, {} as never);
    expect(response?.statusCode).toBe(200);
    expect(response?.body).toContain('<loc>https://beezio.co/directory/ia/ottumwa</loc>');
    expect(response?.body).toContain(`<loc>${url}</loc>`);
    expect(response?.body).not.toContain('/directory/fl/thin');
    expect(response?.body).not.toContain('/directory/fl/unfinished');
    expect(response?.body).not.toContain('/directory/nc/oxford');
    expect(response?.body).toContain('/directory/nc/granville-county');
  });
});
