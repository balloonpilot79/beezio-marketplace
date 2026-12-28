import { MARKETPLACE_ORDER_PRICING_V4, allocateMarketplaceV4PurchaseReferrals, marketplaceV4MerchandiseSubtotalCents, marketplaceV4ValidatePlatformFeeCents, quoteMarketplaceV4Purchase } from '../../shared/marketplaceOrderV4';
import { allocateLifetimeReferralRewardsV2, priceMarketplaceItemV2 } from '../../shared/marketplaceSaleV2';
import { allocateMarketplacePurchaseReferrals, MARKETPLACE_ORDER_PRICING_V3, marketplacePlatformFeeCents } from '../../shared/marketplaceOrderV3';
import { BUYER_REFERRER_REWARD_USD } from '../../shared/referralBonus';
import { getSmallOrderPlatformReallocation } from '../../shared/referralBonus';
import {
  computeLegacyBeezioPlatformFee,
} from '../../shared/beezioFee';
import {
  isTestItemTitle,
  TEST_ITEM_BEEZIO_FEE,
  TEST_ITEM_INFLUENCER_FEE,
} from '../../shared/testItemPricing';

export type PayeeRole = 'SELLER' | 'PARTNER' | 'INFLUENCER';
export type LedgerStatus = 'PENDING_HOLD' | 'READY_TO_PAY' | 'PAID' | 'ON_HOLD_DISPUTE' | 'CANCELED';
export type PayPalOrderItemForLedger = {
  id?: string | null;
  quantity: number;
  seller_ask_amount: number;
  partner_rate: number;
  computed_listing_price: number;
  supplier_cost_amount?: number;
  seller_markup_amount?: number;
  affiliate_payout_amount?: number;
  shipping_reserve_amount?: number;
  influencer_allocation_amount?: number;
  platform_fee_amount?: number;
  paypal_processing_allowance?: number;
  product_title?: string | null;
  product_id?: string | null;
  variant_id?: string | null;
};

export type BuildPayPalLedgerPlanInput = {
  /** Load from the trusted order snapshot, never from a checkout request. */
  pricingVersion?: 'marketplace-item-v2' | typeof MARKETPLACE_ORDER_PRICING_V3 | typeof MARKETPLACE_ORDER_PRICING_V4;
  /** Mandatory immutable fee on V4 orders. */
  orderV4FeeCents?: number;
  /** From trusted, immutable order terms; never a client amount. */
  orderProcessingAllowanceCents?: number;
  /** Trusted, persisted order fee. Absent only for historical standard orders. */
  orderPlatformFeeCents?: number;
  orderId: string;
  orderNumber?: string | null;
  currency: string;
  providerOrderId: string;
  providerCaptureId: string | null;
  paidAt: string;
  holdReleaseAt: string;
  sellerId: string | null;
  partnerId: string | null;
  sellerInfluencerId?: string | null;
  partnerInfluencerId?: string | null;
  buyerReferrerId?: string | null;
  subtotalListing?: number;
  shippingAmount?: number;
  taxAmount?: number;
  items: PayPalOrderItemForLedger[];
  platformRate?: number;
  platformFeeMin?: number;
  platformFeeCap?: number;
  largeOrderThreshold?: number;
  largeOrderFlatFee?: number;
  paypalPercent?: number;
  paypalFixed?: number;
  paypalFeeAmount?: number | null;
  affiliateSource?: 'beezio' | 'external' | 'seller_self' | null;
};

export type PayeeSnapshotPlan = {
  payeeUserId: string;
  payeeRole: PayeeRole;
  amount: number;
  currency: string;
  status: LedgerStatus;
  holdReleaseAt: string | null;
  providerOrderId: string;
  providerCaptureId: string | null;
  snapshot: Record<string, unknown>;
};

export type MoneyLedgerEntryType =
  | 'seller'
  | 'affiliate'
  | 'influencer'
  | 'beezio'
  | 'tax'
  | 'shipping'
  | 'processor_fee';

export type MoneyLedgerEntryPlan = {
  sourceKey: string;
  orderId: string;
  orderItemId: string | null;
  payeeType: MoneyLedgerEntryType;
  payeeId: string | null;
  currency: string;
  grossAmount: number;
  netAmount: number;
  status: 'held' | 'tracked';
  holdUntil: string | null;
  provider: 'paypal';
  providerOrderId: string;
  providerCaptureId: string | null;
  metadata: Record<string, unknown>;
};

export type AggregateLedgerPlan = {
  orderId: string;
  sellerId: string | null;
  partnerId: string | null;
  influencerId: string | null;
  grossAmount: number;
  sellerEarnings: number;
  partnerEarnings: number;
  influencerEarnings: number;
  beezioFeeGross: number;
  beezioFeeNet: number;
  beezioProfit: number;
  paypalFeeEstimate: number;
  status: LedgerStatus;
  holdReleaseAt: string;
  notes: string;
};

export type PayPalLedgerPlan = {
  aggregate: AggregateLedgerPlan;
  payees: PayeeSnapshotPlan[];
  moneyEntries: MoneyLedgerEntryPlan[];
};

export type PayoutSnapshotLike = {
  accounting_reversed?: boolean;
  payee_user_id?: string | null;
  payee_role?: PayeeRole | null;
  amount?: number | null;
  status?: LedgerStatus | string | null;
  hold_release_at?: string | null;
  paid_at?: string | null;
};

export type PayoutSummary = {
  pending: number;
  onHold: number;
  available: number;
  paid: number;
  nextReleaseAt: string | null;
  total: number;
};

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const sameProfileId = (left: string | null | undefined, right: string | null | undefined) => {
  const normalizedLeft = String(left || '').trim();
  const normalizedRight = String(right || '').trim();
  return Boolean(normalizedLeft && normalizedRight && normalizedLeft === normalizedRight);
};

export function buildPayPalLedgerPlan(input: BuildPayPalLedgerPlanInput): PayPalLedgerPlan {
  const items = Array.isArray(input.items) ? input.items : [];
  const itemV2 = input.pricingVersion === 'marketplace-item-v2';
  const orderV3 = input.pricingVersion === MARKETPLACE_ORDER_PRICING_V3;
  const orderV4 = input.pricingVersion === MARKETPLACE_ORDER_PRICING_V4;
  const orderLevelPricing = orderV3 || orderV4;
  const versionedPricing = itemV2 || orderLevelPricing;
  if (versionedPricing && input.currency.toUpperCase() !== 'USD') throw new RangeError('Marketplace pricing requires USD');
  if (orderLevelPricing && (!input.sellerId || !input.providerCaptureId?.trim() || !items.length || !Number.isSafeInteger(input.orderProcessingAllowanceCents) ||
      Number(input.orderProcessingAllowanceCents) < 0 || !Number.isFinite(input.subtotalListing))) {
    throw new RangeError('Incomplete marketplace order pricing snapshot');
  }
  const externalV2Affiliate = versionedPricing && Boolean(input.partnerId) && input.affiliateSource === 'external' &&
    !sameProfileId(input.sellerId, input.partnerId);
  const sellerInfluencerId = String(input.sellerInfluencerId || '').trim() || null;
  const paypalPercent = Math.max(0, Number(input.paypalPercent ?? 0.0399) || 0.0399);
  const paypalFixed = Math.max(0, Number(input.paypalFixed ?? 0.6) || 0.6);
  let askTotal = 0;
  let shippingReserveTotal = 0;
  let listingSubtotal = 0;
  let partnerTotal = 0;
  const v4Items = orderV4 ? items.map(item => ({askCents:Math.round(Number(item.seller_ask_amount)*100),quantity:Number(item.quantity)})) : [];
  const v4Subtotal = orderV4 ? marketplaceV4MerchandiseSubtotalCents(v4Items) : 0;
  const savedOrderFeeCents = orderV4 ? marketplaceV4ValidatePlatformFeeCents({merchandiseSubtotalCents:v4Subtotal,savedPlatformFeeCents:input.orderV4FeeCents})
    : orderV3 ? marketplacePlatformFeeCents(input.orderPlatformFeeCents) : 0;
  if (orderV4) {
    const exactQuote = quoteMarketplaceV4Purchase({items:v4Items,shippingCents:Math.round(Number(input.shippingAmount || 0)*100),taxCents:Math.round(Number(input.taxAmount || 0)*100)});
    if (exactQuote.processingAllowanceCents !== input.orderProcessingAllowanceCents) throw new RangeError('Invalid V4 frozen processing allowance');
  }
  let platformFeeGrossTotal = savedOrderFeeCents / 100;
  let influencerBonusPoolPerSlot = 0;
  let paypalAllowanceTotal = orderLevelPricing ? Number(input.orderProcessingAllowanceCents) / 100 : 0;
  const buyerReferrerId = input.buyerReferrerId || null;
  const buyerRewardPerItem = BUYER_REFERRER_REWARD_USD;
  const orderRewards = orderV4 ? allocateMarketplaceV4PurchaseReferrals({
    eligiblePaidPurchase: Boolean(input.providerCaptureId), buyerReferrerId, sellerReferrerId:sellerInfluencerId,
    merchandiseSubtotalCents:v4Subtotal,savedPlatformFeeCents:savedOrderFeeCents,
  }) : orderV3 ? allocateMarketplacePurchaseReferrals({
    eligiblePaidPurchase: Boolean(input.providerCaptureId),
    buyerReferrerId,
    sellerReferrerId: sellerInfluencerId,
    platformFeeCents: savedOrderFeeCents,
  }) : null;

  const deliveredSubtotal = round2(items.reduce((total, item) => total + Number(item.computed_listing_price || 0) * Math.max(1, Math.floor(Number(item.quantity || 1))), 0));
  const separateShipping = Number(input.shippingAmount || 0) > 0 &&
    Math.abs(deliveredSubtotal + (orderLevelPricing ? platformFeeGrossTotal + paypalAllowanceTotal : 0) - Number(input.subtotalListing || 0) - Number(input.shippingAmount || 0)) < 0.01;
  const extraShipping = separateShipping ? 0 : Number(input.shippingAmount || 0);
  const lineSnapshots = items.map((item) => {
    const quantity = Math.max(1, Math.floor(Number(item.quantity || 0) || 1));
    const ask = round2(Math.max(0, Number(item.seller_ask_amount || 0)));
    const listingUnit = round2(Math.max(0, Number(item.computed_listing_price || 0) - (separateShipping ? Number(item.shipping_reserve_amount || 0) : 0)));
    const partnerRate = Math.max(0, Number(item.partner_rate || 0));
    const title = String(item.product_title || '').trim();
    const isTestItem = isTestItemTitle(title);
    const shippingReserveUnit = round2(Math.max(0, Number(item.shipping_reserve_amount || 0)));
    const finalAdvertisedUnit = round2(Math.max(0, Number(item.computed_listing_price || 0)));
    const explicitAffiliatePayout = Number(item.affiliate_payout_amount);
    const explicitPlatformFee = Number(item.platform_fee_amount);
    const explicitPayPalAllowance = Number(item.paypal_processing_allowance);
    const explicitInfluencerAllocation = Number(item.influencer_allocation_amount);

    const sellerProductLine = round2(ask * quantity);
    const shippingReserveLine = round2(shippingReserveUnit * quantity);
    if (versionedPricing && (isTestItem || !Number.isFinite(explicitAffiliatePayout) ||
        !Number.isFinite(explicitPlatformFee) || !Number.isFinite(explicitPayPalAllowance) ||
        explicitAffiliatePayout < 0 || explicitPlatformFee < 0 || explicitPayPalAllowance < 0 ||
        ask <= 0 || listingUnit <= 0)) {
      throw new RangeError('V2 pricing requires a complete eligible item snapshot');
    }
    const v2 = itemV2 ? priceMarketplaceItemV2({
      itemPriceCents: Math.round(ask * 100),
      sellerAffiliateOfferCents: Math.round(explicitAffiliatePayout * 100),
      eligibleAffiliateSale: externalV2Affiliate,
    }) : null;
    if (v2 && Math.round(explicitPlatformFee * 100) !== v2.platformFeeCents) {
      throw new RangeError('V2 item platform fee does not match the saved tier');
    }
    if (v2 && Math.round(finalAdvertisedUnit * 100) !==
        v2.buyerPriceBeforeProcessingShippingAndTaxCents + Math.round((shippingReserveUnit + explicitPayPalAllowance) * 100)) {
      throw new RangeError('V2 item total does not match the saved price');
    }
    const v2Rewards = v2 ? allocateLifetimeReferralRewardsV2({
      itemPriceCents: Math.round(ask * 100),
      qualifyingPlatformFeeCents: v2.platformFeeCents,
      eligibleSellerReferral: Boolean(input.sellerId && sellerInfluencerId),
      eligibleBuyerReferral: Boolean(buyerReferrerId),
    }) : null;
    if (orderLevelPricing && (explicitPlatformFee !== 0 || explicitPayPalAllowance !== 0 ||
        explicitAffiliatePayout > ask || Math.round(finalAdvertisedUnit * 100) !== Math.round((ask + shippingReserveUnit) * 100))) {
      throw new RangeError('Order pricing requires merchandise-only unit snapshots');
    }
    const orderAffiliateLine = orderLevelPricing && externalV2Affiliate ? round2(explicitAffiliatePayout * quantity) : 0;
    const sellerLine = round2(sellerProductLine + shippingReserveLine - (v2 ? v2.affiliatePayoutCents / 100 * quantity : orderAffiliateLine));
    const partnerLine = orderLevelPricing ? orderAffiliateLine : v2 ? v2.affiliatePayoutCents / 100 * quantity : round2(
      (Number.isFinite(explicitAffiliatePayout)
        ? Math.max(0, explicitAffiliatePayout)
        : ask * partnerRate) * quantity
    );
    const beezioFeeGrossLine = round2(
      isTestItem
        ? TEST_ITEM_BEEZIO_FEE * quantity
        : (Number.isFinite(explicitPlatformFee)
            ? Math.max(0, explicitPlatformFee) * quantity
            : (computeLegacyBeezioPlatformFee(ask) + getSmallOrderPlatformReallocation(ask)) * quantity)
    );
    const influencerPerSlotLine = orderLevelPricing ? 0 : v2Rewards ? v2Rewards.sellerReferralPayoutCents / 100 * quantity : round2(
      isTestItem
        ? TEST_ITEM_INFLUENCER_FEE * quantity
        : (Number.isFinite(explicitInfluencerAllocation)
            ? Math.max(0, explicitInfluencerAllocation) * quantity / 2
            // Missing snapshots are historical orders, before the micro tier.
            : round2((ask <= 30 ? 0.5 : 1) * quantity))
    );
    const paypalAllowanceLine = round2(
      (Number.isFinite(explicitPayPalAllowance)
        ? Math.max(0, explicitPayPalAllowance)
        : listingUnit * paypalPercent + paypalFixed) * quantity
    );
    askTotal = round2(askTotal + sellerProductLine);
    shippingReserveTotal = round2(shippingReserveTotal + shippingReserveLine);
    listingSubtotal = round2(listingSubtotal + listingUnit * quantity);
    partnerTotal = round2(partnerTotal + partnerLine);
    platformFeeGrossTotal = round2(platformFeeGrossTotal + beezioFeeGrossLine);
    influencerBonusPoolPerSlot = round2(influencerBonusPoolPerSlot + influencerPerSlotLine);
    paypalAllowanceTotal = round2(paypalAllowanceTotal + paypalAllowanceLine);

    return {
      order_item_id: item.id || null,
      product_id: item.product_id || null,
      variant_id: item.variant_id || null,
      product_title: title || null,
      quantity,
      seller_ask_amount: ask,
      supplier_cost_amount: round2(Math.max(0, Number(item.supplier_cost_amount || 0))),
      seller_markup_amount: round2(Math.max(0, Number(item.seller_markup_amount || 0))),
      shipping_reserve_amount: shippingReserveUnit,
      computed_listing_price: listingUnit,
      seller_product_line_total: sellerProductLine,
      shipping_reserve_line_total: shippingReserveLine,
      seller_line_total: sellerLine,
      partner_line_total: partnerLine,
      beezio_fee_gross_line_total: beezioFeeGrossLine,
      buyer_referral_line_total: orderLevelPricing ? 0 : v2Rewards ? v2Rewards.buyerReferralPayoutCents / 100 * quantity : buyerReferrerId && !isTestItem && beezioFeeGrossLine >= buyerRewardPerItem * quantity
        ? round2(buyerRewardPerItem * quantity)
        : 0,
      paypal_processing_allowance_line_total: paypalAllowanceLine,
      influencer_bonus_per_slot_line_total: influencerPerSlotLine,
      influencer_bonus_line_total: versionedPricing ? 0 : round2(influencerPerSlotLine * 2),
    };
  });

  if (orderLevelPricing) {
    listingSubtotal = round2(listingSubtotal + platformFeeGrossTotal + paypalAllowanceTotal);
    if (Math.round(listingSubtotal * 100) !== Math.round(Number(input.subtotalListing) * 100)) {
      throw new RangeError('Order fee, processing and merchandise do not reconcile with the saved subtotal');
    }
  }
  if (!listingSubtotal && Number.isFinite(Number(input.subtotalListing))) {
    listingSubtotal = round2(Number(input.subtotalListing));
  }

  const partnerInfluencerId = versionedPricing ? null : String(input.partnerInfluencerId || '').trim() || null;
  const sellerInfluencerEligible = Boolean(input.sellerId) && Boolean(sellerInfluencerId);
  const partnerInfluencerEligible = Boolean(input.partnerId) && Boolean(partnerInfluencerId);
  const sellerInfluencerTotal = orderRewards ? orderRewards.sellerReferrerCents / 100 : sellerInfluencerEligible ? influencerBonusPoolPerSlot : 0;
  const partnerInfluencerTotal = partnerInfluencerEligible ? influencerBonusPoolPerSlot : 0;
  const buyerReferralTotal = orderRewards ? orderRewards.buyerReferrerCents / 100 : round2(lineSnapshots.reduce((total, line) => total + line.buyer_referral_line_total, 0));
  const businessReferralTotal = round2(sellerInfluencerTotal + partnerInfluencerTotal);
  const influencerTotal = round2(businessReferralTotal + buyerReferralTotal);
  const influencerReserveTotal = versionedPricing ? 0 : round2(influencerBonusPoolPerSlot * 2);
  const unusedInfluencerReserveTotal = round2(Math.max(influencerReserveTotal - businessReferralTotal, 0));
  const hasBothInfluencerSources = sellerInfluencerEligible && partnerInfluencerEligible;
  const selectedInfluencerSource = hasBothInfluencerSources
    ? 'both'
    : sellerInfluencerEligible
      ? 'seller_referral'
      : partnerInfluencerEligible
        ? 'affiliate_referral'
        : 'none';
  const selectedInfluencerId = hasBothInfluencerSources
    ? sellerInfluencerId === partnerInfluencerId
      ? sellerInfluencerId
      : null
    : sellerInfluencerEligible
      ? sellerInfluencerId
      : partnerInfluencerEligible
        ? partnerInfluencerId
        : null;
  const totalCharged = round2(listingSubtotal + Number(input.shippingAmount || 0) + Number(input.taxAmount || 0));
  const hasActualPayPalFee = input.paypalFeeAmount !== null && input.paypalFeeAmount !== undefined;
  const actualPayPalFee = hasActualPayPalFee ? Number(input.paypalFeeAmount) : Number.NaN;
  const paypalFeeEstimate = Number.isFinite(actualPayPalFee) && actualPayPalFee >= 0
    ? round2(actualPayPalFee)
    : round2(totalCharged * paypalPercent + paypalFixed);
  const beezioFeeGrossTotal = round2(platformFeeGrossTotal);
  const beezioFeeNetTotal = round2(beezioFeeGrossTotal - buyerReferralTotal - (versionedPricing ? sellerInfluencerTotal : 0));
  const sellerSelfSale = sameProfileId(input.sellerId, input.partnerId);
  const affiliatePayoutPaidTotal = input.partnerId ? partnerTotal : 0;
  const affiliatePayoutRetainedTotal = input.partnerId ? 0 : partnerTotal;
  const sellerEarningsTotal = round2(askTotal + shippingReserveTotal + extraShipping + (sellerSelfSale ? partnerTotal : 0) - (versionedPricing ? affiliatePayoutPaidTotal : 0));
  const partnerEarningsTotal = sellerSelfSale ? 0 : affiliatePayoutPaidTotal;
  const processorAllowanceRemainder = round2(paypalAllowanceTotal - paypalFeeEstimate);
  const pricingRoundingRemainder = round2(
    listingSubtotal + (separateShipping ? Number(input.shippingAmount || 0) : 0) -
      askTotal -
      shippingReserveTotal -
      (versionedPricing ? 0 : partnerTotal) -
      influencerReserveTotal -
      platformFeeGrossTotal -
      paypalAllowanceTotal
  );
  const beezioProfitTotal = round2(
    beezioFeeNetTotal +
      affiliatePayoutRetainedTotal +
      unusedInfluencerReserveTotal +
      processorAllowanceRemainder +
      pricingRoundingRemainder
  );

  const payees: PayeeSnapshotPlan[] = [];
  const pushPayee = (payeeUserId: string | null, payeeRole: PayeeRole, amount: number) => {
    if (!payeeUserId || amount <= 0) return;
    const payeeBreakdown = {
      seller_amount: round2(askTotal),
      shipping_reserve_amount: round2(shippingReserveTotal),
      seller_payable_amount: sellerEarningsTotal,
      partner_amount: round2(affiliatePayoutPaidTotal),
      affiliate_payout_paid_total: round2(affiliatePayoutPaidTotal),
      affiliate_payout_retained_total: round2(affiliatePayoutRetainedTotal),
      influencer_amount:
        payeeRole === 'INFLUENCER'
          ? round2(amount)
          : payeeRole === 'SELLER'
            ? round2(sellerInfluencerTotal)
            : round2(partnerInfluencerTotal),
      beezio_fee_gross: beezioFeeGrossTotal,
      beezio_fee_net: beezioFeeNetTotal,
      beezio_operating_profit: beezioProfitTotal,
      paypal_fee_estimate: paypalFeeEstimate,
      shipping_amount: round2(Number(input.shippingAmount || 0)),
      tax_amount: round2(Number(input.taxAmount || 0)),
      total_charged: totalCharged,
    };
    payees.push({
      payeeUserId,
      payeeRole,
      amount: round2(amount),
      currency: input.currency,
      status: 'PENDING_HOLD',
      holdReleaseAt: input.holdReleaseAt,
      providerOrderId: input.providerOrderId,
      providerCaptureId: input.providerCaptureId,
      snapshot: {
        order_id: input.orderId,
        order_number: String(input.orderNumber || '').trim() || null,
        provider_order_id: input.providerOrderId,
        provider_capture_id: input.providerCaptureId,
        paid_at: input.paidAt,
        hold_release_at: input.holdReleaseAt,
        payee_user_id: payeeUserId,
        payee_role: payeeRole,
        amount: round2(amount),
        currency: input.currency,
        total_charged: totalCharged,
        subtotal_listing: listingSubtotal,
        shipping_amount: round2(Number(input.shippingAmount || 0)),
        tax_amount: round2(Number(input.taxAmount || 0)),
        beezio_fee_gross_total: beezioFeeGrossTotal,
        beezio_fee_net_total: beezioFeeNetTotal,
        beezio_operating_profit: beezioProfitTotal,
        paypal_fee_estimate: paypalFeeEstimate,
        payee_breakdown: payeeBreakdown,
        influencer_bonus_pool_total: influencerReserveTotal,
        ...(versionedPricing ? { pricing_version: input.pricingVersion } : {}),
        influencer_bonus_paid_total: businessReferralTotal,
        buyer_referral_total: buyerReferralTotal,
        buyer_referrer_id: buyerReferralTotal > 0 ? buyerReferrerId : null,
        influencer_bonus_retained_total: unusedInfluencerReserveTotal,
        affiliate_payout_paid_total: affiliatePayoutPaidTotal,
        affiliate_payout_retained_total: affiliatePayoutRetainedTotal,
        platform_fee_gross_total: platformFeeGrossTotal,
        pricing_rounding_remainder: pricingRoundingRemainder,
        paypal_processing_allowance_total: paypalAllowanceTotal,
        paypal_processing_allowance_remainder: processorAllowanceRemainder,
        selected_influencer_source: selectedInfluencerSource === 'none' ? null : selectedInfluencerSource,
        selected_influencer_id: selectedInfluencerId,
        seller_influencer_id: sellerInfluencerId,
        partner_influencer_id: partnerInfluencerId,
        items: lineSnapshots,
      },
    });
  };

  pushPayee(input.sellerId, 'SELLER', sellerEarningsTotal);
  if (!sellerSelfSale) pushPayee(input.partnerId, 'PARTNER', partnerTotal);

  const influencerAmounts = new Map<string, number>();
  const addInfluencerAmount = (payeeUserId: string | null | undefined, amount: number) => {
    const key = String(payeeUserId || '').trim();
    if (!key || amount <= 0) return;
    influencerAmounts.set(key, round2((influencerAmounts.get(key) || 0) + amount));
  };

  addInfluencerAmount(sellerInfluencerId, sellerInfluencerTotal);
  addInfluencerAmount(partnerInfluencerId, partnerInfluencerTotal);
  addInfluencerAmount(buyerReferrerId, buyerReferralTotal);

  for (const [payeeUserId, amount] of influencerAmounts.entries()) {
    pushPayee(payeeUserId, 'INFLUENCER', amount);
  }

  const moneyEntries: MoneyLedgerEntryPlan[] = [];
  const pushMoneyEntry = (entry: Omit<MoneyLedgerEntryPlan, 'orderId' | 'currency' | 'provider' | 'providerOrderId' | 'providerCaptureId'>) => {
    // A waived order can still owe referrals. Book that subsidy against Beezio,
    // never as a negative seller/affiliate payout or as extra buyer revenue.
    const waivedPlatformSubsidy = orderLevelPricing && savedOrderFeeCents === 0 &&
      entry.payeeType === 'beezio' && entry.netAmount < 0;
    if (entry.grossAmount <= 0 && entry.netAmount <= 0 && !waivedPlatformSubsidy) return;
    if ((entry.payeeType === 'seller' || entry.payeeType === 'affiliate' || entry.payeeType === 'influencer') && !entry.payeeId) return;
    moneyEntries.push({
      ...entry,
      orderId: input.orderId,
      currency: input.currency,
      provider: 'paypal',
      providerOrderId: input.providerOrderId,
      providerCaptureId: input.providerCaptureId,
    });
  };

  for (const [lineIndex, line] of lineSnapshots.entries()) {
    const itemKey = String(line.order_item_id || line.product_id || `line-${moneyEntries.length}`);

    pushMoneyEntry({
      sourceKey: `${input.orderId}:${itemKey}:seller:${input.sellerId || 'none'}`,
      orderItemId: line.order_item_id,
      payeeType: 'seller',
      payeeId: input.sellerId,
      grossAmount: round2(line.seller_line_total + (lineIndex === 0 ? extraShipping : 0)),
      netAmount: round2(line.seller_line_total + (lineIndex === 0 ? extraShipping : 0)),
      status: 'held',
      holdUntil: input.holdReleaseAt,
      metadata: {
        product_id: line.product_id,
        variant_id: line.variant_id,
        product_title: line.product_title,
        quantity: line.quantity,
        seller_ask_amount: line.seller_ask_amount,
        supplier_cost_amount: line.supplier_cost_amount,
        seller_markup_amount: line.seller_markup_amount,
        shipping_reserve_amount: line.shipping_reserve_amount,
      },
    });

    pushMoneyEntry({
      sourceKey: `${input.orderId}:${itemKey}:affiliate:${input.partnerId || 'none'}`,
      orderItemId: line.order_item_id,
      payeeType: 'affiliate',
      payeeId: input.partnerId,
      grossAmount: round2(line.partner_line_total),
      netAmount: round2(line.partner_line_total),
      status: 'held',
      holdUntil: input.holdReleaseAt,
      metadata: {
        product_id: line.product_id,
        variant_id: line.variant_id,
        product_title: line.product_title,
        quantity: line.quantity,
        commission_basis: 'fixed_affiliate_payout_per_completed_sale',
      },
    });

    if (!orderLevelPricing && sellerInfluencerEligible) {
      pushMoneyEntry({
        sourceKey: `${input.orderId}:${itemKey}:seller_influencer:${sellerInfluencerId}`,
        orderItemId: line.order_item_id,
        payeeType: 'influencer',
        payeeId: sellerInfluencerId,
        grossAmount: round2(line.influencer_bonus_per_slot_line_total),
        netAmount: round2(line.influencer_bonus_per_slot_line_total),
        status: 'held',
        holdUntil: input.holdReleaseAt,
        metadata: {
          product_id: line.product_id,
          variant_id: line.variant_id,
          product_title: line.product_title,
          source: 'seller_referral',
        },
      });
    }

    if (partnerInfluencerEligible) {
      pushMoneyEntry({
        sourceKey: `${input.orderId}:${itemKey}:partner_influencer:${partnerInfluencerId}`,
        orderItemId: line.order_item_id,
        payeeType: 'influencer',
        payeeId: partnerInfluencerId,
        grossAmount: round2(line.influencer_bonus_per_slot_line_total),
        netAmount: round2(line.influencer_bonus_per_slot_line_total),
        status: 'held',
        holdUntil: input.holdReleaseAt,
        metadata: {
          product_id: line.product_id,
          variant_id: line.variant_id,
          product_title: line.product_title,
          source: 'affiliate_referral',
        },
      });
    }
    if (buyerReferrerId && line.buyer_referral_line_total > 0) {
      pushMoneyEntry({
        sourceKey: `${input.orderId}:${itemKey}:buyer_referral:${buyerReferrerId}`,
        orderItemId: line.order_item_id,
        payeeType: 'influencer',
        payeeId: buyerReferrerId,
        grossAmount: line.buyer_referral_line_total,
        netAmount: line.buyer_referral_line_total,
        status: 'held',
        holdUntil: input.holdReleaseAt,
        metadata: { source: 'buyer_referral', quantity: line.quantity },
      });
    }
  }

  if (orderLevelPricing) {
    const orderReferrals = [
      { source: 'buyer_referral', id: buyerReferrerId, amount: buyerReferralTotal },
      { source: 'seller_referral', id: sellerInfluencerId, amount: sellerInfluencerTotal },
    ];
    for (const referral of orderReferrals) {
      if (!referral.id || referral.amount <= 0) continue;
      pushMoneyEntry({
        sourceKey: `${input.orderId}:order:${referral.source}:${referral.id}`,
        orderItemId: null,
        payeeType: 'influencer',
        payeeId: referral.id,
        grossAmount: referral.amount,
        netAmount: referral.amount,
        status: 'held',
        holdUntil: input.holdReleaseAt,
        metadata: { source: referral.source, pricing_version: input.pricingVersion },
      });
    }
  }

  pushMoneyEntry({
    sourceKey: `${input.orderId}:order:beezio`,
    orderItemId: null,
    payeeType: 'beezio',
    payeeId: null,
    grossAmount: beezioFeeGrossTotal,
    netAmount: beezioProfitTotal,
    status: 'tracked',
    holdUntil: null,
    metadata: {
      beezio_fee_gross: beezioFeeGrossTotal,
      beezio_fee_net: beezioProfitTotal,
      beezio_profit: beezioProfitTotal,
      beezio_operating_profit: beezioProfitTotal,
      affiliate_payout_paid_total: affiliatePayoutPaidTotal,
      affiliate_payout_retained_total: affiliatePayoutRetainedTotal,
      affiliate_payout_paid_to_seller_total: sellerSelfSale ? partnerTotal : 0,
      affiliate_source: input.affiliateSource || (sellerSelfSale ? 'seller_self' : input.partnerId ? 'external' : 'beezio'),
      platform_fee_gross: platformFeeGrossTotal,
      influencer_bonus_pool_total: influencerReserveTotal,
      influencer_bonus_paid_total: businessReferralTotal,
      buyer_referral_total: buyerReferralTotal,
      influencer_bonus_retained_total: unusedInfluencerReserveTotal,
      pricing_rounding_remainder: pricingRoundingRemainder,
      paypal_fee_estimate: paypalFeeEstimate,
      paypal_processing_allowance_total: paypalAllowanceTotal,
      paypal_processing_allowance_remainder: processorAllowanceRemainder,
    },
  });

  pushMoneyEntry({
    sourceKey: `${input.orderId}:order:tax`,
    orderItemId: null,
    payeeType: 'tax',
    payeeId: null,
    grossAmount: round2(Number(input.taxAmount || 0)),
    netAmount: round2(Number(input.taxAmount || 0)),
    status: 'tracked',
    holdUntil: null,
    metadata: { basis: 'order_tax_amount' },
  });

  pushMoneyEntry({
    sourceKey: `${input.orderId}:order:shipping`,
    orderItemId: null,
    payeeType: 'shipping',
    payeeId: input.sellerId,
    grossAmount: shippingReserveTotal,
    // Shipping is already payable inside SELLER. Keep the reserve as an
    // informational gross amount without booking the same money twice.
    netAmount: 0,
    status: 'tracked',
    holdUntil: null,
    metadata: { basis: 'product_shipping_reserve_baked_into_advertised_price' },
  });

  pushMoneyEntry({
    sourceKey: `${input.orderId}:order:processor_fee`,
    orderItemId: null,
    payeeType: 'processor_fee',
    payeeId: null,
    grossAmount: paypalFeeEstimate,
    netAmount: paypalFeeEstimate,
    status: 'tracked',
    holdUntil: null,
    metadata: {
      processor: 'paypal',
      paypal_percent: paypalPercent,
      paypal_fixed: paypalFixed,
      paypal_processing_allowance_total: paypalAllowanceTotal,
    },
  });

  return {
    aggregate: {
      orderId: input.orderId,
      sellerId: input.sellerId,
      partnerId: input.partnerId,
      influencerId: selectedInfluencerId,
      grossAmount: listingSubtotal,
      sellerEarnings: sellerEarningsTotal,
      partnerEarnings: partnerEarningsTotal,
      influencerEarnings: round2(influencerTotal),
      beezioFeeGross: beezioFeeGrossTotal,
      beezioFeeNet: beezioFeeNetTotal,
      beezioProfit: beezioProfitTotal,
      paypalFeeEstimate,
      status: 'PENDING_HOLD',
      holdReleaseAt: input.holdReleaseAt,
      notes: [
        input.providerCaptureId ? `paypal_capture_id=${input.providerCaptureId}` : null,
        `selected_influencer_source=${selectedInfluencerSource}`,
        `selected_influencer_id=${selectedInfluencerId || 'none'}`,
        `seller_influencer_id=${sellerInfluencerId || 'none'}`,
        `partner_influencer_id=${partnerInfluencerId || 'none'}`,
        `influencer_bonus_pool_total=${influencerReserveTotal.toFixed(2)}`,
        `influencer_bonus_paid_total=${businessReferralTotal.toFixed(2)}`,
        `buyer_referral_total=${buyerReferralTotal.toFixed(2)}`,
        `influencer_bonus_retained_total=${unusedInfluencerReserveTotal.toFixed(2)}`,
        `affiliate_payout_paid_total=${affiliatePayoutPaidTotal.toFixed(2)}`,
        `affiliate_payout_retained_total=${affiliatePayoutRetainedTotal.toFixed(2)}`,
        `affiliate_payout_paid_to_seller_total=${(sellerSelfSale ? partnerTotal : 0).toFixed(2)}`,
        `affiliate_source=${input.affiliateSource || (sellerSelfSale ? 'seller_self' : input.partnerId ? 'external' : 'beezio')}`,
        `pricing_rounding_remainder=${pricingRoundingRemainder.toFixed(2)}`,
        `shipping_reserve_total=${shippingReserveTotal.toFixed(2)}`,
        `paypal_processing_allowance_total=${paypalAllowanceTotal.toFixed(2)}`,
        `paypal_processing_allowance_remainder=${processorAllowanceRemainder.toFixed(2)}`,
      ].filter(Boolean).join(' | '),
    },
    payees,
    moneyEntries,
  };
}

export function summarizePayeeSnapshots(rows: PayoutSnapshotLike[], payeeUserId?: string | null, payeeRole?: PayeeRole | null): PayoutSummary {
  const filtered = (Array.isArray(rows) ? rows : []).filter((row) => {
    const matchesUser = payeeUserId ? String(row?.payee_user_id || '') === payeeUserId : true;
    const matchesRole = payeeRole ? String(row?.payee_role || '') === payeeRole : true;
    return matchesUser && matchesRole;
  });

  let pending = 0;
  let onHold = 0;
  let available = 0;
  let paid = 0;
  let nextReleaseAt: string | null = null;

  for (const row of filtered) {
    if (row.accounting_reversed) continue;
    const amount = round2(Number(row?.amount || 0));
    const status = String(row?.status || '').toUpperCase();

    if (status === 'PENDING_HOLD') {
      pending = round2(pending + amount);
      const holdReleaseAt = String(row?.hold_release_at || '').trim();
      if (holdReleaseAt && (!nextReleaseAt || new Date(holdReleaseAt) < new Date(nextReleaseAt))) {
        nextReleaseAt = holdReleaseAt;
      }
      continue;
    }

    if (status === 'ON_HOLD_DISPUTE') {
      onHold = round2(onHold + amount);
      continue;
    }

    if (status === 'READY_TO_PAY') {
      available = round2(available + amount);
      continue;
    }

    if (status === 'PAID') {
      paid = round2(paid + amount);
    }
  }

  return {
    pending,
    onHold,
    available,
    paid,
    nextReleaseAt,
    total: round2(pending + onHold + available + paid),
  };
}
