import type { Handler } from '@netlify/functions';
import { assertEmailVerified, getAuthedUser } from './_lib/auth';
import { reviewOneTimeCampaign, type CampaignReviewRequest } from './_lib/ad-campaign-review';
import { json, parseJson } from './_lib/http';
import { createSupabaseAdmin } from './_lib/supabase';
const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const reply = (status: number, body: object) => json(status, body, { 'Cache-Control': 'private, no-store' });

/**
 * Private proposal-only review. This has no PayPal client, create/capture call,
 * provider token, approval URL, database write or entitlement side effect.
 * Even when the review flag is enabled, payment_available remains false.
 */
export const handler: Handler = async event => {
  if (event.httpMethod !== 'POST') return reply(405, { error: 'Method not allowed' });
  if (process.env.BEEZIO_AD_CAMPAIGN_REVIEW_ENABLED !== 'true') {
    return reply(503, { error: 'Campaign proposal review is not available.', payment_available: false });
  }
  try {
    const header = String(event.headers?.authorization || event.headers?.Authorization || '').trim();
    if (!/^Bearer\s+\S+$/i.test(header)) return reply(401, { error: 'Sign in first.' });
    const auth = await getAuthedUser(header).catch(() => null);
    const user = auth?.user;
    if (auth?.error || !user?.id) return reply(401, { error: 'Sign in again.' });
    assertEmailVerified(user);
    const input = parseJson<CampaignReviewRequest & { action?: unknown; business_id?: unknown }>(event.body);
    if (input?.action !== 'review' || typeof input.business_id !== 'string' || !UUID.test(input.business_id)) {
      return reply(400, { error: 'Choose a verified business and review its proposal. Payment actions are not available.' });
    }

    // Never accept owner/profile, claim status, market, prices, membership,
    // free entitlements or waiver flags from the browser.
    const db = createSupabaseAdmin();
    const profile = await db.from('profiles').select('id,user_id').eq('user_id', user.id).maybeSingle();
    if (profile.error || !profile.data?.id || profile.data.user_id !== user.id) {
      return reply(409, { error: 'Your business account is not verified for campaign review.' });
    }
    const owned = await db.from('directory_crm_businesses').select('id,owner_profile_id,market')
      .eq('id', input.business_id).eq('owner_profile_id', profile.data.id).maybeSingle();
    if (owned.error) throw owned.error;
    if (!owned.data || owned.data.id !== input.business_id || owned.data.owner_profile_id !== profile.data.id || !owned.data.market) {
      return reply(404, { error: 'Verified business was not found.' });
    }
    const claim = await db.from('directory_business_claims').select('id,business_id,claimant_id,status')
      .eq('business_id', owned.data.id).eq('claimant_id', user.id).eq('status','approved').maybeSingle();
    if (claim.error) throw claim.error;
    if (!claim.data || claim.data.business_id !== owned.data.id || claim.data.claimant_id !== user.id || claim.data.status !== 'approved') {
      return reply(404, { error: 'Verified business was not found.' });
    }
    const [membership, rates] = await Promise.all([
      db.rpc('has_directory_powerhouse', { owner_user_id: user.id }),
      db.from('business_promotion_rates').select('placement,fees_waived').in('placement', ['daily_deal','featured']),
    ]);
    if (membership.error || rates.error || typeof membership.data !== 'boolean' || !Array.isArray(rates.data)) {
      return reply(409, { error: 'Existing business benefits could not be verified. No campaign may be charged.' });
    }
    const daily = rates.data.filter(row => row.placement === 'daily_deal');
    const featured = rates.data.filter(row => row.placement === 'featured');
    if (daily.length !== 1 || featured.length !== 1 ||
        typeof daily[0].fees_waived !== 'boolean' || typeof featured[0].fees_waived !== 'boolean') {
      return reply(409, { error: 'Existing free-placement settings could not be verified.' });
    }
    const result = reviewOneTimeCampaign({
      ownerUserId: user.id, profileId: profile.data.id, businessId: owned.data.id, market: owned.data.market,
      membership: membership.data, dailyDealWaived: daily[0].fees_waived, featuredWaived: featured[0].fees_waived,
    }, input);
    return reply(200, result);
  } catch (error) {
    if (error instanceof SyntaxError) return reply(400, { error: 'Invalid campaign proposal.' });
    const status = Number((error as { statusCode?: number })?.statusCode || 500);
    // Never echo database identifiers or errors to the client.
    return reply(status, { error: status >= 500 ? 'Campaign review is temporarily unavailable.' : (error as Error).message, payment_available: false });
  }
};
export default handler;
