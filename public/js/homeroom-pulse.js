// Homeroom, step 3a (docs/decisions.md "Homeroom, step 3a"; server: services/homeroom-live.js pulse): a student's desk,
// and a handout's game page, tell the teacher's board a little about what is going on while class is live:
//   - where they are (the desk or a game) and which handout;
//   - how many seconds since their last input (a key, a tap, a pen stroke; on the game page the browser's own "the
//     person just used this page" flag, which also covers taps inside the game's frame);
//   - how many times the game itself moved forward on this page (it saved or scored), never what was saved;
//   - on the desk: where the pointer is over their own desk and over the pad, as fractions of it, sampled at most 4
//     times a second and sent in a batch (every 2 s while it moves, else a pulse every 10 s);
//   - on the desk: what it has open (the reading layer and its page, a tool, whether the notebook is open: never a word of
//     it), sent within 2 s of a change.
// Never keystrokes, words or answers. Nothing is sent while class isn't live (the desk's state poll and the pulse's own
// answer say when it is), while the page is hidden, or for a hidden cursor.
//
// Watching desks (docs/decisions.md "Homeroom: watching desks and the full catalog"): on a handout's game page, while the
// teacher's board shows this desk (the pulse's answer says so: watch 'tile' or 'look'), a small picture of the game, drawn
// by the game's own frame (public/sdk/brb-sdk.js, brb:snap), goes to the server at the rate and size it says
// (services/homeroom-watch.js), and stops when nobody watches, the page is hidden or class ends. Kept in memory there
// only, for the class's teachers.
//
// Showing their screen to the class (CLASS_SHARE; services/homeroom-share.js): while it shows, the picture goes at its own
// rate (watch 'share'), and the game page opened on its own (not in the desk's player, which has its own) shows the red
// bar "Your class can see your screen" with Stop sharing, and the teacher's request card.
//
// On the game page (page-data hrPulse, added by services/homeroom-handouts.js's play frame) this file starts itself and
// also shows the desk's lock, Pause screens and "Your teacher is coming over" over the game.
import { t, api, esc, pageData } from '/js/app.js';
import { iconHtml } from '/js/icons.js';
// (on a game's page, a Homeroom student's supports over the game: bigger text, Read to me on the teacher's note)
import '/js/homeroom-support.js';

const tp = (k, v) => t(`js.homeroom-pulse.${k}`, v);
const SAMPLE_MS = 250, SEND_MS = 2000, BEAT_MS = 10000, SAMPLES = 8;
/** The server's limits for a picture (services/homeroom-watch.js TILE.bytes, LOOK.bytes). */
const SNAP_TILE = 24000, SNAP_MAX = 110000;
const tsh = (k, v) => t(`js.homeroom-pulse.share.${k}`, v);

/**
 * Start pulsing. opts: { classId, where: 'desk' | 'game', on: () => class lesson id | '', deskEl: () => element whose
 * box the cursor is measured against, padEl: () => the pad's element, extra: () => { where, on, book, page } | null (the
 * desk's reading layer), onAnswer: r => {} (the pulse's answer: live, me, mates) }. -> { setLive(live, me), stop(), input() }
 */
export function startPulse(opts) {
  const P = { live: null, me: null, lastInput: 0, step: 0, cur: [], pad: [], lastSample: 0, lastSent: 0, timer: null, busy: false, stopped: false };
  const mark = () => { P.lastInput = Date.now(); };
  for (const ev of ['pointerdown', 'keydown', 'input', 'wheel']) addEventListener(ev, mark, { capture: true, passive: true });
  addEventListener('pointermove', e => { if (e.buttons) mark(); sample(e); }, { capture: true, passive: true });
  // the game page: the browser marks the page as used for a few seconds after real input, even inside the game's frame
  const ua = navigator.userActivation;
  if (opts.where === 'game' && ua) setInterval(() => { if (ua.isActive) mark(); }, 1000);
  const sharing = () => !!P.live && !P.live.paused && !!P.me && P.me.cursors !== false && !P.me.hidden;
  function rel(el, e) {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return null;
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  }
  function sample(e) {
    if (opts.where !== 'desk' || !sharing() || document.hidden) return;
    const now = Date.now(); if (now - P.lastSample < SAMPLE_MS) return;
    const d = rel(opts.deskEl && opts.deskEl(), e); if (!d) return;
    P.lastSample = now;
    const r3 = v => Math.round(v * 1000) / 1000;
    P.cur.push([now, r3(d[0]), r3(d[1])]); if (P.cur.length > SAMPLES) P.cur.shift();
    const p = rel(opts.padEl && opts.padEl(), e);
    if (p) { P.pad.push([now, r3(p[0]), r3(p[1])]); if (P.pad.length > SAMPLES) P.pad.shift(); }
  }
  async function send() {
    if (P.busy || P.stopped) return;
    P.busy = true;
    const rebase = list => { const t0 = list.length ? list[0][0] : 0; return list.map(([at, x, y]) => [at - t0, x, y]); };
    // (no input on this page yet: null, never a made-up hour ago; the server keeps what it knew, or none yet)
    const idle = P.lastInput ? Math.round((Date.now() - P.lastInput) / 1000) : null;
    // (the desk's reading layer: where 'reading', the handout or '', the book and page: opts.extra)
    const more = (opts.extra && opts.extra()) || null;
    const body = { where: opts.where, on: (opts.on && opts.on()) || '', idle, step: P.step, ...(P.cur.length ? { cur: rebase(P.cur) } : {}), ...(P.pad.length ? { pad: rebase(P.pad) } : {}), ...(more || {}) };
    P.sig = JSON.stringify(more);
    P.cur = []; P.pad = []; P.lastSent = Date.now();
    try {
      const r = await api(`/api/desk/${encodeURIComponent(opts.classId)}/pulse`, { method: 'POST', body, background: true, active: idle !== null && idle < 60 });
      P.live = r.live || null; P.me = r.me || null;
      if (opts.onAnswer) opts.onAnswer(r);
    } catch (e) { if (opts.onError) opts.onError(e); } finally { P.busy = false; }
  }
  function loop() {
    clearTimeout(P.timer); if (P.stopped) return;
    const now = Date.now();
    // Not live: the desk's own poll says when class starts; the game page asks now and then.
    if (!document.hidden && !P.paused && (P.live || opts.where === 'game')) {
      const every = !P.live ? 30000 : BEAT_MS;
      // (what the desk has open changed: the reading layer, its page, a tool, the notebook; said within SEND_MS, not at the
      // next beat, so the board and a class screen showing this desk follow)
      const moved = P.live && opts.extra && JSON.stringify((opts.extra() || null)) !== (P.sig ?? 'null');
      if (now - P.lastSent >= every || (P.live && (P.cur.length || P.pad.length || moved) && now - P.lastSent >= SEND_MS)) send();
    }
    P.timer = setTimeout(loop, 500);
  }
  // The page goes (the tab closed, another page, or hidden): one last word, so the teacher's board drops this desk's
  // board, picture and status at once instead of a few seconds later (QA round 2, N8). Only while live.
  function bye() {
    if (!P.live || P.stopped || P.paused) return;
    P.lastSent = 0;
    try { fetch(`/api/desk/${encodeURIComponent(opts.classId)}/pulse`, { method: 'POST', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ where: opts.where, gone: true }) }); } catch { /* gone */ }
  }
  addEventListener('pagehide', bye);
  document.addEventListener('visibilitychange', () => { if (document.hidden) bye(); else if (P.live) send(); });
  P.timer = setTimeout(loop, opts.where === 'game' ? 400 : 1500);
  return {
    /** The desk's state poll heard the live state and its own live desk. */
    setLive(live, me) { const was = !!P.live; P.live = live || null; if (me !== undefined) P.me = me; if (!was && P.live) { P.lastSent = 0; } },
    /** The game moved forward (it saved or scored). */
    step() { P.step++; },
    input: mark,
    /** The desk's game layer is open: the game page in it pulses instead (never two pulses for one student). */
    pause() { P.paused = true; },
    resume() { P.paused = false; P.lastSent = 0; },
    stop() { P.stopped = true; clearTimeout(P.timer); },
  };
}

// ---------------------------------------------------------------- the game page
/** The lock, Pause screens and "Your teacher is coming over", over a handout's game. */
function gamePage(cfg) {
  if (!document.querySelector('link[href^="/css/homeroom.css"]')) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `/css/homeroom.css?v=${encodeURIComponent((document.querySelector('link[href*="?v="]')?.href || '').split('?v=')[1] || '')}`; document.head.appendChild(l);
  }
  const box = document.createElement('div'); box.id = 'hp-over'; document.body.appendChild(box);
  let shown = '', shareShown = '', last = {};
  // (in the desk's player the desk shows the request and the bar itself: never twice)
  const own = window.parent === window;
  const shareBox = document.createElement('div'); shareBox.id = 'hp-share'; document.body.appendChild(shareBox);
  const draw = r => {
    last = r || {};
    const L = r.live || {}, me = r.me || {};
    const html = me.locked ? over('🔒', tp('locked'), tp('lockedHint')) : L.paused ? over('👀', tp('eyes'), tp('eyesHint'))
      : me.coming ? `<div class="hp-note" role="status">${iconHtml('🚶', { size: 22 })} <span>${esc(tp('coming'))}</span></div>` : '';
    if (html !== shown) { box.innerHTML = html; shown = html; }
    const x = (own && r.live && r.share) || {};
    const sh = x.ask ? `<div class="hd-shwrap hd-shasking"><div class="hd-shcard" role="dialog" aria-modal="false" aria-labelledby="hp-shh" aria-describedby="hp-shd" tabindex="-1">${iconHtml('📺', { size: 40 })}
        <h2 id="hp-shh" dir="auto">${esc(x.by ? tsh('ask', { teacher: x.by }) : tsh('askYourTeacher'))}</h2><p id="hp-shd">${esc(tsh('askHint'))}</p>
        <div class="hd-shacts"><button type="button" class="btn btn-primary hr-chunk" data-hpshare="yes">${esc(tsh('yes'))}</button><button type="button" class="btn hr-chunk" data-hpshare="no">${esc(tsh('no'))}</button></div></div></div>`
      : x.on ? `<div class="hd-shwrap"><div class="hd-shbar" role="status">${iconHtml('📺', { size: 20 })}<b>${esc(tsh('on'))}</b><button type="button" class="btn btn-sm hd-shstop" data-hpshare="stop">${esc(tsh('stop'))}</button></div></div>` : '';
    if (sh !== shareShown) {
      const ask = !!x.ask && !shareShown.includes('hd-shcard');
      shareBox.innerHTML = sh; shareShown = sh;
      if (ask) shareBox.querySelector('.hd-shcard')?.focus({ preventScroll: true });
    }
  };
  shareBox.addEventListener('click', async e => {
    const b = e.target.closest('[data-hpshare]'); if (!b) return;
    try { const r = await api(`/api/desk/${encodeURIComponent(cfg.classId)}/share`, { method: 'POST', body: { action: b.dataset.hpshare } }); draw({ ...last, share: r.share || {} }); }
    catch (err) { draw({ ...last, share: {} }); }
  });
  const over = (icon, title, hint) => `<div class="hd-over hd-pause hp-full" role="status"><div class="hd-pausein">${iconHtml(icon, { size: 64 })}<h2>${esc(title)}</h2><p>${esc(hint)}</p></div></div>`;
  const pulse = startPulse({ classId: cfg.classId, where: 'game', on: () => cfg.on, onAnswer: r => { draw(r); setWatch(r); } });
  // The game's own steps forward: it saved or scored (from its frame only; play.js checks and sends them on).
  const frame = () => document.getElementById('gameframe');
  addEventListener('message', e => {
    const f = frame(); if (!f || e.source !== f.contentWindow || !e.data || typeof e.data !== 'object') return;
    if (['brb:save', 'brb:score', 'brb:gameover'].includes(e.data.type)) pulse.step();
    // the game's small picture (brb-sdk.js): only the one asked for, only a picture, never bigger than the server takes
    const m = e.data;
    if (m.type === 'brb:snapped' && SN.wait && m.n === SN.wait.n) {
      const ok = typeof m.img === 'string' && m.img.length <= SNAP_MAX && /^data:image\/(webp|jpeg|png);base64,/.test(m.img) && Number.isFinite(m.w) && Number.isFinite(m.h);
      SN.wait.res(ok ? { img: m.img, w: Math.round(m.w), h: Math.round(m.h), cur: Array.isArray(m.cur) && m.cur.length === 2 ? m.cur.map(Number) : null } : null);
    }
  });
  // ---- watching: the picture loop (only while the server says the teacher's board shows this desk)
  const SN = { mode: '', every: 5000, w: 240, q: 0.55, timer: null, n: 0, wait: null };
  function setWatch(r) {
    const mode = (r && r.watch) || '';
    if (mode) { SN.every = Math.max(1000, Number(r.every) || 5000); SN.w = Math.min(640, Math.max(80, Number(r.w) || 240)); }
    if (mode !== SN.mode) { SN.mode = mode; schedule(mode ? 300 : -1); }
  }
  function schedule(ms) { clearTimeout(SN.timer); SN.timer = null; if (ms < 0 || !SN.mode || document.hidden) return; SN.timer = setTimeout(snapNow, ms); }
  async function snapNow() {
    const f = frame(); if (!f || !f.contentWindow || !SN.mode) { schedule(SN.every); return; }
    const n = ++SN.n, mode = SN.mode, t0 = performance.now();
    const got = await new Promise(res => { SN.wait = { n, res }; setTimeout(() => res(null), 4000); try { f.contentWindow.postMessage({ brb: 1, type: 'brb:snap', n, w: SN.w, q: SN.q }, '*'); } catch { res(null); } });
    SN.wait = null;
    if (got && got.img && SN.mode) {
      // (too big for the tile: a little less quality next time)
      const cap = mode === 'tile' ? SNAP_TILE : SNAP_MAX;
      if (got.img.length > cap) { SN.q = Math.max(0.25, SN.q - 0.1); schedule(SN.every); return; }
      try {
        const r = await api(`/api/desk/${encodeURIComponent(cfg.classId)}/snap`, { method: 'POST', body: { img: got.img, w: got.w, h: got.h, cur: got.cur, on: cfg.on }, background: true });
        setWatch(r);
      } catch { /* slow down or not live: the next pulse says */ }
    }
    SN.last = performance.now() - t0;
    schedule(SN.every);
  }
  document.addEventListener('visibilitychange', () => schedule(document.hidden ? -1 : 500));
  // (the desk this page plays in hands on what its state poll heard, every few seconds)
  addEventListener('message', e => { if (e.source === window.parent && e.source !== window && e.origin === location.origin && e.data && e.data.type === 'hr:watch') setWatch(e.data); });
}
const cfg = pageData().hrPulse;
if (cfg && cfg.classId) gamePage(cfg);
