import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const db = new PGlite();
const broker = '10000000-0000-4000-8000-000000000001';
const ref = '10000000-0000-4000-8000-000000000002';
const other = '10000000-0000-4000-8000-000000000003';
const admin = '10000000-0000-4000-8000-000000000004';
const anotherListing = '10000000-0000-4000-8000-000000000021';
const provider = 'I-SUBSCRIBER01';
const planId = 'P-PLANBROKER01';
const validOrder = 'ORDERABCDE12345';
const otherOrder = 'ORDERABCDE12346';
const bootstrap = readFileSync(new URL('../supabase/migrations/20261206000200_business_billing_engine.sql', import.meta.url), 'utf8');

async function use(role?: string, id?: string) {
  await db.exec('reset role');
  await db.query("select set_config('test.uid',$1,false)", [id || '']);
  if (role) await db.exec('set role ' + role);
}
async function result(sql:string, args?: unknown[]) {
  const row = (await db.query<{ value: Record<string, unknown> }>(sql,args)).rows[0];
  return row?.value;
}
async function join(id: string, type: string, email: string) {
  await use('authenticated', id);
  return result("select b2b_join_free($1,'Business','Ottumwa','IA','5554442210',$2) value", [type,email]);
}
async function reserve(id: string, product: string, kind: string, req?: string, target?: string) {
  await use('service_role');
  return result('select b2b_reserve_checkout($1,$2,$3,$4,null,$5) value',[id,product,kind,target??null,req??null]);
}
async function settle(id: unknown, providerId: string, event: string, payment: string, cents: number) {
  await use('service_role');
  return result("select b2b_apply_event($1,$2,$3,$4,$5,$6,now(),$7,now(),now()+interval '1 month') value",
   [id,providerId,providerId.startsWith('I-')?'PAYMENT.SALE.COMPLETED':'PAYMENT.CAPTURE.COMPLETED',event,payment,cents,
    providerId.startsWith('I-')?'ACTIVE':'COMPLETED']);
}

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema beezio_affiliate_private;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    grant usage on schema auth to authenticated, service_role;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
    create table public.profiles(id uuid primary key,user_id uuid);
    create function public.is_beezio_admin() returns boolean language sql as $$select auth.uid()='${admin}'::uuid$$;
    create function public.resolve_lifetime_affiliate_referrer(owner uuid, as_of timestamptz default now())
      returns uuid language sql as $$select case when owner='${broker}'::uuid then '${ref}'::uuid end$$;
    create function beezio_affiliate_private.eligible_referrer(profile_id uuid) returns uuid language sql
      as $$select user_id from public.profiles where id=profile_id$$;
    create table public.directory_memberships(owner_profile_id uuid, stripe_subscription_id text,paypal_subscription_id text,paypal_status text);
    create table public.products(id uuid primary key,seller_id uuid);
    create table public.classified_listings(id uuid,owner_id uuid,kind text,state text,city text,moderation text,
      availability text,expires_at timestamptz);
    insert into auth.users values
      ('${broker}','broker@example.com',now()),('${ref}','referrer@example.com',now()),
      ('${other}','other@example.com',now()),('${admin}','admin@example.com',now());
    insert into public.profiles select id,id from auth.users;
    insert into public.classified_listings values ('${anotherListing}','${other}','property','IA','Ottumwa','approved','available',null);
  `);
  await db.exec(bootstrap);
},30000);
afterAll(() => db.close());

describe.sequential('business billing migration',()=>{
 it('seeds the catalog and isolates administrative settings and checkout RPC access',async()=>{
  await use('anon');
  const flags=await result('select to_jsonb(s) value from platform_settings s');
  expect(flags).toEqual({id:1,billing_enabled:true,paid_boosts_enabled:true,paid_subscriptions_enabled:true,
    paid_daily_deals_enabled:true,referral_commissions_enabled:true});
  const plans=(await db.query<{ plan_slug:string;price_cents:number }>('select plan_slug,price_cents from subscription_plans')).rows;
  expect(Object.fromEntries(plans.map(p=>[p.plan_slug,p.price_cents]))).toEqual({
    free_directory:0,verified_pro:1900,category_sponsor:5900,free_seller:0,pro_retailer:2900,enterprise_retailer:7900,
    re_agent:4900,re_brokerage:14900,auto_independent:7900,auto_franchise:19900,
  });
  const boosts=(await db.query<{product_slug:string; price_cents:number;affiliate_commission_bps:number}>
    ('select product_slug,price_cents,affiliate_commission_bps from boost_products')).rows;
  expect(Object.fromEntries(boosts.map(b=>[b.product_slug,[b.price_cents,b.affiliate_commission_bps]]))).toEqual({
    daily_boost:[400,2500],weekend_boost:[900,2500],weekly_boost:[1500,5000],monthly_boost:[3900,5000],daily_deal_7d:[1000,5000],
  });
  await use('authenticated',other);
  expect((await db.query('update platform_settings set billing_enabled=false returning id')).rows).toEqual([]);
  await expect(db.query("select b2b_reserve_checkout($1,'daily_boost','boost')",[other])).rejects.toThrow(/permission denied/);
  await use('authenticated',admin);
  expect((await db.query('update platform_settings set billing_enabled=false returning id')).rows).toHaveLength(1);
  await db.exec('update platform_settings set billing_enabled=true');
 });

 it('joins a verified business, freezes checkout terms, activates only after one settlement and redeems a credit once',async()=>{
   expect(await join(broker,'real_estate','broker@example.com')).toMatchObject({plan_slug:'free_directory',status:'free'});
   await expect(join(other,'retail','victim@example.com')).rejects.toThrow(/verified Beezio email/);
   expect(await join(other,'retail','other@example.com')).toMatchObject({plan_slug:'free_seller',status:'free'});
   const request='10000000-0000-4000-8000-000000000040';
   const quote=await reserve(broker,'re_brokerage','subscription',request);
   expect(quote).toMatchObject({price_cents:14900,status:'reserved',currency:'USD'});
   expect(await reserve(broker,'re_brokerage','subscription',request)).toEqual(quote);
   await expect(reserve(broker,'re_agent','subscription',request)).rejects.toThrow(/different checkout details/);
   await expect(reserve(broker,'daily_boost','boost',undefined,anotherListing)).rejects.toThrow(/own active listing/);
   await result('select b2b_bind_checkout($1,$2,$3,$4) value',[quote?.id,broker,provider,planId]);
   await result("select b2b_apply_event($1,$2,'BILLING.SUBSCRIPTION.ACTIVATED','WH-ACTIVATE123',null,null,null,'ACTIVE',now(),null) value",
    [quote?.id,provider]);
   expect(await result('select to_jsonb(e) value from business_entitlements e where owner_user_id=$1',[broker])).toMatchObject({status:'free',monthly_boost_credits:0});
   await expect(settle(quote?.id,provider,'WH-INVALID123','SALE-BROKER1',100)).rejects.toThrow(/Invalid captured amount/);
   await settle(quote?.id,provider,'WH-PAYMENT123','SALE-BROKER1',14900);
   expect(await result('select to_jsonb(e) value from business_entitlements e where owner_user_id=$1',[broker]))
    .toMatchObject({status:'active',plan_slug:'re_brokerage',monthly_boost_credits:2,free_daily_deals:true,max_listings:null});
   await use('authenticated',broker);
   await result("select b2b_redeem_credit('monthly',null,null) value");
   await expect(result("select b2b_redeem_credit('monthly',null,null) value")).rejects.toThrow(/already scheduled/);
   await result("select b2b_redeem_credit('daily_deal',null,null) value");
   await settle(quote?.id,provider,'WH-PAYMENT124','SALE-BROKER1',14900);
   expect(await result('select to_jsonb(e) value from business_entitlements e where owner_user_id=$1',[broker])).toMatchObject({monthly_boost_credits:1});
   await use('authenticated',ref);
   expect(await result('select b2b_affiliate_earnings() value')).toEqual({pending_cents:7450,available_cents:0,paid_cents:0});
   await use('authenticated',other);
   expect((await db.query('select id from affiliate_ledger')).rows).toEqual([]);
   await expect(reserve(broker,'daily_deal_7d','daily_deal')).rejects.toThrow(/included in your plan/);
 });

 it('records only one product capture and preserves a refund received before the sale',async()=>{
   const boost=await reserve(broker,'daily_boost','boost');
   await result('select b2b_bind_checkout($1,$2,$3,null) value',[boost?.id,broker,validOrder]);
   await result('select b2b_authorize_capture($1,$2) value',[boost?.id,broker]);
   await settle(boost?.id,validOrder,'WH-CAPTURE123','CAPTURE-BROKER1',400);
   await settle(boost?.id,validOrder,'WH-CAPTURE124','CAPTURE-BROKER1',400);
   const another=await reserve(broker,'weekly_boost','boost');
   await result('select b2b_bind_checkout($1,$2,$3,null) value',[another?.id,broker,otherOrder]);
   await result('select b2b_authorize_capture($1,$2) value',[another?.id,broker]);
   await result("select b2b_reverse_payment('CAPTURE-BROKER2','WH-REFUND123') value");
   await settle(another?.id,otherOrder,'WH-CAPTURE125','CAPTURE-BROKER2',1500);
   expect((await db.query('select product_slug from b2b_placements where source_payment_id is not null')).rows).toEqual([{product_slug:'daily_boost'}]);
   await use('authenticated',ref);
   expect(await result('select b2b_affiliate_earnings() value')).toEqual({pending_cents:7550,available_cents:0,paid_cents:0});
   await use('service_role');
   await result("select b2b_reverse_payment('SALE-BROKER1','WH-REFUND124') value");
   expect(await result('select to_jsonb(e) value from business_entitlements e where owner_user_id=$1',[broker]))
    .toMatchObject({status:'suspended',monthly_boost_credits:0,free_daily_deals:false});
   expect((await db.query("select status from b2b_placements where source_payment_id is null")).rows)
    .toEqual([{status:'cancelled'},{status:'cancelled'}]);
 });
});
