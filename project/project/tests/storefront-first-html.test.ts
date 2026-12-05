import { afterEach, expect, it, vi } from 'vitest';
import renderStore from '../netlify/edge-functions/store-search';

afterEach(() => vi.unstubAllGlobals());

it('keeps public storefront identity in initial HTML when the catalog is temporarily unavailable', async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ ok: true, stores: [{
      slug: 'local-ice-cream', name: 'Local Ice Cream', description: 'Shop the local menu.', storePath: '/local-ice-cream',
    }] }))
    .mockRejectedValueOnce(new DOMException('Catalog timeout', 'TimeoutError'));
  vi.stubGlobal('fetch', fetcher);
  const result = await renderStore(new Request('https://beezio.co/local-ice-cream'), {
    next: async () => new Response('<html><head></head><body><div id="root">Loading</div></body></html>', {
      headers: { 'Content-Type': 'text/html' },
    }),
  });
  expect(result?.status).toBe(200);
  const html = await result!.text();
  expect(html).toContain('<h1>Local Ice Cream</h1>');
  expect(html).toContain('Shop the local menu.');
  expect(html).toContain('rel="canonical"');
  expect(html).not.toContain('preparing its collection');
});

it('serves the demo entry without a public storefront lookup', async () => {
  const fetcher = vi.fn();
  const next = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  expect(await renderStore(new Request('https://beezio.co/demo-town/?listing=deal-0'), { next })).toBeUndefined();
  expect(fetcher).not.toHaveBeenCalled();
  expect(next).not.toHaveBeenCalled();
});

it.each(['promote', 'promoters'])('serves /%s as an app route without a storefront lookup', async path => {
  const fetcher = vi.fn();
  const next = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const request = new Request(`https://beezio.co/${path}?town=ottumwa-ia&ref=Bee_123`);
  expect(await renderStore(request, { next })).toBeUndefined();
  expect(fetcher).not.toHaveBeenCalled();
  expect(next).not.toHaveBeenCalled();
});
