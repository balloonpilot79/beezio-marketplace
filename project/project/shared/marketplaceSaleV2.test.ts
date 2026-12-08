import { describe, expect, it } from 'vitest';
import { allocateLifetimeReferralRewardsV2, marketplaceAdvertisedItemPriceV2, marketplaceItemFeeCents, priceMarketplaceItemV2 } from './marketplaceSaleV2';

describe('candidate Beezio item pricing', () => {
  it.each([[0, 0], [1, 275], [9999, 275], [10000, 550], [19999, 550], [20000, 825]])(
    'charges %i cents of item price at %i cents of fee',
    (price, fee) => expect(marketplaceItemFeeCents(price)).toBe(fee),
  );
  it('charges a fee per physical unit, not once on the basket subtotal', () => {
    expect(marketplaceItemFeeCents(3000) * 2).toBe(550);
    expect(marketplaceItemFeeCents(6000)).toBe(275);
  });
  it('funds an eligible affiliate from seller proceeds without changing buyer price', () => {
    const direct = priceMarketplaceItemV2({ itemPriceCents: 3000, sellerAffiliateOfferCents: 400 });
    const affiliate = priceMarketplaceItemV2({
      itemPriceCents: 3000,
      sellerAffiliateOfferCents: 400,
      eligibleAffiliateSale: true,
    });
    expect(direct).toMatchObject({ sellerProceedsBeforeOtherAdjustmentsCents: 3000, affiliatePayoutCents: 0 });
    expect(affiliate).toMatchObject({ sellerProceedsBeforeOtherAdjustmentsCents: 2600, affiliatePayoutCents: 400 });
    expect(direct.buyerPriceBeforeProcessingShippingAndTaxCents).toBe(3275);
    expect(affiliate.buyerPriceBeforeProcessingShippingAndTaxCents).toBe(3275);
  });
  it('includes the processing allowance in the displayed price with no separate payment-method fee', () => {
    const rate = { processingAllowanceBasisPoints: 399, processingAllowanceFixedCents: 60 };
    expect(marketplaceAdvertisedItemPriceV2({ ...rate, itemPriceCents: 3000 }))
      .toEqual({ advertisedItemPriceCents: 3474, processingAllowanceCents: 199 });
    expect(marketplaceAdvertisedItemPriceV2({ ...rate, itemPriceCents: 0 }))
      .toEqual({ advertisedItemPriceCents: 0, processingAllowanceCents: 0 });
  });
  it('treats a listed multipack as one unit, not as a discount on separate cart items', () => {
    const onePackPrice = priceMarketplaceItemV2({ itemPriceCents: 3000 });
    expect(onePackPrice.buyerPriceBeforeProcessingShippingAndTaxCents).toBe(3275);
    expect(2 * priceMarketplaceItemV2({ itemPriceCents: 1500 }).buyerPriceBeforeProcessingShippingAndTaxCents).toBe(3550);
  });
  it('rejects negative, unsafe and fractional values and commission over the item price', () => {
    for (const price of [-1, NaN, 1.5, Infinity]) expect(() => marketplaceItemFeeCents(price)).toThrow(RangeError);
    expect(() => priceMarketplaceItemV2({ itemPriceCents: 3000, sellerAffiliateOfferCents: 3001 })).toThrow(RangeError);
  });
  it.each([[true, true, 100, 50, 125], [true, false, 100, 0, 175], [false, true, 0, 50, 225], [false, false, 0, 0, 275]])(
    'pays eligible seller and buyer referrals from one fee (%s, %s)',
    (eligibleSellerReferral, eligibleBuyerReferral, seller, buyer, retained) => {
      expect(allocateLifetimeReferralRewardsV2({ itemPriceCents: 3000, qualifyingPlatformFeeCents: 275, eligibleSellerReferral, eligibleBuyerReferral }))
        .toEqual({ sellerReferralPayoutCents: seller, buyerReferralPayoutCents: buyer, beezioRetainedBeforeCostsCents: retained });
    },
  );
  it.each([[1499, 50, 25, 200], [1500, 100, 50, 125]])(
    'uses the seller’s item price at the $15 cutoff (%i cents)', (itemPriceCents, seller, buyer, retained) => {
      expect(allocateLifetimeReferralRewardsV2({
        itemPriceCents, qualifyingPlatformFeeCents: marketplaceItemFeeCents(itemPriceCents),
        eligibleSellerReferral: true, eligibleBuyerReferral: true,
      })).toEqual({
        sellerReferralPayoutCents: seller, buyerReferralPayoutCents: buyer,
        beezioRetainedBeforeCostsCents: retained,
      });
    },
  );
  it('does not pay referral rewards on a free listing and rejects an underfunded fee', () => {
    const input = { eligibleSellerReferral: true, eligibleBuyerReferral: true };
    expect(allocateLifetimeReferralRewardsV2({ ...input, itemPriceCents: 0, qualifyingPlatformFeeCents: 0 }))
      .toEqual({ sellerReferralPayoutCents: 0, buyerReferralPayoutCents: 0, beezioRetainedBeforeCostsCents: 0 });
    expect(() => allocateLifetimeReferralRewardsV2({ ...input, itemPriceCents: 3000, qualifyingPlatformFeeCents: 100 })).toThrow(RangeError);
  });
});
