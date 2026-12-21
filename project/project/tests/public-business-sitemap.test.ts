import { afterEach, describe, expect, it, vi } from 'vitest';
import { handler } from '../netlify/functions/public-business-sitemap';

const market = 'daytona-beach-fl';
const version = '1234567890abcdef12345678';
const old = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const catalog = { schema: 2, states: { FL: 1, IA: 1 } };
const states = { fl: { schema: 2, towns: { [market]: version, 'bad/../path': version, 'no-version-fl': 'invalid' } },
  ia: { schema: 2, towns: { 'ottumwa-ia': old } } };
const page = { schema: 1, slug: market, version, listings: {
  'way-123': ['automotive', 1, true],
  'node-222': ['services', 2, 1],
  'relation-555': ['restaurants', 1, false],
  'node-777': ['other-private', 1, true],
  'node-778': ['lodging', 1, true],
  'node-123456789012345678901': ['services', 1, true],
  'way-900': ['services', 9999, true],
  'malformed-id': ['services', 1, true],
}};
const manifest = { schema_version: 1, version, market: { slug: market } };
const invoke = (town?: string, method = 'GET') => handler({ httpMethod: method,
  queryStringParameters: town === undefined ? null : { town } } as any, {} as any) as Promise<any>;

afterEach(() => vi.unstubAllGlobals());
function source(values = { catalog, page, manifest }) {
  return vi.stubGlobal('fetch', vi.fn(async (target: string) => {
    if (target.endsWith('business-seo-sitemap/manifest.json')) return Response.json(values.catalog);
    if (target.endsWith('/business-seo-sitemap-fl/manifest.json')) return Response.json(states.fl);
    if (target.endsWith('/business-seo-sitemap-ia/manifest.json')) return Response.json(states.ia);
    if (target.endsWith('/business-index.json')) return Response.json(values.page);
    if (target.endsWith(`/${market}/manifest.json`)) return Response.json(values.manifest);
    return new Response(null, { status: 404 });
  }));
}

describe('public business sitemap', () => {
  it('lists one root-scope sitemap per ready town using a catalog and state shards', async () => {
    source(); const res = await invoke();
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<sitemapindex');
    expect(res.body).toContain('https://beezio.co/business-sitemap.xml?town=daytona-beach-fl');
    expect(res.body).toContain('town=ottumwa-ia');
    expect(res.body).not.toContain('no-version');
    expect(res.body).not.toContain('bad');
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it('lists exact clean public URLs for eligible services and automotive listings', async () => {
    source(); const res = await invoke(market);
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<urlset');
    expect(res.body).toContain('https://beezio.co/directory/fl/daytona-beach/node-222');
    expect(res.body).toContain('https://beezio.co/directory/fl/daytona-beach/way-123');
    expect(res.body).not.toMatch(/relation-555|node-777|node-778|node-123456789012345678901|way-900|malformed-id|category=/);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it('assembles a large town from its version-bound index shards', async () => {
    vi.stubGlobal('fetch', vi.fn(async (target: string) => {
      if (target.endsWith('/business-seo-sitemap-fl/manifest.json')) return Response.json(states.fl);
      if (target.endsWith('/business-index.json')) return Response.json({ schema: 2, slug: market, version, buckets: 2, ready: 2 });
      if (target.endsWith('/business-index-0.json')) return Response.json({ ...page, listings: { 'way-123': ['automotive', 1, true] } });
      if (target.endsWith('/business-index-1.json')) return Response.json({ ...page, listings: { 'node-222': ['services', 2, true] } });
      return Response.json(manifest);
    }));
    expect((await invoke(market)).body).toContain('daytona-beach/node-222');
    expect(fetch).toHaveBeenCalledTimes(5);
  });
  it('keeps stale catalog pointers and stale listing data out of Google', async () => {
    source({ catalog, page, manifest: { ...manifest, version: old } });
    expect(await invoke(market)).toMatchObject({ statusCode: 503, headers: { 'Cache-Control': 'no-store' } });
  });
  it('rejects malformed and unknown locations and never guesses shard eligibility', async () => {
    source();
    expect(await invoke('../directory')).toMatchObject({ statusCode: 404 });
    expect(fetch).not.toHaveBeenCalled();
    expect(await invoke('not-published-ia')).toMatchObject({ statusCode: 404 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('supports read-only HEAD and fails closed while the backfill has not published', async () => {
    source(); expect(await invoke(undefined, 'HEAD')).toMatchObject({ statusCode: 200, body: '' });
    expect(await invoke(undefined, 'POST')).toMatchObject({ statusCode: 405 });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    expect(await invoke()).toMatchObject({ statusCode: 503 });
  });
});
