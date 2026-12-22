# SalahSlot Pro billing (Kelviq)

Free: planner, prayer-time blocking, Ramadan mode, 3 teams, 8 people/team, 3 AI overviews/day.
Pro ($3/mo or $29/yr): 50 teams, 50 people/team, 30 AI overviews/day.
Limits live in `api/.env` (FREE_TEAMS, FREE_MEMBERS, FREE_AI_DAILY, PRO_*), no code change needed.

## 1. Kelviq dashboard (start in Sandbox)
1. Product catalog → create product **SalahSlot Pro** with a plan whose identifier is `salahslot-pro`.
2. Add prices: Monthly US$3, Yearly US$29. Publish.
3. Settings → API Keys → copy the **Server API Key** (sandbox).
4. Webhooks → add endpoint `https://api-salahslot.avinertech.cloud/api/v1/billing/webhook`
   with events `subscription.created`, `subscription.updated`, `subscription.cancelled`,
   `subscription.paused`, `subscription.resumed`. Copy the signing secret (`kq_whsec_...`).

## 2. Server env (api/.env)
```
KELVIQ_SERVER_KEY=...
KELVIQ_WEBHOOK_SECRET=kq_whsec_...
KELVIQ_PLAN=salahslot-pro
KELVIQ_SANDBOX=true
```
Then `./deploy/deploy-all.sh "billing env"` (re-caches config).

## 3. Test
Website → sign in → **Go Pro** → pay with Kelviq test card → back on the site you should see **Pro ✓**.

## 4. Go live
Finish Kelviq's review + payout account (bank via Stripe Connect), recreate the product/plan/webhook
in Live mode, swap in the live key and secret, set `KELVIQ_SANDBOX=false`, deploy.
