# Phase 1: Foundations + Clerk

What's new:
- **Google, GitHub and Microsoft sign-in** (Clerk) on the website, Android app and Claude connector. Email and password still work, and a Clerk login with the same **verified** email lands in the same account.
- **Invite emails are sent by a queue worker**, so scheduling stays fast and failed sends retry.
- **The connector stores tokens in SQLite** (`/var/lib/salahslot-mcp/connector.db`). The old `store.json` is imported automatically, so nobody has to reconnect.
- **Nightly backups**, **daily log rotation**, and **Sentry** error monitoring (API, website, connector).

## 1. Clerk dashboard (dashboard.clerk.com)
1. Create an application "SalahSlot". Under **SSO connections** (or Social connections), turn on **Google, GitHub, Microsoft**. Turn off Clerk's own email/password if you like, because SalahSlot already has its own.
2. **Development instance** (to test): copy the `pk_test_…` and `sk_test_…` keys.
3. **Production instance** (go live): Clerk asks for a domain. Use `avinertech.cloud` and add the DNS records it shows (CNAMEs like `clerk`, `accounts`, `clkmail`; they override your `*` record). For production, each provider needs your own OAuth app:
   - Google: Cloud Console → SalahSlot project → Credentials → new OAuth client (Web) with the redirect URI Clerk shows.
   - GitHub: Settings → Developer settings → OAuth Apps → New, with Clerk's callback URL.
   - Microsoft: Entra admin center → App registrations → New, "Accounts in any organizational directory and personal Microsoft accounts", with Clerk's redirect URI.
4. **Allowed origins / redirect URLs:** add `https://salahslot.avinertech.cloud` (and `http://localhost:5173` for local).

## 2. Keys
**Laptop `.env`** (website build):
```
VITE_GA_ID=G-XXXXXXXXXX
VITE_CLERK_PUBLISHABLE_KEY=pk_live_xxx
VITE_SENTRY_DSN=https://...@o0.ingest.sentry.io/0      # Sentry project "salahslot-web" (browser JS)
```
**Server `api/.env`** (add):
```
CLERK_PUBLISHABLE_KEY=pk_live_xxx
CLERK_SECRET_KEY=sk_live_xxx
CLERK_AUTHORIZED_PARTIES=https://salahslot.avinertech.cloud
QUEUE_CONNECTION=database
LOG_CHANNEL=daily
LOG_DAILY_DAYS=14
SENTRY_LARAVEL_DSN=https://...@o0.ingest.sentry.io/0   # Sentry project "salahslot-api" (Laravel)
```
**Connector** (optional): uncomment `SENTRY_DSN` in `/etc/systemd/system/salahslot-mcp.service`, then run `systemctl daemon-reload && systemctl restart salahslot-mcp`.

## 3. Local: add the new PHP packages to your existing api/ (once)
```bash
cd /var/www/html/salahslot
rsync -a --exclude setup.sh --exclude README.md api-src/ api/
cd api
composer require firebase/php-jwt sentry/sentry-laravel --no-interaction
grep -q 'Sentry\\Laravel\\Integration' bootstrap/app.php || perl -0pi -e 's/(->withExceptions\(function \(Exceptions \$exceptions\)(?:: void)? \{)/$1\n        \\Sentry\\Laravel\\Integration::handles(\$exceptions);/' bootstrap/app.php
php artisan migrate && php artisan test
```

## 4. Server: one-time installs
```bash
ssh root@72.62.248.149
# queue worker for emails
cp /tmp/salahslot-queue.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now salahslot-queue
# nightly backups at 03:17
cp /tmp/salahslot-backup /usr/local/bin/salahslot-backup && chmod 700 /usr/local/bin/salahslot-backup
echo '17 3 * * * root /usr/local/bin/salahslot-backup >> /var/log/salahslot-backup.log 2>&1' > /etc/cron.d/salahslot-backup
/usr/local/bin/salahslot-backup && ls -lh /var/backups/salahslot
```
(Copy the two files first from the laptop: `scp deploy/salahslot-queue.service root@72.62.248.149:/tmp/` and `scp deploy/backup.sh root@72.62.248.149:/tmp/salahslot-backup`.)
