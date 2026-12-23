import { describe, expect, it, vi } from 'vitest';
import { launchPromotionRates, launchListingRate } from '../../src/utils/approvedLaunchRates';
import { listingSlotQuote } from '../../src/utils/pricingDrafts';
import { openBusinessCheckout, boundOrderUnit, type B2BCheckout, type PayPalConfig } from '../../netlify/functions/_lib/business-billing-paypal';
const checkoutId = '321ccfff-7f23-4a90-8fef-4c977e50a111';
const merchantId = 'T12MERCHANT7';
const planId = 'P-XEXAMPLE234';
const orderId = '3AC561846N232411V';
const config: PayPalConfig = { env:'sandbox',origin:'https://example.invalid',apiOrigin:'https://api-m.sandbox.paypal.com',approvalOrigin:'https://www.sandbox.paypal.com',merchantId,clientId:'test',secret:'test',plans:{monthly_business_plan:planId} };
function quote(key: string, cents: number, kind: B2BCheckout['kind']): B2BCheckout {
 return {id:checkoutId, product_slug:key, kind, currency:'USD', price_cents:cents,provider_id:null,paypal_plan_id:null,status:'reserved'};
}
describe('Approved flat rates through the existing PayPal adapter (mocked provider only)',()=>{
 it.each(launchPromotionRates.slice(0,4))('serializes $key at exact approved cents without a surcharge',async rate=>{
   const q=quote(rate.key,rate.cents,rate.key.includes('daily_deal')?'daily_deal':'boost');
   const request=vi.fn().mockResolvedValue({id:orderId,status:'CREATED',links:[{rel:'approve',href:'https://www.sandbox.paypal.com/checkoutnow?token=TEST'}]});
   const result=await openBusinessCheckout(q,config,request);
   expect(result.id).toBe(orderId);
   expect(request).toHaveBeenCalledWith('/v2/checkout/orders',expect.objectContaining({intent:'CAPTURE',purchase_units:[expect.objectContaining({amount:{currency_code:'USD',value:(rate.cents/100).toFixed(2)}})]}),checkoutId);
   const correct={id:orderId,intent:'CAPTURE',purchase_units:[{reference_id:checkoutId,custom_id:'beezio-b2b:'+checkoutId,payee:{merchant_id:merchantId},amount:{currency_code:'USD',value:(rate.cents/100).toFixed(2)}}]};
   expect(boundOrderUnit({...q,provider_id:orderId},correct,merchantId)).toBeTruthy();
   expect(boundOrderUnit({...q,provider_id:orderId},{...correct,purchase_units:[{...correct.purchase_units[0],amount:{currency_code:'USD',value:'0.01'}}]},merchantId)).toBeNull();
 });
 it('requires an active matching $49 provider plan before a monthly subscription can be created',async()=>{
   const q=quote('monthly_business_plan',4900,'subscription');
   const plan={id:planId,status:'ACTIVE',billing_cycles:[{frequency:{interval_unit:'MONTH',interval_count:1},tenure_type:'REGULAR',total_cycles:0,pricing_scheme:{fixed_price:{currency_code:'USD',value:'49.00'}}}]};
   const good=vi.fn().mockResolvedValueOnce(plan).mockResolvedValueOnce({id:'I-ABCDEF12345678',plan_id:planId,links:[{rel:'approve',href:'https://www.sandbox.paypal.com/webapps/billing/subscriptions?token=TEST'}]});
   await expect(openBusinessCheckout(q,config,good)).resolves.toMatchObject({planId});
   const wrong=vi.fn().mockResolvedValue({...plan,billing_cycles:[{...plan.billing_cycles[0],pricing_scheme:{fixed_price:{currency_code:'USD',value:'39.00'}}}]});
   await expect(openBusinessCheckout(q,config,wrong)).rejects.toThrow('published terms');
   expect(wrong).toHaveBeenCalledTimes(1);
   await expect(openBusinessCheckout(q,{...config,plans:{}},good)).rejects.toThrow('not available in PayPal yet');
 });
 it('uses zero charges for the first five slots, and $14 total for twelve active slots',()=>{
   expect(listingSlotQuote(5,launchListingRate.additionalSlotCents).amountCents).toBe(0);
   expect(listingSlotQuote(12,launchListingRate.additionalSlotCents).amountCents).toBe(1400);
   expect(listingSlotQuote(11,launchListingRate.additionalSlotCents).amountCents).toBe(1200);
 });
});
