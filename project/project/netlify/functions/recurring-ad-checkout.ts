import { readBusinessDirectoryListing } from '../../shared/businessDirectoryListing';
import { isFollowingSlug } from '../../shared/following';
import type { Handler } from '@netlify/functions';
import { assertEmailVerified, getAuthedUser, requireSellerOrAdmin } from './_lib/auth';
import { approvalUrl, directoryPayPalApi, isPayPalSubscription } from './_lib/directoryPayPal';
import { ClaimError } from './_lib/directoryClaims';
import { reply } from './_lib/following';
import { adsCheckoutEnabled, matchesAdPlan, recurringAdsConfig } from './_lib/recurringAds';
import { createSupabaseAdmin } from './_lib/supabase';

const origin = 'https://beezio.co';
type Db = ReturnType<typeof createSupabaseAdmin>;
function inputText(value: unknown) { return typeof value === 'string' ? value.trim() : ''; }

async function agentProfile(db: Db, ref: string, buyer: string) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{0,95}$/.test(ref)) return null;
  const isId = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(ref);
  let lookup = db.from('profiles').select('id,user_id');
  lookup = isId ? lookup.or(`id.eq.${ref},user_id.eq.${ref}`) : lookup.ilike('referral_code', ref);
  const { data, error } = await lookup.limit(2);
  if (error) throw error;
  const agents = [...new Map((data || []).map(row => [row.id, row])).values()];
  if (agents.length !== 1 || !agents[0].user_id || agents[0].user_id === buyer) return null;
  const { data: role, error: roleError } = await db.from('user_roles').select('role')
    .eq('user_id', agents[0].user_id).eq('is_active', true)
    .in('role', ['affiliate','partner','influencer','ambassador']).limit(1).maybeSingle();
  if (roleError) throw roleError;
  return role ? agents[0].id : null;
}

export const handler: Handler = async event => {
  const config = recurringAdsConfig();
  const available = Boolean(config && adsCheckoutEnabled());
  if (event.httpMethod === 'GET') return reply(200, { available, monthly_cents: available ? config?.price : undefined });
  if (event.httpMethod !== 'POST') return reply(405, {});
  if (!config || !available) return reply(503, { error: 'Monthly ad subscriptions are not open yet.' });
  try {
    if (!event.body || event.body.length > 5000) throw new ClaimError(400,'Invalid subscription request.');
    const body = JSON.parse(event.body);
    const { userId, profileId } = await requireSellerOrAdmin(event);
    const { user } = await getAuthedUser(event.headers.authorization || event.headers.Authorization || '');
    if (!user || user.id !== userId) return reply(401, { error: 'Sign in again.' });
    assertEmailVerified(user);
    if (body?.price !== config.price) throw new ClaimError(409,'The monthly price changed. Refresh and confirm it.');
    const title = inputText(body.title), city = inputText(body.city), state = inputText(body.state).toUpperCase(), zip = inputText(body.zip);
    if (!title || title.length > 150 || !city || city.length > 100 || !/^[A-Z]{2}$/.test(state) || !/^\d{5}$/.test(zip)) {
      throw new ClaimError(400,'Enter your business name, city, state, and ZIP code.');
    }
    const db = createSupabaseAdmin();
    const read = () => db.from('recurring_ads').select('*').eq('owner_user_id',user.id)
      .not('status','in','(CANCELLED,EXPIRED)').maybeSingle();
    const existing = await read();
    if (existing.error) throw existing.error;
    let record = existing.data;
    if (!record) {
      const listing = await db.from('store_settings').select('subdomain,layout_config').eq('seller_id',profileId).maybeSingle();
      if (listing.error) throw listing.error;
      if (!isFollowingSlug(listing.data?.subdomain) || !readBusinessDirectoryListing(listing.data?.layout_config?.business_directory)) {
        throw new ClaimError(409,'Publish your Beezio business page before buying a featured placement.');
      }
      const agent = await agentProfile(db,inputText(body.ref),user.id);
      const { error } = await db.from('recurring_ads').insert({
        id: crypto.randomUUID(), owner_user_id: user.id, agent_profile_id: agent,
        paypal_plan_id: config.planId, price_cents: config.price, title,city,state,zip,
      });
      if (error && error.code !== '23505') throw error;
      const saved = await read();
      if (saved.error) throw saved.error;
      record = saved.data;
    }
    if (!record || record.status !== 'APPROVAL_PENDING' || record.paypal_plan_id !== config.planId || record.price_cents !== config.price) {
      throw new ClaimError(409,'Manage your current subscription in PayPal before starting another.');
    }
    const request = await directoryPayPalApi(config);
    if (record.paypal_subscription_id) {
      const sub = await request('billing/subscriptions/' + record.paypal_subscription_id);
      if (sub.status !== 'APPROVAL_PENDING') throw new ClaimError(409,'Manage your subscription in PayPal.');
      const approval = sub.links?.some((link: {rel: string}) => link.rel === 'approve')
        ? sub : {links:[{rel:'approve',href:record.approval_url}]};
      return reply(200,{ approval_url: approvalUrl(approval) });
    }
    // Do not retry creation after the provider idempotency window may have expired.
    if (Date.now() - Date.parse(record.created_at) > 2*60*60*1000) throw new ClaimError(409,'Beezio must review your previous PayPal checkout before retrying.');
    if (!matchesAdPlan(await request('billing/plans/' + config.planId),config.planId,config.price)) throw new ClaimError(503,'The PayPal advertising plan is temporarily unavailable.');
    const sub = await request('billing/subscriptions',{
      plan_id: config.planId, custom_id: record.id,
      application_context: {
        brand_name: 'Beezio', user_action: 'SUBSCRIBE_NOW', shipping_preference: 'NO_SHIPPING',
        return_url: origin + '/business/promotions?monthlyAd=returned',
        cancel_url: origin + '/business/promotions?monthlyAd=cancelled',
      },
    },record.id);
    const url = approvalUrl(sub);
    if (!isPayPalSubscription(sub.id)) throw new ClaimError(502,'PayPal did not return a subscription.');
    const saved = await db.from('recurring_ads').update({ paypal_subscription_id: sub.id, approval_url: url })
      .eq('id',record.id).or(`paypal_subscription_id.is.null,paypal_subscription_id.eq.${sub.id}`).select('id').maybeSingle();
    if (saved.error || !saved.data) throw saved.error || new ClaimError(409,'Your checkout changed. Refresh and try again.');
    return reply(200,{ approval_url: url });
  } catch(error) {
    const status = error instanceof ClaimError ? error.status : Number((error as any)?.statusCode) || 502;
    return reply(status, { error: status < 500 && error instanceof Error ? error.message : 'PayPal checkout is temporarily unavailable.' });
  }
};
