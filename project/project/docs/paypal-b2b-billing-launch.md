# Beezio B2B billing launch checklist

Use GitHub, Supabase, Netlify and PayPal. Do not merge or enable paid traffic
until the launch gates below pass. This change does not alter old membership
contracts, marketplace affiliate link attribution, or stored orders.

## What the branch implements

- The Supabase migrations seed the exact USD B2B plans and boosts, with five
  public-readable/admin-write flags initialized true. Runtime deployment and
  payout safety gates are independent of those flags.
- /join-business uses existing verified accounts, free business profiles,
  server-owned quotes, PayPal approval, verified entitlement status and
  credit redemption. /affiliate shows pending/available/paid business earnings
  and a pitch kit. /admin/billing exposes the five switches.
- One-time PayPal Orders and PayPal Subscriptions flows use distinct
  contracts and settle only verified/matching records. A signed activation
  without payment does not refill credits or activate a paid benefit.
- Original attribution remains the signed, immutable profile link. The
  pre-signup capture window changes to 60 days; existing permanent links
  and product tracking are not rewritten. Commissions accrue on verified
  payments, with a 14-day hold before payout review. Refunds and reversals
  stop unpaid credits and affected placement windows.
- The new retailer pricing path removes the Beezio platform markup for the
  two active retailer plans. Seller asking price, applicable tax, PayPal
  processing, product affiliate bounties and existing referral allocation
  rules are still separate. Stored historical orders do not reprice.
- Business profiles, sponsorship capacity locks, additional town discovery,
  broker roster, featured placements, and licensed classified listing caps
  are gated by ownership/active plan. Verified dealers can import and
  refresh by CSV stock ID. No external inventory feed polling is included.
  Imported records still go through verification and moderation.
- Pending earnings and actual PayPal cash are distinct. The scheduled payout
  worker requires a verified PayPal destination and explicit separate enablement,
  reconciles provider batch IDs, and never resends uncertain attempts
  automatically. Review payouts after a dispute rather than reissuing them.

## Staging gates

1. Use an isolated Supabase project with the current Beezio schema. Apply the
   migrations in timestamp order there. Verify remote DB constraints, RLS, claims,
   the browser 60-day window, and app/Netlify asset builds. Never put production
   customer information into a test project for this task.
2. Configure the matching PayPal Sandbox REST app, merchant ID, and an approved
   Netlify staging return origin. Set PAYPAL_B2B_MODE=sandbox,
   PAYPAL_B2B_SANDBOX_RETURN_ORIGIN, PAYPAL_B2B_SANDBOX_DB_REF and
   PAYPAL_B2B_SANDBOX_MERCHANT_ID. Set the existing PayPal environment for the
   entire isolated site to sandbox. Use separate sandbox app credentials.
3. Create a dedicated PayPal catalog product. The plan provisioning script
   prints the plan manifest without writes by default. For an isolated app,
   set PAYPAL_B2B_SANDBOX_PRODUCT_ID and its matching PayPal credentials and
   execute `node scripts/provision-b2b-paypal-plans.mjs --apply`. Configure
   the resulting slug-to-ID JSON as PAYPAL_B2B_SANDBOX_PLAN_IDS. Do not use the
   legacy Growth/Dominance plan IDs. The script never buys a subscription.
4. Configure the primary PayPal webhook at /.netlify/functions/paypal-webhook
   and its matching signature ID. Include subscription lifecycle,
   PAYMENT.SALE.COMPLETED/REFUNDED/REVERSED, PAYMENT.CAPTURE.COMPLETED/REFUNDED/
   REVERSED, and dispute events. Do not use the legacy directory-only webhook.
5. In staging only, enable BEEZIO_B2B_DEPLOY_ENABLED and its public build flag
   VITE_BEEZIO_B2B_DEPLOY_ENABLED. Verify every price, approval and reversal,
   a renewal filling a new cycle once, 24-hour and Friday–Sunday delivery in
   the actual business timezone, cancel/suspend and slot availability, replay
   idempotency, retailer cart/quote parity, and a role-correct business claim.
   Verify both old and new PayPal events coexist. Confirm zero payment for a
   free enrollment.
6. Validate a sandbox payout batch with verified sandbox recipient, elapsed
   test hold, amount/currency/sender-item reconciliation and refund exception.
   Never reduce a real customer's hold or do a production test purchase.

## Production gates

Only proceed when the staging results are recorded, any pending advertising
or inventory behavior matches the plan claims, payout handling is approved, and
the eight exact live PayPal plans and merchant/webhook settings are verified.
Production uses the existing Beezio Supabase project and beezio.co with
PAYPAL_B2B_LIVE_MERCHANT_ID and PAYPAL_B2B_LIVE_PLAN_IDS. Use explicit live
credentials or pin the existing PayPal app's public client ID in the production
functions-only PAYPAL_B2B_LIVE_EXPECTED_CLIENT_ID setting. This reuses the
existing server secret only on the Beezio Netlify site with PAYPAL_ENV=live.
Keep the client-ID pin production-scoped; Netlify does not expose its build
CONTEXT variable to Functions at runtime.
The same provisioning script requires an explicit live-write acknowledgement
and separate live catalog product when run with --live --apply. It refuses to
modify mismatching existing plans. Turn on the deployment/build gates only
after schema and deployment verification. For the first real-money test, set
BEEZIO_B2B_TESTER_USER_ID to the verified owner's Supabase Auth user ID in
production Functions only. This permits that account to start paid checkout,
not other public visitors. Do not run a purchase or payout on behalf of the
merchant. After a successful purchase and verification, remove that pilot
setting and redeploy to open paid checkout to everyone. Enable PAYPAL_B2B_PAYOUTS_ENABLED
only after provider payout approval and sandbox reconciliation; PAYOUTS_PAUSED
still overrides it. Netlify runs the worker hourly, not at the instant a
commission is recorded.

Use the admin switches to pause new billing, boosts, subscriptions, Daily Deals,
or referral accrual. Keep webhook reconciliation running for payments already
settled. Do not disable or shorten an existing paid benefit just to pause new
checkout. The live status of the actual PayPal registry, webhook credentials,
and payout capability must be verified before accepting real payments.
