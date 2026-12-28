import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import {
  marketplaceV4PlatformFeeCents, marketplaceV4AdvertisedUnitCents,
  quoteMarketplaceV4Purchase, marketplaceV4ValidatePlatformFeeCents,
  allocateMarketplaceV4PurchaseReferrals, previewMarketplaceV4Order,
} from './marketplaceOrderV4';
import { marketplacePlatformFeeCents, quoteMarketplacePurchase } from './marketplaceOrderV3';

describe('review-only sliding marketplace checkout economics', () => {
  it('checks cent thresholds, order fee, quote, review, payout and invalid input', () => {
    let checks=0; const eq=(a: unknown,b: unknown)=>{assert.equal(a,b);checks++}; const bad=(f:()=>unknown)=>{assert.throws(f);checks++};
    for(const [c,f] of [[1,0],[499,0],[500,0],[501,150],[1500,150],[1501,300],[2500,300],[2501,300],[5000,300],[5001,300],[10000,300],[10001,300],[10012,300],[10013,300],[12500,300]])eq(marketplaceV4PlatformFeeCents(c),f);
    for(const [c,x] of [[500,584],[1500,1782],[2500,2979],[5000,5583],[10000,10791]])eq(marketplaceV4AdvertisedUnitCents(c),x);
    const items=[{askCents:500,quantity:3},{askCents:1000,quantity:1}];const base=quoteMarketplaceV4Purchase({items,shippingCents:800,taxCents:200});
    eq(base.itemsSubtotalCents,2500);eq(base.platformFeeCents,300);eq(base.sellerProceedsBeforeShippingCents,2500);eq(base.totalCents-base.processingAllowanceCents,3800);eq(base.processingAllowanceCents>=Math.ceil(base.totalCents*399/10000+60),true);
    eq(quoteMarketplaceV4Purchase({items,shippingCents:0,taxCents:0,waived:true}).platformFeeCents,0);
    const af=quoteMarketplaceV4Purchase({items:[{askCents:500,quantity:2,sellerAffiliateCents:100,affiliateEligible:true}],shippingCents:0,taxCents:0});
    eq(af.sellerProceedsBeforeShippingCents,800);eq(af.totalCents,quoteMarketplaceV4Purchase({items:[{askCents:500,quantity:2}],shippingCents:0,taxCents:0}).totalCents);
    eq(marketplaceV4ValidatePlatformFeeCents({merchandiseSubtotalCents:500,savedPlatformFeeCents:0}),0);
    bad(()=>marketplaceV4ValidatePlatformFeeCents({merchandiseSubtotalCents:500,savedPlatformFeeCents:200}));
    bad(()=>marketplaceV4ValidatePlatformFeeCents({merchandiseSubtotalCents:500,savedPlatformFeeCents:undefined}));
    bad(()=>marketplaceV4ValidatePlatformFeeCents({merchandiseSubtotalCents:501,savedPlatformFeeCents:0}));
    eq(marketplaceV4ValidatePlatformFeeCents({merchandiseSubtotalCents:501,savedPlatformFeeCents:0,waived:true}),0);
    const referrals=allocateMarketplaceV4PurchaseReferrals({eligiblePaidPurchase:true,buyerReferrerId:'buyer',sellerReferrerId:'seller',merchandiseSubtotalCents:501,savedPlatformFeeCents:150});
    eq(referrals.buyerReferrerCents,50);eq(referrals.sellerReferrerCents,25);eq(referrals.platformRetainedBeforeCostsCents,75);
    eq(allocateMarketplaceV4PurchaseReferrals({eligiblePaidPurchase:false,buyerReferrerId:'buyer',sellerReferrerId:'seller',merchandiseSubtotalCents:501,savedPlatformFeeCents:150}).platformRetainedBeforeCostsCents,0);
    const noFee=quoteMarketplaceV4Purchase({items:[{askCents:100,quantity:5}],shippingCents:700,taxCents:194});eq(noFee.platformFeeCents,0);eq(noFee.sellerProceedsBeforeShippingCents,500);eq(noFee.processingAllowanceCents>=Math.ceil(noFee.totalCents*399/10000+60),true);
    const six=quoteMarketplaceV4Purchase({items:[{askCents:100,quantity:6}],shippingCents:0,taxCents:0});eq(six.platformFeeCents,150);
    const freeRewards=allocateMarketplaceV4PurchaseReferrals({eligiblePaidPurchase:true,buyerReferrerId:'buyer',sellerReferrerId:'seller',merchandiseSubtotalCents:500,savedPlatformFeeCents:0});eq(freeRewards.buyerReferrerCents,0);eq(freeRewards.sellerReferrerCents,0);eq(freeRewards.platformRetainedBeforeCostsCents,0);
    const waivedRewards=allocateMarketplaceV4PurchaseReferrals({eligiblePaidPurchase:true,buyerReferrerId:'buyer',sellerReferrerId:'seller',merchandiseSubtotalCents:501,savedPlatformFeeCents:0,waived:true});eq(waivedRewards.platformRetainedBeforeCostsCents,0);
    for(const invalid of [0,-1,0.1,Infinity,NaN,Number.MAX_SAFE_INTEGER+1])bad(()=>marketplaceV4PlatformFeeCents(invalid));
    bad(()=>quoteMarketplaceV4Purchase({items:[],shippingCents:0,taxCents:0}));bad(()=>quoteMarketplaceV4Purchase({items:[{askCents:500,quantity:0}],shippingCents:0,taxCents:0}));bad(()=>quoteMarketplaceV4Purchase({items:[{askCents:500,quantity:1}],shippingCents:-1,taxCents:0}));bad(()=>quoteMarketplaceV4Purchase({items:[{askCents:500,quantity:1}],shippingCents:0,taxCents:-1}));
    const line={sellerId:'seller-a',askCents:500,quantity:2,displayedUnitCents:584,publishedUnitWithShippingCents:884,catalogShippingReserveCents:300};
    const pending=previewMarketplaceV4Order({lines:[line],shippingCents:600,taxCents:90});eq(pending.status,'REVIEW_MARKETPLACE_TOTAL');assert.ok(pending.status !== 'STALE_PRICE');
    const quote=pending.quote;eq(quote.itemsSubtotalCents,1000);eq(quote.platformFeeCents,150);
    eq(previewMarketplaceV4Order({lines:[line],shippingCents:600,taxCents:90,reviewedTotalCents:quote.totalCents,reviewedShippingCents:600,reviewedTaxCents:90}).status,'REVIEW_MATCHES');
    eq(previewMarketplaceV4Order({lines:[line],shippingCents:600,taxCents:90,reviewedTotalCents:quote.totalCents-1,reviewedShippingCents:600,reviewedTaxCents:90}).status,'REVIEW_MARKETPLACE_TOTAL');
    eq(previewMarketplaceV4Order({lines:[{...line,displayedUnitCents:800}],shippingCents:600,taxCents:90}).status,'STALE_PRICE');
    eq(previewMarketplaceV4Order({lines:[{...line,publishedUnitWithShippingCents:883}],shippingCents:600,taxCents:90}).status,'STALE_PRICE');
    bad(()=>previewMarketplaceV4Order({lines:[line,{...line,sellerId:'other'}],shippingCents:600,taxCents:90}));
    assert.equal(checks, 63);
  });
  it('does not rewrite old order V3 fixed fee or waiver snapshots', () => {
    assert.equal(marketplacePlatformFeeCents(undefined), 300);
    assert.equal(marketplacePlatformFeeCents(0), 0);
    assert.throws(() => marketplacePlatformFeeCents(225));
    const q = quoteMarketplacePurchase({
      items:[{askCents:500,quantity:2}],shippingCents:0,taxCents:0,
      processingBasisPoints:399,processingFixedCents:60,
    });
    assert.equal(q.platformFeeCents, 300);
    assert.equal(q.sellerProceedsBeforeShippingCents, 1000);
  });
});

describe('approved community partner tiers', () => {
  it('uses the exact buyer/seller split at both thresholds and no platform-funded rewards when free', () => {
    const cases = [[500,0,0,0],[501,150,50,25],[1500,150,50,25],[1501,300,100,50],[100000,300,100,50]];
    for (const [merchandiseSubtotalCents, savedPlatformFeeCents, buyer, seller] of cases) {
      for (const both of [true,false]) {
        const quote=allocateMarketplaceV4PurchaseReferrals({eligiblePaidPurchase:true,buyerReferrerId:'same-admin',sellerReferrerId:both?'same-admin':null,merchandiseSubtotalCents,savedPlatformFeeCents});
        assert.equal(quote.buyerReferrerCents,buyer);
        assert.equal(quote.sellerReferrerCents,both?seller:0);
        assert.equal(quote.platformRetainedBeforeCostsCents,savedPlatformFeeCents-buyer-(both?seller:0));
        assert.ok(quote.buyerReferrerCents+quote.sellerReferrerCents<=savedPlatformFeeCents/2);
      }
    }
  });
});
