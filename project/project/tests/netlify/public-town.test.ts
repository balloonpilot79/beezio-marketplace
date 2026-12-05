import { afterEach, describe, expect, it, vi } from 'vitest';
import { handler } from '../../netlify/functions/public-town';

const activeHtml = '<!doctype html><title>Active events</title>';
const expiredHtml = '<!doctype html><title>No imported events</title>';
const manifest = (expiresAt: string) => ({
  schema_version: 1,
  market: { slug: 'ottumwa-ia' },
  town_page: { html: activeHtml, expired_html: expiredHtml },
  town_events: { expires_at: expiresAt },
});

const url = '/towns/ottumwa-ia';
const get = (path = url, httpMethod = 'GET', queryStringParameters?: { slug?: string; ref?: string }) =>
  handler({ httpMethod, path, queryStringParameters } as never, {} as never, () => {});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('static town guide hosting', () => {
  it('serves crawlable HTML and caches it only until the event payload expires', async () => {
    vi.setSystemTime(Date.parse('2026-12-05T12:00:00Z'));
    vi.stubEnv('DIRECTORY_SUPABASE_URL', 'https://storage.example.test');
    const fetchSpy = vi.fn().mockResolvedValue(Response.json(manifest('2026-12-05T12:00:37Z')));
    vi.stubGlobal('fetch', fetchSpy);
    const response = await get();
    expect(response?.statusCode).toBe(200);
    expect(response?.body).toBe(activeHtml);
    expect(response?.headers?.['Content-Type']).toBe('text/html; charset=utf-8');
    expect(response?.headers?.['Cache-Control']).toBe('public, max-age=37, must-revalidate');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toBe('https://storage.example.test/storage/v1/object/public/directory-public/v1/ottumwa-ia/manifest.json');
  });

  it('uses pre-rendered no-event HTML after expiration without a second fetch', async () => {
    vi.setSystemTime(Date.parse('2026-12-06T12:00:00Z'));
    vi.stubEnv('DIRECTORY_SUPABASE_URL', 'https://storage.example.test');
    const fetchSpy = vi.fn().mockResolvedValue(Response.json(manifest('2026-12-05T12:00:00Z')));
    vi.stubGlobal('fetch', fetchSpy);
    const response = await get('/.netlify/functions/public-town', 'GET', { slug: 'ottumwa-ia' });
    expect(response?.statusCode).toBe(200);
    expect(response?.body).toBe(expiredHtml);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect((await get(url, 'HEAD'))?.body).toBe('');
  });

  it('forwards only safe referral codes to promoter links without changing the canonical', async () => {
    vi.stubEnv('DIRECTORY_SUPABASE_URL', 'https://storage.example.test');
    const html = '<!doctype html><link rel="canonical" href="https://beezio.co/towns/ottumwa-ia"><a href="/promote?town=ottumwa-ia">Post</a><a href="/promote?town=ottumwa-ia#share">Share</a><a href="/promoters?town=ottumwa-ia#local-referrals">Sign Up</a><a href="/?city=Ottumwa">Home</a>';
    const data = { ...manifest('2099-12-05T12:00:00Z'), town_page: { html, expired_html: html } };
    const fetchSpy = vi.fn().mockImplementation(() => Promise.resolve(Response.json(data)));
    vi.stubGlobal('fetch', fetchSpy);
    const first = await get(url, 'GET', { ref: 'BEE_123' });
    expect(first?.statusCode).toBe(200);
    expect(first?.body).toContain('/promote?town=ottumwa-ia&amp;ref=BEE_123"');
    expect(first?.body).toContain('/promote?town=ottumwa-ia&amp;ref=BEE_123#share"');
    expect(first?.body).toContain('/promoters?town=ottumwa-ia&amp;ref=BEE_123#local-referrals"');
    expect(first?.body).toContain('rel="canonical" href="https://beezio.co/towns/ottumwa-ia"');
    expect(first?.body).toContain('href="/?city=Ottumwa"');
    expect(first?.headers?.['Cache-Control']).toBe('private, no-store');
    expect(first?.headers?.['Netlify-Vary']).toBe('query=ref|slug');

    const invalid = await get(url, 'GET', { ref: 'bad" onmouseover="' });
    expect(invalid?.body).toBe(html);
    const another = await get(url, 'GET', { ref: 'ANOTHER' });
    expect(another?.body).not.toContain('BEE_123');
  });

  it('returns a non-indexable not-found for legacy manifests and rejects invalid paths without fetching', async () => {
    vi.stubEnv('DIRECTORY_SUPABASE_URL', 'https://storage.example.test');
    const fetchSpy = vi.fn().mockResolvedValue(Response.json({ schema_version: 1, market: { slug: 'ottumwa-ia' } }));
    vi.stubGlobal('fetch', fetchSpy);
    const legacy = await get();
    expect(legacy?.statusCode).toBe(404);
    expect(legacy?.headers?.['X-Robots-Tag']).toBe('noindex');
    expect((await get('/towns/../ottumwa-ia'))?.statusCode).toBe(404);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
