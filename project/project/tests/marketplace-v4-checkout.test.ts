import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { quoteMarketplaceV4Purchase, marketplaceV4AdvertisedUnitCents, MARKETPLACE_ITEM_PRICING_V4 } from '../shared/marketplaceOrderV4';
import { applyCanonicalProductPricing, applyStorefrontProductPricing } from '../shared/productPricing';
import { getBuyerFacingProductPrice } from '../src/utils/buyerPrice';
import { refreshCartPublishedPrices } from '../src/utils/cartPublishedPrices';

const fixture = vi.hoisted(() => ({
  products: [] as any[], writes: [] as {table:string, payload:any}[],
  createOrder: vi.fn(async () => ({providerOrderId:'MOCK-PAYPAL-ORDER'})),
}));
vi.mock('../netlify/functions/_lib/supabase', () => ({
  createSupabaseAdmin: () => ({
    from: (table:string) => {
      let filtered = fixture.products;
      const query:any = {
        select: () => query,
        in: (_key:string, ids:string[]) => { filtered = fixture.products.filter(p => ids.includes(p.id)); return query; },
        eq: () => query, lte: () => query, ilike: () => query,
        limit: () => query, order: () => query,
        maybeSingle: async () => ({data:null,error:null}),
        insert: async (payload:any) => { fixture.writes.push({table,payload}); return {error:null}; },
        update: (payload:any) => { fixture.writes.push({table,payload}); return query; },
        delete: () => query,
        then: (resolve:any) => resolve({data:table === 'products' ? filtered : [], error:null}),
      };
      return query;
    },
    rpc: async () => ({data:null,error:null}),
  }),
}));
vi.mock('../netlify/functions/_lib/paypal', () => ({
  getPayPalEnv: async () => 'sandbox', isPayPalEnabled: () => true, paypalRequestId: (id:string) => id,
}));
vi.mock('../netlify/functions/_lib/providers', () => ({
  getPaymentProvider: () => ({createOrder:fixture.createOrder}),
}));
vi.mock('../netlify/functions/_lib/retailFeeWaiver', () => ({
  loadRetailFeeWaiverSellerIds: async () => new Set(), retailSellerKey: (id:string) => id,
}));
vi.mock('../netlify/functions/_lib/ambassador-eligibility', () => ({loadAmbassadorProfile: async () => null}));
vi.mock('../netlify/functions/_lib/influencer-referrals', () => ({resolveRecruiterInfluencerId: async () => null}));
vi.mock('../netlify/functions/_lib/storefront-affiliate-attribution', () => ({resolvePlacedStorefrontAffiliate: async () => null}));
import { handler } from '../netlify/functions/paypal-create-order';

const ID = 'a1d548d5-b1c8-4f02-8ae0-94d8b43d7a10';
const SELLER = 'a1d548d5-b1c8-4f02-8ae0-94d8b43d7a11';
function catalog(askCents:number, shippingCents = 0) {
  const advertised = marketplaceV4AdvertisedUnitCents(askCents);
  return {
    id: ID, seller_id: SELLER, title:'Handmade pottery', is_active:true, status:'active',
    affiliate_enabled:false, direct_marketplace_listing:true, track_inventory:false, pickup_mode:'shipping',
    requires_shipping:true, is_digital:false, marketplace_pricing_version:MARKETPLACE_ITEM_PRICING_V4,
    seller_ask:askCents/100, seller_amount:askCents/100, seller_ask_price:askCents/100,
    calculated_customer_price:(advertised+shippingCents)/100, price:(advertised+shippingCents)/100,
    shipping_price:shippingCents/100, shipping_reserve_amount:shippingCents/100,
  };
}
function body(product:any, qty = 1) {
  return {
    context:{seller_id:SELLER},
    cart:{currency:'USD',shipping_amount:0,tax_amount:0, line_items:[{
      product_id:ID, qty, displayed_unit_price:getBuyerFacingProductPrice(product)
    }]},
    shipping_info:{country:'US',state:'IA',zip:'52501'}
  };
}
async function checkout(payload:any) {
  const result:any = await handler({httpMethod:'POST',headers:{},body:JSON.stringify(payload)} as any, {} as any);
  return {status:result.statusCode, ...JSON.parse(result.body)};
}

describe('actual V4 catalog-to-review-to-mock-PayPal checkout', () => {
  beforeEach(() => {
    fixture.products=[];fixture.writes=[];fixture.createOrder.mockClear();
    vi.stubEnv('BEEZIO_MARKETPLACE_ITEM_PRICING_V2','true');
    vi.stubEnv('BEEZIO_MARKETPLACE_ORDER_PRICING_V4','true');
    vi.stubEnv('BEEZIO_FOUNDING_PURCHASE_ATTRIBUTION_V1','false');
    vi.stubEnv('PAYPAL_SANDBOX_CLIENT_ID','synthetic-not-a-credential');
    vi.stubEnv('PAYPAL_SANDBOX_CLIENT_SECRET','synthetic-not-a-credential');
    vi.stubEnv('PAYMENT_TAX_RATES_JSON','{}');
    vi.stubEnv('PAYMENT_TAX_RATE','0.07');
    vi.stubEnv('DISABLE_TAX_COLLECTION','true');
    vi.stubGlobal('fetch',vi.fn(() => {throw new Error('NO EXTERNAL NETWORK IN CHECKOUT TEST')}));
  });
  afterEach(() => {vi.unstubAllEnvs();vi.unstubAllGlobals()});
  it.each([[500,0,584,0],[1500,0,1860,225],[500,300,0,0]])(
    'retains seller ask %i and exact catalog/cart/checkout pricing',
    async (askCents,shippingCents,expectedTotal,expectedFee) => {
      const product=catalog(askCents,shippingCents);fixture.products=[product];
      const canonical=applyCanonicalProductPricing(product);
      const storefront=applyStorefrontProductPricing(product);
      expect(canonical.calculated_customer_price).toBe(product.calculated_customer_price);
      expect(storefront.calculated_customer_price).toBe(product.calculated_customer_price);
      expect(canonical.seller_ask).toBe(askCents/100);
      const advertised=marketplaceV4AdvertisedUnitCents(askCents)/100;
      expect(getBuyerFacingProductPrice(canonical)).toBe(advertised);
      expect(refreshCartPublishedPrices([{productId:ID,quantity:1,price:1}],new Map([[ID,advertised]]))[0].price).toBe(advertised);
      const request=body(canonical);
      const initial=await checkout(request);
      expect(initial).toMatchObject({status:409,code:'REVIEW_MARKETPLACE_TOTAL'});
      const expected=quoteMarketplaceV4Purchase({items:[{askCents,quantity:1}],shippingCents,taxCents:0});
      expect(initial.quote).toMatchObject({subtotal:askCents/100,platform_fee:expectedFee/100,
        shipping:shippingCents/100,tax:0,total:expected.totalCents/100});
      if (!shippingCents) expect(initial.quote.total).toBe(expectedTotal/100);
      expect(fixture.writes).toEqual([]);expect(fixture.createOrder).not.toHaveBeenCalled();
      const confirmed={...request,cart:{...request.cart,reviewed_order_total:initial.quote.total,
        shipping_amount:initial.quote.shipping,tax_amount:initial.quote.tax}};
      const final=await checkout(confirmed);
      expect(final).toMatchObject({status:200,total_charged:expected.totalCents/100,pricing_version:'marketplace-order-v4'});
      const frozen=fixture.writes.find(w=>w.table==='orders' && w.payload.marketplace_v4_fee_cents!==undefined)?.payload;
      expect(frozen).toMatchObject({marketplace_v4_fee_cents:expectedFee,marketplace_order_processing_cents:expected.processingAllowanceCents,total_charged:expected.totalCents/100});
      expect(fixture.writes.find(w=>w.table==='order_items')?.payload[0]).toMatchObject({seller_ask_amount:askCents/100,computed_listing_price:(askCents+shippingCents)/100});
      const providerArgs:any=fixture.createOrder.mock.calls[0][0];
      expect(providerArgs.subtotal + providerArgs.shipping + providerArgs.tax).toBeCloseTo(expected.totalCents/100,2);
      expect(providerArgs.items.reduce((sum:number,item:any)=>sum+item.quantity*item.unit_amount,0)).toBeCloseTo(providerArgs.subtotal,2);
      expect(fixture.createOrder).toHaveBeenCalledTimes(1);
    }
  );
  it('rejects stale and unreviewed totals before provider or order creation', async () => {
    const product=catalog(500);fixture.products=[product];
    const stale=body({...product,calculated_customer_price:5});
    expect(await checkout(stale)).toMatchObject({status:409});
    const request=body(product);
    expect(await checkout({...request,cart:{...request.cart,reviewed_order_total:1}})).toMatchObject({status:409,code:'REVIEW_MARKETPLACE_TOTAL'});
    expect(fixture.writes).toEqual([]);expect(fixture.createOrder).not.toHaveBeenCalled();
  });
  it('rejects a disabled policy', async () => {
    const product=catalog(500);fixture.products=[product];
    vi.stubEnv('BEEZIO_MARKETPLACE_ORDER_PRICING_V4','false');
    expect(await checkout(body(product))).toMatchObject({status:503});
    expect(fixture.writes).toEqual([]);expect(fixture.createOrder).not.toHaveBeenCalled();
  });
  it.each([[500,false],[1500,true]])('freezes founding attribution only for positive fee V4 (%i)', async (ask, enabled) => {
    vi.stubEnv('BEEZIO_FOUNDING_PURCHASE_ATTRIBUTION_V1','true');
    const product=catalog(ask);fixture.products=[product];
    const request=body(product);
    const preview=await checkout(request);
    expect(preview).toMatchObject({status:409,code:'REVIEW_MARKETPLACE_TOTAL'});
    const paid=await checkout({...request,cart:{...request.cart,reviewed_order_total:preview.quote.total,
      shipping_amount:preview.quote.shipping,tax_amount:preview.quote.tax}});
    expect(paid).toMatchObject({status:200,pricing_version:'marketplace-order-v4'});
    const order=fixture.writes.find(w=>w.table==='orders' && w.payload.marketplace_v4_fee_cents!==undefined)?.payload;
    expect(Boolean(order.founding_auto_attribution_v1)).toBe(enabled);
    expect(fixture.createOrder).toHaveBeenCalledTimes(1);
  });
  it('recalculates one fee for quantity and seller-defined shipping plus tax', async () => {
    vi.stubEnv('DISABLE_TAX_COLLECTION','false');
    const product=catalog(500,300);fixture.products=[product];
    const result=await checkout(body(product,2));
    expect(result).toMatchObject({status:409,code:'REVIEW_MARKETPLACE_TOTAL'});
    expect(result.quote).toMatchObject({subtotal:10,platform_fee:2.25,shipping:6,tax:1.28,
      total:quoteMarketplaceV4Purchase({items:[{askCents:500,quantity:2}],shippingCents:600,taxCents:128}).totalCents/100});
    expect(fixture.createOrder).not.toHaveBeenCalled();
  });
});
