import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const fx=vi.hoisted(()=>({
  user:{id:'00000000-0000-4000-8000-000000000001'}, rows:{} as Record<string,any>, ledger:[] as any[],
  rate:{fees_waived:true,price_cents:200,duration_days:1}, paypal:vi.fn(), rpc:vi.fn(),
  enabled:vi.fn(), base:vi.fn(), env:vi.fn(), authed:vi.fn(), db:vi.fn()
}));
vi.mock('../../netlify/functions/_lib/auth',()=>({
  assertEmailVerified:()=>{},getAuthedUser:fx.authed, requireSellerOrAdmin:async()=>({profileId:fx.user.id})
}));
vi.mock('../../netlify/functions/_lib/paypal',()=>({
  getPayPalEnv:fx.env,getPayPalBaseUrl:fx.base,getPayPalAccessToken:async()=>'fake-token',isPayPalEnabled:fx.enabled
}));
vi.mock('../../netlify/functions/_lib/supabase',()=>({createSupabaseAdmin:fx.db}));
import { handler } from '../../netlify/functions/business-ad-checkout';
import { adPayPal, handleAdPayPalWebhook, readAdReceipt } from '../../netlify/functions/_lib/business-ad-payment';

const id='00000000-0000-4000-8000-000000000002', other='00000000-0000-4000-8000-000000000003';
const merchant='SYNTHETICMERCHANT1', orderId='ORDER', captureId='CAPTURE';
const body={action:'create',id,placement:'daily_deal',count:3,expected_cents:600,title:'Local deals',city:'Ottumwa',state:'IA',zip:'52501',start:'2030-01-01T00:00:00Z'};
const amount={currency_code:'USD',value:'6.00'}, approval='https://www.sandbox.paypal.com/checkoutnow?token=ORDER';
const unit={reference_id:id,custom_id:'advertising:'+id,payee:{merchant_id:merchant},amount};
const approved={id:orderId,intent:'CAPTURE',status:'APPROVED',purchase_units:[unit]};
const created={...approved,status:'CREATED',links:[{rel:'payer-action',href:approval}]};
const capture={id:captureId,status:'COMPLETED',amount,final_capture:true,custom_id:'advertising:'+id,payee:{merchant_id:merchant}};
const completed={...approved,status:'COMPLETED',purchase_units:[{...unit,payments:{captures:[capture]}}]};
const reply=(data:object)=>new Response(JSON.stringify(data));
const matches=(row:any,where:Record<string,unknown>)=>Object.entries(where).every(([k,v])=>(row[k]??null)===v);
const db={
  rpc:fx.rpc,
  from(table:string){
    const where:Record<string,unknown>={};let update:object|undefined;
    const query={
      select:()=>query,eq:(key:string,value:unknown)=>{where[key]=value;return query;},
      is:(key:string,value:unknown)=>{where[key]=value;return query;},
      single:async()=>({data:fx.rate,error:null}),
      maybeSingle:async()=>{
        const row=Object.values(fx.rows).find(r=>matches(r,where));
        if(!row)return {data:null,error:null};
        if(update)Object.assign(row,update);
        return {data:{...row},error:null};
      },
      then:(resolve:(v:unknown)=>void)=>resolve({data:fx.ledger.filter(r=>matches(r,where)),error:null}),
      insert:async(row:{id:string})=>{
        expect(table).toBe('business_ad_checkouts');
        if(fx.rows[row.id])return {error:{code:'23505'}};
        fx.rows[row.id]={...row,expires_at:new Date(Date.now()+3600000).toISOString()};
        return {error:null};
      },
      update:(data:object)=>{update=data;return query;},
    };return query;
  }
};
function baseRow(overrides:object={}){
  fx.rows[id]={id,owner_user_id:fx.user.id,placement:'daily_deal',paypal_env:'sandbox',total_cents:600,
    paypal_order_id:orderId,paypal_capture_id:null,capture_started_at:null,expires_at:new Date(Date.now()+3600000).toISOString(),...overrides};
  return fx.rows[id];
}
function addLedger(provider_id:string,entry_type:string,amount_cents:number,checkout_id=id){
  fx.ledger.push({provider_id,entry_type,amount_cents,checkout_id,paypal_env:'sandbox'});
}
function paidRow(){const row=baseRow({paypal_capture_id:captureId,capture_started_at:'2026-12-31T00:00:00Z'});addLedger(captureId,'capture',600);return row;}
async function call(input:object,header='Bearer synthetic'){
  const result=await handler({httpMethod:'POST',headers:header?{authorization:header}:{},body:JSON.stringify(input)} as never,{} as never,()=>{});
  if(!result)throw Error('Missing response');
  return {status:result.statusCode,body:JSON.parse(result.body||'{}')};
}
const captureCall=()=>call({action:'capture',id});
beforeEach(()=>{
  fx.rows={};fx.ledger=[];fx.rate={fees_waived:true,price_cents:200,duration_days:1};
  fx.enabled.mockReset().mockReturnValue(true);fx.base.mockReset().mockResolvedValue('https://api-m.sandbox.paypal.com');fx.env.mockReset().mockResolvedValue('sandbox');
  fx.authed.mockReset().mockResolvedValue({user:fx.user,error:null});fx.db.mockReset().mockReturnValue(db);
  fx.paypal.mockReset().mockImplementation(()=>{throw Error('Unexpected mocked provider call');});vi.stubGlobal('fetch',fx.paypal);
  fx.rpc.mockReset().mockImplementation(async(name:string,args:any)=>{
    const row=fx.rows[args.p_checkout];
    if(name==='authorize_business_ad_capture'){if(!row||row.owner_user_id!==args.p_owner||fx.rate.fees_waived)return {data:false,error:null};row.capture_started_at ||= '2026-12-31T12:00:00Z';return {data:true,error:null};}
    if(name==='record_business_ad_capture'){if(!row?.capture_started_at)return {error:Error('not authorized')};row.paypal_capture_id=args.p_capture;if(!fx.ledger.some(r=>r.entry_type==='capture'&&r.provider_id===args.p_capture))addLedger(args.p_capture,'capture',args.p_gross);return {error:null};}
    if(name==='record_business_ad_reversal'){if(!fx.ledger.some(r=>r.entry_type===args.p_type&&r.provider_id===args.p_provider_id))addLedger(args.p_provider_id,args.p_type,args.p_gross);return {error:null};}
    if(name==='record_ad_referral_review_event')return {data:{review_only:true,payable_cents:0},error:null};
    throw Error('Unexpected RPC '+name);
  });
  vi.stubEnv('BEEZIO_AD_REFERRAL_CONTRACT_V1','false');
  vi.stubEnv('PAYPAL_ADVERTISING_SANDBOX_MERCHANT_ID',merchant);
});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('legacy ad checkout: closed-network provider and immutable quote guards',()=>{
 it('rejects invalid provider method or idempotency key and never submits a refund',async()=>{
   for(const [path,options] of [
     ['/v2/payments/refunds/REFUND1',{requestId:id+'-2',body:{}}],
     ['/v2/checkout/orders',{requestId:'random',body:{}}],
     ['/v2/checkout/orders/ORDER/capture',{requestId:id+'-1',body:{}}],
     ['/v2/checkout/orders/ORDER/capture',undefined],
   ] as const)await expect(adPayPal('sandbox',path,options)).rejects.toThrow();
   expect(fx.paypal).not.toHaveBeenCalled();
 });
 it('denies raw/anonymous auth, invalid caller, and preserves pause before provider',async()=>{
   for(const header of ['', 'raw-token','Bearer'])expect((await call({...body,access_token:'body-token'},header)).status).toBe(401);
   expect(fx.db).not.toHaveBeenCalled();
   fx.authed.mockResolvedValueOnce({user:null,error:'invalid'});expect((await call(body)).status).toBe(401);
   fx.enabled.mockReturnValue(false);expect((await call(body)).status).toBe(503);expect(fx.paypal).not.toHaveBeenCalled();
 });
 it('keeps waiver, exact quote cents, merchant config and pinned provider origin',async()=>{
   expect((await call(body)).status).toBe(409);fx.rate.fees_waived=false;
   expect((await call({...body,expected_cents:200})).status).toBe(409);
   vi.stubEnv('PAYPAL_ADVERTISING_SANDBOX_MERCHANT_ID','');
   expect((await call(body)).status).toBe(503);expect(fx.paypal).not.toHaveBeenCalled();expect(fx.rows).toEqual({});
 });
 it('opens exact provider quote, reuses approval only for unchanged identity/content, then same-reference capture/readback',async()=>{
   fx.rate.fees_waived=false;fx.paypal.mockResolvedValueOnce(reply(created)).mockResolvedValueOnce(reply(created));
   expect(await call(body)).toEqual({status:200,body:{approval_url:approval}});
   expect(await call(body)).toEqual({status:200,body:{approval_url:approval}});
   expect(fx.paypal).toHaveBeenCalledTimes(2);
   const req=fx.paypal.mock.calls[0][1];expect(req.headers['PayPal-Request-Id']).toBe(id+'-1');
   expect(JSON.parse(req.body)).toMatchObject({intent:'CAPTURE',purchase_units:[{reference_id:id,custom_id:'advertising:'+id,payee:{merchant_id:merchant},amount}]});
   expect((await call({...body,title:'Different campaign'})).status).toBe(409);
   expect((await call({...body,count:1,expected_cents:200})).status).toBe(409);
   expect(fx.paypal).toHaveBeenCalledTimes(2);
   fx.paypal.mockResolvedValueOnce(reply(approved)).mockResolvedValueOnce(reply(completed));
   expect(await captureCall()).toEqual({status:200,body:{paid:true}});
   expect(fx.paypal.mock.calls[3][1].headers['PayPal-Request-Id']).toBe(id+'-2');
   expect(fx.rpc).toHaveBeenCalledWith('record_business_ad_capture',expect.objectContaining({p_checkout:id,p_order:orderId,p_capture:captureId,p_gross:600}));
   expect(await captureCall()).toEqual({status:200,body:{paid:true}});
   expect(fx.paypal).toHaveBeenCalledTimes(4);expect(fx.ledger).toHaveLength(1);
 });
 it('rejects a historical/reused approval whose provider unit no longer matches',async()=>{
   fx.rate.fees_waived=false;fx.paypal.mockResolvedValueOnce(reply(created));
   expect((await call(body)).status).toBe(200);
   fx.paypal.mockResolvedValueOnce(reply({...created,purchase_units:[{...unit,custom_id:'advertising:other'}]}));
   expect((await call(body)).status).toBe(409);
   expect(fx.paypal).toHaveBeenCalledTimes(2);
   expect(fx.paypal.mock.calls[1][1].method).toBeUndefined();expect(fx.rpc).not.toHaveBeenCalled();
 });
 it('reads complete detail when provider create response is minimal; rejects mismatched approval token',async()=>{
   fx.rate.fees_waived=false;
   fx.paypal.mockResolvedValueOnce(reply({id:orderId,links:created.links})).mockResolvedValueOnce(reply(created));
   expect((await call(body)).status).toBe(200);expect(fx.paypal).toHaveBeenCalledTimes(2);
   fx.rows={};fx.paypal.mockReset().mockResolvedValueOnce(reply({...created,links:[{rel:'approve',href:'https://www.sandbox.paypal.com/checkoutnow?token=OTHER'}]}));
   expect((await call(body)).status).toBe(502);expect(fx.rows[id].paypal_order_id).toBeUndefined();
 });
 it('rejects mismatched pinned merchant, reference, custom id, amount, currency, order id, intent and multiple units before capture RPC',async()=>{
   fx.rate.fees_waived=false;baseRow();
   const wrong=[{...approved,id:'OTHER'},{...approved,intent:'AUTHORIZE'},
      ...[{'reference_id':'other'},{custom_id:'advertising:other'},{payee:{merchant_id:'DIFFERENTMERCHANT'}},{amount:{currency_code:'EUR',value:'6.00'}},{amount:{currency_code:'USD',value:'5.99'}}].map(x=>({...approved,purchase_units:[{...unit,...x}]})),
      {...approved,purchase_units:[unit,unit]}];
   for(const order of wrong){fx.paypal.mockReset().mockResolvedValueOnce(reply(order));expect((await captureCall()).status).toBe(409);expect(fx.paypal).toHaveBeenCalledTimes(1);}
   expect(fx.rpc).not.toHaveBeenCalled();expect(fx.ledger).toEqual([]);
 });
 it('never captures an approved order with pending or ambiguous capture history',async()=>{
   fx.rate.fees_waived=false;baseRow();
   for(const payments of [{captures:[{...capture,status:'PENDING'}]},{captures:[capture,capture]},{authorizations:[{}]},{refunds:[{}]}]){
     fx.paypal.mockReset().mockResolvedValueOnce(reply({...approved,purchase_units:[{...unit,payments}]}));
     expect((await captureCall()).status).toBe(409);expect(fx.paypal).toHaveBeenCalledTimes(1);
   }expect(fx.rpc).not.toHaveBeenCalled();
 });
 it('rejects wrong capture id, gross/currency, final marker, and inconsistent fee/net before recording',async()=>{
   fx.rate.fees_waived=false;baseRow({capture_started_at:'2026-12-31T00:00:00Z'});
   const wrong=[{id:'?'},{amount:{currency_code:'EUR',value:'6.00'}},{amount:{currency_code:'USD',value:'5.99'}},{final_capture:false},{custom_id:'advertising:wrong'},{payee:{merchant_id:'WRONG'}},{seller_receivable_breakdown:{paypal_fee:{currency_code:'USD',value:'0.49'},net_amount:{currency_code:'USD',value:'1.00'}}}];
   for(const bad of wrong){fx.paypal.mockReset().mockResolvedValueOnce(reply({...completed,purchase_units:[{...unit,payments:{captures:[{...capture,...bad}]}}]}));expect((await captureCall()).status).toBe(409);expect(fx.paypal).toHaveBeenCalledTimes(1);}
   expect(fx.rpc).not.toHaveBeenCalled();expect(fx.ledger).toEqual([]);
 });
 it('does not contact provider when owner differs or origin/env differs',async()=>{
   fx.rate.fees_waived=false;baseRow({owner_user_id:other});
   expect((await captureCall()).status).toBe(404);expect(fx.paypal).not.toHaveBeenCalled();
   baseRow();fx.base.mockResolvedValueOnce('https://api-m.paypal.com');expect((await captureCall()).status).toBe(503);
   baseRow({paypal_env:'live'});expect((await captureCall()).status).toBe(409);expect(fx.paypal).not.toHaveBeenCalled();
 });
 it('requires durable receipt evidence and does not report a refunded checkout newly paid',async()=>{
   const row=paidRow();expect((await captureCall()).body.paid).toBe(true);
   addLedger('REFUND1','refund',100);expect(await readAdReceipt(db as never,row)).toMatchObject({status:'partially_refunded',adjusted:100});
   expect((await captureCall()).body).toMatchObject({paid:false,status:'partially_refunded'});
   addLedger('REFUND2','refund',500);expect((await captureCall()).body).toMatchObject({paid:false,status:'refunded'});
   fx.ledger=[];expect((await captureCall()).status).toBe(409);expect(fx.paypal).not.toHaveBeenCalled();
 });
 it('preserves legacy in-flight Featured settlement but denies all new standalone Featured',async()=>{
   fx.rate.fees_waived=false;expect((await call({...body,placement:'featured'})).status).toBe(403);
   baseRow({placement:'featured'});expect((await captureCall()).status).toBe(403);
   fx.rows[id].capture_started_at='2026-12-31T00:00:00Z';fx.paypal.mockResolvedValueOnce(reply(completed));
   expect(await captureCall()).toEqual({status:200,body:{paid:true}});expect(fx.paypal).toHaveBeenCalledTimes(1);
   expect(fx.rpc).toHaveBeenCalledExactlyOnceWith('record_business_ad_capture',expect.objectContaining({p_checkout:id}));
 });
});
describe('signed advertising webhook reconciliation (mock provider/DB only)',()=>{
 const resource={...capture,supplementary_data:{related_ids:{order_id:orderId}}};
 const refund=(gross='1.00',rid='REFUND1')=>({id:rid,status:'COMPLETED',amount:{currency_code:'USD',value:gross},
   supplementary_data:{related_ids:{order_id:orderId,capture_id:captureId}},links:[{rel:'up',href:'https://api-m.sandbox.paypal.com/v2/payments/captures/'+captureId}]});
 it('matches signed completion to authenticated original order, records only ad ledger, leaves unknown events alone',async()=>{
   baseRow({capture_started_at:'2026-12-31T00:00:00Z'});fx.paypal.mockResolvedValueOnce(reply(completed));
   expect(await handleAdPayPalWebhook(db as never,'PAYMENT.CAPTURE.COMPLETED',resource,'event')).toBe(true);
   expect(fx.rpc).toHaveBeenCalledExactlyOnceWith('record_business_ad_capture',expect.objectContaining({p_gross:600,p_capture:captureId}));
   expect(await handleAdPayPalWebhook(db as never,'PAYMENT.CAPTURE.COMPLETED',{...resource,id:'DIFFERENT',supplementary_data:{related_ids:{order_id:'DIFFERENT'}}},'event')).toBe(false);
   expect(fx.paypal).toHaveBeenCalledTimes(1);
 });
 it('rejects unauthorised or differing event/order/capture before ledger',async()=>{
   baseRow();await expect(handleAdPayPalWebhook(db as never,'PAYMENT.CAPTURE.COMPLETED',resource,'event')).rejects.toThrow();
   fx.rows[id].capture_started_at='2026-12-31T00:00:00Z';fx.paypal.mockResolvedValueOnce(reply(completed));
   await expect(handleAdPayPalWebhook(db as never,'PAYMENT.CAPTURE.COMPLETED',{...resource,id:'WRONG'},'event')).rejects.toThrow();
   expect(fx.rpc).not.toHaveBeenCalled();
 });
 it('matches provider refund details and records distinct partial/full refund once; no late completion regrant',async()=>{
   const row=paidRow(), r=refund(), second=refund('5.00','REFUND2');
   const adjustedOrder={...completed,purchase_units:[{...unit,payments:{captures:[{...capture,status:'PARTIALLY_REFUNDED'}],refunds:[r]}}]};
   for(const item of [r,r,second]){fx.paypal.mockResolvedValueOnce(reply(adjustedOrder)).mockResolvedValueOnce(reply(item));
     expect(await handleAdPayPalWebhook(db as never,'PAYMENT.CAPTURE.REFUNDED',item,'event')).toBe(true);}
   expect(fx.rpc).toHaveBeenCalledTimes(2);expect(await readAdReceipt(db as never,row)).toMatchObject({status:'refunded',adjusted:600});
   fx.paypal.mockResolvedValueOnce(reply(adjustedOrder));expect(await handleAdPayPalWebhook(db as never,'PAYMENT.CAPTURE.COMPLETED',resource,'late')).toBe(true);
   expect(fx.rpc).toHaveBeenCalledTimes(2);
 });
 it('rejects forged refund origin, wrong currency/amount/provider identity and overage before ledger',async()=>{
   paidRow();const r=refund();
   await expect(handleAdPayPalWebhook(db as never,'PAYMENT.CAPTURE.REFUNDED',{...r,links:[{rel:'up',href:'https://example.invalid/v2/payments/captures/CAPTURE'}]},'event')).rejects.toThrow();
   fx.paypal.mockResolvedValueOnce(reply(completed));await expect(handleAdPayPalWebhook(db as never,'PAYMENT.CAPTURE.REFUNDED',{...r,amount:{currency_code:'EUR',value:'1.00'}},'event')).rejects.toThrow();
   fx.paypal.mockResolvedValueOnce(reply(completed)).mockResolvedValueOnce(reply({...r,id:'WRONG'}));await expect(handleAdPayPalWebhook(db as never,'PAYMENT.CAPTURE.REFUNDED',r,'event')).rejects.toThrow();
   addLedger('OLDREFUND','refund',550);fx.paypal.mockResolvedValueOnce(reply(completed)).mockResolvedValueOnce(reply(r));
   await expect(handleAdPayPalWebhook(db as never,'PAYMENT.CAPTURE.REFUNDED',r,'event')).rejects.toThrow();
   expect(fx.rpc).not.toHaveBeenCalled();
 });
 it('records signed reversal only for matching original capture, rejects mismatched amount and uses stable provider identity',async()=>{
   paidRow();const reversal={...resource,status:'REFUNDED'};
   fx.paypal.mockResolvedValueOnce(reply(completed)).mockResolvedValueOnce(reply(completed));
   expect(await handleAdPayPalWebhook(db as never,'PAYMENT.CAPTURE.REVERSED',reversal,'event')).toBe(true);
   expect(await handleAdPayPalWebhook(db as never,'PAYMENT.CAPTURE.REVERSED',reversal,'event2')).toBe(true);
   expect(fx.rpc).toHaveBeenCalledExactlyOnceWith('record_business_ad_reversal',expect.objectContaining({p_type:'reversal',p_provider_id:captureId,p_gross:600}));
 });
});

it('marked ad capture replay and signed verified refund use exact zero-payable review event only after canonical evidence',async()=>{
  const row=paidRow();row.ad_referral_snapshot_v1=true;
  expect((await captureCall()).status).toBe(200);
  expect(fx.paypal).not.toHaveBeenCalled();
  expect(fx.rpc).toHaveBeenCalledWith('record_ad_referral_review_event',{p_checkout:id,p_env:'sandbox',p_type:'capture',p_provider_id:captureId,p_expected_gross:600});
  fx.rpc.mockClear();
  const r={id:'REFUNDNEW',status:'COMPLETED',amount:{currency_code:'USD',value:'1.00'},
    supplementary_data:{related_ids:{order_id:orderId,capture_id:captureId}}};
  fx.paypal.mockResolvedValueOnce(reply(completed)).mockResolvedValueOnce(reply(r));
  expect(await handleAdPayPalWebhook(db as never,'PAYMENT.CAPTURE.REFUNDED',r as never,'signed-1')).toBe(true);
  expect(fx.rpc.mock.calls.map(c=>c[0])).toEqual(['record_business_ad_reversal','record_ad_referral_review_event']);
  expect(fx.rpc.mock.calls[1][1]).toMatchObject({p_checkout:id,p_expected_gross:100,p_type:'refund',p_provider_id:'REFUNDNEW'});
  fx.rpc.mockClear();
  fx.paypal.mockResolvedValueOnce(reply(completed)).mockResolvedValueOnce(reply(r));
  expect(await handleAdPayPalWebhook(db as never,'PAYMENT.CAPTURE.REFUNDED',r as never,'signed-retry')).toBe(true);
  expect(fx.rpc.mock.calls.map(c=>c[0])).toEqual(['record_ad_referral_review_event']);
});
it('new review cohort flag default off, paused still denies provider even when marker requested',async()=>{
  fx.enabled.mockReturnValue(false);fx.rate.fees_waived=false;vi.stubEnv('BEEZIO_AD_REFERRAL_CONTRACT_V1','true');
  expect((await call(body)).status).toBe(503);expect(fx.paypal).not.toHaveBeenCalled();expect(fx.rows).toEqual({});
});

it('only new server-marked quote gets the snapshot marker; caller body cannot turn it on or retrofit old checkout',async()=>{
  fx.rate.fees_waived=false;fx.paypal.mockResolvedValueOnce(reply(created)).mockResolvedValueOnce(reply(created));
  expect((await call({...body,ad_referral_snapshot_v1:true})).status).toBe(200);
  expect(fx.rows[id].ad_referral_snapshot_v1).toBeUndefined();
  vi.stubEnv('BEEZIO_AD_REFERRAL_CONTRACT_V1','true');
  expect((await call(body)).status).toBe(200);
  expect(fx.rows[id].ad_referral_snapshot_v1).toBeUndefined();
  fx.rows={};fx.paypal.mockResolvedValueOnce(reply(created));
  expect((await call(body)).status).toBe(200);
  expect(fx.rows[id].ad_referral_snapshot_v1).toBe(true);
});
