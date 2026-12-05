import type { Handler } from '@netlify/functions';
import { isUuid } from './_lib/directoryClaims';
import { directoryPayPalApi, directoryPayPalConfig, isPayPalSubscription, verifyDirectoryPayPalEvent } from './_lib/directoryPayPal';
import { moneyCents, originalMembershipSaleId } from './_lib/directoryMembershipCommissions';
import { reply } from './_lib/following';
import { createSupabaseAdmin } from './_lib/supabase';

const subscriptionEvents = new Set([
  'BILLING.SUBSCRIPTION.ACTIVATED', 'BILLING.SUBSCRIPTION.UPDATED', 'BILLING.SUBSCRIPTION.SUSPENDED',
  'BILLING.SUBSCRIPTION.CANCELLED', 'BILLING.SUBSCRIPTION.EXPIRED',
]);

export const handler: Handler = async event => {
  if (event.httpMethod !== 'POST') return reply(405, {});
  const config = directoryPayPalConfig(event.rawUrl);
  if (!config) return reply(503, {});
  const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body || '';
  if (raw.length > 65536) return reply(413, {});
  let hook;
  try { hook = JSON.parse(raw); } catch { return reply(400, {}); }
  const kind = String(hook?.event_type || '');
  const resource = hook?.resource || {};
  const paidSale = kind === 'PAYMENT.SALE.COMPLETED';
  const cancelledSale = /^PAYMENT\.SALE\.(REFUNDED|REVERSED)$/.test(kind) || kind.startsWith('CUSTOMER.DISPUTE.');
  const subscriptionId = paidSale ? resource.billing_agreement_id : resource.id;
  if (!paidSale && !cancelledSale && !subscriptionEvents.has(kind)) return reply(200, { received: true });
  try {
    const request = await directoryPayPalApi(config);
    if (!await verifyDirectoryPayPalEvent(request, config.webhook, event.headers, hook)) return reply(400, { error: 'Invalid PayPal event.' });
    const db = createSupabaseAdmin();
    if (cancelledSale) {
      const ids = new Set<string>();
      if (kind.startsWith('CUSTOMER.DISPUTE.')) {
        for (const transaction of Array.isArray(resource.disputed_transactions) ? resource.disputed_transactions : []) {
          if (/^[a-z0-9-]{8,80}$/i.test(transaction?.seller_transaction_id || '')) ids.add(transaction.seller_transaction_id);
        }
      } else {
        const original = originalMembershipSaleId(resource) ||
          (kind === 'PAYMENT.SALE.REVERSED' && /^[a-z0-9-]{8,80}$/i.test(resource.id || '') ? resource.id : null);
        if (!original) return reply(422,{error:'Cannot identify the refunded sale.'});
        ids.add(original);
      }
      for (const id of ids) {
        const { error } = await db.rpc('block_directory_membership_sale',{p_sale:id});
        if (error) throw error;
      }
      return reply(200,{received:true});
    }
    if (!isPayPalSubscription(subscriptionId)) return reply(200,{received:true});
    const sub = await request('billing/subscriptions/' + subscriptionId);
    if (sub.id !== subscriptionId || !isUuid(sub.custom_id)) return reply(200, { received: true });
    const plan = sub.plan_id === config.plans.growth ? 'growth' : sub.plan_id === config.plans.dominance ? 'dominance' : null;
    if (!plan || !['ACTIVE', 'APPROVAL_PENDING', 'APPROVED', 'SUSPENDED', 'CANCELLED', 'EXPIRED'].includes(sub.status) ||
        !Number.isFinite(Date.parse(sub.status_update_time))) return reply(200, { received: true });
    const ended = sub.status === 'CANCELLED' || sub.status === 'EXPIRED';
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
    if (paidSale) {
      const { data: contract, error: lookupError } = await db.from('directory_membership_referrals')
        .select('id,price_cents').eq('id',sub.custom_id).eq('paypal_plan_id',sub.plan_id).maybeSingle();
      if (lookupError) throw lookupError;
      if (!contract) return reply(200,{received:true});
      const gross = moneyCents(resource.amount?.currency,resource.amount?.total);
      const tax = moneyCents(resource.amount?.currency,resource.amount?.details?.tax ?? '0');
      if (gross === null || tax === null || gross - tax !== contract.price_cents ||
          !/^[a-z0-9-]{8,80}$/i.test(resource.id || '') || !Number.isFinite(Date.parse(resource.create_time))) {
        return reply(422,{error:'Sale does not match the membership price.'});
      }
      const bound = await db.from('directory_membership_referrals').update({paypal_subscription_id:subscriptionId})
        .eq('id',contract.id).or(`paypal_subscription_id.is.null,paypal_subscription_id.eq.${subscriptionId}`).select('id').maybeSingle();
      if (bound.error || !bound.data) throw bound.error || new Error('PayPal subscription does not match');
      const { error: recordError } = await db.rpc('record_directory_membership_sale',{
        p_checkout:contract.id,p_sale:resource.id,p_gross:gross-tax,p_charged_at:resource.create_time,
      });
      if (recordError) throw recordError;
    }
    return reply(200, { received: true });
  } catch {
    return reply(502, { error: 'Retry PayPal directory event.' });
  }
};
