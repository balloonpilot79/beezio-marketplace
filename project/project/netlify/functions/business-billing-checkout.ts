import type { Handler } from '@netlify/functions';
import { assertEmailVerified, getAuthedUser } from './_lib/auth';
import { createSupabaseAdmin, createSupabaseAuthed } from './_lib/supabase';
import { json, parseJson } from './_lib/http';
import {
  BillingError, b2bRolloutEnabled, b2bPaidPilotAllows, b2bPayPal, boundOrderUnit,
  openBusinessCheckout, payPalBusinessConfig, recordBusinessOrder, uuid, type B2BCheckout,
} from './_lib/business-billing-paypal';

type Body = {
  action?: 'join' | 'purchase' | 'capture' | 'status';
  businessType?: string; businessName?: string; city?: string; state?: string; phone?: string; email?: string;
  address?: string; trade?: string;
  planSlug?: string; productSlug?: string; targetId?: string; timezone?: string; startsAt?: string;
  checkoutId?: string; requestId?: string;
};
const paidPlans = new Set(['verified_pro','category_sponsor','pro_retailer','enterprise_retailer','re_agent','re_brokerage','auto_independent','auto_franchise']);
const freePlans = new Set(['free_directory','free_seller']);
const businessTypes = new Set(['local_service','retail','real_estate','auto']);
const boosts = new Set(['daily_boost','weekend_boost','weekly_boost','monthly_boost','daily_deal_7d']);
const columns = 'id,owner_user_id,product_slug,kind,price_cents,currency,provider_id,paypal_plan_id,status';
const entitlementColumns = 'plan_slug,status,zero_platform_fee,max_listings,max_towns,weekly_boost_credits,monthly_boost_credits,category_pin_slots,free_daily_deals,period_end';
const providerId = /^[a-z0-9-]{8,80}$/i;

function text(value: unknown, max: number) {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (clean.length > max) throw new BillingError('Check the details and try again.',400);
  return clean;
}

function dbError(error: {code?: unknown;message?: unknown} | null) {
  if (!error) return;
  if (error.code === '42501') throw new BillingError('This feature is unavailable for your account or is paused.',403);
  if (['P0001','22023','23505','23514','23P01'].includes(String(error.code))) {
    throw new BillingError('This plan, listing, schedule, or checkout is unavailable. Check the current options and try again.');
  }
  if (['42P01','42883','PGRST202','PGRST205'].includes(String(error.code))) {
    throw new BillingError('Business billing is not ready.',503);
  }
  throw error;
}

export const handler: Handler = async event => {
  if (event.httpMethod !== 'POST') return json(405,{error:'Method not allowed.'});
  if (event.isBase64Encoded || Buffer.byteLength(event.body || '') > 8192) return json(400,{error:'Invalid billing request.'});
  try {
    const body = parseJson<Body>(event.body);
    if (!body || !['join','purchase','capture','status'].includes(body.action || '')) return json(400,{error:'Invalid billing request.'});
    const header = event.headers.authorization || event.headers.Authorization || '';
    if (!/^Bearer [^\s]+$/.test(header)) return json(401,{error:'Sign in to continue.'});
    const {user} = await getAuthedUser(header);
    if (!user) return json(401,{error:'Sign in to continue.'});
    assertEmailVerified(user);

    const canStartPaidCheckout = b2bPaidPilotAllows(user.id);
    const admin = createSupabaseAdmin();
    const client = createSupabaseAuthed(header);
    if (body.action === 'status') {
      const {data,error} = await client.from('business_entitlements').select(entitlementColumns).maybeSingle();
      dbError(error);
      return json(200,{entitlement:data ?? null,registryReady:b2bRolloutEnabled() && canStartPaidCheckout});
    }

    if (body.action === 'capture') {
      const checkoutId = text(body.checkoutId,36);
      if (!uuid.test(checkoutId)) return json(400,{error:'Invalid billing checkout.'});
      const {data,error} = await admin.from('b2b_checkouts').select(columns)
        .eq('id',checkoutId).eq('owner_user_id',user.id).maybeSingle();
      dbError(error);
      const checkout = data as B2BCheckout | null;
      if (!checkout?.provider_id || !providerId.test(checkout.provider_id) || checkout.kind === 'subscription') {
        return json(404,{error:'This checkout was not found.'});
      }
      if (checkout.status === 'completed') return json(200,{paid:true});
      // An already-approved/settled capture must still reconcile during a pause.
      const config = await payPalBusinessConfig(event.rawUrl,true);
      const request = await b2bPayPal(config);
      const orderPath = '/v2/checkout/orders/' + checkout.provider_id;
      const order = await request(orderPath);
      if (!boundOrderUnit(checkout,order,config.merchantId)) throw new BillingError('The PayPal payment does not match this checkout.');
      if (await recordBusinessOrder(admin,checkout,order,config,'')) return json(200,{paid:true});
      if (order.status !== 'APPROVED') return json(202,{paid:false,message:'PayPal has not confirmed payment yet.'});
      const realtime = await payPalBusinessConfig(event.rawUrl);
      if (realtime.env !== config.env || realtime.merchantId !== config.merchantId || realtime.clientId !== config.clientId) {
        throw new BillingError('PayPal billing settings changed. Refresh billing status and try again.',503);
      }
      const authorized = await admin.rpc('b2b_authorize_capture',{p_checkout:checkout.id,p_user:user.id});
      dbError(authorized.error);
      if (authorized.data !== true) throw new BillingError('Payment is paused or this quote expired. No charge was made.');
      // The database records authorization; the provider sees a stable retry key.
      // Read the authoritative order shape after capture, since return representations
      // can omit the purchase-unit recipient on some PayPal accounts.
      await request(orderPath + '/capture',{},checkout.id + '-capture');
      const captured = await request(orderPath);
      return await recordBusinessOrder(admin,checkout,captured,config,'')
        ? json(200,{paid:true}) : json(202,{paid:false,message:'PayPal is still settling this payment.'});
    }

    let slug: string;
    let kind: B2BCheckout['kind'];
    if (body.action === 'join') {
      slug = text(body.planSlug,40);
      if (!freePlans.has(slug) && !paidPlans.has(slug)) return json(400,{error:'Choose an available business plan.'});
      if (paidPlans.has(slug) && !canStartPaidCheckout) return json(403,{error:'Paid business plans are in a limited launch test.'});
      // Free enrollment uses the authenticated RPC, not service-role impersonation.
      const info = {
        p_business_type:text(body.businessType,32),p_business_name:text(body.businessName,150),p_town:text(body.city,100),
        p_state:text(body.state,2).toUpperCase(),p_phone:text(body.phone,40),p_email:text(body.email,254),
      };
      if (!businessTypes.has(info.p_business_type) || !info.p_business_name || !info.p_town || !/^[A-Z]{2}$/.test(info.p_state)
        || !info.p_phone || !info.p_email) return json(400,{error:'Enter your business name, town, state, phone and email.'});
      if (freePlans.has(slug) && slug !== (info.p_business_type === 'retail' ? 'free_seller' : 'free_directory')) {
        return json(400,{error:'Choose the free plan shown for your business type.'});
      }
      const joined = await client.rpc('b2b_join_free',info);
      dbError(joined.error);
      if (typeof body.address === 'string' || typeof body.trade === 'string') {
        const profile = await client.rpc('b2b_update_profile', {
          p_address: typeof body.address === 'string' ? text(body.address,200) : null,
          p_trade: typeof body.trade === 'string' ? text(body.trade,60) : null,
          p_website: null, p_booking_url: null, p_photos: null, p_roster: null, p_towns: null,
        });
        dbError(profile.error);
      }
      if (freePlans.has(slug)) return json(200,{entitlement:joined.data,registryReady:b2bRolloutEnabled() && canStartPaidCheckout});
      kind = 'subscription';
    } else {
      if (!canStartPaidCheckout) return json(403,{error:'Paid business promotions are in a limited launch test.'});
      slug = text(body.productSlug,40);
      if (!boosts.has(slug)) return json(400,{error:'Choose an available boost or Daily Deal.'});
      kind = slug === 'daily_deal_7d' ? 'daily_deal' : 'boost';
    }
    const requestId = text(body.requestId,36);
    if (!uuid.test(requestId)) return json(400,{error:'The checkout request has expired. Open the plan again.'});
    const config = await payPalBusinessConfig(event.rawUrl);
    if (kind === 'subscription' && !config.plans[slug]) throw new BillingError('This plan is not yet configured in PayPal.',503);

    const target = text(body.targetId,120) || null;
    const proposed = text(body.startsAt,50);
    const zone = text(body.timezone,80) || 'UTC';
    if (proposed && (!/^\d{4}-\d{2}-\d{2}T/.test(proposed) || !Number.isFinite(Date.parse(proposed)))) {
      return json(400,{error:'Choose a valid placement start time.'});
    }
    const quote = await admin.rpc('b2b_reserve_checkout',{
      p_user:user.id,p_product:slug,p_kind:kind,p_target:target,p_starts_at:proposed ? new Date(proposed).toISOString() : null,
      p_request_id:requestId,p_timezone:zone,
    });
    dbError(quote.error);
    const checkout = quote.data as B2BCheckout | null;
    if (!checkout?.id) throw new BillingError('This billing option is no longer available.');
    const request = await b2bPayPal(config);
    const remote = await openBusinessCheckout(checkout,config,request);
    if (!checkout.provider_id) {
      const bound = await admin.rpc('b2b_bind_checkout',{
        p_checkout:checkout.id,p_user:user.id,p_provider_id:remote.id,p_paypal_plan_id:remote.planId,
      });
      dbError(bound.error);
      if (!bound.data) throw new BillingError('The PayPal checkout could not be connected.');
    }
    return json(200,{
      checkoutId:checkout.id,
      checkoutUrl:remote.approval,
      ...(remote.approval ? {} : {message:'This PayPal checkout is already pending. Check your business billing status.'}),
    });
  } catch (error) {
    if (error instanceof SyntaxError) return json(400,{error:'Invalid billing request.'});
    if (error instanceof BillingError) return json(error.status,{error:error.message});
    if ((error as {code?: string} | null)?.code === 'EMAIL_NOT_VERIFIED') {
      return json(403,{error:'Confirm your email before setting up business billing.'});
    }
    // Do not expose provider bodies, credentials, SQL errors, or account data.
    console.error('Business billing checkout failed', (error as {code?: unknown} | null)?.code || 'unknown');
    return json(502,{error:'Business billing is temporarily unavailable. Check status before trying again.'});
  }
};
