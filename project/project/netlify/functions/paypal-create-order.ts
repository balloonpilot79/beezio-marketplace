import { MARKETPLACE_ORDER_PRICING_V4, MARKETPLACE_ITEM_PRICING_V4, marketplaceV4AdvertisedUnitCents, marketplaceV4ExpectedPlatformFeeCents, marketplaceV4MerchandiseSubtotalCents, quoteMarketplaceV4Purchase } from '../../shared/marketplaceOrderV4';
import { readMarketplaceFeeForNewOrder } from './_lib/marketplaceFeePromotion';
import { MARKETPLACE_ORDER_PRICING_V3, quoteMarketplacePurchase, marketplaceV3AdvertisedUnitCents } from '../../shared/marketplaceOrderV3';
import { MARKETPLACE_ITEM_PRICING_V2, marketplaceAdvertisedItemPriceV2, marketplaceItemFeeCents } from '../../shared/marketplaceSaleV2';
import { resolveLifetimeAffiliate } from './_lib/lifetimeAffiliate';
import { DIGITAL_COMMERCE_ENABLED, DIGITAL_COMMERCE_PAUSED } from '../../shared/digitalCommerce';
import { loadRetailFeeWaiverSellerIds, retailSellerKey } from './_lib/retailFeeWaiver';
import { parseRestaurantWindow } from '../../shared/restaurantWindow';
import { parseServiceAddress, parseServiceDetails, servicePricing, serviceUuid } from '../../shared/serviceBookings';
import { DIGITAL_POLICY_VERSION } from '../../shared/digitalPolicy';
import { extractAuthHeader } from './_lib/auth';
import { loadAmbassadorProfile } from './_lib/ambassador-eligibility';
import { getCartPickupLocation } from '../../shared/vendorPickup';
import { allocateCombinedShipping, applyShippingAllocations, getCombinedShippingPolicy, shippingChannelKey } from '../../shared/combinedShipping';
import { DOLLAR_CHECKOUT_TEST, isDollarCheckoutTest } from '../../shared/dollarCheckoutTest';
import { resolvePlacedStorefrontAffiliate } from './_lib/storefront-affiliate-attribution';
import { isSellerStorefrontSale } from '../../shared/storefrontProductAttribution';
import { isCheckoutProduct } from '../../shared/publicProductVisibility';
import { isPublicTestProduct } from '../../shared/publicProductVisibility';
import type { Handler } from '@netlify/functions';
import { createSupabaseAdmin } from './_lib/supabase';
import { json, assertPost, parseJson } from './_lib/http';
import { round2, toAmountString } from './_lib/money';
import { getPayPalEnv, isPayPalEnabled, paypalRequestId } from './_lib/paypal';
import { getEnvNumber } from './_lib/env';
import { getPaymentProvider } from './_lib/providers';
import { requireAdmin } from './_lib/auth';
import { getCJFreightQuote, getCJInventory, getCJVariantByVid } from './_lib/cj-api';
import { resolveRecruiterInfluencerId } from './_lib/influencer-referrals';
import { validateCjOrderVariant } from './_lib/order-guards';
import { createBeezioOrderNumber } from '../../shared/orderNumber';
import {
  computeBeezioPlatformFee,
  DEFAULT_BEEZIO_LARGE_ORDER_FLAT_FEE,
  DEFAULT_BEEZIO_LARGE_ORDER_THRESHOLD,
  DEFAULT_BEEZIO_PLATFORM_FEE_CAP,
  DEFAULT_BEEZIO_PLATFORM_FEE_MIN,
  DEFAULT_BEEZIO_PLATFORM_RATE,
} from '../../shared/beezioFee';
import {
  isTestItemTitle,
  TEST_ITEM_BEEZIO_FEE,
  TEST_ITEM_INFLUENCER_FEE,
  TEST_ITEM_PRICE,
  TEST_ITEM_PROCESSING_FEE,
} from '../../shared/testItemPricing';
import { getLowPriceFlatFeeTotal, isLowPriceAmount } from '../../shared/lowPriceFeePolicy';
import { computeFixedTierPricing, MARKETPLACE_PROCESSING_RATE, MARKETPLACE_PROCESSING_FIXED_USD } from '../../shared/customerPrice';
import { resolveLocationTaxRate, resolvePaidLocalOfferTax } from './_lib/salesTax';
import { reviewDeliveryWindows } from '../../shared/customerReviewDelivery';

const LOCKED_PLATFORM_RATE = DEFAULT_BEEZIO_PLATFORM_RATE;
const LOCKED_PAYPAL_PERCENT = MARKETPLACE_PROCESSING_RATE;
const LOCKED_PAYPAL_FIXED = MARKETPLACE_PROCESSING_FIXED_USD;
const LOCKED_PAYOUT_BUFFER = 0;
const LOCKED_PLATFORM_FEE_MIN_PER_ITEM = DEFAULT_BEEZIO_PLATFORM_FEE_MIN;
const LOCKED_PLATFORM_FEE_CAP = DEFAULT_BEEZIO_PLATFORM_FEE_CAP;
const LOCKED_LARGE_ORDER_THRESHOLD = DEFAULT_BEEZIO_LARGE_ORDER_THRESHOLD;
const LOCKED_LARGE_ORDER_FEE = DEFAULT_BEEZIO_LARGE_ORDER_FLAT_FEE;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const isUuid = (value: unknown): boolean => UUID_REGEX.test(String(value || '').trim());

const sameProfileId = (left: string | null | undefined, right: string | null | undefined): boolean => {
  const normalizedLeft = String(left || '').trim();
  const normalizedRight = String(right || '').trim();
  return Boolean(normalizedLeft && normalizedRight && normalizedLeft === normalizedRight);
};

const roundRate = (value: number) => Math.round((value + Number.EPSILON) * 1_000_000) / 1_000_000;

const PRODUCT_SELECT_COLUMNS = [
  'id',
  'seller_id',
  'title',
  'name',
  'description',
  'images',
  'primary_image_url',
  'vendor_sku',
  'source_url',
  'affiliate_enabled',
  'marketplace_pricing_version',
  'calculated_customer_price',
  'has_variants',
  'price',
  'seller_ask',
  'seller_amount',
  'seller_ask_price',
  'partner_commission_percent',
  'commission_rate',
  'commission_type',
  'flat_commission_amount',
  'affiliate_commission_rate',
  'affiliate_commission_type',
  'affiliate_commission_value',
  'affiliate_payout_amount',
  'supplier_cost_amount',
  'seller_markup_amount',
  'shipping_reserve_amount',
  'influencer_allocation_amount',
  'paypal_processing_allowance',
  'source_platform',
  'external_id',
  'shipping_cost',
  'shipping_price',
  'shipping_options',
  'base_weight_oz',
  'lineage',
  'dropship_provider',
  'requires_shipping',
  'pickup_mode',
  'restaurant_special',
  'restaurant_window',
  'service_details',
  'vendor_managed_stock',
  'local_listing_city',
  'pickup_state',
  'pickup_zip',
  'is_digital',
  'is_active',
  'tags',
  'status',
  'digital_download_path',
  'digital_download_bucket',
  'track_inventory',
  'inventory_source',
  'in_stock',
  'total_inventory',
  'stock_quantity',
];

const VARIANT_SELECT_COLUMNS = [
  'id',
  'product_id',
  'sku',
  'source',
  'cj_product_id',
  'cj_variant_id',
  'cj_vid',
  'variant_display_sku',
  'searchable_codes',
  'is_orderable',
  'order_reference_type',
  'source_platform',
  'external_product_id',
  'external_variant_id',
  'external_data',
  'weight_oz',
  'inventory',
  'inventory_source',
  'inventory_policy',
  'is_active',
  'image_url',
  'supplier_cost_amount',
  'seller_markup_amount',
  'seller_payout_amount',
  'affiliate_payout_amount',
  'shipping_reserve_amount',
  'calculated_customer_price',
  'cj_freight_method',
  'cj_freight_origin_country',
  'cj_freight_destination_country',
  'cj_freight_quoted_at',
  'cj_price_verified_at',
];

const extractMissingColumnName = (message: string): string | null => {
  const msg = String(message || '');
  const pg = msg.match(/column\s+"([^"]+)"\s+of\s+relation\s+"[^"]+"\s+does\s+not\s+exist/i);
  if (pg?.[1]) return pg[1];
  const pgDot = msg.match(/column\s+([a-z0-9_]+\.[a-z0-9_]+)\s+does\s+not\s+exist/i);
  if (pgDot?.[1]) return pgDot[1].split('.').pop() || pgDot[1];
  const pgrst = msg.match(/Could not find the '([^']+)' column of '[^']+' in the schema cache/i);
  if (pgrst?.[1]) return pgrst[1];
  return null;
};

const resolveAffiliateCommissionRate = (
  product: any,
  sellerAsk: number,
  defaultPartnerPercent: number
): number => {
  const directPayout = product?.affiliate_payout_amount == null ? NaN : Number(product.affiliate_payout_amount);
  if (Number.isFinite(directPayout) && directPayout >= 0 && sellerAsk > 0) {
    return roundRate(directPayout / sellerAsk);
  }
  const zeroCommissionFallbackPercent = 0;
  const pickPositiveNumber = (...values: unknown[]) => {
    for (const value of values) {
      const num = Number(value);
      if (Number.isFinite(num) && num > 0) return num;
    }
    return 0;
  };

  const legacyPercent = Number(product?.partner_commission_percent);
  if (Number.isFinite(legacyPercent) && legacyPercent > 0) {
    return Math.max(0, legacyPercent) / 100;
  }

  let affiliateCommissionType = String(product?.affiliate_commission_type || '').trim().toLowerCase();
  const commissionType = String(product?.commission_type || '').trim().toLowerCase();
  let flatCommissionAmount = Number(product?.flat_commission_amount ?? 0);
  let affiliateCommissionRate = Number(product?.affiliate_commission_rate ?? 0);
  let affiliateCommissionValue = Number(product?.affiliate_commission_value ?? 0);
  let commissionRate = Number(product?.commission_rate ?? 0);

  // Some products were saved with the newer flat-rate fields (`commission_type=flat_rate`,
  // `commission_rate=<dollars>`) but stale affiliate-specific percent fields remained at 10%.
  // For payout math, prefer the flat-dollar configuration in that case.
  if (
    (commissionType === 'flat_rate' || commissionType === 'fixed') &&
    !(flatCommissionAmount > 0) &&
    commissionRate > 0 &&
    affiliateCommissionType !== 'flat' &&
    !(affiliateCommissionValue > 0)
  ) {
    affiliateCommissionType = 'flat';
    flatCommissionAmount = commissionRate;
    affiliateCommissionValue = commissionRate;
    affiliateCommissionRate = commissionRate;
  }

  const hasFlatAmount = Number.isFinite(flatCommissionAmount) && flatCommissionAmount > 0;
  const hasExplicitAffiliateType = affiliateCommissionType === 'flat' || affiliateCommissionType === 'percent';
  const isFlatCommission =
    affiliateCommissionType === 'flat' ||
    (!hasExplicitAffiliateType && (
    commissionType === 'flat_rate' ||
    commissionType === 'fixed' ||
    hasFlatAmount
    ));

  if (isFlatCommission) {
    const flatValue = affiliateCommissionType === 'flat'
      ? pickPositiveNumber(affiliateCommissionValue, affiliateCommissionRate, flatCommissionAmount)
      : pickPositiveNumber(
          flatCommissionAmount,
          !hasExplicitAffiliateType && (commissionType === 'flat_rate' || commissionType === 'fixed')
            ? pickPositiveNumber(affiliateCommissionValue, affiliateCommissionRate, commissionRate)
            : 0
        );
    const normalizedFlatValue = round2(Math.max(0, flatValue));
    if (!(normalizedFlatValue > 0) || !(sellerAsk > 0)) return roundRate(zeroCommissionFallbackPercent);
    return roundRate(normalizedFlatValue / sellerAsk);
  }

  const rawPercent = pickPositiveNumber(
    affiliateCommissionValue,
    affiliateCommissionRate,
    commissionRate,
    defaultPartnerPercent,
    zeroCommissionFallbackPercent * 100
  );
  if (!Number.isFinite(rawPercent) || rawPercent <= 0) return roundRate(zeroCommissionFallbackPercent);
  return roundRate(rawPercent > 1 ? rawPercent / 100 : rawPercent);
};

const fetchProductsByField = async (
  supabaseAdmin: any,
  field: 'id' | 'external_id',
  values: string[]
): Promise<{ rows: any[]; errorMessage: string | null }> => {
  let selected = [...PRODUCT_SELECT_COLUMNS];
  let lastError: any = null;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const { data, error } = await supabaseAdmin
      .from('products')
      .select(selected.join(','))
      .in(field, values);
    if (!error) return { rows: (data as any[]) || [], errorMessage: null };
    lastError = error;
    const missing = extractMissingColumnName(String((error as any)?.message || ''));
    if (missing && missing !== 'tags' && selected.includes(missing)) {
      selected = selected.filter((col) => col !== missing);
      continue;
    }
    break;
  }

  return { rows: [], errorMessage: String((lastError as any)?.message || 'query failed') };
};

const fetchVariantsByField = async (
  supabaseAdmin: any,
  field: 'id' | 'product_id',
  values: string[]
): Promise<{ rows: any[]; errorMessage: string | null }> => {
  let selected = [...VARIANT_SELECT_COLUMNS];
  let lastError: any = null;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    const { data, error } = await supabaseAdmin
      .from('product_variants')
      .select(selected.join(','))
      .in(field, values);
    if (!error) return { rows: (data as any[]) || [], errorMessage: null };
    lastError = error;
    const missing = extractMissingColumnName(String((error as any)?.message || ''));
    if (missing && missing !== 'tags' && selected.includes(missing)) {
      selected = selected.filter((col) => col !== missing);
      continue;
    }
    break;
  }

  return { rows: [], errorMessage: String((lastError as any)?.message || 'query failed') };
};

const resolveProfileId = async (supabaseAdmin: any, rawProfileOrUserId: string | null): Promise<string | null> => {
  const candidate = String(rawProfileOrUserId || '').trim();
  if (!candidate) return null;

  try {
    const byProfileId = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('id', candidate)
      .maybeSingle();
    if (!byProfileId.error && (byProfileId.data as any)?.id) {
      return String((byProfileId.data as any).id).trim();
    }
  } catch {
    // fall through
  }

  try {
    const byUserId = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('user_id', candidate)
      .maybeSingle();
    if (!byUserId.error && (byUserId.data as any)?.id) {
      return String((byUserId.data as any).id).trim();
    }
  } catch {
    // fall through
  }

  return null;
};

const resolveAffiliateProfileId = async (supabaseAdmin: any, rawProfileOrUserId: string | null): Promise<string | null> => {
  const rawToken = String(rawProfileOrUserId || '').trim();
  if (!rawToken) return null;
  const normalizedToken = rawToken.toLowerCase();
  let profileId = await resolveProfileId(supabaseAdmin, rawToken);

  if (!profileId) {
    for (const field of ['referral_code', 'username'] as const) {
      try {
        const { data: profileRow } = await supabaseAdmin
          .from('profiles')
          .select('id')
          .ilike(field, rawToken)
          .maybeSingle();
        profileId = String((profileRow as any)?.id || '').trim() || null;
        if (profileId) break;
      } catch {
        // Older schemas may not contain both public-code columns.
      }
    }
  }

  if (!profileId) {
    try {
      const { data: affiliateSettingsRow } = await supabaseAdmin
        .from('affiliate_store_settings')
        .select('affiliate_id')
        .eq('subdomain', normalizedToken)
        .maybeSingle();
      profileId = String((affiliateSettingsRow as any)?.affiliate_id || '').trim() || null;
    } catch {
      // Continue through remaining compatibility resolvers.
    }
  }

  if (!profileId) {
    try {
      const { data: storefrontRow } = await supabaseAdmin
        .from('storefronts')
        .select('owner_id')
        .eq('slug', normalizedToken)
        .eq('is_active', true)
        .maybeSingle();
      profileId = String((storefrontRow as any)?.owner_id || '').trim() || null;
    } catch {
      // Continue through link-code compatibility resolver.
    }
  }

  if (!profileId) {
    for (const field of ['link_code', 'referral_code'] as const) {
      try {
        const { data: linkRow } = await supabaseAdmin
          .from('affiliate_links')
          .select('affiliate_id,is_active')
          .eq(field, rawToken)
          .maybeSingle();
        if ((linkRow as any)?.is_active !== false) {
          profileId = String((linkRow as any)?.affiliate_id || '').trim() || null;
        }
        if (profileId) break;
      } catch {
        // Older schemas may not contain both code columns.
      }
    }
  }

  if (!profileId) return null;

  try {
    const [{ data: profileRow }, { data: affiliateSettingsRow }, { data: selectedProduct }] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('id, user_id, role, primary_role')
        .eq('id', profileId)
        .maybeSingle(),
      supabaseAdmin
        .from('affiliate_store_settings')
        .select('affiliate_id')
        .eq('affiliate_id', profileId)
        .maybeSingle(),
      supabaseAdmin
        .from('affiliate_products')
        .select('id')
        .eq('affiliate_id', profileId)
        .limit(1)
        .maybeSingle(),
    ]);

    const role = String((profileRow as any)?.role || '').trim().toLowerCase();
    const primaryRole = String((profileRow as any)?.primary_role || '').trim().toLowerCase();
    const hasAffiliateRole =
      role === 'affiliate' ||
      role === 'partner' ||
      role === 'seller' ||
      primaryRole === 'affiliate' ||
      primaryRole === 'partner' ||
      primaryRole === 'seller';

    let hasActiveAffiliateRole = false;
    try {
      const roleUserIds = Array.from(new Set([
        profileId,
        String((profileRow as any)?.user_id || '').trim(),
      ].filter(Boolean)));
      const { data: activeRole } = await supabaseAdmin
        .from('user_roles')
        .select('user_id')
        .in('user_id', roleUserIds)
        .in('role', ['affiliate', 'partner'])
        .eq('is_active', true)
        .limit(1)
        .maybeSingle();
      hasActiveAffiliateRole = Boolean((activeRole as any)?.user_id);
    } catch {
      // Older schemas may not have the multi-role table.
    }

    if (
      hasAffiliateRole ||
      String((affiliateSettingsRow as any)?.affiliate_id || '').trim() ||
      String((selectedProduct as any)?.id || '').trim() ||
      hasActiveAffiliateRole
    ) {
      return profileId;
    }
  } catch {
    return null;
  }

  return null;
};

const normalizeProductToken = (value: unknown): string =>
  String(value || '')
    .trim()
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2212]/g, '-');

const normalizeCountryCode = (value: unknown): string => {
  const raw = String(value || '').trim();
  if (/^[a-z]{2}$/i.test(raw)) return raw.toUpperCase();
  const normalized = raw.toLowerCase().replace(/[^a-z]/g, '');
  const aliases: Record<string, string> = {
    unitedstates: 'US', usa: 'US', unitedstatesofamerica: 'US',
    canada: 'CA', mexico: 'MX', unitedkingdom: 'GB', greatbritain: 'GB',
    australia: 'AU', newzealand: 'NZ', germany: 'DE', france: 'FR',
    spain: 'ES', italy: 'IT', ireland: 'IE', netherlands: 'NL', belgium: 'BE',
  };
  return aliases[normalized] || '';
};

const isCJProduct = (product: any, variant?: any): boolean => {
  const markers = [
    variant?.source,
    variant?.source_platform,
    variant?.inventory_source,
    product?.source_platform,
    product?.inventory_source,
    product?.dropship_provider,
    product?.lineage,
  ]
    .map((value) => String(value || '').trim().toLowerCase())
    .filter(Boolean);
  return markers.some((value) => value === 'cj' || value === 'supplyline plus' || value === 'supplyline_plus');
};

type CartLineItem = {
  product_id: string;
  variant_id?: string | null;
  affiliate_id?: string | null;
  storefront_scope?: string | null;
  qty: number;
  unit_price: number; // seller ask
  displayed_unit_price?: number; // checked against trusted quote, never used to set price
};

type CreateOrderBody = {
  payment_method?: 'paypal' | 'card';
  digital_policy_version?: string;
  cart: {
    line_items: CartLineItem[];
    reviewed_order_total?: number;
    shipping_amount: number;
    tax_amount: number;
    currency: string;
  };
  context: {
    seller_id: string;
    buyer_id?: string | null;
    affiliate_id?: string | null;
    referrer_id?: string | null;
    affiliate_link_code?: string | null;
    storefront_id?: string | null;
    store_id?: string | null;
    source?: string | null;
    campaign?: string | null;
    seller_self_sale?: boolean;
  };
  customer?: {
    email?: string;
    name?: string;
    country?: string;
  };
  shipping_info?: {
    firstName?: string;
    lastName?: string;
    address?: string;
    address2?: string;
    city?: string;
    state?: string;
    zip?: string;
    country?: string;
    phone?: string;
    email?: string;
    name?: string;
  };
  success_url?: string;
  cancel_url?: string;
};

const resolveOwnedStorefrontRecord = async (
  supabaseAdmin: any,
  ownerProfileId: string | null,
  type: 'seller' | 'affiliate'
): Promise<{ storefrontId: string | null; storefrontProfileId: string | null; source: string | null }> => {
  const ownerId = String(ownerProfileId || '').trim();
  if (!ownerId) return { storefrontId: null, storefrontProfileId: null, source: null };

  try {
    const { data: storefrontRow } = await supabaseAdmin
      .from('storefronts')
      .select('id, owner_id, type')
      .eq('owner_id', ownerId)
      .eq('type', type)
      .maybeSingle();

    const storefrontId = String((storefrontRow as any)?.id || '').trim();
    const storefrontProfileId = String((storefrontRow as any)?.owner_id || ownerId).trim();
    if (storefrontId) {
      return {
        storefrontId,
        storefrontProfileId,
        source: type === 'affiliate' ? 'affiliate_storefront' : 'seller_storefront',
      };
    }
  } catch {
    // fall through
  }

  return {
    storefrontId: null,
    storefrontProfileId: ownerId,
    source: type === 'affiliate' ? 'affiliate_storefront' : 'seller_storefront',
  };
};

const resolveStorefrontContext = async (
  supabaseAdmin: any,
  rawStorefrontId: string | null,
  orderSource: string | null
): Promise<{ storefrontId: string | null; storefrontProfileId: string | null; source: string | null }> => {
  const candidate = String(rawStorefrontId || '').trim();
  const normalizedSource = String(orderSource || '').trim().toLowerCase();
  if (!candidate) return { storefrontId: null, storefrontProfileId: null, source: normalizedSource || null };

  if (isUuid(candidate)) {
    try {
      const { data: storefrontRow } = await supabaseAdmin
        .from('storefronts')
        .select('id, owner_id, type')
        .eq('id', candidate)
        .maybeSingle();
      const storefrontId = String((storefrontRow as any)?.id || '').trim();
      const ownerId = String((storefrontRow as any)?.owner_id || '').trim();
      const storefrontType = String((storefrontRow as any)?.type || '').trim().toLowerCase();
      if (storefrontId) {
        return {
          storefrontId,
          storefrontProfileId: ownerId || null,
          source:
            storefrontType === 'affiliate'
              ? 'affiliate_storefront'
              : storefrontType === 'seller'
              ? 'seller_storefront'
              : normalizedSource || null,
        };
      }
    } catch {
      // fall through
    }
  }

  const resolveSellerStorefront = async () => {
    const directProfileId = await resolveProfileId(supabaseAdmin, candidate);
    if (directProfileId) {
      return resolveOwnedStorefrontRecord(supabaseAdmin, directProfileId, 'seller');
    }

    const { data: storeRow } = await supabaseAdmin
      .from('store_settings')
      .select('seller_id')
      .eq('subdomain', candidate.toLowerCase())
      .maybeSingle();
    const sellerId = String((storeRow as any)?.seller_id || '').trim();
    if (sellerId) return resolveOwnedStorefrontRecord(supabaseAdmin, sellerId, 'seller');

    const { data: profileRow } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('subdomain', candidate.toLowerCase())
      .maybeSingle();
    const profileId = String((profileRow as any)?.id || '').trim();
    if (profileId) return resolveOwnedStorefrontRecord(supabaseAdmin, profileId, 'seller');
    return { storefrontId: null, storefrontProfileId: null, source: null };
  };

  const resolveAffiliateStorefront = async () => {
    const directAffiliateId = await resolveAffiliateProfileId(supabaseAdmin, candidate);
    if (directAffiliateId) {
      return resolveOwnedStorefrontRecord(supabaseAdmin, directAffiliateId, 'affiliate');
    }

    const { data: affiliateRow } = await supabaseAdmin
      .from('affiliate_store_settings')
      .select('affiliate_id')
      .eq('subdomain', candidate.toLowerCase())
      .maybeSingle();
    const affiliateId = String((affiliateRow as any)?.affiliate_id || '').trim();
    if (affiliateId) return resolveOwnedStorefrontRecord(supabaseAdmin, affiliateId, 'affiliate');

    return { storefrontId: null, storefrontProfileId: null, source: null };
  };

  if (normalizedSource === 'seller_storefront') return resolveSellerStorefront();
  if (normalizedSource === 'affiliate_storefront') return resolveAffiliateStorefront();

  const affiliateContext = await resolveAffiliateStorefront();
  if (affiliateContext.storefrontProfileId) return affiliateContext;

  const sellerContext = await resolveSellerStorefront();
  if (sellerContext.storefrontProfileId) return sellerContext;

  return { storefrontId: null, storefrontProfileId: null, source: normalizedSource || null };
};

export const handler: Handler = async (event) => {
  try {
    assertPost(event.httpMethod);
    if (!isPayPalEnabled()) return json(503, { error: 'Payments are temporarily unavailable.', code: 'PAYMENTS_PAUSED' });

    // Explicit config check (avoids generic 500s when env vars are missing).
    const paypalEnv = await getPayPalEnv();
    const clientId = paypalEnv === 'live'
      ? String(process.env.PAYPAL_LIVE_CLIENT_ID || process.env.PAYPAL_CLIENT_ID || '').trim()
      : String(process.env.PAYPAL_SANDBOX_CLIENT_ID || process.env.PAYPAL_CLIENT_ID || '').trim();
    const clientSecret = paypalEnv === 'live'
      ? String(process.env.PAYPAL_LIVE_CLIENT_SECRET || process.env.PAYPAL_CLIENT_SECRET || '').trim()
      : String(process.env.PAYPAL_SANDBOX_CLIENT_SECRET || process.env.PAYPAL_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      return json(503, { error: 'PayPal is not configured.', code: 'PAYPAL_NOT_CONFIGURED' });
    }

    const body = parseJson<CreateOrderBody>(event.body);

    // Fee policy lock: client-side fee overrides are forbidden for non-admin callers.
    // If override-like fields are present, require admin auth and reject otherwise.
    const overrideKeys = [
      'beezio_rate',
      'platform_rate',
      'influencer_rate',
      'paypal_pct',
      'paypal_fixed',
      'payout_buffer',
      'partner_rate',
      'fee_overrides',
      'pricing_overrides',
      'admin_overrides',
    ];
    const hasOverridePayload = overrideKeys.some((k) => Object.prototype.hasOwnProperty.call(body || {}, k))
      || overrideKeys.some((k) => Object.prototype.hasOwnProperty.call((body as any)?.context || {}, k));
    if (hasOverridePayload) {
      try {
        await requireAdmin(event as any);
      } catch {
        return json(403, {
          error: 'Fee overrides are admin-only.',
          code: 'FEE_OVERRIDE_FORBIDDEN',
        });
      }
    }

    const currency = String(body?.cart?.currency || 'USD').toUpperCase();

    const lineItems = Array.isArray(body?.cart?.line_items) ? body.cart.line_items : [];
    const requestedSellerId = String(body?.context?.seller_id || '').trim();
    const requestedBuyerId = body?.context?.buyer_id ? String(body.context.buyer_id).trim() : null;
    const requestedPartnerId = body?.context?.affiliate_id ? String(body.context.affiliate_id).trim() : null;
    const explicitReferrerId = body?.context?.referrer_id ? String(body.context.referrer_id).trim() : null;
    const storefrontId = body?.context?.storefront_id
      ? String(body.context.storefront_id).trim()
      : body?.context?.store_id
        ? String(body.context.store_id).trim()
        : null;
    const orderSource = body?.context?.source ? String(body.context.source).trim() : null;
    const orderCampaign = body?.context?.campaign ? String(body.context.campaign).trim() : null;

    if (!lineItems.length) return json(400, { error: 'Missing cart line_items' });
    if (new Set(lineItems.map(item => shippingChannelKey({ affiliateId: item.affiliate_id, storefrontScope: item.storefront_scope }))).size > 1) {
      return json(400, { error: 'Items bought through different seller or affiliate channels need separate checkouts.', code: 'MIXED_PURCHASE_CHANNELS' });
    }


    const shippingAmountClient = Number(body?.cart?.shipping_amount ?? 0) || 0;
    const taxAmountClient = Number(body?.cart?.tax_amount ?? 0) || 0;

    if (shippingAmountClient < 0) return json(400, { error: 'Invalid shipping amount' });
    if (taxAmountClient < 0) return json(400, { error: 'Invalid tax amount' });

    const paypalPct = LOCKED_PAYPAL_PERCENT;
    const paypalFixed = LOCKED_PAYPAL_FIXED;
    const payoutBuffer = LOCKED_PAYOUT_BUFFER;

    // Resolve the actual checkout tax rate before pricing items so the hidden
    // PayPal allowance covers the percentage PayPal charges on tax too.
    const taxCollectionDisabled = String(process.env.DISABLE_TAX_COLLECTION || '').trim().toLowerCase() === 'true';
    const configuredPaymentTaxRate = String(process.env.PAYMENT_TAX_RATE || '').trim()
      ? Number(process.env.PAYMENT_TAX_RATE) : Number.NaN;
    const configuredFallbackTaxRate = String(process.env.TAX_RATE || '').trim()
      ? Number(process.env.TAX_RATE) : Number.NaN;
    const shippingAddress = body?.shipping_info || {};
    const fallbackTaxRate =
      Number.isFinite(configuredPaymentTaxRate) && configuredPaymentTaxRate >= 0
        ? configuredPaymentTaxRate
        : Number.isFinite(configuredFallbackTaxRate) && configuredFallbackTaxRate >= 0
          ? configuredFallbackTaxRate
          : 0.07;
    const taxFor = (address: any) => resolveLocationTaxRate({
      country: address?.country,
      state: address?.state,
      postalCode: address?.zip || address?.postal_code,
      configuredRatesJson: process.env.PAYMENT_TAX_RATES_JSON,
      fallbackRate: fallbackTaxRate,
      disabled: taxCollectionDisabled,
    });

    const supabaseAdmin = createSupabaseAdmin();
    let buyerId = await resolveProfileId(supabaseAdmin, requestedBuyerId);
    const storefrontContext = await resolveStorefrontContext(supabaseAdmin, storefrontId, orderSource);
    const resolvedStorefrontId = storefrontContext.storefrontId;
    const resolvedStorefrontProfileId = storefrontContext.storefrontProfileId;
    const resolvedOrderSource = storefrontContext.source || orderSource;
    const requestedPartnerProfileId = await resolveAffiliateProfileId(supabaseAdmin, requestedPartnerId);
    const explicitReferrerCandidateId = await resolveProfileId(supabaseAdmin, explicitReferrerId);
    let rawPartnerId =
      requestedPartnerProfileId ||
      (resolvedOrderSource === 'affiliate_storefront'
        ? await resolveAffiliateProfileId(supabaseAdmin, resolvedStorefrontProfileId)
        : null);

    const explicitReferrerProfileId = await loadAmbassadorProfile(supabaseAdmin, explicitReferrerCandidateId)
      ? explicitReferrerCandidateId
      : null;

    // Fetch product names + commission percents (best-effort)
    const productTokens = Array.from(new Set(lineItems.map((li) => normalizeProductToken(li.product_id)).filter(Boolean)));
    const productMap = new Map<string, any>(); // canonical product id -> product row
    const tokenToProduct = new Map<string, any>(); // requested token -> product row
    let productsByIdCount = 0;
    let productsByExternalIdCount = 0;
    let productsByIdError: string | null = null;
    let productsByExternalIdError: string | null = null;
    if (productTokens.length) {
      const idLookup = await fetchProductsByField(supabaseAdmin, 'id', productTokens);
      const productsById = idLookup.rows;
      productsByIdCount = productsById.length;
      productsByIdError = idLookup.errorMessage;
      for (const p of (productsById as any[]) || []) {
        if (!p?.id) continue;
        const canonicalId = String(p.id).trim();
        if (!isUuid(canonicalId)) continue;
        productMap.set(canonicalId, p);
        tokenToProduct.set(normalizeProductToken(canonicalId), p);
      }

      const unresolvedTokens = productTokens.filter((token) => !tokenToProduct.has(token));
      if (unresolvedTokens.length) {
        const externalLookup = await fetchProductsByField(supabaseAdmin, 'external_id', unresolvedTokens);
        const productsByExternalId = externalLookup.rows;
        productsByExternalIdCount = productsByExternalId.length;
        productsByExternalIdError = externalLookup.errorMessage;
        for (const p of (productsByExternalId as any[]) || []) {
          if (!p?.id) continue;
          const canonicalId = String(p.id).trim();
          if (!isUuid(canonicalId)) continue;
          const externalToken = normalizeProductToken(p.external_id);
          productMap.set(canonicalId, p);
          if (externalToken) tokenToProduct.set(externalToken, p);
          tokenToProduct.set(normalizeProductToken(canonicalId), p);
        }
      }
    }

    const missingProductId = productTokens.find((token) => !tokenToProduct.has(token));
    if (missingProductId) {
      return json(400, {
        error: `Product not found: ${missingProductId}`,
        details: {
          attemptedTokens: productTokens,
          productsByIdCount,
          productsByIdError,
          productsByExternalIdCount,
          productsByExternalIdError,
          resolvedCount: tokenToProduct.size,
        },
      });
    }

    const hasDigitalProduct = productTokens.some((token) => tokenToProduct.get(token)?.is_digital === true);
    // Check the canonical catalog record, not client cart flags. Older PayPal orders and paid entitlements are unaffected.
    if (!DIGITAL_COMMERCE_ENABLED && hasDigitalProduct) {
      return json(409, { error: DIGITAL_COMMERCE_PAUSED, code: 'DIGITAL_COMMERCE_PAUSED' });
    }
    const digitalOnly = productTokens.every(token => tokenToProduct.get(token)?.is_digital === true);
    let digitalBuyerUserId: string | null = null;
    if (hasDigitalProduct) {
      const header = extractAuthHeader(event as any);
      if (!header) return json(401, { error: 'Sign in to buy digital downloads.' });
      const {data: auth, error: authError} = await supabaseAdmin.auth.getUser(header.replace(/^Bearer /, ''));
      if (authError || !auth.user?.email_confirmed_at) return json(403, { error: 'Use a verified account to buy digital downloads.' });
      const {data: profile, error: profileError} = await supabaseAdmin.from('profiles').select('id').eq('user_id', auth.user.id).maybeSingle();
      if (profileError || !profile?.id) return json(403, {error: 'Complete your buyer account setup.'});
      if (buyerId && buyerId !== profile.id) return json(403, {error: 'Buyer account does not match your session.'});
      buyerId = profile.id;
      digitalBuyerUserId = auth.user.id;
      if (body.digital_policy_version !== DIGITAL_POLICY_VERSION) return json(400, {error: 'Accept the digital download policy before paying.', code:'DIGITAL_POLICY_REQUIRED'});
      if (body.fulfillment_method === 'pickup') return json(400, {error: 'Digital downloads cannot use local pickup.'});
      for (const product of productMap.values()) {
        if (!product.is_digital) continue;
        if (!isCheckoutProduct(product) || product.digital_download_bucket !== 'digital-products-private' || !product.digital_download_path) return json(409,{error:'A digital product is no longer available.'});
        const {data:file,error:fileError} = await supabaseAdmin.from('digital_file_uploads').select('storage_path').eq('storage_path',product.digital_download_path).maybeSingle();
        if (fileError || !file) return json(409,{error:'A digital delivery file is unavailable. No payment was created.'});
      }
    }

    const sellerIds = Array.from(new Set(productTokens.map((token) => String(tokenToProduct.get(token)?.seller_id || '').trim()).filter(Boolean)));
    if (sellerIds.length !== 1) {
      return json(400, { error: 'Your cart contains items from multiple sellers. Please checkout one seller at a time.' });
    }
    const sellerId = sellerIds[0];
    let sellerRetailFeeWaiver = false;
    try {
      sellerRetailFeeWaiver = (await loadRetailFeeWaiverSellerIds(supabaseAdmin, [sellerId])).has(retailSellerKey(sellerId));
    } catch {
      return json(503, { error: 'Business pricing could not be verified. Please try again shortly.', code: 'BUSINESS_PRICING_UNAVAILABLE' });
    }
    if (requestedSellerId && requestedSellerId !== sellerId) {
      return json(400, { error: 'Seller mismatch for cart items.' });
    }

    const checkoutProducts = Array.from(productMap.values());
    if (checkoutProducts.some(product => product.marketplace_pricing_version != null &&
      ![MARKETPLACE_ITEM_PRICING_V2, MARKETPLACE_ITEM_PRICING_V4].includes(product.marketplace_pricing_version))) {
      return json(409, {error: 'This catalog pricing version is not supported. No payment was created.'});
    }
    const orderPricingV4 = checkoutProducts.some(product => product.marketplace_pricing_version === MARKETPLACE_ITEM_PRICING_V4);
    const expectedItemVersion = orderPricingV4 ? MARKETPLACE_ITEM_PRICING_V4 : MARKETPLACE_ITEM_PRICING_V2;
    const itemPricingV2 = orderPricingV4 || checkoutProducts.some(product => product.marketplace_pricing_version === MARKETPLACE_ITEM_PRICING_V2);
    // Explicit V4 product marker cannot fall back to older terms. The gate is off by default.
    if (orderPricingV4 && process.env.BEEZIO_MARKETPLACE_ORDER_PRICING_V4 !== 'true') {
      return json(503, {error: 'Checkout is temporarily paused for this pricing policy. No payment was created.'});
    }
    if (orderPricingV4) {
      // No global founding flag changes: preserve all V3 orders and enrollment rights.
      // V4 cannot start while old founding enrollment or assignments exist.
      const { data: compatible, error: compatibilityError } = await supabaseAdmin.rpc('marketplace_v4_referral_scope_ready');
      if (compatibilityError || compatible !== true) {
        return json(503, {error: 'Checkout is temporarily paused for this pricing policy. No payment was created.'});
      }
    }
    const orderPricingV3 = !orderPricingV4 && itemPricingV2 && process.env.BEEZIO_MARKETPLACE_ORDER_PRICING_V3 === 'true';
    const orderPricingVersioned = orderPricingV3 || orderPricingV4;
    const pricingVersion = orderPricingV4 ? MARKETPLACE_ORDER_PRICING_V4 : orderPricingV3 ? MARKETPLACE_ORDER_PRICING_V3 : MARKETPLACE_ITEM_PRICING_V2;
    const foundingAutoAttribution = orderPricingV3 && process.env.BEEZIO_FOUNDING_PURCHASE_ATTRIBUTION_V1 === 'true';
    if (itemPricingV2) {
      if (process.env.BEEZIO_MARKETPLACE_ITEM_PRICING_V2 !== 'true') {
        return json(503, { error: 'Checkout is temporarily paused for this item. No payment was created.' });
      }
      if (currency !== 'USD' || lineItems.some(line => Boolean(line.variant_id)) ||
          checkoutProducts.some(product => product.marketplace_pricing_version !== expectedItemVersion ||
            product.is_digital || product.has_variants || product.service_details || product.restaurant_special ||
            isTestItemTitle(product.title) || isDollarCheckoutTest(product.id) || isCJProduct(product)) ||
          sellerRetailFeeWaiver) {
        return json(409, { error: 'Check out these items separately. This order mixes pricing or fulfillment types.' });
      }
      const header = extractAuthHeader(event as any);
      if (header) {
        const { data, error } = await supabaseAdmin.auth.getUser(header.replace(/^Bearer /i, ''));
        if (error || !data.user) return json(401, { error: 'Sign in again before checking out.' });
        const verified = await resolveProfileId(supabaseAdmin, data.user.id);
        if (buyerId && buyerId !== verified) return json(403, { error: 'Buyer account does not match your session.' });
        buyerId = verified;
      } else {
        buyerId = null;
      }
    }
    const restaurantSpecial = checkoutProducts.some(product => product.restaurant_special === true);
    const hasRestaurantWindow = restaurantSpecial && checkoutProducts.some(product => product.restaurant_window != null);
    let restaurantBuyerUserId: string | null = null;
    if (restaurantSpecial) {
      if (checkoutProducts.some(product => product.restaurant_special !== true)) {
        return json(400, { error: 'Check out restaurant specials separately from other items.' });
      }
      if (hasRestaurantWindow && checkoutProducts.some(product => !parseRestaurantWindow(product.restaurant_window))) {
        return json(409, { error: 'Order specials from the same redemption window together.' });
      }
      const header = extractAuthHeader(event as any);
      if (!header) return json(401, { error: 'Sign in to buy a restaurant special.' });
      const { data: auth, error: authError } = await supabaseAdmin.auth.getUser(header.replace(/^Bearer /, ''));
      if (authError || !auth.user?.email_confirmed_at) {
        return json(403, { error: 'Use a verified account to buy a restaurant special.' });
      }
      const { data: profile, error: profileError } = await supabaseAdmin.from('profiles')
        .select('id').eq('user_id', auth.user.id).maybeSingle();
      if (profileError || !profile?.id || (buyerId && buyerId !== profile.id)) {
        return json(403, { error: 'Buyer account does not match your session.' });
      }
      buyerId = profile.id;
      const { data: approved, error: approvalError } = await supabaseAdmin.rpc('restaurant_offers_approved', {
        p_product_ids: checkoutProducts.map(product => product.id),
      });
      if (approvalError || approved !== true) {
        return json(409, { error: 'A restaurant special is awaiting review or is no longer available.' });
      }
      restaurantBuyerUserId = auth.user.id;
    }
    const serviceProduct = checkoutProducts.find(product => product.service_details != null);
    const serviceDetails = parseServiceDetails(serviceProduct?.service_details);
    const serviceRequest = (body as any).service_booking;
    const serviceAddress = parseServiceAddress(serviceRequest?.address);
    let serviceBuyerUserId: string | null = null;
    if (serviceProduct) {
      if (!serviceDetails || checkoutProducts.length !== 1 || lineItems.length !== 1 ||
          Number(lineItems[0].qty) !== 1 || lineItems[0].variant_id || !serviceUuid(serviceRequest?.slotId) ||
          !serviceAddress || serviceAddress.state !== 'IA' || !serviceDetails.zipCodes.includes(serviceAddress.zip) ||
          serviceProduct.is_digital === true || isCJProduct(serviceProduct)) {
        return json(400, { error: 'Book one service at a time and choose an appointment and address in the provider’s service area.' });
      }
      if (process.env.BEEZIO_SERVICE_BOOKINGS !== 'true') return json(503, { error: 'Service booking is currently unavailable.' });
      const auth = extractAuthHeader(event as any);
      if (!auth) return json(401, { error: 'Sign in to book this service.' });
      const { data, error: authError } = await supabaseAdmin.auth.getUser(auth.replace(/^Bearer /, ''));
      if (authError || !data.user?.email_confirmed_at) return json(403, { error: 'Verify your email before booking.' });
      const verifiedBuyerId = await resolveProfileId(supabaseAdmin, data.user.id);
      if (!verifiedBuyerId || (buyerId && buyerId !== verifiedBuyerId)) return json(403, { error: 'Buyer account does not match your session.' });
      buyerId = verifiedBuyerId;
      serviceBuyerUserId = data.user.id;
    }
    const localPickup = Boolean(serviceProduct) || restaurantSpecial || body?.fulfillment_method === 'pickup';
    const pickupEnabled = process.env.BEEZIO_LOCAL_PICKUP === 'true';
    if (process.env.BEEZIO_VENDOR_STOCK_RESERVATIONS !== 'true' &&
      checkoutProducts.some(product => product.vendor_managed_stock === true && !product.local_listing_city)) {
      return json(503, { error: 'Inventory checkout is temporarily unavailable for an item in your cart.' });
    }
    const pickupLocation = serviceProduct && serviceAddress
      ? { country: 'US', state: serviceAddress.state, zip: serviceAddress.zip }
      : localPickup && pickupEnabled ? getCartPickupLocation(checkoutProducts) : null;
    if (localPickup && (!pickupLocation || checkoutProducts.some(product => isCJProduct(product)))) {
      return json(400, { error: 'Local pickup is unavailable for this cart. All items must offer pickup at the same location.' });
    }
    if (!localPickup && checkoutProducts.some(product => product.pickup_mode === 'pickup')) {
      return json(400, { error: 'An item in your cart is pickup only. Choose local pickup or check out separately.' });
    }
    const taxResolution = serviceProduct || restaurantSpecial
      ? resolvePaidLocalOfferTax({
        state: pickupLocation?.state, zip: pickupLocation?.zip, city: serviceAddress?.city,
        snowRemoval: serviceDetails?.kind === 'snow_removal',
        configuredRatesJson: process.env.PAYMENT_TAX_RATES_JSON, disabled: taxCollectionDisabled,
      })
      : taxFor(pickupLocation || shippingAddress);
    if (!taxResolution) return json(409, { error: 'Online payment is not available in this service area yet.' });

    const placementAffiliateId = await resolvePlacedStorefrontAffiliate(supabaseAdmin, resolvedStorefrontId, Array.from(productMap.keys()), sellerId);
    if (itemPricingV2) {
      // Only saved product links and recorded storefront placements qualify.
      const linkCode = String(body?.context?.affiliate_link_code || '').trim();
      let linkedAffiliateId: string | null = null;
      if (productMap.size === 1 && /^[A-Za-z0-9_-]{1,80}$/.test(linkCode)) {
        const [productId] = productMap.keys();
        const { data, error } = await supabaseAdmin.from('affiliate_links')
          .select('affiliate_id').eq('product_id', productId).eq('link_code', linkCode).eq('is_active', true).maybeSingle();
        if (error) return json(503, { error: 'Unable to verify that product link. No payment was created.' });
        if (data?.affiliate_id && !sameProfileId(data.affiliate_id, sellerId)) linkedAffiliateId = data.affiliate_id;
      }
      let enrolledAffiliateId: string | null = null;
      if (!placementAffiliateId && resolvedOrderSource === 'affiliate_storefront' && resolvedStorefrontProfileId) {
        const owner = await resolveAffiliateProfileId(supabaseAdmin, resolvedStorefrontProfileId);
        if (owner && !sameProfileId(owner, sellerId)) {
          const ids = Array.from(productMap.keys());
          const { data, error } = await supabaseAdmin.from('affiliate_products').select('product_id')
            .eq('affiliate_id', owner).eq('is_active', true).in('product_id', ids);
          if (error) return json(503, { error: 'Unable to verify that affiliate store. No payment was created.' });
          const enrolled = new Set((data || []).map(row => String(row.product_id)));
          if (ids.every(id => enrolled.has(id))) enrolledAffiliateId = owner;
        }
      }
      const verified = placementAffiliateId || enrolledAffiliateId || linkedAffiliateId;
      rawPartnerId = verified ? await resolveAffiliateProfileId(supabaseAdmin, verified) : null;
      if (!rawPartnerId && resolvedOrderSource === 'affiliate_storefront') {
        return json(409, { error: 'This affiliate offer could not be verified. Reopen the product from the affiliate store.' });
      }
    } else if (placementAffiliateId) {
      rawPartnerId = await resolveAffiliateProfileId(supabaseAdmin, placementAffiliateId);
    }
    const sellerSelfSale = sameProfileId(buyerId, sellerId) ||
      isSellerStorefrontSale(sellerId, resolvedStorefrontId, resolvedStorefrontProfileId);
    const partnerId = sellerSelfSale ? sellerId : (sameProfileId(rawPartnerId, buyerId) ? null : rawPartnerId);
    const effectiveOrderSource = sellerSelfSale ? 'seller_self_sale' : resolvedOrderSource;

    const sellerRecruiterInfluencerIdRaw = await resolveRecruiterInfluencerId(supabaseAdmin, sellerId, 'seller');
    const partnerRecruiterInfluencerIdRaw = await resolveRecruiterInfluencerId(supabaseAdmin, partnerId, 'affiliate');
    const sellerRecruiterInfluencerId = sameProfileId(sellerRecruiterInfluencerIdRaw, buyerId) ? null : sellerRecruiterInfluencerIdRaw;
    const partnerRecruiterInfluencerId = sameProfileId(partnerRecruiterInfluencerIdRaw, buyerId) ? null : partnerRecruiterInfluencerIdRaw;
    // Keep explicit checkout referrers on the order, but let capture finalization resolve
    // seller-vs-affiliate recruiter slots from influencer_referrals so both roles can pay correctly.
    const inferredPartnerInfluencerId = partnerRecruiterInfluencerId || null;
    const inferredSellerInfluencerId = sellerRecruiterInfluencerId || null;
    const rawInfluencerId = explicitReferrerProfileId || null;
    const influencerId = sameProfileId(rawInfluencerId, buyerId) ? null : rawInfluencerId;
    const hasInfluencerSlot = Boolean(influencerId || inferredPartnerInfluencerId || inferredSellerInfluencerId);
    const marketplaceTermsAt = new Date().toISOString();
    let marketplaceBuyerReferrerId: string | null = null;
    let marketplaceSellerReferrerId: string | null = null;
    if (itemPricingV2 && !sameProfileId(buyerId, sellerId)) {
      marketplaceSellerReferrerId = sameProfileId(sellerRecruiterInfluencerId, sellerId) ? null : sellerRecruiterInfluencerId;
      if (buyerId) {
        const { data, error } = await supabaseAdmin.from('influencer_referrals')
          .select('influencer_profile_id').eq('recruited_profile_id', buyerId).eq('recruited_role', 'buyer')
          .lte('created_at', marketplaceTermsAt).maybeSingle();
        if (error) return json(503, { error: 'Unable to verify the buyer referral. No payment was created.' });
        const permanent = await resolveLifetimeAffiliate(supabaseAdmin, buyerId, marketplaceTermsAt);
        const prior = data?.influencer_profile_id || null;
        marketplaceBuyerReferrerId = permanent || (await loadAmbassadorProfile(supabaseAdmin, prior) ? prior : null);
        if (sameProfileId(marketplaceBuyerReferrerId, buyerId)) marketplaceBuyerReferrerId = null;
      }
    }

    const cjCostMap = new Map<string, any>();
    const canonicalProductIds = Array.from(new Set(Array.from(tokenToProduct.values()).map((p: any) => String(p?.id || '').trim()).filter(Boolean)));
    if (canonicalProductIds.length) {
      const { data: mappings } = await supabaseAdmin
        .from('cj_product_mappings')
        .select('beezio_product_id, cj_product_id, cj_variant_id, cj_cost, price_breakdown')
        .in('beezio_product_id', canonicalProductIds);
      for (const row of (mappings as any[]) || []) {
        if (row?.beezio_product_id) cjCostMap.set(String(row.beezio_product_id), row);
      }
    }

    const variantTokens = Array.from(new Set(lineItems.map((li) => normalizeProductToken(li.variant_id)).filter(Boolean)));
    const variantMap = new Map<string, any>();
    if (variantTokens.length) {
      const variantUuidIds = variantTokens.filter((token) => isUuid(token));
      if (variantUuidIds.length) {
        const variantLookup = await fetchVariantsByField(supabaseAdmin, 'id', variantUuidIds);
        for (const v of (variantLookup.rows as any[]) || []) {
          const canonicalVariantId = String(v?.id || '').trim();
          if (!isUuid(canonicalVariantId)) continue;
          variantMap.set(normalizeProductToken(canonicalVariantId), v);
        }
      }

      const unresolvedVariantTokens = variantTokens.filter((token) => !variantMap.has(token));
      if (unresolvedVariantTokens.length && canonicalProductIds.length) {
        const productVariantLookup = await fetchVariantsByField(supabaseAdmin, 'product_id', canonicalProductIds);
        for (const v of (productVariantLookup.rows as any[]) || []) {
          const canonicalVariantId = String(v?.id || '').trim();
          if (!isUuid(canonicalVariantId)) continue;

          const candidateTokens = new Set<string>();
          candidateTokens.add(normalizeProductToken(canonicalVariantId));

          for (const rawCandidate of [
            v?.external_variant_id,
            v?.cj_variant_id,
            v?.cj_vid,
            v?.sku,
            v?.variant_display_sku,
          ]) {
            const candidate = normalizeProductToken(rawCandidate);
            if (candidate) candidateTokens.add(candidate);
          }

          const searchableCodes = Array.isArray(v?.searchable_codes) ? v.searchable_codes : [];
          for (const code of searchableCodes) {
            const candidate = normalizeProductToken(code);
            if (candidate) candidateTokens.add(candidate);
          }

          for (const candidate of candidateTokens) {
            if (unresolvedVariantTokens.includes(candidate)) {
              variantMap.set(candidate, v);
            }
          }
        }
      }
    }

    const selectedCjVariantIds = Array.from(new Set(lineItems.flatMap((lineItem) => {
      const product = tokenToProduct.get(normalizeProductToken(lineItem.product_id));
      const variant = variantMap.get(normalizeProductToken(lineItem.variant_id));
      const variantId = isUuid(variant?.id) ? String(variant.id).trim() : '';
      return isCJProduct(product, variant) && variantId ? [variantId] : [];
    })));
    const privateCjVariantMap = new Map<string, any>();
    if (selectedCjVariantIds.length) {
      const { data: privateMappings, error: privateMappingsError } = await supabaseAdmin
        .from('cj_variant_mappings')
        .select('product_variant_id,beezio_product_id,cj_product_id,cj_vid,supplier_cost_amount,origin_country_code,freight_method,freight_cost_amount,freight_destination_country,freight_quoted_at,price_verified_at,is_active')
        .in('product_variant_id', selectedCjVariantIds);
      if (privateMappingsError) {
        return json(503, {
          error: 'SupplyLine Plus fulfillment mappings are unavailable. Please try again shortly.',
          code: 'SUPPLYLINE_MAPPING_UNAVAILABLE',
        });
      }
      for (const mapping of (privateMappings as any[]) || []) {
        const key = String(mapping?.product_variant_id || '').trim();
        if (key) privateCjVariantMap.set(key, mapping);
      }
    }

    // Seller defaults (best-effort)
    let defaultPartnerPercent = 0;
    {
      const { data: sellerRow } = await supabaseAdmin
        .from('sellers')
        .select('default_partner_commission_percent')
        .eq('id', sellerId)
        .maybeSingle();
      const val = Number((sellerRow as any)?.default_partner_commission_percent);
      defaultPartnerPercent = Number.isFinite(val) ? Math.max(0, val) : 0;
    }

    // Compute listing subtotal (pre tax/shipping) with PayPal model.
    let subtotalListing = 0;
    const computedItems: Array<{
      productId: string;
      name: string;
      quantity: number;
      ask: number;
      configuredAffiliatePercent: number;
      partnerRate: number;
      influencerRate: number;
      beezioRate: number;
      listingUnit: number;
      variantId?: string | null;
      platformFeeGrossUnit?: number | null;
      platformFeeNetUnit?: number | null;
      affiliatePayoutUnit: number;
      shippingReserveUnit: number;
      influencerAllocationUnit: number;
      paypalProcessingAllowanceUnit: number;
      cjCostUnit?: number | null;
      beezioCjProfitUnit?: number | null;
    }> = [];

    for (const li of lineItems) {
      const token = normalizeProductToken(li.product_id);
      const resolved = tokenToProduct.get(token);
      const productId = String(resolved?.id || '').trim();
      const variantToken = normalizeProductToken(li.variant_id);
      const variant = variantToken ? variantMap.get(variantToken) : null;
      const variantId = isUuid(variant?.id) ? String(variant.id).trim() : null;
      const qty = Math.max(1, Math.floor(Number(li.qty || 0)));
      const prod = resolved;
      if (!resolved || !isUuid(productId)) {
        return json(400, {
          error: 'Invalid product reference in cart. Please refresh your cart and try again.',
          code: 'INVALID_PRODUCT_REFERENCE',
          details: {
            product_token: token,
            resolved_product_id: resolved?.id ?? null,
          },
        });
      }
      if (!isCheckoutProduct(prod)) {
        return json(409, { error: 'This product is no longer available. Please remove it from your cart.', code: 'PRODUCT_UNAVAILABLE' });
      }
      const cjItem = isCJProduct(prod, variant);
      const privateMapping = variantId ? privateCjVariantMap.get(variantId) : null;
      if (cjItem && (!privateMapping || privateMapping?.is_active === false)) {
        return json(409, {
          error: `The selected SupplyLine Plus option for ${String(prod?.title || prod?.name || 'this product')} needs to be refreshed.`,
          code: 'SUPPLYLINE_EXACT_VARIANT_REQUIRED',
          product_id: productId,
          variant_id: variantId,
        });
      }

      const variantSellerPayout = Number(variant?.seller_payout_amount);
      // Never infer a seller's payout from a historical buyer price.
      const ask = cjItem && Number.isFinite(variantSellerPayout) && variantSellerPayout > 0
        ? variantSellerPayout
        : [prod?.seller_ask, prod?.seller_amount, prod?.seller_ask_price]
            .map(Number).find((value) => Number.isFinite(value) && value > 0) ?? 0;
      if (!productId) continue;
      if (ask <= 0) {
        return json(400, {
          error: `Missing seller ask for product ${productId}.`,
          code: 'MISSING_SELLER_ASK',
        });
      }
      const title = String(prod?.title || prod?.name || 'Item');
      const testItem = isTestItemTitle(title);

      // Internal fixed-price smoke products retain their exact historic economics.
      const zeroPlatformFee = sellerRetailFeeWaiver && retailSellerKey(prod?.seller_id) === retailSellerKey(sellerId) &&
        !testItem && !isDollarCheckoutTest(productId);
      const beezioRate = zeroPlatformFee ? 0 : LOCKED_PLATFORM_RATE;
      const affiliateEnabled = (prod?.affiliate_enabled ?? true) !== false;
      const storedVariantAffiliatePayout = Number(variant?.affiliate_payout_amount);
      const hasVariantAffiliatePayout = cjItem && Number.isFinite(storedVariantAffiliatePayout) && storedVariantAffiliatePayout >= 0;
      const configuredAffiliateRate = affiliateEnabled
        ? hasVariantAffiliatePayout
          ? roundRate(storedVariantAffiliatePayout / ask)
          : resolveAffiliateCommissionRate(prod, ask, defaultPartnerPercent)
        : 0;
      const partnerRate = partnerId && (!itemPricingV2 || !sellerSelfSale) ? configuredAffiliateRate : 0;
      const influencerRate = 0;
      const affiliatePayoutUnit = affiliateEnabled
        ? hasVariantAffiliatePayout
          ? round2(storedVariantAffiliatePayout)
          : prod?.affiliate_payout_amount != null && Number.isFinite(Number(prod.affiliate_payout_amount))
            ? round2(Math.max(0, Number(prod.affiliate_payout_amount)))
            : round2(ask * configuredAffiliateRate)
        : 0;
      const storedVariantShipping = Number(variant?.shipping_reserve_amount);
      const shippingReserveUnit = localPickup || prod?.is_digital === true ? 0 : round2(Math.max(
        0,
        cjItem && Number.isFinite(storedVariantShipping)
          ? storedVariantShipping
          : Number(
          prod?.shipping_reserve_amount ??
          prod?.shipping_price ??
          prod?.shipping_cost ??
          0
        )
      ));

      let v2Quote: ReturnType<typeof marketplaceAdvertisedItemPriceV2> | null = null;
      if (itemPricingV2) {
        if (affiliatePayoutUnit > ask || !Number.isFinite(affiliatePayoutUnit)) {
          return json(409, { error: 'The seller needs to review the commission for this item.' });
        }
        v2Quote = marketplaceAdvertisedItemPriceV2({
          itemPriceCents: Math.round(ask * 100),
          processingAllowanceBasisPoints: Math.round(paypalPct * 10_000),
          processingAllowanceFixedCents: Math.round(paypalFixed * 100),
        });
        const advertisedUnitCents = orderPricingV4
          ? marketplaceV4AdvertisedUnitCents(Math.round(ask * 100))
          : orderPricingV3
          ? marketplaceV3AdvertisedUnitCents(
              Math.round(ask * 100), Math.round(paypalPct * 10_000), Math.round(paypalFixed * 100),
            )
          : v2Quote.advertisedItemPriceCents;
        if (Math.round(Number(li.displayed_unit_price) * 100) !== advertisedUnitCents) {
          return json(409, { error: 'Your cart shows an older price. Reopen the listing and check the total before paying.' });
        }
        if (Math.round(Number(prod.calculated_customer_price) * 100) !==
            advertisedUnitCents + Math.round(shippingReserveUnit * 100)) {
          return json(409, { error: 'The published price or delivery option changed. Review the listing before paying.' });
        }
      }
      const unitPricing = orderPricingVersioned ? {
        finalAdvertisedPrice: round2(ask + shippingReserveUnit),
        platformFee: 0,
        influencerAllocation: 0,
        paypalProcessingAllowance: 0,
      } : v2Quote ? {
        finalAdvertisedPrice: round2(v2Quote.advertisedItemPriceCents / 100 + shippingReserveUnit),
        platformFee: marketplaceItemFeeCents(Math.round(ask * 100)) / 100,
        influencerAllocation: 0,
        paypalProcessingAllowance: v2Quote.processingAllowanceCents / 100,
      } : isDollarCheckoutTest(productId)
        ? DOLLAR_CHECKOUT_TEST
        : testItem
        ? {
            finalAdvertisedPrice: TEST_ITEM_PRICE,
            platformFee: TEST_ITEM_BEEZIO_FEE,
            influencerAllocation: TEST_ITEM_INFLUENCER_FEE * 2,
            paypalProcessingAllowance: TEST_ITEM_PROCESSING_FEE,
          }
        : computeFixedTierPricing({
            sellerPayout: ask,
            affiliatePayout: affiliatePayoutUnit,
            shippingIncluded: shippingReserveUnit,
            paypalPercent: paypalPct,
            paypalFixed,
            payoutBuffer,
            estimatedTaxRate: taxResolution.rate,
            zeroPlatformFee,
          });
      const listingUnit = round2(unitPricing.finalAdvertisedPrice - (testItem ? 0 : shippingReserveUnit));
      subtotalListing += listingUnit * qty;

      const platformFeeGrossUnit = round2(
        unitPricing?.platformFee ?? computeBeezioPlatformFee(ask)
      );
      const platformFeeNetUnit = platformFeeGrossUnit;
      const cjMapping = cjCostMap.get(productId);
      const cjCost = Number(
        privateMapping?.supplier_cost_amount ??
        variant?.supplier_cost_amount ??
        cjMapping?.cj_cost ??
        cjMapping?.price_breakdown?.cjCost ??
        NaN
      );
      const cjCostUnit = Number.isFinite(cjCost) ? round2(cjCost) : null;
      const beezioCjProfitUnit = Number.isFinite(cjCost)
        ? round2(Math.max(0, ask - cjCost))
        : null;

      computedItems.push({
        productId,
        name: title,
        quantity: qty,
        ask,
        configuredAffiliatePercent: round2(configuredAffiliateRate * 100),
        partnerRate,
        influencerRate,
        beezioRate,
        listingUnit,
        variantId,
        platformFeeGrossUnit,
        platformFeeNetUnit,
        affiliatePayoutUnit,
        shippingReserveUnit,
        influencerAllocationUnit: round2(unitPricing?.influencerAllocation || 0),
        paypalProcessingAllowanceUnit: round2(unitPricing?.paypalProcessingAllowance || 0),
        cjCostUnit,
        beezioCjProfitUnit,
      });
    }

    subtotalListing = round2(subtotalListing);

    const strictCJInventory = String(process.env.CJ_STRICT_STOCK_REQUIRED || 'false').trim().toLowerCase() === 'true';
    const inventoryErrors: Array<{ product_id: string; variant_id: string | null; requested_qty: number; available_qty: number | null; reason: string; title?: string }> = [];
    const cjDemandByKey = new Map<string, { pid: string; vid: string; productId: string; variantId: string; title: string; qty: number }>();

    const shouldUseCjInventory = (product: any, variant: any): boolean => {
      const variantInventorySource = String(variant?.inventory_source || '').trim().toLowerCase();
      if (variantInventorySource) return variantInventorySource === 'cj';
      const productInventorySource = String(product?.inventory_source || '').trim().toLowerCase();
      if (productInventorySource) return productInventorySource === 'cj';
      return isCJProduct(product, variant);
    };

    for (const li of lineItems) {
      const qty = Math.max(1, Math.floor(Number(li.qty || 0)));
      const token = normalizeProductToken(li.product_id);
      const product = tokenToProduct.get(token);
      const productId = String(product?.id || token).trim();
      const title = String(product?.title || product?.name || 'Item');
      const variantToken = normalizeProductToken(li.variant_id);
      const variant = variantToken ? variantMap.get(variantToken) : null;
      const variantId = isUuid(variant?.id) ? String(variant.id).trim() : null;

      const trackInventory = product?.track_inventory !== false;
      const allowBackorder = shouldUseCjInventory(product, variant);
      const productInStockFlag =
        typeof product?.in_stock === 'boolean' ? Boolean(product.in_stock) : null;
      const productStockRaw = Number(product?.stock_quantity ?? product?.total_inventory);
      const productStock = Number.isFinite(productStockRaw) ? Math.max(0, Math.floor(productStockRaw)) : null;
      if (trackInventory && !allowBackorder && variantId) {
        const variantActive = variant?.is_active !== false;
        const inventoryPolicy = String(variant?.inventory_policy || 'deny').trim().toLowerCase();
        const variantExplicitInStock =
          typeof variant?.in_stock === 'boolean' ? Boolean(variant.in_stock) : null;
        const variantInvRaw = Number(variant?.inventory);
        const variantInventory = Number.isFinite(variantInvRaw) ? Math.max(0, Math.floor(variantInvRaw)) : null;

        if (!variantActive) {
          inventoryErrors.push({
            product_id: productId,
            variant_id: variantId,
            requested_qty: qty,
            available_qty: 0,
            reason: 'VARIANT_INACTIVE',
            title,
          });
          continue;
        }

        if (inventoryPolicy !== 'continue' && variantInventory !== null && variantInventory < qty) {
          inventoryErrors.push({
            product_id: productId,
            variant_id: variantId,
            requested_qty: qty,
            available_qty: variantInventory,
            reason: 'VARIANT_INSUFFICIENT',
            title,
          });
          continue;
        }

        if (inventoryPolicy !== 'continue' && variantInventory === null && variantExplicitInStock === false) {
          inventoryErrors.push({
            product_id: productId,
            variant_id: variantId,
            requested_qty: qty,
            available_qty: null,
            reason: 'VARIANT_OUT_OF_STOCK',
            title,
          });
          continue;
        }
      } else if (trackInventory && !allowBackorder && productStock !== null && productStock < qty) {
        inventoryErrors.push({
          product_id: productId,
          variant_id: null,
          requested_qty: qty,
          available_qty: productStock,
          reason: 'PRODUCT_INSUFFICIENT',
          title,
        });
        continue;
      } else if (trackInventory && !allowBackorder && productStock === null && productInStockFlag === false) {
        inventoryErrors.push({
          product_id: productId,
          variant_id: null,
          requested_qty: qty,
          available_qty: null,
          reason: 'PRODUCT_OUT_OF_STOCK',
          title,
        });
        continue;
      }

      const isCJ = allowBackorder;
      if (!isCJ) continue;
      if (!variantId) {
        inventoryErrors.push({
          product_id: productId,
          variant_id: null,
          requested_qty: qty,
          available_qty: null,
          reason: 'CJ_VARIANT_REQUIRED',
          title,
        });
        continue;
      }
      const variantValidation = await validateCjOrderVariant({
        supabaseAdmin,
        productId,
        variantId,
      });
      if (!variantValidation.ok) {
        inventoryErrors.push({
          product_id: productId,
          variant_id: variantId,
          requested_qty: qty,
          available_qty: null,
          reason: 'CJ_MAPPING_INVALID',
          title,
        });
        continue;
      }

      const mapping = privateCjVariantMap.get(variantId);
      const pid = String(mapping?.cj_product_id || '').trim();
      const vid = String(mapping?.cj_vid || '').trim();
      if (!pid || !vid || vid !== String(variantValidation.orderReference || '').trim()) {
        inventoryErrors.push({
          product_id: productId,
          variant_id: variantId,
          requested_qty: qty,
          available_qty: null,
          reason: 'CJ_EXACT_MAPPING_MISSING',
          title,
        });
        continue;
      }

      const demandKey = `${pid}::${vid}`;
      const existingDemand = cjDemandByKey.get(demandKey);
      if (existingDemand) {
        existingDemand.qty += qty;
      } else {
        cjDemandByKey.set(demandKey, {
          pid,
          vid,
          productId,
          variantId,
          title,
          qty,
        });
      }
    }

    if (inventoryErrors.length > 0) {
      return json(409, {
        error: 'Some cart items are no longer in stock.',
        code: 'INSUFFICIENT_INVENTORY',
        items: inventoryErrors,
      });
    }

    if (cjDemandByKey.size > 0) {
      const livePriceChanges: Array<{
        productId: string;
        variantId: string;
        vid: string;
        supplierCost: number;
      }> = [];
      const priceVerificationFailures: Array<{ product_id: string; variant_id: string; reason: string }> = [];
      for (const demand of cjDemandByKey.values()) {
        let available: number | null = null;
        let liveSupplierCost = 0;
        try {
          const [inventory, liveVariant] = await Promise.all([
            getCJInventory(demand.pid, demand.vid),
            getCJVariantByVid(demand.vid),
          ]);
          available = inventory;
          liveSupplierCost = Number(liveVariant?.variantSellPrice || 0);
        } catch (verificationError) {
          available = null;
          priceVerificationFailures.push({
            product_id: demand.productId,
            variant_id: demand.variantId,
            reason: verificationError instanceof Error ? verificationError.message : 'Live CJ price verification failed',
          });
        }

        const verifyFailed = available === null;
        const insufficient = typeof available === 'number' && available < demand.qty;

        if ((strictCJInventory && verifyFailed) || insufficient) {
          inventoryErrors.push({
            product_id: demand.productId,
            variant_id: demand.variantId,
            requested_qty: demand.qty,
            available_qty: available,
            reason: insufficient ? 'CJ_INSUFFICIENT' : 'CJ_UNVERIFIED',
            title: demand.title,
          });
        }

        if (liveSupplierCost > 0) {
          const mapping = privateCjVariantMap.get(demand.variantId);
          const storedSupplierCost = Number(mapping?.supplier_cost_amount || 0);
          if (!Number.isFinite(storedSupplierCost) || Math.abs(liveSupplierCost - storedSupplierCost) > 0.001) {
            livePriceChanges.push({
              productId: demand.productId,
              variantId: demand.variantId,
              vid: demand.vid,
              supplierCost: round2(liveSupplierCost),
            });
          }
        } else if (!priceVerificationFailures.some((failure) => failure.variant_id === demand.variantId)) {
          priceVerificationFailures.push({
            product_id: demand.productId,
            variant_id: demand.variantId,
            reason: 'CJ returned no current supplier price',
          });
        }
      }

      if (priceVerificationFailures.length) {
        return json(409, {
          error: 'A SupplyLine Plus option could not be price-verified. The buyer was not charged.',
          code: 'SUPPLYLINE_PRICE_UNVERIFIED',
          items: priceVerificationFailures,
        });
      }

      if (livePriceChanges.length) {
        const affectedProducts = new Set<string>();
        for (const change of livePriceChanges) {
          const variant = variantMap.get(change.variantId);
          const sellerMarkup = round2(Math.max(0, Number(variant?.seller_markup_amount || 0)));
          const affiliatePayout = round2(Math.max(0, Number(variant?.affiliate_payout_amount || 0)));
          const shippingReserve = round2(Math.max(0, Number(variant?.shipping_reserve_amount || 0)));
          const repriced = computeFixedTierPricing({
            supplierCost: change.supplierCost,
            sellerMarkup,
            affiliatePayout,
            shippingIncluded: shippingReserve,
            paypalPercent: paypalPct,
            paypalFixed,
            payoutBuffer,
          });
          const now = new Date().toISOString();
          await supabaseAdmin.from('product_variants').update({
            supplier_cost_amount: change.supplierCost,
            seller_payout_amount: repriced.sellerPayout,
            calculated_customer_price: repriced.finalAdvertisedPrice,
            price: repriced.finalAdvertisedPrice,
            cost_cents: Math.round(change.supplierCost * 100),
            retail_price_cents: Math.round(repriced.finalAdvertisedPrice * 100),
            cj_price_verified_at: now,
            updated_at: now,
          }).eq('id', change.variantId);
          await supabaseAdmin.from('cj_variant_mappings').update({
            supplier_cost_amount: change.supplierCost,
            price_verified_at: now,
            updated_at: now,
          }).eq('product_variant_id', change.variantId);
          affectedProducts.add(change.productId);
        }

        for (const productId of affectedProducts) {
          const { data: variants } = await supabaseAdmin
            .from('product_variants')
            .select('supplier_cost_amount,seller_payout_amount,calculated_customer_price')
            .eq('product_id', productId)
            .eq('is_active', true);
          const rows = (variants as any[]) || [];
          const maxPrice = Math.max(0, ...rows.map((row) => Number(row?.calculated_customer_price || 0)));
          const maxCost = Math.max(0, ...rows.map((row) => Number(row?.supplier_cost_amount || 0)));
          const maxSellerPayout = Math.max(0, ...rows.map((row) => Number(row?.seller_payout_amount || 0)));
          await supabaseAdmin.from('products').update({
            price: maxPrice,
            calculated_customer_price: maxPrice,
            supplier_cost_amount: maxCost,
            seller_ask: maxSellerPayout,
            seller_amount: maxSellerPayout,
            seller_ask_price: maxSellerPayout,
            updated_at: new Date().toISOString(),
          }).eq('id', productId);
        }

        return json(409, {
          error: 'A SupplyLine Plus supplier price changed. The listing was refreshed automatically; review the new total and try again.',
          code: 'SUPPLYLINE_VARIANT_PRICE_CHANGED',
        });
      }

      if (inventoryErrors.length > 0) {
        return json(409, {
          error: 'Some CJ items are not currently available in live supplier inventory.',
          code: 'INSUFFICIENT_CJ_INVENTORY',
          strict_cj_inventory: strictCJInventory,
          items: inventoryErrors,
        });
      }
    }

    const shippingLines = allocateCombinedShipping(computedItems.map(item => ({
      quantity: item.quantity,
      shippingCost: item.shippingReserveUnit,
      sellerId,
      affiliateId: partnerId,
      storefrontScope: resolvedStorefrontId || effectiveOrderSource,
      combinedShipping: isCJProduct(productMap.get(item.productId), item.variantId ? variantMap.get(item.variantId) : null)
        ? null : getCombinedShippingPolicy(productMap.get(item.productId)),
    })));
    const shippingItems = applyShippingAllocations(computedItems, shippingLines);
    computedItems.splice(0, computedItems.length, ...shippingItems);
    const shippingAmount = round2(shippingLines.reduce((total, amount) => total + amount, 0));
    let orderFee: Awaited<ReturnType<typeof readMarketplaceFeeForNewOrder>> | undefined;
    if (orderPricingV3) {
      try { orderFee = await readMarketplaceFeeForNewOrder(supabaseAdmin); }
      catch { return json(503,{error:'Marketplace pricing is unavailable. No payment was created.'}); }
    }
    const v4Lines = computedItems.map(item => ({ askCents: Math.round(item.ask * 100), quantity: item.quantity }));
    const v4FeeCents = orderPricingV4 ? marketplaceV4ExpectedPlatformFeeCents(marketplaceV4MerchandiseSubtotalCents(v4Lines)) : null;
    const taxAmount = round2((subtotalListing + shippingAmount + (v4FeeCents ?? orderFee?.cents ?? 0) / 100) * taxResolution.rate);
    const orderQuote = orderPricingV4 ? quoteMarketplaceV4Purchase({
      items: v4Lines,
      shippingCents: Math.round(shippingAmount * 100),
      taxCents: Math.round(taxAmount * 100),
    }) : orderPricingV3 ? quoteMarketplacePurchase({
      items: computedItems.map(item => ({ askCents: Math.round(item.ask * 100), quantity: item.quantity })),
      processingBasisPoints: Math.round(paypalPct * 10_000),
      processingFixedCents: Math.round(paypalFixed * 100),
      shippingCents: Math.round(shippingAmount * 100),
      taxCents: Math.round(taxAmount * 100),
      platformFeeCents: orderFee?.cents,
    }) : null;
    if (orderQuote) {
      subtotalListing = (orderQuote.itemsSubtotalCents + orderQuote.platformFeeCents + orderQuote.processingAllowanceCents) / 100;
    }

    // SupplyLine Plus shipping is charged separately. Before
    // PayPal can charge the buyer, verify the exact VIDs against CJ's live freight
    // calculator and freeze the chosen method in a private fulfillment record.
    let cjShippingSnapshot: Record<string, any> | null = null;
    if (cjDemandByKey.size > 0) {
      const destinationCountryCode = normalizeCountryCode(shippingAddress?.country);
      if (!destinationCountryCode) {
        return json(400, {
          error: 'A supported two-letter shipping country is required for SupplyLine Plus products.',
          code: 'SUPPLYLINE_DESTINATION_REQUIRED',
        });
      }

      const mappings = Array.from(cjDemandByKey.values()).map((demand) => privateCjVariantMap.get(demand.variantId));
      const origins = Array.from(new Set(mappings
        .map((mapping) => String(mapping?.origin_country_code || '').trim().toUpperCase())
        .filter(Boolean)));
      if (origins.length !== 1) {
        return json(409, {
          error: 'These SupplyLine Plus items cannot ship together. Please checkout them separately.',
          code: 'SUPPLYLINE_ORIGIN_CONFLICT',
        });
      }

      const preferredMethods = Array.from(new Set(mappings
        .map((mapping) => String(mapping?.freight_method || '').trim())
        .filter(Boolean)));
      let liveQuote: Awaited<ReturnType<typeof getCJFreightQuote>>;
      try {
        liveQuote = await getCJFreightQuote({
          originCountryCode: origins[0],
          destinationCountryCode,
          destinationZip: shippingAddress?.zip || shippingAddress?.postal_code || null,
          items: Array.from(cjDemandByKey.values()).map((demand) => ({
            vid: demand.vid,
            quantity: demand.qty,
          })),
        });
      } catch (quoteError) {
        return json(409, {
          error: 'Live SupplyLine Plus shipping is unavailable for this address. Please verify the address or try another item.',
          code: 'SUPPLYLINE_SHIPPING_UNAVAILABLE',
          details: quoteError instanceof Error ? quoteError.message : 'No live shipping method was returned.',
        });
      }

      const preferred = preferredMethods.length === 1
        ? liveQuote.options.find((option) => option.logisticName.toLowerCase() === preferredMethods[0].toLowerCase())
        : null;
      const selectedFreight = preferred || liveQuote.options[0];
      const storedShippingReserve = round2(computedItems.reduce((total, item) => {
        const mapping = item.variantId ? privateCjVariantMap.get(item.variantId) : null;
        return mapping ? total + item.shippingReserveUnit * item.quantity : total;
      }, 0));

      if (selectedFreight.totalPostageFee > storedShippingReserve + 0.01) {
        return json(409, {
          error: 'SupplyLine Plus shipping changed before checkout. Refresh this product before charging the buyer.',
          code: 'SUPPLYLINE_SHIPPING_PRICE_CHANGED',
        });
      }

      cjShippingSnapshot = {
        origin_country_code: origins[0],
        destination_country_code: destinationCountryCode,
        destination_zip: String(shippingAddress?.zip || shippingAddress?.postal_code || '').trim() || null,
        logistic_name: selectedFreight.logisticName,
        logistic_aging: selectedFreight.logisticAging,
        logistic_price: selectedFreight.logisticPrice,
        taxes_fee: selectedFreight.taxesFee,
        clearance_operation_fee: selectedFreight.clearanceOperationFee,
        tariff: selectedFreight.tariff,
        total_postage_fee: selectedFreight.totalPostageFee,
        reserved_shipping_total: storedShippingReserve,
        quoted_at: new Date().toISOString(),
      };
    }

    // Shipping is computed from trusted catalog values above, never the client total.

    const totalCharged = round2(subtotalListing + shippingAmount + taxAmount);
    // A flat-fee order always shows and acknowledges the server quote before creating a provider order.
    if (orderQuote && (Math.round(Number(body.cart.reviewed_order_total) * 100) !== orderQuote.totalCents ||
        Math.round(Number(body.cart.shipping_amount) * 100) !== orderQuote.shippingCents ||
        Math.round(Number(body.cart.tax_amount) * 100) !== orderQuote.taxCents)) {
      return json(409, { code: 'REVIEW_MARKETPLACE_TOTAL', error: 'Review the order fees and total before paying.',
        quote: { subtotal: orderQuote.itemsSubtotalCents / 100, platform_fee: orderQuote.platformFeeCents / 100,
          processing: orderQuote.processingAllowanceCents / 100,
          shipping: shippingAmount, tax: taxAmount, total: orderQuote.totalCents / 100, currency } });
    }
    if (itemPricingV2 && (Math.round(Number(body.cart.shipping_amount) * 100) !== Math.round(shippingAmount * 100) ||
        Math.round(Number(body.cart.tax_amount) * 100) !== Math.round(taxAmount * 100))) {
      return json(409, { code: 'REVIEW_MARKETPLACE_TOTAL', error: 'Review the updated delivery and tax total before paying.',
        quote: { shipping: shippingAmount, tax: taxAmount, total: totalCharged, currency } });
    }


    if (!computedItems.length || subtotalListing <= 0) {
      return json(400, { error: 'Unable to compute listing price for cart' });
    }

    const beezioOrderId = crypto.randomUUID();
    const orderNumber = createBeezioOrderNumber(beezioOrderId);

    const purchaseUnitItems = computedItems.map((it) => ({
      name: it.name.slice(0, 120),
      quantity: String(it.quantity),
      unit_amount: { currency_code: currency, value: toAmountString(it.listingUnit) },
      category: productMap.get(it.productId)?.is_digital === true ? 'DIGITAL_GOODS' : 'PHYSICAL_GOODS',
    }));

    if (orderQuote) {
      for (const [name, value] of [['Beezio order fee', orderQuote.platformFeeCents], ['Payment processing allowance', orderQuote.processingAllowanceCents]] as const) {
        if (value > 0) purchaseUnitItems.push({ name, quantity: '1',
          unit_amount: { currency_code: currency, value: toAmountString(value / 100) }, category: 'DIGITAL_GOODS' });
      }
      const reportedCents = purchaseUnitItems.reduce((sum, item) =>
        sum + Math.round(Number(item.unit_amount.value) * 100) * Number(item.quantity), 0);
      if (reportedCents + orderQuote.shippingCents + orderQuote.taxCents !== orderQuote.totalCents ||
          Math.round(totalCharged * 100) !== orderQuote.totalCents) {
        throw new Error('Payment breakdown does not reconcile with the reviewed total');
      }
    }

    const extractMissingColumnName = (message: string): string | null => {
      const msg = String(message || '');
      const pg = msg.match(/column\s+"([^"]+)"\s+of\s+relation\s+"[^"]+"\s+does\s+not\s+exist/i);
      if (pg?.[1]) return pg[1];
      const pgDot = msg.match(/column\s+([a-z0-9_]+\.[a-z0-9_]+)\s+does\s+not\s+exist/i);
      if (pgDot?.[1]) return pgDot[1].split('.').pop() || pgDot[1];
      const pgrst = msg.match(/Could not find the '([^']+)' column of '[^']+' in the schema cache/i);
      if (pgrst?.[1]) return pgrst[1];
      return null;
    };

    const insertWithFallback = async (table: string, payload: any) => {
      let attemptPayload = payload;
      let lastError: any = null;
      for (let attempt = 0; attempt < 24; attempt += 1) {
        const { error } = await supabaseAdmin.from(table).insert(attemptPayload as any);
        if (!error) return { error: null };
        lastError = error;
        const message = [
          String((error as any)?.message || ''),
          String((error as any)?.details || ''),
          String((error as any)?.hint || ''),
        ]
          .join(' ')
          .trim();
        const missing = extractMissingColumnName(message);
        if (missing) {
          const optionalV2Columns = table === 'orders'
            ? ['referrer_id', 'source', 'seller_self_sale', 'campaign']
            : ['affiliate_commission_percent_at_purchase', 'platform_percent_at_purchase', 'external_product_id', 'external_variant_id'];
          if (itemPricingV2 && !optionalV2Columns.includes(missing)) break;
          if (Array.isArray(attemptPayload)) {
            attemptPayload = attemptPayload.map((row) => {
              const clone = { ...row };
              delete clone[missing];
              return clone;
            });
          } else if (Object.prototype.hasOwnProperty.call(attemptPayload, missing)) {
            const clone = { ...attemptPayload };
            delete clone[missing];
            attemptPayload = clone;
          } else {
            break;
          }
          continue;
        }
        if (!itemPricingV2 && message.toLowerCase().includes('invalid input value for enum')) {
          const enumFields = ['status', 'payment_status'];
          let removed = false;
          if (Array.isArray(attemptPayload)) {
            attemptPayload = attemptPayload.map((row) => {
              const clone = { ...row };
              for (const field of enumFields) {
                if (Object.prototype.hasOwnProperty.call(clone, field)) {
                  delete clone[field];
                  removed = true;
                }
              }
              return clone;
            });
          } else {
            const clone = { ...attemptPayload };
            for (const field of enumFields) {
              if (Object.prototype.hasOwnProperty.call(clone, field)) {
                delete clone[field];
                removed = true;
              }
            }
            attemptPayload = clone;
          }
          if (removed) continue;
        }
        break;
      }
      return { error: lastError };
    };

    const updateWithFallback = async (table: string, filterColumn: string, filterValue: string, payload: Record<string, any>) => {
      let attemptPayload = { ...payload };
      let lastError: any = null;
      for (let attempt = 0; attempt < 24; attempt += 1) {
        const { error } = await supabaseAdmin.from(table).update(attemptPayload as any).eq(filterColumn, filterValue);
        if (!error) return { error: null };
        lastError = error;
        const message = [
          String((error as any)?.message || ''),
          String((error as any)?.details || ''),
          String((error as any)?.hint || ''),
        ]
          .join(' ')
          .trim();
        const missing = extractMissingColumnName(message);
        if (missing && Object.prototype.hasOwnProperty.call(attemptPayload, missing)) {
          const clone = { ...attemptPayload };
          delete clone[missing];
          attemptPayload = clone;
          continue;
        }
        if (message.toLowerCase().includes('invalid input value for enum')) {
          const clone = { ...attemptPayload };
          let removed = false;
          for (const field of ['status', 'payment_status']) {
            if (Object.prototype.hasOwnProperty.call(clone, field)) {
              delete clone[field];
              removed = true;
            }
          }
          if (removed) {
            attemptPayload = clone;
            continue;
          }
        }
        break;
      }
      return { error: lastError };
    };

    const reviewCountry = normalizeCountryCode(
      localPickup ? pickupLocation?.country : digitalOnly ? body?.customer?.country : shippingAddress.country
    );
    const reviewWindows = serviceProduct ? null : reviewDeliveryWindows(checkoutProducts, localPickup, cjShippingSnapshot?.logistic_aging);
    if (serviceDetails) {
      const expected = servicePricing(serviceDetails.amountCents, serviceDetails.commissionCents, serviceDetails.funding);
      if (!expected || Math.round(computedItems[0]?.ask * 100) !== expected.sellerCents ||
          Math.round(computedItems[0]?.affiliatePayoutUnit * 100) !== expected.commissionCents) {
        return json(409, { error: 'The service price changed. Reload the listing before booking.' });
      }
    }

    const restaurantMeals = restaurantBuyerUserId ? computedItems.map(item => ({
      productId: item.productId,
      title: item.name,
      quantity: item.quantity,
    })) : [];
    if (restaurantBuyerUserId) {
      const mealCount = restaurantMeals.reduce((total, item) => total + item.quantity, 0);
      if (!Number.isSafeInteger(mealCount) || mealCount < 1 || mealCount > 100) {
        return json(400, { error: 'Order between 1 and 100 restaurant vouchers at a time.' });
      }
    }

    // Persist DB order draft (schema-flexible)
    const orderPayload = {
      id: beezioOrderId,
      order_number: orderNumber,
      buyer_id: buyerId,
      seller_id: sellerId,
      partner_id: partnerId,
      affiliate_id: partnerId,
      influencer_id: influencerId,
      referrer_id: influencerId,
      storefront_id: resolvedStorefrontId,
      store_id: resolvedStorefrontId,
      source: effectiveOrderSource,
      seller_self_sale: sellerSelfSale,
      campaign: orderCampaign,
      ...(itemPricingV2 ? {
        marketplace_pricing_version: pricingVersion,
        ...(orderQuote ? { marketplace_order_processing_cents: orderQuote.processingAllowanceCents } : {}),
        ...(orderFee?.snapshot ? { marketplace_order_platform_fee_cents: orderFee.cents } : {}),
        ...(orderPricingV4 ? { marketplace_v4_fee_cents: orderQuote!.platformFeeCents } : {}),
        ...(foundingAutoAttribution ? { founding_auto_attribution_v1: true } : {}),
        marketplace_seller_referrer_id: marketplaceSellerReferrerId,
        marketplace_buyer_referrer_id: marketplaceBuyerReferrerId,
      } : {}),
      currency,
      status: 'created',
      payment_status: 'unpaid',
      payment_provider: 'PAYPAL',
      provider_order_id: null,
      subtotal_listing: subtotalListing,
      items_subtotal: subtotalListing,
      shipping_amount: shippingAmount,
      tax_amount: taxAmount,
      total_charged: totalCharged,
      total_amount: totalCharged,
      customer_name: body?.customer?.name || null,
      customer_email: body?.customer?.email || null,
      shipping_address: localPickup || digitalOnly ? null : body?.shipping_info || null,
      ...(reviewCountry && reviewWindows ? { customer_review_delivery: { country: reviewCountry, windows: reviewWindows } } : {}),
      ...(hasDigitalProduct ? {digital_buyer_user_id:digitalBuyerUserId,digital_policy_version:DIGITAL_POLICY_VERSION,digital_policy_accepted_at:new Date().toISOString()} : {}),
      created_at: new Date().toISOString(),
    };

    const { error: orderError } = await insertWithFallback('orders', orderPayload);
    if (orderError) return json(500, { error: 'Failed to create order', details: orderError.message });

    if (localPickup) {
      const { error: pickupError } = await supabaseAdmin.from('orders')
        .update(serviceProduct ? { fulfillment_method: 'service' } : { fulfillment_method: 'pickup', pickup_location: pickupLocation })
        .eq('id', beezioOrderId);
      if (pickupError) {
        await supabaseAdmin.from('orders').delete().eq('id', beezioOrderId);
        return json(503, { error: 'Unable to save pickup details. No payment was created.' });
      }
    }

    if (cjShippingSnapshot) {
      const cjProductCost = round2(computedItems.reduce(
        (total, item) => total + Math.max(0, Number(item.cjCostUnit || 0)) * item.quantity,
        0
      ));
      const cjShippingCost = round2(Number(cjShippingSnapshot.total_postage_fee || 0));
      const { error: cjQueueError } = await supabaseAdmin.from('cj_orders').insert({
        beezio_order_id: beezioOrderId,
        cj_order_number: orderNumber,
        cj_status: 'awaiting_beezio_payment',
        cj_logistic_name: String(cjShippingSnapshot.logistic_name || '').trim(),
        cj_origin_country_code: String(cjShippingSnapshot.origin_country_code || '').trim(),
        cj_product_cost: cjProductCost,
        cj_shipping_cost: cjShippingCost,
        cj_cost: round2(cjProductCost + cjShippingCost),
        order_data: { shipping_quote: cjShippingSnapshot },
        response_data: {},
        attempt_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      if (cjQueueError) {
        await supabaseAdmin.from('orders').delete().eq('id', beezioOrderId);
        return json(500, {
          error: 'Failed to reserve SupplyLine Plus fulfillment.',
          code: 'SUPPLYLINE_QUEUE_FAILED',
          details: cjQueueError.message,
        });
      }
    }

    const orderItemsPayload = computedItems.map((it) => {
      const variantId = it.variantId ? String(it.variantId).trim() : null;
      const variant = variantId ? variantMap.get(variantId) : null;
      const product = productMap.get(it.productId);
      const isCjItem = isCJProduct(product, variant);
      const privateMapping = variantId ? privateCjVariantMap.get(variantId) : null;
      const sourcePlatform = String(variant?.source_platform || product?.source_platform || '').trim() || null;
      const externalProductId = String(variant?.external_product_id || product?.external_id || '').trim() || null;
      const externalVariantId = String(variant?.external_variant_id || '').trim() || null;
      const unitPrice = round2(it.listingUnit);
      const affiliateCommissionRate = round2(it.configuredAffiliatePercent || 0);
      const platformPercentAtPurchase = round2(it.beezioRate * 100);

      return {
        order_id: beezioOrderId,
        product_id: it.productId,
        quantity: it.quantity,
        price: unitPrice,
        final_sale_price_per_unit: unitPrice,
        seller_ask_price_per_unit: it.ask,
        affiliate_commission_percent_at_purchase: affiliateCommissionRate,
        platform_percent_at_purchase: platformPercentAtPurchase,
        seller_ask_amount: it.ask,
        supplier_cost_amount: round2(Math.max(0, Number(
          it.cjCostUnit ?? product?.supplier_cost_amount ?? (Number(product?.base_cost_cents || 0) / 100)
        ))),
        seller_markup_amount: round2(Math.max(0, Number(
          isCjItem ? variant?.seller_markup_amount : product?.seller_markup_amount ?? 0
        ))),
        // The advertised price includes the seller's fixed affiliate allocation.
        // If no partner referred the sale, the ledger retains that amount for Beezio.
        affiliate_payout_amount: it.affiliatePayoutUnit,
        shipping_reserve_amount: it.shippingReserveUnit,
        influencer_allocation_amount: it.influencerAllocationUnit,
        platform_fee_amount: it.platformFeeGrossUnit,
        paypal_processing_allowance: it.paypalProcessingAllowanceUnit,
        partner_rate: it.partnerRate,
        influencer_rate: it.influencerRate,
        beezio_rate: it.beezioRate,
        computed_listing_price: round2(it.listingUnit + it.shippingReserveUnit),
        variant_id: variantId,
        sku: variant?.sku || null,
        cj_product_id: isCjItem ? privateMapping?.cj_product_id || null : variant?.cj_product_id || null,
        cj_variant_id: isCjItem ? privateMapping?.cj_vid || null : variant?.cj_vid || variant?.cj_variant_id || null,
        source_platform: sourcePlatform,
        external_product_id: externalProductId,
        external_variant_id: externalVariantId,
        product_title_snapshot: String(product?.title || product?.name || 'Product').trim(),
        product_description_snapshot: String(product?.description || '').trim() || null,
        product_sku_snapshot: String(variant?.sku || product?.vendor_sku || '').trim() || null,
        storefront_id_snapshot: resolvedStorefrontId,
        image_url_snapshot: String(
          variant?.image_url || product?.primary_image_url || (Array.isArray(product?.images) ? product.images[0] : '') || ''
        ).trim() || null,
        source_url_snapshot: String(product?.source_url || '').trim() || null,
      };
    });

    const { error: itemsError } = await insertWithFallback('order_items', orderItemsPayload);
    if (itemsError) {
      // best-effort rollback
      await supabaseAdmin.from('orders').delete().eq('id', beezioOrderId);
      return json(500, { error: 'Failed to create order items', details: itemsError.message });
    }

    if (restaurantBuyerUserId) {
      const result = hasRestaurantWindow
        ? await supabaseAdmin.rpc('reserve_restaurant_window', {
          p_order_id: beezioOrderId, p_buyer: restaurantBuyerUserId, p_meals: restaurantMeals,
        })
        : await supabaseAdmin.from('restaurant_special_orders').insert({
          order_id: beezioOrderId, buyer_user_id: restaurantBuyerUserId, meals: restaurantMeals,
        });
      if (result.error || (hasRestaurantWindow && result.data !== true)) {
        await supabaseAdmin.from('order_items').delete().eq('order_id', beezioOrderId);
        await supabaseAdmin.from('orders').delete().eq('id', beezioOrderId);
        return json(result.error ? 503 : 409, { error: result.error ?
          'Unable to reserve your meals. No payment was created.' :
          'The meal window or quantity is no longer available. No payment was created.' });
      }
    }

    if (serviceProduct && serviceBuyerUserId && serviceAddress && serviceDetails) {
      const { data: reserved, error: bookingError } = await supabaseAdmin.rpc('reserve_service_booking', {
        p_order_id: beezioOrderId, p_product_id: computedItems[0].productId, p_slot_id: serviceRequest.slotId,
        p_buyer_user_id: serviceBuyerUserId, p_address: serviceAddress,
        p_offer: { ...serviceDetails, title: computedItems[0].name, sellerCents: Math.round(computedItems[0].ask * 100) },
      });
      if (bookingError || reserved !== true) {
        await supabaseAdmin.from('order_items').delete().eq('order_id', beezioOrderId);
        await supabaseAdmin.from('orders').delete().eq('id', beezioOrderId);
        return json(bookingError ? 503 : 409, { error: 'That appointment could not be reserved. Choose an available time and try again.' });
      }
    }

    if (process.env.BEEZIO_VENDOR_STOCK_RESERVATIONS === 'true' || checkoutProducts.some(product => product.local_listing_city)) {
      const { data: reserved, error: reservationError } = await supabaseAdmin.rpc(
        'reserve_vendor_order', { p_order_id: beezioOrderId },
      );
      if (reservationError || reserved !== true) {
        await supabaseAdmin.from('order_items').delete().eq('order_id', beezioOrderId);
        await supabaseAdmin.from('orders').delete().eq('id', beezioOrderId);
        if (reservationError) {
          console.error('[paypal-create-order] Vendor stock reservation failed:', reservationError.message);
          return json(503, { error: 'Inventory could not be checked. Please try again.' });
        }
        return json(409, {
          error: 'An item no longer has enough stock. Refresh your cart and try again.',
          code: 'VENDOR_STOCK_UNAVAILABLE',
        });
      }
    }

    const provider = getPaymentProvider('paypal');
    let providerOrderId = '';
    try {
      const providerResult = await provider.createOrder({
        currency,
        paymentMethod: body.payment_method === 'card' ? 'card' : 'paypal',
        subtotal: subtotalListing,
        shipping: shippingAmount,
        localPickup: localPickup || digitalOnly,
        tax: taxAmount,
        items: purchaseUnitItems.map((it) => ({
          name: it.name,
          quantity: Number(it.quantity),
          unit_amount: Number(it.unit_amount.value),
          category: it.category as 'DIGITAL_GOODS' | 'PHYSICAL_GOODS',
        })),
        referenceId: beezioOrderId,
        requestId: paypalRequestId(`bzo_${beezioOrderId}`),
      });
      providerOrderId = String(providerResult?.providerOrderId || '').trim();
    } catch (providerError: any) {
      await supabaseAdmin.from('order_items').delete().eq('order_id', beezioOrderId);
      await supabaseAdmin.from('orders').delete().eq('id', beezioOrderId);
      return json(502, {
        error: 'Failed to create PayPal order',
        details: providerError instanceof Error ? providerError.message : 'Unknown provider error',
        code: 'PAYPAL_CREATE_ORDER_FAILED',
      });
    }
    if (!providerOrderId) {
      await supabaseAdmin.from('order_items').delete().eq('order_id', beezioOrderId);
      await supabaseAdmin.from('orders').delete().eq('id', beezioOrderId);
      return json(502, {
        error: 'Failed to create PayPal order',
        details: 'Provider did not return an order id.',
        code: 'PAYPAL_CREATE_ORDER_FAILED',
      });
    }

    const { error: providerOrderUpdateError } = await updateWithFallback('orders', 'id', beezioOrderId, {
      provider_order_id: providerOrderId,
      updated_at: new Date().toISOString(),
    });
    if (providerOrderUpdateError) {
      await supabaseAdmin.from('order_items').delete().eq('order_id', beezioOrderId);
      await supabaseAdmin.from('orders').delete().eq('id', beezioOrderId);
      return json(500, {
        error: 'Failed to link local order to PayPal order',
        details: providerOrderUpdateError.message,
      });
    }

    return json(200, {
      ok: true,
      orderID: providerOrderId,
      beezioOrderId,
      orderNumber,
      currency,
      subtotal_listing: subtotalListing,
      shipping: shippingAmount,
      tax: taxAmount,
      ...(itemPricingV2 ? { pricing_version: pricingVersion } : {}),
      total_charged: totalCharged,
    });
  } catch (e: any) {
    const statusCode = Number(e?.statusCode) || 500;
    return json(statusCode, { error: e instanceof Error ? e.message : 'Unexpected error' });
  }
};

export default handler;
