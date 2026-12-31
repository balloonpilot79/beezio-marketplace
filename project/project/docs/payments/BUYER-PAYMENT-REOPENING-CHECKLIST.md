# Buyer checkout payment-reopening checklist (review only)

**Do not activate payments, change product rates, modify live orders, provision
a real provider transaction, change referral promises, or deploy this draft.**
All examples below are test cases, not active terms or new approved pricing.

## What the exact current code says

- Cloudflare's `hosting-cloudflare/free-pages.ts` returns API PayPal status
  `enabled:false`; existing AppWorking cart, checkout, and return routes remain
  gated by `paymentsAvailable`. PR187 adds a second explicit build flag and
  server readiness check before the SDK or any create/capture action.
- `shared/marketplaceOrderV3.ts`: standard $3.00 **per order**, not per item;
  qualifying buyer referral $1.00, seller referral $0.50, distinct from the
  seller-funded optional affiliate payout. Its historical test explicitly
  preserves referral rewards when the global order fee is waived, making
  pre-cost retained platform fee -$1.50 for a both-referrers waived order.
  `netlify/functions/_lib/marketplaceFeePromotion.ts` selects only $0 or $3
  via the current global fee-promotion setting if the three existing server
  feature flags allow it. It does **not** implement a sub-$5 threshold.
- `shared/marketplaceSaleV2.ts` is a separate older, per-item schedule:
  $2.75 per $100 price tier; under $15 per item, seller referrer 50¢ and buyer
  referrer 25¢; at $15 or higher, seller referrer $1 and buyer referrer 50¢.
  It rejects a shortfall and excludes fee-free items from reward eligibility.
- `shared/referralBonus.ts` has an older micro tier of 25¢ per influencer
  slot for seller ask up to and including $5; another buyer reward and
  separate $30 breakpoints. `shared/beezioFee.ts` has a $4.50 micro ask
  breakpoint and a legacy percentage/flat calculation. These are not the
  same rule as the V3 $3 order fee. `shared/lowPriceFeePolicy.ts` also contains a legacy capture policy of $1 total fee per item below $25; it is another distinct historical path, not a new pricing selection.
- Jason's prior directions referenced a $0 Beezio fee under $5, later a
  buyer-only 25¢ under-$5 reward, and the $3 standard fee/$1 buyer/50¢
  seller referral model. They are not one coherent currently implemented
  schedule. Decide whether the micro rule is funded independently, which
  threshold/basis applies, when it starts, and what existing commitments
  are grandfathered. Do not silently reinterpret or remove saved rewards.
- `src/pages/legal/InfluencerTerms.tsx` ties compensation to qualifying
  transactions and prospective terms, not signups or guaranteed future
  income. Do not promise an irrevocable fixed lifetime amount or revenue.

## Funding reconciliation matrix to approve/test

These values are arithmetic before other costs, not net profit. Under the
existing V3 $3/$0 fee and $1/$0.50 reward logic:

| Captured eligible order | Buyer reward | Seller reward | Platform fee retained before costs |
| --- | ---: | ---: | ---: |
| $3 fee, no referrals | $0 | $0 | $3.00 |
| $3 fee, buyer only | $1.00 | $0 | $2.00 |
| $3 fee, seller only | $0 | $0.50 | $2.50 |
| $3 fee, both | $1.00 | $0.50 | $1.50 |
| Globally waived fee, no referrals | $0 | $0 | $0 |
| Globally waived fee, buyer only | $1.00 | $0 | -$1.00 |
| Globally waived fee, seller only | $0 | $0.50 | -$0.50 |
| Globally waived fee, both | $1.00 | $0.50 | -$1.50 |
| Proposed sub-$5 fee-free + buyer-only 25¢ (not coded here) | $0.25 | $0 | -$0.25 |

A processing allowance is not automatically Beezio profit. Separate actual
provider fee, seller and affiliate obligations, customer shipping and tax,
referral rewards, any subsidy budget, payout batch expense, reversals,
refunds/chargebacks, and operating costs. Current source models $0.25 per
US-dollar payout transaction (`shared/beezioFee.ts`); verify actual provider
terms separately before enabling payout. A platform-funded promo can be
loss-making by design only with an explicitly approved, bounded funding
budget. No unapproved underfunded earned balance, no diversion of seller or
tax money, and no retroactive rewriting of eligible recorded transactions.

For an approved successor schedule, create exact integer-cent expected
answers and run at least:

| Case | Required assertion |
| --- | --- |
| Ask/item/order threshold $4.49, $4.50, $4.51, $4.99, $5.00, $5.01, $9.99, $10.00, $14.99, $15.00, $15.01, $99.99, $100.00, $100.01 | Use the expressly approved boundary and fee basis, with public copy and server/ledger snapshots agreeing. Do not pick one from older code by accident. |
| One $4.99 item, two $2.50 items, mixed prices, quantity > 1 | Decide whether threshold is seller ask per item, merchandise order subtotal, or another explicit basis; V3 standard fee once per order, not per quantity. Mixed sellers remain separate. |
| No referrer / buyer only / seller only / both / same actor with two legitimately eligible relationships | Separate distinct legitimate roles from self-referral, duplicate or fraudulent attribution. Validate only saved attribution and rewards; no client-asserted payee identity. |
| Signup, link click, free store, unpaid promotion, failed/cancelled approval, zero charge, external lead | Zero payable commission. No provider capture or ledger payout event. |
| Qualified paid item with optional seller affiliate | Buyer price unaffected by optional seller-funded amount; actual seller proceeds match the agreed seller ask minus explicitly chosen affiliate allocation only, no hidden platform/referral deductions. |
| Global fee waiver or discounted/free month, fee-free micro-purchase | No assumed revenue. Reward must be covered by an approved separate funding allocation or withheld according to prospective approved rules, not debited from seller/tax/shipping. Historical waived V3 behavior remains preserved. |
| Shipping, local pickup, service, local restaurant/digital eligibility as separately approved | Shipping not a fee tier basis unless expressly approved; shipping/pickup and location-specific tax exact in server quote, receipt and settlement. No shipping charge for verified pickup. Price and legal terms must allow each product class. |
| Provider amount/currency mismatch or duplicate webhook/rerun | No matching paid order or new reward on mismatch; exactly one immutable qualifying capture/finalization for duplicate retry. |
| Full refund, partial refund, chargeback, disputed hold, already paid-out reversal | Use expressly approved reversal/partial-qualification logic, exact negative ledger events, idempotency keys, and hold/payout constraints; no double reward/no deleted history. |
| Optional merchant ad/classified plan | Free allowance and waived placements do not generate referral profit. Paid advertising referral based only on actual eligible paid ledger and approved funded terms; reconcile older contracts separately. |
| New price configuration published while old cart/order/recurring contract exists | Refresh current quote and obtain consent before a new charge; preserve previous order/contract snapshots and apply future pricing only where approved. |

Run the existing pure V3 tests (including explicit negative waived scenario),
V2 and legacy-tier tests after policy review; verify ledger and readback
against the selected version on a new isolated test project. Keep payment
and payout flags disabled until signed-off.

## Current PR187 QA / reproducible next step

The no-provider integration fixture `src/components/MarketplaceCheckoutMockProvider.test.tsx`
mounts the existing React CheckoutForm with a fake SDK and intercepts **every**
fetch; unrelated paths throw. No browser or PayPal credentials are required and
the synthetic fixture IDs cannot create real provider orders. Run from
`project/project`:

```sh
npm ci
npm test -- --maxWorkers=2 src/components/MarketplaceCheckoutReview.test.tsx src/components/MarketplaceCheckoutMockProvider.test.tsx netlify/functions/paypal-capture-order.authorization.test.ts netlify/functions/paypal-create-order.authorization.test.ts netlify/functions/_lib/paypal-capture-order-record.test.ts
npm run build
```

This is not actual browser layout, provider eligibility, or settlement QA.
Actual hosted checkouts remain intentionally inaccessible while paused.
Before opening live payments, obtain specific approval for a separated
sandbox-only review deployment, verify sandbox merchant **and** shopper
accounts/credentials securely (never expose or copy secrets into source),
an isolated future test DB/ledger with test-product fixtures only,
PayPal sandbox mode and payout/reversal isolation, actual client-token and
server status evidence, and no live routes/production credentials. Use a
real-viewport browser for product checkout, local pickup, permitted service,
quote edit/consent, hosted wallet and eligible card, canceled approval,
capture/recovery, authenticated receipt, refund/retry/ledger and stale quote
cases. Do not claim real provider success from mock tests or from compilation.
No real-world transaction or funds transfer is requested or authorized.

## Authentication and payment-recovery boundary

- All marketplace create requests now require a verified bearer session and
  explicit buyer ID. The canonical profile must be owned by that user's
  `profiles.user_id`; compatibility with an old own-auth-ID caller is allowed
  only if its exact ID resolves to a unique owned profile. Mismatch, missing
  profile, lookup errors or ambiguity fail closed before provider orders,
  inventory reservations or order writes. V2, legacy, digital, restaurant
  and service flows share this boundary; their existing verified-email and
  product/availability conditions remain in place.
- Capture requires verified bearer session, exact stored PayPal provider order
  identity, and a verified buyer profile owned by the requester. Admin
  `forceRepair` is allowed only after verified existing admin authorization
  and only for bookkeeping against a stored paid capture ID and paid timestamp.
  It never initiates a provider capture. A normal own-buyer retry uses stored
  paid evidence and does not recapture incomplete ledger state.
- Where old orders have missing provider/capture/buyer evidence, fail closed;
  do not synthesize identity from body data or change historical orders.
  Separately authorize provider-backed inspection/recovery before repairing
  such orders. Independent signature-verified webhook handling is unchanged.
- The browser's create/capture and return/retry paths now send bearer headers
  and preserve pending order references if authentication is missing. The
  isolated local-offer smoke runner requires a signed-in buyer token for
  capture; do not run legacy `paypal-checkout-smoke.cjs`,
  `e2e-custom-store-sandbox-flow.mjs` or `e2e-affiliate-promo-sandbox-flow.mjs`
  as they historically relied on anonymous checkout and some default to
  production. Rewrite and verify sandbox-only routing and authentication
  under a separate explicit test authorization before using them.
- Actual HTTP handler mocks prove deny-before-provider/writes and the
  unchanged valid identity path into existing cart validation. They do not
  prove a full real backend create/settlement across all product classes.
  The existing browser checkout end-to-end is still limited to a fake SDK and
  synthetic quotes. Real sandbox merchant/consumer QA and ledger recovery
  require the separate isolated environment and verified provider credentials
  described above; never use production as a substitute.
