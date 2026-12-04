import type { Handler } from '@netlify/functions';
import { claimPlans, isClaimPlan } from '../../shared/directoryClaim';
import { assertEmailVerified, getAuthedUser } from './_lib/auth';
import { ClaimError, claimSelect, isUuid, resolveClaimListing, text } from './_lib/directoryClaims';
import { directoryCheckout, stripeDirectoryConfig, stripeDirectoryRequest } from './_lib/directoryStripe';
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
  const stripe = stripeDirectoryConfig();
  try {
    if (method === 'GET' && action === 'listing') {
      const listing = await resolveClaimListing(event.queryStringParameters || {});
      return reply(200, { listing: listing.snapshot, billingAvailable: Boolean(stripe) });
    }
    const header = event.headers.authorization || event.headers.Authorization || '';
    if (!header.startsWith('Bearer ')) throw new ClaimError(401, 'Sign in to manage claims.');
    const { user } = await getAuthedUser(header);
    if (!user) throw new ClaimError(401, 'Sign in again to manage claims.');
    const db = createSupabaseAdmin();
    if (method === 'GET' && action === 'mine') {
      const claims = await db.from('directory_business_claims').select(claimSelect).eq('claimant_id', user.id)
        .order('created_at', { ascending: false }).limit(100);
      if (claims.error) throw claims.error;
      const { data: profileId, error: profileError } = await db.rpc('following_profile', { owner: user.id });
      if (profileError) throw profileError;
      const membership = profileId
        ? await db.from('directory_memberships').select('plan,stripe_status').eq('owner_profile_id', profileId).maybeSingle()
        : null;
      if (membership?.error) throw membership.error;
      return reply(200, { claims: claims.data, membership: membership?.data || { plan: 'free' }, billingAvailable: Boolean(stripe) });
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
      if (!stripe) throw new ClaimError(503, 'Paid upgrades are not enabled yet. Your free business listing is available.');
      const plan = body.plan;
      if (!isClaimPlan(plan) || plan === 'free') throw new ClaimError(400, 'Choose Growth or Dominance.');
      const { data: result, error } = await db.from('directory_business_claims')
        .select('business:directory_crm_businesses(owner_profile_id)').eq('id', body.claim)
        .eq('claimant_id', user.id).eq('status', 'approved').maybeSingle();
      if (error) throw error;
      const owner = (result?.business as unknown as { owner_profile_id?: string } | null)?.owner_profile_id;
      if (!isUuid(owner)) throw new ClaimError(409, 'Your business claim must be approved before you upgrade.');
      const { data: reservation, error: reservationError } = await db.rpc('reserve_directory_checkout', { owner, selected_plan: plan });
      if (reservationError) throw reservationError;
      let session;
      if (reservation.stripe_subscription_id) {
        if (!reservation.stripe_customer_id) throw new ClaimError(409, 'Your billing account is still being confirmed.');
        session = await stripeDirectoryRequest(stripe, 'billing_portal/sessions', {
          customer: reservation.stripe_customer_id, return_url: 'https://beezio.co/business/claims',
        });
      } else {
        session = await directoryCheckout(stripe, reservation, body.claim, plan, user.email!);
      }
      const url = text(session?.url, 2048);
      if (!/^https:\/\/(?:checkout|billing)\.stripe\.com\//.test(url)) {
        throw new ClaimError(409, 'Your last Stripe checkout is being confirmed. Refresh this page shortly.');
      }
      return reply(200, { url, plan: claimPlans[plan].name });
    }
    return reply(404, { error: 'Unknown action.' });
  } catch (error) {
    return safeError(error);
  }
};
