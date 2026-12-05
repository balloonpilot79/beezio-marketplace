import { claimPlans } from '../../../shared/directoryClaim';
import { ClaimError } from './directoryClaims';
import { getPayPalCredentialsForEnv } from './paypal';

type PaidPlan = 'growth' | 'dominance';
type PayPalLink = { rel?: string; href?: string };
type Subscription = { id?: string; plan_id?: string; status?: string; custom_id?: string; links?: PayPalLink[]; status_update_time?: string };
const liveOrigin = 'https://beezio.co';
const liveDbRef = 'jzciypbdqkuwrepbfipx';

function httpsOrigin(raw?: string) {
  try {
    const parsed = new URL(raw || '');
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) return parsed.origin;
  } catch {
    // A missing or malformed origin must never enable payments.
  }
}

export function directoryPayPalConfig(requestUrl?: string) {
  const requestOrigin = httpsOrigin(requestUrl);
  const mode = process.env.DIRECTORY_PAYPAL_MODE?.trim() || 'live';
  if (mode !== 'live' && mode !== 'sandbox') return;
  const sandbox = mode === 'sandbox';
  let origin = liveOrigin;
  if (sandbox) {
    const rawOrigin = process.env.DIRECTORY_PAYPAL_SANDBOX_RETURN_ORIGIN?.trim();
    const stagingOrigin = httpsOrigin(rawOrigin);
    const dbRef = process.env.DIRECTORY_PAYPAL_SANDBOX_DB_REF?.trim();
    const stagingDb = dbRef && /^[a-z0-9]{20}$/.test(dbRef) && dbRef !== liveDbRef ? 'https://' + dbRef + '.supabase.co' : null;
    const urls = [process.env.SUPABASE_URL, process.env.VITE_SUPABASE_URL].filter(Boolean);
    if (!stagingOrigin || rawOrigin !== stagingOrigin || !/^https:\/\/(?:[a-z0-9-]+\.netlify\.app|staging\.beezio\.co)$/.test(stagingOrigin) ||
        /^(?:production)$/i.test(process.env.CONTEXT || '') || !stagingDb || !urls.length ||
        urls.some(url => url?.trim().replace(/\/$/, '') !== stagingDb)) return;
    origin = stagingOrigin;
  } else if (process.env.CONTEXT && process.env.CONTEXT !== 'production') {
    return;
  }
  // Netlify does not guarantee CONTEXT in production functions. The trusted
  // serverless request URL must also match the exact enabled deployment origin.
  if (!requestOrigin || requestOrigin !== origin) return;

  const prefix = sandbox ? 'DIRECTORY_PAYPAL_SANDBOX_' : 'PAYPAL_DIRECTORY_';
  const webhook = process.env[prefix + 'WEBHOOK_ID']?.trim();
  const growth = process.env[prefix + 'GROWTH_PLAN_ID']?.trim();
  const dominance = process.env[prefix + 'DOMINANCE_PLAN_ID']?.trim();
  const credentials = sandbox
    ? { clientId: process.env.DIRECTORY_PAYPAL_SANDBOX_CLIENT_ID?.trim(), secret: process.env.DIRECTORY_PAYPAL_SANDBOX_CLIENT_SECRET?.trim() }
    : getPayPalCredentialsForEnv('live');
  if (!credentials.clientId || !credentials.secret || !webhook || !growth || !dominance || growth === dominance ||
      ![growth, dominance].every(value => /^P-[A-Z0-9]+$/.test(value))) return;
  return {
    credentials: { clientId: credentials.clientId, secret: credentials.secret }, webhook, plans: { growth, dominance }, origin,
    apiOrigin: sandbox ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com',
    approvalOrigin: sandbox ? 'https://www.sandbox.paypal.com' : 'https://www.paypal.com',
  };
}

type Config = NonNullable<ReturnType<typeof directoryPayPalConfig>>;

export function directoryPayPalPayoutConfig() {
  // Netlify only schedules published deployments. Still require the reserved,
  // runtime production site URL and refuse sandbox or preview configuration.
  if (httpsOrigin(process.env.URL) !== liveOrigin || (process.env.DIRECTORY_PAYPAL_MODE?.trim() || 'live') !== 'live') return;
  return directoryPayPalConfig(process.env.URL);
}

export function isPayPalSubscription(value: unknown): value is string {
  return typeof value === 'string' && /^I-[A-Z0-9]+$/.test(value);
}

export async function directoryPayPalApi(config: Pick<Config, 'credentials' | 'apiOrigin'>) {
  const base = config.apiOrigin;
  const tokenResponse = await fetch(base + '/v1/oauth2/token', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(config.credentials.clientId + ':' + config.credentials.secret).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(4500),
  });
  const token = tokenResponse.ok ? (await tokenResponse.json()).access_token : false;
  if (!token) throw new ClaimError(502, 'PayPal billing is temporarily unavailable.');
  return async function request(path: string, body?: object, requestId?: string) {
    const response = await fetch(base + '/v1/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + token,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(requestId ? { 'PayPal-Request-Id': requestId } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw new ClaimError(502, 'PayPal billing is temporarily unavailable.');
    return response.json();
  };
}

type RequestPayPal = Awaited<ReturnType<typeof directoryPayPalApi>>;

export async function createDirectorySubscription(request: RequestPayPal, config: Config, reservation: {
  checkout_id: string; checkout_plan: PaidPlan;
}, claim: string): Promise<Subscription> {
  const plan = reservation.checkout_plan;
  const planId = config.plans[plan];
  const verified = await request('billing/plans/' + planId);
  const cycle = verified.billing_cycles?.[0];
  const setupFee = verified.payment_preferences?.setup_fee;
  if (verified.id !== planId || verified.status !== 'ACTIVE' || verified.billing_cycles?.length !== 1 ||
      cycle?.tenure_type !== 'REGULAR' || cycle.total_cycles !== 0 ||
      cycle.frequency?.interval_unit !== 'MONTH' || cycle.frequency?.interval_count !== 1 ||
      cycle.pricing_scheme?.fixed_price?.currency_code !== 'USD' ||
      Number(cycle.pricing_scheme?.fixed_price?.value) !== claimPlans[plan].price ||
      (setupFee && Number(setupFee.value) !== 0)) {
    throw new ClaimError(503, 'This plan is temporarily unavailable.');
  }
  return request('billing/subscriptions', {
    plan_id: planId,
    custom_id: reservation.checkout_id,
    application_context: {
      brand_name: 'Beezio', user_action: 'SUBSCRIBE_NOW', shipping_preference: 'NO_SHIPPING',
      return_url: config.origin + '/business/claims?claim=' + claim + '&billing=returned',
      cancel_url: config.origin + '/business/claims?claim=' + claim,
    },
  }, reservation.checkout_id);
}

export function approvalUrl(subscription: Subscription, config: Pick<Config, 'approvalOrigin'>) {
  const href = subscription.links?.find(link => link.rel === 'approve')?.href;
  let url: URL | undefined;
  try { if (href) url = new URL(href); } catch { /* Invalid provider response. */ }
  if (!url || url.origin !== config.approvalOrigin || url.username || url.password ||
      url.pathname !== '/webapps/billing/subscriptions') {
    throw new ClaimError(409, 'Your PayPal subscription is being confirmed. Refresh your claim status shortly.');
  }
  return url.href;
}

export async function verifyDirectoryPayPalEvent(request: RequestPayPal, webhookId: string, headers: Record<string, string | undefined>, event: object) {
  const values = Object.fromEntries(Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]));
  const verification = {
    auth_algo: values['paypal-auth-algo'],
    cert_url: values['paypal-cert-url'],
    transmission_id: values['paypal-transmission-id'],
    transmission_sig: values['paypal-transmission-sig'],
    transmission_time: values['paypal-transmission-time'],
  };
  if (Object.values(verification).some(value => !value)) return false;
  const result = await request('notifications/verify-webhook-signature', {
    ...verification, webhook_id: webhookId, webhook_event: event,
  });
  return result.verification_status === 'SUCCESS';
}
