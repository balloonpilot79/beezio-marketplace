import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
const seller='10101010-1010-4010-8010-101010101010',buyer='20202020-2020-4020-8020-202020202020',partner='30303030-3030-4030-8030-303030303030';
const ids=(n:number)=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0');
const paid='2026-12-31T00:00:00Z',hold='2027-01-14T00:00:00Z';
let db:PGlite;
let terminalId=10;
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create table public.profiles(id uuid primary key);
 insert into public.profiles values('${seller}'),('${buyer}'),('${partner}');
 create table public.orders(id uuid primary key,marketplace_pricing_version text,founding_auto_attribution_v1 boolean default false,
  marketplace_buyer_referrer_id uuid,marketplace_seller_referrer_id uuid,status text default 'created',payment_status text default 'unpaid',
  dispute_status text,provider_order_id text,payment_provider text default 'PAYPAL',provider_capture_id text,currency text default 'USD',total_charged numeric default 10);
 create table public.payout_snapshots(id uuid default gen_random_uuid() primary key,order_id uuid,payee_user_id uuid,payee_role text,
  amount numeric,provider_capture_id text,status text,unique(order_id,payee_user_id,payee_role));
 create table public.order_money_ledger(id uuid default gen_random_uuid() primary key,source_key text unique,order_id uuid,order_item_id uuid,
  payee_type text,payee_id uuid,currency text,gross_amount numeric,net_amount numeric,status text,hold_until timestamptz,provider text,
  provider_order_id text,provider_capture_id text,metadata jsonb);
 -- Synthetic stub represents historical RPC write boundary; existing full SQL
 -- is unchanged. Test wrapper atomicity, not historical implementation parity.
 create function public.record_paypal_order_finalization(uuid,text,text,timestamptz,text,timestamptz,jsonb,jsonb,jsonb)
 returns jsonb language plpgsql as $$begin
 update public.orders set status='completed',payment_status='paid',provider_capture_id=$3 where id=$1;
 insert into public.payout_snapshots(order_id,payee_user_id,payee_role,amount,provider_capture_id,status)
 select $1,y.payee_user_id,y.payee_role,y.amount,$3,y.status from jsonb_to_recordset($9) as y(payee_user_id uuid,payee_role text,amount numeric,status text)
 on conflict(order_id,payee_user_id,payee_role) do nothing;
 return jsonb_build_object('ledger_id','synthetic-ledger');
 end$$;
 insert into public.orders(id,marketplace_pricing_version,founding_auto_attribution_v1,provider_order_id) values('${ids(100)}','marketplace-order-v3',true,'historical');`);
 await db.exec(readFileSync('supabase/migrations/20261231204000_explicit_referral_order_atomic_review.sql','utf8'));
},30000);
afterAll(async()=>db.close());
const add=async(n:number,opts:{status?:string;payment?:string;dispute?:string;ref?:boolean;both?:boolean}={})=>{
 await db.query('insert into public.orders(id,marketplace_pricing_version,provider_order_id,explicit_referral_snapshot_v1,status,payment_status,dispute_status,marketplace_buyer_referrer_id,marketplace_seller_referrer_id) values($1,$2,$3,true,$4,$5,$6,$7,$8)',
  [ids(n),'marketplace-order-v3','order-'+n,opts.status??'created',opts.payment??'unpaid',opts.dispute??null,opts.ref?partner:null,opts.both?partner:null]);
};
function args(n:number,ref=false,both=false,capture='capture-'+n){
 const reward=ref?(both?1.5:1):0;
 const p={provider_order_id:'order-'+n,provider_capture_id:capture,status:'PENDING_HOLD'};
 const snapshots=[{...p,payee_user_id:seller,payee_role:'SELLER',amount:7},...(ref?[{...p,payee_user_id:partner,payee_role:'INFLUENCER',amount:reward}]:[])];
 const base={order_id:ids(n),currency:'USD',provider:'paypal',provider_order_id:'order-'+n,provider_capture_id:capture,status:'held',hold_until:hold,metadata:{}};
 const money=[{...base,source_key:ids(n)+':seller',payee_type:'seller',payee_id:seller,gross_amount:7,net_amount:7},{...base,source_key:ids(n)+':beezio',payee_type:'beezio',payee_id:null,gross_amount:3-reward,net_amount:3-reward},...(ref?[{...base,source_key:ids(n)+':ref',payee_type:'influencer',payee_id:partner,gross_amount:reward,net_amount:reward}]:[])];
 return [ids(n),'order-'+n,capture,paid,'USD',hold,JSON.stringify({total_charged:10}),JSON.stringify({influencer_earnings:reward}),JSON.stringify(snapshots),JSON.stringify(money)];
}
const call=(a:any[])=>db.query('select public.record_explicit_v3_finalization($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb) as result',a);
const count=async(n:number,table='order_money_ledger')=>Number((await db.query<{n:number}>('select count(*) as n from public.'+table+' where order_id=$1',[ids(n)])).rows[0].n);
describe('source-only explicit V3 atomic wrapper',()=>{
 it('leaves historical founding row unchanged and denies explicit wrapper for it',async()=>{
  expect((await db.query('select explicit_referral_snapshot_v1,founding_auto_attribution_v1,status from public.orders where id=$1',[ids(100)])).rows).toEqual([{explicit_referral_snapshot_v1:false,founding_auto_attribution_v1:true,status:'created'}]);
  await expect(call(args(100))).rejects.toThrow('Not explicit V3');
  expect(await count(100)).toBe(0);
 });
 it('no referrer: actual fee remains, no commission rows, replay does not duplicate',async()=>{
  await add(1);const a=args(1);
  expect((await call(a)).rows[0]).toMatchObject({result:{money_row_count:2}});
  expect(await count(1)).toBe(2);
  expect((await db.query("select payee_type,net_amount::text from public.order_money_ledger where order_id=$1 order by payee_type",[ids(1)])).rows).toEqual([{payee_type:'beezio',net_amount:'3'},{payee_type:'seller',net_amount:'7'}]);
  await call(a);expect(await count(1)).toBe(2);
 });
 it.each([{status:'refunded',payment:'paid'},{payment:'refund_pending'},{status:'voided',payment:'paid'},{dispute:'OPEN',payment:'paid'},{payment:'declined'}])('terminal first: no new canonical writes %j',async opts=>{
  const n=terminalId++;await add(n,{...opts,ref:true});
  expect((await call(args(n,true))).rows[0]).toMatchObject({result:{review_required:true}});
  expect(await count(n)).toBe(0);expect(await count(n,'payout_snapshots')).toBe(0);
 });
 it('capture first then partial/full refund: preserve prior snapshot, deny replay; reversal path remains external',async()=>{
  await add(2,{ref:true,both:true});const a=args(2,true,true);await call(a);const before=await count(2);
  await db.query("update public.orders set payment_status='refund_pending' where id=$1",[ids(2)]);
  expect((await call(a)).rows[0]).toMatchObject({result:{review_required:true}});
  await db.query("update public.orders set status='refunded',payment_status='refunded' where id=$1",[ids(2)]);
  expect((await call(a)).rows[0]).toMatchObject({result:{review_required:true}});expect(await count(2)).toBe(before);
 });
 it('conflicting source key rollback does not leave order paid or snapshot rows',async()=>{
  await add(3);const a=args(3);
  const money=JSON.parse(String(a[9]));money[0].source_key=ids(1)+':seller';a[9]=JSON.stringify(money);
  await expect(call(a)).rejects.toThrow('Existing canonical money evidence differs');
  expect(await count(3)).toBe(0);expect(await count(3,'payout_snapshots')).toBe(0);
  expect((await db.query('select payment_status,provider_capture_id from public.orders where id=$1',[ids(3)])).rows).toEqual([{payment_status:'unpaid',provider_capture_id:null}]);
 });
 it('no-referrer reward injection or invalid capture rejected before writes',async()=>{
  await add(4);await expect(call(args(4,true))).rejects.toThrow('referral amount');
  await expect(call(args(4,false,false,'capture-1'))).rejects.toThrow('Capture is assigned');
  expect(await count(4)).toBe(0);
 });
 it('legacy RPC refuses new marked cohort; old historical authorized path stays callable',async()=>{
   const a=args(1).slice(0,9);
   await expect(db.query('select public.record_paypal_order_finalization($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb)',a)).rejects.toThrow('requires atomic finalizer');
   const legacyArgs=args(100).slice(0,9);
   const result=await db.query('select public.record_paypal_order_finalization($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb) as result',legacyArgs);
   expect(result.rows[0]).toMatchObject({result:{ledger_id:'synthetic-ledger'}});
   expect((await db.query('select explicit_referral_snapshot_v1,founding_auto_attribution_v1 from public.orders where id=$1',[ids(100)])).rows)
    .toEqual([{explicit_referral_snapshot_v1:false,founding_auto_attribution_v1:true}]);
 });
 it('cohort marker immutable and wrapper service-role only',async()=>{
  await expect(db.query('update public.orders set explicit_referral_snapshot_v1=false where id=$1',[ids(1)])).rejects.toThrow('immutable');
  const grants=await db.query("select has_function_privilege('authenticated','public.record_explicit_v3_finalization(uuid,text,text,timestamptz,text,timestamptz,jsonb,jsonb,jsonb,jsonb)','EXECUTE') as user,has_function_privilege('service_role','public.record_explicit_v3_finalization(uuid,text,text,timestamptz,text,timestamptz,jsonb,jsonb,jsonb,jsonb)','EXECUTE') as service");
  expect(grants.rows).toEqual([{user:false,service:true}]);
  const effective=await db.query("select has_function_privilege('anon','public.record_explicit_v3_finalization(uuid,text,text,timestamptz,text,timestamptz,jsonb,jsonb,jsonb,jsonb)','EXECUTE') as anon,has_function_privilege('service_role','beezio_explicit_referral_private.record_paypal_order_finalization(uuid,text,text,timestamptz,text,timestamptz,jsonb,jsonb,jsonb)','EXECUTE') as legacy_private,has_function_privilege('service_role','public.record_paypal_order_finalization(uuid,text,text,timestamptz,text,timestamptz,jsonb,jsonb,jsonb)','EXECUTE') as legacy_public,has_schema_privilege('service_role','beezio_explicit_referral_private','USAGE') as private_schema");
  expect(effective.rows).toEqual([{anon:false,legacy_private:false,legacy_public:true,private_schema:false}]);
  // Even a legacy accidentally broad INSERT/UPDATE grant cannot set the marker.
  await db.exec('grant insert,update,select on public.orders to authenticated; set role authenticated');
  try{await expect(db.query("insert into public.orders(id,marketplace_pricing_version,explicit_referral_snapshot_v1) values($1,'marketplace-order-v3',true)",[ids(999)])).rejects.toThrow('Only payment server');}
  finally{await db.exec('reset role');}

 });
});
