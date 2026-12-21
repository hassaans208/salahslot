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
