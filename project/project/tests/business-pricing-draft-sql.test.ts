import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { launchPromotionRates, launchListingRateCents, launchListingKeys, legacyListingKeys } from '../src/utils/approvedLaunchRates';
const db = new PGlite();
const admin = '10000000-0000-4000-8000-000000000001';
const merchant = '10000000-0000-4000-8000-000000000002';
async function use(role?: string, user?: string) {
  await db.exec('reset role');
  await db.query("select set_config('test.uid',$1,false)",[user||'']);
  if(role) await db.exec('set role '+role);
}
beforeAll(async()=>{
 await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  grant usage on schema auth to authenticated, service_role;
  create table auth.users(id uuid primary key);
  insert into auth.users values ('${admin}'), ('${merchant}');
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
  create function public.is_beezio_admin() returns boolean language sql as $$select auth.uid()='${admin}'::uuid$$;
  create table public.subscription_plans(plan_slug text,price_cents int);
  insert into public.subscription_plans values ('pro_retailer',2900);
 `);
 await db.exec(readFileSync(new URL('../supabase/migrations/20261223151500_owner_pricing_drafts.sql',import.meta.url),'utf8'));
 await db.exec(readFileSync(new URL('../supabase/migrations/20261224021500_classified_monthly_pricing_drafts.sql',import.meta.url),'utf8'));
},30000);
afterAll(()=>db.close());
it('keeps draft prices private and independent of live catalogs',async()=>{
 await use('authenticated',admin);
 const seeded = (await db.query("select offer_key,price_cents,term_days from business_pricing_drafts where scope_key='all' order by offer_key")).rows;
 expect(seeded).toEqual([...launchPromotionRates.map(r => ({offer_key:r.key,price_cents:r.cents,term_days:r.days})), ...legacyListingKeys.map(key=>({offer_key:key,price_cents:200,term_days:null})), ...launchListingKeys.map(key=>({offer_key:key,price_cents:launchListingRateCents(key),term_days:null}))].sort((a,b)=>a.offer_key.localeCompare(b.offer_key)));
 await db.exec("update business_pricing_drafts set price_cents=null where offer_key='daily_deal' and scope_key='all'");
 await db.exec("update business_pricing_drafts set price_cents=125 where offer_key='daily_deal'");
 await db.exec("update business_pricing_drafts set price_cents=500 where offer_key='daily_deal'");
 await db.query("insert into business_pricing_drafts(offer_key,scope_key,target_owner_id,price_cents,valid_until,updated_by) values ('daily_deal',$1::uuid::text,$1::uuid,0,'2099-12-31',$2)",[merchant,admin]);
 expect((await db.query("select price_cents from business_pricing_drafts where offer_key='daily_deal' order by scope_key")).rows).toEqual([{price_cents:0},{price_cents:500}]);
 await expect(db.query("insert into business_pricing_drafts(offer_key,scope_key,target_owner_id,price_cents,updated_by) values ('featured_business',$1::uuid::text,$1::uuid,0,$2)",[merchant,admin])).rejects.toThrow();
 await db.query("insert into business_pricing_drafts(offer_key,scope_key,market_city,market_state,price_cents,updated_by) values ('vehicle_visibility_25','town:IA:ottumwa','ottumwa','IA',1500,$1)",[admin]);
 await expect(db.query("insert into business_pricing_drafts(offer_key,scope_key,market_city,market_state,price_cents,updated_by) values ('vehicle_visibility_25','town:IA:ottumwa','ottumwa','FL',1500,$1)",[admin])).rejects.toThrow();
 await db.query("insert into business_pricing_drafts(offer_key,scope_key,market_tier,price_cents,updated_by) values ('vehicle_visibility_unlimited','tier:large','large',2999,$1)",[admin]);
 await use('authenticated',merchant);
 expect((await db.query("select * from business_pricing_drafts")).rows).toEqual([]);
 await expect(db.query("insert into business_pricing_drafts(offer_key,price_cents,updated_by) values ('weekly_boost',0,$1)",[merchant])).rejects.toThrow();
 await use('anon');
 await expect(db.query("select * from business_pricing_drafts")).rejects.toThrow();
 await use();
 expect((await db.query("select price_cents from subscription_plans")).rows).toEqual([{price_cents:2900}]);
});
