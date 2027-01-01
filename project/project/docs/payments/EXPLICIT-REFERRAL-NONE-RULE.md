# Explicit referral only — new V3 orders, source review
No production deploy, provider action, data migration, fee/rate change,
automatic charge, advertising activation or historical payout alteration.

## New V3 order attribution
- Use the verified buyer and seller canonical profiles, require exactly one
  profile per actual auth owner, and reject the same auth owner or either
  transaction party as a commission partner. An independent partner must
  hold an active buyer/influencer grant. The legacy timestamped assigned
  role and immutable lifetime resolver are the only sources; their
  evidence must agree if both exist. Missing/invalid/ambiguous, duplicate,
  future-dated, or self-assigned attribution grants **zero** new referral
  commission. Backend lookup errors fail the quote before a provider call
  rather than guessing. Existing owner-direct links and account reporting
  remain available; signups and clicks are not earnings.
- The new V3 create path no longer freezes founding automatic attribution,
  even if its old env variable exists; no new automatic seller fallback.
  Legacy saved founding flags, founding RPC, historical frozen V2/V3
  snapshots and previously recorded entitlements remain untouched. New
  V3 ignores checkout-click recruiter fields. This is a prospective guard,
  not a change to historical pricing or paid ledger history.
- Historical V3 fees and allocations are unchanged (including explicit
  0/$3 fee snapshot, $1 buyer and $0.50 seller slot for genuinely qualified
  parties). No valid partner: actual fee retained before actual costs,
  zero if fee waived. Same real independent partner may genuinely refer
  both separate transaction parties; the two historical V3 slots remain
  distinct but one payee snapshot is combined. No extra buyer charge.
- Existing V2/legacy paths retain their historical compatibility. The
  new stricter pre-order rule covers V3, and **full checkout activation
  remains blocked** until unsupported/legacy new-order paths are
  reviewed separately. Fee-waiver/subsidy conflict remains unresolved.

## Payment/review boundary
A terminal or contradictory persisted status (in either status or
payment_status; refund/partial pending/reversal, cancellation/void,
decline/failure, lost/open/pending dispute, chargeback) prevents new
finalization and leaves historical snapshots alone. Forced repair of a
terminal record returns review-required, before any new ledger RPC;
authenticated capture returns repair-required rather than a paid result.
A signed completion recovery uses conditional exact-state update and
skips on state change. Read-only history excludes these from qualifying
current earnings, preserves recorded paid history for review. The existing
signed refunds and reversal/hold logic are untouched.

**Source-only atomic migration draft** `20261231204000_explicit_referral_order_atomic_review.sql` adds a server-only immutable marker for new explicit V3 cohorts (default false, no old rows altered beyond schema default). Only new marked V3 orders route to `record_explicit_v3_finalization`: lock the order, check terminal state, match saved provider order/capture, serialize duplicate capture IDs, verify immutable frozen referral amounts and payees, call unchanged historical implementation (moved to a revoked private schema) within the same transaction; public legacy RPC retains its original signature and grants for historical rows only, rejects marked cohort, then record canonical money rows with exact source-key deduplication. Conflicting existing monetary evidence rolls back the entire transaction; no direct historical fallback or separate legacy mirror for the new cohort. Old cohort paths stay unchanged. Existing signed holds/reversals remain separate, unaffected. For a capture-first sequence the confirmed ledger records before a subsequent refund/hold/reversal; refund-first must block all new canonical writes. Review-required is surfaced, not a paid response.

The draft is **not applied** and must not be enabled until migration compatibility is verified against an isolated full schema and actual two-session Postgres concurrency. In-memory PGlite tests use a synthetic stub for the old canonical RPC, exercise deterministic refund-first/capture-first sequencing and rollback, but are not a concurrent production-parity test. The SQL wrapper's row lock and capture-specific advisory lock are visible in audited source. Test actual parallel sequences (refund transaction holds lock then capture waits/refuses; capture transaction commits then existing refund reversal idempotent; duplicate capture races different orders, legacy settlement unchanged). Confirm all dashboards and payout pipeline read canonical ledger for marked cohort, since legacy mirrors are intentionally skipped. Prevent deployment skew: migration/feature code reviewed as one no-payment release, nothing enabled until actual sandbox/provider/ledger tests and user-approved funding.

## Optional merchant advertising
One referral account can ultimately support eligible optional paid
advertising, but there is no approved ad referral commission percentage
or live payment path. `reviewOptionalAdReferralFunding` is a pure
proposal model with configurable non-approved BPS input and explicit
settlement/attribution/duplicate prerequisites. It cannot generate a
payable cent and is not connected to any provider, entitlement or billing.
Use **actual cleared net fee** (not quote total, tax, trial, free listing,
waived ad, signup or click), only immutable verified referral recorded
before purchase, never a duplicate, cancelled or refundable event; no
valid prior referral leaves that eligible fee with Beezio. Before any
activation, approved rate, trusted immutable merchant/order attribution,
durable exactly-once settlement and adjustment/reversal reconciliation
must be designed together. Historical membership contracts are separate
and unchanged. No ad reward amounts are represented as earned.
