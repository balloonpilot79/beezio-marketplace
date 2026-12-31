import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll,beforeAll,describe,expect,it } from 'vitest';
const id=(n:number)=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0');
const own=id(100),partnerUser=id(200),merchant=id(101),partner=id(201),otherOwner=id(300),otherMerchant=id(301),otherPartner=id(401),otherUser=id(400);
const prior='2026-12-30T00:00:00Z',asOf='2026-12-31T00:00:00Z';
let db:PGlite;
beforeAll(async()=>{
 db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create table public.profiles(id uuid primary key,user_id uuid,referred_by_affiliate_id uuid,lifetime_affiliate_attributed_at timestamptz);
 create table public.user_roles(user_id uuid,role text,is_active boolean);
 create table public.influencer_referrals(recruited_profile_id uuid,recruited_role text,influencer_profile_id uuid,created_at timestamptz);
 create table public.business_ad_checkouts(id uuid primary key,owner_user_id uuid not null,placement text not null,details jsonb not null,windows jsonb not null,
 total_cents int not null,paypal_env text not null,paypal_order_id text,paypal_capture_id text,capture_started_at timestamptz,created_at timestamptz default now());
 create table public.business_ad_ledger(paypal_env text,provider_id text,checkout_id uuid,entry_type text,amount_cents int,paypal_fee_cents int,net_cents int,
 primary key(paypal_env,entry_type,provider_id));
 insert into public.profiles(id,user_id) values('${merchant}','${own}'),('${partner}','${partnerUser}'),('${otherMerchant}','${otherOwner}'),('${otherPartner}','${otherUser}');
 insert into public.user_roles values('${own}','seller',true),('${partnerUser}','buyer',true),('${otherOwner}','seller',true),('${otherUser}','influencer',true);
 insert into public.influencer_referrals values('${merchant}','seller','${partner}','${prior}');
 insert into public.business_ad_checkouts(id,owner_user_id,placement,details,windows,total_cents,paypal_env,created_at) values('${id(90)}','${own}','daily_deal','{}','[]',600,'sandbox','${prior}');`);
 // Exact existing lifetime resolver body; no broad historical migrations or external calls.
 const source=readFileSync('supabase/migrations/20261205202600_lifetime_affiliate_attribution.sql','utf8');
 const start=source.indexOf('create or replace function public.resolve_lifetime_affiliate_referrer(');
 await db.exec(source.slice(start,source.indexOf('$$;',start)+3));
 await db.exec(readFileSync('supabase/migrations/20261231205000_optional_ad_referral_review_contract.sql','utf8'));
},30000);
afterAll(async()=>db.close());
const checkout=(n:number,owner=own,mark=true,date=asOf)=>db.query("insert into public.business_ad_checkouts(id,owner_user_id,placement,details,windows,total_cents,paypal_env,created_at,ad_referral_snapshot_v1) values($1,$2,'daily_deal','{}','[]',600,'sandbox',$3,$4)",[id(n),owner,date,mark]);
const freeze=(n:number)=>db.query('select * from beezio_ad_referral_private.snapshots where checkout_id=$1',[id(n)]).then(r=>r.rows[0] as any);
const capture=async(n:number,fee:number|null=50,net:number|null=550)=>{
 await db.query("update public.business_ad_checkouts set paypal_order_id=$1,paypal_capture_id=$2,capture_started_at=now() where id=$3",['ORDER'+n,'CAPTURE'+n,id(n)]);
 await db.query("insert into public.business_ad_ledger values('sandbox',$1,$2,'capture',600,$3,$4)",['CAPTURE'+n,id(n),fee,net]);
};
const adjust=(n:number,provider:string,amount:number,type='refund')=>db.query("insert into public.business_ad_ledger values('sandbox',$1,$2,$3,$4,null,null)",[provider,id(n),type,amount]);
const event=(n:number,provider:string,amount:number,type='capture',env='sandbox')=>db.query('select public.record_ad_referral_review_event($1,$2,$3,$4,$5) as result',[id(n),env,type,provider,amount]).then(r=>(r.rows[0] as any).result);
describe('optional ad referral frozen review only',()=>{
 it('default rate and cost/refund terms null; historical and unmarked checkout never assigned',async()=>{
  expect((await db.query('select enabled,rate_basis_points,cost_policy_version,refund_policy_version from beezio_ad_referral_private.policy')).rows).toEqual([{enabled:false,rate_basis_points:null,cost_policy_version:null,refund_policy_version:null}]);
  expect(await freeze(90)).toBeUndefined();await checkout(91,own,false);expect(await freeze(91)).toBeUndefined();
  expect(await event(90,'CAPTURE90',600)).toMatchObject({skipped:true,payable_cents:0});
 });
 it('freezes real prior single seller referral and disabled terms; no earning for unpaid signup/quote',async()=>{
  await checkout(1);expect(await freeze(1)).toMatchObject({owner_user_id:own,merchant_profile_id:merchant,partner_profile_id:partner,partner_user_id:partnerUser,attribution:'valid-frozen',policy_enabled:false,rate_basis_points:null});
  await expect(event(1,'CAPTURE1',600)).rejects.toThrow('Unverified');
  expect((await db.query('select count(*) as n from beezio_ad_referral_private.review_events')).rows[0]).toMatchObject({n:0});
  await capture(1);expect(await event(1,'CAPTURE1',600)).toMatchObject({review_only:true,payable_cents:0,reason:'rate-or-policy-not-approved'});
 });
 it('no prior valid partner means zero; late assignment cannot alter frozen snapshot',async()=>{
  await checkout(2,otherOwner);expect(await freeze(2)).toMatchObject({attribution:'none',partner_profile_id:null});
  await db.query('insert into public.influencer_referrals values($1,$2,$3,$4)',[otherMerchant,'seller',otherPartner,'2027-01-02T00:00:00Z']);
  await capture(2);expect(await event(2,'CAPTURE2',600)).toMatchObject({reason:'no-valid-referral',payable_cents:0});
  expect(await freeze(2)).toMatchObject({attribution:'none',partner_profile_id:null});
 });
 it('self and conflicting durable sources become invalid, no new partner assignment',async()=>{
  await db.query('insert into public.influencer_referrals values($1,$2,$3,$4)',[otherMerchant,'seller',otherMerchant,prior]);
  await checkout(3,otherOwner);expect(await freeze(3)).toMatchObject({attribution:'invalid-or-ambiguous',partner_profile_id:null});
  await db.query('update public.profiles set referred_by_affiliate_id=$1,lifetime_affiliate_attributed_at=$2 where id=$3',[otherPartner,prior,merchant]);
  await checkout(4);expect(await freeze(4)).toMatchObject({attribution:'invalid-or-ambiguous',partner_profile_id:null});
  await db.query('update public.profiles set referred_by_affiliate_id=null,lifetime_affiliate_attributed_at=null where id=$1',[merchant]);
 });
 it('immutable terms/cohort and owner, private ACL, service writer only',async()=>{
  await expect(db.query('update public.business_ad_checkouts set ad_referral_snapshot_v1=false where id=$1',[id(1)])).rejects.toThrow('immutable');
  await expect(db.query('update public.business_ad_checkouts set owner_user_id=$1 where id=$2',[otherOwner,id(1)])).rejects.toThrow('immutable');
  await expect(db.query('update public.business_ad_checkouts set total_cents=1 where id=$1',[id(1)])).rejects.toThrow('immutable');
  await expect(db.query('update beezio_ad_referral_private.snapshots set rate_basis_points=10000 where checkout_id=$1',[id(1)])).rejects.toThrow('append-only');
  await expect(db.query('delete from beezio_ad_referral_private.review_events where checkout_id=$1',[id(1)])).rejects.toThrow('append-only');
  const acl=await db.query("select has_schema_privilege('authenticated','beezio_ad_referral_private','USAGE') as auth,has_schema_privilege('service_role','beezio_ad_referral_private','USAGE') as svc,has_function_privilege('anon','public.record_ad_referral_review_event(uuid,text,text,text,integer)','EXECUTE') as anon_exec,has_function_privilege('authenticated','public.record_ad_referral_review_event(uuid,text,text,text,integer)','EXECUTE') as auth_exec,has_function_privilege('service_role','public.record_ad_referral_review_event(uuid,text,text,text,integer)','EXECUTE') as svc_exec");
  expect(acl.rows).toEqual([{auth:false,svc:false,anon_exec:false,auth_exec:false,svc_exec:true}]);
  await db.exec('grant insert,select on public.business_ad_checkouts to authenticated;set role authenticated');
  try{await expect(checkout(99)).rejects.toThrow('Only advertising server');}finally{await db.exec('reset role');}
 });
 it('exact replay: same identity idempotent, cross-checkout or wrong gross/environment rejected',async()=>{
  expect(await event(1,'CAPTURE1',600)).toMatchObject({idempotent:true,payable_cents:0});
  await expect(event(2,'CAPTURE1',600)).rejects.toThrow('identity or amount');
  await expect(event(1,'CAPTURE1',500)).rejects.toThrow('identity or amount');
  await expect(event(1,'CAPTURE1',600,'capture','live')).rejects.toThrow('Unverified');
 });
 it('partial/full adjustment appended once, no positive reward or overwriting capture history',async()=>{
  await adjust(1,'REFUND1',100);expect(await event(1,'REFUND1',100,'refund')).toMatchObject({reason:'partial-adjustment-review',payable_cents:0,idempotent:false});
  expect(await event(1,'REFUND1',100,'refund')).toMatchObject({idempotent:true,payable_cents:0});
  await adjust(1,'REFUND2',500);expect(await event(1,'REFUND2',500,'refund')).toMatchObject({reason:'full-adjustment-review',payable_cents:0});
  const events=(await db.query('select entry_type,gross_cents,total_adjusted_gross_cents,payable_cents from beezio_ad_referral_private.review_events where checkout_id=$1 order by total_adjusted_gross_cents',[id(1)])).rows;
  expect(events).toEqual([{entry_type:'capture',gross_cents:600,total_adjusted_gross_cents:0,payable_cents:0},{entry_type:'refund',gross_cents:100,total_adjusted_gross_cents:100,payable_cents:0},{entry_type:'refund',gross_cents:500,total_adjusted_gross_cents:600,payable_cents:0}]);
  await adjust(1,'REFUND3',1);await expect(event(1,'REFUND3',1,'refund')).rejects.toThrow('exceeds captured amount');
 });
 it('synthetic approval test only: frozen earlier disabled stays disabled; even complete rate terms and capture net lack clearance',async()=>{
  await db.exec("update beezio_ad_referral_private.policy set enabled=true,rate_basis_points=1250,cost_policy_version='synthetic-test-cost',refund_policy_version='synthetic-test-refund',approval_reference='fixture-only',approved_at='2026-12-30'");
  await checkout(5);expect(await freeze(5)).toMatchObject({policy_enabled:true,rate_basis_points:1250});
  expect(await freeze(1)).toMatchObject({policy_enabled:false,rate_basis_points:null});
  await capture(5);expect(await event(5,'CAPTURE5',600)).toMatchObject({reason:'awaiting-cleared-approved-cost-evidence',payable_cents:0});
  await adjust(5,'REVERSAL5',600,'reversal');expect(await event(5,'REVERSAL5',600,'reversal')).toMatchObject({reason:'full-adjustment-review',payable_cents:0});
  await checkout(6);await capture(6,null,null);expect(await event(6,'CAPTURE6',600)).toMatchObject({reason:'provider-net-unverified',payable_cents:0});
  expect((await db.query('select coalesce(sum(payable_cents),0)::int as total from beezio_ad_referral_private.review_events')).rows).toEqual([{total:0}]);
 });
});
