import { loadRetailFeeWaiverSellerIds, retailSellerKey, RetailPricingUnavailable } from './_lib/retailFeeWaiver';
import { hidePublicProductEconomics } from '../../shared/publicProductEconomics';
import { getCombinedShippingPolicy } from '../../shared/combinedShipping';
import { getProductShipping, getProductShippingTiming } from '../../shared/productShipping';
import { isPublicStoreProduct } from '../../shared/publicProductVisibility';
import { isPublicTestProduct } from '../../shared/publicProductVisibility';
import type { Handler } from '@netlify/functions';
import { storefrontProductAttribution } from '../../shared/storefrontProductAttribution';
import { createClient } from '@supabase/supabase-js';
import { applyStorefrontProductPricing } from '../../shared/productPricing';
import { resolveHouseBrandIdentity } from '../../shared/houseBrandIdentity';
import { getOwnedProductStorefront, getPublicSellerName } from '../../shared/publicSellerIdentity';
import { sanitizeSupplyLineProduct } from '../../shared/publicSupplyLineProduct';

function json(statusCode: number, body: unknown) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
    body: JSON.stringify(body),
  };
}

function requireEnv(name: string, fallbacks: string[] = []): string {
  const keys = [name, ...fallbacks];
  for (const key of keys) {
    const value = String(process.env[key] || '').trim();
    if (value) return value;
  }
  throw new Error(`Missing ${name}${fallbacks.length ? ` (or ${fallbacks.join(', ')})` : ''}`);
}

const isUuid = (value: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

const extractMissingColumnName = (message: string): string | null => {
  const msg = String(message || '');
  const pgRelation = msg.match(/column\s+"([^"]+)"\s+of\s+relation\s+"[^"]+"\s+does\s+not\s+exist/i);
  if (pgRelation?.[1]) return pgRelation[1];
  const pg = msg.match(/column\s+([a-z0-9_]+\.[a-z0-9_]+)\s+does\s+not\s+exist/i);
  if (pg?.[1]) return pg[1].split('.').pop() || pg[1];
  const quoted = msg.match(/column\s+"([^"]+)"\s+does\s+not\s+exist/i);
  if (quoted?.[1]) return quoted[1];
  const pgrst = msg.match(/Could not find the '([^']+)' column of '[^']+' in the schema cache/i);
  if (pgrst?.[1]) return pgrst[1];
  return null;
};

const looksLikeCjProduct = (product: any): boolean => {
  const directMarkers = [
    product?.source_platform,
    product?.source,
    product?.dropship_provider,
    product?.inventory_source,
    product?.lineage,
  ]
    .map((value) => String(value || '').trim().toLowerCase())
    .filter(Boolean);
  if (directMarkers.some((value) => value === 'cj')) return true;
  if (String(product?.cj_product_id || '').trim() || String(product?.cj_pid || '').trim() || String(product?.cj_spu || '').trim()) return true;
  const imageList = Array.isArray(product?.images) ? product.images : [];
  return imageList.some((entry: any) => String(entry || '').toLowerCase().includes('cjdropshipping.com'));
};

const normalizeLegacyProduct = (product: any) => {
  const normalized = { ...(product || {}) };
  const fixedAffiliatePayout = Number(normalized?.affiliate_payout_amount || 0);
  if (fixedAffiliatePayout >= 0 && normalized?.affiliate_payout_amount != null) {
    normalized.commission_type = 'flat_rate';
    normalized.affiliate_commission_type = 'flat';
    normalized.flat_commission_amount = fixedAffiliatePayout;
    normalized.affiliate_commission_value = fixedAffiliatePayout;
    normalized.commission_rate = 0;
  }
  const commissionType = String(normalized?.commission_type || '').trim().toLowerCase();
  const affiliateCommissionType = String(normalized?.affiliate_commission_type || '').trim().toLowerCase();
  const hasExplicitFlatType =
    affiliateCommissionType === 'flat' || commissionType === 'flat_rate' || commissionType === 'fixed';
  const hasStoredFlatAmount =
    Number(normalized?.flat_commission_amount || 0) > 0 ||
    (affiliateCommissionType === 'flat' && Number(normalized?.affiliate_commission_value || 0) > 0);
  if (
    hasExplicitFlatType &&
    Number(normalized?.affiliate_commission_value || 0) <= 0 &&
    Number(normalized?.flat_commission_amount || 0) <= 0 &&
    Number(normalized?.commission_rate || 0) > 0
  ) {
    normalized.affiliate_commission_type = 'flat';
    normalized.affiliate_commission_value = Number(normalized.commission_rate);
    normalized.flat_commission_amount = Number(normalized.commission_rate);
  }
  if (looksLikeCjProduct(normalized)) {
    normalized.source_platform = 'cj';
    normalized.source = normalized.source || 'cj';
    normalized.inventory_source = normalized.inventory_source || 'cj';
    normalized.lineage = normalized.lineage || 'CJ';

    if (!hasExplicitFlatType && !hasStoredFlatAmount && Number(normalized?.commission_rate || 0) > 0) {
      normalized.commission_type = 'flat_rate';
      normalized.affiliate_commission_type = 'flat';
      normalized.affiliate_commission_value = Number(normalized.commission_rate);
      normalized.flat_commission_amount = Number(normalized.commission_rate);
    }
  }

  const normalizedPercent = Number(normalized?.commission_rate || 0);
  const normalizedAffiliateRate = Number(normalized?.affiliate_commission_rate || 0);
  const normalizedAffiliateValue = Number(normalized?.affiliate_commission_value || 0);
  const normalizedFlatAmount = Number(normalized?.flat_commission_amount || 0);
  const hasAnyCommission = normalizedPercent > 0 || normalizedAffiliateRate > 0 || normalizedAffiliateValue > 0 || normalizedFlatAmount > 0;

  if (!hasAnyCommission) {
    normalized.commission_type = 'flat_rate';
    normalized.affiliate_commission_type = 'flat';
    normalized.commission_rate = 0;
    normalized.affiliate_commission_rate = 0;
    normalized.affiliate_commission_value = 0;
  } else if (
    (String(normalized?.affiliate_commission_type || '').trim().toLowerCase() === 'flat' ||
      String(normalized?.commission_type || '').trim().toLowerCase() === 'flat_rate' ||
      String(normalized?.commission_type || '').trim().toLowerCase() === 'fixed') &&
    normalizedPercent <= 0
  ) {
    const displayFlatAmount = normalizedFlatAmount > 0
      ? normalizedFlatAmount
      : normalizedAffiliateValue > 0
        ? normalizedAffiliateValue
        : normalizedAffiliateRate > 0
          ? normalizedAffiliateRate
          : 0;
    if (displayFlatAmount > 0) {
      normalized.commission_rate = displayFlatAmount;
      if (!(normalized.affiliate_commission_rate > 0)) {
        normalized.affiliate_commission_rate = displayFlatAmount;
      }
    }
  }
  return normalized;
};

const isPublicProduct = (product: any) => {
  const status = String(product?.status || '').trim().toLowerCase();
  return isPublicStoreProduct(product);
};

const handler: Handler = async (event) => {
  try {
    const productIdRaw = String(event.queryStringParameters?.id || event.queryStringParameters?.productId || '').trim();
    if (!productIdRaw) return json(400, { ok: false, error: 'Missing id' });
    if (!isUuid(productIdRaw)) return json(400, { ok: false, error: 'Invalid id' });


    const supabaseUrl = requireEnv('SUPABASE_URL', ['VITE_SUPABASE_URL']);
    const serviceRoleKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    // Conservative public fields only.
    let selectFields = [
      'id',
      'title',
      'description',
      'price',
      'currency',
      'images',
      'videos',
      'shipping_options',
      'item_condition',
      'condition_notes',
      'affiliate_enabled',
      'direct_marketplace_listing',
      'requires_shipping',
      'pickup_mode',
      'pickup_state',
      'pickup_zip',
      'local_listing_city',
      'local_listing_standalone',
      'is_digital',
      'restaurant_special',
      'restaurant_window',
      'service_details',
      'track_inventory',
      'shipping_cost',
      'shipping_price',
      'stock_quantity',
      'total_inventory',
      'in_stock',
      'commission_rate',
      'affiliate_commission_rate',
      'commission_type',
      'flat_commission_amount',
      'affiliate_commission_type',
      'affiliate_commission_value',
      'affiliate_payout_amount',
      'supplier_cost_amount',
      'seller_markup_amount',
      'shipping_reserve_amount',
      'influencer_allocation_amount',
      'paypal_processing_allowance',
      'seller_id',
      'average_rating',
      'review_count',
      'tags',
      'created_at',
      'is_active',
      'is_promotable',
      'status',
      'source',
      'source_platform',
      'dropship_provider',
      'inventory_source',
      'cj_product_id',
      'cj_pid',
      'cj_product_code',
      'cj_product_sku',
      'cj_spu',
      'display_search_code',
      'import_status',
      'lineage',
      'seller_ask',
      'seller_amount',
      'seller_ask_price',
      'calculated_customer_price',
      'digital_download_instructions',
      'digital_return_policy_notice',
    ];

    let product: any = null;
    let error: any = null;
    for (let attempt = 0; attempt < 16; attempt += 1) {
      const res = await supabaseAdmin
        .from('products')
        .select(selectFields.join(','))
        .eq('id', productIdRaw)
        .maybeSingle();
      product = res.data;
      error = res.error;
      if (!error) break;
      const missing = extractMissingColumnName(String((error as any)?.message || ''));
      if (missing && selectFields.includes(missing)) {
        if (missing === 'tags') break;
        selectFields = selectFields.filter((field) => field !== missing);
        continue;
      }
      break;
    }

    if (error) {
      return json(500, { ok: false, error: 'Failed to load product', details: (error as any)?.message || String(error) });
    }

    if (!product) {
      return json(404, { ok: false, error: 'Product not found' });
    }
    if (!isPublicProduct(product)) {
      return json(404, { ok: false, error: 'Product not found' });
    }

    const sellerId = String((product as any)?.seller_id || '').trim();

    let sellerName: string | undefined = undefined;
    let storeSettings: any = null;
    let productStorefront: any = null;
    let purchaseAttribution: any = {};
    const requestedStore = String(event.queryStringParameters?.store || '').trim();
    if (requestedStore) {
      const storeQuery = supabaseAdmin.from('storefronts').select('id,owner_id,type,slug').eq('is_active', true);
      const isStoreId = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(requestedStore);
      const { data: requestedStoreRow, error: storeError } = await (isStoreId
        ? storeQuery.eq('id', requestedStore) : storeQuery.eq('slug', requestedStore)).maybeSingle();
      if (storeError) throw new Error(storeError.message);
      if (requestedStoreRow) {
        const { data: placement, error: placementError } = await supabaseAdmin.from('storefront_products')
          .select('product_id,placement_source,source_owner_id').eq('storefront_id', requestedStoreRow.id)
          .eq('product_id', productIdRaw).maybeSingle();
        if (placementError) throw new Error(placementError.message);
        purchaseAttribution = storefrontProductAttribution(requestedStoreRow, placement, product);
      }
    }

    // Generic member stores do not require a dedicated storefronts row.
    // Credit this member as affiliate ONLY when this product was actively
    // selected from the marketplace and belongs to somebody else.
    if (requestedStore && !purchaseAttribution?.affiliate_id && !purchaseAttribution?.storefront_id) {
      const token = requestedStore.toLowerCase();
      const isMemberId = isUuid(token);
      let memberId = '';
      if (isMemberId) {
        const { data: member } = await supabaseAdmin.from('profiles')
          .select('id').or(`id.eq.${token},user_id.eq.${token}`).maybeSingle();
        memberId = String(member?.id || '').trim();
      } else {
        const [{ data: sellerSetting }, { data: affiliateSetting }] = await Promise.all([
          supabaseAdmin.from('store_settings').select('seller_id').eq('subdomain', token).maybeSingle(),
          supabaseAdmin.from('affiliate_store_settings').select('affiliate_id').eq('subdomain', token).maybeSingle(),
        ]);
        memberId = String(sellerSetting?.seller_id || affiliateSetting?.affiliate_id || '').trim();
      }
      if (memberId && memberId !== sellerId) {
        const { data: selected, error: selectedError } = await supabaseAdmin
          .from('affiliate_products')
          .select('id')
          .eq('affiliate_id', memberId)
          .eq('product_id', productIdRaw)
          .eq('is_active', true)
          .limit(1);
        if (selectedError) {
          console.warn('[public-product-get] Member affiliate selection check failed:', selectedError.message);
        } else if (selected?.length && (product as any)?.affiliate_enabled !== false) {
          purchaseAttribution = { affiliate_id: memberId };
        }
      }
    }

    const { data: placementRows } = await supabaseAdmin
      .from('storefront_products')
      .select('storefront_id')
      .eq('product_id', productIdRaw)
      .limit(20);
    const storefrontIds = Array.from(
      new Set((placementRows || []).map((row: any) => String(row?.storefront_id || '').trim()).filter(Boolean))
    );
    if (storefrontIds.length) {
      const { data: storefrontRows } = await supabaseAdmin
        .from('storefronts')
        .select('id,owner_id,name,slug,theme_settings,shipping_policy,return_policy,custom_domain,is_active')
        .in('id', storefrontIds)
        .eq('is_active', true);
      productStorefront = getOwnedProductStorefront(storefrontRows || [], sellerId);
    }

    if (sellerId) {
      const [{ data: seller }, { data: settings }] = await Promise.all([
        supabaseAdmin.from('profiles').select('id,full_name').eq('id', sellerId).maybeSingle(),
        supabaseAdmin
          .from('store_settings')
          .select('store_name, return_policy, shipping_policy, subdomain, custom_domain')
          .eq('seller_id', sellerId)
          .maybeSingle(),
      ]);
      const alias = !seller && product.local_listing_city
        ? (await supabaseAdmin.from('profiles').select('id,full_name').eq('user_id', sellerId).maybeSingle()).data
        : null;
      const name = String(seller?.full_name || alias?.full_name || '').trim();
      if (product.local_listing_standalone === true) {
        productStorefront = null;
        sellerName = name || 'Local Seller';
      } else {
        sellerName = getPublicSellerName(name, settings, productStorefront);
        storeSettings = settings || null;
      }
    }

    const houseBrand = resolveHouseBrandIdentity(
      productStorefront?.slug,
      productStorefront?.theme_settings?.brand_personality
    );
    if (houseBrand?.name) sellerName = houseBrand.name;
    else if (productStorefront?.name) sellerName = String(productStorefront.name).trim();

    if (productStorefront) {
      storeSettings = {
        ...(storeSettings || {}),
        store_name: sellerName,
        subdomain: productStorefront.slug || storeSettings?.subdomain || null,
        custom_domain: productStorefront.custom_domain || null,
        shipping_policy: 'Shipping is shown separately from the product price and added at checkout.',
        return_policy: productStorefront.return_policy || storeSettings?.return_policy || null,
      };
    }

    const waivers = await loadRetailFeeWaiverSellerIds(supabaseAdmin, [sellerId]);
    let normalizedProduct = applyStorefrontProductPricing(normalizeLegacyProduct(product), { zeroPlatformFee: waivers.has(retailSellerKey(sellerId)) });
    const isSupplyLinePlus = looksLikeCjProduct(normalizedProduct);
    if (isSupplyLinePlus) {
      normalizedProduct = sanitizeSupplyLineProduct(normalizedProduct);
    }
    const isDigital = normalizedProduct?.is_digital === true;

    const responseBody = {
      ok: true,
      product: {
        ...hidePublicProductEconomics(normalizedProduct),
        ...(normalizedProduct?.service_details ? { service_details: {
          terms: normalizedProduct.service_details.terms, zipCodes: normalizedProduct.service_details.zipCodes,
        } } : {}),
        ...purchaseAttribution,
        profiles: sellerName ? { full_name: sellerName } : undefined,
        seller_name: sellerName || null,
        storefront_slug: productStorefront?.slug || null,
        shipping_cost: getProductShipping(normalizedProduct),
        shipping_price: getProductShipping(normalizedProduct),
        shipping_options: isDigital || normalizedProduct?.pickup_mode === 'pickup' || normalizedProduct?.restaurant_special === true
          ? []
          : [{
              name: 'Standard shipping',
              cost: getProductShipping(normalizedProduct),
              ...getProductShippingTiming(normalizedProduct),
              ...(isSupplyLinePlus ? { estimated_days: 'Confirmed for your address at checkout' } : {}),
              included_in_price: false,
              ...(getCombinedShippingPolicy(normalizedProduct) ? { bundle_shipping: true, additional_item_cost: getCombinedShippingPolicy(normalizedProduct)!.additionalItemCost } : {}),
            }],
      },
      store_settings: storeSettings,
    };

    return json(200, responseBody);
  } catch (e) {
    if (e instanceof RetailPricingUnavailable) return json(503, { ok: false, error: e.message });
    return json(500, { ok: false, error: 'Unexpected error', details: e instanceof Error ? e.message : String(e) });
  }
};

export { handler };
