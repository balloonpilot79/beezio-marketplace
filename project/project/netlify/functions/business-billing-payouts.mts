import type { Config } from '@netlify/functions';
import { createSupabaseAdmin } from './_lib/supabase';
import { b2bPayPal, payPalBusinessConfig, uuid } from './_lib/business-billing-paypal';

function validBatchId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z0-9-]{8,80}$/i.test(value);
}

export default async function businessBillingPayouts(request: Request) {
  if (process.env.PAYPAL_B2B_PAYOUTS_ENABLED !== 'true' || process.env.PAYOUTS_PAUSED === 'true')
    return new Response(null,{status:204});
  const { next_run: nextRun } = await request.json().catch(() => ({}));
  if (typeof nextRun !== 'string' || !Number.isFinite(Date.parse(nextRun)))
    return new Response('Scheduled only',{status:405});
  const target = process.env.PAYPAL_B2B_MODE === 'sandbox' ? process.env.PAYPAL_B2B_SANDBOX_RETURN_ORIGIN : 'https://beezio.co';
  const config = await payPalBusinessConfig(target || '', true);
  const paypal = await b2bPayPal(config);
  const db = createSupabaseAdmin();
  const set = async (id: string,status: 'paid'|'submitted'|'review',batch?: string) => {
    const result = await db.rpc('b2b_set_payout_status',{p_id:id,p_status:status,p_batch:batch || null});
    if (result.error) throw new Error('Commission payout state could not be saved.');
  };
  const queue = await db.rpc('b2b_payout_queue');
  if (queue.error) throw new Error('Commission reconciliation unavailable.');
  for (const attempt of queue.data || []) {
    const id = attempt.ledger_id;
    if (!uuid.test(id) || !validBatchId(attempt.provider_batch_id)) continue;
    let details;
    try { details = await paypal('payments/payouts/' + attempt.provider_batch_id); } catch { continue; }
    const item = details.items?.[0];
    const input = item?.payout_item;
    if (details.items?.length !== 1 || input?.sender_item_id !== id ||
      input?.amount?.currency !== 'USD' || Math.round(Number(input.amount.value) * 100) !== attempt.amount_cents) {
      // Batch can still be pending with no items; only review reported items that don't match.
      if (details.items?.length) await set(id,'review',attempt.provider_batch_id);
      continue;
    }
    if (item.transaction_status === 'SUCCESS') await set(id,'paid',attempt.provider_batch_id);
    else if (['FAILED','RETURNED','REFUNDED','BLOCKED','DENIED','REVERSED','CANCELED'].includes(item.transaction_status))
      await set(id,'review',attempt.provider_batch_id);
  }
  const reserved = await db.rpc('b2b_reserve_commission_payout');
  if (reserved.error) throw new Error('Commission payout reservation unavailable.');
  const credit = reserved.data?.[0];
  if (!credit) return new Response(null,{status:204});
  const id = credit.ledger_id;
  if (!uuid.test(id) || !Number.isSafeInteger(credit.amount_cents) || credit.amount_cents <= 0 ||
    typeof credit.recipient !== 'string' || !/^[A-Za-z0-9._+%-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(credit.recipient))
    throw new Error('Reserved payout did not pass verification.');
  const current = await db.rpc('b2b_payout_can_send',{p_id:id});
  if (current.error || current.data !== true) return new Response(null,{status:204});
  let batch: string | undefined;
  try {
    const submitted = await paypal('payments/payouts',{
      sender_batch_header:{sender_batch_id:'BZO-B2B-'+id,email_subject:'Your Beezio business referral commission'},
      items:[{recipient_type:'EMAIL',recipient_wallet:'PAYPAL',receiver:credit.recipient,
        sender_item_id:id,amount:{currency:'USD',value:(credit.amount_cents/100).toFixed(2)}}],
    },id);
    if (!validBatchId(submitted.batch_header?.payout_batch_id)) throw new Error();
    batch = submitted.batch_header.payout_batch_id;
    await set(id,'submitted',batch);
  } catch {
    await set(id,'review',batch);
    throw new Error('Business commission payout needs reconciliation; it will not be resent.');
  }
  return new Response(null,{status:204});
}

export const config: Config = { schedule:'43 * * * *' };
