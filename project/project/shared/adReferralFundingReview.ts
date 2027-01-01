/** Optional advertising referral economic review ONLY, never payout or rate
 * activation. Use server-verified immutable attribution and cleared NET fee
 * evidence, not quote total, clicks, signup, tax or provider attempt.
 * Existing membership/ad contracts and earned amounts are not interpreted here. */
type Settlement='unpaid'|'pending'|'declined'|'cancelled'|'disputed'|'refunded'|'reversed'|'cleared';
type Attribution='none'|'valid-frozen'|'invalid-or-ambiguous';
export function reviewOptionalAdReferralFunding(input:{
 settlement:Settlement; attribution:Attribution; netFeeCents:number;
 /** An explicitly modeled PROPOSAL, not approved/active program terms. */
 proposedRateBasisPoints:number|null;
 /** Evidence of existing recorded event; future durable ledger must enforce this. */
 duplicateEvent:boolean;
}){
 const {settlement,attribution,netFeeCents,proposedRateBasisPoints,duplicateEvent}=input;
 if(!Number.isSafeInteger(netFeeCents)||netFeeCents<0)throw new RangeError('Invalid net cleared fee');
 if(proposedRateBasisPoints!==null&&(!Number.isSafeInteger(proposedRateBasisPoints)||proposedRateBasisPoints<0||proposedRateBasisPoints>10000))
  throw new RangeError('Invalid proposed referral percentage');
 const cleared=settlement==='cleared';
 const recognizedFeeCents=cleared&&!duplicateEvent?netFeeCents:0;
 const proposalCents=cleared&&!duplicateEvent&&attribution==='valid-frozen'&&proposedRateBasisPoints!==null
  ? Number(BigInt(recognizedFeeCents)*BigInt(proposedRateBasisPoints)/10000n):0;
 return {
  recognizedFeeCents, illustrativeRewardCents:proposalCents, illustrativeResidualCents:recognizedFeeCents-proposalCents,
  // No selected rate or activation. No payable reward even for an illustrative valid case.
  rewardPayableCents:0 as const, activationAllowed:false as const,
  disposition:duplicateEvent?'already-recorded':!cleared?'no-cleared-eligible-fee':
   attribution!=='valid-frozen'?'no-valid-referral':proposedRateBasisPoints===null?'rate-not-approved':'proposal-only',
 };
}
