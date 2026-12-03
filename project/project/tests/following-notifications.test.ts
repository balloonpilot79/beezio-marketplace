import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const db = new PGlite();
const seller = '10000000-0000-4000-8000-000000000001';
const shopper = '10000000-0000-4000-8000-000000000002';
const other = '10000000-0000-4000-8000-000000000003';
const promotion = '20000000-0000-4000-8000-000000000001';
const service = '20000000-0000-4000-8000-000000000003';
const draft = '20000000-0000-4000-8000-000000000004';
const migration = (name: string) => readFileSync('supabase/migrations/' + name, 'utf8');
const notices = (user = shopper) => db.query<{ notice_key: string; title: string; unread: boolean }>('select * from public.following_notices($1)', [user]);
const feed = (user = shopper) => db.query<{ title: string; category: string; path: string }>('select * from public.following_feed($1)', [user]);

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table profiles(id uuid primary key, user_id uuid, role text, primary_role text);
    create table user_roles(user_id uuid, role text, is_active boolean);
    create table business_events(id uuid primary key default gen_random_uuid(), owner_user_id uuid references auth.users,
      title text, description text, venue text, city text, state text, zip text, starts_at timestamptz,
      ends_at timestamptz, image_url text, status text, event_type text);
    create table products(id uuid primary key, title text, seller_id uuid, is_active boolean, status text, in_stock boolean,
      stock_quantity integer, total_inventory integer, track_inventory boolean, service_details jsonb, restaurant_special boolean,
      restaurant_window jsonb, local_listing_city text, pickup_state text, affiliate_enabled boolean, is_promotable boolean,
      direct_marketplace_listing boolean, created_at timestamptz default now());
    create table business_promotions(id uuid primary key, owner_user_id uuid, title text, city text, state text,
      placement text, starts_at timestamptz, ends_at timestamptz, cancelled boolean);
    create table storefront_products(id uuid primary key, storefront_id uuid, product_id uuid);
    create table storefronts(id uuid primary key, owner_id uuid, slug text, is_active boolean);
    create table affiliate_products(id uuid primary key, product_id uuid, affiliate_id uuid, is_active boolean);
    create table affiliate_store_settings(affiliate_id uuid, subdomain text, is_active boolean);
    create table store_settings(id uuid primary key, seller_id uuid, subdomain text, store_name text, layout_config jsonb, updated_at timestamptz);
    create table service_offer_approvals(product_id uuid primary key, active boolean, approved_details jsonb);
    create table restaurant_offer_approvals(product_id uuid primary key, active boolean, approved_details jsonb);
    create function public.restaurant_offers_approved(ids uuid[]) returns boolean language sql stable as $$
      select count(*) = cardinality(ids) from public.restaurant_offer_approvals where product_id = any(ids) and active
    $$;
    insert into auth.users values ('${seller}',now()),('${shopper}',now()),('${other}',now());
    insert into profiles values ('${seller}','${seller}','seller','seller');
  `);
  await db.exec(migration('20261202153549_classified_listings.sql'));
  await db.exec(migration('20261130220000_business_follows.sql'));
  await db.exec(`insert into business_follows values ('${shopper}','${seller}',now()-interval '2 days')`);
  await db.exec(migration('20261202180000_following_notifications.sql'));
  await db.exec(migration('20261203080347_self_serve_community_publication.sql'));
}, 20000);

afterAll(() => db.close());

describe.sequential('following notification database', () => {
  it('preserves old follows, matches a second community and deduplicates overlapping follow targets', async () => {
    await db.exec(`
      select public.following_set_community('${shopper}','Ottumwa','IA',true);
      select public.following_set_community('${shopper}','Orlando','FL',true);
      insert into business_promotions values ('${promotion}','${seller}','Blitz deal','Ottumwa','IA','daily_deal',
        now()-interval '10 minutes', now()+interval '2 hours',false);
      insert into business_events(id,owner_user_id,title,city,state,ends_at,status,event_type)
        values ('${draft}','${seller}','Unpublished event','Orlando','FL',now()+interval '1 day','draft','community');
    `);
    expect((await feed()).rows).toMatchObject([{ title: 'Blitz deal', category: 'deals', path: '/deals/' + promotion }]);
    expect((await notices()).rows).toMatchObject([{ title: 'Blitz deal', unread: true }]);
    expect((await feed(other)).rows).toEqual([]);
    await db.exec(`update business_events set status='published' where id='${draft}'`);
    expect((await notices()).rows.map(row => row.title)).toEqual(['Unpublished event', 'Blitz deal']);
  });

  it('keeps category opt-outs through unfollow and refollow and supports read receipts', async () => {
    const deal = (await notices()).rows.find(row => row.title === 'Blitz deal')!;
    await db.query("insert into following_reads(shopper_id,notice_key) values($1,$2)", [shopper,deal.notice_key]);
    expect((await notices()).rows).toContainEqual(expect.objectContaining({ title:'Blitz deal', unread:false }));
    await db.exec(`
      update business_follows set disabled_categories='{deals}' where shopper_id='${shopper}';
      select public.following_set_business('${shopper}','${seller}','ice-cream-shop',false);
      select public.following_set_business('${shopper}','${seller}','ice-cream-shop',true);
    `);
    expect((await notices()).rows.map(row => row.title)).not.toContain('Blitz deal');
    expect((await feed()).rows.map(row => row.title)).toContain('Blitz deal');
    const rows = (await db.query('select disabled_categories from business_follows')).rows;
    expect(rows).toEqual([{ disabled_categories: ['deals'] }]);
  });

  it('publishes approved local services and withdraws expired and cancelled activity', async () => {
    await db.exec(`
      insert into products(id,title,seller_id,is_active,status,service_details,local_listing_city,pickup_state)
        values ('${service}','Tree care','${seller}',true,'active','{"kind":"onsite"}','Ottumwa','IA');
    `);
    expect((await feed()).rows.map(row => row.title)).not.toContain('Tree care');
    await db.exec(`
      insert into service_offer_approvals values ('${service}',true,'{"kind":"onsite"}');
      update business_promotions set ends_at=now()-interval '1 second' where id='${promotion}';
      update business_events set status='cancelled' where id='${draft}';
    `);
    expect((await notices()).rows).toMatchObject([{ title: 'Tree care', unread: true }]);
    await db.exec(`update service_offer_approvals set active=false where product_id='${service}'`);
    expect((await notices()).rows).toEqual([]);
  });

  it('delivers only verified, approved real estate and vehicle listings through the service role', async () => {
    const property = '20000000-0000-4000-8000-000000000005';
    const vehicle = '20000000-0000-4000-8000-000000000006';
    await db.exec(`
      insert into classified_verifications(owner_id,kind,business_name,license_number,license_state,status)
        values ('${seller}','property','Test Property Group','PA-1234','IA','verified'),
          ('${seller}','vehicle','Test Dealership','DL-1234','IA','verified');
      insert into classified_listings(id,owner_id,kind,category,title,description,price_cents,city,state,zip,
        photos,business_name,agent_name,contact_phone,expires_at)
        values ('${property}','${seller}','property','farmland','Sample farm','Farm listing',10000,
          'Ottumwa','IA','52501',array['https://example.com/asset'],'Test Property Group','Agent','6415550140',now()+interval '1 day'),
          ('${vehicle}','${seller}','vehicle','cars','Sample car','Car listing',10000,
          'Ottumwa','IA','52501',array['https://example.com/asset'],'Test Dealership','','6415550140',now()+interval '1 day');
    `);
    expect((await feed()).rows).toEqual([]);
    await db.exec(`
      update classified_listings set moderation='approved';
      set role service_role;
    `);
    expect((await feed()).rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ category: 'property', path: '/real-estate/' + property }),
      expect.objectContaining({ category: 'vehicles', path: '/vehicles/' + vehicle }),
    ]));
    await db.exec(`
      reset role;
      update classified_verifications set status='rejected';
    `);
    expect((await feed()).rows).toEqual([]);
  });

  it('holds website notices during quiet hours and groups daily and weekly summaries', async () => {
    await db.exec(`
      update service_offer_approvals set active=true where product_id='${service}';
      insert into following_preferences(shopper_id,time_zone,quiet_start,quiet_end)
        values ('${shopper}','UTC',(now() at time zone 'UTC' - interval '5 minutes')::time,
          (now() at time zone 'UTC' + interval '5 minutes')::time);
    `);
    expect((await notices()).rows).toEqual([]);
    await db.exec(`
      update following_preferences set cadence='daily',quiet_start=null,quiet_end=null where shopper_id='${shopper}';
      update following_activity set published_at=now()-interval '30 hours' where source_id='${service}';
      update business_follows set followed_at=now()-interval '15 days' where shopper_id='${shopper}';
    `);
    expect((await notices()).rows).toMatchObject([{ title: 'Daily Beezio summary' }]);
    await db.exec(`
      update following_preferences set cadence='weekly' where shopper_id='${shopper}';
      update following_activity set published_at=now()-interval '8 days' where source_id='${service}';
    `);
    expect((await notices()).rows).toMatchObject([{ title: 'Weekly Beezio summary' }]);
    await db.exec(`
      update following_preferences set cadence='instant' where shopper_id='${shopper}';
      update following_activity set published_at=now() where source_id='${service}';
    `);
  });

  it('claims one opted-in push once and blocks direct customer access to private tables', async () => {
    await db.exec(`
      select public.following_register_push('${shopper}','https://fcm.googleapis.com/example','key','secret');
      update following_push_subscriptions set subscribed_at=now()-interval '1 hour';
      update service_offer_approvals set active=true where product_id='${service}';
    `);
    expect((await db.query('select * from public.following_push_claim()')).rows).toMatchObject([{ title:'Tree care' }]);
    expect((await db.query('select * from public.following_push_claim()')).rows).toEqual([]);
    await db.exec("set role authenticated");
    await expect(db.query('select * from following_push_subscriptions')).rejects.toThrow(/permission denied/);
    await expect(db.query('select * from public.following_notices($1)', [other])).rejects.toThrow(/permission denied/);
    await db.exec("reset role");
    await db.query('select public.following_disable_push($1)', [shopper]);
    expect((await db.query('select * from public.following_push_claim()')).rows).toEqual([]);
  });
});

it('lets a directory-only business self-publish, discover and remove a free update', async () => {
  const storeId = '20000000-0000-4000-8000-000000000030';
  const directory = { enabled: true, category: 'Café', city: 'Daytona Beach', state: 'FL', zip: '32114', phone: '' };
  await db.query(`insert into store_settings values ($1,$2,'community-test-shop','Community Café',
    '{"business_directory":{"hours":"9 AM to 5 PM"},"business_gallery":["photo"]}',now())`, [storeId, seller]);
  const publish = (owner: string) => db.query<{ publish_community_update: string | null }>(
    'select publish_community_update($1,$2,$3,$4)',
    [owner, 'community-test-shop', 'Live music tonight', 'Join us at 6 PM.']);
  expect((await publish(other)).rows[0].publish_community_update).toBeNull();
  expect((await publish(seller)).rows[0].publish_community_update).toBeNull();
  await db.query('select publish_community_business($1,$2)', [seller, directory]);
  const { rows: [saved] } = await db.query<{layout_config: unknown}>('select layout_config from store_settings where id=$1', [storeId]);
  expect(saved.layout_config).toMatchObject({ business_gallery: ['photo'], business_directory: { ...directory, hours: '9 AM to 5 PM' } });
  const { rows: [published] } = await publish(seller);
  expect(published.publish_community_update).toBeTruthy();
  expect((await feed()).rows).toContainEqual(expect.objectContaining({
    title: 'Live music tonight', path: '/business-updates/' + published.publish_community_update,
  }));
  expect((await publish(seller)).rows[0].publish_community_update).toBeNull();
  expect((await db.query("select title from community_recent_updates('daytona beach','FL')")).rows).toEqual([{ title: 'Live music tonight' }]);
  expect((await db.query("select title from community_recent_updates('Daytona Beach','IA')")).rows).toEqual([]);
  await db.query("update following_announcements set status='removed' where id=$1", [published.publish_community_update]);
  expect((await db.query("select title from community_recent_updates('Daytona Beach','FL')")).rows).toEqual([]);
  expect((await feed()).rows.map(row => row.title)).not.toContain('Live music tonight');
});
