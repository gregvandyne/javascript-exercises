/* "Oomba is updating" (docs/decisions.md "Deploys: the Oomba is updating screen (3 Dec 2026)").
 * Every deploy stops the one server for about 80 to 100 s, and meanwhile Render's edge answers every request with its own
 * 502 (sometimes 503 or 504). Nothing on the server can answer then, so this lives in the browser:
 *   - Pages already open: a same-origin fetch that gets an outage answer (502/503/504 the app did not send itself, or a
 *     network error) shows a calm bar ("Oomba is updating. Back in a moment...", role=status), polls GET /health with
 *     backoff (1 s, 2 s, 4 s, then every 8 s) until it answers 200, then hides the bar. A GET or HEAD is tried once more
 *     after that and its caller gets that answer; POST, PUT, PATCH, DELETE and the rest are never tried again (the caller
 *     gets the outage answer as before). Cross-origin requests and aborted ones pass through untouched.
 *     "The app did not send itself": the app marks its own answers (X-Oomba: app, server/app.js), so its MAINTENANCE_MODE
 *     page and an API's own 503 are answers, not outages; only the edge's are.
 *   - New page loads: registers /sw-updating.js (scope /), which shows /updating.html when a page load gets an outage
 *     answer, and reloads into the real page once /health answers.
 * Loaded on every page (views/layout.js, views/lp-shell.js) before the page's own scripts, so their fetches go through
 * it. The bar's words come from the script tag's data-msg (the site's t(), layout.updating.bar). Websockets are not
 * touched (live-common.js and manip-room.js reconnect by themselves). Game frames run on another origin and never load
 * this. Classic script, no globals but __oombaUpdating (the pure parts, for tests/unit/updating.test.js).
 *
 * Kill switch: set SW_ON to false and every page unregisters the worker on its next load; the worker has its own
 * (KILL in public/sw-updating.js). */
(function () {
  'use strict';
  var SW_ON = true;
  var W = typeof window !== 'undefined' ? window : null;
  if (!W || W.__oombaUpdating) return;

  var OUTAGE = { 502: 1, 503: 1, 504: 1 };
  var STEPS = [1000, 2000, 4000, 8000];
  var MAX_WAIT = 3 * 60 * 1000;   // a caller waits at most this long for its one retry, then gets the first answer

  /** Is this answer the edge's "the server is down" (not one the app sent itself)? */
  function isOutage(status, marked) { return !!OUTAGE[status] && !marked; }
  /** The wait before health check n (0-based): 1 s, 2 s, 4 s, then 8 s every time. */
  function delay(n) { return STEPS[Math.min(n, STEPS.length - 1)]; }
  /** May this request be sent once more? GET and HEAD only. */
  function retryable(method) { var m = String(method || 'GET').toUpperCase(); return m === 'GET' || m === 'HEAD'; }
  /** The request's address and method, and whether it is ours (same origin), from fetch's own arguments. */
  function describe(input, init, base) {
    var url = input && typeof input === 'object' && 'url' in input ? input.url : String(input);
    var method = (init && init.method) || (input && typeof input === 'object' && input.method) || 'GET';
    var same = false; try { same = new URL(url, base).origin === new URL(base).origin; } catch (e) { same = false; }
    return { url: url, method: String(method).toUpperCase(), same: same, retry: same && retryable(method) };
  }
  var isAbort = function (e) { return !!e && e.name === 'AbortError'; };

  /**
   * The bar and the health loop. deps: fetch (the page's own, unwrapped), setTimeout, show(), hide(). One loop at a time:
   * every outage while it runs joins it. -> { outage(), wait(signal) -> Promise<bool>, state() 'up' | 'down' }.
   */
  function watch(deps) {
    var down = false, waiters = [], tries = 0;
    function back() {
      down = false; tries = 0; deps.hide();
      var w = waiters; waiters = []; w.forEach(function (f) { f(true); });
    }
    function poll() {
      deps.setTimeout(function () {
        var p; try { p = deps.fetch('/health', { cache: 'no-store', credentials: 'same-origin' }); } catch (e) { p = Promise.reject(e); }
        Promise.resolve(p).then(function (r) { return r && r.status === 200; }, function () { return false; })
          .then(function (ok) { if (ok) back(); else { tries++; poll(); } });
      }, delay(tries));
    }
    function outage() { if (down) return; down = true; tries = 0; deps.show(); poll(); }
    /** Resolves true once the server is back, false after maxWait; rejects if the caller's signal aborts. */
    function wait(signal, maxWait) {
      if (!down) return Promise.resolve(true);
      return new Promise(function (resolve, reject) {
        var done = false;
        function finish(v) { if (done) return; done = true; var i = waiters.indexOf(finish); if (i >= 0) waiters.splice(i, 1); resolve(v); }
        waiters.push(finish);
        deps.setTimeout(function () { finish(false); }, maxWait || MAX_WAIT);
        if (signal) {
          if (signal.aborted) { done = true; return reject(signal.reason || abortError()); }
          signal.addEventListener('abort', function () { if (done) return; done = true; var i = waiters.indexOf(finish); if (i >= 0) waiters.splice(i, 1); reject(signal.reason || abortError()); });
        }
      });
    }
    return { outage: outage, wait: wait, state: function () { return down ? 'down' : 'up'; } };
  }
  function abortError() { try { return new DOMException('The operation was aborted.', 'AbortError'); } catch (e) { var x = new Error('aborted'); x.name = 'AbortError'; return x; } }

  /** fetch, wrapped. orig: the page's own fetch; w: a watch(). base: the page's address (its origin is "ours"). */
  function wrap(orig, w, base) {
    function marked(res) { try { return !!(res.headers && res.headers.get('X-Oomba')); } catch (e) { return false; } }
    function check(res) { if (res && isOutage(res.status, marked(res))) w.outage(); return res; }
    function checkErr(e) { if (!isAbort(e)) w.outage(); throw e; }
    return function oombaFetch(input, init) {
      var d = describe(input, init, base());
      if (!d.same) return orig.apply(W, arguments);
      var signal = (init && init.signal) || (input && typeof input === 'object' && input.signal) || null;
      // A Request can be read only once: keep a copy for the retry (a GET or HEAD has no body, so this is cheap).
      var again = null;
      if (d.retry && input && typeof input === 'object' && typeof input.clone === 'function') { try { again = input.clone(); } catch (e) { again = null; } }
      var args = arguments;
      var retry = function () { return orig.call(W, again || input, init).then(check, checkErr); };
      return orig.apply(W, args).then(function (res) {
        if (!res || !isOutage(res.status, marked(res))) return res;
        w.outage();
        if (!d.retry) return res;
        return w.wait(signal).then(function (ok) { return ok ? retry() : res; });
      }, function (e) {
        if (isAbort(e)) throw e;
        w.outage();
        if (!d.retry) throw e;
        return w.wait(signal).then(function (ok) { if (!ok) throw e; return retry(); });
      });
    };
  }

  var api = { isOutage: isOutage, delay: delay, retryable: retryable, describe: describe, watch: watch, wrap: wrap, SW_ON: SW_ON };
  W.__oombaUpdating = api;
  if (typeof document === 'undefined' || typeof W.fetch !== 'function') return;

  var me = document.currentScript;
  var msg = (me && me.getAttribute('data-msg')) || 'Oomba is updating. Back in a moment…';
  var bar = null;
  function show() {
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'oomba-updating'; bar.setAttribute('role', 'status'); bar.setAttribute('aria-live', 'polite');
      var s = bar.style;
      s.position = 'fixed'; s.top = 'max(12px, env(safe-area-inset-top))'; s.left = '50%'; s.transform = 'translateX(-50%)';
      s.zIndex = '2147483000'; s.maxWidth = 'calc(100vw - 32px)'; s.boxSizing = 'border-box';
      s.padding = '10px 18px'; s.borderRadius = '999px'; s.font = '600 16px/1.4 var(--font, system-ui, sans-serif)';
      s.background = 'var(--text, #141414)'; s.color = 'var(--bg, #FFFDF2)'; s.boxShadow = '0 6px 20px rgba(20,20,20,.25)';
      s.textAlign = 'center'; s.pointerEvents = 'none';
      (document.body || document.documentElement).appendChild(bar);
    }
    bar.textContent = msg; bar.hidden = false; bar.setAttribute('data-state', 'down');
  }
  function hide() { if (!bar) return; bar.hidden = true; bar.textContent = ''; bar.setAttribute('data-state', 'up'); }

  var orig = W.fetch;
  var w = watch({ fetch: function (u, o) { return orig.call(W, u, o); }, setTimeout: function (f, ms) { return W.setTimeout(f, ms); }, show: show, hide: hide });
  api.state = w.state;
  W.fetch = wrap(orig, w, function () { return W.location.href; });

  // The worker for new page loads. Not in automated browsers (the test suites route requests themselves, and a worker
  // would answer page loads first) unless a test asks for it (window.__oombaUpdatingSW, tests/unit/updating-browser.test.js).
  var sw = W.navigator && W.navigator.serviceWorker;
  if (!sw || !W.isSecureContext) return;
  W.addEventListener('load', function () {
    try {
      if (!SW_ON) {
        sw.getRegistrations().then(function (rs) { rs.forEach(function (r) { var a = r.active || r.waiting || r.installing; if (a && /\/sw-updating\.js(\?|$)/.test(a.scriptURL)) r.unregister(); }); }).catch(function () {});
        return;
      }
      if (W.navigator.webdriver && !W.__oombaUpdatingSW) return;
      sw.register('/sw-updating.js', { scope: '/', updateViaCache: 'none' }).catch(function () {});
    } catch (e) { /* no worker: open pages still get the bar */ }
  });
})();
