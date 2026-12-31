/** Persisted contradictory or terminal states are never new referral earnings.
 * This does not reverse, erase or recalculate historical payouts. */
export function referralPaymentBlockReason(order:{status?:unknown;payment_status?:unknown;dispute_status?:unknown}){
 const normalized=(v:unknown)=>String(v??'').trim().toLowerCase();
 const states=[normalized(order.status),normalized(order.payment_status)];
 if(states.some(s=>/refund|revers|chargeback/.test(s)))return 'refund-or-reversal' as const;
 if(states.some(s=>/cancel|void/.test(s)))return 'cancel-or-void' as const;
 if(states.some(s=>/declin|fail|denied/.test(s)))return 'declined-or-failed' as const;
 if(states.some(s=>/disput/.test(s))||['open','lost','pending'].includes(normalized(order.dispute_status)))return 'dispute-review' as const;
 return null;
}
