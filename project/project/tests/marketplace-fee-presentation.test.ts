import { describe, expect, it } from 'vitest';
import { computeFixedTierPricing } from '../shared/customerPrice';
import { getReferrerBonusPerItem } from '../shared/referralBonus';
import { calculatePricing } from '../src/lib/pricing';
import { enforcePayoutMinimum } from '../netlify/functions/_lib/payoutEligibility';
import { paymentProviderLabel } from '../shared/paymentProviderLabel';

describe('marketplace fee presentation', () => {
  it('reproduces the seller and checkout examples from the same inputs', () => {
    const preview = calculatePricing({ sellerDesiredAmount: 25, affiliateRate: 5, affiliateType: 'flat_rate', estimatedTaxRate: 0.07 });
    const checkout = computeFixedTierPricing({ sellerPayout: 25, affiliatePayout: 5, estimatedTaxRate: 0.07 });
    expect(preview).toMatchObject({
      listingPrice: 35.10, estimatedCheckoutTotal: 37.56, taxAmount: 2.46, processingFee: 2.10,
      sellerAmount: 25, affiliateAmount: 5, referralAmount: 1, platformFee: 2,
    });
    expect(preview.listingPrice).toBe(checkout.finalAdvertisedPrice);
    expect(calculatePricing({ sellerDesiredAmount: 25, affiliateRate: 5, estimatedTaxRate: 0 }).listingPrice).toBe(35);
  });
  it('uses the exact per-referrer tier boundaries', () => {
    expect([5, 5.01, 30, 30.01].map(getReferrerBonusPerItem)).toEqual([0.25, 0.50, 0.50, 1]);
  });
  it('enforces the $5 minimum separately for each payout role', () => {
    const entries = [
      { userId: 'first', role: 'SELLER', amount: 4.99 },
      { userId: 'first', role: 'PARTNER', amount: 1 },
      { userId: 'second', role: 'SELLER', amount: 5 },
    ];
    expect(enforcePayoutMinimum(entries)).toEqual([entries[2]]);
  });
  it('labels the stored payment processor without guessing when it was unrecorded', () => {
    expect(paymentProviderLabel(' PAYPAL ')).toBe('PayPal');
    expect(paymentProviderLabel(null)).toBeNull();
  });
});
