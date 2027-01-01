import { describe, expect, it } from 'vitest';
import { reviewV3ReferralFunding } from './referralFundingReadiness';
describe('prospective marketplace referral funding', () => {
  const base = { eligiblePaidPurchase:true, buyerReferrerId:'shopper-ref', sellerReferrerId:'merchant-ref' };
  it('does not treat signup, click, lead or failed payment as paid commerce', () => {
    expect(reviewV3ReferralFunding({ ...base, eligiblePaidPurchase:false, feeCents:300, uncoveredCostCents:0 }))
      .toMatchObject({ rewardCents:0, remainingBeforeCostsCents:0, disposition:'no-qualifying-payment', activationAllowed:false });
  });
  it('reports historical V3 amounts, without changing the ledger', () => {
    expect(reviewV3ReferralFunding({ ...base, feeCents:300, uncoveredCostCents:null }))
      .toMatchObject({ rewardCents:150, remainingBeforeCostsCents:150, afterCostsCents:null, disposition:'cost-evidence-missing', activationAllowed:false });
  });
  it('blocks claim that the waived fee funds its historical referral obligation', () => {
    expect(reviewV3ReferralFunding({ ...base, feeCents:0, uncoveredCostCents:0 }))
      .toMatchObject({ rewardCents:150, remainingBeforeCostsCents:-150, disposition:'requires-approved-subsidy', activationAllowed:false });
  });
  it('reports confirmed cost scenarios without authorizing payments', () => {
    expect(reviewV3ReferralFunding({ ...base, feeCents:300, uncoveredCostCents:60 }))
      .toMatchObject({ afterCostsCents:90, disposition:'positive-scenario-review-only', activationAllowed:false });
    expect(reviewV3ReferralFunding({ ...base, feeCents:300, uncoveredCostCents:151 }))
      .toMatchObject({ afterCostsCents:-1, disposition:'no-positive-contribution', activationAllowed:false });
    expect(() => reviewV3ReferralFunding({ ...base, feeCents:300, uncoveredCostCents:-1 })).toThrow();
  });
});
