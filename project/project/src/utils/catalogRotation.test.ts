import { describe, it, expect } from 'vitest';
import { rotateCatalog, catalogRotationSlot, isNewListing, orderDiscoveryProducts, shuffleCatalog } from './catalogRotation';

describe('catalog rotation', () => {
  it('gives all 637 products each front position without losing or duplicating products', () => {
    const rows = Array.from({length: 637}, (_, i) => ({id: `product-${i}`}));
    const front = new Set<string>();
    for (let slot = 0; slot < rows.length; slot++) {
      const rotated = rotateCatalog(rows, slot);
      front.add(rotated[0].id);
      expect(new Set(rotated.map(p => p.id)).size).toBe(rows.length);
    }
    expect(front.size).toBe(rows.length);
  });
  it('is stable regardless of server order and never mutates input', () => {
    const rows = [{id:'c'}, {id:'a'}, {id:'b'}];
    expect(rotateCatalog(rows, 1)).toEqual(rotateCatalog([...rows].reverse(), 1));
    expect(rows[0].id).toBe('c');
    expect(rotateCatalog([], 4)).toEqual([]);
    expect(catalogRotationSlot(60 * 60 * 1000)).toBe(1);
  });
});

const now = Date.parse('2026-11-29T03:00:00Z');
const visit = { now, hour: 0, seed: 42, seen: new Set<string>() };
const products = Array.from({ length: 6 }, (_, id) => ({ id: String(id), seller_id: 'larger-store' }));

describe('discovery placement', () => {
  it('prioritizes the first 48 hours and rejects future or missing timestamps', () => {
    const product = { id: 'recent', created_at: new Date(now - 48 * 60 * 60 * 1000 + 1).toISOString() };
    expect(isNewListing(product, now)).toBe(true);
    expect(isNewListing(product, now + 1)).toBe(false);
    expect(isNewListing(product, now - 49 * 60 * 60 * 1000)).toBe(false);
    expect(isNewListing({ id: 'unknown' }, now)).toBe(false);
  });

  it('rotates the homepage lead and gives every seller a slot before repeating sellers', () => {
    const rows = [...products, { id: 'independent-1', seller_id: 'a-small-store' }, { id: 'independent-2', seller_id: 'z-small-store' }];
    const leads = new Set<string>();
    for (let hour = 0; hour < 3; hour++) {
      const order = orderDiscoveryProducts(rows, { ...visit, hour });
      expect(new Set(order.slice(0, 3).map((product) => product.seller_id)).size).toBe(3);
      expect(new Set(order)).toEqual(new Set(rows));
      leads.add(order[0].seller_id);
    }
    expect(leads.size).toBe(3);
  });

  it('raises fresh and unseen items while leaving space for other products', () => {
    const rows = products.map((product) => product.id === '5'
      ? { ...product, created_at: new Date(now - 1000).toISOString() }
      : product);
    const seen = new Set(['0', '1', '2', '4']);
    const hourly = orderDiscoveryProducts(rows, { ...visit, seen });
    const marketplace = orderDiscoveryProducts(rows, { ...visit, seen }, 'visit');
    expect(hourly.slice(0, 2).map((row) => row.id)).toEqual(['0', '5']);
    expect(marketplace[0].id).toBe('5');
    expect(marketplace.findIndex((row) => row.id === '3')).toBeLessThan(4);
    expect(marketplace).toHaveLength(rows.length);
  });

  it('keeps the same visit stable across input order and shuffles on a new visit', () => {
    const before = orderDiscoveryProducts(products, visit, 'visit');
    expect(orderDiscoveryProducts([...products].reverse(), visit, 'visit')).toEqual(before);
    expect(orderDiscoveryProducts(products, { ...visit, seed: 123456789 }, 'visit')).not.toEqual(before);
    expect(shuffleCatalog([], visit.seed)).toEqual([]);
  });
});
