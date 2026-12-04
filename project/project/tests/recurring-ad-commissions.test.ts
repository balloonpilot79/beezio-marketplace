import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { expect, it } from 'vitest';
import { matchesAdPlan, originalAdSaleId } from '../netlify/functions/_lib/recurringAds';

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');

it('requires a fixed monthly USD plan with the merchant-confirmed price', () => {
  const plan = {id:'P-LIVE1',status:'ACTIVE',billing_cycles:[{
    tenure_type:'REGULAR',total_cycles:0,frequency:{interval_unit:'MONTH',interval_count:1},
    pricing_scheme:{fixed_price:{currency_code:'USD',value:'29.00'}},
  }]};
  expect(matchesAdPlan(plan,plan.id,2900)).toBe(true);
  expect(matchesAdPlan(plan,plan.id,3900)).toBe(false);
  expect(matchesAdPlan({...plan,taxes:{percentage:'5.00'}},plan.id,2900)).toBe(false);
  expect(originalAdSaleId({links:[{rel:'up',href:'https://api-m.paypal.com/v1/payments/sale/ORIGINAL-1234'}]})).toBe('ORIGINAL-1234');
});

it('credits 50% on the first charge and renewal, deduplicates, and blocks a pre-arriving refund', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create schema auth; create role anon; create role authenticated; create role service_role;
      create table auth.users(id uuid primary key);
      create table public.profiles(id uuid primary key);
      create table public.business_promotions(id uuid primary key,owner_user_id uuid,placement text,title text,description text,city text,state text,zip text,starts_at timestamptz,ends_at timestamptz,cancelled boolean,beezio_exclusive boolean);
      create table public.paypal_accounts(user_id uuid,role text,paypal_email text,is_verified boolean);
    `);
    await db.exec(readFileSync('supabase/migrations/20261204232103_recurring_ad_commissions.sql','utf8'));
    await db.query("insert into auth.users values($1)",[id(1)]);
    await db.query("insert into profiles values($1)",[id(2)]);
    await db.query("insert into paypal_accounts values($1,'PARTNER','agent@example.test',true)",[id(2)]);
    await db.query(`insert into recurring_ads(id,owner_user_id,agent_profile_id,paypal_plan_id,paypal_subscription_id,price_cents,title,city,state,zip,created_at)
      values($1,$2,$3,'P-ONE','I-ONE',2900,'Local shop','Ottumwa','IA','52501',now()-interval '60 days')`,[id(3),id(1),id(2)]);
    await db.query("select record_recurring_ad_sale($1,'SALE-FIRST',2900,now()-interval '45 days')",[id(3)]);
    await db.query("select record_recurring_ad_sale($1,'SALE-FIRST',2900,now()-interval '45 days')",[id(3)]);
    await db.query("select record_recurring_ad_sale($1,'SALE-RENEWAL',2900,now()-interval '15 days')",[id(3)]);
    await db.query("select block_recurring_ad_sale('SALE-REFUND')");
    await db.query("select record_recurring_ad_sale($1,'SALE-REFUND',2900,now()-interval '30 days')",[id(3)]);
    expect((await db.query("select count(*)::int as count from business_promotions")).rows[0]).toEqual({count:2});
    for (let n=0;n<2;n++) expect((await db.query("select recipient,amount_cents from reserve_recurring_ad_commission()")).rows)
      .toEqual([{recipient:'agent@example.test',amount_cents:1450}]);
    expect((await db.query("select * from reserve_recurring_ad_commission()")).rows).toEqual([]);
  } finally {
    await db.close();
  }
},20000);
