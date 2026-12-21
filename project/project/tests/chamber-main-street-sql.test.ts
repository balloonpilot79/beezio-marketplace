import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
const paid = '10000000-0000-4000-8000-000000000001';
const free = '10000000-0000-4000-8000-000000000002';
const legacy = '20000000-0000-4000-8000-000000000001';
const quote = '20000000-0000-4000-8000-000000000002';
const recurring = '30000000-0000-4000-8000-000000000001';
const renewal = '40000000-0000-4000-8000-000000000001';

const admin='10000000-0000-4000-8000-000000000003';
const chamber='10000000-0000-4000-8000-000000000004';
const business='10000000-0000-4000-8000-000000000005';
const claim='10000000-0000-4000-8000-000000000006';
const partner='10000000-0000-4000-8000-000000000007';
const db=new PGlite();
const fixture = `
  create role anon;
  create role authenticated;
  create role service_role bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
  grant usage on schema auth to anon,authenticated,service_role;
  create table paid_users (id uuid primary key);
  insert into paid_users values ('${paid}');
  create function public.has_directory_powerhouse(owner_user_id uuid) returns boolean
    language sql stable security definer set search_path='' as $$
    select exists(select from public.paid_users where id=owner_user_id)
  $$;
  revoke all on function public.has_directory_powerhouse(uuid) from public;
  grant execute on function public.has_directory_powerhouse(uuid) to service_role;
  create table user_roles(user_id uuid,role text,is_active boolean);
  insert into user_roles values ('${paid}','seller',true), ('${free}','seller',true);
  create table business_promotion_rates (placement text primary key, fees_waived boolean);
  insert into business_promotion_rates values ('daily_deal',true), ('featured',false);
  create table business_ad_checkouts (id uuid primary key, owner_user_id uuid, placement text,
    capture_started_at timestamptz, paypal_capture_id text);
  insert into business_ad_checkouts values ('${legacy}','${free}','featured',now(),null),
    ('${quote}','${free}','featured',null,null);
  create table recurring_ads (id uuid primary key, owner_user_id uuid, paypal_subscription_id text, city text,state text,zip text);
  insert into recurring_ads values ('${recurring}', '${free}', 'legacy-provider-id','Ottumwa','IA','52501');
  create table recurring_ad_payments (id uuid primary key, ad_id uuid, blocked_at timestamptz, charged_at timestamptz);
  insert into recurring_ad_payments values ('${renewal}', '${recurring}', null, date_trunc('day',now()));
  create table business_promotions (
    id uuid primary key default gen_random_uuid(), owner_user_id uuid not null, product_id uuid,
    title text not null, description text default '', city text, state text, zip text,
    placement text not null, starts_at timestamptz not null default now(), ends_at timestamptz not null default now()+interval '1 day',
    image_url text, cancelled boolean not null default false, beezio_exclusive boolean default false, ad_checkout_id uuid,
    constraint business_promotions_check1 check ((placement='daily_deal' and ends_at-starts_at<=interval '24 hours') or (placement='featured' and ends_at-starts_at<=interval '168 hours')),
    constraint business_promotions_title_check check (length(trim(title)) between 1 and 150),
    constraint business_promotions_description_check check (length(description)<=1000),
    constraint business_promotions_zip_check check (zip ~ '^[0-9]{5}$')
  );
  insert into business_promotions(owner_user_id,title,placement) values ('${free}','Legacy feature','featured');
  alter table business_promotions enable row level security;
  grant select on business_promotions to anon,authenticated;
  grant select on user_roles,business_promotion_rates to authenticated;
  grant insert, update on business_promotions to authenticated;
  create policy promotion_free_insert on business_promotions for insert to authenticated with check (true);
  create policy test_allow_read on business_promotions for select to anon,authenticated using (true);
  create table town_homepage_media (state text,city_key text,photo_url text, photo_alt text,featured_business_owner_id uuid);
  insert into town_homepage_media values ('IA','legacy','https://example.test/old.png','', '${free}');
`;


const asRole=(role:string,id='')=>db.exec(`reset role; set "test.uid"='${id}'; set role ${role};`);
const one=async(sql:string,params:unknown[]=[]) => (await db.query(sql,params)).rows[0];
async function redeem(placement='daily_deal') {
 return one("select public.chamber_redeem($1,$2,$3,$4,$5,$6,date_trunc('month',now() at time zone 'America/Chicago')::date) as id",[free,business,placement,'Genuine local deal','A real shop offer','https://example.test/owner-photo.jpg']);
}
beforeAll(async()=>{
 await db.exec(fixture);
 await db.exec(`
 create table auth.users(id uuid primary key);
 insert into auth.users values ('${paid}'),('${free}'),('${admin}'),('${chamber}');
 create table profiles(id uuid primary key,user_id uuid);
 insert into profiles values ('${free}','${free}');
 create table directory_crm_businesses(id uuid primary key,owner_profile_id uuid,store_id uuid,listing jsonb);
 insert into directory_crm_businesses values ('${business}','${free}',gen_random_uuid(),'{"city":"Ottumwa","state":"IA","directory":{"zip":"52501"}}');
 create table directory_business_claims(id uuid primary key,business_id uuid,claimant_id uuid,status text);
 insert into directory_business_claims values ('${claim}','${business}','${free}','approved');
 create table b2b_businesses(owner_user_id uuid primary key);
 insert into b2b_businesses values ('${free}');
 insert into user_roles values ('${admin}','admin',true);
 grant select on user_roles, profiles,b2b_businesses to service_role; grant select,update on directory_business_claims,directory_crm_businesses to service_role;
 grant insert,select,update on business_promotions to service_role;
 `);
 for(const path of ['20261205195830_directory_powerhouse_placements.sql','20261206000700_route_business_deals_to_new_billing.sql','20261221153906_chamber_main_street_partnerships.sql'])
   await db.exec(readFileSync('supabase/migrations/'+path,'utf8'));
});
afterAll(async()=>db.close());
it('verifies chamber and real business member, atomically redeems exact same-town grants, rejects bypass and withdraws paused grants',async()=>{
 await asRole('service_role');
 const applicant=await one("select public.chamber_apply($1,'Second Chamber','Oxford','NC','https://example.test','chamber@example.test') as id",[chamber]);
 expect(await one("select public.chamber_apply($1,'Second Chamber','Oxford','NC','https://example.test','chamber@example.test') as id",[chamber])).toEqual(applicant);
 await db.query('insert into public.chamber_partners(id,applicant_id,name,city,state,website,contact_email) values ($1,$2,$3,$4,$5,$6,$7)',[partner,chamber,'Ottumwa Chamber','Ottumwa','IA','https://example.test','chamber@example.test']);
 await expect(one("select public.chamber_review_partner($1,$2,'activate','verified by official contact')",[partner,free])).rejects.toThrow(/Admin access/);
 await one("select public.chamber_review_partner($1,$2,'activate','verified by official contact')",[partner,admin]);
 const {code}=await one('select code from public.chamber_partners where id=$1',[partner]) as {code:string};
 expect(code).toMatch(/^CH-[A-F0-9]{32}$/);
 await expect(one('select public.chamber_request_membership($1,$2,$3)',[paid,claim,code])).rejects.toThrow(/approved business claim/);
 await one('select public.chamber_request_membership($1,$2,$3)',[free,claim,code]);
 await expect(redeem()).rejects.toThrow(/Verified chamber membership/);
 await expect(one("select public.chamber_review_membership($1,$2,'verify','verified active paying member')",[business,free])).rejects.toThrow(/Admin access/);
 await one("select public.chamber_review_membership($1,$2,'verify','verified active paying member')",[business,admin]);
 await db.query('update directory_crm_businesses set store_id=null where id=$1',[business]);
 await expect(redeem()).rejects.toThrow(/no longer valid/);
 expect((await db.query('select * from public.chamber_redemptions')).rows).toEqual([]);
 await db.query('update directory_crm_businesses set store_id=gen_random_uuid() where id=$1',[business]);
 // An expired prior-month reservation must not use this month's benefit.
 await db.exec(`begin; insert into public.chamber_redemptions(promotion_id,business_id,owner_user_id,placement,city,state,zip,starts_at,ends_at) values ('40000000-0000-4000-8000-000000000002','${business}','${free}','daily_deal','Ottumwa','IA','52501',now()-interval '40 days',now()-interval '37 days'); insert into public.business_promotions(id,owner_user_id,placement,title,description,city,state,zip,image_url,starts_at,ends_at,directory_powerhouse_required) select promotion_id,owner_user_id,placement,'Prior month fixture','Expired','Ottumwa','IA','52501','https://example.test/old.jpg',starts_at,ends_at,true from public.chamber_redemptions where promotion_id='40000000-0000-4000-8000-000000000002'; commit;`);
 const first=await redeem();
 expect(await redeem()).toEqual(first);
 await expect(one("select public.chamber_redeem($1,$2,'daily_deal','title','description','https://example.test/photo.jpg',(date_trunc('month',now() at time zone 'America/Chicago')-interval '1 month')::date)",[free,business])).rejects.toThrow(/benefit month changed/);
 await redeem('featured');
 const grants=await db.query("select placement,city,state,extract(epoch from (ends_at-starts_at))/3600 as hours from public.chamber_redemptions where benefit_month=date_trunc('month',now() at time zone 'America/Chicago')::date order by placement");
 expect(grants.rows.map((g:any)=>[g.placement,g.city,g.state,Number(g.hours)])).toEqual([['daily_deal','Ottumwa','IA',72],['featured','Ottumwa','IA',168]]);
 await expect(db.query("update public.business_promotions set city='Denver' where id=$1",[(first as any).id])).rejects.toThrow(/scope and duration/);
 await asRole('authenticated',free);
 await expect(db.query('select * from public.chamber_partners')).rejects.toThrow(/permission denied/);
 await expect(redeem()).rejects.toThrow(/permission denied/);
 await expect(db.exec(`insert into public.business_promotions(owner_user_id,title,placement) values ('${free}','bypass','featured')`)).rejects.toThrow(/requires an approved claim/);
 await expect(db.exec(`insert into public.business_promotions(owner_user_id,title,placement) values ('${free}','daily bypass','daily_deal')`)).rejects.toThrow(/Business plan dashboard/);
 await asRole('authenticated',paid);
 await expect(db.exec(`insert into public.business_promotions(owner_user_id,title,placement,starts_at,ends_at) values ('${paid}','ordinary extended deal','daily_deal',now(),now()+interval '72 hours')`)).rejects.toThrow(/cannot exceed 24 hours/);
 const ordinary=await one(`insert into public.business_promotions(owner_user_id,title,placement,starts_at,ends_at) values ('${paid}','ordinary daily deal','daily_deal',now(),now()+interval '24 hours') returning id`);
 await asRole('service_role');
 await expect(db.query("update public.business_promotions set ends_at=starts_at+interval '72 hours' where id=$1",[(ordinary as any).id])).rejects.toThrow(/cannot exceed 24 hours/);
 await asRole('anon');
 const visible=()=>db.query("select placement,directory_spotlight_eligible from public.public_directory_promotions where title='Genuine local deal' order by placement");
 expect((await visible()).rows).toEqual([{placement:'daily_deal',directory_spotlight_eligible:true},{placement:'featured',directory_spotlight_eligible:true}]);
 await asRole('service_role');
 await one("select public.chamber_review_partner($1,$2,'pause','paused by official review')",[partner,admin]);
 await asRole('anon');
 expect((await visible()).rows).toEqual([]);
 await asRole('service_role');
 await db.query('update public.business_promotions set cancelled=true where id=$1',[(first as any).id]);
 expect(await one('select cancelled from public.business_promotions where id=$1',[(first as any).id])).toEqual({cancelled:true});
});
