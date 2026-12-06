import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const A = 'ed5d483e-b19e-400c-9100-79d427c9bb31';
const B = 'ed5d483e-b19e-400c-9100-79d427c9bb32';
const C = 'ed5d483e-b19e-400c-9100-79d427c9bb33';
const D = 'ed5d483e-b19e-400c-9100-79d427c9bb34';
const E = 'ed5d483e-b19e-400c-9100-79d427c9bb35';
const F = 'ed5d483e-b19e-400c-9100-79d427c9bb36';

it('grants the pricing waiver only for an unambiguous active retailer owner even when new billing is paused', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create table public.profiles(id uuid primary key, user_id uuid not null);
      create table public.business_entitlements(owner_user_id uuid primary key, status text, period_start timestamptz, period_end timestamptz, zero_platform_fee boolean, plan_slug text);
      create table public.platform_settings(id integer primary key, billing_enabled boolean, paid_subscriptions_enabled boolean);
      grant select on public.profiles, public.business_entitlements, public.platform_settings to service_role;
      insert into public.profiles values ('${A}','${B}'), ('${C}','${D}'), ('${E}','${A}'), ('${F}','${F}');
      insert into public.business_entitlements values
        ('${B}', 'active', now() - interval '1 day', now() + interval '1 month', true, 'pro_retailer'),
        ('${D}', 'active', now() - interval '1 month', now() - interval '1 second', true, 'enterprise_retailer'),
        ('${F}', 'active', now() - interval '1 day', now() + interval '1 month', true, 'verified_pro');
      insert into public.platform_settings values (1, true, true);
    `);
    await db.exec(readFileSync('supabase/migrations/20261206000400_retail_fee_waiver.sql', 'utf8'));
    await db.exec('set role service_role');
    const query = () => db.query(`select seller_id from public.retail_fee_waiver_seller_ids(array['${A}','${B}','${C}','${D}','${E}','${F}']::uuid[])`);
    expect((await query()).rows).toEqual([{ seller_id: B }]);
    await db.exec('reset role; update public.platform_settings set paid_subscriptions_enabled=false; set role service_role;');
    expect((await query()).rows).toEqual([{ seller_id: B }]);
    await db.exec('reset role; set role anon;');
    await expect(query()).rejects.toThrow(/permission denied/);
  } finally {
    await db.close();
  }
}, 20_000);
