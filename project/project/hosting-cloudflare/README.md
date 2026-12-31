# Beezio Cloudflare Free release

The Pages release packages the existing application and its narrowly scoped API adapter. `package-free-release.sh` builds the production artifact with public browser-only Supabase settings. No service-role keys or provider credentials belong in this repository.

The current mode is **free-no-payment**. Shopper discovery and free seller onboarding remain available; paid checkout, capture, payouts and paid advertising are disabled. Existing data and legacy payment implementation are preserved for a separately verified future release.

Before promoting a new build, test the exact artifact on a non-production Pages branch, including town and national deals, expiration and location scope, seller signup, private listing access, image attribution, and disabled payment endpoints. Then verify the same artifact on the public domain. Keep the previous Pages release available for rollback.

The weekly deal release is disabled unless its explicit repository gate is enabled and scoped credentials are configured. See `scripts/local-offers/WEEKLY_CLOUDFLARE_RELEASE.md`. No deployment should use paid plans or activate payments.
