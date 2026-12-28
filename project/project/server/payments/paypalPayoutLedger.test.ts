import { describe, expect, it } from 'vitest';
import { computeFixedTierPricing } from '../../shared/customerPrice';
import { buildPayPalLedgerPlan, summarizePayeeSnapshots } from './paypalPayoutLedger';

const makeInput = (overrides: Record<string, unknown> = {}) => {
  const pricing = computeFixedTierPricing({ supplierCost: 23.8, sellerMarkup: 10, affiliatePayout: 5, shippingIncluded: 6.2 });
  return { orderId:'order-1', currency:'USD', providerOrderId:'paypal-order-1', providerCaptureId:'capture-1', paidAt:'2026-03-27T12:00:00.000Z', holdReleaseAt:'2026-04-10T12:00:00.000Z', sellerId:'seller-1', partnerId:'affiliate-1', sellerInfluencerId:'influencer-1', partnerInfluencerId:'influencer-2', subtotalListing:pricing.finalAdvertisedPrice, shippingAmount:0, taxAmount:0, items:[{id:'item-1',quantity:1,seller_ask_amount:pricing.sellerPayout,partner_rate:pricing.affiliatePayout/pricing.sellerPayout,computed_listing_price:pricing.finalAdvertisedPrice,supplier_cost_amount:pricing.supplierCost,seller_markup_amount:pricing.sellerMarkup,affiliate_payout_amount:pricing.affiliatePayout,shipping_reserve_amount:pricing.shippingIncluded,influencer_allocation_amount:pricing.influencerAllocation,platform_fee_amount:pricing.platformFee,paypal_processing_allowance:pricing.paypalProcessingAllowance,product_title:'Fixed-tier product',product_id:'product-1'}],...overrides };
};

describe('buildPayPalLedgerPlan fixed-tier accounting', () => {
  it('preserves every seller-controlled payout bucket',()=>{const plan=buildPayPalLedgerPlan(makeInput());expect(plan.aggregate.sellerEarnings).toBe(40);expect(plan.aggregate.partnerEarnings).toBe(5);expect(plan.aggregate.influencerEarnings).toBe(2);expect(plan.aggregate.beezioFeeGross).toBe(2.44);expect(plan.aggregate.beezioFeeNet).toBe(2.44);expect(plan.payees.map(row=>`${row.payeeRole}:${row.amount}`)).toEqual(['SELLER:40','PARTNER:5','INFLUENCER:1','INFLUENCER:1']);});
  it('funds the buyer referral from Beezio for each unit and combines payouts to the same Ambassador', () => {
    const input = makeInput();
    input.items[0].quantity = 3;
    const baseline = buildPayPalLedgerPlan(input);
    const plan = buildPayPalLedgerPlan({ ...input, buyerReferrerId: 'influencer-1' });

    expect(plan.aggregate.sellerEarnings).toBe(baseline.aggregate.sellerEarnings);
    expect(plan.aggregate.partnerEarnings).toBe(baseline.aggregate.partnerEarnings);
    expect(plan.aggregate.beezioFeeGross).toBe(baseline.aggregate.beezioFeeGross);
    expect(plan.aggregate.beezioFeeNet).toBe(Number((baseline.aggregate.beezioFeeNet - 0.75).toFixed(2)));
    expect(plan.aggregate.beezioProfit).toBe(Number((baseline.aggregate.beezioProfit - 0.75).toFixed(2)));
    expect(plan.payees.filter(row => row.payeeUserId === 'influencer-1').map(row => row.amount)).toEqual([3.75]);
    expect(plan.moneyEntries.filter(row => row.metadata.source === 'buyer_referral')).toMatchObject([
      { sourceKey: 'order-1:item-1:buyer_referral:influencer-1', netAmount: 0.75, status: 'held' },
    ]);
    expect(plan.payees[0].snapshot.total_charged).toBe(baseline.payees[0].snapshot.total_charged);
  });

  it('pays the shopper referrer even when that referrer is also the seller, without consuming seller proceeds', () => {
    const plan = buildPayPalLedgerPlan(makeInput({
      sellerId: 'jason', partnerId: null, sellerInfluencerId: null, partnerInfluencerId: null,
      buyerReferrerId: 'jason', subtotalListing: 2.46, taxAmount: 0.17, paypalFeeAmount: 0.37,
      items: [{ id: 'digital', quantity: 1, seller_ask_amount: 0.50, computed_listing_price: 2.46,
        affiliate_payout_amount: 0, shipping_reserve_amount: 0, influencer_allocation_amount: 0.50,
        platform_fee_amount: 0.75, paypal_processing_allowance: 0.71, product_title: 'TEST — 50¢ Tracking Test' }],
    }));
    expect(plan.payees.map(row => [row.payeeRole, row.payeeUserId, row.amount])).toEqual([
      ['SELLER', 'jason', 0.50], ['INFLUENCER', 'jason', 0.25],
    ]);
    expect(plan.aggregate.beezioFeeGross).toBe(0.75);
    expect(plan.aggregate.beezioProfit).toBe(1.34);
    expect(plan.moneyEntries.reduce((sum, row) => sum + Math.round(row.netAmount * 100), 0)).toBe(263);
    expect(plan.moneyEntries.filter(row => row.metadata.source === 'buyer_referral')).toHaveLength(1);
  });

  it('skips buyer rewards on lines with no eligible platform fee', () => {
    const input = makeInput();
    input.items[0].platform_fee_amount = 0;
    const plan = buildPayPalLedgerPlan({ ...input, buyerReferrerId: 'buyer-recruiter' });
    expect(plan.payees.some(row => row.payeeUserId === 'buyer-recruiter')).toBe(false);
    expect(plan.moneyEntries.some(row => row.metadata.source === 'buyer_referral')).toBe(false);
  });

  it('settles retailer orders with no platform fee while retaining the seller and product affiliate amounts', () => {
    const pricing = computeFixedTierPricing({ sellerPayout: 35, affiliatePayout: 5, shippingIncluded: 4, zeroPlatformFee: true });
    const plan = buildPayPalLedgerPlan(makeInput({
      subtotalListing: pricing.finalAdvertisedPrice,
      items: [{ id: 'retailer-item', quantity: 1, seller_ask_amount: 35, computed_listing_price: pricing.finalAdvertisedPrice,
        affiliate_payout_amount: 5, shipping_reserve_amount: 4, influencer_allocation_amount: pricing.influencerAllocation,
        platform_fee_amount: pricing.platformFee, paypal_processing_allowance: pricing.paypalProcessingAllowance }],
    }));
    expect(plan.aggregate.beezioFeeGross).toBe(0);
    expect(plan.aggregate.sellerEarnings).toBe(39);
    expect(plan.aggregate.partnerEarnings).toBe(5);
  });

  it('keeps each unfilled influencer slot with Beezio',()=>{const plan=buildPayPalLedgerPlan(makeInput({sellerInfluencerId:null,partnerInfluencerId:null}));expect(plan.aggregate.influencerEarnings).toBe(0);expect(plan.aggregate.notes).toContain('influencer_bonus_retained_total=2.00');expect(plan.aggregate.beezioProfit).toBe(4.44);});
  it('retains the fixed affiliate allocation for a direct marketplace purchase',()=>{const plan=buildPayPalLedgerPlan(makeInput({partnerId:null,affiliateSource:'beezio',sellerInfluencerId:null,partnerInfluencerId:null}));expect(plan.aggregate.partnerEarnings).toBe(0);expect(plan.aggregate.beezioProfit).toBe(9.44);expect(plan.aggregate.notes).toContain('affiliate_payout_retained_total=5.00');expect(plan.aggregate.notes).toContain('affiliate_source=beezio');expect(plan.moneyEntries.find(row=>row.payeeType==='affiliate')).toBeUndefined();expect(plan.moneyEntries.find(row=>row.payeeType==='beezio')?.metadata.affiliate_payout_retained_total).toBe(5);});
  it('rolls the affiliate allocation into the seller payout for a seller self-sale',()=>{const plan=buildPayPalLedgerPlan(makeInput({partnerId:'seller-1',affiliateSource:'seller_self',sellerInfluencerId:null,partnerInfluencerId:null}));expect(plan.aggregate.sellerEarnings).toBe(45);expect(plan.aggregate.partnerEarnings).toBe(0);expect(plan.payees.map(row=>`${row.payeeRole}:${row.amount}`)).toEqual(['SELLER:45']);expect(plan.aggregate.notes).toContain('affiliate_payout_paid_to_seller_total=5.00');expect(plan.moneyEntries.find(row=>row.payeeType==='affiliate' && row.payeeId==='seller-1')?.grossAmount).toBe(5);});
  it('uses the seller ask for the small-item influencer tier',()=>{const pricing=computeFixedTierPricing({sellerPayout:15});const plan=buildPayPalLedgerPlan(makeInput({partnerId:null,partnerInfluencerId:null,subtotalListing:pricing.finalAdvertisedPrice,items:[{id:'item-low',quantity:1,seller_ask_amount:15,partner_rate:0,computed_listing_price:pricing.finalAdvertisedPrice,affiliate_payout_amount:0,shipping_reserve_amount:0,influencer_allocation_amount:pricing.influencerAllocation,platform_fee_amount:pricing.platformFee,paypal_processing_allowance:pricing.paypalProcessingAllowance}]}));expect(pricing.finalAdvertisedPrice).toBeLessThan(20);expect(plan.aggregate.influencerEarnings).toBe(0.5);expect(plan.aggregate.beezioFeeGross).toBe(1.75);});
  it('uses the full tax-inclusive capture amount for actual PayPal cost',()=>{const plan=buildPayPalLedgerPlan(makeInput({taxAmount:3.62,paypalFeeAmount:null}));expect(plan.aggregate.paypalFeeEstimate).toBe(2.82);expect(plan.aggregate.sellerEarnings).toBe(40);expect(plan.aggregate.partnerEarnings).toBe(5);expect(plan.aggregate.beezioFeeNet).toBe(2.44);});
  it('uses PayPal capture fee data without reducing platform earnings',()=>{const plan=buildPayPalLedgerPlan(makeInput({paypalFeeAmount:3.12}));expect(plan.aggregate.paypalFeeEstimate).toBe(3.12);expect(plan.aggregate.beezioFeeGross).toBe(2.44);expect(plan.aggregate.beezioFeeNet).toBe(2.44);expect(plan.moneyEntries.find(row=>row.payeeType==='processor_fee')?.grossAmount).toBe(3.12);});
  it('freezes itemized cost, markup, shipping, affiliate, and fee data',()=>{const plan=buildPayPalLedgerPlan(makeInput());const snapshot=plan.payees[0].snapshot as any;expect(snapshot.items[0]).toMatchObject({supplier_cost_amount:23.8,seller_markup_amount:10,shipping_reserve_amount:6.2,partner_line_total:5,beezio_fee_gross_line_total:2.44});expect(snapshot.provider_capture_id).toBe('capture-1');});
});

describe('summarizePayeeSnapshots',()=>{const rows=[{payee_user_id:'seller-1',payee_role:'SELLER' as const,amount:100,status:'PENDING_HOLD',hold_release_at:'2026-04-10T12:00:00.000Z'},{payee_user_id:'seller-1',payee_role:'SELLER' as const,amount:25,status:'READY_TO_PAY',hold_release_at:'2026-04-01T12:00:00.000Z'},{payee_user_id:'seller-1',payee_role:'SELLER' as const,amount:15,status:'PAID',paid_at:'2026-04-15T12:00:00.000Z'},{payee_user_id:'seller-1',payee_role:'SELLER' as const,amount:10,status:'ON_HOLD_DISPUTE'}];it('splits pending, on-hold, available, and paid totals',()=>{expect(summarizePayeeSnapshots(rows,'seller-1','SELLER')).toEqual({pending:100,onHold:10,available:25,paid:15,nextReleaseAt:'2026-04-10T12:00:00.000Z',total:150});});it('is idempotent and excludes canceled rows',()=>{const withCanceled=[...rows,{payee_user_id:'seller-1',payee_role:'SELLER' as const,amount:40,status:'CANCELED'}];const first=summarizePayeeSnapshots(withCanceled,'seller-1','SELLER');const second=summarizePayeeSnapshots(withCanceled,'seller-1','SELLER');expect(second).toEqual(first);expect(second.total).toBe(150);});});

describe('all-party conservation of buyer funds', () => {
  it.each([
    { partnerId:'affiliate-1',sellerInfluencerId:'influencer-1',partnerInfluencerId:'influencer-2' },
    { partnerId:null,sellerInfluencerId:null,partnerInfluencerId:null },
    { partnerId:'seller-1',affiliateSource:'seller_self',sellerInfluencerId:'influencer-1',partnerInfluencerId:'influencer-1' },
    { paypalFeeAmount:8 },
    { shippingAmount:5,taxAmount:3.62 },
  ])('allocates exactly the customer charge across seller, affiliate, influencer, Beezio, tax, and PayPal: %j', overrides => {
    const input = makeInput(overrides); const plan = buildPayPalLedgerPlan(input);
    const allocated = Math.round(plan.moneyEntries.reduce((sum, entry) => sum + entry.netAmount, 0) * 100) / 100;
    expect(allocated).toBe(Math.round((input.subtotalListing + input.shippingAmount + input.taxAmount) * 100) / 100);
    expect(plan.moneyEntries.find(row => row.payeeType === 'shipping')?.netAmount).toBe(0);
    const sellerMoney = plan.moneyEntries.filter(row => row.payeeType === 'seller' || (row.payeeType === 'affiliate' && row.payeeId === input.sellerId)).reduce((sum,row) => sum + row.netAmount,0);
    expect(Math.round(sellerMoney * 100)/100).toBe(plan.aggregate.sellerEarnings);
  });
  it('records an actual processing-cost overrun against Beezio profit without reducing promised role payouts', () => {
    const normal = buildPayPalLedgerPlan(makeInput()); const expensive = buildPayPalLedgerPlan(makeInput({paypalFeeAmount:8}));
    expect(expensive.aggregate.sellerEarnings).toBe(normal.aggregate.sellerEarnings);
    expect(expensive.aggregate.partnerEarnings).toBe(normal.aggregate.partnerEarnings);
    expect(expensive.aggregate.influencerEarnings).toBe(normal.aggregate.influencerEarnings);
    expect(expensive.aggregate.beezioProfit).toBeLessThan(normal.aggregate.beezioProfit);
  });
});

describe('shipping charged separately', () => {
  it.each([1, 3])('preserves all payouts and reconciles the order with quantity %s', quantity => {
    const input = makeInput();
    input.items[0].quantity = quantity;
    input.subtotalListing = Math.round((input.subtotalListing - 6.2) * quantity * 100) / 100;
    input.shippingAmount = 6.2 * quantity;
    const plan = buildPayPalLedgerPlan(input);
    const legacy = makeInput();
    legacy.items[0].quantity = quantity;
    legacy.subtotalListing *= quantity;
    const original = buildPayPalLedgerPlan(legacy);
    expect(plan.aggregate).toEqual({ ...original.aggregate, grossAmount: input.subtotalListing });
    expect(plan.moneyEntries.filter(row => row.payeeType === 'seller')).toEqual(original.moneyEntries.filter(row => row.payeeType === 'seller'));
    const allocated = plan.moneyEntries.reduce((total, row) => total + row.netAmount, 0);
    expect(Math.round(allocated * 100) / 100).toBe(Math.round((input.subtotalListing + input.shippingAmount) * 100) / 100);
    expect(plan.payees[0].snapshot.subtotal_listing).toBe(input.subtotalListing);
    expect(plan.payees[0].snapshot.shipping_amount).toBe(input.shippingAmount);
  });
});


describe('platform affordability policy', () => {
  it.each([3, 10, 25, 75, 150, 500])('keeps all promised payouts covered for seller ask $%s', sellerAsk => {
    const pricing = computeFixedTierPricing({ sellerPayout: sellerAsk, affiliatePayout: 0.5, shippingIncluded: 4 });
    const input = makeInput({ subtotalListing: pricing.finalAdvertisedPrice, items: [{ quantity: 1, seller_ask_amount: sellerAsk, computed_listing_price: pricing.finalAdvertisedPrice, affiliate_payout_amount: 0.5, shipping_reserve_amount: 4, influencer_allocation_amount: pricing.influencerAllocation, platform_fee_amount: pricing.platformFee, paypal_processing_allowance: pricing.paypalProcessingAllowance }] });
    const plan = buildPayPalLedgerPlan(input);
    expect(plan.aggregate.sellerEarnings).toBe(sellerAsk + 4);
    expect(plan.aggregate.partnerEarnings).toBe(0.5);
    expect(plan.aggregate.influencerEarnings).toBe(pricing.influencerAllocation);
    expect(plan.aggregate.beezioProfit).toBeGreaterThanOrEqual(pricing.platformFee);
    expect(Math.round(plan.moneyEntries.reduce((sum, row) => sum + row.netAmount, 0) * 100) / 100).toBe(pricing.finalAdvertisedPrice);
  });
  it('honors the original fee and payouts on previously placed orders', () => {
    const input = makeInput({ subtotalListing: 51.67 });
    input.items[0].computed_listing_price = 51.67;
    input.items[0].platform_fee_amount = 2;
    input.items[0].paypal_processing_allowance = 2.67;
    const plan = buildPayPalLedgerPlan(input);
    expect(plan.aggregate.beezioFeeGross).toBe(2);
    expect(plan.aggregate.sellerEarnings).toBe(40);
    expect(plan.aggregate.partnerEarnings).toBe(5);
    expect(plan.aggregate.influencerEarnings).toBe(2);
  });
});

// Checkout stores the agreed amounts so later fee changes cannot rewrite a sale.
describe('shirt pricing and historical fee snapshots', () => {
  it.each([[14.20,5.99],[12.20,7.99]])('reconciles $29.99 shirts with ask %s and shipping %s', (ask, shipping) => {
    const pricing = computeFixedTierPricing({sellerPayout:ask,affiliatePayout:5,shippingIncluded:shipping});
    const input = makeInput({subtotalListing:29.99-shipping,shippingAmount:shipping,taxAmount:2.10,paypalFeeAmount:1.61,items:[{quantity:1,seller_ask_amount:ask,computed_listing_price:29.99,affiliate_payout_amount:5,shipping_reserve_amount:shipping,influencer_allocation_amount:2,platform_fee_amount:1,paypal_processing_allowance:1.80}]});
    const plan = buildPayPalLedgerPlan(input);
    expect(plan.aggregate.sellerEarnings).toBe(20.19);
    expect(plan.aggregate.partnerEarnings).toBe(5);
    expect(plan.aggregate.influencerEarnings).toBe(2);
    expect(plan.aggregate.beezioFeeGross).toBe(1);
    expect(Math.round(plan.moneyEntries.reduce((sum,row)=>sum+row.netAmount,0)*100)).toBe(3209);
  });
  it('keeps the old $2 fee for an already placed low-ask order', () => {
    const input = makeInput({subtotalListing:29.89,items:[{quantity:1,seller_ask_amount:13.10,computed_listing_price:29.89,affiliate_payout_amount:5,shipping_reserve_amount:5.99,influencer_allocation_amount:2,platform_fee_amount:2,paypal_processing_allowance:1.80}]});
    const plan = buildPayPalLedgerPlan(input);
    expect(plan.aggregate.beezioFeeGross).toBe(2);
    expect(plan.aggregate.sellerEarnings).toBe(19.09);
    expect(plan.aggregate.partnerEarnings).toBe(5);
  });
});

// All referral roles remain funded while Beezio retains the new minimum.
describe('minimum fee after a buyer referral', () => {
  it.each([0.01, 1, 5, 5.01, 15, 17, 19.99, 20, 20.10, 30, 30.01, 50, 50.01, 1000])('keeps the tier minimum after buyer referral on seller ask $%s', ask => {
    const quote = computeFixedTierPricing({sellerPayout:ask,affiliatePayout:4});
    const plan = buildPayPalLedgerPlan(makeInput({buyerReferrerId:'buyer-recruiter',subtotalListing:quote.finalAdvertisedPrice,items:[{quantity:1,seller_ask_amount:ask,partner_rate:0,computed_listing_price:quote.finalAdvertisedPrice,affiliate_payout_amount:4,shipping_reserve_amount:0,influencer_allocation_amount:quote.influencerAllocation,platform_fee_amount:quote.platformFee,paypal_processing_allowance:quote.paypalProcessingAllowance}]}));
    expect(plan.aggregate.beezioFeeNet).toBeGreaterThanOrEqual(ask <= 5 ? 0.5 : 1);
    expect(plan.aggregate.sellerEarnings).toBe(ask);
    expect(plan.aggregate.partnerEarnings).toBe(4);
    expect(plan.payees.find(row=>row.payeeUserId==='buyer-recruiter')?.amount).toBe(0.25);
    expect(plan.aggregate.influencerEarnings).toBe(quote.influencerAllocation+0.25);
    expect(Math.round(plan.moneyEntries.reduce((sum,row)=>sum+row.netAmount,0)*100)/100).toBe(quote.finalAdvertisedPrice);
  });
});

describe('candidate item-fee order snapshots', () => {
  const makeV2 = (affiliate: boolean) => ({
    ...makeInput(),
    pricingVersion: 'marketplace-item-v2' as const,
    partnerId: affiliate ? 'affiliate-1' : null,
    affiliateSource: affiliate ? 'external' as const : 'beezio' as const,
    buyerReferrerId: 'buyer-referrer',
    subtotalListing: 34.74,
    paypalFeeAmount: 1.99,
    items: [{
      id: 'item-1', quantity: 1, seller_ask_amount: 30, partner_rate: 0,
      affiliate_payout_amount: 4, computed_listing_price: 34.74,
      platform_fee_amount: 2.75, paypal_processing_allowance: 1.99, product_title: 'Physical item',
    }],
  });

  it('reconciles a direct and an affiliate sale to the same amount charged', () => {
    const direct = buildPayPalLedgerPlan(makeV2(false));
    const affiliate = buildPayPalLedgerPlan(makeV2(true));
    expect(direct.aggregate).toMatchObject({
      sellerEarnings: 30, partnerEarnings: 0, beezioFeeGross: 2.75, beezioFeeNet: 1.25, beezioProfit: 1.25,
    });
    expect(affiliate.aggregate).toMatchObject({
      sellerEarnings: 26, partnerEarnings: 4, beezioFeeGross: 2.75, beezioFeeNet: 1.25, beezioProfit: 1.25,
    });
    for (const plan of [direct, affiliate]) {
      expect(plan.payees[0].snapshot.total_charged).toBe(34.74);
      expect(plan.moneyEntries.reduce((sum, entry) => sum + Math.round(entry.netAmount * 100), 0)).toBe(3474);
      expect(plan.payees.find(payee => payee.payeeUserId === 'influencer-1')?.amount).toBe(1);
      expect(plan.payees.find(payee => payee.payeeUserId === 'buyer-referrer')?.amount).toBe(0.5);
      expect(plan.payees.find(payee => payee.payeeUserId === 'influencer-2')).toBeUndefined();
    }
  });

  it('uses the seller price, not the higher checkout price, for each reward on a mixed-tier order', () => {
    const input = makeV2(false);
    input.paypalFeeAmount = 0;
    input.items = [
      { ...input.items[0], id: 'lower', quantity: 2, seller_ask_amount: 14.99, computed_listing_price: 17.74,
        affiliate_payout_amount: 0, paypal_processing_allowance: 0 },
      { ...input.items[0], id: 'regular', seller_ask_amount: 15, computed_listing_price: 17.75,
        affiliate_payout_amount: 0, paypal_processing_allowance: 0 },
    ];
    input.subtotalListing = 53.23;
    const plan = buildPayPalLedgerPlan(input);
    expect(plan.aggregate).toMatchObject({ beezioFeeGross: 8.25, beezioFeeNet: 5.25, influencerEarnings: 3 });
    expect(plan.payees.find(payee => payee.payeeUserId === 'influencer-1')?.amount).toBe(2);
    expect(plan.payees.find(payee => payee.payeeUserId === 'buyer-referrer')?.amount).toBe(1);
    expect(plan.payees[0].snapshot.total_charged).toBe(53.23);
  });

  it('rejects stale or incomplete item snapshots instead of falling back to legacy fees', () => {
    const input = makeV2(false);
    input.items[0].platform_fee_amount = 2;
    expect(() => buildPayPalLedgerPlan(input)).toThrow('platform fee');
    delete (input.items[0] as Partial<typeof input.items[0]>).platform_fee_amount;
    expect(() => buildPayPalLedgerPlan(input)).toThrow('complete eligible');
  });
});

describe('candidate order-fee snapshots', () => {
  const order = {
    ...makeInput(),
    pricingVersion: 'marketplace-order-v3' as const,
    affiliateSource: 'external' as const,
    partnerId: 'affiliate-1',
    buyerReferrerId: 'buyer-referrer',
    subtotalListing: 75.25,
    shippingAmount: 0,
    taxAmount: 0,
    orderProcessingAllowanceCents: 225,
    paypalFeeAmount: 2.25,
    items: [{
      id: 'item-a', quantity: 3, seller_ask_amount: 20, partner_rate: 0.1,
      affiliate_payout_amount: 2, computed_listing_price: 20,
      platform_fee_amount: 0, paypal_processing_allowance: 0, product_title: 'Physical item',
    }, {
      id: 'item-b', quantity: 1, seller_ask_amount: 10, partner_rate: 0,
      affiliate_payout_amount: 0, computed_listing_price: 10,
      platform_fee_amount: 0, paypal_processing_allowance: 0, product_title: 'Second physical item',
    }],
  };

  it('books one fee and two once-per-order referrals, preserving the seller-funded commission', () => {
    const plan = buildPayPalLedgerPlan(order);
    expect(plan.aggregate).toMatchObject({
      sellerEarnings: 64, partnerEarnings: 6, influencerEarnings: 1.5,
      beezioFeeGross: 3, beezioFeeNet: 1.5, beezioProfit: 1.5,
    });
    expect(plan.moneyEntries.filter(e => e.payeeType === 'influencer').map(e => [e.orderItemId, e.netAmount]))
      .toEqual([[null, 1], [null, 0.5]]);
    expect(plan.moneyEntries.reduce((sum, e) => sum + Math.round(e.netAmount * 100), 0)).toBe(7525);
    expect(plan.payees[0].snapshot.total_charged).toBe(75.25);
    expect(buildPayPalLedgerPlan(order)).toEqual(plan);
  });

  it('settles an immutable fee waiver without taking referral money from the seller', () => {
    const waived = { ...order, orderPlatformFeeCents: 0, subtotalListing: 72.25 };
    const plan = buildPayPalLedgerPlan(waived);
    expect(plan.aggregate).toMatchObject({ sellerEarnings: 64, partnerEarnings: 6, influencerEarnings: 1.5,
      beezioFeeGross: 0, beezioFeeNet: -1.5, beezioProfit: -1.5 });
    expect(plan.moneyEntries.reduce((sum, e) => sum + Math.round(e.netAmount * 100), 0)).toBe(7225);
    expect(buildPayPalLedgerPlan(waived)).toEqual(plan);
    expect(() => buildPayPalLedgerPlan({ ...waived, orderPlatformFeeCents: 100 })).toThrow('platform fee');
  });

  it('refuses an unpaid order, item fee or mismatching saved amount', () => {
    expect(() => buildPayPalLedgerPlan({ ...order, providerCaptureId: null })).toThrow('Incomplete');
    expect(() => buildPayPalLedgerPlan({ ...order, subtotalListing: 75.26 })).toThrow('reconcile');
    expect(() => buildPayPalLedgerPlan({ ...order, items: [{ ...order.items[0], platform_fee_amount: 3 }] })).toThrow('unit snapshot');
  });
});

describe('V4 three-tier checkout snapshots', () => {
  const order = { ...makeInput(), pricingVersion: 'marketplace-order-v4' as const,
    partnerId: null, sellerInfluencerId: 'seller-referrer', partnerInfluencerId: null,
    buyerReferrerId: 'buyer-referrer', subtotalListing: 5.84, shippingAmount: 0, taxAmount: 0,
    orderV4FeeCents: 0, orderProcessingAllowanceCents: 84, paypalFeeAmount: 0.84,
    items: [{ id: 'item-v4', quantity: 1, seller_ask_amount: 5, partner_rate: 0,
      affiliate_payout_amount: 0, computed_listing_price: 5, platform_fee_amount: 0,
      paypal_processing_allowance: 0, product_title: 'Local product' }] };
  it('preserves seller ask and waives only platform-funded referrals on zero-fee purchases', () => {
    const plan = buildPayPalLedgerPlan(order);
    expect(plan.aggregate).toMatchObject({ sellerEarnings: 5, beezioFeeGross: 0, influencerEarnings: 0 });
    expect(() => buildPayPalLedgerPlan({ ...order, orderV4FeeCents: 2 })).toThrow();
    expect(() => buildPayPalLedgerPlan({ ...order, orderProcessingAllowanceCents: 85 })).toThrow();
    expect(() => buildPayPalLedgerPlan({ ...order, subtotalListing: 5.85 })).toThrow();
  });
  it('preserves qualifying positive-fee referrals and rejects an omitted fee snapshot', () => {
    const paid = { ...order, subtotalListing: 17.82, orderV4FeeCents: 150, orderProcessingAllowanceCents: 132,
      paypalFeeAmount: 1.32, items: [{ ...order.items[0], seller_ask_amount: 15, computed_listing_price: 15 }] };
    const plan = buildPayPalLedgerPlan(paid);
    expect(plan.aggregate).toMatchObject({ sellerEarnings: 15, beezioFeeGross: 1.5, influencerEarnings: .75 });
    const sameAdmin = buildPayPalLedgerPlan({ ...paid, buyerReferrerId: 'same-admin', sellerInfluencerId: 'same-admin' });
    const rewards = sameAdmin.moneyEntries.filter(row => ['buyer_referral','seller_referral'].includes(String(row.metadata.source)));
    expect(rewards).toMatchObject([
      { sourceKey: 'order-1:order:buyer_referral:same-admin', netAmount: .5, status: 'held' },
      { sourceKey: 'order-1:order:seller_referral:same-admin', netAmount: .25, status: 'held' },
    ]);
    expect(new Set(rewards.map(row => row.sourceKey)).size).toBe(2);
    expect(buildPayPalLedgerPlan({ ...paid, buyerReferrerId: 'same-admin', sellerInfluencerId: 'same-admin' }).moneyEntries).toEqual(sameAdmin.moneyEntries);
    expect(() => buildPayPalLedgerPlan({ ...paid, orderV4FeeCents: undefined })).toThrow();
    const upper = { ...order, subtotalListing: 29.79, orderV4FeeCents: 300, orderProcessingAllowanceCents: 179,
      paypalFeeAmount: 1.79, items: [{ ...order.items[0], seller_ask_amount: 25, computed_listing_price: 25 }] };
    expect(buildPayPalLedgerPlan(upper).aggregate).toMatchObject({ sellerEarnings: 25, beezioFeeGross: 3, influencerEarnings: 1.5 });
  });
});
