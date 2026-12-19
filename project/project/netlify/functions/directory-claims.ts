import { directoryMembershipAgent, resolveLifetimeAffiliate } from './_lib/lifetimeAffiliate';
import type { Handler } from '@netlify/functions';
import { claimPlans, isClaimPlan } from '../../shared/directoryClaim';
import { assertEmailVerified, getAuthedUser } from './_lib/auth';
import { ClaimError, claimSelect, isUuid, resolveClaimListing } from './_lib/directoryClaims';
import { approvalUrl, createDirectorySubscription, directoryPayPalApi, directoryPayPalConfig, isPayPalSubscription } from './_lib/directoryPayPal';
import { membershipAgentProfile } from './_lib/directoryMembershipCommissions';
import { reply } from './_lib/following';
import { createSupabaseAdmin } from './_lib/supabase';

function safeError(error: unknown) {
  if (error instanceof ClaimError) return reply(error.status, { error: error.message });
  const e = error as { code?: string; statusCode?: number; message?: string };
  if (e?.code === 'P0001') return reply(409, { error: e.message });
  if (e?.code === 'P0002') return reply(404, { error: 'Claim unavailable.' });
  if (e?.statusCode === 401 || e?.statusCode === 403) return reply(e.statusCode, { error: 'Sign in with an authorized, confirmed account.' });
  console.error('Directory claim operation failed', e?.code ?? e?.statusCode ?? 'unknown');
  return reply(500, { error: 'The claim could not be processed. Please try again.' });
}

export const handler: Handler = async event => {
  const action = event.queryStringParameters?.action || 'mine';
  const method = event.httpMethod;
  const paypal = directoryPayPalConfig(event.rawUrl);
  try {
    if (method === 'GET' && action === 'listing') {
      const listing = await resolveClaimListing(event.queryStringParameters || {});
      return reply(200, { listing: listing.snapshot, billingAvailable: Boolean(paypal) });
    }
    const header = event.headers.authorization || event.headers.Authorization || '';
    if (!header.startsWith('Bearer ')) throw new ClaimError(401, 'Sign in to manage claims.');
    const { user } = await getAuthedUser(header);
    if (!user) throw new ClaimError(401, 'Sign in again to manage claims.');
    const db = createSupabaseAdmin();
    if (method === 'GET' && action === 'mine') {
      assertEmailVerified(user);
      const claims = await db.from('directory_business_claims').select(claimSelect).eq('claimant_id', user.id)
        .order('created_at', { ascending: false }).limit(100);
      if (claims.error) throw claims.error;
      const { data: profileId, error: profileError } = await db.rpc('following_profile', { owner: user.id });
      if (profileError) throw profileError;
      const membership = profileId
        ? await db.from('directory_memberships').select('plan,paypal_status').eq('owner_profile_id', profileId).maybeSingle()
        : null;
      if (membership?.error) throw membership.error;
      const entitlement = profileId ? await db.rpc('has_directory_powerhouse', { owner_user_id: user.id }) : null;
      // The paid permissions never degrade to a claimed plan name if the
      // entitlement migration is not present (for example a read-only preview).
      if (entitlement?.error && entitlement.error.code !== 'PGRST202') throw entitlement.error;
      return reply(200, { claims: claims.data, membership: membership?.data || { plan: 'free' },
        powerhouse: entitlement?.data === true, billingAvailable: Boolean(paypal && entitlement && !entitlement.error) });
    }

    if (action === 'review') {
      const { data: reviewer, error: roleError } = await db.from('user_roles').select('role')
        .eq('user_id', user.id).eq('role', 'admin').eq('is_active', true).maybeSingle();
      if (roleError) throw roleError;
      if (!reviewer) throw new ClaimError(403, 'Admin access is required to review claims.');
      if (method === 'GET') {
        const page = Number(event.queryStringParameters?.page || '0');
        if (!Number.isInteger(page) || page < 0 || page > 1000) throw new ClaimError(400, 'Invalid review page.');
        const { data, error } = await db.from('directory_business_claims')
          .select(claimSelect + ',contact_email,verification_details').eq('status', 'pending')
          .order('created_at', { ascending: true }).range(page * 20, page * 20 + 20);
        if (error) throw error;
        return reply(200, { claims: data.slice(0, 20), more: data.length > 20 });
      }
    }
    if (method !== 'POST') return reply(405, { error: 'Method not allowed.' });
    assertEmailVerified(user);
    let body: Record<string, unknown>;
    try {
      if (!event.body || event.body.length > 4000) throw new Error();
      body = JSON.parse(event.body);
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error();
    } catch { throw new ClaimError(400, 'Invalid claim request.'); }

    if (action === 'submit') {
      const plan = body.plan;
      const details = typeof body.details === 'string' ? body.details.trim() : '';
      if (!isClaimPlan(plan) || body.authorized !== true || details.length < 12 || details.length > 1500) {
        throw new ClaimError(400, 'Confirm you represent the business and explain how we can verify the claim.');
      }
      const listing = await resolveClaimListing(body);
      const { data, error } = await db.rpc('submit_directory_business_claim', {
        claimant: user.id, email: user.email, external_id: listing.sourceId, market_slug: listing.market,
        snapshot: listing.snapshot, details, selected_plan: plan,
      });
      if (error) throw error;
      const agent = (await resolveLifetimeAffiliate(db, user.id)) || await membershipAgentProfile(db, body.ref, user.id);
      if (agent) {
        const saved = await db.from('directory_business_claims').update({ referrer_profile_id: agent })
          .eq('id', data).eq('claimant_id', user.id).is('referrer_profile_id', null);
        if (saved.error) throw saved.error;
      }
      return reply(201, { id: data });
    }
    if (!isUuid(body.claim)) throw new ClaimError(400, 'Invalid claim.');
    if (action === 'review') {
      const note = typeof body.note === 'string' ? body.note.trim() : '';
      if (typeof body.approve !== 'boolean' || note.length < 12 || note.length > 1500) {
        throw new ClaimError(400, 'Enter a verification or rejection note.');
      }
      const { data, error } = await db.rpc('review_directory_business_claim', {
        claim: body.claim, reviewer: user.id, approve: body.approve, note,
      });
      if (error) throw error;
      return reply(200, { status: data });
    }
    if (action === 'checkout') {
      if (!paypal) throw new ClaimError(503, 'Paid upgrades are not enabled yet. Your free business listing is available.');
      const plan = body.plan;
      if (!isClaimPlan(plan) || plan === 'free') throw new ClaimError(400, 'Choose Growth or Dominance.');
      const { data: result, error } = await db.from('directory_business_claims')
        .select('referrer_profile_id,business:directory_crm_businesses(owner_profile_id)').eq('id', body.claim)
        .eq('claimant_id', user.id).eq('status', 'approved').maybeSingle();
      if (error) throw error;
      const owner = (result?.business as unknown as { owner_profile_id?: string } | null)?.owner_profile_id;
      if (!isUuid(owner)) throw new ClaimError(409, 'Your business claim must be approved before you upgrade.');
      const accessCheck = await db.rpc('has_directory_powerhouse', { owner_user_id: user.id });
      if (accessCheck.error) throw new ClaimError(503, 'Paid tools are not ready. No payment was started.');
      if (accessCheck.data === true) throw new ClaimError(409, 'Your directory subscription is already active.');
      const { data: reservation, error: reservationError } = await db.rpc('reserve_directory_checkout', { owner, selected_plan: plan });
      if (reservationError) throw reservationError;
      // Save attribution before PayPal can deliver the first sale, and preserve
      // the original agent when the same checkout is retried.
      const agent = directoryMembershipAgent(await resolveLifetimeAffiliate(db, owner), result?.referrer_profile_id);
      const referral = await db.from('directory_membership_referrals').upsert({
        id: reservation.checkout_id, owner_user_id: user.id, agent_profile_id: agent,
        paypal_plan_id: paypal.plans[plan], price_cents: claimPlans[plan].price * 100,
      }, {onConflict:'id',ignoreDuplicates:true});
      if (referral.error) throw referral.error;
      const request = await directoryPayPalApi(paypal);
      const existing = reservation.paypal_subscription_id;
      if (!existing && Date.now() - Date.parse(reservation.checkout_expires_at) > 0) {
        throw new ClaimError(409, 'Your last PayPal checkout needs review. Contact Beezio support before trying again.');
      }
      const subscription = isPayPalSubscription(existing)
        ? await request('billing/subscriptions/' + existing)
        : await createDirectorySubscription(request, paypal, reservation, body.claim);
      if (!isPayPalSubscription(subscription.id) || (existing && subscription.id !== existing)) {
        throw new ClaimError(502, 'PayPal did not return a subscription. Try again shortly.');
      }
      const { data: saved, error: saveError } = await db.from('directory_memberships')
        .update({ paypal_subscription_id: subscription.id }).eq('owner_profile_id', owner)
        .eq('checkout_id', reservation.checkout_id)
        .or(`paypal_subscription_id.is.null,paypal_subscription_id.eq.${subscription.id}`)
        .select('owner_profile_id').maybeSingle();
      if (saveError) throw saveError;
      if (!saved) throw new ClaimError(409, 'Refresh your claim status before trying again.');
      const url = approvalUrl(subscription, paypal);
      return reply(200, { url, plan: claimPlans[plan].name });
    }
    return reply(404, { error: 'Unknown action.' });
  } catch (error) {
    return safeError(error);
  }
};
