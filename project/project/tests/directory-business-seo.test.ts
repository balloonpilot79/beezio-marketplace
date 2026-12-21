import { afterEach, describe, expect, it, vi } from 'vitest';
import townEdge from '../netlify/edge-functions/town-search';
import { businessLocationIndex, businessSearchPage } from '../shared/directoryBusinessSeo';

describe('public business SEO', () => {
  const market = 'daytona-beach-fl';
  const version = 'f'.repeat(24);
  const listing = 'way-10';
  it('discovers only the current safe public location', () => {
    const index = { schema: 1, slug: market, version, listings: { 'way-10': ['services', 2, true] } };
    expect(businessLocationIndex(index, market, version, listing)).toEqual({ category: 'services', page: 2, indexable: true });
    expect(businessLocationIndex(index, market, 'old', listing)).toBeUndefined();
    expect(businessLocationIndex({ ...index, listings: { 'way-10': ['services', 2, 1] } }, market, version, listing)).toEqual({ category: 'services', page: 2, indexable: true });
    expect(businessLocationIndex({ ...index, listings: { 'way-10': ['services', 2, 0] } }, market, version, listing)).toEqual({ category: 'services', page: 2, indexable: false });
    expect(businessLocationIndex(index, market, version, 'way-1')).toBeNull();
  });
  it('uses escaped listing fields and clean canonical with the exact compatibility claim link', () => {
    const page = businessSearchPage(market, listing, { name: 'A & B Pest Control', city: 'Daytona Beach', state: 'FL', address: '12 Main', category: 'services', page: 2, directory: { category: 'Services' }, indexable: true, stable: true });
    expect(page?.content).toContain('A &amp; B Pest Control');
    expect(page?.content).toContain('category=services&amp;page=2');
    expect(page?.canonical).toBe('https://beezio.co/directory/fl/daytona-beach/way-10');
    expect(page?.noindex).toBe(false);
    expect(page?.schema?.['@type']).toBe('LocalBusiness');
    expect(businessSearchPage(market, listing, { name: 'Thin', city: 'Daytona Beach', state: 'FL' })?.noindex).toBe(true);
  });
});

describe('public business lookup directly from the published snapshot', () => {
  const market = 'daytona-beach-fl';
  const version = 'a'.repeat(24);
  const url = 'https://beezio.co/directory/fl/daytona-beach/way-10';
  const next = async () => new Response('<html><head><title>Beezio</title></head><body><div id="root"></div></body></html>', { headers: { 'Content-Type': 'text/html' } });
  const manifest = { schema_version: 1, market: { slug: market, name: 'Daytona Beach', state: 'FL' }, version,
    categories: { services: { pages: [version + '/services/1.json'] } } };
  afterEach(() => vi.unstubAllGlobals());
  it('resolves a sharded index without a nested serverless request and keeps query parameters out of the canonical', async () => {
    const fetchMock = vi.fn(async (target: string) => {
      if (target.endsWith('/manifest.json')) return Response.json(manifest);
      if (target.endsWith('/business-index.json')) return Response.json({ schema: 2, slug: market, version, buckets: 2 });
      if (/business-index-[01]\.json$/.test(target)) return Response.json({ schema: 1, slug: market, version, listings: { 'way-10': ['services', 1, 1] } });
      if (target.endsWith('/services/1.json')) return Response.json([{ id: 'way-10', name: 'Example Services', address: { line1: '12 Main' } }]);
      throw Error('Unexpected request: ' + target);
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await townEdge(new Request(url + '?ref=test'), { next });
    expect(result!.status).toBe(200);
    const html = await result!.text();
    expect(html).toContain('Example Services');
    expect(html).toContain('rel="canonical" href="' + url + '"');
    expect(html).toContain('content="index,follow"');
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls.every(([target]) => target.includes('/storage/v1/object/public/'))).toBe(true);
  });
  it('distinguishes confirmed absence from a temporary storage failure', async () => {
    vi.stubGlobal('fetch', vi.fn(async (target: string) => target.endsWith('/manifest.json')
      ? Response.json(manifest) : Response.json({ schema: 1, slug: market, version, listings: {} })));
    expect((await townEdge(new Request(url), { next }))!.status).toBe(404);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 503 })));
    expect((await townEdge(new Request(url), { next }))!.status).toBe(503);
  });
});
