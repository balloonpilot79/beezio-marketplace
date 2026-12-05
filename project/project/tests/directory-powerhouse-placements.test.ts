import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';

const paid = '10000000-0000-4000-8000-000000000001';
const free = '10000000-0000-4000-8000-000000000002';
const legacy = '20000000-0000-4000-8000-000000000001';
const quote = '20000000-0000-4000-8000-000000000002';
const recurring = '30000000-0000-4000-8000-000000000001';
const renewal = '40000000-0000-4000-8000-000000000001';
const db = new PGlite();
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
    image_url text, cancelled boolean not null default false, beezio_exclusive boolean default false, ad_checkout_id uuid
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

const become = (role: 'anon' | 'authenticated', id = '') => db.exec(`reset role; set "test.uid"='${id}'; set role ${role};`);
const ownerInsert = (id: string, title: string, placement = 'featured') => db.exec(`
  insert into business_promotions(owner_user_id, title, placement, city, state, zip)
    values ('${id}', '${title}', '${placement}', 'Ottumwa','IA','52501')
`);

beforeAll(async () => {
  await db.exec(fixture);
  await db.exec(readFileSync('supabase/migrations/20261205195830_directory_powerhouse_placements.sql', 'utf8'));
});
afterAll(async () => db.close());

it('enforces new Featured/hero rights, preserves existing placements and automatically withdraws lapsed rights', async () => {
  await become('authenticated', free);
  await expect((await db.query('select public.my_directory_powerhouse_rights() as eligible')).rows).toEqual([{ eligible: false }]);
  await expect(ownerInsert(free, 'Bypass')).rejects.toThrow(/requires an approved claim/);
  await ownerInsert(free, 'Free ordinary deal', 'daily_deal');
  await become('authenticated', paid);
  await expect((await db.query('select public.my_directory_powerhouse_rights() as eligible')).rows).toEqual([{ eligible: true }]);
  await ownerInsert(paid, 'Included feature');
  await ownerInsert(paid, 'Spotlight candidate', 'daily_deal');
  await db.exec('reset role');
  await expect(db.exec(`insert into town_homepage_media values ('IA','denied','https://example.test/new.png','', '${free}')`)).rejects.toThrow(/Top of Town/);
  await db.exec(`
    update town_homepage_media set photo_url='https://example.test/edit.png' where city_key='legacy';
    insert into town_homepage_media values ('IA','ottumwa','https://example.test/new.png','', '${paid}');
  `);
  await become('anon');
  const publications = () => db.query('select title,directory_spotlight_eligible from public.public_directory_promotions order by title');
  expect((await publications()).rows).toEqual([
    { title: 'Free ordinary deal', directory_spotlight_eligible: false },
    { title: 'Included feature', directory_spotlight_eligible: false },
    { title: 'Legacy feature', directory_spotlight_eligible: false },
    { title: 'Spotlight candidate', directory_spotlight_eligible: true },
  ]);
  await db.exec('reset role; delete from paid_users;');
  await become('anon');
  expect((await publications()).rows).toEqual([
    { title: 'Free ordinary deal', directory_spotlight_eligible: false },
    { title: 'Legacy feature', directory_spotlight_eligible: false },
    { title: 'Spotlight candidate', directory_spotlight_eligible: false },
  ]);
  expect((await db.query("select title from public.business_promotions where title='Included feature'")).rows).toEqual([]);
  expect((await db.query('select city_key,photo_url,featured_business_owner_id from public.public_directory_town_homepage_media order by city_key')).rows).toEqual([
    { city_key: 'legacy', photo_url: 'https://example.test/edit.png', featured_business_owner_id: free },
    { city_key: 'ottumwa', photo_url: 'https://example.test/new.png', featured_business_owner_id: null },
  ]);
  await become('authenticated', paid);
  expect((await db.query("select title from public.business_promotions where title='Included feature'")).rows).toEqual([{ title: 'Included feature' }]);
});

it('blocks new standalone Featured charges while allowing already-initiated settlement and legacy renewals', async () => {
  await db.exec('reset role; set "test.uid" = \'\';');
  await expect(db.exec(`insert into business_ad_checkouts values(gen_random_uuid(), '${free}', 'featured', now(), null)`)).rejects.toThrow(/not sold separately/);
  await expect(db.exec(`update business_ad_checkouts set capture_started_at=now() where id='${quote}'`)).rejects.toThrow(/no longer available/);
  await db.exec(`
    update business_ad_checkouts set paypal_capture_id='capture-returned' where id='${legacy}';
    insert into business_promotions(owner_user_id,title,placement,ad_checkout_id)
      values ('${free}', 'Legacy settlement','featured','${legacy}');
    insert into business_promotions(id,owner_user_id,title,placement,city,state,zip,starts_at,ends_at)
      select p.id, '${free}', 'Legacy renewal','featured','Ottumwa','IA','52501',p.charged_at,p.charged_at+interval '1 month'
      from recurring_ad_payments p where p.id='${renewal}';
  `);
  await expect(db.exec(`insert into recurring_ads values(gen_random_uuid(), '${free}', 'new-provider-id','Ottumwa','IA','52501')`)).rejects.toThrow(/not available/);
});
