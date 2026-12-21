// Google Analytics 4 loader + tiny event API. No-op unless a real G- ID is set at build time.
// Privacy: no ads signals, no personalization, never send names/emails.
(function () {
  var meta = document.querySelector('meta[name="ga-id"]');
  var id = meta && meta.content;
  var queue = [];
  window.ssTrack = function (name, params) { queue.push([name, params]); };
  if (!id || !/^G-[A-Z0-9]+$/.test(id)) return;
  if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return; // don't track local dev

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag('js', new Date());
  gtag('config', id, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    page_title: document.title,
  });
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
  document.head.appendChild(s);

  var clean = function (v) { return typeof v === 'string' ? v.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[email]').slice(0, 100) : v; };
  window.ssTrack = function (name, params) {
    var p = {};
    for (var k in params || {}) p[k] = clean(params[k]);
    gtag('event', name, p);
  };
  queue.forEach(function (e) { window.ssTrack(e[0], e[1]); });

  // Failures: uncaught JS errors and promise rejections
  window.addEventListener('error', function (e) {
    window.ssTrack('exception', { description: (e.message || 'error') + ' @ ' + (e.filename || '').split('/').pop() + ':' + e.lineno, fatal: false });
  });
  window.addEventListener('unhandledrejection', function (e) {
    window.ssTrack('exception', { description: 'unhandled: ' + ((e.reason && e.reason.message) || e.reason), fatal: false });
  });
  // Declarative click tracking: <a data-track="event_name" data-track-label="...">
  document.addEventListener('click', function (e) {
    var el = e.target.closest && e.target.closest('[data-track]');
    if (el) window.ssTrack(el.getAttribute('data-track'), { label: el.getAttribute('data-track-label') || el.textContent.trim().slice(0, 40), page: location.pathname });
  });
})();
