#!/usr/bin/env bash
# Creates a fresh Laravel app in ../api and copies the SalahSlot API files into it.
# Run once from salahslot/api-src:  ./setup.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
TARGET="$HERE/../api"

if [[ -d "$TARGET" ]]; then echo "$TARGET already exists"; exit 1; fi

composer create-project laravel/laravel "$TARGET" --no-interaction
cd "$TARGET"
php artisan install:api --without-migration-prompt --no-interaction   # adds Sanctum + routes/api.php
composer require firebase/php-jwt sentry/sentry-laravel --no-interaction   # Clerk token checks + error monitoring
# Report exceptions to Sentry (no-op until SENTRY_LARAVEL_DSN is set)
grep -q 'Sentry\\Laravel\\Integration' bootstrap/app.php || \
  perl -0pi -e 's/(->withExceptions\(function \(Exceptions \$exceptions\)(?:: void)? \{)/$1\n        \\Sentry\\Laravel\\Integration::handles(\$exceptions);/' bootstrap/app.php

# Overlay our files (routes, controllers, models, migration, tests)
rsync -a --exclude setup.sh --exclude README.md "$HERE/" "$TARGET/"

php artisan migrate --force
php artisan test
echo "API ready in $TARGET  →  run: php artisan serve"
