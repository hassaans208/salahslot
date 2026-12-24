#!/usr/bin/env bash
# Creates a fully populated SalahSlot account for Anthropic's connector reviewers.
# Usage: ./deploy/make-reviewer-account.sh reviewer@avinertech.com 'a-strong-password'
# The password is only sent to your own API; it is not stored in this repo.
set -euo pipefail
EMAIL="${1:?email}"; PASS="${2:?password}"
API="https://api-salahslot.avinertech.cloud/api/v1"
S="root@72.62.248.149"; R="/var/www/html/salahslot"
j() { curl -sf -H 'Accept: application/json' -H 'Content-Type: application/json' "$@"; }

TOKEN=$(j -X POST "$API/auth/register" -d "{\"name\":\"Claude Reviewer\",\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"device_name\":\"setup\"}" 2>/dev/null | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])' \
  || j -X POST "$API/auth/login" -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\",\"device_name\":\"setup\"}" | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')
A=(-H "Authorization: Bearer $TOKEN")

member() { # name city tz method madhab weekend
  echo "{\"name\":\"$1\",\"city\":\"$2\",\"prays\":true,\"method\":\"$4\",\"madhab\":\"$5\",\"start\":\"09:00\",\"end\":\"17:00\",\"weekend\":$6}"
}
OPTS='{"before":0,"after":20,"jumuah":true,"ramadan":false,"weekendOff":true}'
SS='["Sat","Sun"]'; FS='["Fri","Sat"]'
T1=$(j "${A[@]}" -X POST "$API/teams" -d "{\"name\":\"Product team\",\"data\":{\"length\":45,\"opts\":$OPTS,\"members\":[$(member Hassaan 'Lahore, Pakistan' Asia/Karachi Karachi Hanafi "$SS"),$(member Aisha 'Riyadh, Saudi Arabia' Asia/Riyadh UmmAlQura Shafi "$FS"),$(member Omar 'London, United Kingdom' Europe/London MuslimWorldLeague Shafi "$SS"),$(member Sara 'Toronto, Canada' America/Toronto NorthAmerica Shafi "$SS")]}}" | python3 -c 'import sys,json;print(json.load(sys.stdin)["data"]["id"])')
j "${A[@]}" -X POST "$API/teams" -d "{\"name\":\"Support rota\",\"data\":{\"length\":30,\"opts\":$OPTS,\"members\":[$(member Bilal 'Karachi, Pakistan' Asia/Karachi Karachi Hanafi "$SS"),$(member Mona 'Cairo, Egypt' Africa/Cairo Egyptian Shafi '["Fri","Sat"]'),$(member Yusuf 'Dubai, UAE' Asia/Dubai Dubai Shafi "$SS")]}}" >/dev/null

for d in 2 5; do
  START=$(date -u -d "+$d days 10:00" +%Y-%m-%dT%H:%M:00Z)
  j "${A[@]}" -X POST "$API/meetings" -d "{\"title\":\"Weekly sync $d\",\"starts_at\":\"$START\",\"length\":45,\"link\":\"https://meet.google.com/abc-defg-hij\",\"team_id\":$T1,\"view_tz\":\"Asia/Karachi\",\"send\":false,\"attendees\":[{\"name\":\"Hassaan\",\"city\":\"Lahore, Pakistan\",\"tz\":\"Asia/Karachi\"},{\"name\":\"Aisha\",\"city\":\"Riyadh, Saudi Arabia\",\"tz\":\"Asia/Riyadh\"},{\"name\":\"Omar\",\"city\":\"London, United Kingdom\",\"tz\":\"Europe/London\"}]}" >/dev/null
done
j "${A[@]}" -X PUT "$API/me/location" -d '{"lat":31.52,"lng":74.36,"tz":"Asia/Karachi","label":"Lahore"}' >/dev/null || true

# Pro for reviewers (no payment): set directly on the server
ssh "$S" "cd $R/api && php artisan tinker --execute=\"\\App\\Models\\User::where('email','$EMAIL')->update(['plan'=>'pro','plan_status'=>'active','plan_ends_at'=>null,'promo_opt_out'=>true]);\""
echo "Reviewer account ready: $EMAIL (Pro, 2 teams, 2 meetings, location set)."
