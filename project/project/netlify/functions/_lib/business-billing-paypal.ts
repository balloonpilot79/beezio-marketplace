import { createHash } from 'node:crypto';
import type { createSupabaseAdmin } from './supabase';
import { getPayPalEnv, isPayPalEnabled, type PayPalEnv } from './paypal';
import { moneyCents, originalMembershipSaleId } from './directoryMembershipCommissions';

type Db = ReturnType<typeof createSupabaseAdmin>;
export type CheckoutKind = 'subscription' | 'boost' | 'daily_deal';
export type B2BCheckout = {
  id: string;
  owner_user_id?: string;
  product_slug: string;
  kind: CheckoutKind;
  price_cents: number;
  currency: 'USD';
  provider_id: string | null;
  paypal_plan_id: string | null;
  status: string;
};
export type PayPalConfig = {
  env: PayPalEnv;
  origin: string;
  apiOrigin: string;
  approvalOrigin: string;
  merchantId: string;
  clientId: string;
  secret: string;
  plans: Record<string, string>;
};
export type PayPalRequest = (path: string, body?: object, requestId?: string) => Promise<any>;
export const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const provider = /^[A-Z0-9-]{8,80}$/i;
const namespace = 'beezio-b2b:';
const productionSite = 'https://beezio.co';
const productionRef = 'jzciypbdqkuwrepbfipx';
const paidSlugs = new Set(['verified_pro','category_sponsor','pro_retailer','enterprise_retailer','re_agent','re_brokerage','auto_independent','auto_franchise']);
const statuses = ['ACTIVE','APPROVAL_PENDING','APPROVED','SUSPENDED','CANCELLED','EXPIRED'];
const subscriptionEvents = new Set([
  'BILLING.SUBSCRIPTION.ACTIVATED','BILLING.SUBSCRIPTION.UPDATED','BILLING.SUBSCRIPTION.SUSPENDED',
  'BILLING.SUBSCRIPTION.CANCELLED','BILLING.SUBSCRIPTION.EXPIRED','PAYMENT.SALE.COMPLETED',
]);

export class BillingError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}
export function b2bRolloutEnabled() { return process.env.BEEZIO_B2B_DEPLOY_ENABLED === 'true'; }

// Limit new paid contracts for the first production payment while keeping
// free enrollment and reconciliation of existing payments independent.
export function b2bPaidPilotAllows(userId: string) {
  const configured = process.env.BEEZIO_B2B_TESTER_USER_ID;
  if (configured === undefined) return true;
  const tester = configured.trim().toLowerCase();
  return uuid.test(tester) && tester === userId.toLowerCase();
}

function origin(value?: string) {
  try {
    const url = new URL(value || '');
    return url.protocol === 'https:' && !url.username && !url.password ? url.origin : '';
  } catch { return ''; }
}

export async function payPalBusinessConfig(requestUrl: string, settle = false): Promise<PayPalConfig> {
  if (!b2bRolloutEnabled() || (!settle && !isPayPalEnabled())) throw new BillingError('Business billing is not available.',503);
  const env = process.env.PAYPAL_B2B_MODE || 'live';
  if ((env !== 'live' && env !== 'sandbox') || await getPayPalEnv(true) !== env) throw new BillingError('Business billing environment is not ready.',503);
  const prefix = 'PAYPAL_B2B_' + env.toUpperCase() + '_';
  const targetSite = env === 'live' ? productionSite : process.env.PAYPAL_B2B_SANDBOX_RETURN_ORIGIN || '';
  const expectedDb = env === 'live' ? productionRef : process.env.PAYPAL_B2B_SANDBOX_DB_REF || '';
  const expectedDbUrl = 'https://' + expectedDb + '.supabase.co';
  const dbUrls = [process.env.SUPABASE_URL,process.env.VITE_SUPABASE_URL].filter(Boolean);
  if (!expectedDb || !/^[a-z0-9]{20}$/.test(expectedDb) || !dbUrls.length ||
      dbUrls.some(url => url?.trim().replace(/\/$/,'') !== expectedDbUrl) ||
      !targetSite || origin(targetSite) !== targetSite || origin(requestUrl) !== targetSite ||
      (env === 'live' && process.env.CONTEXT && process.env.CONTEXT !== 'production') ||
      (env === 'sandbox' && (process.env.CONTEXT === 'production' || expectedDb === productionRef ||
       !/^https:\/\/(?:[a-z0-9-]+\.netlify\.app|staging\.beezio\.co)$/.test(targetSite)))) {
    throw new BillingError('Business billing cannot run on this deployment.',503);
  }
  // Reuse the server-only secret only for an explicitly pinned Live app.
  const scopedClientId = process.env['PAYPAL_' + env.toUpperCase() + '_CLIENT_ID']?.trim();
  const scopedSecret = process.env['PAYPAL_' + env.toUpperCase() + '_CLIENT_SECRET']?.trim();
  const sharedClientId = process.env.PAYPAL_CLIENT_ID?.trim();
  const sharedSecret = process.env.PAYPAL_CLIENT_SECRET?.trim();
  const pinnedLiveApp = process.env.PAYPAL_B2B_LIVE_EXPECTED_CLIENT_ID?.trim();
  const useVerifiedSharedApp = env === 'live' && process.env.SITE_ID === 'dce9ccf9-b35a-4c99-99b0-02b5a2272d13' &&
    process.env.PAYPAL_ENV === 'live' && !scopedClientId && !scopedSecret &&
    Boolean(pinnedLiveApp && sharedClientId === pinnedLiveApp && sharedSecret);
  const clientId = useVerifiedSharedApp ? sharedClientId : scopedClientId;
  const secret = useVerifiedSharedApp ? sharedSecret : scopedSecret;
  const merchantId = process.env[prefix + 'MERCHANT_ID']?.trim();
  const apiOrigin = env === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
  const genericBase = process.env.PAYPAL_API_BASE?.trim().replace(/\/$/,'');
  if (!clientId || !secret || !merchantId || !/^[A-Z0-9]{8,32}$/i.test(merchantId) ||
      (genericBase && genericBase !== apiOrigin) || !process.env.PAYPAL_WEBHOOK_ID?.trim()) {
    throw new BillingError('Business billing is not configured.',503);
  }
  let plans: Record<string,string>;
  try {
    const values = JSON.parse(process.env[prefix + 'PLAN_IDS'] || '{}');
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('plan map');
    const rows = Object.entries(values);
    const legacy = [process.env.PAYPAL_DIRECTORY_GROWTH_PLAN_ID, process.env.PAYPAL_DIRECTORY_DOMINANCE_PLAN_ID,
      process.env.DIRECTORY_PAYPAL_SANDBOX_GROWTH_PLAN_ID, process.env.DIRECTORY_PAYPAL_SANDBOX_DOMINANCE_PLAN_ID];
    if (rows.some(([key,val]) => !paidSlugs.has(key) || typeof val !== 'string' || !/^P-[A-Z0-9]{8,80}$/.test(val) ||
      legacy.includes(val)) || new Set(rows.map(([,val]) => val)).size !== rows.length) throw new Error('plan map');
    plans = Object.fromEntries(rows) as Record<string,string>;
  } catch { throw new BillingError('Business PayPal plans are not configured.',503); }
  return { env, origin: targetSite, clientId, secret, merchantId, apiOrigin, plans,
    approvalOrigin: env === 'live' ? 'https://www.paypal.com' : 'https://www.sandbox.paypal.com' };
}

export async function b2bPayPal(config: PayPalConfig): Promise<PayPalRequest> {
  const token = await fetch(config.apiOrigin + '/v1/oauth2/token', {
    method: 'POST', headers: {'Content-Type':'application/x-www-form-urlencoded',
      Authorization:'Basic ' + Buffer.from(config.clientId + ':' + config.secret).toString('base64')},
    body:'grant_type=client_credentials', redirect:'error', signal: AbortSignal.timeout(6000),
  });
  const auth = token.ok ? (await token.json()).access_token : null;
  if (!auth || typeof auth !== 'string') throw new BillingError('PayPal is temporarily unavailable.',502);
  return async (path, body, requestId) => {
    const response = await fetch(config.apiOrigin + path, {
      method: body ? 'POST' : 'GET',
      headers: {Authorization:'Bearer ' + auth, Accept:'application/json',
        ...(body ? {'Content-Type':'application/json', Prefer:'return=representation'} : {}),
        ...(requestId ? {'PayPal-Request-Id':requestId} : {})},
      ...(body ? {body: JSON.stringify(body)} : {}), redirect:'error', signal:AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new BillingError('PayPal did not confirm the request. Check billing status before trying again.',502);
    return response.json();
  };
}

export function validateB2BPlan(info: any, id: string, cents: number) {
  const cycles = info?.billing_cycles;
  const cycle = cycles?.[0];
  const amount = cycle?.pricing_scheme?.fixed_price;
  const setup = info?.payment_preferences?.setup_fee;
  // Reject trials, setup fees, finite terms, taxes, discounts and volume-dependent amounts.
  return info?.id === id && info?.status === 'ACTIVE' && Array.isArray(cycles) && cycles.length === 1 &&
    cycle?.tenure_type === 'REGULAR' && cycle.total_cycles === 0 &&
    cycle.frequency?.interval_unit === 'MONTH' && cycle.frequency?.interval_count === 1 &&
    moneyCents(amount?.currency_code,amount?.value) === cents &&
    (!setup || Number(setup.value) === 0) && (!info.taxes || Number(info.taxes.percentage) === 0) &&
    (!cycle.pricing_scheme?.tiers?.length);
}

export function b2bApprovalUrl(object: any, config: PayPalConfig, subscription: boolean) {
  const link = object?.links?.find?.((entry: any) => subscription ? entry.rel === 'approve' : ['approve','payer-action'].includes(entry.rel));
  let url: URL;
  try { url = new URL(link?.href); } catch { throw new BillingError('PayPal did not return an approval link.',502); }
  const allowed = subscription ? ['/webapps/billing/subscriptions'] : ['/checkoutnow'];
  if (url.origin !== config.approvalOrigin || url.username || url.password || !allowed.includes(url.pathname)) {
    throw new BillingError('PayPal did not return a valid approval link.',502);
  }
  return url.href;
}

export async function openBusinessCheckout(checkout: B2BCheckout, config: PayPalConfig, request: PayPalRequest) {
  if (!uuid.test(checkout.id) || !Number.isSafeInteger(checkout.price_cents) || checkout.price_cents <= 0 || checkout.currency !== 'USD') {
    throw new BillingError('Invalid billing quote.');
  }
  const planId = checkout.kind === 'subscription' ? (checkout.paypal_plan_id || config.plans[checkout.product_slug]) : null;
  const back = config.origin + '/join-business?b2b_checkout=' + checkout.id + '&paypal=';
  if (checkout.kind === 'subscription') {
    if (!planId) throw new BillingError('This subscription is not available in PayPal yet.',503);
    if (checkout.provider_id) {
      if (!/^I-[A-Z0-9]{8,80}$/.test(checkout.provider_id)) throw new BillingError('Invalid PayPal subscription binding.');
      const sub = await request('/v1/billing/subscriptions/' + checkout.provider_id);
      if (sub?.custom_id !== namespace + checkout.id || sub?.plan_id !== planId || sub?.id !== checkout.provider_id) {
        throw new BillingError('PayPal subscription does not match this checkout.');
      }
      return { id: sub.id, planId, approval: sub.status === 'APPROVAL_PENDING' ? b2bApprovalUrl(sub,config,true) : null };
    }
    const plan = await request('/v1/billing/plans/' + planId);
    if (!validateB2BPlan(plan,planId,checkout.price_cents)) throw new BillingError('PayPal plan does not match the published terms.',503);
    const sub = await request('/v1/billing/subscriptions',{
      plan_id:planId, custom_id:namespace + checkout.id,
      application_context:{brand_name:'Beezio', user_action:'SUBSCRIBE_NOW', shipping_preference:'NO_SHIPPING',
        return_url:back + 'subscription',cancel_url:back + 'cancelled'},
    },checkout.id);
    if (!/^I-[A-Z0-9]{8,80}$/.test(sub?.id || '') || (sub.plan_id && sub.plan_id !== planId)) throw new BillingError('PayPal returned an invalid subscription.',502);
    return {id:sub.id,planId,approval:b2bApprovalUrl(sub,config,true)};
  }
  const order = checkout.provider_id && provider.test(checkout.provider_id)
    ? await request('/v2/checkout/orders/' + checkout.provider_id)
    : await request('/v2/checkout/orders',{
      intent:'CAPTURE',
      purchase_units:[{reference_id:checkout.id,custom_id:namespace + checkout.id,
        description: checkout.kind === 'daily_deal' ? 'Beezio Daily Deal placement' : 'Beezio Featured Boost',
        payee:{merchant_id:config.merchantId},
        amount:{currency_code:'USD',value:(checkout.price_cents / 100).toFixed(2)}}],
      payment_source:{paypal:{experience_context:{brand_name:'Beezio',shipping_preference:'NO_SHIPPING',
        user_action:'PAY_NOW',return_url:back + 'approved',cancel_url:back + 'cancelled'}}},
    },checkout.id);
  if (!provider.test(order?.id || '') || (checkout.provider_id && order.id !== checkout.provider_id)) throw new BillingError('PayPal returned an invalid order.',502);
  return { id:order.id,planId:null,approval:['APPROVED','COMPLETED'].includes(order.status) ? null : b2bApprovalUrl(order,config,false) };
}

function iso(value: unknown) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
}

export function boundOrderUnit(checkout: B2BCheckout, order: any, merchantId: string) {
  const units = order?.purchase_units;
  const unit = units?.[0];
  if (checkout.kind === 'subscription' || order?.id !== checkout.provider_id || order.intent !== 'CAPTURE' ||
      !Array.isArray(units) || units.length !== 1 || unit?.custom_id !== namespace + checkout.id ||
      unit?.reference_id !== checkout.id || unit?.payee?.merchant_id !== merchantId ||
      moneyCents(unit.amount?.currency_code,unit.amount?.value) !== checkout.price_cents) return null;
  return unit;
}

export async function recordBusinessOrder(db: Db, checkout: B2BCheckout, order: any, config: PayPalConfig, eventId: string, expectedCapture?: string) {
  const unit = boundOrderUnit(checkout,order,config.merchantId);
  if (!unit) throw new BillingError('PayPal order does not match this checkout.');
  const payment = unit.payments?.captures?.[0];
  if (order.status !== 'COMPLETED' || payment?.status !== 'COMPLETED') return false;
  if (unit.payments.captures.length !== 1 || !provider.test(payment.id || '') ||
      (expectedCapture && payment.id !== expectedCapture) || !iso(payment.create_time) ||
      moneyCents(payment.amount?.currency_code,payment.amount?.value) !== checkout.price_cents) {
    throw new BillingError('PayPal capture does not match the quoted payment.');
  }
  const {error} = await db.rpc('b2b_apply_event',{
    p_checkout:checkout.id,p_provider_id:checkout.provider_id,p_event_type:'PAYMENT.CAPTURE.COMPLETED',
    p_event_id:eventId || 'authenticated-paypal-read-' + payment.id,p_payment_id:payment.id,
    p_gross_cents:checkout.price_cents,p_charged_at:iso(payment.create_time),p_current_status:'COMPLETED',
    p_status_at:iso(payment.update_time)||iso(payment.create_time),p_period_end:null,
  });
  if (error) throw error;
  return true;
}

async function findBound(db: Db, id: unknown): Promise<B2BCheckout | null> {
  if (typeof id !== 'string' || !provider.test(id)) return null;
  const {data,error} = await db.from('b2b_checkouts').select('id,owner_user_id,product_slug,kind,price_cents,currency,provider_id,paypal_plan_id,status')
    .eq('provider_id',id).maybeSingle();
  if (error) throw error;
  return data as B2BCheckout | null;
}

async function reverseVerifiedTransactions(db: Db, eventType: string, resource: any, eventId: string) {
  const ids = new Set<string>();
  if (eventType.startsWith('CUSTOMER.DISPUTE.') || eventType.startsWith('RISK.DISPUTE.')) {
    if (/(?:RESOLVED|CLOSED)$/.test(eventType) || ['RESOLVED','CLOSED'].includes(resource?.status)) return;
    for (const item of Array.isArray(resource?.disputed_transactions) ? resource.disputed_transactions : []) {
      if (typeof item?.seller_transaction_id === 'string' && provider.test(item.seller_transaction_id)) ids.add(item.seller_transaction_id);
    }
  } else if (/^PAYMENT\.SALE\.(REFUNDED|REVERSED)$/.test(eventType)) {
    const sale = originalMembershipSaleId(resource) || (eventType.endsWith('REVERSED') ? resource.id : null);
    if (typeof sale === 'string' && provider.test(sale)) ids.add(sale);
  } else if (/^PAYMENT\.CAPTURE\.(REFUNDED|REVERSED)$/.test(eventType)) {
    if (eventType.endsWith('REFUNDED') && resource.status && resource.status !== 'COMPLETED') return;
    const up = Array.isArray(resource.links) ? resource.links.find((item:any) =>
      item?.rel === 'up' && /\/v2\/payments\/captures\/[A-Z0-9-]+$/i.test(item.href || '')) : null;
    const capture = resource.supplementary_data?.related_ids?.capture_id || up?.href?.split('/').pop()
      || (eventType.endsWith('REVERSED') ? resource.id : null);
    if (typeof capture === 'string' && provider.test(capture)) ids.add(capture);
  }
  // Store a tombstone by PayPal transaction ID even when completion has not
  // arrived. The legacy webhook must still process its own refunds/disputes.
  for (const id of ids) {
    const scopedEventId = eventType.includes('.DISPUTE.')
      ? 'DISPUTE:' + createHash('sha256').update(JSON.stringify([eventId,id])).digest('hex')
      : eventId;
    const {error} = await db.rpc('b2b_reverse_payment',{p_payment_id:id,p_event_id:scopedEventId});
    if (error) throw error;
  }
}

export async function handleBusinessBillingWebhook(db: Db, payload: any, rawUrl: string) {
  if (!b2bRolloutEnabled()) return false;
  const eventType = String(payload?.event_type || '');
  const eventId = String(payload?.id || '');
  const resource = payload?.resource ?? {};
  if (/(?:REFUNDED|REVERSED)$/.test(eventType) || /^(CUSTOMER|RISK)\.DISPUTE\./.test(eventType)) {
    await reverseVerifiedTransactions(db,eventType,resource,eventId);
    return false;
  }
  if (eventType === 'PAYMENT.CAPTURE.COMPLETED') {
    const checkout = await findBound(db,resource.supplementary_data?.related_ids?.order_id);
    if (!checkout || checkout.kind === 'subscription') return false;
    if (typeof resource.id !== 'string' || !provider.test(resource.id)) throw new BillingError('Invalid PayPal capture.');
    const config = await payPalBusinessConfig(rawUrl,true);
    const request = await b2bPayPal(config);
    const order = await request('/v2/checkout/orders/' + checkout.provider_id);
    if (!await recordBusinessOrder(db,checkout,order,config,eventId,resource.id)) throw new BillingError('The order is still settling.',502);
    return true;
  }
  if (!subscriptionEvents.has(eventType)) return false;
  const sale = eventType === 'PAYMENT.SALE.COMPLETED';
  const id = sale ? resource?.billing_agreement_id : resource?.id;
  if (typeof id !== 'string' || !/^I-[A-Z0-9]{8,80}$/.test(id)) return false;
  const checkout = await findBound(db,id);
  if (!checkout || checkout.kind !== 'subscription') return false;
  const config = await payPalBusinessConfig(rawUrl,true);
  const request = await b2bPayPal(config);
  const subscription = await request('/v1/billing/subscriptions/' + id);
  const statusAt = iso(subscription?.status_update_time || subscription?.update_time || subscription?.create_time);
  if (subscription?.id !== id || subscription?.custom_id !== namespace + checkout.id ||
      subscription?.plan_id !== checkout.paypal_plan_id || !statuses.includes(subscription?.status) || !statusAt) {
    throw new BillingError('PayPal subscription does not match this checkout.');
  }
  const amount = sale ? moneyCents(resource?.amount?.currency,resource?.amount?.total) : null;
  const paymentTime = sale ? iso(resource.create_time) : null;
  if (sale && (amount !== checkout.price_cents || !provider.test(resource.id || '') || !paymentTime ||
      (resource.state && !/^completed$/i.test(resource.state)) ||
      (resource.amount.details?.tax && Number(resource.amount.details.tax) !== 0))) {
    throw new BillingError('PayPal payment does not match the quoted subscription.');
  }
  const {error} = await db.rpc('b2b_apply_event',{
    p_checkout:checkout.id,p_provider_id:id,p_event_type:eventType,p_event_id:eventId,
    p_payment_id:sale ? resource.id : null,p_gross_cents:amount,p_charged_at:paymentTime,p_current_status:subscription.status,
    p_status_at:statusAt,p_period_end:iso(subscription?.billing_info?.next_billing_time),
  });
  if (error) throw error;
  return true;
}
