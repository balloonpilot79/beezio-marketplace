import { describe, expect, it, vi } from 'vitest';
import { getStaticTownGuide } from './staticTownGuide';

const base = 'https://example.supabase.co/';
const town = 'ottumwa-ia';
const snapshot = { schema_version: 1, market: { slug: town }, town_page: { expired_html: '<!doctype html><title>Ottumwa</title>' } };

describe('static town guide availability', () => {
  it('uses the existing public manifest and generates a same-origin Events link', async () => {
    const signal = new AbortController().signal;
    const fetchManifest = vi.fn().mockResolvedValue(Response.json(snapshot));
    await expect(getStaticTownGuide(base, town, signal, fetchManifest)).resolves.toBe('/towns/ottumwa-ia#events');
    expect(fetchManifest).toHaveBeenCalledExactlyOnceWith(
      'https://example.supabase.co/storage/v1/object/public/directory-public/v1/ottumwa-ia/manifest.json',
      { signal },
    );
  });

  it('keeps the link hidden for old, missing, or mismatched manifests', async () => {
    const signal = new AbortController().signal;
    const responses = [
      Response.json({ ...snapshot, town_page: undefined }),
      Response.json({ ...snapshot, market: { slug: 'marathon-fl' } }),
      Response.json({ ...snapshot, town_page: { expired_html: '' } }),
      new Response(null, { status: 404 }),
    ];
    for (const response of responses) {
      await expect(getStaticTownGuide(base, town, signal, vi.fn().mockResolvedValue(response))).resolves.toBeUndefined();
    }
  });

  it('ignores aborted work and does not fetch unchecked paths', async () => {
    const controller = new AbortController();
    const fetchManifest = vi.fn().mockImplementation(() => {
      controller.abort();
      return Promise.resolve(Response.json(snapshot));
    });
    await expect(getStaticTownGuide(base, '../../manifest.json', controller.signal, fetchManifest)).resolves.toBeUndefined();
    expect(fetchManifest).not.toHaveBeenCalled();
    await expect(getStaticTownGuide(base, town, controller.signal, fetchManifest)).resolves.toBeUndefined();
  });
});
