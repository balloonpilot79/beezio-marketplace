import { describe, expect, it } from 'vitest';
import { allocateMarketplacePurchaseReferrals, marketplaceV3AdvertisedUnitCents, quoteMarketplacePurchase } from './marketplaceOrderV3';

const config = { processingBasisPoints: 399, processingFixedCents: 60, shippingCents: 450, taxCents: 200 };
describe('flat-fee marketplace purchase', () => {
  it('charges the fee once for multiple line items and quantities; processing is separate', () => {
    const quote = quoteMarketplacePurchase({
      ...config, items: [{ askCents: 2000, quantity: 3 }, { askCents: 900, quantity: 1 }],
    });
    expect(quote.itemsSubtotalCents).toBe(6900);
    expect(quote.platformFeeCents).toBe(300);
    expect(quote.totalCents).toBe(6900 + 300 + 450 + 200 + quote.processingAllowanceCents);
    expect(quote.processingAllowanceCents).toBeGreaterThan(60);
  });

  it('keeps affiliate commission seller-funded without changing checkout totals', () => {
    const line = { askCents: 2000, quantity: 3, sellerAffiliateCents: 200 };
    const direct = quoteMarketplacePurchase({ ...config, items: [line] });
    const affiliate = quoteMarketplacePurchase({ ...config, items: [{ ...line, affiliateEligible: true }] });
    expect(affiliate.totalCents).toBe(direct.totalCents);
    expect(affiliate.sellerFundedAffiliateCents).toBe(600);
    expect(affiliate.sellerProceedsBeforeShippingCents).toBe(5400);
  });

  it('pays one dollar for a buyer referral and fifty cents for a seller referral only on eligible paid orders', () => {
    const referrers = { buyerReferrerId: 'buyer-ref', sellerReferrerId: 'seller-ref' };
    expect(allocateMarketplacePurchaseReferrals({ ...referrers, eligiblePaidPurchase: true })).toEqual({
      buyerReferrerCents: 100, sellerReferrerCents: 50, platformRetainedBeforeCostsCents: 150,
    });
    expect(allocateMarketplacePurchaseReferrals({ ...referrers, eligiblePaidPurchase: false })).toEqual({
      buyerReferrerCents: 0, sellerReferrerCents: 0, platformRetainedBeforeCostsCents: 0,
    });
    expect(allocateMarketplacePurchaseReferrals({ eligiblePaidPurchase: true }).platformRetainedBeforeCostsCents).toBe(300);
  });

  it('waives Beezio only, recalculates processing, and preserves seller and referral earnings', () => {
    const items = [{ askCents: 2000, quantity: 2, sellerAffiliateCents: 200, affiliateEligible: true }];
    const standard = quoteMarketplacePurchase({ ...config, items });
    const waived = quoteMarketplacePurchase({ ...config, items, platformFeeCents: 0 });
    expect(waived).toMatchObject({ itemsSubtotalCents: 4000, sellerFundedAffiliateCents: 400,
      sellerProceedsBeforeShippingCents: 3600, shippingCents: 450, taxCents: 200, platformFeeCents: 0 });
    expect(waived.totalCents).toBe(4650 + waived.processingAllowanceCents);
    expect(waived.processingAllowanceCents).toBeLessThan(standard.processingAllowanceCents);
    expect(allocateMarketplacePurchaseReferrals({ eligiblePaidPurchase: true, buyerReferrerId: 'b',
      sellerReferrerId: 's', platformFeeCents: 0 })).toEqual({
      buyerReferrerCents: 100, sellerReferrerCents: 50, platformRetainedBeforeCostsCents: -150,
    });
    expect(() => quoteMarketplacePurchase({ ...config, items, platformFeeCents: 1 })).toThrow('platform fee');
  });

  it('fails closed on unsafe inputs and excessive affiliate commissions', () => {
    expect(() => quoteMarketplacePurchase({ ...config, items: [] })).toThrow();
    expect(() => quoteMarketplacePurchase({ ...config, items: [{ askCents: 0, quantity: 1 }] })).toThrow();
    expect(() => quoteMarketplacePurchase({ ...config, items: [{ askCents: 100, quantity: 1, sellerAffiliateCents: 101 }] })).toThrow();
  });
});

it('shows the live pilot single-item checkout price before delivery and tax', () => {
  const askCents = 4540;
  const shown = marketplaceV3AdvertisedUnitCents(askCents, 399, 60);
  expect(shown).toBe(5104);
  expect(shown).toBe(quoteMarketplacePurchase({
    items: [{ askCents, quantity: 1 }], processingBasisPoints: 399,
    processingFixedCents: 60, shippingCents: 0, taxCents: 0,
  }).totalCents);
  expect(quoteMarketplacePurchase({
    items: [{ askCents, quantity: 2 }], processingBasisPoints: 399,
    processingFixedCents: 60, shippingCents: 0, taxCents: 0,
  }).totalCents).toBeLessThan(shown * 2);
});
