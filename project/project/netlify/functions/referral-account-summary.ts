import type { Handler } from '@netlify/functions';
import { assertEmailVerified, getAuthedUser } from './_lib/auth';
import { createSupabaseAdmin } from './_lib/supabase';
import { readAccountingPages } from './_lib/accounting-pagination';
import { buildReferralAccountSummary, type ReferralAssignment, type ReferralSnapshot, type ReferralOrderState } from '../../shared/referralAccountSummary';

const json = (statusCode: number, value: unknown) => ({
  statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(value),
});

/** Read-only account view for the free host. Never accepts a profile, payee,
 * amount, order or referral identity from the caller. No payment operations. */
export const handler: Handler = async event => {
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed' });
  const authorization = String(event.headers.authorization || event.headers.Authorization || '').trim();
  if (!/^Bearer\s+\S+$/i.test(authorization)) return json(401, { error: 'Sign in to view your referral account.' });
  if (Object.keys(event.queryStringParameters || {}).length) return json(400, { error: 'Unexpected query parameters' });
  try {
    const { user } = await getAuthedUser(authorization);
    if (!user?.id) return json(401, { error: 'Sign in to view your referral account.' });
    assertEmailVerified(user);
    const db = createSupabaseAdmin();
    // Only profiles whose verified user_id equals the JWT owner. No guessing
    // legacy identities and no user-editable metadata or automatic profile write.
    const { data: profiles, error } = await db.from('profiles').select('id,user_id').eq('user_id', user.id).limit(2);
    if (error || !Array.isArray(profiles) || profiles.length !== 1 || profiles[0].user_id !== user.id || !profiles[0].id) {
      return json(409, { error: 'Your referral profile needs review. No balance is shown.' });
    }
    const profileId = String(profiles[0].id);
    const ownerIds = [...new Set([user.id, profileId])];
    const [assignments, snapshots] = await Promise.all([
      readAccountingPages<ReferralAssignment>((from, to) => db.from('influencer_referrals').select('id,recruited_profile_id,recruited_role')
        .eq('influencer_profile_id', profileId).order('id').range(from, to)),
      readAccountingPages<ReferralSnapshot>((from, to) => db.from('payout_snapshots').select('id,order_id,status,amount,created_at,hold_release_at,paid_at')
        .in('payee_user_id', ownerIds).eq('payee_role', 'INFLUENCER').order('id').range(from, to)),
    ]);
    const orderIds = [...new Set(snapshots.map(row => row.order_id).filter((id): id is string => Boolean(id)))];
    const orders: ReferralOrderState[] = [];
    for (let offset = 0; offset < orderIds.length; offset += 100) {
      orders.push(...await readAccountingPages<ReferralOrderState>((from, to) => db.from('orders')
        .select('id,status,payment_status,dispute_status,provider_capture_id,paid_at').in('id', orderIds.slice(offset, offset + 100)).order('id').range(from, to)));
    }
    return json(200, buildReferralAccountSummary(assignments, snapshots, orders));
  } catch (error) {
    // Don't disclose internal database schema, bearer token or personal data.
    return json((error as { statusCode?: number })?.statusCode === 403 ? 403 : 503,
      { error: 'Your referral account is unavailable. No balance is shown.' });
  }
};
