import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  b2bApprovalUrl, b2bPaidPilotAllows, boundOrderUnit, handleBusinessBillingWebhook, openBusinessCheckout,
  payPalBusinessConfig, recordBusinessOrder, validateB2BPlan, type B2BCheckout, type PayPalConfig,
} from '../../netlify/functions/_lib/business-billing-paypal';
import { getPayPalEnv } from '../../netlify/functions/_lib/paypal';

vi.mock('../../netlify/functions/_lib/paypal', () => ({getPayPalEnv:vi.fn(async () => 'live'),isPayPalEnabled:()=>true}));

const planId = 'P-XEXAMPLE234';
const checkoutId = '321ccfff-7f23-4a90-8fef-4c977e50a111';
const paypalId = 'I-ABCD1234EXAMPLE';
const paypalOrder = '3AC561846N232411V';
const merchantId = 'T12MERCHANT7';
const config: PayPalConfig = {
  env:'live',origin:'https://beezio.co',apiOrigin:'https://api-m.paypal.com',
  approvalOrigin:'https://www.paypal.com',merchantId,
  clientId:'client',secret:'test-secret',plans:{pro_retailer:planId},
};
const validPlan = {
  id:planId,status:'ACTIVE',billing_cycles:[{
    frequency:{interval_unit:'MONTH',interval_count:1},tenure_type:'REGULAR',total_cycles:0,
    pricing_scheme:{fixed_price:{currency_code:'USD',value:'29.00'}},
  }],
};
const checkout: B2BCheckout = {
  id:checkoutId,product_slug:'pro_retailer',kind:'subscription',currency:'USD',price_cents:2900,
  provider_id:null,paypal_plan_id:null,status:'reserved',
};
const paidOrder: B2BCheckout = {
  ...checkout,kind:'boost',product_slug:'weekly_boost',price_cents:1500,provider_id:paypalOrder,
};
const emailPaid = '2026-12-06T00:11:00.000Z';
const captureId = '19AB1234567890';
const captured = {
  id:paypalOrder,intent:'CAPTURE',status:'COMPLETED',purchase_units:[{
    reference_id:checkoutId,custom_id:'beezio-b2b:' + checkoutId,
    payee:{merchant_id:merchantId},amount:{currency_code:'USD',value:'15.00'},
    payments:{captures:[{id:captureId,status:'COMPLETED',amount:{currency_code:'USD',value:'15.00'},create_time:emailPaid}]},
  }],
};
function setLive() {
  for (const [key,value] of Object.entries({
    BEEZIO_B2B_DEPLOY_ENABLED:'true',PAYPAL_B2B_MODE:'live',SUPABASE_URL:'https://jzciypbdqkuwrepbfipx.supabase.co',
    VITE_SUPABASE_URL:'https://jzciypbdqkuwrepbfipx.supabase.co',CONTEXT:'production',PAYPAL_API_BASE:'',
    PAYPAL_LIVE_CLIENT_ID:'client',PAYPAL_LIVE_CLIENT_SECRET:'secret',PAYPAL_WEBHOOK_ID:'id',
    PAYPAL_B2B_LIVE_MERCHANT_ID:merchantId,PAYPAL_B2B_LIVE_PLAN_IDS:JSON.stringify(config.plans),
  })) vi.stubEnv(key,value);
}
function queryDb(row: B2BCheckout | null) {
  const rpc = vi.fn(async () => ({error:null}));
  const from = vi.fn(() => ({
    select: () => ({ eq: () => ({ maybeSingle:async () => ({data:row,error:null})}) }),
  }));
  return {rpc,from};
}

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
describe('PayPal B2B billing', () => {
  it('limits production pilot checkouts to the configured auth user', () => {
    vi.stubEnv('BEEZIO_B2B_TESTER_USER_ID',undefined);
    expect(b2bPaidPilotAllows(checkoutId)).toBe(true);
    vi.stubEnv('BEEZIO_B2B_TESTER_USER_ID',checkoutId);
    expect(b2bPaidPilotAllows(checkoutId)).toBe(true);
    expect(b2bPaidPilotAllows('someone-else')).toBe(false);
    vi.stubEnv('BEEZIO_B2B_TESTER_USER_ID','');
    expect(b2bPaidPilotAllows(checkoutId)).toBe(false);
  });

  it('checks exact amount, currency, recurrence and setup fees', () => {
    expect(validateB2BPlan(validPlan,planId,2900)).toBe(true);
    expect(validateB2BPlan(validPlan,planId,2901)).toBe(false);
    expect(validateB2BPlan({...validPlan,payment_preferences:{setup_fee:{value:'1'}}},planId,2900)).toBe(false);
    expect(validateB2BPlan({...validPlan,taxes:{percentage:'4.50'}},planId,2900)).toBe(false);
    expect(validateB2BPlan({...validPlan,billing_cycles:[{...validPlan.billing_cycles[0],total_cycles:1}]},planId,2900)).toBe(false);
    expect(validateB2BPlan({...validPlan,billing_cycles:[...validPlan.billing_cycles,...validPlan.billing_cycles]},planId,2900)).toBe(false);
  });

  it('never creates a subscription when its provider plan differs and uses a stable key when valid', async () => {
    const request = vi.fn(async () => ({...validPlan,status:'INACTIVE'}));
    await expect(openBusinessCheckout(checkout,config,request)).rejects.toThrow('published terms');
    expect(request).toHaveBeenCalledTimes(1);
    const valid = vi.fn().mockResolvedValueOnce(validPlan).mockResolvedValueOnce({
      id:paypalId,plan_id:planId,links:[{rel:'approve',href:'https://www.paypal.com/webapps/billing/subscriptions?token=approved'}],
    });
    await expect(openBusinessCheckout(checkout,config,valid)).resolves.toMatchObject({id:paypalId,planId});
    expect(valid.mock.calls[1]).toEqual(['/v1/billing/subscriptions',expect.objectContaining({plan_id:planId,custom_id:'beezio-b2b:' + checkoutId}),checkoutId]);
  });

  it('rejects approval URLs from other payment environments or unrelated paths', () => {
    for (const href of ['https://anything.net/checkoutnow','https://www.sandbox.paypal.com/checkoutnow','https://www.paypal.com/myaccount']) {
      expect(() => b2bApprovalUrl({links:[{rel:'approve',href}]},config,false)).toThrow('approval link');
    }
  });

  it('rejects cross-checkout amounts and recipients before recording the trusted capture', async () => {
    expect(boundOrderUnit(paidOrder,captured,merchantId)).toBeTruthy();
    expect(boundOrderUnit(paidOrder,captured,'othermerchant')).toBeNull();
    const db = queryDb(paidOrder);
    await expect(recordBusinessOrder(db as any,paidOrder,captured,config,'WH-TEST','UNRELATED123')).rejects.toThrow('quoted payment');
    expect(db.rpc).not.toHaveBeenCalled();
    await expect(recordBusinessOrder(db as any,paidOrder,captured,config,'WH-TEST',captureId)).resolves.toBe(true);
    expect(db.rpc).toHaveBeenCalledWith('b2b_apply_event',expect.objectContaining({
      p_checkout:checkoutId,p_payment_id:captureId,p_gross_cents:1500,p_event_id:'WH-TEST',
    }));
  });

  it('does not allow preview or mismatched PayPal mode to target production', async () => {
    setLive();
    await expect(payPalBusinessConfig('https://beezio.co/.netlify/functions/business-billing-checkout')).resolves.toMatchObject({env:'live'});
    await expect(payPalBusinessConfig('https://some-preview.netlify.app')).rejects.toThrow('deployment');
    vi.stubEnv('CONTEXT','deploy-preview');
    await expect(payPalBusinessConfig('https://beezio.co')).rejects.toThrow('deployment');
    vi.stubEnv('CONTEXT','production');
    vi.mocked(getPayPalEnv).mockResolvedValueOnce('sandbox');
    await expect(payPalBusinessConfig('https://beezio.co')).rejects.toThrow('environment');
  });

  it('reuses the existing server secret only for the pinned production Live app', async () => {
    setLive();
    vi.stubEnv('PAYPAL_LIVE_CLIENT_ID','');
    vi.stubEnv('PAYPAL_LIVE_CLIENT_SECRET','');
    vi.stubEnv('PAYPAL_ENV','live');
    vi.stubEnv('CONTEXT',undefined);
    vi.stubEnv('SITE_ID','dce9ccf9-b35a-4c99-99b0-02b5a2272d13');
    vi.stubEnv('PAYPAL_CLIENT_ID','verified-existing-public-client');
    vi.stubEnv('PAYPAL_CLIENT_SECRET','server-only-existing-secret');
    await expect(payPalBusinessConfig('https://beezio.co')).rejects.toThrow('not configured');
    vi.stubEnv('PAYPAL_B2B_LIVE_EXPECTED_CLIENT_ID','verified-existing-public-client');
    await expect(payPalBusinessConfig('https://beezio.co')).resolves.toMatchObject({
      clientId:'verified-existing-public-client',secret:'server-only-existing-secret',
    });
    vi.stubEnv('SITE_ID','another-site');
    await expect(payPalBusinessConfig('https://beezio.co')).rejects.toThrow('not configured');
    vi.stubEnv('SITE_ID','dce9ccf9-b35a-4c99-99b0-02b5a2272d13');
    vi.stubEnv('PAYPAL_B2B_LIVE_EXPECTED_CLIENT_ID','another-client');
    await expect(payPalBusinessConfig('https://beezio.co')).rejects.toThrow('not configured');
    vi.stubEnv('PAYPAL_B2B_LIVE_EXPECTED_CLIENT_ID','verified-existing-public-client');
    vi.stubEnv('PAYPAL_LIVE_CLIENT_ID','partial-explicit-configuration');
    await expect(payPalBusinessConfig('https://beezio.co')).rejects.toThrow('not configured');
    vi.stubEnv('PAYPAL_LIVE_CLIENT_ID','');
    vi.stubEnv('CONTEXT','deploy-preview');
    await expect(payPalBusinessConfig('https://beezio.co')).rejects.toThrow('deployment');
  });

  it('does not claim old payments and stores idempotent refund markers for out-of-order delivery', async () => {
    setLive();
    const db = queryDb(null);
    await expect(handleBusinessBillingWebhook(db as any,{id:'WH-OLD',event_type:'PAYMENT.SALE.COMPLETED',
      resource:{billing_agreement_id:paypalId}},'https://beezio.co')).resolves.toBe(false);
    expect(db.rpc).not.toHaveBeenCalled();
    await expect(handleBusinessBillingWebhook(db as any,{id:'WH-REFUND',event_type:'PAYMENT.CAPTURE.REFUNDED',
      resource:{status:'COMPLETED',supplementary_data:{related_ids:{capture_id:captureId}}}},'https://beezio.co')).resolves.toBe(false);
    expect(db.rpc).toHaveBeenCalledWith('b2b_reverse_payment',{p_payment_id:captureId,p_event_id:'WH-REFUND'});
  });

  it('requires the verified subscription and exact USD sale before sending the lifecycle transaction', async () => {
    setLive();
    const bound = {...checkout,provider_id:paypalId,paypal_plan_id:planId};
    const db = queryDb(bound);
    const nextPeriod = '2027-01-06T00:11:00Z';
    vi.stubGlobal('fetch',vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith('token')
      ? {access_token:'token'}
      : {id:paypalId,plan_id:planId,custom_id:'beezio-b2b:' + checkoutId,status:'ACTIVE',
        status_update_time:emailPaid,billing_info:{next_billing_time:nextPeriod}}))));
    const payload = {id:'WH-NEW',event_type:'PAYMENT.SALE.COMPLETED',resource:{
      billing_agreement_id:paypalId,id:captureId,create_time:emailPaid,state:'completed',amount:{currency:'USD',total:'29.00'},
    }};
    await expect(handleBusinessBillingWebhook(db as any,payload,'https://beezio.co')).resolves.toBe(true);
    expect(db.rpc).toHaveBeenCalledWith('b2b_apply_event',expect.objectContaining({p_checkout:checkoutId,p_provider_id:paypalId,
      p_payment_id:captureId,p_gross_cents:2900,p_period_end:'2027-01-06T00:11:00.000Z'}));
    db.rpc.mockClear();
    payload.resource.amount.total = '28.99';
    await expect(handleBusinessBillingWebhook(db as any,payload,'https://beezio.co')).rejects.toThrow('quoted subscription');
    expect(db.rpc).not.toHaveBeenCalled();
  });
});
