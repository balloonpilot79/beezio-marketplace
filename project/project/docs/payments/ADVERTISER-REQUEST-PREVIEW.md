# Advertiser request first — exact local review, not a launch

Base: integrated draft PR197 at 439d56654209bcc1b8d156826f0386066d080a1b.
No hosted database row/role/schema, payment setting, provider credentials,
production prices, customer inquiry, email or deployment changed. All tests
use fixture auth and data only. The three inquiry migration files stay
un-applied to hosted systems from this work.

## Verified source issue and narrow correction

Before correction, an actual mounted `SignUpPage` with synthetic auth on
the exact PR197 source accepted signup once, but navigated to
`/auth/verify?flow=signup&email_sent=1` without the inquiry destination.
`signupContinuationPath('/business/promotions')` returned null. This was
reproduced by React test renderer with all fetch calls hard-blocked, not a
browser or real email verification.

The fix allows exactly `/business/promotions` for merchant signup and
sign-in-to-signup continuation only if the inquiry flag is explicitly true
and payment flag is explicitly false. It is not an allowed public-share
destination, and no external URL, query string, fragment, similar path,
checkout or admin path is added. Post-confirmation navigation requires
the canonical verified seller role returned by existing free-trigger
verification (or existing authorized bootstrap), not client metadata. The
route and backend retain independent role/owner checks. If the flag is
off, payment on, role missing/foreign/buyer, or the exact path changes,
existing safe dashboard fallback remains.

Actual mounted source fixtures now exercise:
- merchant signup and exact verified continuation, no payment or live email;
- free verification with matched canonical seller/profile/store, rejection
  of buyer-only grants and mismatched ownership;
- two merchants submit synthetic nonbinding requests, each reads only own
  result, buyer cannot access the form, admin reviews and closes, no payment;
- independent existing actual HTTP handler role/owner checks and three
  migration PGlite effective-grant tests. These are not real hosted traffic.

## Preview-only build parameters

For a **local fixture build** (never publish this artifact), set:
```sh
VITE_SUPABASE_URL=https://qa-fixture.invalid
VITE_SUPABASE_ANON_KEY=fixture-only-public-key-not-valid
VITE_FREE_HOSTING_SIGNUP=true
VITE_ADVERTISING_INQUIRIES_ENABLED=true
VITE_RELEASE_PREVIEW=false
VITE_PAYMENTS_ENABLED=false
VITE_PAYMENT_PROVIDER=paypal
VITE_BEEZIO_B2B_DEPLOY_ENABLED=false
VITE_BEEZIO_CAMPAIGN_REPORTING_ENABLED=false
VITE_BEEZIO_CAMPAIGN_COLLECTOR_ENABLED=false
VITE_BEEZIO_SERVICE_BOOKINGS=false
VITE_BEEZIO_LOCAL_PICKUP=false
VITE_ENABLE_SW=false
```
Use a clean process environment, exact source and loopback server. Synthetic
accounts only; no real auth, backend, API, provider or external destination.
Every non-loopback request must be intercepted/aborted before network. For
an owner-review read-only artifact set `VITE_RELEASE_PREVIEW=true` instead,
retain the deliberately invalid backend URL/key and all other off gates.
That permits a public request-entry look, **not hosted signup or inquiry
submission**. All production flags remain untouched. Do not set the backend
inquiry flag live, use a real anon key, or upload/deploy without separate
approval and verified isolated backend. The source rate card displays
explicitly labeled existing proposed references where applicable, due $0,
no purchase/renewal. No unapproved $69 price is implemented; the existing
$49 mixed package is permanently proposal-only until reconciled separately.

## Isolated preview matrix

| Step | Local source test | Hosted/browsing proof still needed |
|---|---|---|
| Anonymous request entry, free signup CTA | Actual component rendering; exact CTA and safe path | Mobile/tablet/live viewport, owner-approved visual review |
| Signup with verified email | Mounted SignUpPage and AuthConfirm with synthetic auth; exact route and real free-trigger verification checks against fixture data | Real isolated auth/signup/confirm delivery and store trigger; no actual email generated here |
| Seller request and receipt | Actual mounted two distinct merchants with fixture endpoint; exact UI validation; no charge; existing actual server handler mocked DB | Approved isolated merchant-only adapter, exact three migration states, real persisted synthetic inquiry and reload |
| Admin review/close and owner isolation | Mounted queue + separate actual handler role/owner tests; fixture owner list strips private email; in-memory PostgreSQL ACL and denied arbitrary update/delete/truncate | Exact isolated service-role effective rights and actual role/owner reads, no live customer data |
| Payment/collector gates | Existing integrated route guards, browser UI no payment controls, no real provider | Keep disabled in isolated/public preview; merchant payment still requires owner-approved terms, exact sandbox/provider/ledger QA |
| Browser layout | Not verified: installed Chromium wrapper has no executable and free official binary download failed DNS | Run deterministic closed-network local browser harness on a computer with working Chromium; verify safe continuation, mobile layout and role isolation before any public preview |

Existing hosted sandbox read-only observation reported inquiry package fields
and corrected privileges, 0 rows; migration-history IDs were absent. Do not
assume applied migration history or reapply blindly. This work did not touch
that sandbox or prior fixtures. A static artifact cannot prove the separately
deployed free API works. No payments or new paid entitlements until separate
approval and real provider sandbox validation.
