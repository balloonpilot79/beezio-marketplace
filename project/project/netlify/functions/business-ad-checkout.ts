import { recordMarkedAdReferralReview } from './_lib/ad-referral-review';
import type { Handler } from '@netlify/functions';
import { assertEmailVerified, getAuthedUser, requireSellerOrAdmin } from './_lib/auth';
import { adPayPal, adProviderId, advertisingMerchant, assertAdOrderCapturable, readAdReceipt, recordAdOrder, validAdApproval, verifiedAdUnit, type AdCheckout, type PayPalOrder } from './_lib/business-ad-payment';
import { json, parseJson } from './_lib/http';
import { getPayPalEnv, isPayPalEnabled } from './_lib/paypal';
import { createSupabaseAdmin } from './_lib/supabase';

const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const site = 'https://beezio.co/business/promotions';
const day = 24 * 60 * 60 * 1000;

function fail(message: string, statusCode = 400): never {
  throw Object.assign(new Error(message), { statusCode });
}

type Body = {
  action?: 'create' | 'capture';
  id?: string;
  expected_cents?: number;
  count?: number;
  placement?: string;
  product_id?: string;
  title?: string;
  description?: string;
  city?: string;
  state?: string;
  zip?: string;
  image_url?: string;
  beezio_exclusive?: boolean;
  start?: string;
};

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '['+value.map(canonical).join(',')+']';
  if (value && typeof value==='object') return '{'+Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+canonical(v)).join(',')+'}';
  return JSON.stringify(value) ?? 'undefined';
}

function detail(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

export const handler: Handler = async event => {
  if (event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });
  try {
    const body = parseJson<Body>(event.body);
    if (!body?.id || !uuid.test(body.id) || !['create', 'capture'].includes(body.action || '')) {
      return json(400, { error: 'Invalid advertising checkout request.' });
    }
    const authHeader = String(event.headers?.authorization || event.headers?.Authorization || '').trim();
    if (!/^Bearer\s+\S+$/i.test(authHeader)) return json(401, { error: 'Sign in to manage advertising checkout.' });
    const auth = await getAuthedUser(authHeader).catch(() => null);
    const user = auth?.user;
    if (auth?.error || !user?.id || user.is_anonymous) return json(401, { error: 'Sign in to manage advertising checkout.' });
    assertEmailVerified(user);

    const db = createSupabaseAdmin();
    const lookup = () => db.from('business_ad_checkouts').select('*')
      .eq('id', body.id!).eq('owner_user_id', user.id).maybeSingle();
    const previous = await lookup();
    if (previous.error) throw previous.error;
    let checkout = previous.data as AdCheckout | null;

    async function receiptResponse() {
      const current = await lookup();
      if (current.error) throw current.error;
      const stored = current.data as AdCheckout|null;
      if (!stored?.paypal_capture_id || stored.owner_user_id !== user!.id) fail('Advertising payment is awaiting receipt reconciliation. Keep this checkout reference.',409);
      const receipt = await readAdReceipt(db,stored);
      await recordMarkedAdReferralReview(db,stored,'capture',stored.paypal_capture_id,stored.total_cents);
      if (receipt.status !== 'paid') return json(409, { paid:false, status:receipt.status,
        error:'This advertising payment was adjusted. Check your promotions; do not start another checkout.' });
      return json(200,{paid:true});
    }
    if (checkout?.paypal_capture_id) return await receiptResponse();
    if ((checkout?.placement || body.placement) === 'featured' &&
      (body.action !== 'capture' || !checkout?.capture_started_at)) {
      return json(403, { error: 'Featured placement is included with active Growth or Dominance and cannot be purchased separately.' });
    }
    if (!isPayPalEnabled()) return json(503, { error: 'PayPal is temporarily unavailable.' });
    const env = await getPayPalEnv();
    if (checkout && checkout.paypal_env !== env) return json(409, { error: 'This checkout requires its original PayPal environment.' });
    if (body.action === 'capture') {
      if (!adProviderId(checkout?.paypal_order_id)) return json(404, { error: 'Advertising checkout was not found.' });
      const merchant = advertisingMerchant(env);
      const path = '/v2/checkout/orders/' + encodeURIComponent(checkout.paypal_order_id);
      const order = await adPayPal<PayPalOrder>(env,path);
      if (await recordAdOrder(db, checkout, order, merchant)) return await receiptResponse();
      // An approved order must match its immutable quote and contain no
      // existing capture/refund/authorization before any provider capture.
      assertAdOrderCapturable(checkout,order,merchant);
      const { data: authorized, error } = await db.rpc('authorize_business_ad_capture', {
        p_checkout: checkout.id, p_owner: user.id,
      });
      if (error) throw error;
      if (!authorized) return json(409, { error: 'Payment is paused or this quote expired. Check your promotions before starting again.' });
      const reserved = await lookup();
      if (reserved.error) throw reserved.error;
      const authorizedCheckout = reserved.data as AdCheckout|null;
      if (authorizedCheckout?.paypal_capture_id) return await receiptResponse();
      if (!authorizedCheckout?.capture_started_at || authorizedCheckout.paypal_env !== env ||
          authorizedCheckout.paypal_order_id !== checkout.paypal_order_id ||
          authorizedCheckout.total_cents !== checkout.total_cents || authorizedCheckout.owner_user_id !== user.id) {
        fail('Advertising capture authorization could not be verified. Keep this checkout reference.',409);
      }
      const captured = await adPayPal<PayPalOrder>(env,path + '/capture', {
        requestId: authorizedCheckout.id + '-2', body: {},
      });
      if (!await recordAdOrder(db, authorizedCheckout, captured, merchant)) {
        return json(202, { paid: false, message: 'PayPal is processing the payment. Check again before starting another checkout.' });
      }
      return await receiptResponse();
    }

    const { profileId } = await requireSellerOrAdmin(event);
    const placement = checkout?.placement || body.placement;
    if (placement !== 'daily_deal' && placement !== 'featured') fail('Choose an advertising placement.');
    const { data: rate, error: rateError } = await db.from('business_promotion_rates').select('*')
      .eq('placement', placement).single();
    if (rateError) throw rateError;
    if (rate.fees_waived) return json(409, { error: 'This placement is currently free. Refresh and schedule it free of charge.' });
    const merchant = advertisingMerchant(env);

    {
      const count = body.count;
      if (!Number.isSafeInteger(rate.price_cents) || rate.price_cents <= 0 || !Number.isSafeInteger(rate.duration_days) || rate.duration_days <= 0) fail('Advertising rate is not valid.',409);
      if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 ||
        count > (placement === 'daily_deal' ? 30 : 1)) fail('Choose a valid number of placements.');
      const totalCents = rate.price_cents * count;
      if (!Number.isSafeInteger(totalCents) || body.expected_cents !== totalCents) fail('The advertising quote changed. Refresh and review the total.', 409);

      const productId = detail(body.product_id);
      const image = detail(body.image_url);
      const draft = {
        title: detail(body.title), description: detail(body.description), city: detail(body.city),
        state: detail(body.state).toUpperCase(), zip: detail(body.zip),
        product_id: productId || null, image_url: image || null,
        beezio_exclusive: placement === 'daily_deal' && body.beezio_exclusive === true,
      };
      if (!draft.title || draft.title.length > 150 || draft.description.length > 1000 ||
        !draft.city || draft.city.length > 100 || !/^[A-Z]{2}$/.test(draft.state) ||
        !/^\d{5}$/.test(draft.zip) || (image && (!/^https:\/\//i.test(image) || image.length > 2048))) {
        fail('Check the title, city, state, ZIP and photo for your placement.');
      }
      if (draft.beezio_exclusive && !draft.description) fail('Add details so customers know how to claim this offer.');
      if (productId) {
        if (!uuid.test(productId)) fail('Choose a valid product.');
        const { data, error } = await db.from('products').select('id').eq('id', productId)
          .in('seller_id', [user.id, profileId]).eq('is_active', true).maybeSingle();
        if (error) throw error;
        if (!data) fail('Choose an active listing from your business.');
      }

      const starts = Date.parse(detail(body.start));
      const duration = rate.duration_days * day;
      if (!Number.isFinite(starts) || starts + duration <= Date.now() + 30 * 60 * 1000) {
        fail('Choose a placement window that gives you time to finish checkout.');
      }
      const windows = Array.from({ length: count }, (_, i) => ({
        starts_at: new Date(starts + i * duration).toISOString(),
        ends_at: new Date(starts + (i + 1) * duration).toISOString(),
      }));
      if (!checkout) {
      const { error } = await db.from('business_ad_checkouts').insert({
        id: body.id, owner_user_id: user.id, placement, details: draft,
        windows, total_cents: totalCents, paypal_env: env,
        // Explicit future review cohort only; does not enable payments or a referral rate.
        ...(process.env.BEEZIO_AD_REFERRAL_CONTRACT_V1 === 'true' ? {ad_referral_snapshot_v1:true} : {}),
      });
      if (error && error.code !== '23505') throw error;
      const refreshed = await lookup();
      if (refreshed.error) throw refreshed.error;
      checkout = refreshed.data as AdCheckout | null;
      if (!checkout || checkout.paypal_env !== env) fail('Unable to start this advertising checkout.', 409);
      }
      // The request ID is not consent to a different campaign. A reused ID
      // must match exact server rate, draft details and reservation windows.
      if (!checkout || checkout.owner_user_id!==user.id || checkout.placement!==body.placement || checkout.total_cents!==totalCents ||
          canonical(checkout.details)!==canonical(draft) || canonical(checkout.windows)!==canonical(windows)) {
        fail('This advertising quote changed. Start a new checkout after reviewing it.',409);
      }
    }

    if (Date.parse(checkout.expires_at) <= Date.now()) fail('This quote expired. Start a new checkout.', 409);
    async function verifiedApproval(existing: AdCheckout) {
      if(!adProviderId(existing.paypal_order_id) || !validAdApproval(existing.approval_url,env,existing.paypal_order_id)) fail('Stored approval link is not verified.',409);
      // Historical rows predate full provider binding. Verify the existing
      // order against its exact quote before exposing its approval link again.
      const order=await adPayPal<PayPalOrder>(env,'/v2/checkout/orders/'+encodeURIComponent(existing.paypal_order_id));
      const bound=verifiedAdUnit(existing,order,merchant);
      if(!['CREATED','PAYER_ACTION_REQUIRED','APPROVED'].includes(String(order.status)) ||
          bound.payments?.captures?.length || bound.payments?.refunds?.length) fail('This advertising order is awaiting reconciliation. Keep this checkout reference.',409);
      return json(200,{approval_url:existing.approval_url});
    }
    if (checkout.approval_url) return await verifiedApproval(checkout);
    if(checkout.paypal_order_id) fail('Advertising order already exists; its approval link is awaiting reconciliation.',409);

    const order = await adPayPal<PayPalOrder>(env,'/v2/checkout/orders', {
      requestId: checkout.id + '-1',
      body: {
        intent: 'CAPTURE',
        purchase_units: [{
          reference_id: checkout.id, custom_id: 'advertising:' + checkout.id, payee:{merchant_id:merchant},
          description: checkout.placement === 'daily_deal' ? 'Beezio daily deal advertising' : 'Beezio featured business placement',
          amount: { currency_code: 'USD', value: (checkout.total_cents / 100).toFixed(2) },
        }],
        payment_source: { paypal: { experience_context: {
          shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW', brand_name: 'Beezio',
          return_url: site + '?ad=' + checkout.id + '&paypal=approved',
          cancel_url: site + '?ad=' + checkout.id + '&paypal=cancelled',
        } } },
      },
    });
    const approval = order.links?.find(link => ['payer-action', 'approve'].includes(link.rel))?.href;
    if (!adProviderId(order.id) || !validAdApproval(approval,env,order.id)) fail('PayPal did not return a valid approval link.',502);
    // Prefer representation should include the order unit. If provider responds
    // minimally, retrieve and verify the created order before linking it.
    const bound = {...checkout,paypal_order_id:order.id};
    const representation = order.purchase_units ? order : await adPayPal<PayPalOrder>(env,'/v2/checkout/orders/'+encodeURIComponent(order.id));
    const unit = verifiedAdUnit(bound,representation,merchant);
    if (!['CREATED','PAYER_ACTION_REQUIRED','APPROVED'].includes(String(representation.status)) ||
        unit.payments?.captures?.length || unit.payments?.refunds?.length) fail('PayPal returned an unexpected advertising order state.',409);
    const { data, error } = await db.from('business_ad_checkouts')
      .update({ paypal_order_id: order.id, approval_url: approval }).eq('id', checkout.id).eq('owner_user_id',user.id)
      .is('paypal_order_id', null).select('approval_url').maybeSingle();
    if (error) throw error;
    if (data) return json(200, { approval_url: data.approval_url });
    const stored = await lookup();
    if (stored.error) throw stored.error;
    if (!stored.data?.approval_url || !adProviderId(stored.data.paypal_order_id) || !validAdApproval(stored.data.approval_url,env,stored.data.paypal_order_id)) fail('The PayPal checkout is still being prepared. Try again.', 409);
    return await verifiedApproval(stored.data as AdCheckout);
  } catch (error) {
    if (error instanceof SyntaxError) return json(400, { error: 'Invalid advertising checkout request.' });
    const status = Number((error as { statusCode?: number })?.statusCode || 500);
    if (status >= 500) console.error('Advertising checkout failed', error);
    return json(status, { error: status === 500 ? 'Unable to complete advertising checkout. Retry this checkout or contact Beezio.' : (error as Error).message });
  }
};

export default handler;
