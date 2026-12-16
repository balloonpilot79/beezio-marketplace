import { afterEach, describe, expect, it, vi } from 'vitest';
import storeSearch from '../netlify/edge-functions/store-search';
import { isValidStoreSlug } from '../src/utils/storeSlug';
import share from '../netlify/edge-functions/classified-share';

const id = '10000000-0000-0000-0000-000000000001';
const path = 'https://beezio.co/real-estate/' + id;
const next = () => Promise.resolve(new Response(
  '<html><head><title>Beezio</title></head><body><div id="root"></div></body></html>',
  { headers: { 'Content-Type': 'text/html' } },
));
afterEach(() => vi.unstubAllGlobals());

describe('classified social link previews', () => {
  it('includes the listing title, location, description, photo and canonical URL', async () => {
    const photo = 'https://img.example.com/cover.jpg';
    const fetch = vi.fn().mockResolvedValue(Response.json({
      kind: 'property', title: 'Farm & Acreage', city: 'Ottumwa', state: 'IA',
      description: 'Tillable ground in Wapello County.', photos: [photo],
    }));
    vi.stubGlobal('fetch', fetch);
    const result = await share(new Request(path + '?source=facebook'), { next });
    expect(result?.status).toBe(200);
    expect(fetch.mock.calls[0][0].pathname).toBe('/.netlify/functions/classified-listing');
    const html = await result?.text();
    expect(html).toContain('Farm &amp; Acreage | Beezio');
    expect(html).toContain('Ottumwa, IA · Tillable ground in Wapello County.');
    expect(html).toContain('property="og:image" content="' + photo + '"');
    expect(html).toContain('rel="canonical" href="' + path + '"');
  });
  it('uses a wordmark rather than the bee when a listing has no photo', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      kind: 'property', title: 'Farm', city: 'Ottumwa', state: 'IA', photos: [],
    })));
    const result = await share(new Request(path), { next });
    expect(await result?.text()).toContain('property="og:image" content="https://beezio.co/share/beezio-local-wordmark-v1.jpg"');
  });
  it('returns a non-indexable 404 for an unavailable or incorrect listing link', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    const result = await share(new Request(path), { next });
    expect(result?.status).toBe(404);
    expect(await result?.text()).toContain('noindex');
  });
});

describe('classified marketplace paths', () => {
  it.each(['real-estate', 'vehicles'])('passes /%s through to the marketplace app', async slug => {
    const next = vi.fn();
    expect(await storeSearch(new Request('https://beezio.co/' + slug), { next })).toBeUndefined();
    expect(next).not.toHaveBeenCalled();
    expect(isValidStoreSlug(slug)).toBe(false);
  });
});
