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
