import { defineConfig } from 'vite';
export default defineConfig({
  build: { target: 'es2019', sourcemap: false, assetsInlineLimit: 0 },
  // Dev: forward /api to `php artisan serve`
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
  preview: { proxy: { '/api': 'http://127.0.0.1:8000' } },
});
