import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { expect, it } from 'vitest';
import { matchesMarketplacePayment, marketplaceAdvertisedItemPriceV2 } from '../shared/marketplaceSaleV2';
import { applyCanonicalProductPricing } from '../shared/productPricing';
import { buildPayPalLedgerPlan } from '../server/payments/paypalPayoutLedger';

it('keeps legacy orders unchanged and prevents buyer overwrite of the server order terms', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role authenticated; create role service_role; create table products(id int primary key);
      create table orders(id int primary key, payment_status text,
        total_charged numeric, total_amount numeric, subtotal_listing numeric, shipping_amount numeric, tax_amount numeric,
        currency text, seller_id uuid, partner_id uuid, buyer_id uuid, provider_order_id text, provider_capture_id text); grant select, insert, update on orders to authenticated, service_role;
      insert into orders(id,payment_status) values (1,'unpaid');`);
    await db.exec(readFileSync('supabase/migrations/20261208125200_marketplace_item_pricing_version.sql', 'utf8'));
    expect((await db.query('select marketplace_pricing_version from orders where id=1')).rows).toEqual([{ marketplace_pricing_version: null }]);
    await db.exec('set role authenticated');
    await expect(db.exec("insert into orders(id,marketplace_pricing_version) values (2,'marketplace-item-v2')"))
      .rejects.toThrow(/Only the payment server/);
    await db.exec('set role service_role');
    await db.exec("insert into orders(id,marketplace_pricing_version) values (2,'marketplace-item-v2')");
    await db.exec("update orders set payment_status='paid' where id=2");
    await expect(db.exec("update orders set marketplace_pricing_version=null where id=2")).rejects.toThrow(/immutable/);
    await db.exec('set role authenticated');
    await expect(db.exec("update orders set total_charged=1 where id=2")).rejects.toThrow(/Only the payment server/);
    await expect(db.exec("update orders set marketplace_buyer_referrer_id='00000000-0000-4000-8000-000000000001' where id=2"))
      .rejects.toThrow(/immutable/);
  } finally {
    await db.close();
  }
});

it('uses one amount in the listing, approved payment, payout and full refund check', () => {
  const quote = marketplaceAdvertisedItemPriceV2({
    itemPriceCents: 3000, processingAllowanceFixedCents: 60, processingAllowanceBasisPoints: 399,
  });
  const amount = quote.advertisedItemPriceCents / 100;
  const product = applyCanonicalProductPricing({ seller_ask: 30, affiliate_payout_amount: 4, price: amount,
    calculated_customer_price: amount, marketplace_pricing_version: 'marketplace-item-v2' });
  expect(product.price).toBe(34.74);
  const plan = buildPayPalLedgerPlan({
    orderId: '1', providerOrderId: '2', providerCaptureId: '3', paidAt: '2026-12-08', holdReleaseAt: '2026-12-22',
    pricingVersion: 'marketplace-item-v2', currency: 'USD', sellerId: 'seller', partnerId: 'affiliate',
    affiliateSource: 'external', sellerInfluencerId: 'seller-referrer', buyerReferrerId: 'buyer-referrer',
    paypalFeeAmount: 1.99, items: [{
      id: '1', quantity: 1, seller_ask_amount: 30, partner_rate: 4 / 30, computed_listing_price: amount,
      affiliate_payout_amount: 4, platform_fee_amount: 2.75, paypal_processing_allowance: quote.processingAllowanceCents / 100,
    }],
  });
  const lockedTotal = Number(plan.payees[0].snapshot.total_charged);
  expect(lockedTotal).toBe(product.price);
  expect(plan.payees.map(p => p.amount)).toEqual([26, 4, 1, 0.5]);
  expect(matchesMarketplacePayment(lockedTotal, 'USD', { value: '34.74', currency_code: 'USD' })).toBe(true);
  expect(matchesMarketplacePayment(lockedTotal, 'USD', { value: '34.73', currency_code: 'USD' })).toBe(false);
  expect(matchesMarketplacePayment(lockedTotal, 'USD', { value: '34.74', currency_code: 'CAD' })).toBe(false);
  expect(matchesMarketplacePayment(lockedTotal, 'USD', { value: '4.00', currency_code: 'USD' })).toBe(false);
});
