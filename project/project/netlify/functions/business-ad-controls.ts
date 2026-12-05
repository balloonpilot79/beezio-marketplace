import type { Handler } from '@netlify/functions';
import { assertEmailVerified, extractAuthHeader, getAuthedUser, requireAdmin } from './_lib/auth';
import { json, parseJson } from './_lib/http';
import { createSupabaseAdmin } from './_lib/supabase';

export const handler: Handler = async event => {
  if (!['GET', 'POST'].includes(event.httpMethod)) return json(405, { error: 'Method not allowed' });
  try {
    const { userId } = await requireAdmin(event);
    const db = createSupabaseAdmin();
    if (event.httpMethod === 'POST') {
      const { user } = await getAuthedUser(extractAuthHeader(event));
      if (!user || user.id !== userId) return json(401, { error: 'Sign in to change advertising settings.' });
      assertEmailVerified(user);
      const body = parseJson<{ placement?: string; waived?: boolean; authorized?: boolean }>(event.body);
      if (!body || !['daily_deal', 'featured'].includes(body.placement || '') || typeof body.waived !== 'boolean') {
        return json(400, { error: 'Choose a placement and its waiver setting.' });
      }
      if (body.placement === 'featured') {
        return json(409, { error: 'Featured placement is included with qualifying directory membership and has no separate charge.' });
      }
      if (!body.waived && body.authorized !== true) {
        return json(400, { error: 'Confirm that you authorize advertising charges.' });
      }
      const { error } = await db.rpc('set_business_ad_waiver', {
        p_actor: userId, p_placement: body.placement, p_waived: body.waived, p_authorized: body.authorized === true,
      });
      if (error?.code === '42501') return json(403, { error: 'The verified founder admin account must authorize this change.' });
      if (error) throw error;
      return json(200, { fees_waived: body.waived });
    }

    const [rates, founder, ledger] = await Promise.all([
      db.from('business_promotion_rates').select('placement,price_cents,duration_days,fees_waived').order('placement'),
      db.from('business_ad_founder').select('user_id').eq('user_id', userId).maybeSingle(),
      db.from('business_ad_ledger').select('paypal_env,provider_id,entry_type,amount_cents,paypal_fee_cents,net_cents,created_at,business_ad_checkouts(placement)')
        .order('created_at', { ascending: false }).limit(50),
    ]);
    for (const result of [rates, founder, ledger]) if (result.error) throw result.error;
    return json(200, { rates: rates.data, can_change_waivers: Boolean(founder.data), ledger: ledger.data }, {
      'Cache-Control': 'private, no-store',
    });
  } catch (error) {
    if (error instanceof SyntaxError) return json(400, { error: 'Invalid advertising settings request.' });
    const status = Number((error as { statusCode?: number })?.statusCode || 500);
    if (status === 500) console.error('Advertising settings failed', error);
    return json(status, { error: status === 500 ? 'Advertising settings are temporarily unavailable.' : (error as Error).message });
  }
};

export default handler;
