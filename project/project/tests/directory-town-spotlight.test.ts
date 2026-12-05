import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('builds public-only inventory from approved, active paid businesses in exactly the requested town', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create function auth.jwt() returns jsonb language sql stable
        as $$ select coalesce(nullif(current_setting('test.jwt',true),''),'{}')::jsonb $$;
      create table public.profiles(id text primary key,user_id text);
      create table public.store_settings(id text primary key,subdomain text);
      create table public.directory_crm_businesses(id text primary key,source_id text,market text,owner_profile_id text,store_id text);
      create table public.directory_business_claims(business_id text,status text,claimant_id text);
      create table public.products (id text primary key,title text,images jsonb,is_active boolean,status text,is_digital boolean,
        service_details jsonb,restaurant_special boolean,in_stock boolean,track_inventory boolean,stock_quantity int,total_inventory int,
        direct_marketplace_listing boolean,is_promotable boolean,affiliate_enabled boolean,seller_id text,
        pickup_mode text,local_listing_city text,pickup_state text);
      create table public.business_promotions (id text primary key,title text,placement text,city text,state text,
        owner_user_id text,image_url text,product_id text,cancelled boolean,starts_at timestamptz,ends_at timestamptz);
      create table public.classified_listings (id text primary key,title text,kind text,city text,state text,
        owner_id text,photos jsonb,price_cents int,expires_at timestamptz,updated_at timestamptz,availability text,verified boolean);
      create table public.tiers(profile_id text primary key,active boolean);
      create function public.has_directory_powerhouse(text) returns boolean language sql stable
        as $$ select exists (select from public.tiers where profile_id=$1 and active) $$;
      create function public.classified_public(l public.classified_listings) returns boolean language sql stable
        as $$ select l.verified and l.expires_at>now() $$;
      insert into public.profiles values ('paid-p','paid-u'),('free-p','free-u'),('other-p','other-u'),('pending-p','pending-u');
      insert into public.tiers values ('paid-p',true),('free-p',false),('other-p',true),('pending-p',true);
      insert into public.store_settings values ('shop','ottumwa-shop');
      insert into public.directory_crm_businesses values ('1','node-1','ottumwa-ia','paid-p','shop'),
        ('2','node-2','ottumwa-ia','free-p',null),('3','node-3','fairfield-ia','other-p',null),
        ('4','node-4','ottumwa-ia','pending-p',null);
      insert into public.directory_business_claims values ('1','approved','paid-u'),('2','approved','free-u'),
        ('3','approved','other-u'),('4','pending','pending-u');
      insert into public.products (id,title,images,is_active,status,in_stock,seller_id,pickup_mode,local_listing_city,pickup_state)
        values ('1','Town stock','["https://example.test/item.png"]',true,'active',true,'paid-p','pickup',' Ottumwa ','IA'),
        ('2','Free listing','[]',true,'active',true,'free-p','shipping',null,null),
        ('3','Out of town','[]',true,'active',true,'paid-p','pickup','Fairfield','IA'),
        ('4','Draft','[]',true,'draft',true,'paid-p','shipping',null,null),
        ('5','Sold out','[]',true,'active',false,'paid-p','shipping',null,null),
        ('6','Pending owner','[]',true,'active',true,'pending-p','shipping',null,null);
      insert into public.business_promotions values ('1','Town deal','daily_deal','Ottumwa','IA','paid-u',null,'1',false,now(),now()+interval '1 day'),
        ('2','Elsewhere','daily_deal','Fairfield','IA','paid-u',null,null,false,now(),now()+interval '1 day'),
        ('3','Expired','daily_deal','Ottumwa','IA','paid-u',null,null,false,now()-interval '2 days',now()-interval '1 day'),
        ('4','Sold out product','daily_deal','Ottumwa','IA','paid-u',null,'5',false,now(),now()+interval '1 day');
      insert into public.classified_listings values ('1','Vehicle','vehicle','Ottumwa','IA','paid-u','[]',500000,now()+interval '1 day',now(),'available',true),
        ('2','Property','property','Ottumwa','IA','paid-u','[]',20000000,now()+interval '1 day',now(),'available',true),
        ('3','Sold','vehicle','Ottumwa','IA','paid-u','[]',500000,now()+interval '1 day',now(),'sold',true),
        ('4','Unverified','vehicle','Ottumwa','IA','paid-u','[]',500000,now()+interval '1 day',now(),'available',false);
    `);
    await db.exec(readFileSync('supabase/migrations/20261205200530_directory_town_spotlight.sql', 'utf8'));
    const get = () => db.query<{ data: Record<string, { title: string }[]> }>(
      "select public.directory_publisher_town_spotlight('ottumwa-ia','Ottumwa','IA') as data");
    await db.exec('set role anon;');
    await expect(get()).rejects.toThrow(/permission denied/);
    await db.exec('reset role; set role authenticated;');
    await expect(get()).rejects.toThrow(/Directory publisher access required/);
    await db.exec(`set "test.jwt"='{"app_metadata":{"directory_publisher":true}}';`);
    const data = (await get()).rows[0].data;
    expect(data.products).toEqual([{ id: '1', title: 'Town stock', image_url: 'https://example.test/item.png' }]);
    expect(data.deals.map(row => row.title)).toEqual(['Town deal']);
    expect(data.vehicles.map(row => row.title)).toEqual(['Vehicle']);
    expect(data.properties.map(row => row.title)).toEqual(['Property']);
    expect(data.claims).toEqual([{ source_id: 'node-1', path: '/store/ottumwa-shop' }, { source_id: 'node-2', path: null }]);
    expect((await db.query("select public.directory_publisher_spotlight_markets('fairfield-ia') as town")).rows)
      .toEqual([{ town: 'ottumwa-ia' }]);
    await db.exec('reset role; update public.tiers set active=false; set role authenticated;');
    const expired = (await get()).rows[0].data;
    expect(expired.products).toEqual([]);
    expect(expired.deals).toEqual([]);
    expect(expired.vehicles).toEqual([]);
    expect(expired.properties).toEqual([]);
    expect(expired.claims).toEqual(data.claims);
  } finally {
    await db.close();
  }
});
