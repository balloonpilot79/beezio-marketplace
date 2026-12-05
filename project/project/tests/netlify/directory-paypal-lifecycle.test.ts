import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import type { Handler, HandlerEvent } from '@netlify/functions';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { handler as claimHandler } from '../../netlify/functions/directory-claims';
import { handler as webhookHandler } from '../../netlify/functions/directory-paypal-webhook';

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const OWNER_USER = id(1);
const OWNER_PROFILE = id(2);
const AGENT = id(3);
const CLAIM = id(4);
const BUSINESS = id(5);
const SUB = 'I-TESTSUB123';
const stagingOrigin = 'https://preview--beezio-marketplace.netlify.app';
const stubs = vi.hoisted(() => ({ db: null as unknown as ReturnType<typeof stageAdapter> }));
vi.mock('../../netlify/functions/_lib/supabase', () => ({ createSupabaseAdmin: () => stubs.db }));
vi.mock('../../netlify/functions/_lib/auth', () => ({
  getAuthedUser: async (header: string) => ({ user: header === 'Bearer staging-owner' ? { id: '00000000-0000-4000-8000-000000000001', email: 'owner@example.test', email_confirmed_at: '2026-01-01' } : null }),
  assertEmailVerified: () => undefined,
}));

type Row = Record<string, any>;

// Only translates the few PostgREST operations used by the handlers. All
// reservations, entitlement state, durable replay and payout rows use actual SQL.
function stageAdapter(database: PGlite) {
  const sqlId = (name: string) => {
    if (!/^[a-z_]+$/.test(name)) throw new Error('Unsupported fixture identifier');
    return '"' + name + '"';
  };
  return {
    from(table: string) {
      const args: unknown[] = [];
      const placeholder = (value: unknown) => '$' + args.push(value);
      const filters: string[] = [];
      let patch: Row | undefined;
      const where = () => filters.length ? ' where ' + filters.join(' and ') : '';
      const run = async () => {
        try {
          const predicate = where();
          if (patch) {
            const fields = Object.entries(patch).map(([key, value]) => sqlId(key) + '=' + placeholder(value)).join(',');
            return { data: (await database.query<Row>('update ' + sqlId(table) + ' set ' + fields + predicate + ' returning *', args)).rows, error: null };
          }
          if (table === 'directory_business_claims') {
            const rows = (await database.query<Row>(`select *, (select jsonb_build_object('owner_profile_id',owner_profile_id)
              from directory_crm_businesses where id=directory_business_claims.business_id) as business from directory_business_claims` + predicate, args)).rows;
            return { data: rows, error: null };
          }
          return { data: (await database.query<Row>('select * from ' + sqlId(table) + predicate, args)).rows, error: null };
        } catch (error) { return { data: null, error }; }
      };
      const query = {
        eq(field: string, value: unknown) { filters.push(sqlId(field) + '=' + placeholder(value)); return query; },
        or(expression: string) {
          filters.push('(' + expression.split(',').map(part => {
            const [field, op, ...rest] = part.split('.');
            const value = rest.join('.');
            if (op === 'is' && value === 'null') return sqlId(field) + ' is null';
            if (!['eq','lte','lt'].includes(op)) throw new Error('Unsupported fixture OR operator');
            return sqlId(field) + (op === 'eq' ? '=' : op === 'lt' ? '<' : '<=') + placeholder(value);
          }).join(' or ') + ')');
          return query;
        },
        select() { return query; },
        update(fields: Row) { patch = fields; return query; },
        async maybeSingle() {
          const { data, error } = await run();
          return { data: data?.[0] ?? null, error };
        },
        async upsert(fields: Row) {
          const pairs = Object.entries(fields);
          try {
            await database.query('insert into ' + sqlId(table) + ' (' + pairs.map(([key]) => sqlId(key)).join(',') +
              ') values (' + pairs.map((_, index) => '$' + (index + 1)).join(',') + ') on conflict(id) do nothing', pairs.map(([,value]) => value));
            return { error: null };
          } catch (error) { return { error }; }
        },
        then(resolve: (data: unknown) => unknown, reject: (error: unknown) => unknown) { return run().then(resolve, reject); },
      };
      return query;
    },
    async rpc(name: string, args: Record<string, unknown>) {
      try {
        const values = Object.values(args);
        const call = sqlId(name) + '(' + Object.keys(args).map((key, index) => sqlId(key) + ' => $' + (index + 1)).join(',') + ')';
        const reservation = name === 'reserve_directory_checkout';
        const response = await database.query<Row>(reservation ? 'select * from ' + call : 'select ' + call + ' as result', values);
        return { data: reservation ? response.rows[0] : response.rows[0]?.result, error: null };
      } catch (error) { return { data: null, error }; }
    },
  };
}

async function initializeDatabase() {
  const db = new PGlite();
  await db.exec(`
    create schema auth; create schema storage; create role anon; create role authenticated; create role service_role;
    create function auth.uid() returns uuid language sql as $$ select null::uuid $$;
    create table public.products(seller_id uuid, is_active boolean, status text);
    create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;
    create table storage.objects(bucket_id text,name text);
    create table auth.users(id uuid primary key);
    create table public.profiles(id uuid primary key,user_id uuid);
    create table public.store_settings(id uuid primary key);
    -- The dedicated attribution migration tests exercise receipt and trigger binding.
    -- This integration fixture supplies a locked signup reference to the real
    -- subscription checkout, webhook, and commission ledger.
    create table public.permanent_affiliate_fixture(owner_id uuid primary key, agent uuid not null);
    create function public.resolve_lifetime_affiliate_referrer(owner uuid) returns uuid
      language sql as $$ select agent from public.permanent_affiliate_fixture where owner_id=owner $$;
    create table public.paypal_accounts(user_id uuid,role text,paypal_email text,is_verified boolean);
  `);
  for (const name of ['20261204174140_directory_claims', '20261204175333_directory_paypal_and_rollout', '20261204234258_directory_membership_commissions', '20261205195700_directory_powerhouse_entitlements']) {
    await db.exec(readFileSync('supabase/migrations/' + name + '.sql', 'utf8'));
  }
  await db.query('insert into auth.users values($1)', [OWNER_USER]);
  await db.query('insert into profiles values($1,$2),($3,null)', [OWNER_PROFILE, OWNER_USER, AGENT]);
  await db.query(`insert into directory_crm_businesses(id,source_id,market,listing,owner_profile_id)
    values($1,'node-1','ottumwa-ia','{}',$2)`, [BUSINESS, OWNER_PROFILE]);
  await db.query(`insert into directory_business_claims(id,business_id,claimant_id,contact_email,verification_details,requested_plan,status,referrer_profile_id)
    values($1,$2,$3,'owner@example.test','synthetic approved owner','free','approved',$4)`, [CLAIM,BUSINESS,OWNER_USER,AGENT]);
  await db.query('insert into permanent_affiliate_fixture values($1,$2)', [OWNER_PROFILE, AGENT]);
  await db.query('update directory_business_claims set referrer_profile_id=null where id=$1', [CLAIM]);
  await db.query("insert into paypal_accounts values($1,'PARTNER','agent@example.test',true)", [AGENT]);
  return db;
}

let database: PGlite;
beforeEach(async () => {
  vi.stubEnv('DIRECTORY_PAYPAL_MODE', 'sandbox');
  vi.stubEnv('CONTEXT', 'deploy-preview');
  vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_RETURN_ORIGIN', stagingOrigin);
  vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_DB_REF', 'abcdefghijklmnopqrst');
  vi.stubEnv('SUPABASE_URL', 'https://abcdefghijklmnopqrst.supabase.co');
  vi.stubEnv('VITE_SUPABASE_URL', 'https://abcdefghijklmnopqrst.supabase.co');
  vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_WEBHOOK_ID', 'TEST-WEBHOOK');
  vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_GROWTH_PLAN_ID', 'P-TESTGROWTH');
  vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_DOMINANCE_PLAN_ID', 'P-TESTDOMINANCE');
  vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_CLIENT_ID', 'isolated-fixture');
  vi.stubEnv('DIRECTORY_PAYPAL_SANDBOX_CLIENT_SECRET', 'isolated-fixture');
  database = await initializeDatabase();
  stubs.db = stageAdapter(database);
}, 20000);
afterEach(async () => {
  await database?.close();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function invoke(handler: Handler, body: object, headers: Record<string,string>, queryStringParameters: Record<string,string> = {}) {
  return handler({ httpMethod: 'POST', rawUrl: stagingOrigin + '/.netlify/functions/fixture', body: JSON.stringify(body), headers, queryStringParameters } as HandlerEvent, {} as never, (() => {}) as never);
}

const checkout = (plan: string) => invoke(claimHandler, { claim: CLAIM, plan }, { authorization: 'Bearer staging-owner' }, { action: 'checkout' });
const signatureHeaders = {
  'PayPal-Auth-Algo': 'TEST', 'PayPal-Cert-Url': 'https://example.test/cert',
  'PayPal-Transmission-Id': 'FIXTURE', 'PayPal-Transmission-Sig': 'FIXTURE', 'PayPal-Transmission-Time': '2026-01-01',
};
const hook = (event_type: string, resource: Row = { id: SUB }, headers = signatureHeaders) => invoke(webhookHandler, { event_type, resource }, headers);
const timestamp = (delta = 0) => new Date(Date.now() + delta).toISOString();
const amount = (cents: number) => (cents / 100).toFixed(2);
const membership = async () => (await database.query<Row>(`select plan,paypal_status,paypal_subscription_id,checkout_id
  from directory_memberships where owner_profile_id=$1`, [OWNER_PROFILE])).rows[0];
const payments = () => database.query<Row>(`select paypal_sale_id,gross_cents,commission_cents,blocked_at is not null as blocked
  from directory_membership_payments order by paypal_sale_id`).then(result => result.rows);

function payment(resourceId: string, total: number, tax = 0) {
  return { id: resourceId, billing_agreement_id: SUB, create_time: timestamp(),
    amount: { currency: 'USD', total: amount(total), details: { tax: amount(tax) } } };
}

function payPalFixture(expectedPlan: string, cents: number) {
  let subscription: Row | undefined;
  let approvedSignature = true;
  let availablePlanPrice = amount(cents);
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.origin !== 'https://api-m.sandbox.paypal.com') throw new Error('Unexpected network fixture destination');
    const path = url.pathname;
    calls.push(path);
    const body = init?.body && typeof init.body === 'string' && init.body.startsWith('{') ? JSON.parse(init.body) : {};
    if (path === '/v1/oauth2/token') return Response.json({ access_token: 'FIXTURE-TOKEN' });
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer FIXTURE-TOKEN');
    if (path === '/v1/billing/plans/' + expectedPlan) {
      return Response.json({ id: expectedPlan, status: 'ACTIVE', billing_cycles: [{ tenure_type: 'REGULAR',
        total_cycles: 0, frequency: { interval_unit: 'MONTH', interval_count: 1 },
        pricing_scheme: { fixed_price: { currency_code: 'USD', value: availablePlanPrice } } }] });
    }
    if (path === '/v1/billing/subscriptions') {
      expect(body.plan_id).toBe(expectedPlan);
      expect(new Headers(init?.headers).get('paypal-request-id')).toBe(body.custom_id);
      expect(body.application_context.return_url).toBe(stagingOrigin + '/business/claims?claim=' + CLAIM + '&billing=returned');
      subscription = { id: SUB, plan_id: body.plan_id, custom_id: body.custom_id, status: 'APPROVAL_PENDING',
        status_update_time: timestamp(), links: [{ rel: 'approve', href: 'https://www.sandbox.paypal.com/webapps/billing/subscriptions?token=FIXTURE' }] };
      return Response.json(subscription);
    }
    if (path === '/v1/billing/subscriptions/' + SUB) return Response.json(subscription);
    if (path === '/v1/notifications/verify-webhook-signature') {
      expect(body.webhook_id).toBe('TEST-WEBHOOK');
      expect(body.transmission_id).toBe('FIXTURE');
      expect(body.webhook_event.event_type).toBeTypeOf('string');
      return Response.json({ verification_status: approvedSignature ? 'SUCCESS' : 'FAILURE' });
    }
    throw new Error('Unexpected PayPal fixture route: ' + path);
  }));
  return { calls, signature: (value: boolean) => { approvedSignature = value; },
    status: (value: string, at = timestamp()) => { subscription = { ...subscription, status: value, status_update_time: at }; },
    price: (value: string) => { availablePlanPrice = value; } };
}

it.each([
  ['growth', 'P-TESTGROWTH', 2900],
  ['dominance', 'P-TESTDOMINANCE', 9900],
] as const)('verifies %s checkout, signed entitlement changes, receipt replay and refunds', async (plan, paypalPlan, cents) => {
  const mock = payPalFixture(paypalPlan, cents);
  // Returning from checkout or creating a pending PayPal subscription never enables a paid plan.
  expect(await checkout(plan)).toMatchObject({ statusCode: 200, body: expect.stringContaining('https://www.sandbox.paypal.com/webapps/billing/subscriptions') });
  expect(await membership()).toMatchObject({ plan: 'free', paypal_status: null, paypal_subscription_id: SUB });
  expect(await checkout(plan)).toMatchObject({ statusCode: 200 });
  expect(mock.calls.filter(path => path === '/v1/billing/subscriptions')).toHaveLength(1);

  expect(await hook('BILLING.SUBSCRIPTION.UPDATED')).toMatchObject({ statusCode: 200 });
  expect(await membership()).toMatchObject({ plan: 'free', paypal_status: 'APPROVAL_PENDING' });
  expect((await database.query('select public.has_directory_powerhouse($1) as entitled', [OWNER_USER])).rows).toEqual([{ entitled: false }]);

  const activatedAt = timestamp(1000);
  mock.status('ACTIVE', activatedAt);
  mock.signature(false);
  expect(await hook('BILLING.SUBSCRIPTION.ACTIVATED')).toMatchObject({ statusCode: 400 });
  expect(await membership()).toMatchObject({ plan: 'free' });
  mock.signature(true);
  expect(await hook('BILLING.SUBSCRIPTION.ACTIVATED')).toMatchObject({ statusCode: 200 });
  expect(await membership()).toMatchObject({ plan, paypal_status: 'ACTIVE' });
  expect((await database.query('select public.has_directory_powerhouse($1) as entitled', [OWNER_USER])).rows).toEqual([{ entitled: true }]);
  const requestsBeforeDuplicate = mock.calls.length;
  expect(await checkout(plan)).toMatchObject({ statusCode: 409 });
  expect(mock.calls).toHaveLength(requestsBeforeDuplicate);
  expect(await payments()).toEqual([]);

  const sale = payment('SALE-FIRST1234', cents + 123, 123);
  expect(await hook('PAYMENT.SALE.COMPLETED', sale)).toMatchObject({ statusCode: 200 });
  expect(await hook('PAYMENT.SALE.COMPLETED', sale)).toMatchObject({ statusCode: 200 });
  expect(await hook('PAYMENT.SALE.COMPLETED', payment('SALE-BADTOTAL', cents - 1))).toMatchObject({ statusCode: 422 });
  expect(await payments()).toEqual([{ paypal_sale_id: sale.id, gross_cents: cents, commission_cents: cents / 2, blocked: false }]);
  expect((await database.query('select * from reserve_directory_membership_commission()')).rows).toEqual([]);

  expect(await hook('PAYMENT.SALE.REFUNDED', { id: 'REFUND-LATE1', sale_id: sale.id })).toMatchObject({ statusCode: 200 });
  const reversedSale = payment('SALE-REVERSED1234', cents);
  expect(await hook('PAYMENT.SALE.REFUNDED', { id: 'REFUND-EARLY1', links: [{ rel: 'up', href: 'https://api-m.paypal.com/v1/payments/sale/' + reversedSale.id }] })).toMatchObject({ statusCode: 200 });
  expect(await hook('PAYMENT.SALE.COMPLETED', reversedSale)).toMatchObject({ statusCode: 200 });
  expect((await payments()).map(row => [row.paypal_sale_id, row.blocked])).toEqual([[sale.id, true], [reversedSale.id, true]]);

  mock.status('SUSPENDED', timestamp(3000));
  expect(await hook('BILLING.SUBSCRIPTION.SUSPENDED')).toMatchObject({ statusCode: 200 });
  expect(await membership()).toMatchObject({ plan: 'free', paypal_status: 'SUSPENDED' });
  expect((await database.query('select public.has_directory_powerhouse($1) as entitled', [OWNER_USER])).rows).toEqual([{ entitled: false }]);
  mock.status('ACTIVE', activatedAt);
  expect(await hook('BILLING.SUBSCRIPTION.ACTIVATED')).toMatchObject({ statusCode: 200 });
  expect(await membership()).toMatchObject({ plan: 'free', paypal_status: 'SUSPENDED' });

  mock.status('CANCELLED', timestamp(4000));
  expect(await hook('BILLING.SUBSCRIPTION.CANCELLED')).toMatchObject({ statusCode: 200 });
  expect(await membership()).toMatchObject({ plan: 'free', paypal_status: 'CANCELLED', paypal_subscription_id: null, checkout_id: null });
}, 20000);

it('rejects a mismatched provider plan and never returns an approval link', async () => {
  const mock = payPalFixture('P-TESTGROWTH', 2900);
  mock.price('28.00');
  expect(await checkout('growth')).toMatchObject({ statusCode: 503 });
  expect(mock.calls).not.toContain('/v1/billing/subscriptions');
  expect(await membership()).toMatchObject({ plan: 'free', paypal_subscription_id: null });
}, 20000);
