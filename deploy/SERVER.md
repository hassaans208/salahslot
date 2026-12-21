# Deploy to 72.62.248.149

| | |
|---|---|
| Web | https://salahslot.avinertech.cloud → `/var/www/html/salahslot/dist` |
| API | https://api-salahslot.avinertech.cloud → `/var/www/html/salahslot/api/public` |
| APK | https://salahslot.avinertech.cloud/download/salahslot.apk (+ `.sha256`) → `/var/www/html/salahslot/downloads` |

DNS: two `A` records, `salahslot` and `api-salahslot` → `72.62.248.149`.

## 1. Local: build and upload
```bash
cd /var/www/html/salahslot
rsync -a --exclude setup.sh --exclude README.md api-src/ api/      # latest API code incl. CORS
npm ci && npm run build
(cd mobile && flutter build apk --release --dart-define=API_BASE=https://api-salahslot.avinertech.cloud/api/v1)
sha256sum mobile/build/app/outputs/flutter-apk/app-release.apk | sed 's#mobile/.*#salahslot.apk#' > /tmp/salahslot.apk.sha256

ssh root@72.62.248.149 'mkdir -p /var/www/html/salahslot/{dist,api,downloads}'
rsync -az --delete dist/ root@72.62.248.149:/var/www/html/salahslot/dist/
rsync -az --exclude vendor --exclude .env --exclude '*.log' --exclude 'database/*.sqlite' api/ root@72.62.248.149:/var/www/html/salahslot/api/
scp mobile/build/app/outputs/flutter-apk/app-release.apk root@72.62.248.149:/var/www/html/salahslot/downloads/salahslot.apk
scp /tmp/salahslot.apk.sha256 root@72.62.248.149:/var/www/html/salahslot/downloads/
scp deploy/nginx/*.conf root@72.62.248.149:/tmp/
```

## 2. Server: NGINX sites + symlinks + SSL
```bash
ssh root@72.62.248.149
cp /tmp/salahslot.avinertech.cloud.conf     /etc/nginx/sites-available/salahslot.avinertech.cloud
cp /tmp/api-salahslot.avinertech.cloud.conf /etc/nginx/sites-available/api-salahslot.avinertech.cloud
ln -sf /etc/nginx/sites-available/salahslot.avinertech.cloud     /etc/nginx/sites-enabled/salahslot.avinertech.cloud
ln -sf /etc/nginx/sites-available/api-salahslot.avinertech.cloud /etc/nginx/sites-enabled/api-salahslot.avinertech.cloud
ls /run/php/            # if not php8.4-fpm.sock, edit fastcgi_pass in the api conf
nginx -t && systemctl reload nginx
certbot --nginx -d salahslot.avinertech.cloud -d api-salahslot.avinertech.cloud --redirect
```

## 3. Server: API setup
```bash
cd /var/www/html/salahslot/api
cp -n .env.example .env          # first time only, then edit (below)
composer install --no-dev --optimize-autoloader --no-interaction
php artisan key:generate         # first time only
php artisan migrate --force
php artisan config:cache && php artisan route:cache && php artisan view:cache
chown -R www-data:www-data storage bootstrap/cache
chown -R root:www-data /var/www/html/salahslot/downloads
chmod 750 /var/www/html/salahslot/downloads && chmod 640 /var/www/html/salahslot/downloads/*
```

`.env` must have:
```
APP_ENV=production
APP_DEBUG=false
APP_URL=https://api-salahslot.avinertech.cloud
CORS_ALLOWED_ORIGINS=https://salahslot.avinertech.cloud
DB_CONNECTION=mysql   # plus DB_HOST, DB_DATABASE, DB_USERNAME, DB_PASSWORD
MAIL_MAILER=smtp      # plus MAIL_* from api-src/README.md
```

## 4. Check
```bash
curl -s https://api-salahslot.avinertech.cloud/api/v1/health        # {"ok":true}
curl -sI https://salahslot.avinertech.cloud | head -1                # 200
curl -sI https://salahslot.avinertech.cloud/download/salahslot.apk   # 200, attachment
curl -sI https://salahslot.avinertech.cloud/download/                # 404
```

Updates later: repeat step 1, then on the server run the `composer install`, `migrate` and `cache` lines from step 3.
