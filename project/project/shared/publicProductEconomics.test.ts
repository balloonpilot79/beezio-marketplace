import { describe, expect, it } from 'vitest';
import { hidePublicProductEconomics } from './publicProductEconomics';

describe('public product pricing', () => {
  it('keeps published prices and eligibility while removing internal amounts from products and variants', () => {
    const source = {
      price: 25, calculated_customer_price: 25, affiliate_enabled: true,
      affiliate_payout_amount: 4, seller_amount: 18, commission_rate: 4,
      variants: [{ price: 27, affiliate_payout_amount: 5, seller_payout_amount: 18 }],
    };
    expect(hidePublicProductEconomics(source)).toEqual({
      price: 25, calculated_customer_price: 25, affiliate_enabled: true, variants: [{ price: 27 }],
    });
    expect(source.affiliate_payout_amount).toBe(4);
  });
});
