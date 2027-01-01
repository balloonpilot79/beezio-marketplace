#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${VITE_SUPABASE_URL:?production public Supabase URL required}"
: "${VITE_SUPABASE_ANON_KEY:?production publishable anonymous key required}"
export VITE_PAYMENTS_ENABLED=false VITE_BEEZIO_SERVICE_BOOKINGS=false VITE_BEEZIO_LOCAL_PICKUP=false
# Monetization scaffolds stay off in the free release; separately reviewed activation is required.
export VITE_ADVERTISING_INQUIRIES_ENABLED=false VITE_BEEZIO_CAMPAIGN_COLLECTOR_ENABLED=false VITE_BEEZIO_CAMPAIGN_REPORTING_ENABLED=false VITE_BEEZIO_B2B_DEPLOY_ENABLED=false
# Optional paired edge-proxy remains off unless separately enabled and measured.
export VITE_DIRECTORY_EDGE_PROXY_ENABLED="${VITE_DIRECTORY_EDGE_PROXY_ENABLED:-false}"
# Isolated review artifacts bake the Worker guard; missing/false runtime binding
# cannot reopen writes. Optional cache proxy is still explicitly gated.
isolated_define=false
readonly_define=false
diagnostic_define=false
mirror_define=false
production_mirror_define=false
export VITE_PRODUCTION_STATIC_MIRROR=false
export VITE_DIRECTORY_DIAGNOSTICS=false VITE_DIRECTORY_STATIC_MIRROR=false
unset VITE_DIRECTORY_MIRROR_TOWN_COUNT VITE_DIRECTORY_MIRROR_SCOPE_DESCRIPTION
if [[ "${BEEZIO_ISOLATED_CACHE_PREVIEW:-false}" == true ]]; then
  isolated_define=true
  if [[ "${BEEZIO_DIRECTORY_STATIC_MIRROR:-false}" == true ]]; then
    : "${BEEZIO_DIRECTORY_MIRROR_DIR:?Select reviewed offline mirror asset directory}"
    test -s "$BEEZIO_DIRECTORY_MIRROR_DIR/index.json"
    mirror_define=true
    export VITE_DIRECTORY_STATIC_MIRROR=true
    scope_info=$(node hosting-cloudflare/mirror-review-scope.mjs "$BEEZIO_DIRECTORY_MIRROR_DIR/index.json")
    export VITE_DIRECTORY_MIRROR_TOWN_COUNT="${scope_info%%|*}"
    export VITE_DIRECTORY_MIRROR_SCOPE_DESCRIPTION="${scope_info#*|}"
  fi
  export BEEZIO_READ_ONLY_PREVIEW=true VITE_DIRECTORY_EDGE_PROXY_ENABLED=true
  if [[ "${BEEZIO_ISOLATED_CACHE_DIAGNOSTIC:-false}" == true ]]; then
    diagnostic_define=true
    export VITE_DIRECTORY_DIAGNOSTICS=true
  fi
fi
# Production-capable mirror is an explicit, separately validated build mode.
# It must not be combined with a baked isolated/readonly review artifact.
# The same exact artifact is read-only on recognized Pages preview/alias hosts.
if [[ "${BEEZIO_PRODUCTION_STATIC_MIRROR:-false}" == true ]]; then
  [[ "$isolated_define" == false && "${BEEZIO_READ_ONLY_PREVIEW:-false}" != true && "${BEEZIO_ISOLATED_CACHE_DIAGNOSTIC:-false}" != true ]] || { echo "Production static mirror cannot use baked review flags" >&2; exit 1; }
  [[ "${BEEZIO_DIRECTORY_STATIC_MIRROR:-false}" == true && "$VITE_SUPABASE_URL" == "https://jzciypbdqkuwrepbfipx.supabase.co" ]] || { echo "Explicit production mirror and exact public project URL required" >&2; exit 1; }
  : "${BEEZIO_DIRECTORY_MIRROR_DIR:?Select exact retained mirror generation}"
  : "${BEEZIO_DIRECTORY_EXPECTED_TOWNS:?Expected verified full-town count required}"
  : "${BEEZIO_DIRECTORY_MIRROR_SHA256:?Expected reviewed mirror generation SHA256 required}"
  : "${BEEZIO_CATALOG_SITEMAP_RECEIPT:?Reviewed current public catalog sitemap receipt required}"
  : "${BEEZIO_CATALOG_SITEMAP_SHA256:?Exact reviewed public catalog sitemap SHA256 required}"
  catalog_receipt=$(PYTHONDONTWRITEBYTECODE=1 python ../../scripts/directory/catalog_sitemap_receipt.py --receipt "$BEEZIO_CATALOG_SITEMAP_RECEIPT" --expected-sha256 "$BEEZIO_CATALOG_SITEMAP_SHA256")
  mirror_receipt=$(PYTHONDONTWRITEBYTECODE=1 python ../../scripts/directory/verify_production_mirror.py --mirror "$BEEZIO_DIRECTORY_MIRROR_DIR" --expected-towns "$BEEZIO_DIRECTORY_EXPECTED_TOWNS" --expected-sha256 "$BEEZIO_DIRECTORY_MIRROR_SHA256")
  mirror_define=true
  production_mirror_define=true
  export VITE_DIRECTORY_STATIC_MIRROR=true VITE_PRODUCTION_STATIC_MIRROR=true VITE_DIRECTORY_EDGE_PROXY_ENABLED=false
  scope_info=$(node hosting-cloudflare/mirror-review-scope.mjs "$BEEZIO_DIRECTORY_MIRROR_DIR/index.json")
  export VITE_DIRECTORY_MIRROR_TOWN_COUNT="${scope_info%%|*}"
  export VITE_DIRECTORY_MIRROR_SCOPE_DESCRIPTION="${scope_info#*|}"
fi
if [[ "${BEEZIO_DIRECTORY_STATIC_MIRROR:-false}" == true && "$mirror_define" == false ]]; then echo "Static mirror mode requires an explicit review or production mode" >&2; exit 1; fi
if [[ "${BEEZIO_READ_ONLY_PREVIEW:-false}" == true ]]; then
  readonly_define=true
  export VITE_FREE_HOSTING_SIGNUP=false VITE_RELEASE_PREVIEW=true
else
  export VITE_FREE_HOSTING_SIGNUP=true VITE_RELEASE_PREVIEW=false
fi
npm run build
# Explicit isolated proof only; no network, auto-publish or production enable.
if [[ "$mirror_define" == true ]]; then
  test ! -e dist/__beezio-directory-mirror
  cp -a "$BEEZIO_DIRECTORY_MIRROR_DIR" dist/__beezio-directory-mirror
  test "$(find dist -type f | wc -l)" -le 20000
  if [[ "$production_mirror_define" == true ]]; then
    copied_receipt=$(PYTHONDONTWRITEBYTECODE=1 python ../../scripts/directory/verify_production_mirror.py --mirror dist/__beezio-directory-mirror --expected-towns "$BEEZIO_DIRECTORY_EXPECTED_TOWNS" --expected-sha256 "$BEEZIO_DIRECTORY_MIRROR_SHA256")
    [[ "$mirror_receipt" == "$copied_receipt" ]]
    printf '%s\n' "$copied_receipt" > dist/data/static-mirror-release.json
    cp "$BEEZIO_CATALOG_SITEMAP_RECEIPT" dist/data/public-catalog-sitemap.json
    copied_catalog=$(PYTHONDONTWRITEBYTECODE=1 python ../../scripts/directory/catalog_sitemap_receipt.py --receipt dist/data/public-catalog-sitemap.json --expected-sha256 "$BEEZIO_CATALOG_SITEMAP_SHA256")
    [[ "$catalog_receipt" == "$copied_catalog" ]]
  fi
fi
# Generate one static, item-specific social card for each current deal. No request-time image rendering.
./node_modules/.bin/esbuild scripts/build-free-deal-share-cards.ts --bundle --platform=node --format=esm --packages=external --outfile=.tmp-deal-share-build.mjs
node .tmp-deal-share-build.mjs
rm .tmp-deal-share-build.mjs
# The static homepage serves meaningful, crawler-readable text at zero Worker cost.
cp dist/home-entry.html dist/index.html
cat > dist/_redirects <<'ROUTES'
/demo-town /stores 301
/demo-town/* /stores 301
/plans /pricing 302
ROUTES
cat > dist/_headers <<'HEADERS'
/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
https://:project.pages.dev/*
  X-Robots-Tag: noindex, nofollow
HEADERS
if [[ "$mirror_define" == true ]]; then
  cat >> dist/_headers <<'MIRROR_HEADERS'
/__beezio-directory-mirror/index.json
  Cache-Control: public, max-age=30, must-revalidate
/__beezio-directory-mirror/:scope/index.json
  Cache-Control: public, max-age=30, must-revalidate
/__beezio-directory-mirror/:scope/:shard.json
  Cache-Control: public, max-age=30, must-revalidate
MIRROR_HEADERS
fi
cat > dist/_routes.json <<'ROUTEJSON'
{"version":1,"include":["/api/*","/.netlify/functions/*","/directory/*","/national-deals","/national-deals/","/site-index","/site-index/","/stores","/stores/","/store/*","/seller/*","/coupon-sitemap.xml","/sitemap.xml","/business-sitemap.xml","/__beezio/health","/__beezio/directory-public/*"],"exclude":[]}
ROUTEJSON
printf '\nSitemap: https://beezio.co/coupon-sitemap.xml\nSitemap: https://beezio.co/business-sitemap.xml\n' >> dist/robots.txt
./node_modules/.bin/esbuild hosting-cloudflare/free-pages.ts --bundle --platform=browser --format=esm --target=es2022 --minify --define:__BEEZIO_ISOLATED_CACHE_PREVIEW__="$isolated_define" --define:__BEEZIO_READ_ONLY_BUILD_PREVIEW__="$readonly_define" --define:__BEEZIO_ISOLATED_CACHE_DIAGNOSTIC__="$diagnostic_define" --define:__BEEZIO_DIRECTORY_STATIC_MIRROR__="$mirror_define" --define:__BEEZIO_PRODUCTION_STATIC_MIRROR__="$production_mirror_define" --outfile=dist/_worker.js
test -f dist/index.html && test -f dist/home-entry.html && test -s dist/_worker.js
if [[ "$mirror_define" == true ]]; then test "$(find dist -type f | wc -l)" -le 20000; fi
