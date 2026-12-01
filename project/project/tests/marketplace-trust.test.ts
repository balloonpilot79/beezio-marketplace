import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const buyer = id(1), buyerProfile = id(2), seller = id(3), moderator = id(4), unverified = id(5);
const product = id(10), other = id(11), order = id(20);
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role authenticated;
    create role anon;
    create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    create table auth.users (id uuid primary key, email_confirmed_at timestamptz);
    insert into auth.users values ('${buyer}',now()), ('${seller}',now()), ('${moderator}',now()), ('${unverified}',null);
    create table profiles (id uuid primary key, user_id uuid);
    insert into profiles values ('${buyerProfile}','${buyer}');
    create table user_roles (user_id uuid, role text, is_active boolean);
    insert into user_roles values ('${moderator}','admin',true);
    grant select on user_roles to authenticated;
    create table products (id uuid primary key, seller_id uuid, is_active boolean);
    insert into products values ('${product}','${seller}',true), ('${other}','${seller}',true);
    create table orders (id uuid primary key, buyer_id uuid, user_id uuid, digital_buyer_user_id uuid,
      status text, payment_status text, payment_provider text, provider_capture_id text);
    alter table orders enable row level security;
    grant insert, select on orders to authenticated;
    grant insert on orders to service_role;
    create policy "Users can insert their own orders" on orders for insert with check (user_id=auth.uid());
    create table order_items (order_id uuid, product_id uuid, seller_id uuid);
    create table order_money_ledger (order_id uuid, payee_type text, provider_capture_id text);
    create table product_reviews (id uuid primary key default gen_random_uuid(), product_id uuid, reviewer_user_id uuid,
      rating integer, title text, content text, verified_purchase boolean, unique(product_id, reviewer_user_id));
    alter table product_reviews enable row level security;
    grant insert, update, select on product_reviews to authenticated;
    grant select on product_reviews to anon;
    create policy "Anyone can view product reviews" on product_reviews for select using (true);
    create policy "Buyers update own product reviews" on product_reviews for update
      using (reviewer_user_id=auth.uid()) with check (reviewer_user_id=auth.uid());
    create table reported_content (id uuid primary key default gen_random_uuid(),
      content_type text, content_id uuid, reporter_id uuid, reason text, description text, status text, priority text,
      assigned_to uuid, resolution_notes text, resolved_at timestamptz, resolved_by uuid,
      created_at timestamptz default now(), updated_at timestamptz default now());
    alter table reported_content enable row level security;
    create policy "Admins can view all reports" on reported_content for select using (false);
    create policy "Users can view their own reports" on reported_content for select using (reporter_id=auth.uid());
    grant select, insert, update on reported_content to authenticated;
  `);
  const filename = readdirSync('supabase/migrations').find(name => name.endsWith('_marketplace_trust_checks.sql'))!;
  await db.exec(readFileSync('supabase/migrations/' + filename, 'utf8'));
});
afterAll(async () => db.close());

const asUser = (user: string) => db.exec(`set role authenticated; set request.jwt.claim.sub='${user}';`);
const canReview = async (item = product) => (await db.query<{ allowed: boolean }>(
  'select can_review_marketplace_purchase($1) as allowed', [item],
)).rows[0].allowed;
const submit = (item: string, reviewer: string) => db.query(`
  insert into product_reviews (product_id, reviewer_user_id, rating, title, content, verified_purchase)
  values ($1,$2,1,'Honest feedback','Order arrived late',true)`, [item, reviewer]);
const report = async (reason = 'scam_fraud', item = product) => (await db.query<{ id: string }>(
  "select submit_marketplace_report('product',$1,$2,'Concern') as id", [item, reason],
)).rows[0].id;

beforeEach(async () => {
  await db.exec(`reset role;
    truncate orders, order_items, order_money_ledger, product_reviews, reported_content;
    insert into orders values ('${order}','${buyerProfile}',null,null,'completed','paid','PAYPAL','CAPTURE');
    insert into order_items values ('${order}','${product}','${seller}');
    insert into order_money_ledger values ('${order}','beezio','CAPTURE');`);
});

it('requires paid, captured and recorded evidence for the actual buyer and listing', async () => {
  await asUser(buyer);
  expect(await canReview()).toBe(true);
  expect(await canReview(other)).toBe(false);
  await expect(submit(other, buyer)).rejects.toThrow(/row-level security/);
  await submit(product, buyer);
  await expect(submit(product, buyer)).rejects.toThrow(/duplicate/);
  await expect(db.query('update product_reviews set product_id=$1', [other])).rejects.toThrow(/permission denied/);
  await expect(db.query('update product_reviews set verified_purchase=false')).rejects.toThrow(/permission denied/);
  await db.query("update product_reviews set content='Edited feedback'");
  expect((await db.query('select review_count::int as count, average_rating::float as average from marketplace_verified_review_summary($1)', [product])).rows)
    .toEqual([{ count: 1, average: 1 }]);

  await db.exec("reset role; update order_money_ledger set provider_capture_id='UNRELATED';");
  await asUser(buyer);
  expect(await canReview()).toBe(false);
  await db.exec("reset role; update order_money_ledger set provider_capture_id='CAPTURE'; update orders set payment_status='refunded';");
  await asUser(buyer);
  expect(await canReview()).toBe(false);
});

it('blocks self-reviews, unverified accounts and browser-created order rows', async () => {
  await db.exec(`update orders set buyer_id='${seller}';`);
  await asUser(seller);
  expect(await canReview()).toBe(false);
  await expect(db.exec(`insert into orders (id,user_id,status) values ('${id(30)}','${seller}','paid')`)).rejects.toThrow(/permission denied/);
  await db.exec(`reset role; update orders set buyer_id='${unverified}';`);
  await asUser(unverified);
  expect(await canReview()).toBe(false);
  await db.exec('reset role');
  expect((await db.query<{ ok: boolean }>("select has_table_privilege('service_role','public.orders','insert') as ok")).rows[0].ok).toBe(true);
});

it('routes reports to staff, deduplicates open items, and keeps decisions staff-owned', async () => {
  await asUser(unverified);
  await expect(report()).rejects.toThrow(/confirmed email/);
  await asUser(buyer);
  const reportId = await report();
  expect(await report('spam')).toBe(reportId);
  await expect(report('scam_fraud', id(999))).rejects.toThrow(/unavailable/);
  await expect(db.query('select marketplace_report_queue()')).rejects.toThrow(/active admin/);
  await expect(db.query("select review_marketplace_report($1,'resolved','checked')", [reportId])).rejects.toThrow(/active admin/);
  await expect(db.query('select resolution_notes from reported_content')).rejects.toThrow(/permission denied/);
  await asUser(moderator);
  expect((await db.query('select priority,status,product_id from marketplace_report_queue()')).rows)
    .toEqual([{ priority: 'high', status: 'pending', product_id: product }]);
  await db.query("select review_marketplace_report($1,'under_review','')", [reportId]);
  await expect(db.query("select review_marketplace_report($1,'resolved','')", [reportId])).rejects.toThrow(/resolution note/);
  await db.query("select review_marketplace_report($1,'resolved','Checked evidence')", [reportId]);
  expect((await db.query('select id from marketplace_report_queue()')).rows).toEqual([]);
  await db.exec('reset role');
  expect((await db.query('select resolved_by, resolution_notes from reported_content')).rows)
    .toEqual([{ resolved_by: moderator, resolution_notes: 'Checked evidence' }]);
});

it('caps report intake per verified account without dropping a duplicate confirmation', async () => {
  await db.query(`insert into products select
    ('00000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid, $1, true
    from generate_series(100,109) n on conflict (id) do nothing`, [seller]);
  await asUser(buyer);
  const first = await report();
  for (let n = 100; n < 109; n++) await report('spam', id(n));
  await expect(report('spam', id(109))).rejects.toThrow(/daily report limit/);
  expect(await report()).toBe(first);
});
