/** Candidate marketplace economics. Keep legacy orders on their saved terms.
 * Inputs are integer USD cents from authoritative catalog and attribution records.
 * Shipping, tax and payment processing are calculated outside this module.
 */
const FEE_PER_TIER_CENTS = 275;
const TIER_SIZE_CENTS = 10_000;
export const LOWER_REFERRAL_TIER_LIMIT_CENTS = 1500;
export const LOWER_SELLER_REFERRAL_REWARD_CENTS = 50;
export const LOWER_BUYER_REFERRAL_REWARD_CENTS = 25;
export const SELLER_REFERRAL_REWARD_CENTS = 100;
export const BUYER_REFERRAL_REWARD_CENTS = 50;

function validAmount(value: number, field: string) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError(`Invalid ${field}`);
  return value;
}

export function marketplaceItemFeeCents(itemPriceCents: number) {
  validAmount(itemPriceCents, 'item price');
  return itemPriceCents === 0 ? 0 : (Math.floor(itemPriceCents / TIER_SIZE_CENTS) + 1) * FEE_PER_TIER_CENTS;
}

export function priceMarketplaceItemV2({
  itemPriceCents,
  sellerAffiliateOfferCents = 0,
  eligibleAffiliateSale = false,
}: {
  itemPriceCents: number;
  sellerAffiliateOfferCents?: number;
  eligibleAffiliateSale?: boolean;
}) {
  const platformFeeCents = marketplaceItemFeeCents(itemPriceCents);
  validAmount(sellerAffiliateOfferCents, 'affiliate commission');
  if (sellerAffiliateOfferCents > itemPriceCents) {
    throw new RangeError('Affiliate commission exceeds seller item price');
  }
  const affiliatePayoutCents = eligibleAffiliateSale ? sellerAffiliateOfferCents : 0;
  return {
    buyerPriceBeforeProcessingShippingAndTaxCents: validAmount(itemPriceCents + platformFeeCents, 'buyer price'),
    platformFeeCents,
    affiliatePayoutCents,
    sellerProceedsBeforeOtherAdjustmentsCents: itemPriceCents - affiliatePayoutCents,
  };
}

// Give this function the fee for the qualifying paid sale basis selected by
// the ledger, so this helper never assumes whether quantity earns extra slots.
export function allocateLifetimeReferralRewardsV2({
  itemPriceCents,
  qualifyingPlatformFeeCents,
  eligibleSellerReferral,
  eligibleBuyerReferral,
}: {
  itemPriceCents: number;
  qualifyingPlatformFeeCents: number;
  eligibleSellerReferral: boolean;
  eligibleBuyerReferral: boolean;
}) {
  validAmount(qualifyingPlatformFeeCents, 'qualifying platform fee');
  validAmount(itemPriceCents, 'referral item price');
  const lowerTier = itemPriceCents < LOWER_REFERRAL_TIER_LIMIT_CENTS;
  const eligiblePaidItem = itemPriceCents > 0 && qualifyingPlatformFeeCents > 0;
  const sellerReferralPayoutCents = eligibleSellerReferral && eligiblePaidItem
    ? (lowerTier ? LOWER_SELLER_REFERRAL_REWARD_CENTS : SELLER_REFERRAL_REWARD_CENTS) : 0;
  const buyerReferralPayoutCents = eligibleBuyerReferral && eligiblePaidItem
    ? (lowerTier ? LOWER_BUYER_REFERRAL_REWARD_CENTS : BUYER_REFERRAL_REWARD_CENTS) : 0;
  const beezioRetainedBeforeCostsCents = qualifyingPlatformFeeCents - sellerReferralPayoutCents - buyerReferralPayoutCents;
  if (beezioRetainedBeforeCostsCents < 0) throw new RangeError('Platform fee does not cover approved referral rewards');
  return { sellerReferralPayoutCents, buyerReferralPayoutCents, beezioRetainedBeforeCostsCents };
}

/** Covers a method-independent processing allowance as part of the displayed
 * merchandise price. Actual shipping, taxes and receipts remain separate.
 * Rate and fixed allowance are supplied by an approved pricing configuration.
 */
export function marketplaceAdvertisedItemPriceV2({
  itemPriceCents,
  processingAllowanceBasisPoints,
  processingAllowanceFixedCents,
}: {
  itemPriceCents: number;
  processingAllowanceBasisPoints: number;
  processingAllowanceFixedCents: number;
}) {
  const base = priceMarketplaceItemV2({ itemPriceCents });
  const merchandiseWithFee = base.buyerPriceBeforeProcessingShippingAndTaxCents;
  const basisPoints = validAmount(processingAllowanceBasisPoints, 'processing allowance rate');
  const fixed = validAmount(processingAllowanceFixedCents, 'processing allowance fixed amount');
  if (basisPoints >= 10_000) throw new RangeError('Processing allowance rate must be below 100%');
  if (itemPriceCents === 0) return { advertisedItemPriceCents: 0, processingAllowanceCents: 0 };
  const numerator = validAmount((merchandiseWithFee + fixed) * 10_000, 'processing allowance numerator');
  const advertisedItemPriceCents = Math.ceil(numerator / (10_000 - basisPoints));
  return { advertisedItemPriceCents, processingAllowanceCents: advertisedItemPriceCents - merchandiseWithFee };
}

export const MARKETPLACE_ITEM_PRICING_V2 = 'marketplace-item-v2' as const;
export const MARKETPLACE_ITEM_PRICING_COPY = {
  fee: '$2.75 per item under $100, with another $2.75 at each $100 price tier. Shipping and tax don’t count toward the tier.',
  buyer: 'The displayed item price includes the Beezio fee and an allowance for payment processing. Any shipping and tax are shown before you pay.',
  affiliate: 'An optional affiliate commission comes out of the seller’s proceeds only on a qualifying sale brought in by an affiliate. It doesn’t change the buyer’s price.',
  referral: 'On eligible sales under $15 per item, the seller’s referrer earns 50¢ and the buyer’s referrer earns 25¢. At $15 or more, they earn $1 and 50¢. The tier uses the seller’s item price before fees, shipping, and tax. Beezio pays both rewards from its fee at no extra charge to shoppers.',
} as const;

export function matchesMarketplacePayment(
  expectedTotal: number, expectedCurrency: string,
  providerMoney: { value?: unknown; currency_code?: unknown } | null | undefined,
) {
  const amount = Number(providerMoney?.value);
  return Number.isFinite(expectedTotal) && expectedTotal > 0 && Number.isFinite(amount) &&
    Math.round(expectedTotal * 100) === Math.round(amount * 100) &&
    String(providerMoney?.currency_code || '').toUpperCase() === expectedCurrency.toUpperCase();
}
