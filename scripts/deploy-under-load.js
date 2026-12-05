// Deploys under traffic (docs/plans/zero-downtime-deploys.md section 5.4, PR 5): mixed traffic plus a live session of
// bots while deploys run through the Render API, then a pass/fail report. It is how PR 6 shows staging deploys with no
// downtime; until the disk is gone it is expected to FAIL (every deploy stops the old instance first).
//
//   RENDER_API_KEY=... LOAD_USER=... LOAD_PASS=... node scripts/deploy-under-load.js \
//     --base=https://oomba-staging.onrender.com --service=srv-... [--minutes=10] [--rps=20] [--deploys=3] [--bots=30] \
//     [--slug=connect-four] [--class-page=/classes/<id>] [--picture=/api/dash/pictures/<id>] [--builder-game=<id>] \
//     [--builder-turns] [--out=/tmp/deploy-load] [--i-mean-production]
//
// - Traffic (--rps a second, for --minutes, and on until a minute after the last deploy is live): GET / and /health
//   signed out; /g/<slug>; signed in as LOAD_USER (a teacher on that service): --class-page and --picture; and one
//   non-idempotent request every 6 s, POST /api/game-folders (a collection named "deploy-load <run> <n>"; each made once
//   and deleted at the end, and the count checked: a lost answer to a POST that the server did carry out shows up).
// - Live: a quiz (Quest Race, 30 questions) hosted by a real host page (Chromium, as scripts/live-load.js) with --bots
//   bot players on the real protocol, who answer every question. A bot whose socket drops reconnects at once with its
//   seat token; it must be back (a new `wel`) within 5 s with the score it had.
// - Builder (--builder-game, a game LOAD_USER may edit): its live stream held open (reconnected when it drops); with
//   --builder-turns one detached Builder message is sent before each deploy (that costs an AI turn on that service).
// - Deploys (--deploys, the first a minute in, each after the previous is live plus 30 s): POST
//   /v1/services/<service>/deploys, then polled until live (or failed). RENDER_API_KEY is read from the environment,
//   sent only to api.render.com, never printed.
//
// Pass: every deploy went live, zero 5xx and zero network errors on any request, zero failed non-idempotent requests
// and every POST made exactly one collection, every live bot that dropped back within 5 s with its score, no bot lost.
// Not measured from outside (the report says so): "no job ran twice" and "no Builder turn duplicated" are checked in the
// service's logs and in Studio.
//
// It refuses a production service (the name and address must both say staging, or the address is local with no
// deploys) unless --i-mean-production. Never run it against production without the owner's go-ahead. Exit 0 pass,
// 1 fail, 2 refused or a usage error. The report (counts, timings, statuses; no cookies, tokens or keys) is printed and
// written to --out/report.json.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const PROD_HOSTS = ['oomba.ai', 'www.oomba.ai', 'magic-cup.onrender.com'];
const LOCAL = ['localhost', '127.0.0.1', '::1', '[::1]'];
const sleep = ms => new Promise(r => setTimeout(r, ms));

export function parseArgs(argv) {
  const o = { base: '', service: '', minutes: 10, rps: 20, deploys: 3, bots: 30, slug: '', classPage: '', picture: '', builderGame: '', builderTurns: false, out: '/tmp/deploy-load', prod: false, bad: [] };
  for (const a of argv) {
    const [k, ...rest] = a.split('='), v = rest.join('=');
    switch (k) {
      case '--base': o.base = v.replace(/\/+$/, ''); break;
      case '--service': o.service = v; break;
      case '--minutes': o.minutes = Number(v); break;
      case '--rps': o.rps = Number(v); break;
      case '--deploys': o.deploys = Number(v); break;
      case '--bots': o.bots = Number(v); break;
      case '--slug': o.slug = v; break;
      case '--class-page': o.classPage = v; break;
      case '--picture': o.picture = v; break;
      case '--builder-game': o.builderGame = v; break;
      case '--builder-turns': o.builderTurns = true; break;
      case '--out': o.out = v; break;
      case '--i-mean-production': o.prod = true; break;
      default: o.bad.push(a);
    }
  }
  if (!/^https?:\/\/[^/]+$/.test(o.base)) o.bad.push('--base (an origin, like https://oomba-staging.onrender.com)');
  if (o.deploys > 0 && !/^srv-[a-z0-9]+$/.test(o.service)) o.bad.push('--service (srv-...)');
  for (const [k, min, max] of [['minutes', 0.1, 120], ['rps', 0.1, 200], ['deploys', 0, 10], ['bots', 0, 100]]) if (!(o[k] >= min && o[k] <= max)) o.bad.push(`--${k}`);
  for (const k of ['classPage', 'picture']) if (o[k] && !o[k].startsWith('/')) o.bad.push(`--${k} (a path)`);
  return o;
}

/** Whether a target counts as production: anything not plainly staging (or local with no deploys). */
export function looksProduction({ serviceName = '', baseUrl, deploys = 0 }) {
  const host = new URL(baseUrl).hostname;
  if (PROD_HOSTS.includes(host)) return true;
  if (LOCAL.includes(host) && !deploys) return false;
  return !(/staging/i.test(serviceName) && /staging/i.test(host));
}

/** The Render API, for one service: its details, a deploy, a deploy's status. Errors name the call and status only. */
export function renderClient({ key, fetchFn = globalThis.fetch, api = 'https://api.render.com/v1' }) {
  const call = async (method, p, body) => {
    const r = await fetchFn(`${api}${p}`, { method, headers: { authorization: `Bearer ${key}`, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error(`Render API ${method} ${p.replace(/srv-[a-z0-9]+/, 'srv-…').replace(/dep-[a-z0-9]+/, 'dep-…')}: HTTP ${r.status}`);
    return r.json();
  };
  return {
    service: id => call('GET', `/services/${id}`),
    deploy: id => call('POST', `/services/${id}/deploys`, { clearCache: 'do_not_clear' }),
    status: (id, dep) => call('GET', `/services/${id}/deploys/${dep}`),
  };
}
export const DEPLOY_DONE = { live: true, build_failed: false, update_failed: false, canceled: false, deactivated: false, pre_deploy_failed: false };
/** Poll a deploy until it is done. -> { status, ms } */
export async function waitDeploy(client, service, dep, { pollMs = 10000, timeoutMs = 30 * 60e3, wait = sleep } = {}) {
  const t0 = Date.now();
  for (;;) {
    const d = await client.status(service, dep).catch(() => null);
    const st = d && (d.status || (d.deploy && d.deploy.status));
    if (st && st in DEPLOY_DONE) return { status: st, ms: Date.now() - t0 };
    if (Date.now() - t0 > timeoutMs) return { status: 'timeout', ms: Date.now() - t0 };
    await wait(pollMs);
  }
}

/** The verdict from a report. -> { pass, reasons: [] } */
export function evaluate(r) {
  const reasons = [];
  for (const d of r.deploys) if (d.status !== 'live') reasons.push(`deploy ${d.n} ended ${d.status}`);
  if (r.deploys.length < r.deploysWanted) reasons.push(`${r.deploys.length} of ${r.deploysWanted} deploys ran`);
  for (const [kind, k] of Object.entries(r.requests)) {
    if (k.s5xx) reasons.push(`${kind}: ${k.s5xx} answer(s) 5xx`);
    if (k.neterr) reasons.push(`${kind}: ${k.neterr} network error(s)`);
  }
  if (r.posts.failed) reasons.push(`${r.posts.failed} non-idempotent request(s) failed`);
  if (r.posts.made !== null && r.posts.made !== r.posts.ok) reasons.push(`${r.posts.ok} POSTs answered OK but ${r.posts.made} collections exist`);
  if (r.live) {
    if (r.live.error) reasons.push(`live: ${r.live.error}`);
    if (r.live.seated < r.live.bots) reasons.push(`live: ${r.live.seated} of ${r.live.bots} bots seated`);
    const slow = r.live.drops.filter(x => x.backMs === null || x.backMs > 5000);
    if (slow.length) reasons.push(`live: ${slow.length} bot drop(s) not back within 5 s`);
    const lost = r.live.drops.filter(x => x.backMs !== null && x.scoreAfter !== x.scoreBefore);
    if (lost.length) reasons.push(`live: ${lost.length} bot(s) came back with a different score`);
    if (r.live.ended) reasons.push(`live: the session ended for ${r.live.ended} bot(s) (bye ${r.live.endedWhy.join(', ')})`);
  }
  if (r.builder && r.builder.failedTurns) reasons.push(`builder: ${r.builder.failedTurns} message(s) failed`);
  if (r.sent < r.wanted * 0.9) reasons.push(`only ${r.sent} of about ${r.wanted} requests were sent (the load generator fell behind)`);
  return { pass: reasons.length === 0, reasons };
}

// ---------------------------------------------------------------- traffic
async function timed(fetchFn, url, init = {}) {
  const t0 = Date.now();
  try {
    const r = await fetchFn(url, { redirect: 'manual', signal: AbortSignal.timeout(30000), ...init });
    const body = await r.arrayBuffer().catch(() => null);
    return { status: r.status, ms: Date.now() - t0, body, headers: r.headers };
  } catch (e) { return { status: 0, ms: Date.now() - t0, error: e.name }; }
}
async function signIn(base, user, pass) {
  const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base, 'sec-fetch-site': 'same-origin' }, body: JSON.stringify({ username: user, password: pass }) });
  if (!r.ok) throw new Error(`sign-in failed: HTTP ${r.status}`);
  return r.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
}

// ---------------------------------------------------------------- live
const ITEMS = Array.from({ length: 30 }, (_, i) => ({ cat: 'Maths', q: `Deploy check ${i + 1}: ${i + 2} + ${i + 3}?`, choices: [String(2 * i + 5), String(2 * i + 6), String(2 * i + 4), String(2 * i + 7)], answer: 0, secs: 20 }));
const ENDS = new Set(['removed', 'ended', 'full', 'locked', 'replaced', 'expired', 'takenDown']);

/** A bot on the real protocol that reconnects with its seat token whenever its socket drops. */
function liveBot(WebSocket, base, tok, k, live) {
  const b = { k, score: 0, ws: null, dropAt: 0, scoreBefore: 0, done: false, answered: new Set() };
  const connect = () => {
    if (b.done) return;
    const ws = new WebSocket(`${base.replace(/^http/, 'ws')}/api/live/ws`, { headers: { origin: base } });
    b.ws = ws;
    ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', v: 1, tok })));
    ws.on('message', d => {
      let m; try { m = JSON.parse(String(d)); } catch { return; }
      if (m.t === 'wel') {
        const back = m.me && typeof m.me.score === 'number' ? m.me.score : b.score;
        if (b.dropAt) { live.drops.push({ bot: k, backMs: Date.now() - b.dropAt, scoreBefore: b.scoreBefore, scoreAfter: back }); b.dropAt = 0; }
        b.score = back;
        ws.send(JSON.stringify({ t: 'rdy', view: '2d' }));
      }
      if (m.t === 'ph' && m.phase === 'loading') ws.send(JSON.stringify({ t: 'rdy', view: '2d' }));
      if (m.t === 'q' && !b.answered.has(m.i)) {
        b.answered.add(m.i);
        const wait = 800 + Math.random() * 3000;
        setTimeout(() => { if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'an', i: m.i, c: Math.random() < 0.8 ? 0 : 1, e: Math.round(wait) })); }, wait);
      }
      if (m.t === 'you' && typeof m.score === 'number') b.score = m.score;
      if (m.t === 'lb' && Array.isArray(m.you)) b.score = m.you[1];
      if (m.t === 'bye' && ENDS.has(m.why)) { b.done = true; live.ended++; if (!live.endedWhy.includes(m.why)) live.endedWhy.push(m.why); }
    });
    ws.on('error', () => {});
    ws.on('close', () => {
      if (b.done || live.stopping) return;
      if (!b.dropAt) { b.dropAt = Date.now(); b.scoreBefore = b.score; }
      // Back as soon as the service answers again (a drop that never comes back is counted at the end).
      setTimeout(connect, 250);
    });
  };
  connect();
  b.stop = () => { b.done = true; try { b.ws.close(); } catch { /* gone */ } };
  return b;
}

async function startLive({ base, cookie, bots, out, log }) {
  const live = { bots, seated: 0, drops: [], ended: 0, endedWhy: [], stopping: false, error: null };
  const { default: WebSocket } = await import('ws');
  const { chromium } = await import('@playwright/test');
  const exe = [process.env.BRB_CHROMIUM, '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'].find(p => p && fs.existsSync(p));
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  const r = await fetch(`${base}/api/live/sessions`, { method: 'POST', headers: { 'content-type': 'application/json', cookie, origin: base }, body: JSON.stringify({ pick: 'mode:quest-race', items: ITEMS, audience: 'open', replace: true, maxPlayers: 100, settings: { count: ITEMS.length } }) });
  const made = await r.json().catch(() => ({}));
  if (!r.ok || !made.redirect) { await browser.close(); live.error = `could not open a session (HTTP ${r.status})`; return { live, stop: async () => {} }; }
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.addCookies(cookie.split('; ').map(c => { const [name, ...v] = c.split('='); return { name, value: v.join('='), url: base }; }));
  const page = await ctx.newPage();
  await page.goto(base + made.redirect);
  const code = (await page.locator('#lv-code').textContent()).replace(/\s/g, '');
  const list = [];
  for (let k = 0; k < bots; k++) {
    const j = await fetch(`${base}/api/live/join`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify({ code, asGuest: true }) });
    const jj = await j.json().catch(() => ({}));
    if (j.ok && jj.tok) { list.push(liveBot(WebSocket, base, jj.tok, k, live)); live.seated++; }
  }
  await sleep(2000);
  await page.evaluate(() => { const b = document.querySelector('[data-lv-act="start"]:not([hidden])'); b && b.click(); }).catch(() => {});
  log(`live: ${live.seated} bots seated, quiz started`);
  // The host: Next after each reveal (the page itself reconnects after a deploy).
  let driving = true;
  (async () => {
    while (driving) {
      await page.evaluate(() => { const b = document.querySelector('#lv-controls [data-lv-act="next"]:not([hidden])'); b && b.click(); }).catch(() => {});
      await sleep(3000);
    }
  })();
  const stop = async () => {
    driving = false; live.stopping = true;
    await page.screenshot({ path: path.join(out, 'host-end.png') }).catch(() => {});
    await page.locator('[data-lv-act="end"]:not([hidden])').click({ timeout: 2000 }).catch(() => {});
    await page.locator('.lv-confirm button, [data-lv-confirm]').first().click({ timeout: 2000 }).catch(() => {});
    for (const b of list) b.stop();
    // A drop still waiting to come back: never back.
    for (const b of list) if (b.dropAt) live.drops.push({ bot: b.k, backMs: null, scoreBefore: b.scoreBefore, scoreAfter: null });
    await browser.close().catch(() => {});
  };
  return { live, stop };
}

// ---------------------------------------------------------------- the run
export async function main(argv = process.argv.slice(2), env = process.env, log = l => console.log(l)) {
  const o = parseArgs(argv);
  if (o.bad.length) { log(`Bad or unknown option(s): ${o.bad.join(', ')} (see the top of scripts/deploy-under-load.js)`); return 2; }
  const key = (env.RENDER_API_KEY || '').trim();
  if (o.deploys > 0 && !key) { log('RENDER_API_KEY is not set'); return 2; }
  const render = o.deploys > 0 ? renderClient({ key }) : null;
  let serviceName = '';
  if (render) {
    try { const s = await render.service(o.service); serviceName = (s && (s.name || (s.service && s.service.name))) || ''; }
    catch (e) { log(e.message); return 2; }
  }
  if (looksProduction({ serviceName, baseUrl: o.base, deploys: o.deploys }) && !o.prod) {
    log(`Refusing: ${new URL(o.base).hostname}${serviceName ? ` (service "${serviceName}")` : ''} is not plainly staging. This deploys and loads the service; for production only with the owner's go-ahead and --i-mean-production.`);
    return 2;
  }
  fs.mkdirSync(o.out, { recursive: true });
  const run = crypto.randomBytes(3).toString('hex');
  log(`deploy-under-load ${run}: ${o.base}, ${o.rps} req/s for ${o.minutes} min, ${o.deploys} deploy(s), ${o.bots} live bots`);
  let cookie = '';
  if (env.LOAD_USER && env.LOAD_PASS) {
    try { cookie = await signIn(o.base, env.LOAD_USER, env.LOAD_PASS); } catch (e) { log(e.message); return 2; }
  } else if (o.classPage || o.picture || o.builderGame || o.bots) { log('LOAD_USER and LOAD_PASS are needed (a teacher on that service) for the signed-in traffic, the live host and the Builder'); return 2; }

  const requests = {};
  const note = (kind, res) => {
    const k = requests[kind] || (requests[kind] = { n: 0, s2xx: 0, s3xx: 0, s4xx: 0, s5xx: 0, neterr: 0, p95ms: 0, _ms: [] });
    k.n++; k._ms.push(res.ms);
    if (!res.status) k.neterr++; else k[`s${String(res.status)[0]}xx`] = (k[`s${String(res.status)[0]}xx`] || 0) + 1;
  };
  const GETS = [
    ['home', '/', false, 3], ['health', '/health', false, 1],
    ...(o.slug ? [['game', `/g/${encodeURIComponent(o.slug)}`, false, 3]] : []),
    ...(o.classPage ? [['class page', o.classPage, true, 2]] : []),
    ...(o.picture ? [['picture', o.picture, true, 1]] : []),
  ];
  const totalW = GETS.reduce((n, g) => n + g[3], 0);
  const pick = () => { let x = Math.random() * totalW; for (const g of GETS) { x -= g[3]; if (x <= 0) return g; } return GETS[0]; };
  const posts = { sent: 0, ok: 0, failed: 0, made: null };
  const folderName = n => `deploy-load ${run} ${n}`;
  let sent = 0, stopTraffic = false;
  const inflight = new Set();
  const fire = p => { inflight.add(p); p.finally(() => inflight.delete(p)); };
  const traffic = (async () => {
    const gap = 1000 / o.rps;
    let next = Date.now(), lastPost = 0;
    while (!stopTraffic) {
      const now = Date.now();
      if (cookie && now - lastPost >= 6000) {
        lastPost = now;
        const n = ++posts.sent;
        fire(timed(fetch, `${o.base}/api/game-folders`, { method: 'POST', headers: { 'content-type': 'application/json', cookie, origin: o.base }, body: JSON.stringify({ name: folderName(n) }) })
          .then(r => { note('POST collection', r); if (r.status >= 200 && r.status < 300) posts.ok++; else posts.failed++; }));
      }
      const [kind, p, signed] = pick();
      sent++;
      fire(timed(fetch, o.base + p, { headers: signed ? { cookie } : {} }).then(r => note(kind, r)));
      next += gap;
      const wait = next - Date.now();
      if (wait > 0) await sleep(wait); else if (wait < -5000) next = Date.now();
    }
  })();

  // Builder: the live stream held open; reconnected when it drops.
  let builder = null, builderStop = () => {};
  if (o.builderGame && cookie) {
    builder = { streams: 0, drops: 0, turns: 0, failedTurns: 0 };
    let on = true;
    const ac = new AbortController();
    (async () => {
      while (on) {
        try {
          const r = await fetch(`${o.base}/api/studio/${encodeURIComponent(o.builderGame)}/live`, { headers: { cookie, accept: 'text/event-stream' }, signal: ac.signal });
          if (r.ok && r.body) { builder.streams++; for await (const chunk of r.body) void chunk; }
        } catch { /* dropped */ }
        if (on) { builder.drops++; await sleep(500); }
      }
    })();
    builderStop = () => { on = false; ac.abort(); };
  }

  let liveRun = null;
  if (o.bots > 0 && cookie) {
    try { liveRun = await startLive({ base: o.base, cookie, bots: o.bots, out: o.out, log }); }
    catch (e) { liveRun = { live: { bots: o.bots, seated: 0, drops: [], ended: 0, endedWhy: [], error: `could not start (${e.name}: ${String(e.message).split('\n')[0].slice(0, 160)})` }, stop: async () => {} }; }
  }

  const t0 = Date.now();
  const deploys = [];
  let lastLive = t0;
  if (render) {
    await sleep(60000);
    for (let n = 1; n <= o.deploys; n++) {
      if (o.builderTurns && builder) {
        const r = await timed(fetch, `${o.base}/api/studio/${encodeURIComponent(o.builderGame)}/chat`, { method: 'POST', headers: { 'content-type': 'application/json', cookie, origin: o.base }, body: JSON.stringify({ text: `Deploy check ${run}-${n}: make the title one word longer.`, detach: true, cid: `dul-${run}-${n}` }) });
        builder.turns++; if (r.status < 200 || r.status >= 300) builder.failedTurns++;
      }
      const at = Date.now();
      let d;
      try { d = await render.deploy(o.service); } catch (e) { deploys.push({ n, status: 'not started', error: e.message }); break; }
      const depId = d.id || (d.deploy && d.deploy.id);
      log(`deploy ${n} started`);
      const w = await waitDeploy(render, o.service, depId);
      deploys.push({ n, status: w.status, startedAfterS: Math.round((at - t0) / 1000), tookS: Math.round(w.ms / 1000) });
      log(`deploy ${n}: ${w.status} after ${Math.round(w.ms / 1000)} s`);
      lastLive = Date.now();
      if (w.status !== 'live') break;
      if (n < o.deploys) await sleep(30000);
    }
  }
  const endAt = Math.max(t0 + o.minutes * 60000, lastLive + (render ? 60000 : 0));
  while (Date.now() < endAt) await sleep(1000);
  stopTraffic = true;
  await traffic;
  await Promise.allSettled([...inflight]);
  builderStop();
  if (liveRun) await liveRun.stop();

  // The collections this run made: as many as POSTs answered OK (none twice, none lost); then deleted.
  if (cookie && posts.sent) {
    const list = await timed(fetch, `${o.base}/api/game-folders/save?game=${encodeURIComponent(o.slug || 'connect-four')}`, { headers: { cookie } });
    try {
      const mine = (JSON.parse(Buffer.from(list.body).toString('utf8')).folders || []).filter(f => String(f.name).startsWith(`deploy-load ${run} `));
      posts.made = mine.length;
      for (const f of mine) await timed(fetch, `${o.base}/api/game-folders/${encodeURIComponent(f.id)}/delete`, { method: 'POST', headers: { cookie, origin: o.base, 'content-type': 'application/json' }, body: '{}' });
    } catch { posts.made = null; log('could not list the collections (pass --slug of a game LOAD_USER can see): the duplicate check is skipped'); }
  }
  for (const k of Object.values(requests)) { const s = k._ms.sort((a, b) => a - b); k.p95ms = s[Math.floor(s.length * 0.95)] || 0; delete k._ms; }
  const seconds = (Date.now() - t0) / 1000;
  const report = {
    run, base: o.base, service: serviceName || null, seconds: Math.round(seconds), wanted: Math.round(Math.min(seconds, (endAt - t0) / 1000) * o.rps * 0.98), sent,
    requests, posts, deploys, deploysWanted: o.deploys, live: liveRun ? { ...liveRun.live, stopping: undefined } : null, builder,
    notMeasuredHere: ['no job ran twice: check the service logs for each job run in the deploy windows', 'no Builder turn duplicated: check the game\'s turns in Studio'],
  };
  const verdict = evaluate(report);
  report.pass = verdict.pass; report.reasons = verdict.reasons;
  fs.writeFileSync(path.join(o.out, 'report.json'), JSON.stringify(report, null, 1));
  for (const [kind, k] of Object.entries(requests)) log(`${kind.padEnd(16)} ${String(k.n).padStart(6)} requests  5xx ${k.s5xx || 0}  network errors ${k.neterr}  p95 ${k.p95ms} ms`);
  if (report.live) log(`live: ${report.live.seated}/${report.live.bots} seated, ${report.live.drops.length} drop(s), ${report.live.drops.some(x => x.backMs === null) ? `${report.live.drops.filter(x => x.backMs === null).length} never back` : `slowest back ${Math.max(0, ...report.live.drops.map(x => x.backMs))} ms`}`);
  log(verdict.pass ? 'PASS' : `FAIL\n  ${verdict.reasons.join('\n  ')}`);
  for (const m of report.notMeasuredHere) log(`check by hand: ${m}`);
  return verdict.pass ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) process.exit(await main());
