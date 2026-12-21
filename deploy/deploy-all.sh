#!/usr/bin/env bash
# One command, from your laptop: test, build web + APK, push to git, upload everything, update the server.
# Usage:  ./deploy/deploy-all.sh "commit message"
set -euo pipefail
cd "$(dirname "$0")/.."
S="${DEPLOY_HOST:-root@72.62.248.149}"
R=/var/www/html/salahslot
CONF=/etc/nginx/sites-available/salahslot.avinertech.cloud
APK=mobile/build/app/outputs/flutter-apk/app-release.apk
step() { printf '\n\033[1;36m▶ %s\033[0m\n' "$1"; }

grep -qs "^VITE_GA_ID=G-" .env || echo "⚠ No VITE_GA_ID in .env: website builds without Google Analytics."

step "API: sync source + tests"
rsync -a --exclude setup.sh --exclude README.md api-src/ api/
(cd api && php artisan test)

step "Website: tests + build"
npm ci --no-audit --no-fund
npm test
npm run build

step "Connector (MCP): tests against a mock are in mcp/test; sync prayer engine"
(cd mcp && npm run sync-engine && npm ci --no-audit --no-fund >/dev/null)

step "Android: analyze, test, build APK (production API)"
(cd mobile && ./setup.sh)

step "Git push"
git add -A
git commit -m "${1:-Deploy $(date +%F_%H%M)}" || echo "nothing to commit"
git push || echo "⚠ git push failed (continuing with direct upload)"

step "Upload website, API, APK"
ssh "$S" "mkdir -p $R/{dist,api,downloads}"
rsync -az --delete dist/ "$S:$R/dist/"
rsync -az --exclude vendor --exclude .env --exclude '*.log' --exclude 'database/*.sqlite' api/ "$S:$R/api/"
rsync -az --delete --exclude node_modules --exclude data mcp/ "$S:$R/mcp/"
scp "$APK" "$S:$R/downloads/salahslot.apk"
(cd "$(dirname "$APK")" && sha256sum app-release.apk | sed 's/app-release/salahslot/') | ssh "$S" "cat > $R/downloads/salahslot.apk.sha256"

step "Server: API update, NGINX headers (idempotent), reload"
ssh "$S" bash -s <<REMOTE
set -e
cd $R/api
composer install --no-dev -o --no-interaction
php artisan migrate --force
php artisan config:cache && php artisan route:cache && php artisan view:cache
chown -R www-data:www-data storage bootstrap/cache
chown -R root:www-data $R/downloads && chmod 750 $R/downloads && chmod 640 $R/downloads/*
# Edit the live NGINX file in place (certbot's SSL block stays intact)
sed -i 's/geolocation=()/geolocation=(self)/g' $CONF
grep -q googletagmanager $CONF || sed -i \
  -e "s#img-src 'self' data:;#img-src 'self' data: https://*.google-analytics.com https://*.googletagmanager.com;#g" \
  -e "s#script-src 'self';#script-src 'self' https://www.googletagmanager.com;#g" \
  -e "s#connect-src 'self' https://api-salahslot.avinertech.cloud;#connect-src 'self' https://api-salahslot.avinertech.cloud https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com;#g" \
  $CONF
# Connector: install production deps and restart (skipped until the one-time setup in mcp/README.md is done)
if systemctl list-unit-files | grep -q salahslot-mcp; then
  cd $R/mcp && npm ci --omit=dev --no-audit --no-fund && systemctl restart salahslot-mcp
fi
nginx -t
systemctl reload php8.4-fpm nginx
REMOTE

step "Check"
for u in https://salahslot.avinertech.cloud/ https://salahslot.avinertech.cloud/android/ https://salahslot.avinertech.cloud/download/salahslot.apk https://api-salahslot.avinertech.cloud/api/v1/health https://mcp-salahslot.avinertech.cloud/.well-known/oauth-authorization-server; do
  echo "$(curl -s -o /dev/null -w '%{http_code}' "$u")  $u"
done
printf '\n\033[1;32m✓ Deployed.\033[0m\n'
