import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('adds V4 snapshots without rewriting V2/V3, and protects the fee from even trusted updates', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role authenticated;
      create role service_role;
      create role anon;
      create schema beezio_founding_private;
      create table beezio_founding_private.settings (singleton boolean primary key, enrollment_open boolean not null);
      insert into beezio_founding_private.settings values (true,false);
      create table beezio_founding_private.enrollments(id int);
      create table beezio_founding_private.purchase_attribution(id int);
      create table public.products(id int primary key, marketplace_pricing_version text,
        constraint products_marketplace_pricing_version_check check (marketplace_pricing_version is null or marketplace_pricing_version = 'marketplace-item-v2'));
      create table public.orders(id int primary key, marketplace_pricing_version text, marketplace_order_processing_cents int,
        constraint orders_marketplace_pricing_version_check check (marketplace_pricing_version is null or marketplace_pricing_version in ('marketplace-item-v2','marketplace-order-v3')),
        constraint marketplace_order_processing_snapshot_check check (
          case when marketplace_pricing_version = 'marketplace-order-v3' then marketplace_order_processing_cents is not null and marketplace_order_processing_cents >= 0 else marketplace_order_processing_cents is null end));
      grant select,insert,update on public.orders to authenticated,service_role;
      insert into public.orders values (1,null,null),(2,'marketplace-item-v2',null),(3,'marketplace-order-v3',225);
      insert into public.products values (1,null),(2,'marketplace-item-v2');
    `);
    await db.exec(readFileSync('supabase/migrations/20261224022000_marketplace_order_sliding_v4.sql','utf8'));
    expect((await db.query('select id, marketplace_pricing_version, marketplace_order_processing_cents, marketplace_v4_fee_cents from public.orders order by id')).rows).toEqual([
      {id:1,marketplace_pricing_version:null,marketplace_order_processing_cents:null,marketplace_v4_fee_cents:null},
      {id:2,marketplace_pricing_version:'marketplace-item-v2',marketplace_order_processing_cents:null,marketplace_v4_fee_cents:null},
      {id:3,marketplace_pricing_version:'marketplace-order-v3',marketplace_order_processing_cents:225,marketplace_v4_fee_cents:null}
    ]);
    await db.exec("insert into public.products values (3,'marketplace-item-v4')");
    expect((await db.query('select public.marketplace_v4_referral_scope_ready() as ready')).rows).toEqual([{ready:true}]);
    await db.exec("set role service_role");
    await db.exec("insert into public.orders values (4,'marketplace-order-v4',84,0),(5,'marketplace-order-v4',132,150)");
    await expect(db.exec("insert into public.orders values (6,'marketplace-order-v4',84,null)")).rejects.toThrow();
    await expect(db.exec("insert into public.orders values (6,'marketplace-order-v4',84,225)")).rejects.toThrow();
    await db.exec("insert into public.orders values (7,'marketplace-order-v4',179,300)");
    await expect(db.exec("insert into public.orders values (6,'marketplace-order-v4',null,0)")).rejects.toThrow();
    await expect(db.exec("insert into public.orders values (6,'marketplace-order-v3',84,225)")).rejects.toThrow();
    await expect(db.exec("update public.orders set marketplace_v4_fee_cents=150 where id=4")).rejects.toThrow('immutable');
    await db.exec("reset role; set role authenticated");
    await expect(db.exec("insert into public.orders values (6,'marketplace-order-v4',84,0)")).rejects.toThrow('payment server');
    await expect(db.query('select public.marketplace_v4_referral_scope_ready()')).rejects.toThrow();
    await db.exec("reset role; update beezio_founding_private.settings set enrollment_open=true; set role service_role");
    expect((await db.query('select public.marketplace_v4_referral_scope_ready() as ready')).rows).toEqual([{ready:false}]);
    await expect(db.exec("insert into public.orders values (6,'marketplace-order-v4',84,0)")).rejects.toThrow('compatibility');
    await db.exec("reset role; update beezio_founding_private.settings set enrollment_open=false; insert into beezio_founding_private.enrollments values (1); set role service_role");
    expect((await db.query('select public.marketplace_v4_referral_scope_ready() as ready')).rows).toEqual([{ready:false}]);
    await expect(db.exec("insert into public.orders values (6,'marketplace-order-v4',84,0)")).rejects.toThrow('compatibility');
    // The historical V3 scope remains writable under its original policy.
    await db.exec("insert into public.orders values (8,'marketplace-order-v3',84,null)");
  } finally { await db.close(); }
});
