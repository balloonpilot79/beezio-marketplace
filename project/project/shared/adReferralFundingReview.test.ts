import {describe,it,expect} from 'vitest';
import {reviewOptionalAdReferralFunding} from './adReferralFundingReview';
const base={settlement:'cleared' as const,attribution:'valid-frozen' as const,netFeeCents:4000,proposedRateBasisPoints:null,duplicateEvent:false};
describe('optional advertising referral proposal only',()=>{
 it('no partner, invalid partner or ambiguous attribution keeps the actual net fee; no payment is invented',()=>{
  for(const attribution of ['none','invalid-or-ambiguous'] as const)expect(reviewOptionalAdReferralFunding({...base,attribution,proposedRateBasisPoints:1250}))
   .toMatchObject({recognizedFeeCents:4000,illustrativeRewardCents:0,illustrativeResidualCents:4000,rewardPayableCents:0,activationAllowed:false,disposition:'no-valid-referral'});
 });
 it('rate absent and valid referral is not a payable amount',()=>{
  expect(reviewOptionalAdReferralFunding(base)).toMatchObject({illustrativeRewardCents:0,illustrativeResidualCents:4000,rewardPayableCents:0,activationAllowed:false,disposition:'rate-not-approved'});
 });
 it('a proposed rate models residual without approving money or runtime rate',()=>{
  expect(reviewOptionalAdReferralFunding({...base,proposedRateBasisPoints:1250})).toMatchObject({illustrativeRewardCents:500,illustrativeResidualCents:3500,rewardPayableCents:0,activationAllowed:false,disposition:'proposal-only'});
 });
 it('signup/unpaid, declines, cancels, refund/reversal/dispute and duplicates are never new commissions',()=>{
  for(const settlement of ['unpaid','pending','declined','cancelled','disputed','refunded','reversed'] as const)expect(reviewOptionalAdReferralFunding({...base,settlement,proposedRateBasisPoints:1250})).toMatchObject({recognizedFeeCents:0,illustrativeRewardCents:0,rewardPayableCents:0,activationAllowed:false});
  expect(reviewOptionalAdReferralFunding({...base,duplicateEvent:true,proposedRateBasisPoints:1250})).toMatchObject({recognizedFeeCents:0,illustrativeRewardCents:0,rewardPayableCents:0,disposition:'already-recorded'});
 });
 it('validates integer cents and proposal-only rate range; no rounding above collected fee',()=>{
  expect(reviewOptionalAdReferralFunding({...base,netFeeCents:1,proposedRateBasisPoints:5000})).toMatchObject({illustrativeRewardCents:0,illustrativeResidualCents:1});
  expect(()=>reviewOptionalAdReferralFunding({...base,netFeeCents:-1})).toThrow();
  expect(()=>reviewOptionalAdReferralFunding({...base,proposedRateBasisPoints:10001})).toThrow();
 });
});
