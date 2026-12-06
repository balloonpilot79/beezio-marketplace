import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  loadRetailFeeWaiverSellerIds, RetailPricingUnavailable,
} from '../../netlify/functions/_lib/retailFeeWaiver';
import { applyStorefrontProductPricing } from '../../shared/productPricing';
import { computeFixedTierPricing } from '../../shared/customerPrice';

const A = 'ed5d483e-b19e-400c-9100-79d427c9bb33';
const B = 'ed5d483e-b19e-400c-9100-79d427c9bb34';

afterEach(() => vi.unstubAllEnvs());

describe('retailer marketplace platform fee waiver', () => {
  it('skips lookup until rollout and then accepts only database-approved seller keys', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ seller_id: B }], error: null });
    vi.stubEnv('BEEZIO_B2B_DEPLOY_ENABLED', 'false');
    expect(await loadRetailFeeWaiverSellerIds({ rpc }, [A])).toEqual(new Set());
    expect(rpc).not.toHaveBeenCalled();

    vi.stubEnv('BEEZIO_B2B_DEPLOY_ENABLED', 'true');
    const result = await loadRetailFeeWaiverSellerIds({ rpc }, [A, A.toUpperCase(), B, 'not a seller']);
    expect(rpc).toHaveBeenCalledWith('retail_fee_waiver_seller_ids', { p_seller_ids: [A, B] });
    expect([...result]).toEqual([B]);
  });

  it('blocks a quote if the live lookup fails instead of accidentally charging a paid merchant', async () => {
    vi.stubEnv('BEEZIO_B2B_DEPLOY_ENABLED', 'true');
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'Database down' } });
    await expect(loadRetailFeeWaiverSellerIds({ rpc }, [A])).rejects.toBeInstanceOf(RetailPricingUnavailable);
    rpc.mockResolvedValue({ data: [{ seller_id: B }], error: null });
    await expect(loadRetailFeeWaiverSellerIds({ rpc }, [A])).rejects.toBeInstanceOf(RetailPricingUnavailable);
  });

  it('waives platform markup but keeps the seller, bounty, referrals, and processing', () => {
    const args = { sellerPayout: 25, affiliatePayout: 5, shippingIncluded: 3 };
    const legacy = computeFixedTierPricing(args);
    const paid = computeFixedTierPricing({ ...args, zeroPlatformFee: true });
    expect(legacy.platformFee).toBe(2);
    expect(paid.platformFee).toBe(0);
    expect(paid.sellerPayout).toBe(25);
    expect(paid.affiliatePayout).toBe(5);
    expect(paid.influencerAllocation).toBe(legacy.influencerAllocation);
    expect(paid.shippingIncluded).toBe(3);
    expect(paid.paypalProcessingAllowance).toBeGreaterThan(0);
    expect(paid.finalAdvertisedPrice).toBeLessThan(legacy.finalAdvertisedPrice);
    const published = { seller_ask: 25, affiliate_payout_amount: 5, shipping_price: 3, calculated_customer_price: legacy.finalAdvertisedPrice };
    expect(applyStorefrontProductPricing(published, { zeroPlatformFee: true }).price).toBe(paid.finalAdvertisedPrice);
    expect(applyStorefrontProductPricing(published).price).toBe(legacy.finalAdvertisedPrice);
    expect(published.calculated_customer_price).toBe(legacy.finalAdvertisedPrice);
  });
});
