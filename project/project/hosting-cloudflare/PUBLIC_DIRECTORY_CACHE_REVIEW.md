# Reduce repeated public directory reads without adding paid services

Source-only candidate, no deployment or account changes. Current-cycle usage
must be verified directly in Supabase's organization dashboard; past egress is
not reversible. See [Supabase fair use](https://supabase.com/docs/guides/platform/billing-faq)
and [quota after reset](https://supabase.com/kb/troubleshooting/organization-remains-restricted-with-http-402-after-billing-cycle-reset-8fd0c1).
The next billing cycle refills egress allowance, but all organization limits
must be satisfied and the grace/restriction status checked again. Do not
assume the banner or restriction automatically clears.

## Source changes

- Existing town, business-detail and site-index SSR reads use a namespace keyed
  by the exact site origin and exact allowlisted directory-public object.
  They already incur a Worker invocation; no added HTTP route is needed for
  SSR. Cloudflare Cache API is local to one edge data center, not a global
  cache; cold requests still hit Supabase. Public mutable JSON manifest TTL
  is 60 seconds; versioned immutable JSON TTL is six hours.
- Existing browser directory/category and site-index reads use an exact public
  URL-only, bounded in-tab successful JSON cache and in-flight coalescing.
  Mutable browser TTL is 30s and immutable browser memory TTL is 10min.
  One caller aborting does not abort another caller's shared request. No
  persistent browser storage, shared sessions or bearer-backed REST caching.
- Optional same-origin GET path `/__beezio/directory-public/<known-path>`
  uses the existing Cloudflare worker cache. It requires BOTH build flag
  `VITE_DIRECTORY_EDGE_PROXY_ENABLED=true` and Pages environment variable
  `DIRECTORY_EDGE_PROXY_ENABLED=true`; otherwise the browser uses direct
  reads with in-tab dedup and the proxy returns 404. Keep these flags off
  unless a reviewer explicitly enables both in a test environment and
  measures Workers free daily request headroom. This option adds Worker
  invocations for browser objects; do not enable it merely to move an
  unmeasured quota problem to Cloudflare. Do not run an accelerated directory
  publication to benchmark this change.
- Exact fixed Supabase public directory origin and bucket only; path and size
  allowlist (max published object 100,000 bytes); no query, alternate host,
  private bucket, media proxy, authorization/cookie/API key/Range forwarding,
  redirects, non-GET proxy or personalized cache. Successful public JSON
  only, bounded streamed response, no cached errors/404/503, no-store, private,
  Set-Cookie or Vary auth/cookie/*. CORS public JSON only, no credentials.
  Shared-cache marker and versioned internal namespace avoid accepting
  unrelated cached HTML. Proxy fails closed if Cache API is unavailable and
  uses an isolate-local cold-miss cap (120/minute, not a global rate limit).
  No proxy for claims, seller/account APIs, product data, publisher CLI, or
  merchant uploads. Standard browser storage behavior and private traffic
  remain untouched.
- Public events and promotions no longer trigger a backend request every
  minute in each mounted hook; refresh at most once per five minutes when
  visible (and immediately when location/kind changes), skipping hidden
  tabs. Locally filter known expiry/start against the clock every 30 seconds;
  admin mutation and owner dashboard hooks unchanged. This also avoids
  repeatedly querying empty public offers; newly posted/canceled deals can
  take up to five minutes to refresh while the page remains open.

## Read-only preview gateway

Set `BEEZIO_READ_ONLY_PREVIEW=true` explicitly for the isolated review build.
The package bakes a server write guard and immutable coupon-review host allowlist so a missing/false runtime binding cannot reopen writes. The separate approved `BEEZIO_ISOLATED_CACHE_PREVIEW=true` build also bakes the paired directory proxy, while a read-only-only build leaves the proxy off by default. Existing normal builds default to neither baked guard nor proxy. The build disables signup/sign-in/reset
UI; Worker denies all non-GET/HEAD and every non-public/bearer/cookie/API-key
or query-token API request before any provider call. Exactly the backend's
explicit anonymous public read handlers remain available. This is not
production auth, and the flag is off by default for existing approved
production releases. No private store/payment/account provider request is
necessary to preview public deals and directory pages.

The review build also gives its direct Supabase SDK an ephemeral auth
configuration: no persisted sessions, refresh or URL token detection.
Its SDK fetch transport permits only GET/HEAD through the exact project
origin with the configured public anon key, reviewed public promotion/media/
published events/menu/product collection projections and known public
directory JSON. It denies all RPC, auth, writes, arbitrary table/column
reads, private Storage and other credentials locally before provider calls.
Existing public published activity/menu and core marketplace read endpoints
remain available. RPC-powered classified/source discovery may intentionally
be unavailable in this strictly read-only review; production transport
remains unchanged. The SDK guard constrains the preview app, not Supabase's
actual anonymous RLS or outside clients. No realtime/admin path is needed
for the public preview.

## Review before activation

Run focused `npx vitest run hosting-cloudflare/public-directory-cache.test.ts
hosting-cloudflare/public-search.test.ts hosting-cloudflare/free-pages.test.ts
tests/site-index.test.ts` and existing build/SEO smoke tests. For a paired
proxy preview, build with the compile flag explicitly enabled, supply the
Pages test binding only, verify real cache hit/miss, canonical host and
known-town responses, expiry and no authenticated/claim/private paths.
Cloudflare Cache API behavior in [official documentation](https://developers.cloudflare.com/workers/runtime-apis/cache/)
is per-colo; test on the actual approved preview rather than inferring cache
hit rate from local mock tests. The mock proves repeated exact-key hits need
one origin fetch; it does not measure production hit rate. Record prior and
after 24-hour account usage trend and Worker request/CPU budget (free quotas
are distinct from Supabase). If the proxy lacks verified Worker headroom,
release only the existing-SSR cache, browser local dedup, and reduced
visible polling, flags off; do not restore minute polling.
No need to purge current CDN, delete snapshots, increase hosting plans,
create R2 buckets, or touch payment functions. No production deployment,
billing change or publishing schedule change in this review.
