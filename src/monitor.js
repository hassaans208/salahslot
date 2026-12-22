// Error monitoring: loads Sentry only when VITE_SENTRY_DSN is set at build time (keeps the bundle small otherwise).
export function initMonitoring() {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn || /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
  import('@sentry/browser').then((Sentry) => {
    Sentry.init({
      dsn,
      environment: 'production',
      sendDefaultPii: false,          // never send IPs, cookies or user details
      tracesSampleRate: 0,
      beforeSend(event) {
        // scrub emails from messages
        const scrub = (s) => (typeof s === 'string' ? s.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]') : s);
        if (event.message) event.message = scrub(event.message);
        event.exception?.values?.forEach((v) => { v.value = scrub(v.value); });
        return event;
      },
    });
  }).catch(() => {});
}
