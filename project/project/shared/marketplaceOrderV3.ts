/** Backend quote for the approved flat order fee. All amounts are USD cents.
 * This module never mutates an order or a referral record. */
export const MARKETPLACE_ORDER_PRICING_V3 = 'marketplace-order-v3' as const;
export const isMarketplaceOrderPricingV3 = (version: unknown) => version === MARKETPLACE_ORDER_PRICING_V3;
export const PLATFORM_FEE_PER_ORDER_CENTS = 300;
export const BUYER_REFERRAL_PER_ORDER_CENTS = 100;
export const SELLER_REFERRAL_PER_ORDER_CENTS = 50;

// The waiver is all-or-nothing. An absent value preserves historical V3 orders.
export function marketplacePlatformFeeCents(value: unknown = PLATFORM_FEE_PER_ORDER_CENTS) {
  if (value === 0 || value === PLATFORM_FEE_PER_ORDER_CENTS) return value;
  throw new RangeError('Invalid marketplace order platform fee');
}

function amount(value: number, name: string, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum) throw new RangeError(`Invalid ${name}`);
  return value;
}
type Line = { askCents: number; quantity: number; sellerAffiliateCents?: number; affiliateEligible?: boolean };

export function quoteMarketplacePurchase({
  items, processingBasisPoints, processingFixedCents, shippingCents, taxCents, platformFeeCents: requestedFee,
}: {
  items: readonly Line[]; processingBasisPoints: number; processingFixedCents: number;
  shippingCents: number; taxCents: number;
  /** Server-selected pricing only; never pass through buyer input. */
  platformFeeCents?: number;
}) {
  if (!items.length) throw new RangeError('A purchase must have at least one item');
  const itemsSubtotalCents = items.reduce((sum, line) =>
    amount(sum + amount(line.askCents, 'seller ask', 1) * amount(line.quantity, 'quantity', 1), 'merchandise subtotal'), 0);
  const sellerFundedAffiliateCents = items.reduce((sum, line) => {
    const commission = amount(line.sellerAffiliateCents ?? 0, 'unit affiliate commission');
    if (commission > line.askCents) throw new RangeError('Affiliate commission exceeds seller item price');
    return amount(sum + (line.affiliateEligible ? commission * line.quantity : 0), 'affiliate commission total');
  }, 0);
  const rate = amount(processingBasisPoints, 'processing rate');
  if (rate >= 10_000) throw new RangeError('Processing rate must be below 100%');
  const platformFeeCents = marketplacePlatformFeeCents(requestedFee);
  const base = amount(itemsSubtotalCents + platformFeeCents +
    amount(shippingCents, 'shipping') + amount(taxCents, 'tax'), 'order subtotal');
  const numerator = amount((base + amount(processingFixedCents, 'fixed processing amount')) * 10_000, 'processing numerator');
  const totalCents = Math.ceil(numerator / (10_000 - rate));
  return {
    itemsSubtotalCents, shippingCents, taxCents, totalCents,
    platformFeeCents,
    processingAllowanceCents: totalCents - base,
    sellerFundedAffiliateCents,
    sellerProceedsBeforeShippingCents: itemsSubtotalCents - sellerFundedAffiliateCents,
  };
}

/** Run only against trusted, immutable payment and attribution snapshots.
 * Exclude payment attempts, zero-value activity, and externally completed leads. */
export function allocateMarketplacePurchaseReferrals({
  eligiblePaidPurchase, buyerReferrerId, sellerReferrerId, platformFeeCents: savedFee,
}: {
  eligiblePaidPurchase: boolean;
  buyerReferrerId?: string | null; sellerReferrerId?: string | null; platformFeeCents?: number;
}) {
  const buyerReferrerCents = eligiblePaidPurchase && buyerReferrerId?.trim() ? BUYER_REFERRAL_PER_ORDER_CENTS : 0;
  const sellerReferrerCents = eligiblePaidPurchase && sellerReferrerId?.trim() ? SELLER_REFERRAL_PER_ORDER_CENTS : 0;
  return {
    buyerReferrerCents, sellerReferrerCents,
    platformRetainedBeforeCostsCents: eligiblePaidPurchase ? marketplacePlatformFeeCents(savedFee) - buyerReferrerCents - sellerReferrerCents : 0,
  };
}

/** The published single-unit US price includes the ordinary order fee and
 * processing, before delivery and tax. Multiple units still share one fee;
 * any applied waiver is shown by the final server quote, not the listing. */
export function marketplaceV3AdvertisedUnitCents(
  askCents: number, processingBasisPoints: number, processingFixedCents: number,
) {
  return quoteMarketplacePurchase({
    items: [{ askCents, quantity: 1 }],
    processingBasisPoints, processingFixedCents, shippingCents: 0, taxCents: 0,
  }).totalCents;
}
