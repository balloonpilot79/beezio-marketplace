import { afterEach, describe, expect, it, vi } from 'vitest';
import townEdge from '../netlify/edge-functions/town-search';
import { townSitemapUrls } from '../shared/townSeo';

const slug = 'daytona-beach-fl';
const url = 'https://beezio.co/directory/fl/daytona-beach';
const town = { schema: 1, slug, state: 'FL', name: 'Daytona Beach' };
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
    expect(html).not.toContain('ref=example');
  });

  it('keeps thin towns usable but non-indexable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ ...town, rows: rows.slice(1) })));
    const response = await townEdge(new Request(url), { next });
    expect(response!.status).toBe(200);
    expect(await response!.text()).toContain('content="noindex,follow"');
  });

  it('falls back to a noindex shell on snapshot failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const response = await townEdge(new Request(url), { next });
    expect(response!.status).toBe(200);
    expect(await response!.text()).toContain('content="noindex,follow"');
  });

  it('submits only eligible town paths, not unfinished towns or invalid slugs', () => {
    expect(townSitemapUrls({ schema: 1, processed: { [slug]: 1, 'thin-fl': 0, '../test-fl': 1 } })).toEqual([url]);
  });
});
