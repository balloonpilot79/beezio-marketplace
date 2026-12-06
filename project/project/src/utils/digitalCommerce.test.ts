import { describe, expect, it } from 'vitest';
import { isDigitalCommercePaused } from '../../shared/digitalCommerce';
import { isProductPublished, isPublicAffiliateProduct, isPublicMarketplaceProduct, isPublicStoreProduct, productAvailabilityNotice } from '../../shared/publicProductVisibility';

const active = { id: 'product', status: 'active', is_active: true, affiliate_enabled: true, is_promotable: true, in_stock: true };
describe('digital commerce pause', () => {
  it('retains publication history and hides digital goods in every public catalog', () => {
    const digital = { ...active, is_digital: true };
    expect(isProductPublished(digital)).toBe(true);
    expect(isDigitalCommercePaused(digital)).toBe(true);
    expect(isPublicStoreProduct(digital)).toBe(false);
    expect(isPublicAffiliateProduct(digital)).toBe(false);
    expect(isPublicMarketplaceProduct(digital)).toBe(false);
    expect(productAvailabilityNotice(digital)).toContain('Digital sales paused');
  });

  it.each([false, null, undefined])('keeps physical and legacy rows visible independent of category labels: %s', flag => {
    const row = { ...active, category: 'Digital Cameras', is_digital: flag };
    expect(isDigitalCommercePaused(row)).toBe(false);
    expect(isPublicStoreProduct(row)).toBe(true);
    expect(isPublicAffiliateProduct(row)).toBe(true);
    expect(isPublicMarketplaceProduct(row)).toBe(true);
  });
});
