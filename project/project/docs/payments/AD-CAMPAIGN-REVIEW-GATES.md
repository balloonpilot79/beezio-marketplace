# Optional business ad campaign: review only, no payment activation

**Do not activate payments, recurring billing, prices, live schema, or provider
accounts from this work.** No store fee; no automatic renewal; no existing
membership, waiver, claim, advertisement, referral contract, or charge changed.

## Existing source baseline

- The Dec. 23 owner-approved **private proposal** in
  `src/utils/approvedLaunchRates.ts` and
  `20261223151500_owner_pricing_drafts.sql` describes **$49 for 30 days
  Featured Business + four single-day Daily Deals**, inclusive of normal
  processing charges, not active pricing. Private pricing drafts are owner
  admin-only and may have changed; a source-seeded proposal is not fresh price
  authorization. Do not make $49 a recurring plan or charge.
- `docs/promotion-and-classified-pricing-proposal.md` also says to keep the
  existing Growth ($29) / Dominance ($99) optional memberships, including
  qualifying Featured rights, and not to reintroduce separate spot charges.
  Resolve this conflict explicitly with the owner; no attempt to bypass
  membership or reduce an existing paid entitlement.
- `business_ad_checkouts` has one placement FK, fixed historical rates
  $2/24h Daily Deal and $5/7d Featured, both originally waived; each window
  receives the same placement. `business_ad_ledger` keys provider event by
  environment/type/ID and stores positive gross, nullable fee and net. Ancient
  paid receipts must never be repriced or moved to the proposed campaign.
- Current SQL explicitly forbids new standalone Featured checkouts; only
  pre-existing eligible legacy in-flight captures may reconcile. Featured
  promotion triggers/public views require verified approved directory claim
  and an active Growth/Dominance PayPal subscription or historical exception.
  Consequently a mixed 30-day feature + 4 deal-day package **cannot be sold**
  through the existing checkout table or billed as a legacy Daily Deal.
- Existing `business-ad-checkout.ts` validates owner and approved quote
  cents, respects rate waiver and environment, reserves capture atomically
  with the SQL RPC, uses stable create/capture request IDs and records matching
  completed capture via a transaction. Refund/reversal RPC records capped
  cumulative adjustment and cancels paid placement on full refund; partial
  refund currently does not cancel. Signed webhook accounting is separate.
  None of those production code paths or payment flags change in this PR.

## Implemented narrow server review

`business-ad-campaign-review.ts` remains unavailable unless the explicit
**server review-only** flag `BEEZIO_AD_CAMPAIGN_REVIEW_ENABLED=true` is set.
This PR does not set that flag or connect the handler to browser or Cloudflare
routes. Even if the review flag is set later, no provider client, charge,
subscription, DB write, payment token, approval URL or placement grant exists.

It requires a verified Bearer-authenticated email, exact `profiles.user_id`
ownership, an exact business owned by that profile and an approved claim for
that user. It obtains the business market and current qualifying membership
and both waiver states from authoritative records, rejects lookup failures,
and never accepts client-supplied entitlement or actor identity. This proposal
is one business in its existing verified primary market, not a nationwide
ad purchase, ad slot booking, or guaranteed placement.

The exact source-seeded proposed amount is 4,900 cents USD, one contiguous
30x24-hour term and four distinct 24-hour days within it. Scheduling uses
explicit UTC instants. The owner must choose no recurrence, exact proposed
amount, start, and four day offsets. A review checksum binds these windows,
owner, profile, market, benefit blockers and proposal version; explicit review
confirmation with an exact checksum only records a response, not durable
consent or payment permission. Editing any covered input requires re-review.
Both payment_available and payment_authorized are always false.

The guard holds every campaign overlapping Q1 free-grant period (padded at
UTC edges until calendar timezone and grant consumption are verified), flags
existing waived placements, and blocks duplicates of included membership
benefits. It **does not read/consume/install** Q1 entitlement migrations or
authorize a non-Q1 package; the fixed schema and membership conflict always
block capture. Failed/ambiguous ownership or benefits are fail-closed.

## Before implementing real optional advertising (not yet authorized)

1. Owner reconciles the exact current private price draft, membership policy,
   Q1 free monthly grants, and whether a truly optional one-time campaign is
   desired. Preserve free store rights forever; do not convert a one-time
   order into auto-renewal. Include taxes, refunds, processing and real
   advertising capacity in the rate approval. $25/month net/town is an
   economic target, not a new charge, and $49 gross is not $49 profit.
2. Decide and implement separate campaign and typed placement-window records
   (or a reviewed compatible existing billing engine extension) with immutable
   quote version, owner and approved business ID, geography, actual reviewed
   creative, exact windows, free entitlement state and consent timestamp.
   Verify availability/moderation, free-grant consumption, duplicate coverage,
   local time policy, and service eligibility transactionally. For 3,000+
   advertisers, index owner/market/status/end, use capacity locks and deterministic
   rotation, expiry scans, and sparse queries. Do not overwrite legacy rows
   or create an unreviewed exception in Featured/member policies.
3. Dedicated server authorization and independent feature gates for quote
   creation/capture, with an exact quote snapshot and short expiry; reject
   changed rate, entitlement, consent, ownership or campaign. Preserve any
   authorized in-flight capture reconciliation and signed webhooks on pause.
   Provider request requires verified environment, merchant, exact one
   purchase unit, custom/reference IDs, intent, total/currency and stable
   idempotency key. Existing legacy recordAdOrder checks order/reference
   and completed capture gross, but approved-order pre-capture should also
   verify amount/currency/custom ID/payee/intent; reject multiple captures
   or identities explicitly rather than inspecting only the first capture.
   A capture ID on an old refunded row is not a newly paid entitlement.
4. In one transaction, lock the campaign row, insert the unique matched
   capture ledger and grant exactly five typed windows once. Never activate
   a free-store fee or infer capture from approval/redirect. A replay may
   reconcile previously missing provider fee/net figures but must not create
   another charge, grant or referral commission. Actual paid advertising
   referral eligibility/funding requires separate approved policy; this PR
   introduces no rewards and does not touch membership commission.
5. Isolated signed webhook/refund test: validate provider identity, exact
   captured amount/currency, immutable provider refund ID and chronological
   state. Duplicate/refund reorder/reversal cannot over-credit or reactivate
   grants. Confirm partial-refund policy, full revocation and dispute hold.
   Legacy reversal currently caps cumulative gross and revokes on full
   adjustment; confirm amount, ledger fee/net and duplicate provider events
   before reusing for a mixed package. Do not delete historical payment rows.
6. Sandbox only: matching verified sandbox merchant+buyer, approved test
   DB with synthetic data, exact hosted review and approval, concurrent
   capture and retries, signed webhook duplication/refund/dispute, expiry,
   3,000-row scaling, original membership and free store regression. Record
   actual provider fee/net and maintenance costs before discussing net
   revenue. Only after successful isolated verification and separate owner
   approval implement a live price/product, deployment or charge.

Closed-network unit and actual HTTP handler tests exercise the proposal
ownership/waiver/membership checks, exact windows and review confirmation.
Historical SQL tests use PGlite in-memory fixtures only and do not prove
live migrations, payment readiness or end-to-end provider settlement.
