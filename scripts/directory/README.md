# Beezio static directory pilot

The default first run includes Ottumwa, Iowa, Daytona Beach, Florida, and Fort Lauderdale, Florida. Oskaloosa remains available as an individual run. The standalone directory reads static Supabase Storage files. Town-page links are enabled per published market.

## GitHub Actions setup

In [Actions variables](https://github.com/balloonpilot79/beezio-marketplace/settings/variables/actions), add this repository variable.

| Name | Value |
| --- | --- |
| `DIRECTORY_SUPABASE_URL` | `https://jzciypbdqkuwrepbfipx.supabase.co` for the Beezio.co Supabase project |

In [Actions secrets](https://github.com/balloonpilot79/beezio-marketplace/settings/secrets/actions), add these repository secrets.

| Name | Value |
| --- | --- |
| `DIRECTORY_SUPABASE_ANON_KEY` | The project's publishable API key (`sb_publishable_…`) or legacy `anon` key |
| `DIRECTORY_PUBLISHER_EMAIL` | Email of the dedicated Supabase Auth directory publisher |
| `DIRECTORY_PUBLISHER_PASSWORD` | Password of that dedicated publisher |
| `DIRECTORY_OVERPASS_URL` | Optional HTTPS interpreter URL for a permitted replacement endpoint |

The workflow signs in as the dedicated publisher and uses its user access token. Supabase Storage grants depend on the publisher's server-managed role flag. Use the publishable/anon key for the API key field. A service-role key would bypass these policies.

## Supabase setup

1. Verify [`20261204160801_directory_pilot_storage.sql`](../../project/project/supabase/migrations/20261204160801_directory_pilot_storage.sql) is applied in the target Supabase project's migration history. It creates the two directory buckets and the scoped writer policies. This version was applied to Beezio.co through the Supabase migration API.
2. In **Authentication → Users**, create a dedicated email/password user and confirm it. Copy its User UID. In SQL Editor, run the query below after replacing the placeholder with that User UID. Verify that it returns exactly one row with `directory_publisher` set to `true`. This preserves other server-managed metadata. A new sign-in picks up the flag.

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
  || jsonb_build_object('directory_publisher', true)
where id = '<PUBLISHER_USER_UID>'::uuid
returning id, raw_app_meta_data ->> 'directory_publisher' as directory_publisher;
```

## Run and verify

- Use **Beezio directory pilot → Run workflow** after merge. Leave **Market** on `pilot` and **Publish** unchecked to validate all three markets in one run. Each category query has a 120-second Overpass timeout and 150-second HTTP timeout. The runner spaces requests and retries each failed batch up to twice. It stops publication if any market fails validation.
- The pilot defaults to [Private.coffee's Overpass instance](https://overpass.private.coffee/), which allows commercial use. If Overpass is unavailable, choose **Source = geofabrik** to use the equivalent OSM regional PBF extracts and the same category and city-boundary filters. The workflow downloads approximately 800 MB for the full pilot. Use the optional Overpass secret if you have a permitted replacement Overpass endpoint. Netlify builds and browsers never fetch Overpass.
- Re-run with the same source and **Publish** checked after verifying the public artifact. Check the three public manifests and URLs under `/local-directory/index.html?market=MARKET_SLUG`. Set Netlify's build-time `VITE_DIRECTORY_PILOT_MARKETS` to `ottumwa-ia,daytona-beach-fl,fort-lauderdale-fl` when the feeds are ready. Changing that variable requires one deploy. Later snapshot refreshes use Storage.
- From an external dev workspace, install `scripts/directory/requirements.txt`, run `python -m unittest discover -s scripts/directory`, and run `python scripts/directory/ingest.py --market pilot --output directory-output` to test without publishing. The optional `--registry` export covers Census incorporated-place summaries at 10,000 people or above. Review minor civil divisions and consolidated-city footprints separately before expanding the registry.
- Empty or incomplete pulls never replace existing manifests. A listing count decline over 30% requires review. The directory carries OpenStreetMap attribution and stays out of search indexes during this pilot. Keep refreshes manual until usage, retention and source capacity are verified.

## Business claims

Claim buttons appear on imported listings in the existing town views. Merchant requests use a confirmed Beezio email and attach only the chosen listing from the current public snapshot. The owner can track the request in **My business claims**. An active Beezio admin verifies ownership in **Admin → Directory claims** and records how it was verified. Approval links the listing to the claimant’s store and enables merchant access. Existing storefront data is preserved.

Free claims are available while billing is being configured. Directory subscriptions use the existing live PayPal REST app credentials. Configure these additional server-side Netlify variables.

| Setting | Value |
| --- | --- |
| `PAYPAL_DIRECTORY_GROWTH_PLAN_ID` | Active PayPal subscription plan with one unlimited $29 USD monthly cycle |
| `PAYPAL_DIRECTORY_DOMINANCE_PLAN_ID` | Active PayPal subscription plan with one unlimited $99 USD monthly cycle |
| `PAYPAL_DIRECTORY_WEBHOOK_ID` | ID of the directory webhook registered on the same live PayPal REST app |

Create plans without setup fees or trial periods. Register `https://beezio.co/.netlify/functions/directory-paypal-webhook` on the live PayPal REST app for `BILLING.SUBSCRIPTION.ACTIVATED`, `BILLING.SUBSCRIPTION.UPDATED`, `BILLING.SUBSCRIPTION.SUSPENDED`, `BILLING.SUBSCRIPTION.CANCELLED` and `BILLING.SUBSCRIPTION.EXPIRED`. Merchants manage active subscriptions in their PayPal Automatic Payments.

## Scheduled municipality rollout

The directory workflow runs on the default branch every two hours at minute 13 UTC. It reads the Census registry of eligible incorporated places with at least 10,000 residents and builds up to three markets per run. A private checkpoint in `directory-source` advances after every attempt. Jacksonville, Miami, Tampa, Orlando, St. Petersburg, Tallahassee, Sarasota, and Naples go first. The workflow then attempts the rest of Florida before first-time expansion to other states. It downloads and scans each selected state’s Geofabrik extract once per run. Downloads retry before using an OpenStreetMap France state extract where one is published. Scheduled rollout uses state extracts throughout. It defers failures for one week and schedules successful markets for refresh after 180 days.

Apply the directory PayPal and rollout migration before enabling publication. The rollout reuses the pilot publisher settings above. Set the production build variable `VITE_DIRECTORY_PILOT_MARKETS` to `*` to display imported businesses as their static town feeds are published. A manual run with market `rollout` and Publish enabled advances the same queue. With Publish off, it runs an initial-batch dry run.

## Introductory membership referral commission

The fixed 50% applies to the first qualifying Growth or Dominance membership payment and every qualifying paid renewal for the life of that subscription. Commission is based on the subscription price before tax. Refunded, reversed, and disputed sales do not qualify. The rate and agent are locked before PayPal checkout. Once enabled, the payout job sends qualifying credits after the 14-day hold to verified PayPal recipients. Daily Deals and Featured Business placements are outside the commission program.

In addition to the lifecycle events above, configure the member billing webhook for `PAYMENT.SALE.COMPLETED`, `PAYMENT.SALE.REFUNDED`, `PAYMENT.SALE.REVERSED`, and `CUSTOMER.DISPUTE.CREATED`. Use the same approved live PayPal app to receive subscription payments and submit payouts. `PAYPAL_DIRECTORY_COMMISSION_PAYOUTS_ENABLED=true` enables automatic commission payouts when the directory PayPal configuration is present. The existing global payout pause also applies.

### Town search visibility

The directory publisher verifies and reads the versioned category objects before
marking a town ready for `/sitemap.xml`. The same preview (up to 24 business
names, categories and available street addresses) is shown in the page's initial
HTML. When two or three short listing names fit, the description uses them.
The same-state nearby links use TIGER representative points from the marketplace
manifest, show only populated towns, and are capped at five within 75 miles.
Towns need 15 distinct local records; below that threshold the page still
works and can appear in the human Site Index, but is not submitted. The existing
React directory, claim flow, and listing data are unchanged.

For rollout, the existing directory Site Index job backfills up to 60
unprocessed towns per run, using the normal publisher credentials. Prioritize
that run alongside approval of the edge deployment. In a staggered rollout the
edge reads at most eight existing public category objects for an older town.
A failed or incomplete read leaves prior HTML untouched, not `noindex`.
If the publisher's SEO write fails, the 3-town batch still publishes as before
and the Site Index job retries missing SEO metadata. Inspect the Daytona Beach
HTML title, business rows, and canonical URL without JavaScript after deploying,
and check that its canonical route appears in `/sitemap.xml`. Check an
unpopulated page for `noindex,follow` and absence from the sitemap. This makes
pages crawlable; it does not guarantee indexing or search rank.

No new metered Supabase database queries, merchant data, or media uploads.
Directory claims, city home URLs, existing specials, event/deal/business update
detail shares and their social images keep their current route behavior.

### Optional IndexNow change notifications (disabled by default)

For participating search engines, IndexNow complements the existing sitemap.
It does not promise crawling, indexing, or Google Search visibility. See the
[official IndexNow protocol](https://www.indexnow.org/documentation) and
[FAQ](https://www.indexnow.org/faq).

After review, configure a fresh `INDEXNOW_KEY` GitHub Actions secret (8–128
alphanumeric/dash characters) and the explicit `INDEXNOW_ENABLED=true`
repository variable. Include the root ownership text file in the next approved
production deploy. Confirm that `https://beezio.co/<key>.txt` returns precisely
the key over HTTPS. Never expose publisher credentials or use an alternate host.

The existing external publisher queues only canonical eligible town/business
URLs whose visible directory content or sitemap eligibility actually changed
during a new validated publication. Timestamp/version-only refreshes do not
generate notifications; historical backfill is intentionally excluded. New towns
are treated identically to existing ones. A business removed during refresh or a
town that falls below the existing indexing threshold is notified at its
existing canonical URL. The automatic job submits at most one 10,000-URL batch
per Site Index run, only after verifying the actual production root key file.
The existing private rollout checkpoint keeps pending URLs across failures and
retries on a later run; invalid keys and HTTP failure do not erase pending
URLs. The queue uses existing publisher permission and serialized workflows,
with no new runtime API, database tables, or Netlify deploys per town.

Only content published through this directory snapshot workflow is covered;
editorial updates delivered by a separate application deploy are outside this
hook. Current town deletions are not a supported directory rollout operation.
Disable the variable to stop submitting while retaining existing queue state.
No automatic submissions occur without the explicit enable switch and key.
