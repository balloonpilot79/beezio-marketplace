/**
 * Beezio platform economics.
 *
 * The platform fee is Beezio revenue. Influencer/recruiter allocations are
 * baked into the advertised price. When a slot is unused, that reserved
 * amount remains with Beezio and is therefore Beezio profit.
 */
export const DEFAULT_BEEZIO_PLATFORM_RATE = 0;
export const DEFAULT_BEEZIO_UNDER_THRESHOLD_FLAT_FEE = 1.25;
export const DEFAULT_BEEZIO_PERCENT_RATE_THRESHOLD = 50;
export const DEFAULT_BEEZIO_MIN_NET_PROFIT = 1;
export const DEFAULT_BEEZIO_PLATFORM_FEE_MIN = 1.25;
export const DEFAULT_BEEZIO_PLATFORM_FEE_CAP = Number.MAX_SAFE_INTEGER;
export const DEFAULT_BEEZIO_LARGE_ORDER_THRESHOLD = Number.MAX_SAFE_INTEGER;
export const DEFAULT_BEEZIO_LARGE_ORDER_FLAT_FEE = 0;

/** PayPal Payouts API fee currently published for USD domestic payouts. */
export const PAYPAL_PAYOUT_API_FEE_USD = 0.25;

type PlatformFeeOptions = {
  rate?: number;
  underThresholdFlatFee?: number;
  percentRateThreshold?: number;
  minimumNetProfit?: number;
  minimum?: number;
  cap?: number;
  largeOrderThreshold?: number;
  largeOrderFlatFee?: number;
};

const toMoney = (value: number): number =>
  Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

export const MARKETPLACE_PLATFORM_FEE = {
  microAskMax: 4.50,
  percentAskMax: 50,
  rate: 0.05,
  baseFloor: 0.75,
  baseCap: 2.25,
  perItemCharge: 0.25,
  standardTierIncrease: 0.50,
  largeAskIncrement: 25,
} as const;

export function computeFixedBeezioPlatformFee(sellerAsk: number): number {
  const price = Number.isFinite(sellerAsk)
    ? Math.max(0, toMoney(sellerAsk))
    : 0;
  if (price <= 0) return 0;
  const fee = MARKETPLACE_PLATFORM_FEE;
  if (price <= fee.microAskMax) return DEFAULT_BEEZIO_PLATFORM_FEE_MIN;
  const standardTier = price <= fee.percentAskMax;
  const baseFee = standardTier
    ? Math.min(fee.baseCap, Math.max(fee.baseFloor, toMoney(price * fee.rate)))
    : Math.ceil(Math.round(price * 100) / (fee.largeAskIncrement * 100));
  // The buyer-referral reward is paid from this fee.
  return toMoney(Math.max(DEFAULT_BEEZIO_PLATFORM_FEE_MIN, baseFee + fee.perItemCharge) +
    (standardTier ? fee.standardTierIncrease : 0));
}

// Historical order lines without a frozen fee were created under the prior
// schedule. New PayPal orders store the platform fee on each order item.
export function computeLegacyBeezioPlatformFee(sellerAsk: number): number {
  const price = Number.isFinite(sellerAsk) ? Math.max(0, toMoney(sellerAsk)) : 0;
  return price <= 0 ? 0 : Math.max(2.25, Math.ceil(Math.round(price * 100) / 2500));
}

export function computeBeezioPlatformFee(
  sellerAsk: number,
  _options?: PlatformFeeOptions,
): number {
  return computeFixedBeezioPlatformFee(sellerAsk);
}

export function computeBeezioPlatformPoolForPrice(params: {
  finalAdvertisedPrice?: number;
  listingPrice?: number;
  sellerAsk?: number;
  affiliateAmount?: number;
  influencerReserve?: number;
  paypalPercent?: number;
  paypalFixed?: number;
  rate?: number;
  underThresholdFlatFee?: number;
  percentRateThreshold?: number;
  minimumNetProfit?: number;
}): number {
  const price = Number(
    params.sellerAsk ??
    params.finalAdvertisedPrice ??
    params.listingPrice ??
    params.sellerAsk ??
    0
  );
  return computeFixedBeezioPlatformFee(price);
}

/**
 * The PayPal Payouts API currently charges Beezio $0.25 for each USD payout
 * transaction. Recipients do not pay this fee. Beezio must reserve it as an
 * operating expense rather than deducting it from a seller/affiliate/
 * influencer's promised payout.
 */
export function computePayPalPayoutFee(recipientCount: number): number {
  const count = Math.max(0, Math.floor(Number(recipientCount || 0)));
  return toMoney(count * PAYPAL_PAYOUT_API_FEE_USD);
}
