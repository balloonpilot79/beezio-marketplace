import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';

const order = '00000000-0000-4000-8000-000000000001';
const buyer = '00000000-0000-4000-8000-000000000002';
const restaurant = '00000000-0000-4000-8000-000000000003';
const stranger = '00000000-0000-4000-8000-000000000004';
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated;
    create role anon;
    create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      'select nullif(current_setting(''test.user_id'', true), '''')::uuid';
    create table public.products (id uuid primary key, seller_id uuid, title text, description text, status text,
      pickup_mode text, pickup_state text, pickup_zip text, is_digital boolean, is_active boolean,
      affiliate_enabled boolean, is_promotable boolean, direct_marketplace_listing boolean, seller_ask numeric,
      affiliate_payout_amount numeric, price numeric, images jsonb);
    create table public.orders (
      id uuid primary key, seller_id uuid, fulfillment_method text, payment_status text,
      status text default 'created', paid_at timestamptz, provider_capture_id text,
      dispute_status text default 'NONE', picked_up_at timestamptz
    );
    create table public.disputes (order_id uuid, status text, refund_amount numeric);
    create table public.profiles (id uuid, user_id uuid);
    create table public.payout_ledger (order_id uuid, hold_release_at timestamptz);
    create table public.payout_snapshots (order_id uuid, hold_release_at timestamptz);
    create table public.order_money_ledger (order_id uuid, hold_until timestamptz, net_amount numeric);
  `);
  for (const migration of ['20261107210000_vendor_local_pickup.sql', '20261130160000_restaurant_special_vouchers.sql', '20261130190000_restaurant_pickup_windows.sql']) {
    const sql = readFileSync(`supabase/migrations/${migration}`, 'utf8');
    await db.exec(migration.includes('vendor_local_pickup') ? sql.slice(sql.indexOf('create function')) : sql);
  }
  await db.exec(`
    insert into public.orders (id, seller_id, fulfillment_method, payment_status) values ('${order}', '${restaurant}', 'pickup', 'unpaid');
    insert into public.restaurant_special_orders values ('${order}', '${buyer}', '[{"quantity":10,"title":"Lunch for one"}]');
  `);
});

afterAll(async () => { await db?.close(); });

async function actAs(user: string) {
  await db.exec(`set role authenticated; set test.user_id = '${user}'`);
}

async function getVouchers() {
  return (await db.query<{code: string; title: string}>(`select * from public.get_restaurant_special_vouchers('${order}')`)).rows;
}

async function checkVoucher(code: string, redeem = false) {
  const result = await db.query<{result: {status: string; remaining?: number}}>(
    'select public.restaurant_special_voucher($1, $2) as result', [code, redeem]
  );
  return result.rows[0].result;
}

it('issues ten stable codes for ten paid meals and prevents anyone other than the restaurant from redeeming', async () => {
  await actAs(buyer);
  expect(await getVouchers()).toEqual([]);
  await db.exec(`
    reset role;
    update public.orders set payment_status = 'paid', status = 'completed',
      provider_capture_id = 'confirmed-capture', paid_at = now() where id = '${order}';
    insert into public.payout_ledger values ('${order}', now());
    insert into public.payout_snapshots values ('${order}', now());
    insert into public.order_money_ledger values ('${order}', now(), 25);
  `);
  expect((await db.query("select extract(year from hold_release_at) as year from payout_ledger")).rows)
    .toEqual([{ year: '9999' }]);

  await actAs(buyer);
  const vouchers = await getVouchers();
  expect(vouchers).toHaveLength(10);
  expect(new Set(vouchers.map(voucher => voucher.code)).size).toBe(10);
  expect(vouchers.every(voucher => voucher.title === 'Lunch for one')).toBe(true);
  expect(await getVouchers()).toEqual(vouchers);
  expect(await checkVoucher(vouchers[0].code, true)).toEqual({ status: 'unavailable' });

  await actAs(stranger);
  expect(await getVouchers()).toEqual([]);
  expect(await checkVoucher(vouchers[0].code, true)).toEqual({ status: 'unavailable' });

  await actAs(restaurant);
  const legacy = await db.query(`select public.confirm_vendor_pickup('${order}') as confirmed`);
  expect(legacy.rows).toEqual([{ confirmed: false }]);
  expect(await checkVoucher(vouchers[0].code)).toMatchObject({ status: 'ready', remaining: 10 });
  expect(await checkVoucher(vouchers[0].code, true)).toMatchObject({ status: 'redeemed', remaining: 9 });
  expect(await checkVoucher(vouchers[0].code, true)).toMatchObject({ status: 'already_redeemed', remaining: 9 });

  await db.exec(`reset role; update public.orders set dispute_status = 'OPEN' where id = '${order}'`);
  expect((await db.query('select picked_up_at from public.orders')).rows).toEqual([{ picked_up_at: null }]);
  await actAs(restaurant);
  expect(await checkVoucher(vouchers[1].code, true)).toEqual({ status: 'unavailable' });

  await db.exec(`reset role; update public.orders set dispute_status = 'NONE' where id = '${order}'`);
  await actAs(restaurant);
  for (const [index, voucher] of vouchers.slice(1).entries()) {
    expect(await checkVoucher(voucher.code, true)).toMatchObject({ status: 'redeemed', remaining: 8 - index });
  }

  await db.exec('reset role');
  const holds = await db.query(`
    select p.hold_release_at = o.picked_up_at + interval '336 hours'
      and s.hold_release_at = p.hold_release_at and m.hold_until = p.hold_release_at as correct
    from public.orders o join public.payout_ledger p on p.order_id = o.id
    join public.payout_snapshots s on s.order_id = o.id join public.order_money_ledger m on m.order_id = o.id
  `);
  expect(holds.rows).toEqual([{ correct: true }]);

  await db.exec(`update public.orders set payment_status = 'refunded' where id = '${order}'`);
  await actAs(buyer);
  expect(await getVouchers()).toEqual([]);
  await actAs(restaurant);
  expect(await checkVoucher(vouchers[0].code, true)).toEqual({ status: 'unavailable' });
});

it('requires the staff-approved restaurant listing details before checkout', async () => {
  await db.exec('reset role');
  const product = '00000000-0000-4000-8000-000000000009';
  await db.query(`insert into products (id, seller_id, title, description, pickup_mode, pickup_state,
    pickup_zip, is_active, restaurant_special) values ($1, $2, 'Lunch', 'Redeem at noon', 'pickup', 'IA', '52501', false, true)`,
    [product, restaurant]);
  const approved = async () => (await db.query<{ ok: boolean }>(
    'select restaurant_offers_approved(array[$1::uuid]) as ok', [product]
  )).rows[0].ok;
  expect(await approved()).toBe(false);
  await db.query('select review_restaurant_offer($1,$2,true)', [product, restaurant]);
  expect(await approved()).toBe(true);
  await db.query("update products set description='Changed offer' where id=$1", [product]);
  expect(await approved()).toBe(false);
});


it('holds the last meals atomically, frees expired holds, and enforces the redemption window', async () => {
  await db.exec('reset role');
  const product = '00000000-0000-4000-8000-000000000011';
  const first = '00000000-0000-4000-8000-000000000012';
  const second = '00000000-0000-4000-8000-000000000013';
  const window = { startsAt: new Date(Date.now() + 600000).toISOString(), endsAt: new Date(Date.now() + 3600000).toISOString(), capacity: 2 };
  await db.query(`insert into products (id, seller_id, title, pickup_mode, pickup_state, pickup_zip,
    is_active, restaurant_special, restaurant_window) values ($1,$2,'Lunch','pickup','IA','52501',false,true,$3)`, [product, restaurant, window]);
  await db.query('select review_restaurant_offer($1,$2,true)', [product, restaurant]);
  await db.query("insert into orders(id,seller_id,fulfillment_method,payment_status) values ($1,$3,'pickup','unpaid'),($2,$3,'pickup','unpaid')", [first, second, restaurant]);
  const meals = JSON.stringify([{ productId: product, title: 'Lunch', quantity: 2 }]);
  async function reserve(orderId: string) {
    return (await db.query<{ ok: boolean }>('select reserve_restaurant_window($1,$2,$3) as ok', [orderId,buyer,meals])).rows[0].ok;
  }
  expect(await reserve(first)).toBe(true);
  expect(await reserve(second)).toBe(false);
  await expect(db.query('update products set restaurant_window=null where id=$1', [product])).rejects.toThrow('already has reservations');
  await db.query("update restaurant_window_reservations set expires_at=now()-interval '1 second' where order_id=$1", [first]);
  expect((await db.query('select begin_restaurant_window_capture($1) as ok', [first])).rows).toEqual([{ ok: false }]);
  expect(await reserve(second)).toBe(true);
  expect((await db.query('select begin_restaurant_window_capture($1) as ok', [second])).rows).toEqual([{ ok: true }]);
  await db.query("update orders set payment_status='paid',paid_at=now(),provider_capture_id='sandbox-capture' where id=$1", [second]);
  await actAs(buyer);
  const result = await db.query<{ code: string }>('select * from get_restaurant_special_vouchers($1)', [second]);
  expect(result.rows).toHaveLength(2);
  await actAs(restaurant);
  expect(await checkVoucher(result.rows[0].code, true)).toMatchObject({ status: 'too_early' });
  await db.exec('reset role');
  await db.query("update restaurant_window_reservations set starts_at=now()-interval '1 minute' where order_id=$1", [second]);
  await actAs(restaurant);
  expect(await checkVoucher(result.rows[0].code, true)).toMatchObject({ status: 'redeemed', remaining: 1 });
  await db.exec('reset role');
  await db.query("update restaurant_window_reservations set ends_at=now()-interval '1 second' where order_id=$1", [second]);
  await actAs(restaurant);
  expect(await checkVoucher(result.rows[1].code, true)).toMatchObject({ status: 'window_ended' });
});
