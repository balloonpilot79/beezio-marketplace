# Verified weekly offers: Cloudflare Free release procedure

The weekly workflow is disabled until repository variable
`BEEZIO_CLOUDFLARE_RELEASE_ENABLED` is explicitly set to `true` **after** the
current release is proven end-to-end on the live Beezio domain. A manual
workflow dispatch with publish=false builds and validates without deploying.
The existing directory rollout retains its 3 towns per 2-hour schedule.

## One-time setup, not performed by this patch

- Adopt the tested source revision on the authorized repository's main branch.
- Set browser-safe GitHub Actions configuration `VITE_SUPABASE_URL` (repo
  variable, existing production project URL) and `VITE_SUPABASE_ANON_KEY` (repo
  secret containing the existing **publishable anonymous** key, never a
  service-role key). The latter is not a privileged database credential.
- Set `CLOUDFLARE_ACCOUNT_ID` in repository variables for the existing Pages account.
- Configure GitHub environment `beezio-cloudflare-production` with
  `CLOUDFLARE_API_TOKEN`: an authorized durable Pages Edit token restricted to
  the existing Cloudflare account. Do not extract a browser/Wrangler OAuth
  refresh token, use a global API key, add DNS permissions, or add new Workers,
  R2, paid services, or database credentials. The token is not known to be
  configured. Cloudflare's documented CI direct upload procedure:
  https://developers.cloudflare.com/pages/how-to/use-direct-upload-with-continuous-integration/
- Verify a dispatch with publish=false. Then authorize and set the launch gate
  true only after the current production launch is proven. The weekly release
  targets only the existing beezio-main/main Pages project and validates the
  same artifact first on the existing preview project, a non-production branch.
- Legacy Netlify deployment is manual-only and explicitly gated by
  `BEEZIO_LEGACY_NETLIFY_DEPLOY_ENABLED=true`. Keep it disabled during Cloudflare operation.

## Weekly operation

The same-repository daily official-source monitor rotates through the broad
catalog. Exact public structured offers are automatically admitted only if
seller, price, dates and explicit U.S. eligibility match. Other discoveries
remain held, not invented. Weekly rechecks preserve verified wording, branch,
merchant expiration and admin switches; source changes, inaccessible pages,
and expired records are not blindly renewed. Previous successful production
evidence is retained only within its allowed freshness window. Merchant expiry
or 14 days since verification, whichever is earlier, hides an offer even if a
release fails. Reported codes without official exact recheck retain their own
shorter deadline. Positive directory evidence remains conditional upon store
participation; unknown towns receive explicitly national offers, not fictitious
local businesses. The existing public directory snapshots are read within a
strict capped budget and no Supabase mutations occur.

Publication is atomic at Cloudflare Pages. The job must see the matching
release marker, public feed bytes, hosting and payment lock after upload;
otherwise it reports failed, not success. The verified feed artifact is saved
only after public checks pass. Disable the repository release variable to stop
automatic deployment. Use the existing Cloudflare deployment history to roll
back if a release is unhealthy. No independent deploy or credential grants
were performed by this patch.


## Single weekly quality entrypoint (review-only until separately approved)
The existing weekly Cloudflare workflow uses `weekly_deal_quality.py` for
reviewed local and national sources, region generation, validation and a ranked
gap queue. The former standalone local scout is manual-only; the daily gap
workflow retains its one daily discovery run rather than duplicating the
weekly exact-source refresh. No environment variables, schedules or deploy
permissions were activated by this patch.

Run it with an existing trusted published-town sitemap (not the placeholder
sitemap in the source tree), prior exact feed and prior national timestamps:
```sh
python scripts/local-offers/weekly_deal_quality.py --live   --sitemap /path/to/sitemap.xml --out /path/to/new-review-directory
```

The command uses a shared limit of 96 canonical official destination URLs and
480 seconds (only actual destination attempts; the underlying robots check
may involve additional HTTP traffic). The national and local stages have
shorter independent phase limits and share one cache across exact adapters
and subsequent discovery. Access denials/robots exclusion stop that hostname
for the run; no retries or alternative paths. URLs for different verified
store selections retain their distinct queries. Evidence less than seven days
old is retained without a re-fetch; expired fixed merchant campaigns and
disabled offers are not rechecked. A rotating quarter of due sources gives
newer and lower-priority sources a turn. Previous still-valid evidence survives
a failed check only until its earlier merchant expiration or 14-day
verification cap; changes do not invent a renewal.

The command saves `deal-quality.json` (coverage totals, explicit holds and
budget, refreshed count), `town-coverage.json` (six exact offers per town
goal, distinct standing menu/nearby/attraction buckets), and
`discovery-queue.json` / `chain-source-review.json` (official sources ranked
by real gaps). Current verified static directory presence may prioritize a
shared chain lead independently from store participation. Unknown-source
findings are private candidates, not public promotions; no guessed eligibility,
no unsupported coupons, no new copyrighted photo use. Existing independent
release-transition and preview gates remain.

The fixture entrypoint runs precisely the same logic with local HTML/lookup
fixtures and optional fixed test time, and never makes network calls:
```sh
python -m unittest discover -s scripts/local-offers -p 'test_*.py'
```
A synthetic invocation proves cache/cap, fresh and denied-source handling,
fixed merchant expiry, unchanged terms and switches, exact-vs-regional
classification, and candidate-only discovery. A separate offline run against
the previously verified compact mirror inventory reported 286 ready towns
(out of 312 configured; 26 not ready), 3 at the six-exact-savings target,
283 below, 271 with zero exact local promotions, and 1,682 missing exact
campaigns. These are source coverage gaps, not a claim of current live traffic.
The prior omission of Nevada from source sitemap parsing was also corrected.
