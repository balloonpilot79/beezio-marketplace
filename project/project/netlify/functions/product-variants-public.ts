import { isDigitalCommercePaused } from '../../shared/digitalCommerce';
import { applyCanonicalProductPricing } from '../../shared/productPricing';
import { loadRetailFeeWaiverSellerIds, RetailPricingUnavailable, retailSellerKey } from './_lib/retailFeeWaiver';
import { hidePublicProductEconomics } from '../../shared/publicProductEconomics';
import type { Handler } from '@netlify/functions';
import { createClient } from '@supabase/supabase-js';
import { isSupplyLineProduct, sanitizeSupplyLineVariant } from '../../shared/publicSupplyLineProduct';

const defaultHeaders = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
} as const;

function json(statusCode: number, body: unknown) {
  return {
    statusCode,
    headers: defaultHeaders,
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

const handler: Handler = async (event) => {
  try {
    if (event.httpMethod === 'OPTIONS') return json(200, {});
    if (event.httpMethod !== 'GET' && event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

    const query = event.queryStringParameters || {};
    const body = event.body ? JSON.parse(event.body) : {};
    const productId = String(query.productId || (body as any)?.productId || '').trim();

    if (!productId) return json(400, { error: 'productId is required' });

    const supabaseUrl = requireEnv('SUPABASE_URL', ['VITE_SUPABASE_URL']);
    const serviceRoleKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

    const billingLive = process.env.BEEZIO_B2B_DEPLOY_ENABLED === 'true';
    const [{ data, error }, { data: rawProduct, error: productError }] = await Promise.all([
      supabaseAdmin
        .from('product_variants')
        .select('*')
        .eq('product_id', productId)
        .eq('is_active', true)
        .order('created_at', { ascending: true }),
      supabaseAdmin
        .from('products')
        .select(billingLive ? '*' : 'id,is_digital,source,source_platform,dropship_provider,inventory_source,lineage,cj_product_id,cj_pid,cj_spu,images')
        .eq('id', productId)
        .maybeSingle(),
    ]);

    if (error) return json(500, { error: error.message });

    // The parent product is retrieved server-side. No supplied seller ID or
    // price can grant eligibility, and private economics never leave this endpoint.
    if (billingLive && productError) throw new RetailPricingUnavailable();
    const product = rawProduct as any;
    if (isDigitalCommercePaused(product)) return json(404, { error: 'Product not found' });
    const sellerKey = retailSellerKey(product?.seller_id);
    const eligible = (await loadRetailFeeWaiverSellerIds(supabaseAdmin, [sellerKey])).has(sellerKey);
    const variants = Array.isArray(data) ? data : [];
    return json(200, {
      variants: variants.map((variant: any) => {
        let result = variant || {};
        const supplyLine = isSupplyLineProduct(product);
        if (eligible && product) {
          const isCjCheckout = [
            variant?.source, variant?.source_platform, variant?.inventory_source,
            product.source_platform, product.inventory_source, product.dropship_provider, product.lineage,
          ].some((source) => ['cj', 'supplyline plus', 'supplyline_plus'].includes(String(source || '').trim().toLowerCase()));
          const variantAsk = Number(result.seller_payout_amount);
          const pricingInput = isCjCheckout
            ? {
                ...product,
                ...(Number.isFinite(variantAsk) && variantAsk > 0 ? { seller_ask: variantAsk } : {}),
                affiliate_payout_amount: result.affiliate_payout_amount ?? product.affiliate_payout_amount,
                shipping_reserve_amount: result.shipping_reserve_amount ?? product.shipping_reserve_amount,
              }
            : product;
          const repriced = applyCanonicalProductPricing(pricingInput, { zeroPlatformFee: true });
          if (repriced.seller_ask > 0) {
            result = {
              ...result,
              price: repriced.price,
              calculated_customer_price: repriced.price,
              ...(result.retail_price_cents != null ? { retail_price_cents: Math.round(repriced.price * 100) } : {}),
            };
          }
        }
        return hidePublicProductEconomics(supplyLine ? sanitizeSupplyLineVariant(result) : result);
      }),
    });
  } catch (err) {
    if (err instanceof RetailPricingUnavailable) return json(503, { error: err.message });
    const message = err instanceof Error ? err.message : 'Failed to load variants';
    return json(500, { error: message });
  }
};

export { handler };
