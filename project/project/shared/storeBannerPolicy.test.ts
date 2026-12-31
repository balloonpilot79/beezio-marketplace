import { describe, it, expect } from 'vitest';
import { isCurrentStoreBanner, isCurrentStoreMenuItem } from './storeBannerPolicy';
describe('current store banner artwork', () => {
  it('hides a specific expired promotion without blocking fresh merchant art', () => {
    const base='https://jzciypbdqkuwrepbfipx.supabase.co/storage/v1/object/public/product-images/98de4a11-f43d-4af9-9bf8-5b38f13c5e67/banner/';
    expect(isCurrentStoreBanner(base+'1796092273318-lh5tq.jpg')).toBe(false);
    expect(isCurrentStoreBanner(base+'new-owner-banner.jpg')).toBe(true);
  });
  it('honors an explicit expiration', () => {
    const now=Date.parse('2026-12-30T00:00:00Z');
    expect(isCurrentStoreBanner('/real.png','2026-12-29T23:59:00Z',now)).toBe(false);
    expect(isCurrentStoreBanner('/real.png','2027-01-01T00:00:00Z',now)).toBe(true);
  });
});

it('hides an expired menu special only until its owner updates the description', () => {
  const id='f2829bd2-4051-40f0-985b-542eb8b00688';
  expect(isCurrentStoreMenuItem({id,description:'Deal of the Week. Available 11/21-12/05.'})).toBe(false);
  expect(isCurrentStoreMenuItem({id,description:'New menu description'})).toBe(true);
});
