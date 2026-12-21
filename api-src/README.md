# SalahSlot API (Laravel + Sanctum)

The files here are copied into a fresh Laravel app by `setup.sh`.

## Local
```bash
cd /var/www/html/salahslot/api-src && ./setup.sh   # creates ../api, migrates (SQLite), runs tests
cd ../api && php artisan serve                     # http://127.0.0.1:8000
cd .. && npm run dev                               # web on :5173, /api is proxied to :8000
```

## Production (MySQL)
In `api/.env` set `APP_ENV=production`, `APP_DEBUG=false`, `APP_URL=https://salahslot.avinertech.cloud` and the `DB_*` values, see `../deploy/SERVER.md`.

## Endpoints (`/api/v1`, JSON, `Authorization: Bearer <token>`)
| Method | Path | Auth |
|---|---|---|
| POST | /auth/register `{name,email,password,device_name}` | – |
| POST | /auth/login `{email,password,device_name}` | – |
| POST | /auth/logout | ✓ |
| GET | /me | ✓ |
| DELETE | /me `{password}` | ✓ |
| GET/POST | /teams | ✓ |
| GET/PUT/DELETE | /teams/{id} | ✓ |
| POST/DELETE | /teams/{id}/share | ✓ |
| GET | /shared/{token} | – |

Team `data` = `{length, opts:{before,after,jumuah,ramadan,weekendOff}, members:[{name,city,prays,method,madhab,start:"HH:MM",end:"HH:MM",weekend:[]}]}`. The web and the mobile app use the same format.

## Meetings + email invites
| Method | Path | |
|---|---|---|
| GET | /meetings | upcoming |
| POST | /meetings `{title,starts_at(ISO UTC),length,link?,team_id?,view_tz,attendees:[{name,email?,city,tz}],send?}` | `send:true` emails attendees |
| GET/DELETE | /meetings/{id} | |
| POST | /meetings/{id}/send | resend invites |

Invites: one email per attendee with their own local time, a join button for Meet/Teams/Zoom, and an `invite.ics` file. Never sent to the organizer. Limit: 100 emails per user per day.

### Email setup (.env)
Brevo free tier example (300 emails/day):
```
MAIL_MAILER=smtp
MAIL_HOST=smtp-relay.brevo.com
MAIL_PORT=587
MAIL_USERNAME=your-brevo-login
MAIL_PASSWORD=your-brevo-smtp-key
MAIL_FROM_ADDRESS=invites@avinertech.com
MAIL_FROM_NAME="SalahSlot"
```
Add SPF/DKIM DNS records for avinertech.com from the provider's dashboard, or invites will land in spam.
Local testing: keep `MAIL_MAILER=log` and read `storage/logs/laravel.log`.

## My day: AI overview, location, Google Calendar
| Method | Path | |
|---|---|---|
| PUT/DELETE | /me/location `{lat,lng,tz,label}` | optional, rounded to ~1 km |
| POST | /google/connect → `{url}` | open the URL in a browser |
| GET | /google/callback | Google redirects here (public, encrypted state) |
| DELETE | /google | disconnect + revoke |
| POST | /google/sync | push upcoming meetings |
| GET | /day?date=YYYY-MM-DD&tz= | SalahSlot meetings + Google events |
| POST | /ai/overview `{date,tz,prayers?}` | Gemini summary (cached 30 min, 30/day per user) |

Privacy: Gemini only receives meeting titles, names, cities and times (never emails or links). The Google refresh token is stored encrypted. Scopes: `openid email calendar.events`. Events are added with `sendUpdates=none`, because SalahSlot already emails the invites.

### .env
```
FRONTEND_URL=https://salahslot.avinertech.cloud
GEMINI_API_KEY=...            # https://aistudio.google.com/apikey
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_DAILY_LIMIT=30
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=https://api-salahslot.avinertech.cloud/api/v1/google/callback
```

### Google Cloud setup (once)
1. console.cloud.google.com → new project "SalahSlot".
2. APIs & Services → Library → enable **Google Calendar API**.
3. OAuth consent screen → External → app name, support email, domain `avinertech.cloud`, links to `https://salahslot.avinertech.cloud/about/`. Scopes: `openid`, `email`, `.../auth/calendar.events`. Add yourself as a test user.
4. Credentials → Create OAuth client ID → Web application → Authorized redirect URIs:
   - `https://api-salahslot.avinertech.cloud/api/v1/google/callback`
   - `http://127.0.0.1:8000/api/v1/google/callback` (local)
5. Put the client ID and secret in `.env`, then run `php artisan config:cache`.

While the app is in "Testing", only the test users you add can connect (up to 100). `calendar.events` is a sensitive scope, so going public needs Google's verification (a privacy policy page and a short demo video).
