import { describe, expect, it } from 'vitest';
import { readTownPowerhouseSpotlight, townDirectoryIdentity } from './townPowerhouseSpotlight';

const now = Date.parse('2026-12-06T00:00:00Z');
const id = '10000000-0000-4000-8000-000000000001';
const market = 'ottumwa-ia';
const paid = { schema: 1, market, expires_at: '2026-12-06T04:00:00Z',
  claims: { 'node-11': '/store/example', 'node-12': '//untrusted.test', bad: '/store/another' } };

describe('static town spotlight', () => {
  it('requires a canonical town route and validates provenance without a database', () => {
    expect(townDirectoryIdentity('IA', 'ottumwa')).toEqual({
      path: '/directory/ia/ottumwa', state: 'IA', city: 'Ottumwa', market,
    });
    expect(townDirectoryIdentity('IA', '../other')).toBeUndefined();
    expect(townDirectoryIdentity('99', 'ottumwa')).toBeUndefined();
    expect(readTownPowerhouseSpotlight(paid, 'fairfield-ia', now).claims.size).toBe(0);
  });

  it('renders only fresh valid listings and constrains published URLs and amounts', () => {
    const result = readTownPowerhouseSpotlight({ ...paid,
      products: [{ id, title: 'Product', image_url: 'javascript:alert(1)' }],
      deals: [{ id, title: 'Past deal', expires_at: '2026-12-05T00:00:00Z' }],
      properties: [{ id, title: 'Home', price_cents: 15000000, expires_at: '2026-12-06T02:00:00Z',
        href: 'https://malicious.invalid', image_url: 'https://assets.example.test/one.jpg' }],
    }, market, now);
    expect(result.rows.products).toEqual([{ id, title: 'Product', href: '/product/' + id }]);
    expect(result.rows.deals).toEqual([]);
    expect(result.rows.properties).toEqual([{
      id, title: 'Home', price: 15000000, ends: Date.parse('2026-12-06T02:00:00Z'),
      href: '/real-estate/' + id, image: 'https://assets.example.test/one.jpg',
    }]);
    expect(Object.fromEntries(result.claims)).toEqual({ 'node-11': '/store/example', 'node-12': null });
    const expired = readTownPowerhouseSpotlight({ ...paid, products: [{ id, title: 'Stale' }] }, market, now + 4 * 3600e3);
    expect(expired.rows.products).toEqual([]);
    expect(expired.claims.get('node-11')).toBe('/store/example');
  });
});
