import { allocateMarketplacePurchaseReferrals, marketplacePlatformFeeCents } from './marketplaceOrderV3';

/** Prospective V3 economics check for release review, not a quote, payout or
 * retroactive policy change. A waiver must never silently be represented as
 * self-funded; a separately approved subsidy would require its own budget.
 * Do not use a passing result as authorization to enable payments. */
export function reviewV3ReferralFunding(input: {
  eligiblePaidPurchase: boolean;
  feeCents: number;
  buyerReferrerId?: string | null;
  sellerReferrerId?: string | null;
  // Known incremental cost not already covered by a separately reconciled
  // processing allowance. Set null if cost evidence is missing.
  uncoveredCostCents: number | null;
}) {
  const platformFeeCents = marketplacePlatformFeeCents(input.feeCents);
  if (input.uncoveredCostCents !== null && (!Number.isSafeInteger(input.uncoveredCostCents) || input.uncoveredCostCents < 0)) {
    throw new RangeError('Invalid uncovered cost');
  }
  const result = allocateMarketplacePurchaseReferrals({ ...input, platformFeeCents });
  const rewardCents = result.buyerReferrerCents + result.sellerReferrerCents;
  const remainingBeforeCostsCents = result.platformRetainedBeforeCostsCents;
  const afterCostsCents = input.uncoveredCostCents === null ? null : remainingBeforeCostsCents - input.uncoveredCostCents;
  const disposition = !input.eligiblePaidPurchase ? 'no-qualifying-payment' :
    remainingBeforeCostsCents < 0 ? 'requires-approved-subsidy' :
    input.uncoveredCostCents === null ? 'cost-evidence-missing' :
    Number(afterCostsCents) <= 0 ? 'no-positive-contribution' : 'positive-scenario-review-only';
  return { platformFeeCents, rewardCents, remainingBeforeCostsCents, afterCostsCents, disposition, activationAllowed: false as const };
}
