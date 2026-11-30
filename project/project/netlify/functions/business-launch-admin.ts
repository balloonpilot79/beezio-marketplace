import type { Handler } from '@netlify/functions';
import { requireAdmin } from './_lib/auth';
import { createSupabaseAdmin } from './_lib/supabase';
import { validPremiumSetting, validTicketAuthorization } from '../../shared/businessLaunchControls';

const json = (statusCode: number, payload: unknown) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  body: JSON.stringify(payload),
});

export const handler: Handler = async event => {
  try {
    if (!['GET', 'POST'].includes(event.httpMethod)) return json(405, { error: 'Method not allowed.' });
    const actor = await requireAdmin(event);
    const db = createSupabaseAdmin();

    if (event.httpMethod === 'GET') {
      const [authorizations, premium] = await Promise.all([
        db.from('ticket_seller_authorizations').select('*').order('updated_at', { ascending: false }).limit(250),
        db.from('business_premium_features').select('feature_key,proposed_price_cents,ready_for_launch'),
      ]);
      if (authorizations.error || premium.error) throw new Error('Could not load launch controls.');
      return json(200, { authorizations: authorizations.data, premium: premium.data });
    }

    let body;
    try {
      body = JSON.parse(event.body || '');
    } catch {
      return json(400, { error: 'Invalid request.' });
    }
    const audit = { updated_by: actor.userId, updated_at: new Date().toISOString() };
    if (body?.action === 'setPremium') {
      const { feature_key, proposed_price_cents, ready_for_launch } = body;
      if (!validPremiumSetting({ feature_key, proposed_price_cents, ready_for_launch })) {
        return json(400, { error: 'Enter a valid proposed price before marking the feature ready.' });
      }
      const result = await db.from('business_premium_features').upsert({ feature_key, proposed_price_cents, ready_for_launch, ...audit });
      if (result.error) throw new Error('Could not save the premium feature.');
      return json(200, { ok: true });
    }

    const seller_id = String(body?.seller_id || '').trim();
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(seller_id)) {
      return json(400, { error: 'Enter a valid business profile ID.' });
    }
    if (body?.action === 'revokeAuthorization') {
      const result = await db.from('ticket_seller_authorizations').update({ active: false, ...audit }).eq('seller_id', seller_id);
      if (result.error) throw new Error('Could not revoke authorization.');
      return json(200, { ok: true });
    }
    if (body?.action !== 'approveAuthorization') return json(400, { error: 'Unknown action.' });
    const authorization = {
      seller_id,
      business_name: String(body.business_name || '').trim(),
      authorization_scope: String(body.authorization_scope || '').trim(),
      verification_reference: String(body.verification_reference || '').trim(),
      expires_on: String(body.expires_on || '').trim(),
      active: true,
    };
    if (!validTicketAuthorization(authorization, audit.updated_at.slice(0, 10))) {
      return json(400, { error: 'Enter the verified business, its authorization scope and reference, and an expiration date.' });
    }
    const [profile, store] = await Promise.all([
      db.from('profiles').select('id,role,primary_role').eq('id', seller_id).maybeSingle(),
      db.from('store_settings').select('seller_id').eq('seller_id', seller_id).maybeSingle(),
    ]);
    if (profile.error || store.error) throw new Error('Could not verify the business profile.');
    if (!profile.data || !store.data) return json(400, { error: 'The business needs a Beezio seller storefront before review.' });
    const result = await db.from('ticket_seller_authorizations').upsert({ ...authorization, ...audit });
    if (result.error) throw new Error('Could not save the ticket authorization.');
    return json(200, { ok: true });
  } catch (error) {
    const failure = error as Error & { statusCode?: number };
    return json(failure.statusCode || 500, { error: failure.statusCode ? failure.message : 'Could not update launch controls.' });
  }
};
