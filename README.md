# SalahSlot

Meeting planner that respects prayer times across time zones. Static site: Vite + vanilla JS + [adhan](https://github.com/batoulapps/adhan-js). No backend.

## Local

```bash
cd /var/www/html/salahslot
npm install
npm run dev      # http://localhost:5173
npm test         # engine unit tests
npm run build    # outputs dist/
```

## Structure

```
src/engine.js     scheduling logic (pure, tested)
src/cities.js     cities, time zones, default calculation methods
src/main.js       UI
deploy/nginx.conf server block
deploy/deploy.sh  build + release + atomic symlink swap
.github/workflows/deploy.yml  optional CI deploy on push to main
PLAN.md           product, launch and growth plan
```

## Deploy

See `deploy/SERVER.md` (NGINX only: web, API and APK download on avinertech.cloud).
