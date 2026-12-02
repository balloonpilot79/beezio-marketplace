import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const founder = '00000000-0000-4000-8000-000000000001';
const seller = '00000000-0000-4000-8000-000000000002';
const admin = '00000000-0000-4000-8000-000000000003';
const checkout = '00000000-0000-4000-8000-000000000004';
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable
      as $$ select current_setting('test.user_id', true)::uuid $$;
    grant usage on schema auth to authenticated;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    insert into auth.users values
      ('${founder}', 'jasonlovingsr@gmail.com', now()),
      ('${seller}', 'seller@example.test', now()),
      ('${admin}', 'staff@example.test', now());
    create table user_roles (user_id uuid, role text, is_active boolean);
    insert into user_roles values ('${founder}', 'admin', true), ('${admin}', 'admin', true), ('${seller}', 'seller', true);
    create table profiles (id uuid primary key, user_id uuid);
    create table products (id uuid primary key, seller_id uuid, is_active boolean);
    create table business_promotion_rates (placement text primary key, price_cents integer, duration_days integer, fees_waived boolean);
    create table business_promotions (
      id uuid primary key default gen_random_uuid(), owner_user_id uuid not null, placement text not null,
      product_id uuid, title text not null, description text default '', city text not null, state text not null,
      zip text not null, image_url text, starts_at timestamptz not null, ends_at timestamptz not null,
      cancelled boolean not null default false
    );
    alter table business_promotions enable row level security;
    create policy promotion_free_insert on business_promotions for insert with check (true);
    create policy promotion_owner_cancel on business_promotions for update
      using (owner_user_id = auth.uid()) with check (owner_user_id = auth.uid() and cancelled);
    create policy promotion_owner_read on business_promotions for select using (owner_user_id = auth.uid());
    grant select, insert, update on business_promotions, business_promotion_rates to authenticated;
    grant select on business_promotion_rates, products, profiles to service_role;
    grant select on user_roles to authenticated;
  `);
  const migration = readdirSync('supabase/migrations').find(name => name.endsWith('_independent_business_ad_checkout.sql'))!;
  await db.exec(readFileSync('supabase/migrations/' + migration, 'utf8'));
  const exclusiveMigration = readdirSync('supabase/migrations').find(name => name.endsWith('_beezio_exclusive_deals.sql'))!;
  await db.exec(readFileSync('supabase/migrations/' + exclusiveMigration, 'utf8'));
});

afterAll(async () => db.close());

describe('launch advertising and paid placement accounting', () => {
  it('starts both waivers indefinitely at the fixed regular rates', async () => {
    const { rows } = await db.query('select * from business_promotion_rates order by placement');
    expect(rows).toEqual([
      { placement: 'daily_deal', price_cents: 200, duration_days: 1, fees_waived: true },
      { placement: 'featured', price_cents: 500, duration_days: 7, fees_waived: true },
    ]);
  });

  it('blocks direct writes, permits a free placement and preserves its original paid link', async () => {
    await db.exec(`set role authenticated; set "test.user_id" = '${seller}';`);
    await expect(db.exec("update business_promotion_rates set fees_waived = false")).rejects.toThrow(/permission denied/);
    await expect(db.exec(`select set_business_ad_waiver('${founder}', 'daily_deal', false, true)`)).rejects.toThrow(/permission denied/);
    await db.exec(`insert into business_promotions (owner_user_id, placement, title, city, state, zip, starts_at, ends_at)
      values ('${seller}', 'featured', 'Free feature', 'Ottumwa', 'IA', '52501', now(), now() + interval '7 days');`);
    const insertExclusive = (placement: string, description: string) => db.exec(`insert into business_promotions
      (owner_user_id, placement, title, description, city, state, zip, starts_at, ends_at, beezio_exclusive)
      values ('${seller}', '${placement}', 'Exclusive', '${description}', 'Ottumwa', 'IA', '52501', now(), now() + interval '1 day', true)`);
    await expect(insertExclusive('daily_deal', '   ')).rejects.toThrow(/exclusive_daily_deal/);
    await expect(insertExclusive('featured', 'Show your code')).rejects.toThrow(/exclusive_daily_deal/);
    await insertExclusive('daily_deal', 'Show your code');
    await expect(db.exec('update business_promotions set cancelled = true, ad_checkout_id = null')).rejects.toThrow(/permission denied/);
    await db.exec('update business_promotions set cancelled = true; reset role;');
  });

  it('requires explicit founder approval to activate each charge and preserves the other waiver', async () => {
    await db.exec('set role service_role');
    await expect(db.exec(`select set_business_ad_waiver('${admin}', 'daily_deal', false, true)`)).rejects.toThrow(/verified founder/);
    await expect(db.exec(`select set_business_ad_waiver('${founder}', 'daily_deal', false, false)`)).rejects.toThrow(/Explicit founder/);
    await db.exec(`select set_business_ad_waiver('${founder}', 'daily_deal', false, true)`);
    expect((await db.query('select fees_waived from business_promotion_rates order by placement')).rows)
      .toEqual([{ fees_waived: false }, { fees_waived: true }]);
    expect((await db.query('select placement, fees_waived from business_ad_waiver_history')).rows)
      .toEqual([{ placement: 'daily_deal', fees_waived: false }]);
    await db.exec(`set role authenticated; set "test.user_id" = '${seller}';`);
    await expect(db.exec(`insert into business_promotions (owner_user_id, placement, title, city, state, zip, starts_at, ends_at)
      values ('${seller}', 'daily_deal', 'Bypass', 'Ottumwa', 'IA', '52501', now(), now() + interval '1 day')`)).rejects.toThrow(/row-level security/);
    await db.exec('reset role');
  });

  it('records one capture, publishes only the purchased windows and reconciles duplicate refunds', async () => {
    await db.exec(`
      set role service_role;
      insert into business_ad_checkouts (id, owner_user_id, placement, details, windows, total_cents, paypal_env, paypal_order_id)
      values (
        '${checkout}', '${seller}', 'daily_deal',
        '{"title":"Deal","description":"Show your code","beezio_exclusive":true,"city":"Ottumwa","state":"IA","zip":"52501"}',
        '[{"starts_at":"2030-01-01T12:00:00Z","ends_at":"2030-01-02T12:00:00Z"},{"starts_at":"2030-01-02T12:00:00Z","ends_at":"2030-01-03T12:00:00Z"}]',
        400, 'sandbox', 'PAYPALORDER'
      );
    `);
    const authorize = () => db.query(`select authorize_business_ad_capture('${checkout}', '${seller}') as ok`);
    expect((await db.query(`select authorize_business_ad_capture('${checkout}', '${admin}') as ok`)).rows).toEqual([{ ok: false }]);
    expect((await authorize()).rows).toEqual([{ ok: true }]);
    await db.exec(`select set_business_ad_waiver('${founder}', 'daily_deal', true, false)`);
    expect((await authorize()).rows).toEqual([{ ok: false }]);
    const capture = (cents: number) => db.exec(`select record_business_ad_capture('${checkout}', 'PAYPALORDER', 'CAPTURE', ${cents}, 49, 351)`);
    await expect(capture(100)).rejects.toThrow(/does not match/);
    await capture(400);
    await capture(400);
    expect((await db.query('select entry_type, amount_cents, paypal_fee_cents, net_cents from business_ad_ledger')).rows)
      .toEqual([{ entry_type: 'capture', amount_cents: 400, paypal_fee_cents: 49, net_cents: 351 }]);
    const placements = () => db.query(`select cancelled, beezio_exclusive from business_promotions where ad_checkout_id = '${checkout}'`);
    expect((await placements()).rows).toEqual([{ cancelled: false, beezio_exclusive: true }, { cancelled: false, beezio_exclusive: true }]);
    const refund = (id: string, cents: number) => db.exec(
      `select record_business_ad_reversal('${checkout}', 'CAPTURE', '${id}', 'refund', ${cents}, null, null)`,
    );
    await refund('first', 100);
    await refund('first', 100);
    expect((await placements()).rows).toEqual([{ cancelled: false, beezio_exclusive: true }, { cancelled: false, beezio_exclusive: true }]);
    await refund('second', 300);
    await capture(400);
    expect((await placements()).rows).toEqual([{ cancelled: true, beezio_exclusive: true }, { cancelled: true, beezio_exclusive: true }]);
    expect((await db.query("select amount_cents from business_ad_ledger where entry_type = 'refund' order by amount_cents")).rows)
      .toEqual([{ amount_cents: 100 }, { amount_cents: 300 }]);
    await db.exec('reset role');
  });
});
