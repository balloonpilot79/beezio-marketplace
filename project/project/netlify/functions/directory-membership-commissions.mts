import type { Config } from '@netlify/functions';
import { directoryPayPalApi, directoryPayPalPayoutConfig } from './_lib/directoryPayPal';
import { createSupabaseAdmin } from './_lib/supabase';

export default async function directoryMembershipCommissions() {
  const config = directoryPayPalPayoutConfig();
  if (!config || process.env.PAYPAL_DIRECTORY_COMMISSION_PAYOUTS_ENABLED !== 'true' || process.env.PAYOUTS_PAUSED === 'true') return new Response(null,{status:204});
  const db = createSupabaseAdmin();
  const request = await directoryPayPalApi(config);
  // A crash after reserving or sending is ambiguous. Never resend that credit automatically.
  const stale = await db.from('directory_membership_payments').update({payout_status:'review'})
    .eq('payout_status','submitting').lt('reserved_at',new Date(Date.now()-20*60*1000).toISOString());
  if (stale.error) throw stale.error;
  const pending = await db.from('directory_membership_payments').select('id,payout_batch_id')
    .eq('payout_status','submitted').order('reserved_at').limit(15);
  if (pending.error) throw pending.error;
  for (const payment of pending.data || []) {
    const batch = await request('payments/payouts/' + encodeURIComponent(payment.payout_batch_id));
    const status = batch.items?.[0]?.transaction_status;
    const paid = status === 'SUCCESS';
    const needsReview = ['FAILED','RETURNED','REFUNDED','BLOCKED','DENIED','REVERSED','CANCELED'].includes(status);
    if (paid || needsReview) {
      const update = await db.from('directory_membership_payments').update({payout_status:paid?'paid':'review'})
        .eq('id',payment.id).eq('payout_status','submitted').is('blocked_at',null);
      if (update.error) throw update.error;
    } else {
      const update = await db.from('directory_membership_payments').update({reserved_at:new Date().toISOString()})
        .eq('id',payment.id).eq('payout_status','submitted');
      if (update.error) throw update.error;
    }
  }
  const reserved = await db.rpc('reserve_directory_membership_commission');
  if (reserved.error) throw reserved.error;
  const credit = reserved.data?.[0];
  if (!credit) return new Response(null,{status:204});
  const current = await db.from('directory_membership_payments').select('id').eq('id',credit.payment_id)
    .eq('payout_status','submitting').is('blocked_at',null).maybeSingle();
  if (current.error) throw current.error;
  if (!current.data) return new Response(null,{status:204});
  try {
    const result = await request('payments/payouts',{
      sender_batch_header:{sender_batch_id:'BZO-MEMBER-'+credit.payment_id,email_subject:'Your Beezio membership commission'},
      items:[{recipient_type:'EMAIL',recipient_wallet:'PAYPAL',receiver:credit.recipient,
        sender_item_id:credit.payment_id,amount:{currency:'USD',value:(credit.amount_cents/100).toFixed(2)}}],
    },credit.payment_id);
    const batchId = result.batch_header?.payout_batch_id;
    if (!/^[A-Z0-9-]{8,80}$/i.test(batchId || '')) throw new Error('Missing PayPal payout batch');
    const saved = await db.from('directory_membership_payments').update({payout_status:'submitted',payout_batch_id:batchId})
      .eq('id',credit.payment_id).eq('payout_status','submitting').is('blocked_at',null).select('id').maybeSingle();
    if (saved.error) throw saved.error;
    if (!saved.data) {
      const reviewed = await db.from('directory_membership_payments').update({payout_batch_id:batchId})
        .eq('id',credit.payment_id).eq('payout_status','review');
      if (reviewed.error) throw reviewed.error;
    }
  } catch {
    const saved = await db.from('directory_membership_payments').update({payout_status:'review'})
      .eq('id',credit.payment_id).eq('payout_status','submitting');
    if (saved.error) throw saved.error;
    throw new Error('Directory membership payout requires reconciliation: ' + credit.payment_id);
  }
  return new Response(null,{status:204});
}

export const config: Config = { schedule:'33 * * * *' };
