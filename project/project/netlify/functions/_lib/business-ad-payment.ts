import { getPayPalAccessToken, getPayPalBaseUrl, getPayPalEnv, type PayPalEnv } from './paypal';
import type { createSupabaseAdmin } from './supabase';
type Database = ReturnType<typeof createSupabaseAdmin>;
type Money = { currency_code?: string; value?: string };
type Merchant = { merchant_id?: string };
type Capture = {
  id?: string; status?: string; amount?: Money; custom_id?: string; payee?: Merchant;
  final_capture?: boolean;
  seller_receivable_breakdown?: { gross_amount?: Money; paypal_fee?: Money; net_amount?: Money };
};
type Unit = {
  reference_id?: string; custom_id?: string; payee?: Merchant; amount?: Money;
  payments?: { captures?: Capture[]; authorizations?: unknown[]; refunds?: unknown[] };
};
export type AdCheckout = {
  id: string; owner_user_id: string; placement: string; total_cents: number; expires_at: string;
  paypal_env: string; paypal_order_id: string | null; paypal_capture_id: string | null;
  capture_started_at?: string | null; approval_url: string | null; details?: unknown; windows?: unknown;
};
export type PayPalOrder = {
  id?: string; status?: string; intent?: string; links?: { rel: string; href: string }[];
  purchase_units?: Unit[];
};
type LedgerRow = { provider_id?: string; entry_type?: string; amount_cents?: number; paypal_env?: string; checkout_id?: string };
export type AdReceipt = { status: 'paid' | 'partially_refunded' | 'refunded'; gross: number; adjusted: number; entries: LedgerRow[] };

const providerId = /^[A-Z0-9-]{3,80}$/i;
function fail(message: string, statusCode = 409): never { throw Object.assign(new Error(message), { statusCode }); }
export const adProviderId = (value: unknown): value is string => typeof value === 'string' && providerId.test(value);
const originFor = (env: PayPalEnv) => env === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
export function advertisingMerchant(env: PayPalEnv): string {
  // Explicit environment-specific merchant; do not assume another product's
  // merchant or infer the recipient from untrusted provider/order body data.
  if (env !== 'live' && env !== 'sandbox') fail('Advertising payment environment is not verified.',503);
  const merchant = process.env['PAYPAL_ADVERTISING_' + env.toUpperCase() + '_MERCHANT_ID']?.trim();
  if (!merchant || !/^[A-Z0-9]{8,32}$/.test(merchant)) fail('Advertising merchant is not configured.',503);
  return merchant;
}
export function payPalCents(money?: Money): number | null {
  const match = money?.currency_code === 'USD' && /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(money.value || '');
  return match ? Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0')) : null;
}
export function verifiedAdUnit(checkout: AdCheckout, order: PayPalOrder, merchant: string): Unit {
  const unit = order.purchase_units?.[0];
  if (!adProviderId(checkout.paypal_order_id) || order.id !== checkout.paypal_order_id ||
      order.intent !== 'CAPTURE' || !Array.isArray(order.purchase_units) || order.purchase_units.length !== 1 ||
      unit?.reference_id !== checkout.id || unit.custom_id !== 'advertising:' + checkout.id ||
      unit.payee?.merchant_id !== merchant || !Number.isSafeInteger(checkout.total_cents) ||
      checkout.total_cents <= 0 || payPalCents(unit.amount) !== checkout.total_cents) {
    fail('PayPal order does not match the advertising quote.');
  }
  if (unit.payments?.captures !== undefined && (!Array.isArray(unit.payments.captures) || unit.payments.captures.length > 1)) {
    fail('Advertising order has ambiguous capture records.');
  }
  if (unit.payments?.authorizations !== undefined && (!Array.isArray(unit.payments.authorizations) || unit.payments.authorizations.length > 0)) {
    fail('The advertising order has an unexpected authorization.');
  }
  if (unit.payments?.refunds !== undefined && !Array.isArray(unit.payments.refunds)) fail('PayPal refund history is unavailable.');
  return unit;
}
export function validateAdCapture(checkout: AdCheckout, unit: Unit, merchant: string, expectedCapture?: string): Capture | null {
  const capture = unit.payments?.captures?.[0];
  if (!capture) {
    if (unit.payments?.refunds?.length) fail('PayPal refund history is missing its original capture.');
    return null;
  }
  if (!adProviderId(capture.id) || (expectedCapture && capture.id !== expectedCapture) ||
      (checkout.paypal_capture_id && capture.id !== checkout.paypal_capture_id) ||
      payPalCents(capture.amount) !== checkout.total_cents || capture.final_capture === false ||
      (capture.custom_id !== undefined && capture.custom_id !== 'advertising:' + checkout.id) ||
      (capture.payee !== undefined && capture.payee.merchant_id !== merchant)) {
    fail('PayPal capture does not match the advertising quote.');
  }
  return capture;
}
export function assertAdOrderCapturable(checkout: AdCheckout, order: PayPalOrder, merchant: string) {
  const unit = verifiedAdUnit(checkout, order, merchant);
  if (order.status !== 'APPROVED' || validateAdCapture(checkout, unit, merchant) || unit.payments?.refunds?.length) {
    fail('PayPal has not confirmed an uncharged approved order. Check this checkout before trying again.');
  }
}
export function validAdApproval(link: unknown, env: PayPalEnv, orderId: string) {
  if (typeof link !== 'string' || !adProviderId(orderId)) return false;
  try {
    const url = new URL(link);
    const host = env === 'live' ? 'www.paypal.com' : 'www.sandbox.paypal.com';
    return url.origin === 'https://' + host && !url.username && !url.password && !url.hash &&
      url.pathname === '/checkoutnow' && url.searchParams.getAll('token').length === 1 && url.searchParams.get('token') === orderId;
  } catch { return false; }
}

export async function adPayPal<T>(env: PayPalEnv, path: string, options?: { requestId: string; body: object }): Promise<T> {
  advertisingMerchant(env);
  const base = await getPayPalBaseUrl();
  // Ensure the generic PayPal override cannot send advertising bearer tokens
  // or provider requests to a mismatched host or environment.
  if (base.replace(/\/$/,'') !== originFor(env) || await getPayPalEnv() !== env) fail('Advertising PayPal environment is not verified.',503);
  if (!/^\/v2\/(?:checkout\/orders(?:\/[A-Z0-9-]{3,80}(?:\/capture)?)?|payments\/refunds\/[A-Z0-9-]{3,80})$/i.test(path)) {
    fail('Invalid advertising provider operation.');
  }
  const create = path==='/v2/checkout/orders';
  const capture = /^\/v2\/checkout\/orders\/[A-Z0-9-]{3,80}\/capture$/i.test(path);
  const validKey = (key: string) => (create ? /^[a-f0-9-]{36}-1$/i : /^[a-f0-9-]{36}-2$/i).test(key);
  if (options ? (!create && !capture) || !validKey(options.requestId) : create || capture) {
    fail('Advertising provider method or idempotency key is not valid.');
  }
  const authorization = 'Bearer ' + await getPayPalAccessToken();
  const response = await fetch(originFor(env) + path, options ? {
    method: 'POST', redirect: 'error',
    headers: { Authorization: authorization, 'Content-Type': 'application/json', 'PayPal-Request-Id': options.requestId, Prefer: 'return=representation' },
    body: JSON.stringify(options.body),
  } : { headers: { Authorization: authorization }, redirect: 'error' });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    console.warn('PayPal advertising request failed', response.status, problem?.debug_id, problem?.name);
    fail('PayPal could not confirm this checkout. Keep the same reference and try again.',502);
  }
  return response.json();
}
function checkedFeePair(gross: number, fee?: Money, net?: Money) {
  const f = payPalCents(fee), n = payPalCents(net);
  if ((fee !== undefined && f === null) || (net !== undefined && n === null) ||
      (f !== null && f > gross) || (n !== null && n > gross) || (f !== null && n !== null && f+n !== gross)) {
    fail('PayPal accounting amounts do not reconcile.');
  }
  return { fee: f, net: n };
}
// Only an order verified against the immutable quote enters this writer.
export async function recordAdOrder(db: Database, checkout: AdCheckout, order: PayPalOrder, merchant: string, expectedCapture?: string) {
  const unit = verifiedAdUnit(checkout, order, merchant);
  const capture = validateAdCapture(checkout, unit, merchant, expectedCapture);
  if (order.status !== 'COMPLETED' || capture?.status !== 'COMPLETED') return false;
  if (unit.payments?.refunds?.length) fail('Advertising payment was adjusted. Reconcile the existing order; do not start another charge.');
  const breakdown = capture.seller_receivable_breakdown;
  if (breakdown?.gross_amount && payPalCents(breakdown.gross_amount) !== checkout.total_cents) fail('PayPal gross does not match the quote.');
  const { fee, net } = checkedFeePair(checkout.total_cents, breakdown?.paypal_fee, breakdown?.net_amount);
  const { error } = await db.rpc('record_business_ad_capture', {
    p_checkout: checkout.id, p_order: checkout.paypal_order_id!, p_capture: capture.id!,
    p_gross: checkout.total_cents, p_fee: fee, p_net: net,
  });
  if (error) throw error;
  return true;
}
export async function readAdReceipt(db: Database, checkout: AdCheckout): Promise<AdReceipt> {
  if (!adProviderId(checkout.paypal_capture_id)) fail('Advertising receipt is awaiting reconciliation.');
  const {data,error} = await db.from('business_ad_ledger')
    .select('provider_id,entry_type,amount_cents,paypal_env,checkout_id')
    .eq('checkout_id',checkout.id).eq('paypal_env',checkout.paypal_env);
  if (error || !Array.isArray(data)) fail('Advertising receipt is awaiting reconciliation.');
  const rows = data as LedgerRow[];
  if (rows.some(r => r.checkout_id !== checkout.id || r.paypal_env !== checkout.paypal_env ||
      !adProviderId(r.provider_id) || !Number.isSafeInteger(r.amount_cents) || r.amount_cents! <= 0 ||
      !['capture','refund','reversal'].includes(r.entry_type || ''))) fail('Advertising receipt is awaiting reconciliation.');
  const captures = rows.filter(r=>r.entry_type==='capture');
  if(captures.length!==1 || captures[0].provider_id!==checkout.paypal_capture_id || captures[0].amount_cents!==checkout.total_cents) {
    fail('Advertising receipt is awaiting reconciliation.');
  }
  const adjustments = rows.filter(r=>r.entry_type!=='capture');
  if(new Set(adjustments.map(r=>r.entry_type+':'+r.provider_id)).size!==adjustments.length) fail('Advertising receipt is awaiting reconciliation.');
  const adjusted = adjustments.reduce((sum,r)=>sum+r.amount_cents!,0);
  if(adjusted>checkout.total_cents)fail('Advertising receipt is awaiting reconciliation.');
  return {status:adjusted===0?'paid':adjusted===checkout.total_cents?'refunded':'partially_refunded',gross:checkout.total_cents,adjusted,entries:rows};
}
type WebhookResource = Capture & {
  supplementary_data?: { related_ids?: { order_id?: string; capture_id?: string } };
  links?: { rel: string; href: string }[];
  seller_payable_breakdown?: { gross_amount?: Money; paypal_fee?: Money; net_amount?: Money };
};
function linkedCapture(resource: WebhookResource, env: PayPalEnv) {
  const id = resource.supplementary_data?.related_ids?.capture_id;
  const up = resource.links?.filter(link=>link.rel==='up'&&/\/v2\/payments\/captures\//i.test(link.href)) || [];
  // Capture-completed events may contain an 'up' link to the order itself;
  // that link is not capture identity. Only exact capture-resource links qualify.
  const values = up.flatMap(link=>{
    try {
      const url = new URL(link.href);
      const legacyOrigin = env==='live'?'https://api.paypal.com':'https://api.sandbox.paypal.com';
      if (![originFor(env),legacyOrigin].includes(url.origin)||url.username||url.password||url.search||url.hash) return [];
      const match=/^\/v2\/payments\/captures\/([A-Z0-9-]{3,80})$/i.exec(url.pathname);
      return match?[match[1]]:[];
    }catch{return [];}
  });
  if (up.length && values.length!==up.length) fail('PayPal capture link is not verified.');
  const ids = new Set([...(id?[id]:[]),...values]);
  if (ids.size>1 || [...ids].some(value=>!adProviderId(value))) fail('PayPal capture identity is ambiguous.');
  return [...ids][0] || null;
}
/** Called only from the signature-verified PayPal webhook; no new capture/refund execution. */
export async function handleAdPayPalWebhook(db: Database, type: string, resource: WebhookResource, _eventId: string) {
  if (!['PAYMENT.CAPTURE.COMPLETED','PAYMENT.CAPTURE.REFUNDED','PAYMENT.CAPTURE.REVERSED'].includes(type)) return false;
  const ids = resource.supplementary_data?.related_ids;
  // First look up candidate identifiers without following any provider links.
  // Unknown events remain available to other independent payment systems.
  const rawUp = resource.links?.find(link=>link.rel==='up'&&/\/v2\/payments\/captures\/[A-Z0-9-]+$/i.test(link.href))?.href.split('/').pop();
  const candidate = ids?.capture_id || rawUp || (type!=='PAYMENT.CAPTURE.REFUNDED'?resource.id:null);
  const orderId = ids?.order_id;
  if (!adProviderId(orderId) && !adProviderId(candidate)) return false;
  const env = await getPayPalEnv();
  async function find(column: 'paypal_order_id'|'paypal_capture_id', id: string) {
    const {data,error} = await db.from('business_ad_checkouts').select('*').eq('paypal_env',env).eq(column,id).maybeSingle();
    if(error)throw error;
    return data as AdCheckout|null;
  }
  const byOrder = adProviderId(orderId) ? await find('paypal_order_id',orderId) : null;
  const byCapture = adProviderId(candidate) ? await find('paypal_capture_id',candidate) : null;
  const checkout = byOrder || byCapture;
  if(!checkout)return false;
  const captureId = linkedCapture(resource,env) || (type!=='PAYMENT.CAPTURE.REFUNDED'?resource.id:null);
  if(checkout.paypal_env!==env || !adProviderId(checkout.paypal_order_id) ||
      (orderId && orderId!==checkout.paypal_order_id) || (byOrder && byCapture && byOrder.id!==byCapture.id) ||
      !adProviderId(captureId) || (checkout.paypal_capture_id && checkout.paypal_capture_id!==captureId) ||
      !checkout.capture_started_at) fail('PayPal advertising event does not match a stored authorized checkout.');
  const merchant = advertisingMerchant(env);
  const order = await adPayPal<PayPalOrder>(env,'/v2/checkout/orders/'+encodeURIComponent(checkout.paypal_order_id));
  const unit = verifiedAdUnit(checkout,order,merchant);
  const capture = validateAdCapture(checkout,unit,merchant,captureId);
  if(!capture)fail('PayPal original advertising capture is not verified.');
  if(type==='PAYMENT.CAPTURE.COMPLETED'){
    if(resource.id!==captureId || resource.status!=='COMPLETED' || payPalCents(resource.amount)!==checkout.total_cents) fail('PayPal completion event does not match capture.');
    // An already adjusted order is never fulfilled again by a late completion.
    if(capture.status==='REFUNDED'||capture.status==='PARTIALLY_REFUNDED'||unit.payments?.refunds?.length){
      if(!checkout.paypal_capture_id)fail('Adjusted advertising checkout requires manual reconciliation.');
      await readAdReceipt(db,checkout);
      return true;
    }
    if(!await recordAdOrder(db,checkout,order,merchant,captureId))fail('PayPal capture is not yet completed.');
    return true;
  }
  if(!checkout.paypal_capture_id)fail('Advertising adjustment awaits original capture reconciliation.');
  if(type==='PAYMENT.CAPTURE.REFUNDED' && resource.status && resource.status!=='COMPLETED')return true;
  if(!adProviderId(resource.id))fail('PayPal adjustment identity is missing.');
  // Require actual signed event amount/currency; do not use a nullable or
  // mismatched fallback gross to accept a refund. Read provider refund too.
  const gross = payPalCents(resource.amount);
  if(!gross || gross>checkout.total_cents)fail('PayPal adjustment amount does not match the original capture.');
  let accounting = resource.seller_payable_breakdown;
  if(type==='PAYMENT.CAPTURE.REFUNDED'){
    if(resource.status!=='COMPLETED' || resource.id===captureId)fail('PayPal refund is not verified.');
    const refund = await adPayPal<WebhookResource>(env,'/v2/payments/refunds/'+encodeURIComponent(resource.id));
    if(refund.id!==resource.id || refund.status!=='COMPLETED' || payPalCents(refund.amount)!==gross ||
        linkedCapture(refund,env)!==captureId)fail('PayPal refund does not match the original advertising capture.');
    accounting=refund.seller_payable_breakdown;
  } else if(resource.id!==captureId || !['REFUNDED','PARTIALLY_REFUNDED','COMPLETED','REVERSED'].includes(String(resource.status))){
    fail('PayPal reversal does not match the original capture.');
  }
  if(accounting?.gross_amount && payPalCents(accounting.gross_amount)!==gross)fail('PayPal adjustment accounting does not reconcile.');
  const {fee,net}=checkedFeePair(gross,accounting?.paypal_fee,accounting?.net_amount);
  const receipt=await readAdReceipt(db,checkout);
  const entryType=type==='PAYMENT.CAPTURE.REFUNDED'?'refund':'reversal';
  const existing=receipt.entries.find(r=>r.entry_type===entryType&&r.provider_id===resource.id);
  if(existing){if(existing.amount_cents!==gross)fail('PayPal adjustment replay changed its amount.');return true;}
  // The legacy SQL caps concurrent adjustments under lock. Reject a known
  // overage here instead of silently attaching mismatched fee/net to a capped
  // amount; a concurrent edge still requires the documented SQL improvement.
  if(gross>receipt.gross-receipt.adjusted)fail('Advertising adjustment exceeds the remaining captured amount.');
  const {error}=await db.rpc('record_business_ad_reversal',{
    p_checkout:checkout.id,p_capture:captureId,p_provider_id:resource.id,p_type:entryType,
    p_gross:gross,p_fee:fee,p_net:net,
  });
  if(error)throw error;
  return true;
}
,'i').test(options.requestId) : create || capture) {
    fail('Advertising provider method or idempotency key is not valid.');
  }
  const authorization = 'Bearer ' + await getPayPalAccessToken();
  const response = await fetch(originFor(env) + path, options ? {
    method: 'POST', redirect: 'error',
    headers: { Authorization: authorization, 'Content-Type': 'application/json', 'PayPal-Request-Id': options.requestId, Prefer: 'return=representation' },
    body: JSON.stringify(options.body),
  } : { headers: { Authorization: authorization }, redirect: 'error' });
  if (!response.ok) {
    const problem = await response.json().catch(() => ({}));
    console.warn('PayPal advertising request failed', response.status, problem?.debug_id, problem?.name);
    fail('PayPal could not confirm this checkout. Keep the same reference and try again.',502);
  }
  return response.json();
}
function checkedFeePair(gross: number, fee?: Money, net?: Money) {
  const f = payPalCents(fee), n = payPalCents(net);
  if ((fee !== undefined && f === null) || (net !== undefined && n === null) ||
      (f !== null && f > gross) || (n !== null && n > gross) || (f !== null && n !== null && f+n !== gross)) {
    fail('PayPal accounting amounts do not reconcile.');
  }
  return { fee: f, net: n };
}
// Only an order verified against the immutable quote enters this writer.
export async function recordAdOrder(db: Database, checkout: AdCheckout, order: PayPalOrder, merchant: string, expectedCapture?: string) {
  const unit = verifiedAdUnit(checkout, order, merchant);
  const capture = validateAdCapture(checkout, unit, merchant, expectedCapture);
  if (order.status !== 'COMPLETED' || capture?.status !== 'COMPLETED') return false;
  if (unit.payments?.refunds?.length) fail('Advertising payment was adjusted. Reconcile the existing order; do not start another charge.');
  const breakdown = capture.seller_receivable_breakdown;
  if (breakdown?.gross_amount && payPalCents(breakdown.gross_amount) !== checkout.total_cents) fail('PayPal gross does not match the quote.');
  const { fee, net } = checkedFeePair(checkout.total_cents, breakdown?.paypal_fee, breakdown?.net_amount);
  const { error } = await db.rpc('record_business_ad_capture', {
    p_checkout: checkout.id, p_order: checkout.paypal_order_id!, p_capture: capture.id!,
    p_gross: checkout.total_cents, p_fee: fee, p_net: net,
  });
  if (error) throw error;
  return true;
}
export async function readAdReceipt(db: Database, checkout: AdCheckout): Promise<AdReceipt> {
  if (!adProviderId(checkout.paypal_capture_id)) fail('Advertising receipt is awaiting reconciliation.');
  const {data,error} = await db.from('business_ad_ledger')
    .select('provider_id,entry_type,amount_cents,paypal_env,checkout_id')
    .eq('checkout_id',checkout.id).eq('paypal_env',checkout.paypal_env);
  if (error || !Array.isArray(data)) fail('Advertising receipt is awaiting reconciliation.');
  const rows = data as LedgerRow[];
  if (rows.some(r => r.checkout_id !== checkout.id || r.paypal_env !== checkout.paypal_env ||
      !adProviderId(r.provider_id) || !Number.isSafeInteger(r.amount_cents) || r.amount_cents! <= 0 ||
      !['capture','refund','reversal'].includes(r.entry_type || ''))) fail('Advertising receipt is awaiting reconciliation.');
  const captures = rows.filter(r=>r.entry_type==='capture');
  if(captures.length!==1 || captures[0].provider_id!==checkout.paypal_capture_id || captures[0].amount_cents!==checkout.total_cents) {
    fail('Advertising receipt is awaiting reconciliation.');
  }
  const adjustments = rows.filter(r=>r.entry_type!=='capture');
  if(new Set(adjustments.map(r=>r.entry_type+':'+r.provider_id)).size!==adjustments.length) fail('Advertising receipt is awaiting reconciliation.');
  const adjusted = adjustments.reduce((sum,r)=>sum+r.amount_cents!,0);
  if(adjusted>checkout.total_cents)fail('Advertising receipt is awaiting reconciliation.');
  return {status:adjusted===0?'paid':adjusted===checkout.total_cents?'refunded':'partially_refunded',gross:checkout.total_cents,adjusted,entries:rows};
}
type WebhookResource = Capture & {
  supplementary_data?: { related_ids?: { order_id?: string; capture_id?: string } };
  links?: { rel: string; href: string }[];
  seller_payable_breakdown?: { gross_amount?: Money; paypal_fee?: Money; net_amount?: Money };
};
function linkedCapture(resource: WebhookResource, env: PayPalEnv) {
  const id = resource.supplementary_data?.related_ids?.capture_id;
  const up = resource.links?.filter(link=>link.rel==='up'&&/\/v2\/payments\/captures\//i.test(link.href)) || [];
  // Capture-completed events may contain an 'up' link to the order itself;
  // that link is not capture identity. Only exact capture-resource links qualify.
  const values = up.flatMap(link=>{
    try {
      const url = new URL(link.href);
      const legacyOrigin = env==='live'?'https://api.paypal.com':'https://api.sandbox.paypal.com';
      if (![originFor(env),legacyOrigin].includes(url.origin)||url.username||url.password||url.search||url.hash) return [];
      const match=/^\/v2\/payments\/captures\/([A-Z0-9-]{3,80})$/i.exec(url.pathname);
      return match?[match[1]]:[];
    }catch{return [];}
  });
  if (up.length && values.length!==up.length) fail('PayPal capture link is not verified.');
  const ids = new Set([...(id?[id]:[]),...values]);
  if (ids.size>1 || [...ids].some(value=>!adProviderId(value))) fail('PayPal capture identity is ambiguous.');
  return [...ids][0] || null;
}
/** Called only from the signature-verified PayPal webhook; no new capture/refund execution. */
export async function handleAdPayPalWebhook(db: Database, type: string, resource: WebhookResource, _eventId: string) {
  if (!['PAYMENT.CAPTURE.COMPLETED','PAYMENT.CAPTURE.REFUNDED','PAYMENT.CAPTURE.REVERSED'].includes(type)) return false;
  const ids = resource.supplementary_data?.related_ids;
  // First look up candidate identifiers without following any provider links.
  // Unknown events remain available to other independent payment systems.
  const rawUp = resource.links?.find(link=>link.rel==='up'&&/\/v2\/payments\/captures\/[A-Z0-9-]+$/i.test(link.href))?.href.split('/').pop();
  const candidate = ids?.capture_id || rawUp || (type!=='PAYMENT.CAPTURE.REFUNDED'?resource.id:null);
  const orderId = ids?.order_id;
  if (!adProviderId(orderId) && !adProviderId(candidate)) return false;
  const env = await getPayPalEnv();
  async function find(column: 'paypal_order_id'|'paypal_capture_id', id: string) {
    const {data,error} = await db.from('business_ad_checkouts').select('*').eq('paypal_env',env).eq(column,id).maybeSingle();
    if(error)throw error;
    return data as AdCheckout|null;
  }
  const byOrder = adProviderId(orderId) ? await find('paypal_order_id',orderId) : null;
  const byCapture = adProviderId(candidate) ? await find('paypal_capture_id',candidate) : null;
  const checkout = byOrder || byCapture;
  if(!checkout)return false;
  const captureId = linkedCapture(resource,env) || (type!=='PAYMENT.CAPTURE.REFUNDED'?resource.id:null);
  if(checkout.paypal_env!==env || !adProviderId(checkout.paypal_order_id) ||
      (orderId && orderId!==checkout.paypal_order_id) || (byOrder && byCapture && byOrder.id!==byCapture.id) ||
      !adProviderId(captureId) || (checkout.paypal_capture_id && checkout.paypal_capture_id!==captureId) ||
      !checkout.capture_started_at) fail('PayPal advertising event does not match a stored authorized checkout.');
  const merchant = advertisingMerchant(env);
  const order = await adPayPal<PayPalOrder>(env,'/v2/checkout/orders/'+encodeURIComponent(checkout.paypal_order_id));
  const unit = verifiedAdUnit(checkout,order,merchant);
  const capture = validateAdCapture(checkout,unit,merchant,captureId);
  if(!capture)fail('PayPal original advertising capture is not verified.');
  if(type==='PAYMENT.CAPTURE.COMPLETED'){
    if(resource.id!==captureId || resource.status!=='COMPLETED' || payPalCents(resource.amount)!==checkout.total_cents) fail('PayPal completion event does not match capture.');
    // An already adjusted order is never fulfilled again by a late completion.
    if(capture.status==='REFUNDED'||capture.status==='PARTIALLY_REFUNDED'||unit.payments?.refunds?.length){
      if(!checkout.paypal_capture_id)fail('Adjusted advertising checkout requires manual reconciliation.');
      await readAdReceipt(db,checkout);
      return true;
    }
    if(!await recordAdOrder(db,checkout,order,merchant,captureId))fail('PayPal capture is not yet completed.');
    return true;
  }
  if(!checkout.paypal_capture_id)fail('Advertising adjustment awaits original capture reconciliation.');
  if(type==='PAYMENT.CAPTURE.REFUNDED' && resource.status && resource.status!=='COMPLETED')return true;
  if(!adProviderId(resource.id))fail('PayPal adjustment identity is missing.');
  // Require actual signed event amount/currency; do not use a nullable or
  // mismatched fallback gross to accept a refund. Read provider refund too.
  const gross = payPalCents(resource.amount);
  if(!gross || gross>checkout.total_cents)fail('PayPal adjustment amount does not match the original capture.');
  let accounting = resource.seller_payable_breakdown;
  if(type==='PAYMENT.CAPTURE.REFUNDED'){
    if(resource.status!=='COMPLETED' || resource.id===captureId)fail('PayPal refund is not verified.');
    const refund = await adPayPal<WebhookResource>(env,'/v2/payments/refunds/'+encodeURIComponent(resource.id));
    if(refund.id!==resource.id || refund.status!=='COMPLETED' || payPalCents(refund.amount)!==gross ||
        linkedCapture(refund,env)!==captureId)fail('PayPal refund does not match the original advertising capture.');
    accounting=refund.seller_payable_breakdown;
  } else if(resource.id!==captureId || !['REFUNDED','PARTIALLY_REFUNDED','COMPLETED','REVERSED'].includes(String(resource.status))){
    fail('PayPal reversal does not match the original capture.');
  }
  if(accounting?.gross_amount && payPalCents(accounting.gross_amount)!==gross)fail('PayPal adjustment accounting does not reconcile.');
  const {fee,net}=checkedFeePair(gross,accounting?.paypal_fee,accounting?.net_amount);
  const receipt=await readAdReceipt(db,checkout);
  const entryType=type==='PAYMENT.CAPTURE.REFUNDED'?'refund':'reversal';
  const existing=receipt.entries.find(r=>r.entry_type===entryType&&r.provider_id===resource.id);
  if(existing){if(existing.amount_cents!==gross)fail('PayPal adjustment replay changed its amount.');return true;}
  // The legacy SQL caps concurrent adjustments under lock. Reject a known
  // overage here instead of silently attaching mismatched fee/net to a capped
  // amount; a concurrent edge still requires the documented SQL improvement.
  if(gross>receipt.gross-receipt.adjusted)fail('Advertising adjustment exceeds the remaining captured amount.');
  const {error}=await db.rpc('record_business_ad_reversal',{
    p_checkout:checkout.id,p_capture:captureId,p_provider_id:resource.id,p_type:entryType,
    p_gross:gross,p_fee:fee,p_net:net,
  });
  if(error)throw error;
  return true;
}
