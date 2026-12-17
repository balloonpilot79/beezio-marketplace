import { describe, expect, it } from 'vitest';
import { isShowcaseOnlyProduct, listingModeTags, SHOWCASE_ONLY_TAG } from './productListingMode';
import { isCheckoutProduct, isPublicAffiliateProduct, isPublicMarketplaceProduct, isPublicStoreProduct } from './publicProductVisibility';

const live = { id: 'fixture', is_active: true, status: 'active', stock_quantity: 2, track_inventory: true };

describe('dashboard listing choices and server publication boundaries', () => {
  it('shows the same item in the store but refuses new checkout and promotion in showcase mode', () => {
    const item = { ...live, tags: listingModeTags(['handmade'], true), status: 'store_only', stock_quantity: 0 };
    expect(isShowcaseOnlyProduct(item)).toBe(true);
    expect(isPublicStoreProduct(item)).toBe(true);
    expect(isCheckoutProduct(item)).toBe(false);
    expect(isPublicMarketplaceProduct(item)).toBe(false);
    expect(isPublicAffiliateProduct(item)).toBe(false);
    expect(isPublicStoreProduct({ ...item, is_active: false })).toBe(false);
    expect(isPublicMarketplaceProduct({ ...live, tags: item.tags, affiliate_enabled: true })).toBe(false);
  });

  it.each(['shipping', 'pickup', 'both'])('allows %s with and without affiliate promotion', pickup_mode => {
    const direct = { ...live, pickup_mode, affiliate_enabled: false, is_promotable: false, direct_marketplace_listing: true };
    expect(isCheckoutProduct(direct)).toBe(true);
    expect(isPublicStoreProduct(direct)).toBe(true);
    expect(isPublicMarketplaceProduct(direct)).toBe(true);
    expect(isPublicAffiliateProduct(direct)).toBe(false);
    const promoted = { ...direct, affiliate_enabled: true, is_promotable: true, direct_marketplace_listing: false };
    expect(isPublicMarketplaceProduct(promoted)).toBe(true);
    expect(isPublicAffiliateProduct(promoted)).toBe(true);
  });

  it('preserves legacy store-only purchases and strips only the showcase marker when re-listing', () => {
    const old = { ...live, status: 'store_only', affiliate_enabled: false };
    expect(isCheckoutProduct(old)).toBe(true);
    expect(isPublicMarketplaceProduct(old)).toBe(false);
    expect(listingModeTags([SHOWCASE_ONLY_TAG, 'handmade'], false)).toEqual(['handmade']);
  });
});
