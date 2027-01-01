# Optional advertising referral contract — source review only
Separate overlay on PR208. No hosted changes, provider requests, migration
application, price/percent choice, advertising billing or payout enabled.

## Frozen new checkout only
The default-OFF `BEEZIO_AD_REFERRAL_CONTRACT_V1` selects only *new*,
server-created existing optional ad quotes after the existing owner,
rate/waiver/consent checks. It does not activate PayPal or alter free
store/Q1/featured entitlement controls. A browser cannot supply the
marker; retries cannot retrofit an old quote. Marker/quote identity is
immutable. Existing unmarked checkout, receipt, Growth/Dominance
membership and historical referral rights remain unchanged.

The draft migration freezes a private snapshot automatically in the
checkout insert transaction before any provider order:
- exactly one canonical merchant profile bound to verified auth owner
  and active seller grant;
- single timestamped seller assignment and immutable lifetime referral
  as of quote creation (both must agree if present);
- verified unique independent partner owner with active buyer/influencer
  grant. No valid previous referral, conflict, duplicate, late assignment,
  missing owner, inactive or self referral = no new partner attribution.
- policy default disabled, nullable rate/cost/refund versions and approval
  reference/time. Snapshot records historical policy state once; later
  changes do not create retroactive entitlement. No setter or automatic
  billing and no proposed $69/$49 or commission rate activation.

## Append-only verified review events
Existing payment handlers verify exact provider, order, merchant, quote,
amount and signed adjustment. Only then can the marked checkout adapter
call a private service-role RPC. Under checkout row lock, RPC reads exact
durable capture/refund/reversal from existing business_ad_ledger, binds
environment, owner/checkout, original capture identity and signed-event
gross, rejects foreign/reused mismatched event, missing capture, accounting
pair mismatch or overage. Unmarked checkouts skip. An immutable review row
per provider env/type/id is appended, duplicate replay is idempotent.
If later canonical capture fee/net differs, preserve the old immutable
review evidence and explicitly mark the evidence difference in response.
Partial/full adjustment rows are appended separately; no original review
row is edited/deleted and previously earned historical payouts are not
touched. Existing signed refund/reversal execution and ad entitlements
remain as they were; this new source never initiates a provider refund.
If a review record is missing after canonical receipt write, verified
receipt or signed duplicate event may retry idempotently; this is not
new advertising collection.

**Every payable amount is permanently zero in this review-only schema.**
No positive payable row, even with a valid frozen referrer, a synthetic
approved-rate test and completed capture. A provider-completed capture is
not necessarily cleared funds. Without actual independently reconciled
clearance and approved costs/refund policy, no earnings are posted.
No referral = zero (Beezio residual after actual eligible costs, no new
charge). The review ledger stores provider-reported amounts/adjustment
gross for audit; it is not recognized revenue or a payout balance.
It records full/partial adjustment-review entries, not speculative reward
reversals (no reward was issued). Existing historical membership payouts
and old advertising ledger remain untouched.

## Activation blockers (not implemented)
A future approved ad referral program requires:
1. Explicit owner-approved rate, cost and refund policy/version;
   immutable actual settlement reference and cleared eligible net cents
   (after processor and approved incremental costs, no tax/waiver/trial).
   No quote or signup counts, no estimated net mislabeled as cleared.
2. A new atomic settlement function under checkout lock binding verified
   cleared receipt to frozen terms and exact source key, issuing one
   append-only accrued reward delta with residual reconciled and
   exactly-once signed-refund adjustments under the approved policy.
   Full reversal removes any qualifying unpaid entitlement; already
   paid amounts require separate documented recovery, no surprise
   charge. Preserve historical rights and evidence, not deleting rows.
3. Legacy ad reversal RPC presently caps concurrent overage under lock.
   This review writer rejects expected signed gross mismatch rather than
   treating capped ledger as valid, but does not rewrite old refund RPC
   or grant/refund ad entitlements. Resolve atomic overage and full
   adjustment policy before any money activation; ensure canonical ad
   capture, referral accrual and signed adjustments atomic in actual
   Postgres sandbox, complete duplicate/race/clearance proof and actual
   PayPal sandbox validation. Mixed $49 monthly still quote-only.
4. Owner-only partner report may show only *actual approved settled
   ledger* after the above. Do not add these zero-payable review rows to
   existing earned account balances. Existing single invite link remains.

PGlite source tests use synthetic minimal schema and exact existing
lifetime resolver; no actual hosted migration/parity validation.
Provider tests mock all HTTP, no actual charge, refund or email.
