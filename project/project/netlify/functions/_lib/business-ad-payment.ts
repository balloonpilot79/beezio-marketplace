import { getPayPalAccessToken, getPayPalBaseUrl, getPayPalEnv } from './paypal';
import type { createSupabaseAdmin } from './supabase';

type Database = ReturnType<typeof createSupabaseAdmin>;
type Money = { currency_code?: string; value?: string };
type Capture = {
  id?: string;
  status?: string;
  amount?: Money;
  seller_receivable_breakdown?: { paypal_fee?: Money; net_amount?: Money };
};

export type AdCheckout = {
  id: string;
  owner_user_id: string;
  placement: string;
  total_cents: number;
  expires_at: string;
  paypal_env: string;
  paypal_order_id: string | null;
  paypal_capture_id: string | null;
  capture_started_at?: string | null;
  approval_url: string | null;
};

export function payPalCents(money?: Money): number | null {
  const match = money?.currency_code === 'USD' && /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(money.value || '');
  return match ? Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')) : null;
}

export type PayPalOrder = {
  id?: string;
  status?: string;
  links?: { rel: string; href: string }[];
  purchase_units?: { reference_id?: string; payments?: { captures?: Capture[] } }[];
};

export async function adPayPal<T>(path: string, options?: { requestId: string; body: object }): Promise<T> {
  const base = await getPayPalBaseUrl();
  const authorization = 'Bearer ' + await getPayPalAccessToken();
  const response = await fetch(base + path, options ? {
    method: 'POST',
    headers: {
      Authorization: authorization, 'Content-Type': 'application/json',
      'PayPal-Request-Id': options.requestId, Prefer: 'return=representation',
    },
    body: JSON.stringify(options.body),
  } : { headers: { Authorization: authorization } });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    console.warn('PayPal advertising request failed', response.status, problem?.debug_id, problem?.name);
    throw Object.assign(new Error('PayPal could not complete the request. You can try the same checkout again.'), { statusCode: 502 });
  }
  return response.json();
}

export async function recordAdCapture(db: Database, checkout: AdCheckout, capture: Capture) {
  if (capture.status !== 'COMPLETED' || !capture.id || !checkout.paypal_order_id ||
      payPalCents(capture.amount) !== checkout.total_cents) {
    throw new Error('PayPal advertising capture did not match the order total and currency.');
  }
  const { error } = await db.rpc('record_business_ad_capture', {
    p_checkout: checkout.id, p_order: checkout.paypal_order_id, p_capture: capture.id,
    p_gross: checkout.total_cents, p_fee: payPalCents(capture.seller_receivable_breakdown?.paypal_fee),
    p_net: payPalCents(capture.seller_receivable_breakdown?.net_amount),
  });
  if (error) throw error;
}

export async function recordAdOrder(db: Database, checkout: AdCheckout, order: PayPalOrder) {
  if (order.id !== checkout.paypal_order_id || order.purchase_units?.length !== 1 ||
      order.purchase_units[0].reference_id !== checkout.id) {
    throw new Error('PayPal did not return the matching advertising order.');
  }
  const capture = order.purchase_units[0].payments?.captures?.[0];
  if (capture?.status !== 'COMPLETED') return false;
  await recordAdCapture(db, checkout, capture);
  return true;
}

type WebhookResource = Capture & {
  supplementary_data?: { related_ids?: { order_id?: string; capture_id?: string } };
  links?: { rel: string; href: string }[];
  seller_payable_breakdown?: { gross_amount?: Money; paypal_fee?: Money; net_amount?: Money };
};

export async function handleAdPayPalWebhook(db: Database, type: string, resource: WebhookResource, eventId: string) {
  if (!['PAYMENT.CAPTURE.COMPLETED', 'PAYMENT.CAPTURE.REFUNDED', 'PAYMENT.CAPTURE.REVERSED'].includes(type)) {
    return false;
  }
  const ids = resource.supplementary_data?.related_ids;
  const upCapture = resource.links?.find(link => link.rel === 'up' && /\/v2\/payments\/captures\/[A-Z0-9]+$/i.test(link.href))
    ?.href.split('/').pop();
  const captureId = ids?.capture_id || upCapture ||
    (type !== 'PAYMENT.CAPTURE.REFUNDED' ? resource.id : null);
  const orderId = ids?.order_id;
  if (!orderId && !captureId) return false;

  const env = await getPayPalEnv();
  async function find(column: 'paypal_order_id' | 'paypal_capture_id', id: string) {
    const { data, error } = await db.from('business_ad_checkouts').select('*')
      .eq('paypal_env', env).eq(column, id).maybeSingle();
    if (error) throw error;
    return data as AdCheckout | null;
  }
  let checkout = orderId ? await find('paypal_order_id', orderId) : null;
  if (!checkout && captureId) checkout = await find('paypal_capture_id', captureId);
  if (!checkout) return false;
  if (type === 'PAYMENT.CAPTURE.COMPLETED') {
    await recordAdCapture(db, checkout, resource);
    return true;
  }

  if (type === 'PAYMENT.CAPTURE.REFUNDED' && resource.status && resource.status !== 'COMPLETED') return true;
  const gross = payPalCents(resource.amount) ?? payPalCents(resource.seller_payable_breakdown?.gross_amount);
  if (!gross || !captureId || !checkout.paypal_capture_id) {
    throw new Error('Advertising capture or adjustment is awaiting reconciliation.');
  }
  const { error } = await db.rpc('record_business_ad_reversal', {
    p_checkout: checkout.id, p_capture: captureId, p_provider_id: resource.id || eventId,
    p_type: type === 'PAYMENT.CAPTURE.REFUNDED' ? 'refund' : 'reversal',
    p_gross: gross, p_fee: payPalCents(resource.seller_payable_breakdown?.paypal_fee),
    p_net: payPalCents(resource.seller_payable_breakdown?.net_amount),
  });
  if (error) throw error;
  return true;
}
