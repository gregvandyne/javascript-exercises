/* The "Oomba is updating" worker (docs/decisions.md "Deploys: the Oomba is updating screen (3 Dec 2026)").
 * Registered by public/js/updating.js with scope /. It does one thing: a page load (a GET navigation) goes to the
 * network first, always, exactly as without a worker (cookies, sign-in, redirects and all). Only when that load fails
 * (a network error while the device is online) or gets the edge's outage answer (502, 503 or 504 without the app's own
 * X-Oomba mark: the app's MAINTENANCE_MODE page and its own errors are shown as they are) does it answer with the
 * /updating.html it saved at install, which polls /health and reloads into the real page.
 * It never answers anything else (no respondWith for files, APIs, forms, or any load inside a frame: destination
 * 'document' only) and never saves any other answer.
 *
 * Kill switch: set KILL to true (and bump VERSION). Browsers fetch this file without their cache on every check
 * (Cache-Control: no-cache, updateViaCache: 'none'), so within a page load or two the new copy installs, deletes its
 * cache and unregisters itself, and pages load straight from the network again. public/js/updating.js has the
 * matching SW_ON, so pages stop registering it.
 * Served by server/app.js, which fills in PAGE (the updating page's address with its content hash): a new page is a new
 * worker, so the saved copy is never stale. */
'use strict';
const VERSION = 1;
const KILL = false;
const PAGE = '/updating.html?v=__PAGE_HASH__';
const CACHE = 'oomba-updating-' + VERSION + '-' + PAGE.split('=').pop();
const OUTAGE = new Set([502, 503, 504]);

/** Does this answer mean the server is down (the edge's 502/503/504, not one the app sent itself)? */
const isOutage = r => !!r && OUTAGE.has(r.status) && !r.headers.get('X-Oomba');

self.addEventListener('install', event => {
  self.skipWaiting();
  if (KILL) return;
  event.waitUntil(caches.open(CACHE).then(c => c.add(new Request(PAGE, { cache: 'reload', credentials: 'omit' }))));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('oomba-updating-') && (KILL || k !== CACHE)) await caches.delete(k);
    if (KILL) { await self.registration.unregister(); return; }
    await self.clients.claim();
  })());
});

async function fallback() {
  const c = await caches.open(CACHE);
  return c.match(PAGE);
}
async function navigate(request) {
  let res;
  try { res = await fetch(request); }
  catch (e) {
    // Offline: the browser's own "no internet" page says it better.
    if (self.navigator && self.navigator.onLine === false) throw e;
    return (await fallback()) || Response.error();
  }
  if (!isOutage(res)) return res;
  return (await fallback()) || res;
}

self.addEventListener('fetch', event => {
  const r = event.request;
  // (a whole page only: never a frame's load, such as a game in the play page's sandboxed frame inside a Hub window,
  // which Safari would not load through a worker: the window stayed black)
  if (KILL || r.mode !== 'navigate' || r.method !== 'GET' || (r.destination && r.destination !== 'document')) return;   // everything else: the browser as if no worker
  event.respondWith(navigate(r));
});
