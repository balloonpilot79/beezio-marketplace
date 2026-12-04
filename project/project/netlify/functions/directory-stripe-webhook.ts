import type { Handler } from '@netlify/functions';
import { isUuid } from './_lib/directoryClaims';
import { stripeDirectoryConfig, stripeDirectoryRequest, verifyStripeDirectorySignature } from './_lib/directoryStripe';
import { reply } from './_lib/following';
import { createSupabaseAdmin } from './_lib/supabase';

export const handler: Handler = async event => {
  if (event.httpMethod !== 'POST') return reply(405, {});
  const config = stripeDirectoryConfig();
  if (!config) return reply(503, {});
  const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body || '';
  const signature = event.headers['stripe-signature'] || event.headers['Stripe-Signature'] || '';
  if (!verifyStripeDirectorySignature(raw, signature, config.webhook)) return reply(400, { error: 'Invalid Stripe signature.' });
  try {
    const hook = JSON.parse(raw);
    const object = hook.data?.object;
    const deletion = hook.type === 'customer.subscription.deleted';
    const subscriptionId = hook.type === 'checkout.session.completed' ? object?.subscription
      : ['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'].includes(hook.type)
        ? object?.id : null;
    if (typeof subscriptionId !== 'string' || !/^sub_[A-Za-z0-9]+$/.test(subscriptionId)) return reply(200, { received: true });
    // Retrieve live state on updates so an out-of-order event cannot restore an old tier.
    const sub = deletion ? object : await stripeDirectoryRequest(config, 'subscriptions/' + subscriptionId);
    const owner = sub.metadata?.beezio_directory_owner;
    const checkout = sub.metadata?.beezio_directory_checkout;
    if (!isUuid(owner) || !isUuid(checkout) || typeof sub.customer !== 'string') return reply(200, { received: true });
    const price = sub.items?.data?.length === 1 ? sub.items.data[0]?.price?.id : undefined;
    const plan = price === config.prices.growth ? 'growth' : price === config.prices.dominance ? 'dominance' : 'free';
    const ended = deletion || sub.status === 'canceled' || sub.status === 'incomplete_expired';
    const active = !ended && sub.status === 'active';
    const db = createSupabaseAdmin();
    const { error } = await db.from('directory_memberships').update({
      stripe_customer_id: sub.customer,
      stripe_subscription_id: ended ? null : subscriptionId,
      stripe_status: sub.status,
      plan: active ? plan : 'free',
      updated_at: new Date().toISOString(),
      ...(ended ? { checkout_id: null, checkout_plan: null, checkout_expires_at: null } : {}),
    }).eq('owner_profile_id', owner).eq('checkout_id', checkout)
      .or(`stripe_subscription_id.is.null,stripe_subscription_id.eq.${subscriptionId}`);
    if (error) throw error;
    return reply(200, { received: true });
  } catch {
    return reply(502, { error: 'Retry Stripe directory event.' });
  }
};
