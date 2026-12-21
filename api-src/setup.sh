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

# Overlay our files (routes, controllers, models, migration, tests)
rsync -a --exclude setup.sh --exclude README.md "$HERE/" "$TARGET/"

php artisan migrate --force
php artisan test
echo "API ready in $TARGET  →  run: php artisan serve"
