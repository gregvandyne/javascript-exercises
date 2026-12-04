// "Oomba is updating" (docs/decisions.md "Deploys: the Oomba is updating screen (3 Dec 2026)"): the open page's fetch
// wrapper and bar (public/js/updating.js), the worker that answers page loads during a deploy (public/sw-updating.js),
// the page it shows (/updating.html, server/views/updating.js), and every page loading the script.
import './_setup.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../../public/js/updating.js', import.meta.url), 'utf8');
const swSrc = fs.readFileSync(new URL('../../public/sw-updating.js', import.meta.url), 'utf8');
/** The pure parts, as a page with no document would load them. */
const load = () => { const win = {}; vm.runInNewContext(src, { window: win, URL, Promise, DOMException }); return win.__oombaUpdating; };
const U = load();

test('outage answers: the edge\'s 502, 503 and 504, never one the app marked as its own', () => {
  for (const s of [502, 503, 504]) { assert.equal(U.isOutage(s, false), true, String(s)); assert.equal(U.isOutage(s, true), false, `${s} from the app`); }
  for (const s of [200, 204, 301, 400, 401, 403, 404, 429, 500, 501]) assert.equal(U.isOutage(s, false), false, String(s));
});

test('health checks back off 1 s, 2 s, 4 s, then 8 s every time', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 10, 100].map(U.delay), [1000, 2000, 4000, 8000, 8000, 8000, 8000]);
});

test('only same-origin GET and HEAD are tried again; every other method and every other origin never is', () => {
  const base = 'https://oomba.academy/class/1';
  const d = (input, init) => U.describe(input, init, base);
  assert.deepEqual({ ...d('/api/me') }, { url: '/api/me', method: 'GET', same: true, retry: true });
  assert.equal(d('/api/me', { method: 'head' }).retry, true);
  assert.equal(d('https://oomba.academy/api/x').retry, true);
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE', 'post', 'OPTIONS']) { const x = d('/api/x', { method: m }); assert.equal(x.same, true); assert.equal(x.retry, false, m); }
  // A Request: its own method, unless init says otherwise.
  assert.equal(d({ url: 'https://oomba.academy/api/x', method: 'POST' }).retry, false);
  assert.equal(d({ url: 'https://oomba.academy/api/x', method: 'GET' }).retry, true);
  assert.equal(d({ url: 'https://oomba.academy/api/x', method: 'GET' }, { method: 'DELETE' }).retry, false);
  // Another origin (a game frame's, a CDN, an http: twin): not ours, untouched.
  for (const u of ['https://game.oomba.academy/x', 'http://oomba.academy/api/me', 'https://example.com/', '//cdn.example.com/a.js']) assert.equal(d(u).same, false, u);
  assert.equal(d(new URL('https://oomba.academy/api/me')).retry, true);
  assert.equal(d('not a url at all %%%').same, true, 'a relative path of any shape is ours');
});

/** A fake clock: run() fires the timers due by then. */
function clock() {
  let now = 0; const q = [];
  return {
    setTimeout(f, ms) { q.push({ at: now + ms, f }); },
    async advance(ms) { await flush(); const end = now + ms; for (;;) { q.sort((a, b) => a.at - b.at); const n = q[0]; if (!n || n.at > end) break; q.shift(); now = n.at; n.f(); await flush(); } now = end; },
    get now() { return now; },
  };
}
const flush = async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); };
const res = (status, marked = false) => ({ status, headers: { get: h => (marked && h === 'X-Oomba' ? 'app' : null) } });

/** watch() + wrap() with a fake server: up is whether /health answers 200; answer(url, init) the page's own requests. */
function harness() {
  const c = clock(); const log = { shown: 0, hidden: 0, health: [], calls: [] };
  const s = { up: false, answer: () => res(502) };
  const fetch = (u, o) => {
    if (u === '/health') { log.health.push(c.now); return s.up ? Promise.resolve(res(200)) : Promise.reject(new TypeError('Failed to fetch')); }
    log.calls.push([typeof u === 'string' ? u : u.url, (o && o.method) || 'GET']);
    const a = s.answer(u, o); return a instanceof Error ? Promise.reject(a) : Promise.resolve(a);
  };
  const w = U.watch({ fetch, setTimeout: c.setTimeout, show: () => log.shown++, hide: () => log.hidden++ });
  const f = U.wrap(fetch, w, () => 'https://oomba.academy/hub');
  return { c, log, s, w, f };
}

test('the bar: shown on an outage, health polled with backoff until 200, then hidden; one loop for many requests', async () => {
  const { c, log, s, w, f } = harness();
  assert.equal(w.state(), 'up');
  const p1 = f('/api/a'); const p2 = f('/api/b'); const p3 = f('/api/c', { method: 'POST' });
  await flush();
  assert.equal(w.state(), 'down'); assert.equal(log.shown, 1, 'one bar for three failures');
  assert.equal((await p3).status, 502, 'a POST gets its outage answer at once, never sent again');
  await c.advance(1000 + 2000 + 4000 + 8000 + 8000);
  assert.deepEqual(log.health, [1000, 3000, 7000, 15000, 23000], 'polled at 1, 2, 4, then 8 s apart');
  assert.equal(w.state(), 'down'); assert.equal(log.hidden, 0);
  s.up = true; s.answer = (u) => res(200);
  await c.advance(8000);
  assert.equal(w.state(), 'up'); assert.equal(log.hidden, 1, 'hidden once health answers 200');
  assert.equal((await p1).status, 200); assert.equal((await p2).status, 200);
  assert.deepEqual(log.calls, [['/api/a', 'GET'], ['/api/b', 'GET'], ['/api/c', 'POST'], ['/api/a', 'GET'], ['/api/b', 'GET']], 'each GET once more, the POST never');
  await c.advance(60000);
  assert.equal(log.health.length, 6, 'no more polling once back');
});

test('a GET is tried once only: a second outage answer goes to the caller (and shows the bar again)', async () => {
  const { c, log, s, f } = harness();
  s.up = true;
  const p = f('/api/a');
  await c.advance(1000);
  assert.equal((await p).status, 502, 'the retry\'s answer');
  assert.equal(log.calls.length, 2, 'sent twice, no more');
  assert.equal(log.shown, 2, 'the retry\'s outage showed the bar again');
  await c.advance(1000); assert.equal(log.hidden, 2);
});

test('network errors: a GET waits for health and is retried; a DELETE rejects with its error; an abort is no outage', async () => {
  const { c, log, s, w, f } = harness();
  let n = 0;
  s.answer = () => (n++ === 0 ? new TypeError('Failed to fetch') : res(200));
  const p = f('/api/list', { method: 'HEAD' });
  await flush(); assert.equal(w.state(), 'down');
  s.up = true; await c.advance(1000);
  assert.equal((await p).status, 200);
  s.answer = () => new TypeError('Failed to fetch');
  await assert.rejects(f('/api/x/1', { method: 'DELETE' }), /Failed to fetch/);
  assert.equal(log.calls.filter(x => x[1] === 'DELETE').length, 1);
  const abort = new Error('aborted'); abort.name = 'AbortError'; s.answer = () => abort;
  const shown = log.shown;
  await assert.rejects(f('/api/y'), e => e.name === 'AbortError');
  await flush(); assert.equal(log.shown, shown, 'an aborted request shows nothing');
});

test('the app\'s own 503 (maintenance mode, an API error) and other errors pass straight through', async () => {
  const { log, s, w, f } = harness();
  for (const a of [res(503, true), res(502, true), res(500), res(404), res(200)]) { s.answer = () => a; assert.equal(await f('/api/a'), a); }
  assert.equal(w.state(), 'up'); assert.equal(log.shown, 0); assert.equal(log.calls.length, 5);
});

test('cross-origin requests are never touched: no bar, no retry, the same call', async () => {
  const { log, s, w, f } = harness();
  s.answer = () => res(502);
  assert.equal((await f('https://cdn.example.com/x.js')).status, 502);
  assert.equal((await f('https://game.example.com/x', { method: 'POST' })).status, 502);
  assert.equal(w.state(), 'up'); assert.equal(log.shown, 0); assert.equal(log.calls.length, 2);
});

test('a caller whose signal aborts while waiting gets the abort; one that waits too long gets the first answer', async () => {
  const { c, s, f } = harness();
  const ctl = new AbortController();
  const p = f('/api/a', { signal: ctl.signal });
  await flush(); ctl.abort();
  await assert.rejects(p, e => e.name === 'AbortError');
  const q = f('/api/b');
  await c.advance(3 * 60 * 1000 + 1);
  assert.equal((await q).status, 502, 'still down after 3 minutes: the caller hears it');
  s.up = true; await c.advance(8000);
});

test('a Request is copied before it is sent, so the retry can send it again', async () => {
  const { c, log, s, f } = harness();
  let cloned = 0;
  const req = { url: 'https://oomba.academy/api/r', method: 'GET', clone() { cloned++; return { url: this.url, method: 'GET', copy: true }; } };
  let n = 0; s.answer = u => (n++ === 0 ? res(504) : res(200, false));
  const p = f(req); s.up = true; await c.advance(1000);
  assert.equal((await p).status, 200); assert.equal(cloned, 1);
  assert.equal(log.calls.length, 2);
});

// ---------------------------------------------------------------------------------------------------- the worker
/** The worker in a fake ServiceWorkerGlobalScope. net(request) is the network. */
function worker({ net, online = true, src: code = swSrc.replace('__PAGE_HASH__', 'abc123') } = {}) {
  const on = {}; const stores = new Map(); const log = { skip: 0, claim: 0, unregister: 0, put: [] };
  const caches = {
    async open(n) {
      if (!stores.has(n)) stores.set(n, new Map());
      const m = stores.get(n);
      return { async add(r) { const x = await net(r); if (!x.ok) throw new TypeError('bad'); log.put.push(r.url); m.set(r.url, x); }, async match(u) { return m.get(typeof u === 'string' ? u : u.url); } };
    },
    async keys() { return [...stores.keys()]; }, async delete(n) { return stores.delete(n); },
  };
  const self = {
    addEventListener: (t, f) => { on[t] = f; }, skipWaiting: () => { log.skip++; }, navigator: { onLine: online },
    clients: { claim: async () => { log.claim++; } }, registration: { unregister: async () => { log.unregister++; } },
  };
  class Req { constructor(url, o = {}) { this.url = url; this.mode = o.mode || 'cors'; this.method = o.method || 'GET'; this.cache = o.cache; this.destination = o.destination || ''; } }
  const Resp = { error: () => ({ type: 'error', status: 0 }) };
  vm.runInNewContext(code, { self, caches, fetch: r => net(r), Request: Req, Response: Resp, Set, Promise });
  const lifecycle = async t => { let p = null; on[t]({ waitUntil: x => { p = x; } }); await p; };
  const fetchEvent = r => { let p = null; on.fetch({ request: r, respondWith: x => { p = Promise.resolve(x); } }); return p; };
  return { lifecycle, fetchEvent, Req, log, stores };
}
const page = (status, marked = false) => ({ ok: status >= 200 && status < 300, status, headers: { get: h => (marked && h === 'X-Oomba' ? 'app' : null) }, body: `page ${status}` });

test('the worker saves only the updating page at install, takes over at once, and clears old copies', async () => {
  const seen = [];
  const w = worker({ net: async r => { seen.push(r.url); return page(200); } });
  await w.lifecycle('install');
  assert.deepEqual(w.log.put, ['/updating.html?v=abc123']); assert.equal(w.log.skip, 1);
  w.stores.set('oomba-updating-0-old', new Map()); w.stores.set('someone-else', new Map());
  await w.lifecycle('activate');
  assert.deepEqual([...w.stores.keys()].sort(), ['oomba-updating-1-abc123', 'someone-else']); assert.equal(w.log.claim, 1);
});

test('the worker answers page loads only, network first; the updating page only for 502/503/504 or a network error', async () => {
  let next = page(200);
  const w = worker({ net: async r => (r.url.startsWith('/updating.html') ? page(200) : typeof next === 'function' ? next() : next) });
  await w.lifecycle('install');
  const nav = url => new w.Req(url, { mode: 'navigate', destination: 'document' });
  // Not a page load (a file, an API, a frame's fetch, a form's POST): no answer from the worker at all.
  for (const r of [new w.Req('/api/me'), new w.Req('/js/app.js', { mode: 'no-cors' }), new w.Req('/api/x', { method: 'POST' }), new w.Req('/class/1', { mode: 'navigate', method: 'POST' }),
    // a load inside a frame (a game's sandboxed frame in a Hub window: Safari would not load it through the worker)
    new w.Req('/frame/tok', { mode: 'navigate', destination: 'iframe' }), new w.Req('/play/x?in=hr', { mode: 'navigate', destination: 'iframe' })]) {
    assert.equal(w.fetchEvent(r), null, `${r.method} ${r.url} ${r.mode}`);
  }
  // A page load: the network's answer, whatever it is, unless it is an outage.
  for (const s of [200, 302, 401, 403, 404, 500]) { next = page(s); assert.equal((await w.fetchEvent(nav('/class/1'))).status, s, String(s)); }
  for (const s of [502, 503, 504]) { next = page(s); assert.equal((await w.fetchEvent(nav('/class/1'))).body, 'page 200', `${s}: the updating page`); }
  for (const s of [502, 503, 504]) { next = page(s, true); assert.equal((await w.fetchEvent(nav('/class/1'))).status, s, `${s} the app sent (maintenance): shown as it is`); }
  next = () => { throw new TypeError('Failed to fetch'); };
  assert.equal((await w.fetchEvent(nav('/hub'))).body, 'page 200', 'network error: the updating page');
});

test('offline: the browser\'s own page, not "updating"; with no saved copy the outage answer as it was', async () => {
  const off = worker({ online: false, net: async r => { if (r.url.startsWith('/updating')) return page(200); throw new TypeError('Failed to fetch'); } });
  await off.lifecycle('install');
  await assert.rejects(off.fetchEvent(new off.Req('/hub', { mode: 'navigate' })), /Failed to fetch/);
  const bare = worker({ net: async () => page(502) });   // never installed: nothing saved
  assert.equal((await bare.fetchEvent(new bare.Req('/hub', { mode: 'navigate' }))).status, 502);
});

test('the kill switch: a worker with KILL saves nothing, answers nothing, deletes its caches and unregisters', async () => {
  const w = worker({ net: async () => page(200), src: swSrc.replace('const KILL = false;', 'const KILL = true;').replace('__PAGE_HASH__', 'k') });
  w.stores.set('oomba-updating-1-abc123', new Map());
  await w.lifecycle('install');
  assert.deepEqual(w.log.put, []); assert.equal(w.log.skip, 1);
  await w.lifecycle('activate');
  assert.equal(w.stores.size, 0); assert.equal(w.log.unregister, 1); assert.equal(w.log.claim, 0);
  assert.equal(w.fetchEvent(new w.Req('/hub', { mode: 'navigate' })), null);
  assert.match(swSrc, /const VERSION = \d+;\nconst KILL = false;/, 'shipped on');
  assert.match(src, /var SW_ON = true;/, 'pages register it');
});

// ---------------------------------------------------------------------------------------------------- the server
const { createApp } = await import('../../server/app.js');
let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => { server.closeAllConnections(); server.close(); });
/** GET path -> { status, headers (lower-case names), text }. */
const get = async (p, headers = {}) => { const r = await fetch(base + p, { headers, redirect: 'manual' }); return { status: r.status, headers: Object.fromEntries(r.headers), text: await r.text() }; };
const request = () => ({ get: p => { const o = { headers: {}, set(k, v) { o.headers[k] = v; return o; }, then(res, rej) { return get(p, o.headers).then(res, rej); } }; return o; } });
const app = null;

test('/sw-updating.js and /updating.html: never cached without asking, the page self-contained in every language', async () => {
  const sw = await request(app).get('/sw-updating.js');
  assert.equal(sw.status, 200); assert.match(sw.headers['content-type'], /javascript/);
  assert.match(sw.headers['cache-control'], /no-cache/);
  const { updatingPage } = await import('../../server/views/updating.js');
  assert.ok(sw.text.includes(`/updating.html?v=${updatingPage().hash}`), 'the worker names this page by its hash');
  assert.doesNotMatch(sw.text, /__PAGE_HASH__/);
  const p = await request(app).get('/updating.html?v=x');
  assert.equal(p.status, 200); assert.match(p.headers['cache-control'], /no-cache/);
  assert.equal(p.headers['x-oomba'], 'app');
  const csp = p.headers['content-security-policy'];
  assert.match(csp, /script-src 'sha256-[A-Za-z0-9+/=]+'/); assert.match(csp, /connect-src 'self'/); assert.match(csp, /default-src 'none'/);
  // Self-contained: nothing loaded, one inline script whose hash the CSP allows.
  assert.doesNotMatch(p.text, /\b(src|href)=/);
  const js = p.text.match(/<script>([\s\S]*?)<\/script>/)[1];
  const crypto = await import('node:crypto');
  assert.ok(csp.includes(`'sha256-${crypto.createHash('sha256').update(js).digest('base64')}'`));
  assert.match(p.text, /<h1 id="t">Oomba is updating<\/h1>/);
  assert.match(p.text, /This usually takes about a minute\. This page will reload by itself\./);
  assert.match(p.text, /<svg class="wordmark"/, 'the oomba logo');
  assert.match(js, /fetch\('\/health'/); assert.match(js, /location\.reload\(\)/);
  // Every site language (en-GB reads as English, so it is English's).
  const W = JSON.parse(js.match(/var W=(\{[\s\S]*?\});\n/)[1]);
  assert.deepEqual(Object.keys(W).sort(), ['ar', 'de', 'en', 'es', 'fr', 'he', 'it', 'ja', 'nl', 'pt', 'ru', 'zh-Hant']);
  assert.equal(W.he.dir, 'rtl'); assert.equal(W.fr.title, 'Oomba se met à jour');
  assert.doesNotMatch(JSON.stringify(W), /—/, 'no em dashes');
});

test('the page picks the saved language, then the browser\'s, then English', async () => {
  const p = await request(app).get('/updating.html');
  const js = p.text.match(/<script>([\s\S]*?)<\/script>/)[1];
  const run = (cookie, languages) => {
    const els = { t: { textContent: '' }, x: { textContent: '' } };
    const doc = { cookie, documentElement: { setAttribute() {} }, getElementById: id => els[id], title: '' };
    vm.runInNewContext(js, { document: doc, navigator: { languages }, setTimeout() {}, fetch: () => Promise.resolve({ status: 503 }), location: {} });
    return { lang: doc.documentElement.lang, dir: doc.documentElement.dir, title: doc.title, h1: els.t.textContent };
  };
  assert.deepEqual(run('lang=fr; theme=dark', ['de-DE']), { lang: 'fr', dir: 'ltr', title: 'Oomba se met à jour', h1: 'Oomba se met à jour' });
  assert.equal(run('', ['de-AT', 'en']).lang, 'de');
  assert.equal(run('', ['zh-hant']).lang, 'zh-Hant');
  assert.equal(run('lang=he', []).dir, 'rtl');
  assert.equal(run('lang=en-GB', ['ja']).lang, 'en', 'en-GB: the English words');
  assert.equal(run('', ['ko-KR', 'sv']).lang, 'en');
});

test('every site page and the landing shell load the script first, with the bar\'s words from t()', async () => {
  const layout = fs.readFileSync(new URL('../../server/views/layout.js', import.meta.url), 'utf8');
  assert.match(layout, /<script src="\/js\/updating\.js\?v=\$\{VERSION\}" data-msg="\$\{esc\(t\('layout\.updating\.bar'\)\)\}"><\/script>\n<script src="\/sdk\/shade-ring\.js/);
  assert.match(fs.readFileSync(new URL('../../server/views/lp-shell.js', import.meta.url), 'utf8'), /<script defer src="\/js\/updating\.js\?v=\$\{VERSION\}" data-msg=/);
  const r = await request(app).get('/login').set('Cookie', 'lang=de');
  const tags = [...r.text.matchAll(/<script\b[^>]*\bsrc="([^"?]+)/g)].map(m => m[1]);
  assert.equal(tags[0], '/js/updating.js', 'before any page script');
  assert.match(r.text, /data-msg="Oomba wird aktualisiert\. Gleich wieder da…"/);
  assert.equal(r.headers['x-oomba'], 'app', 'the app marks its own answers');
  assert.ok(!src.includes('</script'), 'no closing tag inside');
});

test('the site\'s CSP lets pages register the worker (worker-src falls back to script-src \'self\')', async () => {
  const { SITE_CSP } = await import('../../server/app.js');
  assert.match(SITE_CSP, /script-src 'self'/); assert.doesNotMatch(SITE_CSP, /worker-src/);
  const m = JSON.parse(fs.readFileSync(new URL('../../public/manifest.webmanifest', import.meta.url), 'utf8'));
  assert.equal(m.serviceworker, undefined, 'the manifest names no worker of its own');
});
