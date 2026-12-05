import { afterEach, expect, it, vi } from 'vitest';
import { loadStaticTownUrls } from '../../netlify/functions/_lib/publicTownSitemap';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it('reads one public JSON object and returns deduplicated canonical town URLs', async () => {
  vi.stubEnv('DIRECTORY_SUPABASE_URL', 'https://storage.example.com');
  const fetch = vi.fn().mockResolvedValue(Response.json({schema_version: 1,
    towns: ['sample-town-fl', 'sample-town-fl', 'bad/route-fl', 12, 'another-town-ia']}));
  vi.stubGlobal('fetch', fetch);
  expect(await loadStaticTownUrls()).toEqual(['https://beezio.co/towns/sample-town-fl', 'https://beezio.co/towns/another-town-ia']);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(String(fetch.mock.calls[0][0])).toContain('/storage/v1/object/public/directory-public/v1/sitemap/manifest.json');
});

it('keeps the existing sitemap usable when the town index is absent', async () => {
  vi.stubEnv('DIRECTORY_SUPABASE_URL', 'https://storage.example.com');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', {status: 404})));
  expect(await loadStaticTownUrls()).toEqual([]);
});
