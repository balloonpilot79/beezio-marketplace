import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { parseServiceAddress, servicePricing } from '../shared/serviceBookings';

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const product = id(1), seller = id(2), buyer = id(3), staff = id(4), stranger = id(5);
const firstOrder = id(6), secondOrder = id(7), slot = id(8), overlap = id(9);
const details = { kind: 'lawn_care', amountCents: 6500, commissionCents: 800, funding: 'seller_payout',
  zipCodes: ['52501'], terms: 'Weather changes require buyer confirmation.' };
const offer = { ...details, title: 'Mow a small yard', sellerCents: 5700 };
const address = { ...parseServiceAddress({ line1: '1 Test Ave', city: 'Ottumwa', state: 'IA', zip: '52501' }),
  position: { lat: 41.017, lng: -92.41, accuracy: 10 } };
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as 'select null::uuid';
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit integer, allowed_mime_types text[]);
    create type public.product_status as enum ('active','draft','store_only','archived');
    create table public.products (id uuid primary key, seller_id uuid, title text, price numeric, images jsonb, is_active boolean,
      status product_status, pickup_mode text, is_digital boolean, affiliate_enabled boolean, is_promotable boolean, direct_marketplace_listing boolean);
    create table public.orders (id uuid primary key, fulfillment_method text, payment_status text, status text default 'created',
      provider_capture_id text, picked_up_at timestamptz, paid_at timestamptz, dispute_status text default 'NONE');
    create table public.profiles (id uuid, user_id uuid);
    create table public.disputes (order_id uuid, status text, refund_amount numeric);
    create table public.payout_ledger (order_id uuid, hold_release_at timestamptz);
    create table public.payout_snapshots (order_id uuid, hold_release_at timestamptz);
    create table public.order_money_ledger (order_id uuid, hold_until timestamptz, net_amount numeric);
    create table public.owner_alert_outbox (event_key text primary key, payload jsonb);
  `);
  await db.exec(readFileSync('supabase/migrations/20261130160000_restaurant_special_vouchers.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261130170000_paid_service_bookings.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261130191000_customer_service_rescheduling.sql', 'utf8'));
  const removalGuard = readdirSync('supabase/migrations').find(file => file.endsWith('_guard_archived_service_review.sql'))!;
  await db.exec(readFileSync('supabase/migrations/' + removalGuard, 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261202190000_service_order_photo_proof.sql', 'utf8'));
});
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec('truncate products, orders, service_slots, service_provider_approvals, payout_ledger, payout_snapshots, order_money_ledger, owner_alert_outbox cascade');
  await db.query("insert into products(id,seller_id,title,price,is_active,status,affiliate_enabled,service_details) values ($1,$2,'Mow a small yard',65,false,'draft',true,$3)", [product, seller, details]);
  await db.exec(`
    insert into orders(id,fulfillment_method,payment_status) values ('${firstOrder}','service','unpaid'), ('${secondOrder}','service','unpaid');
    insert into service_slots(id,seller_id,starts_at,ends_at) values
      ('${slot}','${seller}',now()+interval '5 minutes',now()+interval '65 minutes'),
      ('${overlap}','${seller}',now()+interval '15 minutes',now()+interval '75 minutes');
  `);
});

async function approve(active = true) {
  return (await db.query<{ok: boolean}>('select review_service_offer($1,$2,$3,$4) as ok', [product, staff, details, active])).rows[0].ok;
}
async function reserve(order: string, time: string) {
  return (await db.query<{ok: boolean}>('select reserve_service_booking($1,$2,$3,$4,$5,$6) as ok',
    [order, product, time, buyer, address, offer])).rows[0].ok;
}
async function action(actor: string, operation: string, data: Record<string, unknown> = {}) {
  return (await db.query<{ok: boolean}>('select service_booking_action($1,$2,$3,$4) as ok',
    [firstOrder, actor, operation, data])).rows[0].ok;
}
async function capture() {
  expect(await approve()).toBe(true);
  expect(await reserve(firstOrder, slot)).toBe(true);
  expect((await db.query<{ok: boolean}>('select begin_service_capture($1) as ok', [firstOrder])).rows[0].ok).toBe(true);
  await db.exec(`
    update orders set payment_status='paid', status='completed', provider_capture_id='confirmed' where id='${firstOrder}';
    insert into payout_ledger values ('${firstOrder}',now());
    insert into payout_snapshots values ('${firstOrder}',now());
    insert into order_money_ledger values ('${firstOrder}',now(),8);
  `);
}
const proof = (path: string) => ({ path, digest: path, position: address.position });

it('uses integer cents for both commission funding methods and rejects invalid deductions', () => {
  expect(servicePricing(6500, 800, 'buyer_price')).toEqual({ sellerCents: 6500, commissionCents: 800, subtotalCents: 7300 });
  expect(servicePricing(6500, 800, 'seller_payout')).toEqual({ sellerCents: 5700, commissionCents: 800, subtotalCents: 6500 });
  expect(servicePricing(800, 800, 'seller_payout')).toBeNull();
  expect(parseServiceAddress({ line1: '1 Test Ave', city: 'Ottumwa', state: 'IA', zip: '525019' })).toBeNull();
});

it('rejects unapproved offers and holds overlapping time without allowing capture of an expired hold', async () => {
  expect(await reserve(firstOrder, slot)).toBe(false);
  expect(await approve()).toBe(true);
  expect(await reserve(firstOrder, slot)).toBe(true);
  expect(await reserve(secondOrder, overlap)).toBe(false);
  await db.query("update service_bookings set expires_at=now()-interval '1 second' where order_id=$1", [firstOrder]);
  expect((await db.query<{ok: boolean}>('select begin_service_capture($1) as ok', [firstOrder])).rows[0].ok).toBe(false);
  expect(await reserve(secondOrder, overlap)).toBe(true);
});

it('requires separate completion photos, the service address, and buyer confirmation, starts the hold at completion, and freezes it on a report', async () => {
  await capture();
  expect(await action(stranger, 'before', proof('stranger'))).toBe(false);
  expect(await action(seller, 'completion_photo', proof('after'))).toBe(false);
  expect(await action(seller, 'scope_photo', proof('scope'))).toBe(false);
  expect(await action(buyer, 'scope_photo', proof('front yard'))).toBe(true);
  expect(await action(buyer, 'scope_photo', proof('sidewalk'))).toBe(true);
  expect(await action(buyer, 'confirm')).toBe(false);
  expect(await action(seller, 'before', proof('before'))).toBe(true);
  expect(await action(seller, 'before', proof('overwrite'))).toBe(false);
  expect(await action(seller, 'completion_photo', proof('after'))).toBe(true);
  expect(await action(seller, 'submit_proof', { addressConfirmed: true })).toBe(false);
  expect(await action(seller, 'completion_photo', { ...proof('after'), path: 'copy' })).toBe(false);
  expect(await action(seller, 'completion_photo', proof('another angle'))).toBe(true);
  expect(await action(seller, 'submit_proof')).toBe(false);
  expect(await action(seller, 'submit_proof', { addressConfirmed: true })).toBe(true);
  expect(await action(seller, 'confirm')).toBe(false);
  expect(await action(buyer, 'confirm')).toBe(true);
  const holds = await db.query(`
    select p.hold_release_at = b.completed_at + interval '336 hours' and
      p.hold_release_at = s.hold_release_at and p.hold_release_at = m.hold_until as correct
    from service_bookings b join payout_ledger p using (order_id) join payout_snapshots s using (order_id)
    join order_money_ledger m using (order_id)
  `);
  expect(holds.rows).toEqual([{ correct: true }]);
  expect(await action(buyer, 'report', { issue: 'Incomplete work' })).toBe(true);
  expect((await db.query("select extract(year from hold_until)::integer as year from order_money_ledger")).rows).toEqual([{ year: 9999 }]);
  expect((await db.query('select count(*)::integer as total from owner_alert_outbox')).rows).toEqual([{ total: 1 }]);
});

it('holds funds and notifies staff when the customer rejects the provider’s completion', async () => {
  await capture();
  const rejected = { issue: 'Job was never completed' };
  expect(await action(buyer, 'report', rejected)).toBe(false);
  expect(await action(seller, 'before', proof('before'))).toBe(true);
  expect(await action(seller, 'completion_photo', proof('after'))).toBe(true);
  expect(await action(seller, 'completion_photo', proof('another angle'))).toBe(true);
  expect(await action(seller, 'submit_proof', { addressConfirmed: true })).toBe(true);
  expect(await action(seller, 'report', rejected)).toBe(false);
  expect(await action(buyer, 'report', rejected)).toBe(true);
  expect(await action(buyer, 'confirm')).toBe(false);
  expect((await db.query('select status, issue, completed_at from service_bookings')).rows)
    .toEqual([{ status: 'review', issue: 'Job was never completed', completed_at: null }]);
  expect((await db.query("select extract(year from hold_until)::integer as year from order_money_ledger")).rows)
    .toEqual([{ year: 9999 }]);
  expect((await db.query('select count(*)::integer as total from owner_alert_outbox')).rows)
    .toEqual([{ total: 1 }]);
});

it('requires buyer acceptance for an address change and sends mismatched photo locations to staff review', async () => {
  await capture();
  const changed = { ...address, line1: '2 Test Ave' };
  expect(await action(seller, 'propose', { address: changed })).toBe(true);
  expect(await action(seller, 'accept_change')).toBe(false);
  expect(await action(buyer, 'accept_change')).toBe(true);
  expect((await db.query("select service_address->>'line1' as address from service_bookings")).rows).toEqual([{ address: '2 Test Ave' }]);
  expect(await action(seller, 'before', { path: 'before', position: { lat: 42, lng: -91, accuracy: 5 } })).toBe(true);
  expect(await action(seller, 'completion_photo', proof('after'))).toBe(true);
  expect(await action(seller, 'submit_proof', { addressConfirmed: true })).toBe(false);
  expect(await action(seller, 'completion_photo', { ...proof('after'), path: 'copy' })).toBe(false);
  expect(await action(seller, 'completion_photo', proof('another angle'))).toBe(true);
  expect(await action(seller, 'submit_proof')).toBe(false);
  expect(await action(seller, 'submit_proof', { addressConfirmed: true })).toBe(true);
  expect(await action(buyer, 'confirm')).toBe(false);
  expect((await db.query('select status from service_bookings')).rows).toEqual([{ status: 'review' }]);
  expect(await action(staff, 'staff_resume')).toBe(false);
  expect(await action(staff, 'staff_resume', { addressVerified: true })).toBe(true);
  expect(await action(buyer, 'confirm')).toBe(true);
});

it('requires staff address verification when GPS evidence is unavailable', async () => {
  await capture();
  expect(await action(seller, 'before', { path: 'before', digest: 'before' })).toBe(true);
  expect(await action(seller, 'completion_photo', proof('after'))).toBe(true);
  expect(await action(seller, 'completion_photo', proof('another angle'))).toBe(true);
  expect(await action(seller, 'submit_proof', { addressConfirmed: true })).toBe(true);
  expect(await action(buyer, 'report', { issue: 'Incomplete work' })).toBe(true);
  expect(await action(staff, 'staff_resume')).toBe(false);
  expect(await action(buyer, 'confirm')).toBe(false);
  expect(await action(staff, 'staff_resume', { addressVerified: true })).toBe(true);
  expect(await action(buyer, 'confirm')).toBe(true);
  expect((await db.query('select address_verification from service_bookings')).rows).toEqual([{ address_verification: 'staff' }]);
});

it('lets the buyer request a different date and requires the provider to approve it', async () => {
  await capture();
  const laterSlot = id(10);
  await db.query("insert into service_slots(id,seller_id,starts_at,ends_at) values ($1,$2,now()+interval '1 day',now()+interval '25 hours')", [laterSlot, seller]);
  expect(await action(buyer, 'propose', { slotId: laterSlot })).toBe(true);
  expect(await action(buyer, 'accept_change')).toBe(false);
  expect(await action(stranger, 'accept_change')).toBe(false);
  expect(await action(seller, 'accept_change')).toBe(true);
  expect((await db.query('select slot_id,change_proposal from service_bookings')).rows).toEqual([{ slot_id: laterSlot, change_proposal: null }]);
});

it('keeps archived service tiers unavailable to stale review actions and new bookings', async () => {
  expect(await approve()).toBe(true);
  await db.query("update products set status='archived', is_active=false where id=$1", [product]);
  expect(await approve()).toBe(false);
  expect(await approve(false)).toBe(false);
  expect(await reserve(firstOrder, slot)).toBe(false);
});
