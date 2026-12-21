# Git-based deploy

- `api/` (complete Laravel app) and everything else live in git. `api-src/` is only the original overlay and isn't needed any more.
- Never in git: `.env`, `vendor/`, `node_modules/`, `dist/`, `mobile/build/`, the APK, keystores.
- Server: `git pull` → `deploy/server-update.sh` builds the website and updates the API.
- APK: built locally (Flutter isn't installed on the server) and uploaded with `scp`.
