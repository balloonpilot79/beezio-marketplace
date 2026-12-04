import type { Handler } from '@netlify/functions';
import { isUuid } from './_lib/directoryClaims';
import { directoryPayPalApi, directoryPayPalConfig, isPayPalSubscription, verifyDirectoryPayPalEvent } from './_lib/directoryPayPal';
import { reply } from './_lib/following';
import { createSupabaseAdmin } from './_lib/supabase';

const subscriptionEvents = new Set([
  'BILLING.SUBSCRIPTION.ACTIVATED', 'BILLING.SUBSCRIPTION.UPDATED', 'BILLING.SUBSCRIPTION.SUSPENDED',
  'BILLING.SUBSCRIPTION.CANCELLED', 'BILLING.SUBSCRIPTION.EXPIRED',
]);

export const handler: Handler = async event => {
  if (event.httpMethod !== 'POST') return reply(405, {});
  const config = directoryPayPalConfig();
  if (!config) return reply(503, {});
  const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body || '';
  if (raw.length > 65536) return reply(413, {});
  let hook;
  try { hook = JSON.parse(raw); } catch { return reply(400, {}); }
  const subscriptionId = hook?.resource?.id;
  if (!subscriptionEvents.has(hook?.event_type) || !isPayPalSubscription(subscriptionId)) return reply(200, { received: true });
  try {
    const request = await directoryPayPalApi(config);
    if (!await verifyDirectoryPayPalEvent(request, config.webhook, event.headers, hook)) return reply(400, { error: 'Invalid PayPal event.' });
    const sub = await request('billing/subscriptions/' + subscriptionId);
    if (sub.id !== subscriptionId || !isUuid(sub.custom_id)) return reply(200, { received: true });
    const plan = sub.plan_id === config.plans.growth ? 'growth' : sub.plan_id === config.plans.dominance ? 'dominance' : null;
    if (!plan || !['ACTIVE', 'APPROVAL_PENDING', 'APPROVED', 'SUSPENDED', 'CANCELLED', 'EXPIRED'].includes(sub.status) ||
        !Number.isFinite(Date.parse(sub.status_update_time))) return reply(200, { received: true });
    const ended = sub.status === 'CANCELLED' || sub.status === 'EXPIRED';
    const db = createSupabaseAdmin();
    const { error } = await db.from('directory_memberships').update({
      paypal_subscription_id: ended ? null : subscriptionId,
      paypal_status: sub.status,
      paypal_status_at: sub.status_update_time,
      plan: sub.status === 'ACTIVE' ? plan : 'free',
      updated_at: new Date().toISOString(),
      ...(ended ? { checkout_id: null, checkout_plan: null } : {}),
    }).eq('checkout_id', sub.custom_id).eq('checkout_plan', plan)
      .or(`paypal_subscription_id.is.null,paypal_subscription_id.eq.${subscriptionId}`)
      .or(`paypal_status_at.is.null,paypal_status_at.lte.${new Date(sub.status_update_time).toISOString()}`);
    if (error) throw error;
    return reply(200, { received: true });
  } catch {
    return reply(502, { error: 'Retry PayPal directory event.' });
  }
};
