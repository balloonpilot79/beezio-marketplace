import { describe, expect, it } from 'vitest';
import { isTownRetailProduct, matchesTownDirectory } from './townDirectory';

describe('town categories', () => {
  it('uses a published business location for regular retail and excludes nearby products and bookings', () => {
    const town = { city: 'Ottumwa', state: 'IA', zip: '52501' };
    const product = {
      storefront_slug: 'local-retail', local_seller_type: 'business',
      business_location: { city: 'Ottumwa', state: 'IA' },
      fulfillment: { kind: 'shipping' as const, region: { city: 'Ottumwa', state: 'IA' } },
    };
    expect(isTownRetailProduct(product, town)).toBe(true);
    expect(isTownRetailProduct({ ...product, business_location: { city: 'Fairfield', state: 'IA' } }, town)).toBe(false);
    expect(isTownRetailProduct({ ...product, local_seller_type: null }, town)).toBe(false);
    expect(isTownRetailProduct({ ...product, stock_quantity: 0 }, town)).toBe(false);
    expect(isTownRetailProduct({ ...product, fulfillment: { kind: 'service', state: 'IA', city: 'Ottumwa', zipCodes: ['52501'] } }, town)).toBe(false);
  });

  it('distinguishes auto work from vehicle sales and matches specific service filters', () => {
    expect(matchesTownDirectory('automotive', 'Car dealerships', null)).toBe(false);
    expect(matchesTownDirectory('automotive', 'Car dealership with tire and oil change services', null)).toBe(true);
    expect(matchesTownDirectory('services', 'Snow and sidewalk clearing', 'snow')).toBe(true);
    expect(matchesTownDirectory('services', 'Tree trimming and removal', 'tree')).toBe(true);
    expect(matchesTownDirectory('services', 'Home cleaning', 'handyman')).toBe(false);
  });
});
