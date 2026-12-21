// Theme: follows the system by default; the toggle remembers a manual choice.
// Loaded in <head> (not deferred) so there's no flash of the wrong theme.
(function () {
  var KEY = 'salahslot:theme';
  var root = document.documentElement;
  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function apply(t) { if (t === 'dark' || t === 'light') root.setAttribute('data-theme', t); else root.removeAttribute('data-theme'); }
  apply(saved());
  function isDark() {
    return root.getAttribute('data-theme') === 'dark' ||
      (!root.getAttribute('data-theme') && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('themeToggle');
    if (!btn) return;
    function label() { btn.textContent = isDark() ? '☀' : '☾'; btn.title = isDark() ? 'Light mode' : 'Dark mode'; }
    label();
    btn.addEventListener('click', function () {
      var next = isDark() ? 'light' : 'dark';
      apply(next); label();
      if (window.ssTrack) window.ssTrack('theme_toggle', { theme: next });
      try { localStorage.setItem(KEY, next); } catch (e) { /* private mode */ }
    });
  });
})();
