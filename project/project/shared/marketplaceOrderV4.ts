/** Opt-in order-price V4 policy, based on the Dec 27 owner-approved three-tier rates.
 * This module is deliberately not wired to production checkout or catalog writes.
 * The payment server must select the policy and persist the exact fee and totals.
 * All monetary values are integer USD cents.
 */
export const MARKETPLACE_ITEM_PRICING_V4 = 'marketplace-item-v4' as const;
export const isMarketplaceOrderPricingV4 = (version: unknown) => version === MARKETPLACE_ORDER_PRICING_V4;
export const MARKETPLACE_ORDER_PRICING_V4 = 'marketplace-order-v4' as const;
export const MARKETPLACE_V4_PROCESSING_BASIS_POINTS = 399;
export const MARKETPLACE_V4_PROCESSING_FIXED_CENTS = 60;
export const MARKETPLACE_V4_FEE_COPY = 'One Beezio fee per seller checkout, based on the merchandise subtotal before shipping and tax: $0 through $5, $1.50 from $5.01 through $15, and $3 above $15.';
export const MARKETPLACE_V4_REFERRAL_COPY = 'On qualifying paid orders using these terms, a $1.50 Beezio fee funds a 50¢ buyer referral and a 25¢ seller referral; a $3 fee funds a $1 buyer referral and a 50¢ seller referral. Zero-fee orders earn no platform-funded referral reward. Existing order terms and accrued earnings remain unchanged.';

function amount(value: number, label: string, minimum = 0): number {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new RangeError(`Invalid ${label}`);
  }
  return value;
}

/** Once per seller checkout on its merchandise asking subtotal, not each item.
 * Exact thresholds are inclusive. All amounts are cents.
 */
export function marketplaceV4PlatformFeeCents(merchandiseSubtotalCents: number): number {
  const subtotal = amount(merchandiseSubtotalCents, 'merchandise subtotal', 1);
  if (subtotal <= 500) return 0;
  if (subtotal <= 1500) return 150;
  return 300;
}

export type MarketplaceV4Line = Readonly<{
  askCents: number;
  quantity: number;
  sellerAffiliateCents?: number;
  affiliateEligible?: boolean;
}>;

export function marketplaceV4MerchandiseSubtotalCents(items: readonly MarketplaceV4Line[]): number {
  if (!items.length) throw new RangeError('Purchase requires at least one item');
  return items.reduce((sum, line) => amount(
    sum + amount(amount(line.askCents, 'seller ask', 1) * amount(line.quantity, 'quantity', 1), 'line subtotal'),
    'merchandise subtotal'), 0);
}

export function marketplaceV4ExpectedPlatformFeeCents(merchandiseSubtotalCents: number, waived = false): number {
  const fee = marketplaceV4PlatformFeeCents(merchandiseSubtotalCents);
  return waived ? 0 : fee;
}

/** Validate immutable server-saved snapshot. An omitted fee is never inferred.
 * Waiver status must be from trusted snapshot, never from buyer input.
 */
export function marketplaceV4ValidatePlatformFeeCents({
  merchandiseSubtotalCents, savedPlatformFeeCents, waived = false,
}: {
  merchandiseSubtotalCents: number;
  savedPlatformFeeCents: unknown;
  waived?: boolean;
}): number {
  const expected = marketplaceV4ExpectedPlatformFeeCents(merchandiseSubtotalCents, waived);
  if (savedPlatformFeeCents !== expected) throw new RangeError('Invalid frozen marketplace platform fee');
  return expected;
}

/** Seller-funded optional affiliate commissions preserve existing terms.
 * They are not added to what the buyer pays and are never presumed earned.
 */
export function quoteMarketplaceV4Purchase({
  items, shippingCents, taxCents, waived = false,
}: {
  items: readonly MarketplaceV4Line[];
  shippingCents: number;
  taxCents: number;
  /** Trusted server-side waiver only. Never pass buyer input here. */
  waived?: boolean;
}) {
  const itemsSubtotalCents = marketplaceV4MerchandiseSubtotalCents(items);
  const sellerFundedAffiliateCents = items.reduce((sum, line) => {
    const unit = amount(line.sellerAffiliateCents ?? 0, 'unit affiliate commission');
    if (unit > line.askCents) throw new RangeError('Affiliate commission exceeds seller ask');
    return amount(sum + (line.affiliateEligible ? unit * line.quantity : 0), 'affiliate total');
  }, 0);
  shippingCents = amount(shippingCents, 'shipping');
  taxCents = amount(taxCents, 'tax');
  const platformFeeCents = marketplaceV4ExpectedPlatformFeeCents(itemsSubtotalCents, waived);
  const base = amount(itemsSubtotalCents + shippingCents + taxCents + platformFeeCents, 'order subtotal');
  // Gross-up: payer's complete charge covers both the processing percentage
  // (including shipping & tax) and fixed processing allowance exactly once.
  const numerator = amount((base + MARKETPLACE_V4_PROCESSING_FIXED_CENTS) * 10_000, 'gross-up numerator');
  const totalCents = Math.ceil(numerator / (10_000 - MARKETPLACE_V4_PROCESSING_BASIS_POINTS));
  return {
    itemsSubtotalCents,
    shippingCents,
    taxCents,
    platformFeeCents,
    processingAllowanceCents: totalCents - base,
    totalCents,
    sellerFundedAffiliateCents,
    sellerProceedsBeforeShippingCents: itemsSubtotalCents - sellerFundedAffiliateCents,
  };
}

export function marketplaceV4AdvertisedUnitCents(askCents: number): number {
  return quoteMarketplaceV4Purchase({ items: [{ askCents, quantity: 1 }], shippingCents: 0, taxCents: 0 }).totalCents;
}

/** On eligible paid V4 purchases, half the collected platform fee is the
 * maximum combined buyer/seller referral allocation. Fee-free V4 orders earn
 * no new platform-funded rewards; historical V2/V3 snapshots are untouched.
 */
export function allocateMarketplaceV4PurchaseReferrals({
  eligiblePaidPurchase, buyerReferrerId, sellerReferrerId,
  merchandiseSubtotalCents, savedPlatformFeeCents, waived = false,
}: {
  eligiblePaidPurchase: boolean;
  buyerReferrerId?: string | null;
  sellerReferrerId?: string | null;
  merchandiseSubtotalCents: number;
  savedPlatformFeeCents: unknown;
  waived?: boolean;
}) {
  const platformFeeCents = marketplaceV4ValidatePlatformFeeCents({
    merchandiseSubtotalCents, savedPlatformFeeCents, waived,
  });
  const buyerReward = platformFeeCents === 300 ? 100 : platformFeeCents === 150 ? 50 : 0;
  const sellerReward = platformFeeCents === 300 ? 50 : platformFeeCents === 150 ? 25 : 0;
  const buyerReferrerCents = eligiblePaidPurchase && buyerReferrerId?.trim() ? buyerReward : 0;
  const sellerReferrerCents = eligiblePaidPurchase && sellerReferrerId?.trim() ? sellerReward : 0;
  return {
    buyerReferrerCents,
    sellerReferrerCents,
    platformRetainedBeforeCostsCents: eligiblePaidPurchase
      ? platformFeeCents - buyerReferrerCents - sellerReferrerCents : 0,
  };
}

/**
 * Isolated preview of payment-server validation for a future gated V4 checkout.
 * The catalog rows, shipping and tax are trusted server values. Caller-supplied
 * displayed prices and prior review amounts are matched, never trusted. Runtime
 * integration must perform auth/availability/payment checks before using this.
 */
export function previewMarketplaceV4Order({
  lines, shippingCents, taxCents, reviewedTotalCents, reviewedShippingCents,
  reviewedTaxCents, waived = false,
}: {
  lines: readonly (MarketplaceV4Line & {
    sellerId: string;
    displayedUnitCents: unknown;
    publishedUnitWithShippingCents: unknown;
    catalogShippingReserveCents: number;
  })[];
  shippingCents: number;
  taxCents: number;
  reviewedTotalCents?: unknown;
  reviewedShippingCents?: unknown;
  reviewedTaxCents?: unknown;
  waived?: boolean;
}) {
  if (!lines.length || !lines[0].sellerId.trim() ||
      lines.some(line => line.sellerId !== lines[0].sellerId)) {
    throw new RangeError('Checkout must contain exactly one seller');
  }
  for (const line of lines) {
    const beforeShipping = marketplaceV4AdvertisedUnitCents(line.askCents);
    const published = amount(beforeShipping + amount(line.catalogShippingReserveCents, 'catalog shipping'), 'published unit');
    if (line.displayedUnitCents !== beforeShipping || line.publishedUnitWithShippingCents !== published) {
      return { status: 'STALE_PRICE' as const };
    }
  }
  const quote = quoteMarketplaceV4Purchase({items: lines, shippingCents, taxCents, waived});
  if (reviewedTotalCents !== quote.totalCents || reviewedShippingCents !== quote.shippingCents ||
      reviewedTaxCents !== quote.taxCents) {
    return { status: 'REVIEW_MARKETPLACE_TOTAL' as const, quote };
  }
  // Acknowledgement alone is not payment authorization.
  return { status: 'REVIEW_MATCHES' as const, quote };
}
