import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const migration = (name: string) => readFileSync('supabase/migrations/' + name, 'utf8');
const seller = '00000000-0000-4000-8000-000000000001';
const listing = '00000000-0000-4000-8000-000000000002';
const order = '00000000-0000-4000-8000-000000000003';
const competingOrder = '00000000-0000-4000-8000-000000000004';

it('keeps a personal pickup listing saleable without a store and prevents a second buyer from reserving the same item', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role authenticated;
      create role anon;
      create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$ select current_setting('request.jwt.claim.sub', true)::uuid $$;
      create table profiles(id uuid, user_id uuid);
      create table products(
        id uuid primary key, seller_id uuid, title text, description text, price numeric, calculated_customer_price numeric,
        currency text, images text[], videos text[], category text, beezio_category_id uuid, is_active boolean, status text,
        stock_quantity integer, total_inventory integer, in_stock boolean, track_inventory boolean, inventory_source text,
        affiliate_enabled boolean, is_promotable boolean, direct_marketplace_listing boolean, shipping_cost numeric,
        shipping_price numeric, shipping_reserve_amount numeric, shipping_options jsonb, requires_shipping boolean,
        is_digital boolean, has_variants boolean, source text, source_platform text, dropship_provider text, lineage jsonb,
        created_at timestamptz, primary_image_url text, item_condition text, condition_notes text, merchandise_types text[],
        pickup_mode text, pickup_state text, pickup_zip text, restaurant_special boolean, restaurant_window jsonb,
        digital_download_instructions text, digital_return_policy_notice text, external_id text, average_rating numeric,
        review_count integer, tags text[], service_details jsonb
      );
      grant select, insert, update on products to authenticated;
      create table orders(id uuid primary key);
      create table order_items(order_id uuid, product_id uuid, variant_id uuid, quantity integer);
    `);
    const oldView = migration('20261130230000_buyer_catalog_views.sql').split('create view public.buyer_product_variants')[0];
    await db.exec(oldView);
    await db.exec(migration('20261107200000_vendor_inventory_reservations.sql'));
    await db.exec(migration('20261202031500_local_seller_listings.sql'));

    await db.exec(`
      set role authenticated;
      insert into products(id, seller_id, title, is_active, status, stock_quantity, direct_marketplace_listing,
        local_listing_city, local_listing_standalone, pickup_mode, pickup_state, pickup_zip)
      values ('${listing}', '${seller}', 'Used mower', true, 'active', 1, true, 'Ottumwa', true, 'pickup', 'IA', '52501');
    `);
    await expect(db.exec("update products set pickup_mode='shipping'")).rejects.toThrow(/products_local_listing_scope/);
    await db.exec("update products set local_listing_standalone=false");
    await db.exec('reset role');
    expect((await db.query('select stock_quantity, track_inventory, vendor_managed_stock, pickup_mode from products')).rows)
      .toEqual([{ stock_quantity: 1, track_inventory: true, vendor_managed_stock: true, pickup_mode: 'pickup' }]);
    expect((await db.query('select local_listing_city from buyer_products')).rows).toEqual([{ local_listing_city: 'Ottumwa' }]);

    const scopeMigration = readFileSync('supabase/migrations/20261208103652_product_marketplace_distribution.sql', 'utf8');
    await db.exec(scopeMigration);
    expect((await db.query('select distribution_scope from buyer_products')).rows).toEqual([{ distribution_scope: null }]);
    await expect(db.exec("update products set distribution_scope='unknown'")).rejects.toThrow(/products_valid_distribution_scope/);
    await db.exec("update products set distribution_scope='local'");
    expect((await db.query('select distribution_scope from buyer_products')).rows).toEqual([{ distribution_scope: 'local' }]);


    await db.exec(`
      insert into orders values ('${order}'), ('${competingOrder}');
      insert into order_items values ('${order}', '${listing}', null, 1), ('${competingOrder}', '${listing}', null, 1);
    `);
    expect((await db.query('select reserve_vendor_order($1) as ok', [order])).rows).toEqual([{ ok: true }]);
    expect((await db.query('select reserve_vendor_order($1) as ok', [competingOrder])).rows).toEqual([{ ok: false }]);
    expect((await db.query('select begin_vendor_order_capture($1) as ok', [order])).rows).toEqual([{ ok: true }]);
    await db.query('select consume_vendor_order_stock($1)', [order]);
    await db.query('select consume_vendor_order_stock($1)', [order]);
    expect((await db.query('select stock_quantity from products')).rows).toEqual([{ stock_quantity: 0 }]);
  } finally {
    await db.close();
  }
});
