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

Free claims require no billing configuration. To enable Growth and Dominance on the Stripe account used for directory subscriptions, configure these server-side Netlify variables.

| Name | Value |
| --- | --- |
| `STRIPE_DIRECTORY_SECRET_KEY` | Stripe API secret for the directory billing account |
| `STRIPE_DIRECTORY_GROWTH_PRICE_ID` | Active $29 USD monthly recurring price |
| `STRIPE_DIRECTORY_DOMINANCE_PRICE_ID` | Active $99 USD monthly recurring price |
| `STRIPE_DIRECTORY_WEBHOOK_SECRET` | Signing secret for the directory Stripe endpoint |

Register the Stripe endpoint at `https://beezio.co/.netlify/functions/directory-stripe-webhook` for `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated` and `customer.subscription.deleted`. Enable the Stripe Customer Portal for subscription management. Use test mode to verify activation, cancellation, and retry before configuring live prices. Stripe handles directory subscriptions. Existing marketplace checkout and payouts use their current configuration.
