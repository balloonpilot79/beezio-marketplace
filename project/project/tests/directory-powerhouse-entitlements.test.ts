import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const free = '00000000-0000-4000-8000-000000000001';
const growth = '00000000-0000-4000-8000-000000000002';
const dominance = '00000000-0000-4000-8000-000000000003';
const legacy = '00000000-0000-4000-8000-000000000004';
const pending = '00000000-0000-4000-8000-000000000005';
const growthProfile = '00000000-0000-4000-8000-000000000099';
const db = new PGlite();

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('user.id',true),'')::uuid $$;
    create table public.profiles(id uuid primary key,user_id uuid);
    create table public.directory_crm_businesses(id int primary key,owner_profile_id uuid);
    create table public.directory_memberships(owner_profile_id uuid primary key, plan text,
      paypal_status text, paypal_subscription_id text);
    create table public.directory_business_claims(business_id int, claimant_id uuid, status text);
    create table public.products(id serial primary key, seller_id uuid,
      is_active boolean default true, status text default 'active', stock_quantity int default 1);
    grant usage on schema auth to authenticated;
    grant select, insert, update on products to authenticated, service_role;
    grant usage on sequence products_id_seq to authenticated, service_role;
    insert into profiles values ('${free}','${free}'), ('${growthProfile}','${growth}'),
      ('${dominance}','${dominance}'), ('${legacy}','${legacy}'), ('${pending}','${pending}');
    insert into directory_crm_businesses values (1,'${free}'),(2,'${growthProfile}'),(3,'${dominance}'),(4,null);
    insert into directory_business_claims values (1,'${free}','approved'),(2,'${growth}','approved'),
      (3,'${dominance}','approved'),(4,'${pending}','pending');
    insert into directory_memberships values ('${free}','growth','APPROVAL_PENDING','I-PENDING'),
      ('${growthProfile}','growth','ACTIVE','I-GROWTH'), ('${dominance}','dominance','ACTIVE','I-DOMINANCE'),
      ('${pending}','dominance','ACTIVE','I-FORGED');
    insert into products(seller_id) values ('${free}'),('${legacy}');
  `);
  await db.exec(readFileSync(new URL('../supabase/migrations/20261205195700_directory_powerhouse_entitlements.sql', import.meta.url), 'utf8'));
}, 30000);
afterAll(() => db.close());

async function allowed(user?: string) {
  if (user) await db.query('select set_config(\'user.id\',$1,false)', [user]);
  else await db.query("select set_config('user.id','',false)");
  return (await db.query<{ allowed: boolean }>('select public.directory_catalog_can_publish() as allowed')).rows[0].allowed;
}

describe('directory Powerhouse database gate', () => {
  it('requires active PayPal and an approved owned claim; independent sellers remain intact', async () => {
    await db.exec('set role authenticated');
    try {
      expect(await allowed()).toBe(false);
      expect(await allowed(free)).toBe(false);
      expect(await allowed(pending)).toBe(false);
      expect(await allowed(growth)).toBe(true);
      expect(await allowed(dominance)).toBe(true);
      expect(await allowed(legacy)).toBe(true);
      await expect(db.query('select public.has_directory_powerhouse($1)', [growth])).rejects.toThrow(/permission denied/);
    } finally { await db.exec('reset role'); }
  });

  it('blocks all product inserts for free claims, permits both paid tiers with no catalog count cap', async () => {
    await db.exec('set role service_role');
    try {
      await expect(db.query('insert into products(seller_id) values ($1)', [free])).rejects.toThrow(/Powerhouse/);
      await expect(db.query('insert into products(seller_id,is_active,status) values ($1,false,\'draft\')', [pending])).rejects.toThrow(/Powerhouse/);
      await db.query('insert into products(seller_id) select $1 from generate_series(1,501)', [growthProfile]);
      await db.query('insert into products(seller_id) values ($1),($2)', [dominance, legacy]);
      expect((await db.query("select count(*)::int as count from products where seller_id=$1", [growthProfile])).rows).toEqual([{ count: 501 }]);
    } finally { await db.exec('reset role'); }
  });

  it('keeps prior listings and inventory working after lapse, but blocks fresh publishing and relisting', async () => {
    await db.query("update directory_memberships set paypal_status='SUSPENDED' where owner_profile_id=$1", [growthProfile]);
    expect(await allowed(growth)).toBe(false);
    await expect(db.query('insert into products(seller_id) values ($1)', [growthProfile])).rejects.toThrow(/Powerhouse/);
    await db.query('update products set stock_quantity=0 where seller_id=$1', [growthProfile]);
    await db.query("update products set is_active=false,status='inactive' where seller_id=$1", [growthProfile]);
    await expect(db.query("update products set is_active=true,status='active' where seller_id=$1", [growthProfile])).rejects.toThrow(/Powerhouse/);
    expect((await db.query('select stock_quantity from products where seller_id=$1 limit 1', [growthProfile])).rows).toEqual([{ stock_quantity: 0 }]);
    await db.query("update directory_memberships set paypal_status='ACTIVE' where owner_profile_id=$1", [growthProfile]);
    expect(await allowed(growth)).toBe(true);
  });
});

it('keeps standard listings free after a claim without granting paid benefits or weakening ownership', async () => {
  await db.exec(`
    alter table products enable row level security;
    create policy test_owned_products on products to authenticated
      using (seller_id = auth.uid()) with check (seller_id = auth.uid());
  `);
  await db.exec(readFileSync(new URL('../supabase/migrations/20261208132400_free_marketplace_catalog_for_directory_sellers.sql', import.meta.url), 'utf8'));
  await db.exec('set role authenticated');
  try {
    expect(await allowed()).toBe(false);
    expect(await allowed(free)).toBe(true);
    await db.query('insert into products(seller_id) values ($1)', [free]);
    expect(await allowed(pending)).toBe(true);
    await db.query('insert into products(seller_id) values ($1)', [pending]);
    await expect(db.query('insert into products(seller_id) values ($1)', [free])).rejects.toThrow(/row-level security/);
    await expect(db.query('select public.has_directory_powerhouse($1)', [free])).rejects.toThrow(/permission denied/);
  } finally { await db.exec('reset role'); }
  expect((await db.query('select public.has_directory_powerhouse($1) as paid', [free])).rows).toEqual([{paid:false}]);
  expect((await db.query('select public.has_directory_powerhouse($1) as paid', [growth])).rows).toEqual([{paid:true}]);
});
