# Integrated monetization readiness — review only (2026-12-31)

**No live deployment, flags, migration, old receipt changes, recurring billing,
payment, payout, charge, provider request, or revenue claim is authorized.**
This is one source review against main bcf5e5a1cd11a38d886518dc1a51afd1a16ce740.
Existing free stores and historical contracts/entitlements remain intact.
The proposed later $69 amount is not approved and is not implemented here.
The original $49 source proposal is a non-recurring review only, not an
enabled ad product. The $25/month net/town objective is not a price.

## Source origins

- PR 187: buyer windows, current authenticated PayPal create/capture guards,
  exact consent/quote and same-order receipt/recovery verification.
- PR 188: existing owner-only read path for referral status, exact historical
  funding shortfall surfaced, no new reward or payout rule.
- PRs 189 + 191: owner reporting and bounded observation/collector contract;
  reviewed SQL prototypes are documentation, not applied migrations.
- PR 190: optional campaign proposal review, explicit no-payment status;
  current mixed-placement schema and Featured membership conflict still block
  charge. Neither campaign proposal route nor collector is routed via the
  free Pages/Edge API.
- PRs 182 + 186: optional advertising inquiry and preferences, never a
  purchase; exact verified user/role, private queue and existing free terms.
  Includes PR195/196 forward-only least-privilege correction: original two
  migration files remain unchanged, corrective third resets automatic broad
  table/column grants before explicit allowed service_role privileges. No
  hosted apply; all three must be verified in separately authorized QA.

Pinned commits and source review boundaries are listed in the PR description.
The individual documents in this directory and neighbouring docs retain the
precise original test/security rationale.

## Default-off boundaries

- Payment UI uses exact build `VITE_PAYMENTS_ENABLED=true` plus verified
  server readiness. Cloudflare `/api/paypal/status` remains disabled,
  configured false. No PayPal create/capture, paid ad, provider webhook or
  payout route is enabled through the free Worker.
- Advertiser intake review UI/server flags remain unset/off
  (`VITE_ADVERTISING_INQUIRIES_ENABLED`,
  `BEEZIO_ADVERTISING_INQUIRIES_ENABLED`). Only verified account requests for
  explicit mine/submit/review/status dispatch; the server verifies roles,
  attribution and owner scopes independently. No real business inquiry sent.
- Ad campaign proposal review `BEEZIO_AD_CAMPAIGN_REVIEW_ENABLED` remains
  off. Even if separately enabled in isolated review, the response is always
  `payment_authorized:false/payment_available:false`; no provider token,
  charge, booking, entitlement or renewal.
- Campaign reporting `VITE_BEEZIO_CAMPAIGN_REPORTING_ENABLED` and observation
  `VITE_BEEZIO_CAMPAIGN_COLLECTOR_ENABLED` remain off. Collector contract
  additionally requires explicit runtime enabled and atomic admission/storage
  adapters; no live route exists. No public visitor identifiers, tracking
  signatures, or estimated revenue enabled.
- Owner referral summary is read-only verified account traffic, not a
  payment gate. Query only current authenticated owner, fail closed on
  mismatched ownership, no keys or payout actions; no new lifetime promise,
  rate or automatic reward activation. Existing free no-payment site stays.

## Isolated verification plan (future review only)

Use the already authorized separate synthetic QA database if its data/quotas
and current fixture isolation are verified; otherwise stop at mock/fixture
tests. Never import production customer data, active provider credentials or
real financial history. Do not create new resources or incur charges. Do not
apply draft migrations to production or share a live payment link. Any
additional QA schema update needs explicit isolated authorization; campaign
SQL prototypes are not to be placed in the migration execution directory.
Use exact candidate artifact and flags OFF except individual scoped mock
checks. Build a rollback artifact from same main base.

| Lane | Synthetic positive verification | Fail-closed and side-effect assertions |
|---|---|---|
| Signup / directory claim / free store | Current verified synthetic shopper and seller signup; own private product draft; own approved claim and store navigation; no charge for store or free grant | Other user's private store/product/claim remains unreadable; unverified or buyer-only account cannot claim seller rights; no new role/entitlement from client body; no paid route, no false lead, no activation of Q1 draft |
| Optional business advertising intake | Owner submits synthetic preference once, own list shows submitted request, admin uses exact expected-status workflow; one optional review estimate clearly says not an order | Default-off before auth/DB; anon/buyer/other seller/admin spoof denied; owner can't access another's inquiry, review queue private; repeat-interest cannot create subscriptions, approval URLs, captured payments or paid placements; stay no-charge and free rights preserved |
| Ad campaign quote | Explicit one-time 30-day proposed $49 + four distinct 24h days, verified market/claim, current benefits and exact digest; changed input invalidates review | Unverified/mismatch denied before provider; current membership/waiver/Q1 overlap blocks, default off; all payment actions denied, no quote capture, writes, recurring billing, duplicate grant; $69 unapproved |
| Referral / partner account | Synthetic attributed account reads own qualifying historical ledger status and owned share link | No anonymous/foreign owner's ledger, no self/fabricated attribution, signup/free claim earns zero, uncertain/unavailable status no fake $; V3 funding shortfall remains visible/blocked, no new rate/payout |
| Reporting / collector contract | Published exact native offer and edition, owner-only reporting, synthetic view qualification and clicks, replay prevention and daily cap, exact aggregate count | Off by default; arbitrary promotion IDs, unauthorized owner, wrong edition, expiry, replay, unknown signature, exceeded cap and failed admission fail closed; no visitor IDs, invented revenue, real tracking or public collector route |
| Buyer checkout / pickup | Mock SDK and synthetic shopper quote, address/fulfillment and one-seller cart; exact tax/fee/shipping consent; same provider-order mock capture, verified paid readback | Disabled by default before SDK/provider; other buyer, anonymous, body buyer spoof, forceRepair, quote edits, mismatch amount/order/currency, stale session and pending receipt retain cart/reference and deny charge; no actual provider, no real paid result |
| Router / regression | Fixed approved public/free API allowlist, public shop/deal directory and dark/payment gates unchanged, exact owner-only route dispatch | Explicitly block all paid/create/capture/payout/collector and ad proposal endpoints before upstream. Verify full Vite, Worker and server bundles, directory/offer tests; no new paid routes or live deployment |

Before real billing, separate approvals and isolated verification are still
needed: reconciled fee or funded referral schedule; approved optional
one-time ad price and membership/Q1 policy; typed campaign ledger/entitlement
and safe refunds; actual provider sandbox with matched merchant and customer,
no actual money; all checkout/settlement/retry/refund tests and paid
permission gates; reporting legal/privacy/abuse/admission/storage verification.
No phase here proves $1k/day, $25/town, user traffic, sales or profit.
