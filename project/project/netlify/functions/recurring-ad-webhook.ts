import type { Handler } from '@netlify/functions';
import { directoryPayPalApi, isPayPalSubscription, verifyDirectoryPayPalEvent } from './_lib/directoryPayPal';
import { isUuid } from './_lib/directoryClaims';
import { reply } from './_lib/following';
import { moneyCents, originalAdSaleId, recurringAdsConfig } from './_lib/recurringAds';
import { createSupabaseAdmin } from './_lib/supabase';

export const handler: Handler = async event => {
  if (event.httpMethod !== 'POST') return reply(405,{});
  const config = recurringAdsConfig();
  if (!config) return reply(503,{});
  const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : event.body || '';
  if (raw.length > 65536) return reply(413,{});
  let hook;
  try { hook = JSON.parse(raw); } catch { return reply(400,{}); }
  const kind = String(hook?.event_type || '');
  if (!/^BILLING\.SUBSCRIPTION\.|^PAYMENT\.SALE\.(COMPLETED|REFUNDED|REVERSED)$|^CUSTOMER\.DISPUTE\./.test(kind)) {
    return reply(200,{received:true});
  }
  try {
    const request = await directoryPayPalApi(config);
    if (!await verifyDirectoryPayPalEvent(request,config.webhookId,event.headers,hook)) return reply(400,{error:'Invalid PayPal event.'});
    const db = createSupabaseAdmin();
    const resource = hook.resource || {};
    if (kind === 'PAYMENT.SALE.REFUNDED' || kind === 'PAYMENT.SALE.REVERSED' || kind.startsWith('CUSTOMER.DISPUTE.')) {
      const ids = new Set<string>();
      if (kind.startsWith('CUSTOMER.DISPUTE.')) {
        for (const txn of Array.isArray(resource.disputed_transactions) ? resource.disputed_transactions : []) {
          if (/^[A-Z0-9-]{8,80}$/i.test(txn?.seller_transaction_id || '')) ids.add(txn.seller_transaction_id);
        }
      } else {
        const sale = originalAdSaleId(resource) || (kind === 'PAYMENT.SALE.REVERSED' && /^[A-Z0-9-]{8,80}$/i.test(resource.id || '') ? resource.id : null);
        if (!sale) return reply(422,{error:'Cannot identify the original PayPal sale.'});
        ids.add(sale);
      }
      for (const sale of ids) {
        const { error } = await db.rpc('block_recurring_ad_sale',{p_sale:sale});
        if (error) throw error;
      }
      return reply(200,{received:true});
    }

    const subscriptionId = kind === 'PAYMENT.SALE.COMPLETED' ? resource.billing_agreement_id : resource.id;
    if (!isPayPalSubscription(subscriptionId)) return reply(200,{received:true});
    const sub = await request('billing/subscriptions/' + subscriptionId);
    if (sub.id !== subscriptionId || !isUuid(sub.custom_id)) return reply(200,{received:true});
    const result = await db.from('recurring_ads').select('*').eq('id',sub.custom_id).eq('paypal_plan_id',sub.plan_id).maybeSingle();
    if (result.error) throw result.error;
    const row = result.data;
    if (!row) return reply(200,{received:true});
    if (!/^(ACTIVE|APPROVAL_PENDING|APPROVED|SUSPENDED|CANCELLED|EXPIRED)$/.test(sub.status) ||
        !Number.isFinite(Date.parse(sub.status_update_time))) return reply(422,{error:'Invalid PayPal subscription state.'});
    const bound = await db.from('recurring_ads').update({ paypal_subscription_id:subscriptionId })
      .eq('id',row.id).or(`paypal_subscription_id.is.null,paypal_subscription_id.eq.${subscriptionId}`).select('id').maybeSingle();
    if (bound.error || !bound.data) throw bound.error || new Error('Subscription ID changed');
    const update = await db.from('recurring_ads').update({
      status:sub.status,status_at:sub.status_update_time,
    }).eq('id',row.id).or(`status_at.is.null,status_at.lte.${new Date(sub.status_update_time).toISOString()}`);
    if (update.error) throw update.error;
    if (kind === 'PAYMENT.SALE.COMPLETED') {
      const amount = moneyCents(resource.amount?.currency,resource.amount?.total);
      if (amount !== row.price_cents || !/^[A-Z0-9-]{8,80}$/i.test(resource.id || '') ||
          !Number.isFinite(Date.parse(resource.create_time)) ||
          Number(resource.amount?.details?.tax ?? 0) !== 0) {
        return reply(422,{error:'Recurring payment did not match the approved price.'});
      }
      const { error } = await db.rpc('record_recurring_ad_sale',{
        p_ad:row.id,p_sale:resource.id,p_gross:amount,p_charged_at:resource.create_time,
      });
      if (error) throw error;
    }
    return reply(200,{received:true});
  } catch {
    return reply(502,{error:'Retry the advertising subscription event.'});
  }
};
