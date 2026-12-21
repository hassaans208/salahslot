#!/usr/bin/env bash
# Run ON THE SERVER after every push:  /var/www/html/salahslot/deploy/server-update.sh
# Pulls from GitHub, builds the website, updates the API. .env, vendor/, dist/ and downloads/ are never in git.
set -euo pipefail
cd /var/www/html/salahslot

echo "▶ git pull"
git fetch origin
git reset --hard origin/master

echo "▶ website build"
npm ci --no-audit --no-fund
npm run build

echo "▶ API"
cd api
composer install --no-dev --optimize-autoloader --no-interaction
php artisan migrate --force
php artisan config:cache && php artisan route:cache && php artisan view:cache
chown -R www-data:www-data storage bootstrap/cache

echo "▶ reload"
systemctl reload php8.4-fpm nginx
echo "✓ Deployed $(git -C /var/www/html/salahslot rev-parse --short HEAD)"
