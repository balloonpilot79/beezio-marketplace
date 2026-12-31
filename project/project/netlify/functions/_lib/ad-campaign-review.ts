import { createHash } from 'node:crypto';
import { launchPromotionRates } from '../../../src/utils/approvedLaunchRates';

const PACKAGE = launchPromotionRates.find(rate => rate.key === 'monthly_business_plan')!;
const DAY = 86_400_000;
const Q1_START = Date.parse('2026-12-31T00:00:00Z');
const Q1_END = Date.parse('2027-04-02T00:00:00Z');
// Deliberately conservative around timezone boundaries until the free-grant
// calendar/time-zone policy and consumption ledger are deployed and verified.
const REVIEW_VERSION = 'ad-package-proposal-2026-12-23-v1';
export type CampaignReviewScope = {
  ownerUserId: string; profileId: string; businessId: string; market: string;
  membership: boolean; dailyDealWaived: boolean; featuredWaived: boolean;
};
export type CampaignReviewRequest = {
  start?: unknown; dealDays?: unknown; expectedCents?: unknown;
  recurring?: unknown; consent?: unknown; reviewDigest?: unknown;
};

function invalid(message: string, statusCode = 400): never {
  throw Object.assign(new Error(message), { statusCode });
}
function canonicalStart(value: unknown, now: number) {
  // Unambiguous instant: do not silently interpret browser-local time or DST.
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00\.000Z$/.test(value)) {
    invalid('Choose a UTC start time including the date and time.');
  }
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString() !== value ||
      timestamp < now + 30 * 60_000 || timestamp > now + 180 * DAY) {
    invalid('Choose a start between 30 minutes and 180 days from now.');
  }
  return timestamp;
}
const iso = (value: number) => new Date(value).toISOString();

export function reviewOneTimeCampaign(scope: CampaignReviewScope, input: CampaignReviewRequest, now = Date.now()) {
  if (!scope.ownerUserId || !scope.profileId || !scope.businessId || !scope.market ||
      typeof scope.membership !== 'boolean' || typeof scope.dailyDealWaived !== 'boolean' ||
      typeof scope.featuredWaived !== 'boolean') {
    invalid('Business or free-benefit eligibility is not verified.', 409);
  }
  if (input.recurring !== false) invalid('This proposal is one 30-day campaign only, never recurring billing.');
  if (input.expectedCents !== PACKAGE.cents) invalid('The proposal amount changed. Review the exact $49 total again.', 409);
  const start = canonicalStart(input.start, now);
  const days = input.dealDays;
  if (!Array.isArray(days) || days.length !== 4 || !days.every(x => Number.isInteger(x) && x >= 0 && x < PACKAGE.days) ||
      new Set(days).size !== days.length) invalid('Choose exactly four distinct Daily Deal days within the 30-day campaign.');
  const end = start + PACKAGE.days * DAY;
  const windows = [
    { placement: 'featured', starts_at: iso(start), ends_at: iso(end) },
    ...[...days].sort((a, b) => a - b).map(d => ({
      placement: 'daily_deal', starts_at: iso(start + d * DAY), ends_at: iso(start + (d + 1) * DAY),
    })),
  ];
  const blockers = [
    // This is never a payment authorization; old fixed-rate schema has no
    // multi-placement campaign and existing Featured remains a membership benefit.
    'PACKAGE_CAPTURE_NOT_IMPLEMENTED',
    'FEATURED_MEMBERSHIP_POLICY_CONFLICT',
  ];
  if (start < Q1_END && end > Q1_START) blockers.push('Q1_FREE_ENTITLEMENTS_MUST_BE_HONORED');
  if (scope.membership) blockers.push('FEATURED_ALREADY_INCLUDED_WITH_MEMBERSHIP');
  if (scope.dailyDealWaived || scope.featuredWaived) blockers.push('EXISTING_FREE_PLACEMENT_WAIVER');
  const review = {
    version: REVIEW_VERSION,
    business_id: scope.businessId, market: scope.market,
    currency: 'USD', proposed_cents: PACKAGE.cents, term_days: PACKAGE.days,
    recurring: false, renews: false, free_store_unaffected: true, windows,
    blockers, payment_authorized: false, payment_available: false,
  };
  // Digest binds the exact proposal, authenticated account and current
  // eligibility blockers. It is a review checksum, NOT a payment token.
  const reviewDigest = createHash('sha256').update(JSON.stringify({
    owner: scope.ownerUserId, profile: scope.profileId,
    membership: scope.membership, dailyDealWaived: scope.dailyDealWaived, featuredWaived: scope.featuredWaived,
    ...review,
  })).digest('hex');
  if (input.consent === true && input.reviewDigest !== reviewDigest) {
    invalid('Campaign or existing benefits changed. Review the exact proposal again.', 409);
  }
  return { ...review, review_digest: reviewDigest, review_confirmed: input.consent === true };
}
