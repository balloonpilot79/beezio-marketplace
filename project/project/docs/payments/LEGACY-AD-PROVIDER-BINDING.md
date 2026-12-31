# Legacy optional advertising provider binding — source review only

Scope is the existing **one-placement** legacy advertising order and ledger,
not a proposal for a mixed $49/$69 campaign, a price change, recurring
subscription, or a charge for free stores. Existing fixed-rate/waiver/Featured
membership/Q1 rights remain unchanged. PayPal and new advertising stay off.
No provider request, live secret, payment, deployment, database migration or
real receipt modification is authorized.

Source references: PayPal [Orders capture representation](https://developer.paypal.com/api/orders/v2/definitions/capture),
[purchase-unit fields](https://developer.paypal.com/api/orders/v2/definitions/purchase_unit),
[completed order statuses](https://developer.paypal.com/api/orders/v2/definitions/order_status/),
and [refund verification](https://developer.paypal.com/checkout/refund-payment).

## New server boundary

- Requires verified Bearer caller and exact owner checkout. Raw/body fallback
  credentials and other owners cannot read or charge the order. Original
  waiver, verified-seller and Featured membership/legacy recovery checks
  remain in place.
- Source-only new **environment-specific** `PAYPAL_ADVERTISING_SANDBOX_MERCHANT_ID`
  / `PAYPAL_ADVERTISING_LIVE_MERCHANT_ID` must identify the verified payee.
  Missing value or mismatched PayPal environment/API origin fails closed; no
  setting was supplied or changed. Do not copy credentials into this repo.
  Provider requests pin the official environment-specific API origin and
  disallow HTTP redirect; request paths limited to order create/read/capture
  and refund read. No new refund POST.
- Existing client idempotency ID is not consent to altered request: same
  checkout must match exact persisted placement, server quote cents, draft
  content and configured windows. The original create/capture provider
  request IDs are reused. Verify one purchase unit, exact provider order ID,
  CAPTURE intent, custom ID, reference ID, USD cents and merchant before
  attaching a provider approval or initiating capture. New create specifies
  the verified merchant; minimal provider response is read back before link.
  The HTTPS approval path must use the expected PayPal host and exact
  order token; reject mismatching or ambiguous links.
- Before capture, require APPROVED and no capture, refund or authorization
  history; authorize with existing SQL reservation/waiver/expiry RPC, then
  read back matching persisted authorized checkout before sending the stable
  capture ID. A provider pending, declined, unmatched or ambiguous state
  never becomes paid and cannot silently trigger another capture. Completed
  capture requires exactly one matching capture, amount/currency, status,
  optional custom/payee consistency, and no explicit nonfinal capture marker.
  Gross/processing/net are checked when supplied; unknown fees/net stay null
  rather than inventing margin. A successful browser result needs matching
  durable original capture ledger and no recorded adjustment, even on a retry
  while payments are paused. Partial/full refunds do not return a new paid
  confirmation or start another charge.
- Signed webhook path (signature already verified by existing top-level
  webhook) joins exact stored environment/order/capture, rejects mismatched
  order and capture IDs, fetches authenticated original provider order, and
  matches the exact provider capture and event before writing. No webhook
  initiates capture or refund. Refund read verifies stable refund ID, completed
  state, exact original capture linkage and USD amount; untrusted links are
  never fetched. Reversal uses the exact signed original capture ID as its
  stable adjustment ID. Duplicate event replays reconcile without new grants;
  late completion after an adjusted payment cannot regrant. Unknown payment
  events stay available to existing independent billing systems.
- A known historical row lacking authorization, provider identity, verified
  merchant, capture evidence, or ledger consistency remains held for manual
  review. Do not fabricate missing ownership, receipts or provider evidence.
  PayPal sandbox contract verification still required before any real billing.

## Existing schema limit and minimal subsequent SQL review

Existing `record_business_ad_capture` locks checkout, verifies provider ID,
gross and capture authorization, inserts unique gross/fee/net and single-type
placement windows atomically; historical Featured restrictions are preserved.
Existing `record_business_ad_reversal` locks checkout, caps a new adjustment to
remaining gross and cancels placement on full adjustment. That cap means
concurrent distinct provider adjustment records can silently receive a smaller
gross than supplied while retaining original fee/net. This PR rejects known
overage and conflicting duplicate ID in server read checks, but **does not
claim atomic exact adjustment enforcement**. Do not enable paid traffic until
this is resolved and real isolated sandbox tests pass.

Proposed minimal migration design, **not applied or executable from this PR**:

1. Add nullable immutable `paypal_merchant_id` to new legacy checkouts (for
   compatibility existing rows remain null), pin environment and merchant
   atomically at quote creation; validate provider and matched merchant when
   linking order, capture and refund. Never backfill from an assumed merchant
   or change historical receipt evidence. Explicit separately approved
   provider-backed reconciliation may bind a legacy row once its owner/order
   identity is independently proven. Existing policy gates remain unchanged.
2. Under the current checkout row lock, refund/reversal routine should look
   up exact (environment, type, provider ID) first. On same checkout and
   exact original gross, return idempotently, optionally backfill only null
   fee/net after consistency check. On cross-checkout ID or any conflicting
   gross or known fee/net, raise a conflict and preserve original row.
3. Calculate remaining captured gross only on a verified original capture
   ledger row. If a new adjustment is nonpositive, exceeds remaining, currency
   is not USD, or supplied fee/net cannot reconcile, raise and record no
   partial ledger instead of `least(p_gross,remaining)`. Insert exact new
   immutable provider amount, or fail under unique-conflict bound to the
   transaction; cancel paid placement only for verified total reversal or
   full cumulative refund. Preserve current partial refund policy until owner
   approves any change. A chargeback/dispute hold workflow may require separate
   manual state; current capture/reversal schema does not implement escrow or
   pending-dispute automatic charge.
4. Keep SQL execution service-role only, restrict direct writes and audit
   default grants; apply/test only in an authorized isolated synthetic DB
   after checking exact schema. Test simultaneous distinct adjustments under
   a lock, duplicate exact replay, duplicate changed amount/net and other
   checkout ID, overage rollback, zero/negative/currency mismatch, partial
   then full adjustment, late completion after refund, original fee/net
   nullable then verified backfill, historic no-change and in-flight
   Featured settlement. Verify no second entitlement or hidden free-store fee.

## Verification/reopening

Closed-network HTTP and webhook helper tests verify exact quoted identity,
persisted authorization, receipt and provider amount/intent/custom/payee,
duplicate and pending capture, refund/reversal identity and amount, no
foreign owner, same request IDs, and malformed approval. Existing PGlite
tests exercise legacy ledger/cancellation transaction and membership guard
with synthetic objects only.

Before activation, confirm the environment-specific merchant, sandbox
credentials, authenticated provider representation/approval link shape under
actual PayPal, and immutable quote/ledger migration above in isolated QA.
Confirm true capture/pending/refund/reversal/dispute scenarios, concurrency,
PayPal request ID lifetime/error behavior and stable user-facing receipt.
The $49 mixed campaign remains a proposal only; no fee or new price selected.
