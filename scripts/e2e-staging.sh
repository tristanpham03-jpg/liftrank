#!/usr/bin/env bash
# Community browser flow (and optionally others) against the STAGING Supabase project only.
#   bash scripts/e2e-staging.sh                      # Flow AD (Community)
#   bash scripts/e2e-staging.sh flow-m flow-z        # plus chosen existing flows
#
# Reads .env.staging.local (ignored by git; never paste its values into chat). Next.js fills any variable that
# isn't set from .env.local — which points at PRODUCTION — so every service variable below is exported from the
# staging file or as an empty string, and the staging guard must accept the result before anything runs.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env.staging.local ] || { echo "Missing .env.staging.local"; exit 1; }

VARS=(NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY NEXT_PUBLIC_SUPABASE_ANON_KEY SUPABASE_SECRET_KEY
  SUPABASE_SERVICE_ROLE_KEY NEXT_PUBLIC_SITE_URL CRON_SECRET NEXT_PUBLIC_GOOGLE_AUTH_ENABLED APPLE_TEAM_ID
  R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET R2_ENDPOINT
  COMMUNITY_ENABLED COMMUNITY_FIXTURES VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY SBLIFT_STAGING_REF SBLIFT_PRODUCTION_REF STAGING_DB_URL)
for v in "${VARS[@]}"; do export "$v="; done
set -a; source .env.staging.local; set +a
export COMMUNITY_ENABLED=1 COMMUNITY_FIXTURES= COMMUNITY_E2E=1 NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3212 E2E_BASE_URL=http://127.0.0.1:3212

node scripts/staging-guard.mjs   # exits unless the target is the allow-listed staging project

echo "▶ Building against staging"
NEXT_DIST_DIR=.next-staging npx next build >/dev/null
NEXT_DIST_DIR=.next-staging npx next start -p 3212 -H 127.0.0.1 > .e2e-staging-server.log 2>&1 &
SERVER=$!
# On exit: stop the server, then remove test-pattern accounts — same environment, so still the guarded
# staging project (the guard above has already passed; it runs again here in case anything changed).
cleanup() {
  kill $SERVER 2>/dev/null || true
  node scripts/staging-guard.mjs >/dev/null && node scripts/cleanup-test-users.mjs --delete || echo "cleanup skipped"
}
trap cleanup EXIT
for _ in $(seq 1 60); do curl -sf -o /dev/null http://127.0.0.1:3212/login && break; sleep 1; done

npx playwright test flow-ad-community "$@"
