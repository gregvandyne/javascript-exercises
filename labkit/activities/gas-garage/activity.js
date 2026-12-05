// Gas Garage (labkit/activities/gas-garage; docs/plans/lab-parity/gas-garage.md): a box of gas particles to pump, heat,
// squeeze and measure. Screens: Garage (two pumps, the wall, the lid, the heater, a thermometer, a pressure gauge, a
// ruler, a wall-hit counter and a stopwatch), Gas laws (keep one thing steady, a live graph of any two quantities with a
// best fit, a data table to copy, PV = NkT with today's numbers, predict first), Push and pull (a moving wall does work:
// the energy ledger, a sealed box or one held at one temperature), Speeds (live bar charts of speeds and energies, the
// averages, the pump's temperature, bumps on or off), Mixing (two gases and a divider: each side's counts and
// temperature, the middle of each gas, the flow each way, how mixed over time, the mean free path, Graham's ratio) and
// Workshop (a tyre, a syringe, a balloon in the freezer, a hot-air balloon). Fifteen challenges.
// Everything the pointer does, the side panel and the keys do too. Pause, Step and three speeds on every gas screen.
// The physics is labkit/models/gas.js (Gas here); the shell is labkit/core/lab.js (Lab).
/* global Lab, Gas, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const G = Gas;
  const KC = ['#7B4FC9', '#E8833A'];               // big ones purple, small ones orange (said in words everywhere)
  const KC2 = ['#B79BEB', '#F6B98A'];
  const MINUS = '−';
  const RATE = { slow: 3, normal: 10, fast: 30 };  // ps of the gas's time per second
  const HIT_WINDOWS = [5, 10, 20, 50];             // ps

  let palAt = 0, pal = null;
  function colors() {
    const now = performance.now();
    if (pal && now - palAt < 500) return pal;
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    pal = { card: v('--card'), card2: v('--card-2'), line: v('--line'), text: v('--text'), muted: v('--muted'), bg: v('--bg') };
    palAt = now;
    return pal;
  }

  // ------------------------------------------------------------------------------------------------ units (kept per player)
  const pref = { p: 'kPa', t: 'K', loaded: false };
  function loadPref() {
    if (pref.loaded) return;
    pref.loaded = true;
    const p = Lab.store.get('gg.pu', 'kPa'), tu = Lab.store.get('gg.tu', 'K');
    if (['kPa', 'atm', 'mmHg', 'psi'].includes(p)) pref.p = p;
    if (tu === 'C' || tu === 'K') pref.t = tu;
  }
  const neg = s => String(s).replace('-', MINUS);
  const fix = (v, d) => neg((Math.round(v * 10 ** d) / 10 ** d).toFixed(d));
  const pNum = kPa => { loadPref(); const v = G.toUnit(kPa, pref.p); return pref.p === 'atm' ? fix(v, v < 1 ? 3 : 2) : pref.p === 'psi' ? fix(v, 1) : pref.p === 'mmHg' ? fix(v, 0) : fix(v, v < 100 ? 1 : 0); };
  const pText = kPa => pNum(kPa) + ' ' + pref.p;
  const tIn = K => (loadPref(), pref.t === 'C' ? K - 273.15 : K);
  const tFrom = v => (loadPref(), pref.t === 'C' ? v + 273.15 : v);
  const tUnit = () => (loadPref(), pref.t === 'C' ? '°C' : 'K');
  const tText = K => fix(tIn(G.shownT(K)), 0) + ' ' + tUnit();
  const nm = pm => fix(pm / 1000, 1) + ' nm';
  /** A number a student typed: 1.5, 1,5, −3; null for anything else (a half-typed "1." is not a number yet). */
  function parseNum(s) {
    const v = String(s == null ? '' : s).trim().replace(',', '.').replace(MINUS, '-');
    return /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : null;
  }
  const sci = v => { if (!v) return '0'; const e = Math.floor(Math.log10(Math.abs(v))); return fix(v / 10 ** e, 2) + ' × 10' + sup(e); };
  const SUPS = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const sup = n => String(n).split('').map(c => SUPS[c] || c).join('');

  // ------------------------------------------------------------------------------------------------ particle sprites
  const sprites = new Map();
  function sprite(color, r) {
    const rr = Math.max(1.6, Math.round(r * 2) / 2), key = color + '|' + rr;
    let s = sprites.get(key);
    if (!s) {
      const d = Math.min(2, window.devicePixelRatio || 1), size = Math.ceil(rr * 2 + 2);
      s = document.createElement('canvas'); s.width = size * d; s.height = size * d;
      const c = s.getContext('2d'); c.scale(d, d);
      Lab.draw.sphere(c, size / 2, size / 2, rr, color, { shadow: false });
      s.half = size / 2;
      sprites.set(key, s);
    }
    return s;
  }

  // ------------------------------------------------------------------------------------------------ the hero
  function hero(c, w, h, time) {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#3A2A6B'); g.addColorStop(0.55, '#7B4FC9'); g.addColorStop(1, '#E8833A');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const bx = w > 560 ? w * 0.5 : w * 0.08, bw = w > 560 ? w * 0.42 : w * 0.84, by = h * 0.14, bh = h * 0.56;
    c.save(); c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 5; Lab.draw.rr(c, bx, by, bw, bh, 14); c.stroke(); c.restore();
    const r = Math.max(4, bh * 0.045);
    for (let i = 0; i < 26; i++) {
      const sp = (i % 2 ? 1.7 : 0.7) * 40, a = i * 2.4;
      const px = Math.abs(((i * 53 + Math.cos(a) * sp * time) % (2 * (bw - 2 * r))) + 2 * (bw - 2 * r)) % (2 * (bw - 2 * r));
      const py = Math.abs(((i * 37 + Math.sin(a) * sp * time) % (2 * (bh - 2 * r))) + 2 * (bh - 2 * r)) % (2 * (bh - 2 * r));
      const x = bx + r + (px > bw - 2 * r ? 2 * (bw - 2 * r) - px : px), y = by + r + (py > bh - 2 * r ? 2 * (bh - 2 * r) - py : py);
      Lab.draw.sphere(c, x, y, i % 2 ? r * 0.75 : r, i % 2 ? '#F6B98A' : '#CDB8F5', { shadow: false });
    }
    // a gauge on the lid
    const gx = bx + bw * 0.8, gy = by - 2, gr = Math.min(28, h * 0.11);
    c.beginPath(); c.arc(gx, gy, gr, 0, Math.PI * 2); c.fillStyle = '#FFFDF2'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#141414'; c.stroke();
    const a = -Math.PI * 0.75 + (0.55 + 0.1 * Math.sin(time)) * Math.PI * 1.5 - Math.PI / 2;
    c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx + Math.cos(a) * gr * 0.8, gy + Math.sin(a) * gr * 0.8); c.lineWidth = 3; c.strokeStyle = '#D9503F'; c.stroke();
    const shade = c.createLinearGradient(0, h * 0.5, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.4)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
  }

  // ------------------------------------------------------------------------------------------------ a graph and bars
  /** Axes in a rect, with a title and axis names; returns the plot area and its mapping. */
  function axes(c, R, o, P) {
    const D = Lab.draw;
    const L = 44, B = 30, T = 22;
    const pl = { x: R.x + L, y: R.y + T, w: Math.max(10, R.w - L - 10), h: Math.max(10, R.h - T - B) };
    c.fillStyle = P.card2; D.rr(c, R.x, R.y, R.w, R.h, 12); c.fill();
    c.strokeStyle = P.line; c.lineWidth = 1;
    for (let k = 0; k <= 4; k++) {
      const y = pl.y + pl.h * k / 4; c.beginPath(); c.moveTo(pl.x, y); c.lineTo(pl.x + pl.w, y); c.stroke();
      D.text(c, o.yTick ? o.yTick(o.y0 + (o.y1 - o.y0) * (1 - k / 4)) : '', pl.x - 4, y, { size: 10, color: P.muted, align: 'right', weight: 600 });
    }
    for (let k = 0; k <= 4; k++) {
      const x = pl.x + pl.w * k / 4;
      D.text(c, o.xTick ? o.xTick(o.x0 + (o.x1 - o.x0) * k / 4) : '', x, pl.y + pl.h + 10, { size: 10, color: P.muted, align: 'center', weight: 600 });
    }
    c.strokeStyle = P.text; c.lineWidth = 2;
    c.beginPath(); c.moveTo(pl.x, pl.y); c.lineTo(pl.x, pl.y + pl.h); c.lineTo(pl.x + pl.w, pl.y + pl.h); c.stroke();
    D.text(c, o.title || '', R.x + 10, R.y + 11, { size: 12, color: P.text, weight: 800 });
    D.text(c, o.xName || '', pl.x + pl.w, pl.y + pl.h + 22, { size: 11, color: P.muted, align: 'right', weight: 700 });
    const X = v => pl.x + ((v - o.x0) / (o.x1 - o.x0 || 1)) * pl.w, Y = v => pl.y + pl.h - ((v - o.y0) / (o.y1 - o.y0 || 1)) * pl.h;
    return { pl, X, Y };
  }
  const niceMax = v => { if (!(v > 0)) return 1; const e = 10 ** Math.floor(Math.log10(v)), f = v / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e; };
  const tick = v => (Math.abs(v) >= 100 ? fix(v, 0) : Math.abs(v) >= 10 ? fix(v, 0) : fix(v, 1));

  /** Least squares: the line y = a x + b, the line through zero y = a x, and the curve y = a / x; the one that fits best. */
  function bestFit(pts) {
    const n = pts.length;
    if (n < 2) return null;
    let sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0;
    pts.forEach(([x, y]) => { sx += x; sy += y; sxx += x * x; sxy += x * y; syy += y * y; });
    const den = n * sxx - sx * sx, my = sy / n;
    const ssTot = pts.reduce((s, p) => s + (p[1] - my) ** 2, 0) || 1e-12;
    const r2 = f => 1 - pts.reduce((s, p) => s + (p[1] - f(p[0])) ** 2, 0) / ssTot;
    const out = [];
    if (Math.abs(den) > 1e-12) { const a = (n * sxy - sx * sy) / den, b0 = (sy - a * sx) / n; out.push({ kind: 'line', a, b: b0, f: x => a * x + b0 }); }
    if (sxx > 0) { const a = sxy / sxx; out.push({ kind: 'prop', a, f: x => a * x }); }
    if (pts.every(p => p[0] > 0)) { const s1 = pts.reduce((s, p) => s + p[1] / p[0], 0), s2 = pts.reduce((s, p) => s + 1 / (p[0] * p[0]), 0); const a = s1 / s2; out.push({ kind: 'inv', a, f: x => a / x }); }
    out.forEach(o => { o.r2 = r2(o.f); });
    // the simplest that fits: through zero, or the curve, unless the free line is clearly better
    out.sort((p, q) => q.r2 - p.r2);
    const best = out[0], simple = out.find(o => o.kind !== 'line' && o.r2 > best.r2 - 0.01);
    return simple || best;
  }

  // ------------------------------------------------------------------------------------------------ the gas screens
  const QTY = ['P', 'V', 'T', 'N'];
  function gasScreen(mode) {
    return function (ctx) {
      loadPref();
      const t = ctx.t, el = ctx.el, D = ctx.draw;
      const isLaws = mode === 'laws', isPush = mode === 'push', isSpeeds = mode === 'speeds', isMix = mode === 'mixing';
      const hasChart = isLaws || isPush || isSpeeds || isMix;
      const seed = Math.floor(Math.random() * 4294967296);
      // the mixing screen's two sides
      const mix = { n: [100, 100], m: [28, 4], r: [125, 85], T: [300, 300] };
      let b;
      function newMixBox() {
        b = G.makeBox({ W: 15000, seed, divider: true, noBlow: true, kinds: [{ m: mix.m[0], r: mix.r[0] }, { m: mix.m[1], r: mix.r[1] }] });
        G.scatter(b, 0, mix.n[0], mix.T[0], 0, 7500); G.scatter(b, 1, mix.n[1], mix.T[1], 7500, 15000);
        S.mixPts = []; S.half = null; S.nextMix = 0;
      }
      const S = {
        paused: false, speed: ctx.reduce ? 'slow' : 'normal', ruler: true, real: false, arrow: true, held: false,
        hits: { win: 10, start: null, h0: 0, count: 0, done: false },
        watch: { on: false, t0: 0, acc: 0 },
        lock: { heater: false, wall: false, lid: false, pump: false }, hidden: { P: false, mass: false },
        inject: 'box', injectT: 300, show: 'all', zoom: 2, curve: true, chart: 'speed',
        holdWhy: '', predictOn: false, predictShown: false, prediction: '',
        gx: 'T', gy: 'P', rows: [], mixPts: [], half: null, nextMix: 0,
        markers: true, flowArrows: true, trace: false, scale: true,
        e0: 0, mystery: null, hist: null, histAt: -1, pumpAnim: [0, 0], lastBlown: false, lastBroke: null,
      };
      if (isMix) newMixBox();
      else { b = G.makeBox({ seed }); G.add(b, 0, isSpeeds ? 60 : 0, 300); if (isSpeeds) G.add(b, 1, 60, 300); }
      if (isPush) { G.setWidth(b, 12000); G.scatter(b, 0, 100, 300, 0, b.W); }
      const zeroLedger = () => { S.e0 = G.kinetic(b); b.work = 0; b.heat = 0; b.pumped = 0; b.escaped = 0; };
      zeroLedger();
      const side = {};
      let geo = null, drag = null, lastSide = 0, lastLabel = 0, goalEl = null;

      // ---------------------------------------------------------------------------------- what is happening, in words
      const nameOf = k => (S.mystery != null && k === 0 ? t('kind.mystery') : isMix ? t('kind.side' + k) : t('kind.' + k));
      const P = () => (b.everHit || !b.x.length ? (S.real ? G.pressureMeasured(b) : G.pressureIdeal(b)) : 0);
      function describe() {
        const out = [];
        if (isMix) {
          const s = G.sides(b);
          out.push(t('desc.mix', { a: s.left[0], b: s.right[0], c: s.left[1], d: s.right[1] }));
          out.push(t(b.divider ? 'desc.dividerIn' : 'desc.dividerOut'));
          return out.join(' ');
        }
        out.push(t('desc.box', { w: nm(b.W), big: G.count(b, 0), small: G.count(b, 1) }));
        out.push(t('desc.read', { T: tText(G.temperature(b)), P: S.hidden.P || hideP() ? t('out.hidden') : pText(P()) }));
        out.push(t(b.lid.blown ? 'desc.lidBlown' : b.lid.gap > 0 ? 'desc.lidOpen' : 'desc.lidShut'));
        return out.join(' ');
      }
      const hideP = () => S.hidden.P || (S.predictOn && !S.predictShown);

      // ---------------------------------------------------------------------------------- changing things
      function pump(k, n) {
        if (S.lock.pump || isMix) { ctx.toast(t('say.locked')); return; }
        const T = isSpeeds && S.inject === 'set' ? S.injectT : undefined;
        const got = G.add(b, k, n, T);
        if (!got) { ctx.toast(t('say.full')); return; }
        S.pumpAnim[k] = 1; ctx.sfx('click'); changed();
        ctx.announce(t('say.pumped', { n: got, what: nameOf(k).toLowerCase(), N: G.count(b, k) }));
      }
      function takeAway(k, n) {
        if (S.lock.pump || isMix) { ctx.toast(t('say.locked')); return; }
        if (!G.remove(b, k, n)) return;
        ctx.sfx('click'); changed();
      }
      function emptyBox() { if (S.lock.pump || isMix) { ctx.toast(t('say.locked')); return; } G.empty(b); zeroLedger(); changed(); ctx.announce(t('say.emptied')); }
      function wallLocked() { return S.lock.wall || b.hold.which === 'V' || b.hold.which === 'PV' || isMix; }
      function setW(W) {
        if (wallLocked()) { ctx.toast(t(b.hold.which === 'V' || b.hold.which === 'PV' ? 'say.wallHeld' : 'say.locked')); return; }
        if (isPush) G.moveWall(b, W); else G.setWidth(b, W);
        changed();
      }
      function nudgeWall(d) { setW((isPush && b.wallTarget != null ? b.wallTarget : b.W) + d); }
      function setLid(gap) {
        if (S.lock.lid) { ctx.toast(t('say.locked')); return; }
        if (b.lid.blown) return;
        b.lid.gap = Math.max(0, Math.min(4000, gap));
        if (side.lid) side.lid.set(b.lid.gap / 1000);
      }
      function lidBack() { b.lid.blown = false; b.lid.gap = 0; if (side.lid) side.lid.set(0); changed(); ctx.announce(t('say.lidBack')); }
      function setHeat(v) {
        if (S.lock.heater) { ctx.toast(t('say.heaterLocked')); v = 0; }
        if (b.hold.which === 'T' || b.hold.which === 'PT') { if (v) ctx.toast(t('say.heatHeld')); v = 0; }
        b.heater = Math.max(-1, Math.min(1, v));
        if (side.heat) side.heat.set(Math.round(b.heater * 100));
      }
      function hold(which) {
        const r = G.setHold(b, which);
        S.holdWhy = r.ok ? '' : t('hold.no.' + r.why);
        if (!r.ok) { if (side.hold) side.hold.set('none'); ctx.toast(S.holdWhy); ctx.announce(S.holdWhy); }
        if (b.hold.which === 'T' || b.hold.which === 'PT') setHeat(0);
        refreshSide();
        return r;
      }
      function changed() { if (S.predictOn) S.predictShown = false; refreshSide(); }
      function startHits() { S.hits = { win: S.hits.win, start: b.t, h0: b.hits, count: 0, done: false }; ctx.announce(t('say.hitsStart', { n: S.hits.win })); }
      function watchToggle() {
        const w = S.watch;
        if (w.on) { w.acc += b.t - w.t0; w.on = false; ctx.announce(t('say.watchStop', { t: fix(w.acc, 1) })); }
        else { w.t0 = b.t; w.on = true; }
        refreshSide();
      }
      function watchReset() { S.watch = { on: false, t0: 0, acc: 0 }; refreshSide(); }
      const watchTime = () => S.watch.acc + (S.watch.on ? b.t - S.watch.t0 : 0);
      function setPaused(v) { S.paused = v; if (side.play) { side.play.textContent = t(v ? 'ctl.play' : 'ctl.pause'); side.play.setAttribute('aria-pressed', String(v)); } ctx.announce(t(v ? 'say.paused' : 'say.playing')); }
      function stepOnce() { if (!S.paused) setPaused(true); advance(0.1, true); }
      function setDivider(on) {
        if (!isMix) return;
        G.setDivider(b, on);
        if (!on && S.half == null && !S.mixPts.length) S.nextMix = b.t;
        ctx.sfx('click'); refreshSide();
        ctx.announce(t(on ? 'say.dividerIn' : 'say.dividerOut'));
      }
      function setMix(k, what, v) {
        if (b.removedAt != null) { ctx.toast(t('say.mixLocked')); refreshSide(); return; }
        mix[what][k] = v; newMixBox(); refreshSide();
      }

      // ---------------------------------------------------------------------------------- time
      function advance(sec, step) {
        const ps = step ? sec : sec * RATE[S.speed];
        G.step(b, ps);
        afterStep();
      }
      function afterStep() {
        const h = S.hits;
        if (h.start != null && !h.done) { h.count = b.hits - h.h0; if (b.t - h.start >= h.win) { h.done = true; ctx.announce(t('say.hitsDone', { n: h.count, w: h.win })); } }
        if (b.lid.blown && !S.lastBlown) { ctx.toast(t('say.blew')); ctx.announce(t('say.blew')); ctx.sfx('hit'); }
        S.lastBlown = b.lid.blown;
        if (b.broke && b.broke !== S.lastBroke) { S.holdWhy = t('hold.broke.' + b.broke); if (side.hold) side.hold.set('none'); ctx.toast(S.holdWhy); ctx.announce(S.holdWhy); }
        S.lastBroke = b.broke;
        if (isMix && b.removedAt != null) {
          while (b.t >= S.nextMix && S.mixPts.length < 600) { S.mixPts.push([b.t - b.removedAt, G.mixedness(b)]); S.nextMix += 1; }
          if (S.half == null && G.mixedness(b) >= 0.5) { S.half = b.t - b.removedAt; ctx.announce(t('say.half', { t: fix(S.half, 1) })); }
        }
        if (isSpeeds && (b.t - S.histAt >= 1 || !S.hist)) { S.hist = hists(); S.histAt = b.t; }
        if (isSpeeds) smoothAvg();
      }
      /** The averages, smoothed over about 10 ps so they can be read (each kind's count is exact). */
      function smoothAvg(reset) {
        const now = G.averages(b), dtp = b.t - (S.avgAt == null ? b.t : S.avgAt);
        if (reset || !S.avg || S.avg.some((a, k) => a.n !== now[k].n)) S.avg = now.map(a => ({ ...a }));
        else { const f = Math.min(1, dtp / 10); S.avg.forEach((a, k) => { a.speed += (now[k].speed - a.speed) * f; a.energy += (now[k].energy - a.energy) * f; }); }
        S.avgAt = b.t;
      }
      function hists() {
        const out = {};
        ['speed', 'energy'].forEach(w => { out[w] = [0, 1].map(k => G.histogram(b, w, k, 30, w === 'speed' ? 3000 : 40)); });
        return out;
      }

      // ---------------------------------------------------------------------------------- layout
      function goalBottom() {
        if (!goalEl || !ctx.stageEl) return 0;
        const g = goalEl.getBoundingClientRect(), s = ctx.stageEl.canvas.getBoundingClientRect();
        return g.height ? Math.max(0, g.bottom - s.top + 6) : 0;
      }
      function layout(w, h) {
        const top = goalBottom();
        const R = { x: 8, y: top + 4, w: w - 16, h: h - top - 10 };
        let boxR = R, chartR = null;
        if (hasChart) {
          if (R.w > R.h * 1.3) { const bw = Math.round(R.w * (isMix ? 0.62 : 0.58)); boxR = { x: R.x, y: R.y, w: bw, h: R.h }; chartR = { x: R.x + bw + 10, y: R.y + 4, w: R.w - bw - 10, h: R.h - 8 }; }
          else { const bh = Math.round(R.h * 0.56); boxR = { x: R.x, y: R.y, w: R.w, h: bh }; chartR = { x: R.x, y: R.y + bh + 6, w: R.w, h: R.h - bh - 6 }; }
        }
        const instr = isMix ? ['watch'] : isSpeeds ? ['thermo', 'gauge'] : ['thermo', 'gauge', 'hits', 'watch'];
        const iH = Math.max(40, Math.min(62, boxR.h * 0.2));
        const left = isMix ? 8 : 46, right = isMix ? 8 : 40, below = 14 + (S.ruler || isMix ? 28 : 6);
        const maxW = isMix ? 15000 : G.WMAX, pad = 125;
        const s = Math.max(0.004, Math.min((boxR.w - left - right) / (maxW + 2 * pad), (boxR.h - iH - below - 6) / (G.H + 2 * pad)));
        const extra = Math.max(0, boxR.w - left - right - (maxW + 2 * pad) * s);
        const x0 = boxR.x + left + pad * s + extra / 2, y0 = boxR.y + iH + pad * s;
        const ins = instr.map((k, i) => ({ k, x: boxR.x + (boxR.w / instr.length) * (i + 0.5), y: boxR.y + iH / 2 - 2, w: boxR.w / instr.length - 8, h: iH - 8 }));
        const pumps = isMix ? [] : [0, 1].map(k => ({ k, x: x0 - pad * s - 26, y: y0 + G.H * s * (k ? 0.78 : 0.36), w: 20, h: G.H * s * 0.36 }));
        return { w, h, s, x0, y0, pad: pad * s, boxR, chartR, ins, pumps, iH, maxW };
      }
      const X = x => geo.x0 + x * geo.s, Y = y => geo.y0 + y * geo.s;
      const wallX = () => X(b.W) + geo.pad;
      const handle = () => ({ x: wallX() + 16, y: Y(G.H / 2) });

      // ---------------------------------------------------------------------------------- drawing
      function draw(c, w, h, dt) {
        if (w < 120 || h < 120) return;
        if (!S.paused && !drag) advance(Math.min(dt, 0.05));
        S.pumpAnim = S.pumpAnim.map(a => Math.max(0, a - dt * 3));
        geo = layout(w, h);
        const Pc = colors();
        c.fillStyle = Pc.card; c.fillRect(0, 0, w, h);
        drawBox(c, Pc);
        drawInstruments(c, Pc);
        if (isLaws) drawGraph(c, geo.chartR, Pc);
        if (isPush) drawLedger(c, geo.chartR, Pc);
        if (isSpeeds) drawHist(c, geo.chartR, Pc);
        if (isMix) drawMixGraph(c, geo.chartR, Pc);
        if (S.paused) D.pill(c, X(b.W / 2), Y(G.H) - 14, t('say.paused'), Pc.text, { size: 12 });
        const now = performance.now();
        if (now - lastSide > 250) { lastSide = now; refreshSide(); }
        if (now - lastLabel > 1000) { lastLabel = now; ctx.stageEl.canvas.setAttribute('aria-label', t('bench.' + mode) + ' ' + describe()); }
      }
      function drawBox(c, Pc) {
        const s = geo.s, pad = geo.pad, L = X(0) - pad, T0 = Y(0) - pad, R = wallX(), B = Y(G.H) + pad;
        // the inside
        c.fillStyle = Pc.card2; c.fillRect(L, T0, R - L, B - T0);
        // the trace of one particle (Mixing)
        if (isMix && S.trace && b.track.path.length > 1) {
          c.save(); c.strokeStyle = Pc.muted; c.lineWidth = 1.5; c.beginPath();
          b.track.path.forEach((p, i) => { if (i) c.lineTo(X(p[0]), Y(p[1])); else c.moveTo(X(p[0]), Y(p[1])); });
          c.lineTo(X(b.x[b.track.i]), Y(b.y[b.track.i])); c.stroke(); c.restore();
        }
        // the particles
        for (let i = 0; i < b.x.length; i++) {
          const k = b.k[i], sp = sprite(KC[k], b.kinds[k].r * s);
          c.drawImage(sp, X(b.x[i]) - sp.half, Y(b.y[i]) - sp.half, sp.half * 2, sp.half * 2);
        }
        if (isMix && S.trace && b.x.length) { c.beginPath(); c.arc(X(b.x[b.track.i]), Y(b.y[b.track.i]), b.kinds[b.k[b.track.i]].r * s + 4, 0, Math.PI * 2); c.lineWidth = 2.5; c.strokeStyle = Pc.text; c.stroke(); }
        // the walls: left, bottom, the moving right wall
        c.lineWidth = 5; c.strokeStyle = Pc.text; c.lineCap = 'round';
        c.beginPath(); c.moveTo(L, T0); c.lineTo(L, B); c.lineTo(R, B); c.stroke();
        c.beginPath(); c.moveTo(R, T0 - 4); c.lineTo(R, B); c.stroke();
        if (!isMix) {
          // the piston's rod and handle
          const hd = handle();
          c.lineWidth = 6; c.strokeStyle = '#8C8C86'; c.beginPath(); c.moveTo(R, hd.y); c.lineTo(hd.x, hd.y); c.stroke();
          c.fillStyle = wallLocked() ? '#8C8C86' : '#1F9D63'; D.rr(c, hd.x - 6, hd.y - 26, 14, 52, 6); c.fill();
          c.lineWidth = 2; c.strokeStyle = Pc.text; c.stroke();
          if (isPush && S.arrow && Math.abs(b.u) > 1) D.arrow(c, hd.x + 4, hd.y - 40, hd.x + 4 + Math.sign(b.u) * (10 + 40 * Math.abs(b.u) / G.WALL_MAX), hd.y - 40, '#D9503F', 5);
        }
        // the lid (slides right to open a gap at the left; off and tilted when it blew)
        c.lineWidth = 6; c.strokeStyle = Pc.text;
        if (b.lid.blown) {
          c.save(); c.translate(L + 30, T0 - 20); c.rotate(-0.35); c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.min(120, (R - L) * 0.5), 0); c.stroke(); c.restore();
        } else {
          const gx = X(b.lid.gap);
          c.beginPath(); c.moveTo(Math.max(L, gx), T0); c.lineTo(R + 2, T0); c.stroke();
          if (!isMix) { c.fillStyle = S.lock.lid ? '#8C8C86' : '#3C7FC9'; D.rr(c, Math.max(L, gx) + 4, T0 - 12, 26, 8, 4); c.fill(); }
        }
        // the divider (Mixing)
        if (isMix) {
          const mx = X(b.W / 2);
          c.save(); c.strokeStyle = b.divider ? Pc.text : Pc.line; c.lineWidth = b.divider ? 5 : 2; if (!b.divider) c.setLineDash([6, 6]);
          c.beginPath(); c.moveTo(mx, T0); c.lineTo(mx, B); c.stroke(); c.restore();
          c.fillStyle = '#1F9D63'; D.rr(c, mx - 12, T0 - 16, 24, 14, 6); c.fill();
          const sd = G.sides(b);
          if (S.markers) [0, 1].forEach(k => { if (sd.com[k] == null) return; const x = X(sd.com[k]); c.save(); c.strokeStyle = KC[k]; c.lineWidth = 2; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(x, T0); c.lineTo(x, B); c.stroke(); c.restore(); c.fillStyle = KC[k]; c.beginPath(); c.moveTo(x, B + 2); c.lineTo(x - 7, B + 13); c.lineTo(x + 7, B + 13); c.closePath(); c.fill(); });
          if (S.flowArrows && b.removedAt != null) [0, 1].forEach(k => {
            const f = sd.flow[k], y = Y(G.H * (k ? 0.62 : 0.38)), len = v => Math.min(80, 8 + v * 120);
            if (f.lr > 0) D.arrow(c, mx + 4, y - 8, mx + 4 + len(f.lr), y - 8, KC[k], 5);
            if (f.rl > 0) D.arrow(c, mx - 4, y + 8, mx - 4 - len(f.rl), y + 8, KC[k], 5);
          });
          if (S.scale) { const y = B + 22, x = L + 8; c.lineWidth = 3; c.strokeStyle = Pc.text; c.beginPath(); c.moveTo(x, y); c.lineTo(x + 1000 * s, y); c.stroke(); D.text(c, t('out.scale'), x + 1000 * s + 6, y, { size: 11, color: Pc.muted }); }
        }
        // the heater plate
        if (!isMix) {
          const hy = B + 4, glow = b.heater;
          c.fillStyle = glow > 0 ? `rgba(217,80,63,${0.25 + 0.6 * glow})` : glow < 0 ? `rgba(60,127,201,${0.25 - 0.6 * glow})` : Pc.line;
          D.rr(c, L, hy, R - L, 10, 5); c.fill();
          if (glow) D.text(c, t(glow > 0 ? 'out.heating' : 'out.cooling'), (L + R) / 2, hy + 5, { size: 10, color: Pc.text, align: 'center' });
          // the ruler
          if (S.ruler) {
            const ry = hy + 20; c.strokeStyle = Pc.text; c.lineWidth = 1.5;
            c.beginPath(); c.moveTo(X(0), ry); c.lineTo(X(b.W), ry); c.stroke();
            for (let k = 0; k * 1000 <= b.W + 1; k++) { const x = X(k * 1000); c.beginPath(); c.moveTo(x, ry - (k % 5 ? 4 : 7)); c.lineTo(x, ry); c.stroke(); }
            D.text(c, t('out.width', { w: nm(b.W) }), X(b.W / 2), ry + 9, { size: 11, color: Pc.text, align: 'center' });
          }
          // the pumps
          geo.pumps.forEach(p => {
            const a = S.pumpAnim[p.k];
            c.fillStyle = S.lock.pump ? '#8C8C86' : KC[p.k]; D.rr(c, p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, 6); c.fill();
            c.lineWidth = 2; c.strokeStyle = Pc.text; c.stroke();
            const hy2 = p.y - p.h / 2 - 8 + a * p.h * 0.4;
            c.lineWidth = 4; c.beginPath(); c.moveTo(p.x, hy2); c.lineTo(p.x, p.y - p.h / 2); c.stroke();
            c.beginPath(); c.moveTo(p.x - 10, hy2); c.lineTo(p.x + 10, hy2); c.stroke();
            c.lineWidth = 3; c.strokeStyle = Pc.muted; c.beginPath(); c.moveTo(p.x + p.w / 2, p.y + p.h / 4); c.quadraticCurveTo(L - 4, p.y + p.h / 4, L, Y(G.H * 0.62)); c.stroke();
          });
        }
      }
      function drawInstruments(c, Pc) {
        geo.ins.forEach(g => {
          const x = g.x, y = g.y, wd = g.w, ht = g.h, fs = Math.max(10, Math.min(13, wd / 9));
          if (g.k === 'gauge') {
            const r = Math.min(ht * 0.42, wd * 0.22), cx = x - wd * 0.22, kPa = P();
            c.beginPath(); c.arc(cx, y, r, 0, Math.PI * 2); c.fillStyle = Pc.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = Pc.text; c.stroke();
            c.beginPath(); c.arc(cx, y, r - 3, Math.PI * 0.25 - 0.4, Math.PI * 0.25); c.lineWidth = 3; c.strokeStyle = '#D9503F'; c.stroke();
            if (!hideP()) {
              const a = Math.PI * 0.75 + Math.min(1.02, kPa / G.PMAX) * Math.PI * 1.5;
              c.beginPath(); c.moveTo(cx, y); c.lineTo(cx + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85); c.lineWidth = 2.5; c.strokeStyle = '#D9503F'; c.stroke();
            }
            D.text(c, hideP() ? '?' : pText(kPa), cx + r + 6, y, { size: fs + 1, color: Pc.text, weight: 800 });
          } else if (g.k === 'thermo') {
            const T = G.temperature(b), tx = x - wd * 0.3;
            c.fillStyle = Pc.card2; D.rr(c, tx - 4, y - ht * 0.42, 8, ht * 0.7, 4); c.fill(); c.lineWidth = 1.5; c.strokeStyle = Pc.text; c.stroke();
            const fh = Math.min(1, T / 1000) * ht * 0.66;
            c.fillStyle = '#D9503F'; c.fillRect(tx - 2, y + ht * 0.26 - fh, 4, fh);
            c.beginPath(); c.arc(tx, y + ht * 0.32, 6, 0, Math.PI * 2); c.fill();
            D.text(c, tText(T), tx + 12, y, { size: fs + 1, color: Pc.text, weight: 800 });
          } else if (g.k === 'hits') {
            const hb = S.hits;
            c.fillStyle = Pc.card2; D.rr(c, x - wd / 2, y - ht / 2, wd, ht, 10); c.fill();
            D.text(c, t('ins.hits'), x, y - ht * 0.22, { size: fs - 1, color: Pc.muted, align: 'center' });
            D.text(c, hb.start == null ? '—' : String(hb.count) + (hb.done ? '' : ' …'), x, y + ht * 0.18, { size: fs + 2, color: Pc.text, align: 'center', weight: 800 });
          } else if (g.k === 'watch') {
            c.fillStyle = Pc.card2; D.rr(c, x - wd / 2, y - ht / 2, wd, ht, 10); c.fill();
            D.text(c, t('ins.watch'), x, y - ht * 0.22, { size: fs - 1, color: Pc.muted, align: 'center' });
            D.text(c, fix(watchTime(), 1) + ' ps', x, y + ht * 0.18, { size: fs + 2, color: S.watch.on ? '#1F9D63' : Pc.text, align: 'center', weight: 800 });
          }
        });
      }
      /** Gas laws: a live point, the recorded points and the best fit. */
      function val(q) {
        if (q === 'P') return G.toUnit(G.pressureIdeal(b), pref.p);
        if (q === 'V') return G.volume(b);
        if (q === 'T') return tIn(G.shownT(G.temperature(b)));
        return b.x.length;
      }
      const qName = q => t('q.' + q) + ' (' + (q === 'P' ? pref.p : q === 'V' ? 'nm³' : q === 'T' ? tUnit() : t('q.count')) + ')';
      const rowVal = (r, q) => (q === 'P' ? G.toUnit(r.P, pref.p) : q === 'V' ? r.V : q === 'T' ? tIn(r.T) : r.N);
      function graphData() {
        const pts = S.rows.map(r => [rowVal(r, S.gx), rowVal(r, S.gy)]);
        return { pts, fit: S.gx !== S.gy ? bestFit(pts) : null };
      }
      function drawGraph(c, R, Pc) {
        const { pts, fit } = graphData(), live = [val(S.gx), val(S.gy)], hy = hideP() && (S.gx === 'P' || S.gy === 'P');
        const all = pts.concat([live]);
        const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
        const x0 = Math.min(0, ...xs), y0 = Math.min(0, ...ys), x1 = niceMax(Math.max(...xs) * 1.15), y1 = niceMax(Math.max(...ys) * 1.15);
        const A = axes(c, R, { title: t('graph.title', { y: t('q.' + S.gy), x: t('q.' + S.gx) }), xName: qName(S.gx), x0, x1, y0, y1, xTick: tick, yTick: tick }, Pc);
        D.text(c, qName(S.gy), A.pl.x + 4, A.pl.y + 8, { size: 11, color: Pc.muted });
        c.save(); c.beginPath(); c.rect(A.pl.x, A.pl.y, A.pl.w, A.pl.h); c.clip();
        if (fit) {
          c.strokeStyle = '#1F9D63'; c.lineWidth = 2.5; c.beginPath();
          for (let k = 0; k <= 60; k++) { const x = x0 + (x1 - x0) * k / 60; const y = fit.f(x); if (!isFinite(y)) continue; const px = A.X(x), py = A.Y(y); if (k) c.lineTo(px, py); else c.moveTo(px, py); }
          c.stroke();
        }
        pts.forEach(p => { c.beginPath(); c.arc(A.X(p[0]), A.Y(p[1]), 5, 0, Math.PI * 2); c.fillStyle = '#7B4FC9'; c.fill(); });
        if (!hy) { c.beginPath(); c.arc(A.X(live[0]), A.Y(live[1]), 7, 0, Math.PI * 2); c.lineWidth = 3; c.strokeStyle = '#D9503F'; c.stroke(); }
        c.restore();
      }
      function drawLedger(c, R, Pc) {
        const L = ledger(), items = [['work', L.work, '#D9503F'], ['heat', L.heat, '#E8A33D'], ['inout', L.inout, '#3C7FC9'], ['change', L.change, '#1F9D63']];
        const m = niceMax(Math.max(1, ...items.map(i => Math.abs(i[1]))));
        const A = axes(c, R, { title: t('ledger.title'), x0: 0, x1: 1, y0: -m, y1: m, yTick: tick }, Pc);
        const bw = A.pl.w / items.length;
        c.strokeStyle = Pc.text; c.lineWidth = 1.5; c.beginPath(); c.moveTo(A.pl.x, A.Y(0)); c.lineTo(A.pl.x + A.pl.w, A.Y(0)); c.stroke();
        items.forEach((it, i) => {
          const x = A.pl.x + bw * i + bw * 0.18, y = A.Y(Math.max(0, it[1])), hgt = Math.abs(A.Y(it[1]) - A.Y(0));
          c.fillStyle = it[2]; c.fillRect(x, y, bw * 0.64, Math.max(1, hgt));
          D.text(c, t('ledger.' + it[0] + '.s'), x + bw * 0.32, A.pl.y + A.pl.h + 10, { size: 10, color: Pc.text, align: 'center' });
        });
        D.text(c, 'zJ', A.pl.x + 4, A.pl.y + 8, { size: 11, color: Pc.muted });
      }
      function ledger() {
        const ke = G.kinetic(b);
        return { work: G.zJ(b.work), heat: G.zJ(b.heat), inout: G.zJ(b.pumped - b.escaped), change: G.zJ(ke - S.e0), energy: G.zJ(ke) };
      }
      function drawHist(c, R, Pc) {
        if (!S.hist) S.hist = hists();
        const what = S.chart, data = S.hist[what], max = what === 'speed' ? 3000 : 40, ymax = [5, 10, 20, 50, 100, 200][S.zoom];
        const kinds = S.show === 'all' ? [0, 1] : [S.show === 'big' ? 0 : 1];
        const A = axes(c, R, { title: t('hist.' + what), xName: what === 'speed' ? t('hist.speedX') : t('hist.energyX'), x0: 0, x1: max, y0: 0, y1: ymax, xTick: tick, yTick: v => fix(v, 0) }, Pc);
        D.text(c, t('hist.count'), A.pl.x + 4, A.pl.y + 8, { size: 11, color: Pc.muted });
        const bw = A.pl.w / 30;
        c.save(); c.beginPath(); c.rect(A.pl.x, A.pl.y - 2, A.pl.w, A.pl.h + 2); c.clip();
        for (let i = 0; i < 30; i++) {
          let acc = 0;
          kinds.forEach(k => { const v = data[k][i]; if (!v) return; const y0 = A.Y(acc), y1 = A.Y(acc + v); c.fillStyle = KC[k]; c.fillRect(A.pl.x + i * bw + 1, y1, bw - 2, y0 - y1); acc += v; });
        }
        if (S.curve) {
          const T = G.temperature(b);
          c.strokeStyle = Pc.text; c.lineWidth = 2; c.setLineDash([5, 4]); c.beginPath();
          for (let k = 0; k <= 80; k++) {
            const v = max * k / 80;
            let y = 0; kinds.forEach(kk => { const n = G.count(b, kk); y += n * (what === 'speed' ? G.speedSpread(v, b.kinds[kk].m, T) : G.energySpread(v, T)) * (max / 30); });
            if (k) c.lineTo(A.X(v), A.Y(y)); else c.moveTo(A.X(v), A.Y(y));
          }
          c.stroke(); c.setLineDash([]);
        }
        c.restore();
      }
      function drawMixGraph(c, R, Pc) {
        const span = Math.max(20, niceMax(((S.mixPts.length ? S.mixPts[S.mixPts.length - 1][0] : 0) + 1) * 1.1));
        const A = axes(c, R, { title: t('mixgraph.title'), xName: t('mixgraph.x'), x0: 0, x1: span, y0: 0, y1: 1, xTick: tick, yTick: v => fix(v * 100, 0) + '%' }, Pc);
        c.strokeStyle = Pc.line; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(A.pl.x, A.Y(0.5)); c.lineTo(A.pl.x + A.pl.w, A.Y(0.5)); c.stroke(); c.setLineDash([]);
        if (S.mixPts.length > 1) { c.strokeStyle = '#1F9D63'; c.lineWidth = 2.5; c.beginPath(); S.mixPts.forEach((p, i) => { if (i) c.lineTo(A.X(p[0]), A.Y(p[1])); else c.moveTo(A.X(p[0]), A.Y(p[1])); }); c.stroke(); }
        if (S.half != null) { const x = A.X(S.half); c.strokeStyle = '#D9503F'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, A.pl.y); c.lineTo(x, A.pl.y + A.pl.h); c.stroke(); D.pill(c, Math.min(x, A.pl.x + A.pl.w - 50), A.pl.y + 12, t('out.halfShort', { t: fix(S.half, 1) }), '#D9503F', { size: 11 }); }
      }

      // ---------------------------------------------------------------------------------- the pointer and keys
      function down(x, y) {
        if (!geo) return;
        if (isMix) {
          const mx = X(b.W / 2);
          if (Math.abs(x - mx) < 18 && y < Y(0) + 10 && y > Y(0) - geo.pad - 26) setDivider(!b.divider);
          return;
        }
        const p = geo.pumps.find(q => Math.abs(x - q.x) < q.w && Math.abs(y - q.y) < q.h / 2 + 14);
        if (p) { drag = { kind: 'pump', k: p.k, y0: y, done: false }; return; }
        const hd = handle();
        if (Math.abs(x - hd.x) < 26 && Math.abs(y - hd.y) < 40) { drag = { kind: 'wall', dx: x - wallX() }; return; }
        const T0 = Y(0) - geo.pad;
        if (Math.abs(y - T0) < 18 && x > X(b.lid.gap) - 10 && x < wallX()) { drag = { kind: 'lid', x0: x, g0: b.lid.gap }; }
      }
      function move(x, y) {
        if (!drag || !geo) return;
        if (drag.kind === 'wall') { const W = (x - drag.dx - geo.pad - geo.x0) / geo.s; setW(Math.round(W / 50) * 50); }
        else if (drag.kind === 'lid') setLid(drag.g0 + (x - drag.x0) / geo.s);
        else if (drag.kind === 'pump' && !drag.done && y - drag.y0 > 16) { drag.done = true; pump(drag.k, 10); }
      }
      function up() {
        if (drag && drag.kind === 'pump' && !drag.done) pump(drag.k, 10);
        if (drag && drag.kind === 'wall' && isPush) { /* the wall goes on to where it was dragged */ }
        drag = null;
      }
      function key(ev) {
        const k = ev.key.toLowerCase();
        let used = true;
        if (ev.key === ' ') setPaused(!S.paused);
        else if (ev.key === '.') stepOnce();
        else if (isMix) {
          if (k === 'd') setDivider(!b.divider);
          else if (k === 'w') watchToggle();
          else used = false;
        } else if (ev.key === 'ArrowLeft') nudgeWall(ev.shiftKey ? -100 : -500);
        else if (ev.key === 'ArrowRight') nudgeWall(ev.shiftKey ? 100 : 500);
        else if (k === 'b') { if (ev.shiftKey) takeAway(0, 10); else pump(0, 10); }
        else if (k === 's') { if (ev.shiftKey) takeAway(1, 10); else pump(1, 10); }
        else if (k === 'h') setHeat(b.heater + 0.25);
        else if (k === 'c') setHeat(b.heater - 0.25);
        else if (k === 'o') setHeat(0);
        else if (k === 'l') setLid(b.lid.gap + (ev.shiftKey ? -500 : 500));
        else if (k === 't') startHits();
        else if (k === 'w') watchToggle();
        else if (k === 'e') emptyBox();
        else used = false;
        if (used) { ev.preventDefault(); refreshSide(); }
      }

      // ---------------------------------------------------------------------------------- the side panel
      const dk = (e, k) => { e.setAttribute('data-k', k); return e; };
      function build() {
        if (isLaws) buildLaws();
        if (isPush) buildPush();
        if (isSpeeds) buildSpeeds();
        if (isMix) { buildMix(); buildRun(); return; }
        buildReadouts();
        buildParticles();
        buildBox();
        buildHeat();
        if (!isSpeeds) buildMeasure();
        buildUnits();
        buildRun();
        ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('side.keys') }));
      }
      function buildReadouts() {
        const p = ctx.panel(t('panel.readouts'));
        side.read = {};
        ['T', 'P', 'V', 'N'].forEach(q => { const e = el('p', { class: 'gg-out', 'data-r': q }); p.appendChild(e); side.read[q] = e; });
        side.real = dk(ctx.check(p, t('ctl.real'), S.real, v => { S.real = v; refreshSide(); }), 'real');
        dk(ctx.button(p, t('ctl.describe'), () => { const s = describe(); ctx.say(s); ctx.announce(s); side.said.textContent = s; }), 'describe');
        side.said = el('p', { class: 'meta', style: 'margin:0' }); p.appendChild(side.said);
      }
      function buildParticles() {
        const p = ctx.panel(t('panel.particles'));
        side.counts = [0, 1].map(k => {
          const out = el('b', { class: 'gg-pn' });
          const btn = (txt, lbl, fn, key) => dk(el('button', { type: 'button', class: 'btn btn-icon gg-step', 'aria-label': lbl, text: txt, onclick: fn }), key);
          const what = () => nameOf(k).toLowerCase();
          p.appendChild(el('p', { class: 'gg-prow' }, [el('span', { class: 'gg-dot', style: 'background:' + KC[k] }), el('span', { class: 'gg-pname', text: nameOf(k) }), out]));
          p.appendChild(el('div', { class: 'gg-steps' }, [
            btn(MINUS + '50', t('ctl.take', { n: 50, what: what() }), () => takeAway(k, 50), 'minus50-' + k),
            btn(MINUS + '1', t('ctl.take', { n: 1, what: what() }), () => takeAway(k, 1), 'minus-' + k),
            btn('+1', t('ctl.add', { n: 1, what: what() }), () => pump(k, 1), 'plus-' + k),
            btn('+50', t('ctl.add', { n: 50, what: what() }), () => pump(k, 50), 'plus50-' + k)]));
          return out;
        });
        side.about = el('p', { class: 'meta', style: 'margin:0', text: t('kind.about') }); p.appendChild(side.about);
        const r = el('div', { class: 'row' }); p.appendChild(r);
        dk(ctx.button(r, t('ctl.empty'), emptyBox), 'empty');
        if (isSpeeds) dk(ctx.button(r, t('ctl.oneSpeed'), () => { G.oneSpeed(b); S.hist = hists(); ctx.announce(t('say.oneSpeed')); }), 'one-speed');
      }
      function buildBox() {
        const p = ctx.panel(t('panel.box'));
        const r = el('div', { class: 'row' }); p.appendChild(r);
        dk(ctx.button(r, t('ctl.narrower'), () => nudgeWall(-1000)), 'narrower');
        dk(ctx.button(r, t('ctl.wider'), () => nudgeWall(1000)), 'wider');
        side.lid = ctx.slider(p, { label: t('ctl.lid'), min: 0, max: 4, step: 0.5, value: 0, format: v => (v ? fix(v, 1) + ' nm' : t('ctl.lidShut')), change: v => setLid(v * 1000) });
        dk(side.lid.input, 'lid');
        side.lidBack = dk(ctx.button(p, t('ctl.lidBack'), lidBack), 'lid-back');
        side.collide = dk(ctx.check(p, t('ctl.collide'), b.collide, v => { b.collide = v; ctx.announce(t(v ? 'say.bumpOn' : 'say.bumpOff')); }), 'collide');
        if (!isSpeeds) side.rulerBox = dk(ctx.check(p, t('ctl.ruler'), S.ruler, v => { S.ruler = v; }), 'ruler');
      }
      function buildHeat() {
        const p = ctx.panel(t('panel.heat'));
        side.heat = ctx.slider(p, { label: t('ctl.heat'), min: -100, max: 100, step: 5, value: 0, format: v => (v > 0 ? t('ctl.heatOn', { n: v }) : v < 0 ? t('ctl.coolOn', { n: -v }) : t('ctl.heatOff')), change: v => setHeat(v / 100) });
        dk(side.heat.input, 'heat');
        dk(ctx.button(p, t('ctl.heatStop'), () => setHeat(0)), 'heat-off');
      }
      function buildMeasure() {
        const p = ctx.panel(t('panel.measure'));
        p.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('ctl.hitsWindow') }));
        ctx.seg(p, { label: t('ctl.hitsWindow'), value: S.hits.win, items: HIT_WINDOWS.map(n => ({ id: n, text: n + ' ps' })), change: v => { S.hits.win = v; } });
        const r = el('div', { class: 'row' }); p.appendChild(r);
        dk(ctx.button(r, t('ctl.hitsStart'), startHits), 'hits');
        side.hitsOut = el('p', { class: 'gg-out', 'data-r': 'hits' }); p.appendChild(side.hitsOut);
        const r2 = el('div', { class: 'row' }); p.appendChild(r2);
        side.watch = dk(ctx.button(r2, t('ctl.watchStart'), watchToggle), 'watch');
        dk(ctx.button(r2, t('ctl.watchReset'), watchReset), 'watch-reset');
        side.watchOut = el('p', { class: 'gg-out', 'data-r': 'watch' }); p.appendChild(side.watchOut);
      }
      function buildUnits() {
        const p = ctx.panel(t('panel.units'));
        side.pu = ctx.seg(p, { label: t('ctl.pUnits'), value: pref.p, items: ['kPa', 'atm', 'mmHg', 'psi'].map(u => ({ id: u, text: u })), change: v => { pref.p = v; ctx.store.set('gg.pu', v); refreshSide(); } });
        side.tu = ctx.seg(p, { label: t('ctl.tUnits'), value: pref.t, items: [{ id: 'K', text: t('unit.K') }, { id: 'C', text: '°C' }], change: v => { pref.t = v; ctx.store.set('gg.tu', v); refreshSide(); } });
      }
      function buildRun() {
        const p = ctx.panel(t('panel.run'));
        const r = el('div', { class: 'row' }); p.appendChild(r);
        side.play = dk(ctx.button(r, t('ctl.pause'), () => setPaused(!S.paused)), 'play'); side.play.setAttribute('aria-pressed', 'false');
        dk(ctx.button(r, t('ctl.step'), stepOnce), 'step');
        side.speed = ctx.seg(p, { label: t('ctl.speed'), value: S.speed, items: ['slow', 'normal', 'fast'].map(s => ({ id: s, text: t('speed.' + s) })), change: v => { S.speed = v; } });
        if (ctx.reduce) p.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('run.reduce') }));
      }
      // Gas laws
      function buildLaws() {
        const p = ctx.panel(t('panel.hold'));
        // what to hold steady: a list (five long choices would not fit a row of buttons on a phone or a Chromebook)
        const holdSel = el('select', { id: 'gg-hold', 'data-k': 'hold', style: 'width:100%;min-height:44px;font:inherit;font-weight:700;padding:0 10px;border:2px solid var(--line);border-radius:12px;background:var(--card);color:inherit' },
          ['none', 'V', 'T', 'PV', 'PT'].map(h => el('option', { value: h, text: t('hold.' + h) })));
        holdSel.addEventListener('change', () => hold(holdSel.value));
        p.appendChild(el('label', { for: 'gg-hold', class: 'sr-only', style: 'position:absolute;left:-9999px', text: t('panel.hold') }));
        p.appendChild(holdSel);
        side.hold = { set: id => { holdSel.value = id; } };
        side.holdNote = el('p', { class: 'meta gg-note', style: 'margin:0', role: 'status' }); p.appendChild(side.holdNote);
        const g = ctx.panel(t('panel.graph'));
        g.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('graph.y') }));
        side.gy = ctx.seg(g, { label: t('graph.y'), value: S.gy, items: QTY.map(q => ({ id: q, text: t('q.' + q + '.s') })), change: v => { S.gy = v; refreshSide(); } });
        g.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('graph.x') }));
        side.gx = ctx.seg(g, { label: t('graph.x'), value: S.gx, items: QTY.map(q => ({ id: q, text: t('q.' + q + '.s') })), change: v => { S.gx = v; refreshSide(); } });
        const r = el('div', { class: 'row' }); g.appendChild(r);
        dk(ctx.button(r, t('ctl.record'), record), 'record');
        dk(ctx.button(r, t('ctl.clear'), () => { S.rows = []; refreshSide(); }), 'clear');
        side.fit = el('p', { class: 'gg-out', 'data-r': 'fit' }); g.appendChild(side.fit);
        const tb = ctx.panel(t('panel.table'));
        side.table = el('table', { class: 'gg-table' }); tb.appendChild(side.table);
        dk(ctx.button(tb, t('ctl.copy'), copyTable), 'copy');
        const eq = ctx.panel(t('panel.equation'));
        side.eq = el('p', { class: 'gg-eq', 'data-r': 'eq' }); eq.appendChild(side.eq);
        side.eq2 = el('p', { class: 'meta', style: 'margin:0' }); eq.appendChild(side.eq2);
        const pr = ctx.panel(t('panel.predict'));
        side.predict = dk(ctx.check(pr, t('ctl.predict'), S.predictOn, v => { S.predictOn = v; S.predictShown = false; refreshSide(); }), 'predict');
        const id = 'pr-' + Math.random().toString(36).slice(2, 7);
        side.predIn = el('input', { id, type: 'text', inputmode: 'decimal', autocomplete: 'off', class: 'gg-ans', 'data-k': 'prediction' });
        side.predIn.addEventListener('input', () => { S.prediction = side.predIn.value; });
        pr.appendChild(el('label', { for: id, class: 'gg-field' }, [el('span', { text: t('ctl.myPrediction') }), side.predIn]));
        dk(ctx.button(pr, t('ctl.reveal'), reveal), 'reveal');
        side.predOut = el('p', { class: 'gg-out', 'data-r': 'pred' }); pr.appendChild(side.predOut);
      }
      function record() {
        if (!b.x.length) { ctx.toast(t('say.emptyRecord')); return; }
        if (hideP()) { ctx.toast(t('say.coveredRecord')); return; }
        S.rows.push({ P: G.pressureIdeal(b), V: G.volume(b), T: G.shownT(G.temperature(b)), N: b.x.length });
        ctx.sfx('click'); refreshSide();
        ctx.announce(t('say.recorded', { n: S.rows.length }));
      }
      function tableText() {
        const head = QTY.map(qName).join('\t');
        return [head].concat(S.rows.map(r => QTY.map(q => fix(rowVal(r, q), q === 'N' ? 0 : 2)).join('\t'))).join('\n');
      }
      function copyTable() {
        const text = tableText();
        const done = () => { ctx.toast(t('say.copied')); ctx.announce(t('say.copied')); };
        const fallback = () => {
          const ta = el('textarea', { class: 'gg-copy', 'aria-hidden': 'true' }); ta.value = text; document.body.appendChild(ta); ta.select();
          let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
          ta.remove();
          if (ok) done(); else ctx.toast(t('say.copyNo'));
        };
        try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback(); } catch (e) { fallback(); }
        S.copied = text;
      }
      function reveal() {
        S.predictShown = true;
        const v = parseNum(S.prediction), now = G.pressureIdeal(b);
        const msg = v == null ? t('pred.none', { p: pText(now) }) : t('pred.result', { mine: pNum(G.fromUnit(v, pref.p)) + ' ' + pref.p, p: pText(now), off: fix(Math.abs(G.fromUnit(v, pref.p) - now) / (now || 1) * 100, 0) });
        side.predOut.textContent = msg; ctx.announce(msg); ctx.say(msg);
        refreshSide();
      }
      // Push and pull
      function buildPush() {
        const p = ctx.panel(t('panel.wall'));
        const r = el('div', { class: 'row' }); p.appendChild(r);
        dk(ctx.button(r, t('ctl.pushIn'), () => nudgeWall(-1000)), 'push-in');
        dk(ctx.button(r, t('ctl.pullOut'), () => nudgeWall(1000)), 'pull-out');
        side.wallMax = ctx.slider(p, { label: t('ctl.wallMax'), min: 50, max: G.WALL_MAX, step: 25, value: G.WALL_MAX, format: v => v + ' m/s', change: v => { b.wallMax = v; } });
        dk(side.wallMax.input, 'wall-max');
        p.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('push.cap', { v: G.WALL_MAX }) }));
        side.arrow = dk(ctx.check(p, t('ctl.arrow'), S.arrow, v => { S.arrow = v; }), 'arrow');
        side.held = ctx.seg(p, { label: t('ctl.sealed'), value: 'sealed', items: [{ id: 'sealed', text: t('push.sealed') }, { id: 'held', text: t('push.held') }], change: v => setHeld(v === 'held') });
        side.wallOut = el('p', { class: 'gg-out', 'data-r': 'wall' }); p.appendChild(side.wallOut);
        const e = ctx.panel(t('panel.ledger'));
        side.ledger = {};
        ['work', 'heat', 'inout', 'change', 'energy'].forEach(k => { const o = el('p', { class: 'gg-out', 'data-r': 'ledger-' + k }); e.appendChild(o); side.ledger[k] = o; });
        e.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('ledger.note') }));
        dk(ctx.button(e, t('ctl.ledgerZero'), () => { zeroLedger(); refreshSide(); }), 'ledger-zero');
      }
      function setHeld(on) {
        S.held = on; b.thermostat = on && b.x.length ? G.temperature(b) : null;
        if (on) setHeat(0);
        ctx.announce(t(on ? 'say.held' : 'say.sealed'));
      }
      // Speeds
      function buildSpeeds() {
        const p = ctx.panel(t('panel.charts'));
        ctx.seg(p, { label: t('panel.charts'), value: S.chart, items: [{ id: 'speed', text: t('hist.speedS') }, { id: 'energy', text: t('hist.energyS') }], change: v => { S.chart = v; } });
        p.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('ctl.showKinds') }));
        side.show = ctx.seg(p, { label: t('ctl.showKinds'), value: S.show, items: [{ id: 'big', text: t('kind.0') }, { id: 'small', text: t('kind.1') }, { id: 'all', text: t('show.all') }], change: v => { S.show = v; } });
        const r = el('div', { class: 'row' }); p.appendChild(r);
        dk(ctx.button(r, t('ctl.zoomIn'), () => { S.zoom = Math.max(0, S.zoom - 1); refreshSide(); }), 'zoom-in');
        dk(ctx.button(r, t('ctl.zoomOut'), () => { S.zoom = Math.min(5, S.zoom + 1); refreshSide(); }), 'zoom-out');
        side.curve = dk(ctx.check(p, t('ctl.curve'), S.curve, v => { S.curve = v; }), 'curve');
        const a = ctx.panel(t('panel.averages'));
        side.avg = [0, 1].map(k => { const o = el('p', { class: 'gg-out', 'data-r': 'avg-' + k }); a.appendChild(o); return o; });
        side.kT = el('p', { class: 'meta', style: 'margin:0', 'data-r': 'kT' }); a.appendChild(side.kT);
        const pi = ctx.panel(t('panel.inject'));
        ctx.seg(pi, { label: t('panel.inject'), value: S.inject, items: [{ id: 'box', text: t('inject.box') }, { id: 'set', text: t('inject.set') }], change: v => { S.inject = v; refreshSide(); } });
        side.injectT = ctx.slider(pi, { label: t('inject.temp'), min: 50, max: 1000, step: 25, value: S.injectT, format: v => tText(v), change: v => { S.injectT = v; } });
        dk(side.injectT.input, 'inject-t');
      }
      // Mixing
      function buildMix() {
        const p = ctx.panel(t('panel.divider'));
        side.divider = dk(ctx.button(p, t('ctl.dividerOut'), () => setDivider(!b.divider), 'btn-go'), 'divider');
        side.mixLock = el('p', { class: 'meta', style: 'margin:0' }); p.appendChild(side.mixLock);
        side.mixSl = [0, 1].map(k => {
          const q = ctx.panel(t('panel.side' + k));
          const mk = (what, lbl, min, max, step, fmt) => dk(ctx.slider(q, { label: lbl, min, max, step, value: mix[what][k], format: fmt, change: v => setMix(k, what, v) }).input, what + '-' + k);
          return [mk('n', t('mix.n'), 0, 200, 10, v => String(v)), mk('m', t('mix.m'), 4, 64, 1, v => v + ' u'), mk('r', t('mix.r'), 50, 250, 25, v => v + ' pm'), mk('T', t('mix.T'), 50, 1000, 25, v => tText(v))];
        });
        const o = ctx.panel(t('panel.mixRead'));
        side.mix = {};
        ['count0', 'count1', 'temps', 'half', 'graham', 'mfp'].forEach(k => { const e = el('p', { class: 'gg-out', 'data-r': 'mix-' + k }); o.appendChild(e); side.mix[k] = e; });
        const s = ctx.panel(t('panel.show'));
        dk(ctx.check(s, t('show.markers'), S.markers, v => { S.markers = v; }), 'markers');
        dk(ctx.check(s, t('show.flow'), S.flowArrows, v => { S.flowArrows = v; }), 'flow');
        dk(ctx.check(s, t('show.trace'), S.trace, v => { S.trace = v; }), 'trace');
        dk(ctx.check(s, t('show.scale'), S.scale, v => { S.scale = v; }), 'scale');
        const w = ctx.panel(t('ins.watch'));
        const r = el('div', { class: 'row' }); w.appendChild(r);
        side.watch = dk(ctx.button(r, t('ctl.watchStart'), watchToggle), 'watch');
        dk(ctx.button(r, t('ctl.watchReset'), watchReset), 'watch-reset');
        side.watchOut = el('p', { class: 'gg-out', 'data-r': 'watch' }); w.appendChild(side.watchOut);
        buildUnitsT();
        ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('side.keysMix') }));
      }
      function buildUnitsT() {
        const p = ctx.panel(t('panel.units'));
        side.tu = ctx.seg(p, { label: t('ctl.tUnits'), value: pref.t, items: [{ id: 'K', text: t('unit.K') }, { id: 'C', text: '°C' }], change: v => { pref.t = v; ctx.store.set('gg.tu', v); refreshSide(); } });
      }

      function refreshSide() {
        const T = G.temperature(b);
        if (side.read) {
          side.read.T.textContent = t('out.T', { T: tText(T) });
          side.read.P.textContent = t('out.P', { P: hideP() ? t('out.hidden') : pText(P()) });
          side.read.V.textContent = t('out.V', { w: nm(b.W), v: fix(G.volume(b), 0), l: sci(G.litres(G.volume(b))) });
          side.read.N.textContent = t('out.N', { big: G.count(b, 0), small: G.count(b, 1), n: b.x.length });
        }
        if (side.counts) side.counts.forEach((o, k) => { o.textContent = G.count(b, k); });
        if (side.lidBack) { side.lidBack.hidden = !b.lid.blown; side.lid.input.disabled = b.lid.blown || S.lock.lid; }
        if (side.heat) side.heat.input.disabled = S.lock.heater || b.hold.which === 'T' || b.hold.which === 'PT' || (isPush && S.held);
        if (side.hitsOut) side.hitsOut.textContent = S.hits.start == null ? t('out.hitsNone') : t(S.hits.done ? 'out.hitsDone' : 'out.hitsRun', { n: S.hits.count, w: S.hits.win });
        if (side.watchOut) { side.watchOut.textContent = t('out.watch', { t: fix(watchTime(), 1) }); side.watch.textContent = t(S.watch.on ? 'ctl.watchStop' : 'ctl.watchStart'); }
        if (side.holdNote) side.holdNote.textContent = S.holdWhy || t('hold.note.' + b.hold.which);
        if (side.fit) {
          const { fit } = graphData();
          side.fit.textContent = S.rows.length < 2 ? t('fit.none') : !fit ? t('fit.same') : fitText(fit);
          const head = el('tr', {}, QTY.map(q => el('th', { scope: 'col', text: qName(q) })));
          side.table.replaceChildren(el('thead', {}, [head]), el('tbody', {}, S.rows.map(r => el('tr', {}, QTY.map(q => el('td', { text: fix(rowVal(r, q), q === 'N' ? 0 : q === 'P' && pref.p === 'atm' ? 2 : 1) }))))));
        }
        if (side.eq) {
          const Pk = G.pressureIdeal(b), V = G.volume(b), N = b.x.length;
          side.eq.textContent = hideP() ? t('eq.hidden') : t('eq.line', { P: pText(Pk), V: fix(V, 0), N, T: fix(G.shownT(T), 0) });
          side.eq2.textContent = hideP() ? '' : t('eq.both', { pv: sci(Pk * 1000 * V * 1e-27), nkt: sci(N * 1.380649e-23 * T) });
        }
        if (side.ledger) {
          const L = ledger(), z = v => (v > 0 ? '+' : '') + fix(v, 1) + ' zJ';
          ['work', 'heat', 'inout', 'change'].forEach(k => { side.ledger[k].textContent = t('ledger.' + k, { e: z(L[k]) }); });
          side.ledger.energy.textContent = t('ledger.energy', { e: fix(L.energy, 1) + ' zJ' });
          side.wallOut.textContent = t('out.wall', { u: fix(Math.abs(b.u), 0), dir: t(b.u < -1 ? 'wall.in' : b.u > 1 ? 'wall.out' : 'wall.still') });
        }
        if (side.avg) {
          if (!S.avg) smoothAvg(true);
          const av = S.avg;
          side.avg.forEach((o, k) => { o.textContent = av[k].n ? t('out.avg', { what: nameOf(k), v: fix(av[k].speed, 0), e: fix(av[k].energy, 2), m: S.hidden.mass && k === 0 ? '?' : b.kinds[k].m }) : t('out.avgNone', { what: nameOf(k) }); });
          side.kT.textContent = t('out.kT', { e: fix(G.zJ(G.KB * T), 2), T: tText(T) });
          side.injectT.input.disabled = S.inject !== 'set';
        }
        if (side.mix) {
          const s = G.sides(b);
          [0, 1].forEach(k => { side.mix['count' + k].textContent = t('mix.count', { what: nameOf(k), l: s.left[k], r: s.right[k] }); });
          side.mix.temps.textContent = t('mix.temps', { l: tText(s.T[0]), r: tText(s.T[1]) });
          side.mix.half.textContent = b.removedAt == null ? t('mix.notYet') : S.half != null ? t('out.half', { t: fix(S.half, 1) }) : t('mix.mixing', { t: fix(b.t - b.removedAt, 0), p: fix(G.mixedness(b) * 100, 0) });
          side.mix.graham.textContent = t('mix.graham', { r: fix(G.grahamRatio(b.kinds[0].m, b.kinds[1].m), 2), light: nameOf(b.kinds[0].m < b.kinds[1].m ? 0 : 1) });
          const f = G.meanFreePath(b);
          side.mix.mfp.textContent = t('mix.mfp', { m: f.measured ? fix(f.measured / 1000, 2) : '—', e: f.expected ? fix(f.expected / 1000, 2) : '—' });
          side.divider.textContent = t(b.divider ? 'ctl.dividerOut' : 'ctl.dividerIn');
          const locked = b.removedAt != null;
          side.mixLock.textContent = locked ? t('mix.locked') : t('mix.set');
          side.mixSl.forEach(list => list.forEach(i => { i.disabled = locked; }));
        }
      }
      function fitText(f) {
        const y = t('q.' + S.gy + '.s'), x = t('q.' + S.gx + '.s'), a = Math.abs(f.a) >= 100 ? fix(f.a, 0) : Math.abs(f.a) >= 1 ? fix(f.a, 2) : fix(f.a, 4);
        if (f.kind === 'inv') return t('fit.inv', { y, x, a });
        if (f.kind === 'prop') return t('fit.prop', { y, x, a });
        const zero = f.a ? -f.b / f.a : null;
        return t('fit.line', { y, x, a, b: (f.b < 0 ? MINUS + ' ' : '+ ') + fix(Math.abs(f.b), 1) }) + (zero != null && S.gx === 'T' && pref.t === 'C' ? ' ' + t('fit.zero', { z: fix(zero, 0) }) : '');
      }

      build();
      goalEl = ctx.side.parentElement && ctx.side.parentElement.querySelector('.stage .goal');
      ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.' + mode) });
      refreshSide();

      const inst = {
        stop() { ctx.stageEl.stop(); },
        box: () => b,
        advance(ps) { for (let left = ps; left > 1e-9; left -= 0.5) { G.step(b, Math.min(0.5, left)); afterStep(); } refreshSide(); },
        /** A challenge's setup: { W, big, small, T, hold, lock: {heater, wall, lid, pump}, hide: {P, mass}, collide, oneSpeed, mystery, kinds, held, mix } */
        set(o) {
          if (o.mix) { Object.assign(mix, o.mix); newMixBox(); }
          if (o.mystery) { S.mystery = o.mystery; b.kinds[0].m = o.mystery; if (side.about) side.about.hidden = true; }
          if (o.W) G.setWidth(b, o.W);
          // a challenge starts with its gas already spread through the box (not just pumped in at the left wall)
          if (o.big != null || o.small != null) { G.empty(b); if (o.big) G.scatter(b, 0, o.big, 300, 0, b.W); if (o.small) G.scatter(b, 1, o.small, 300, 0, b.W); }
          if (o.T != null) G.setTemperature(b, o.T);
          if (o.collide != null) { b.collide = o.collide; if (side.collide) side.collide.checked = o.collide; }
          if (o.settle) G.step(b, o.settle);
          if (o.oneSpeed) G.oneSpeed(b);
          if (isSpeeds) { S.hist = hists(); smoothAvg(true); }
          if (o.hold) { hold(o.hold); if (side.hold) side.hold.set(o.hold); }
          Object.assign(S.lock, o.lock || {});
          Object.assign(S.hidden, o.hide || {});
          b.everHit = true; zeroLedger(); refreshSide();
        },
        ask(fields) {
          const pnl = el('section', { class: 'panel' }, [el('h3', { text: t('ask.title') })]);
          const get = fields.map(f => {
            if (f.choices) {
              let v = '';
              const wrap = el('div', { class: 'gg-field', role: 'group', 'aria-label': f.label }, [el('span', { text: f.label })]);
              pnl.appendChild(wrap);
              ctx.seg(wrap, { label: f.label, value: null, items: f.choices, change: id => { v = id; } });
              return () => v;
            }
            const id = 'a-' + Math.random().toString(36).slice(2, 7);
            const i = el('input', { id, type: 'text', inputmode: 'decimal', autocomplete: 'off', class: 'gg-ans', 'data-ask': f.key || '' });
            pnl.appendChild(el('label', { for: id, class: 'gg-field' }, [el('span', { text: f.label }), i]));
            return () => i.value.trim();
          });
          ctx.side.insertBefore(pnl, ctx.side.children[1] || null);
          this.answers = () => get.map(g => g());
        },
        answers: () => [],
        state() {
          return { T: G.temperature(b), P: G.pressureIdeal(b), W: b.W, N: b.x.length, big: G.count(b, 0), small: G.count(b, 1), blown: b.lid.blown, hold: b.hold.which, collide: b.collide,
            half: S.half, removedAt: b.removedAt, t: b.t, mixed: isMix ? G.mixedness(b) : 0, watch: watchTime(), watchOn: S.watch.on, av: S.avg || G.averages(b),
            spread: G.histogram(b, 'speed', -1, 30, 3000).filter(Boolean).length };
        },
        debug: () => ({ mode, ...inst.state(), u: b.u, heater: b.heater, lid: { ...b.lid }, paused: S.paused, speed: S.speed, units: { p: pref.p, t: pref.t }, hits: { ...S.hits }, rows: S.rows.length,
          gx: S.gx, gy: S.gy, fit: graphData().fit && graphData().fit.kind, show: S.show, chart: S.chart, zoom: S.zoom, curve: S.curve, inject: S.inject, injectT: S.injectT,
          hidden: { ...S.hidden }, lock: { ...S.lock }, predict: S.predictOn, predictShown: S.predictShown, held: S.held, thermostat: b.thermostat, wallMax: b.wallMax, arrow: S.arrow, ruler: S.ruler, real: S.real,
          ledger: isPush ? ledger() : null, mix: isMix ? { ...mix, divider: b.divider, pts: S.mixPts.length, markers: S.markers, flowArrows: S.flowArrows, trace: S.trace, scale: S.scale, sides: G.sides(b), mfp: G.meanFreePath(b), track: b.track.path.length } : null,
          described: describe(), copied: S.copied || '',
          geo: geo && { s: geo.s, box: { l: X(0) - geo.pad, t: Y(0) - geo.pad, r: wallX(), b: Y(G.H) + geo.pad }, handle: isMix ? null : handle(), pumps: geo.pumps.map(p => ({ k: p.k, x: p.x, y: p.y })), lid: { x: X(b.lid.gap) + 16, y: Y(0) - geo.pad }, divider: isMix ? { x: X(b.W / 2), y: Y(0) - geo.pad - 9 } : null, chart: geo.chartR, ins: geo.ins.map(g => ({ k: g.k, x: g.x, y: g.y, w: g.w, h: g.h })), w: geo.w, h: geo.h } }),
      };
      return inst;
    };
  }

  // ------------------------------------------------------------------------------------------------ the Workshop
  const THINGS = ['tyre', 'syringe', 'freezer', 'hot'];
  // each real thing: the quantity you change (its slider, in its own units), what stays, and the answer from PV = nRT
  const WK = {
    tyre: { min: -10, max: 60, step: 1, start: 10, unit: '°C' },
    syringe: { min: 5, max: 60, step: 1, start: 60, unit: 'mL' },
    freezer: { min: -25, max: 30, step: 1, start: 20, unit: '°C' },
    hot: { min: 15, max: 120, step: 1, start: 15, unit: '°C' },
  };
  function workshop(ctx) {
    loadPref();
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    const W = { thing: 'tyre', v: { tyre: 10, syringe: 60, freezer: 20, hot: 15 }, P1: 220, T1: 10, lock: false };
    const side = {};
    let geo = null, time = 0, goalEl = null, lastLabel = 0, drag = null;
    const dots = Array.from({ length: 40 }, (_, i) => ({ x: (i * 0.618) % 1, y: (i * 0.377) % 1, a: i * 2.4 }));
    const K = c => c + 273.15;
    /** The numbers for the thing now: inside pressure (kPa), volume, temperature (K), and the working. */
    function now() {
      const v = W.v[W.thing];
      if (W.thing === 'tyre') { const P = G.tyre(W.P1, K(W.T1), K(v)); return { P, T: K(v), V: 2.0, n: G.ideal({ P, V: 2.0, T: K(v) }).n, gauge: P - G.ATM }; }
      if (W.thing === 'syringe') { const P = G.syringe(G.ATM, 60, v); return { P, T: K(20), V: v / 1000, n: G.ideal({ P: G.ATM, V: 0.06, T: K(20) }).n }; }
      if (W.thing === 'freezer') { const V = G.balloon(3.0, K(20), K(v)); return { P: G.ATM, T: K(v), V, n: G.ideal({ P: G.ATM, V: 3.0, T: K(20) }).n }; }
      const Vb = 2800, m = G.airMass(Vb, K(v)), mOut = G.airMass(Vb, K(15));
      return { P: G.ATM, T: K(v), V: Vb * 1000, n: G.ideal({ P: G.ATM, V: Vb * 1000, T: K(v) }).n, air: m, lift: mOut - m };
    }
    function working() {
      const v = W.v[W.thing], n = now();
      if (W.thing === 'tyre') return t('wk.tyre.math', { p1: pText(W.P1), t1: fix(K(W.T1), 0), t2: fix(K(v), 0), p2: pText(n.P), g: pText(Math.max(0, n.gauge)) });
      if (W.thing === 'syringe') return t('wk.syringe.math', { p1: pText(G.ATM), v2: fix(v, 0), p2: pText(n.P) });
      if (W.thing === 'freezer') return t('wk.freezer.math', { t2: fix(K(v), 0), v2: fix(n.V, 2) });
      return t('wk.hot.math', { t2: fix(K(v), 0), m: fix(n.air, 0), lift: fix(n.lift, 0) });
    }
    function describe() { const n = now(); return t('wk.' + W.thing) + '. ' + t('wk.desc', { P: pText(n.P), T: tText(n.T) }) + ' ' + working(); }
    function setThing(k) {
      if (W.lock) return;
      W.thing = k; side.slider.input.min = WK[k].min; side.slider.input.max = WK[k].max; side.slider.input.step = WK[k].step;
      side.slider.set(W.v[k]); side.label.textContent = t('wk.' + k + '.ctl'); refresh(); ctx.announce(describe());
    }
    function setV(v) { const o = WK[W.thing]; W.v[W.thing] = Math.max(o.min, Math.min(o.max, Math.round(v))); side.slider.set(W.v[W.thing]); refresh(); }

    function draw(c, w, h, dt) {
      if (w < 120 || h < 120) return;
      time += ctx.reduce ? 0 : dt;
      const Pc = colors();
      const top = goalEl && ctx.stageEl ? Math.max(0, goalEl.getBoundingClientRect().bottom - ctx.stageEl.canvas.getBoundingClientRect().top + 6) : 0;
      geo = { w, h, top, cx: w / 2, cy: top + (h - top) * 0.5, R: Math.min(w * 0.36, (h - top) * 0.36) };
      const n = now(), warm = Math.max(-1, Math.min(1, (n.T - 293) / 60));
      const bg = c.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, warm > 0 ? `rgba(232,131,58,${0.15 + 0.3 * warm})` : `rgba(60,127,201,${0.15 - 0.3 * warm})`); bg.addColorStop(1, Pc.card);
      c.fillStyle = Pc.card; c.fillRect(0, 0, w, h); c.fillStyle = bg; c.fillRect(0, 0, w, h);
      const { cx, cy, R } = geo, sp = Math.sqrt(n.T / 293) * 0.25;
      let inside;   // a function: is (u, v) in 0..1 inside the shape → its point on screen
      c.lineWidth = 4; c.strokeStyle = Pc.text;
      if (W.thing === 'tyre') {
        c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fillStyle = '#2B2B2B'; c.fill();
        c.beginPath(); c.arc(cx, cy, R * 0.62, 0, Math.PI * 2); c.fillStyle = Pc.card2; c.fill(); c.stroke();
        c.beginPath(); c.arc(cx, cy, R * 0.18, 0, Math.PI * 2); c.fillStyle = '#8C8C86'; c.fill();
        for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; c.beginPath(); c.moveTo(cx + Math.cos(a) * R * 0.18, cy + Math.sin(a) * R * 0.18); c.lineTo(cx + Math.cos(a) * R * 0.6, cy + Math.sin(a) * R * 0.6); c.lineWidth = 1.5; c.strokeStyle = '#8C8C86'; c.stroke(); }
        inside = (u, v) => { const a = u * Math.PI * 2, r = R * (0.68 + 0.26 * v); return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; };
        drawDots(c, inside, 40, sp, '#F6B98A');
        D.pill(c, cx, cy + R + 22, t('wk.road', { T: tText(n.T) }), '#E8833A', { size: 13 });
      } else if (W.thing === 'syringe') {
        const L = R * 2.4, x0 = cx - L / 2, bh = R * 0.55, frac = W.v.syringe / 60, px = x0 + 20 + (L - 40) * frac;
        c.fillStyle = Pc.card2; D.rr(c, x0, cy - bh / 2, L, bh, 10); c.fill(); c.lineWidth = 3; c.strokeStyle = Pc.text; c.stroke();
        c.fillStyle = '#F2B5A0'; c.beginPath(); c.ellipse(x0 - 10, cy, 16, bh * 0.4, 0, 0, Math.PI * 2); c.fill(); c.stroke();
        c.fillStyle = '#8C8C86'; c.fillRect(px, cy - bh / 2 + 4, 10, bh - 8); c.fillRect(px + 10, cy - 4, L * 0.5, 8);
        c.fillRect(px + 10 + L * 0.5, cy - bh * 0.4, 8, bh * 0.8);
        inside = (u, v) => [x0 + 8 + u * (px - x0 - 14), cy - bh / 2 + 8 + v * (bh - 16)];
        drawDots(c, inside, 30, sp, '#B79BEB');
        D.pill(c, cx, cy + bh / 2 + 24, t('wk.finger'), Pc.text, { size: 12 });
      } else if (W.thing === 'freezer') {
        const rr = R * 0.75 * Math.cbrt(now().V / 3);
        c.fillStyle = '#D9503F'; c.beginPath(); c.ellipse(cx, cy - 10, rr * 0.9, rr, 0, 0, Math.PI * 2); c.fill(); c.stroke();
        c.beginPath(); c.moveTo(cx, cy - 10 + rr); c.lineTo(cx - 6, cy + rr + 2); c.lineTo(cx + 6, cy + rr + 2); c.closePath(); c.fill();
        c.beginPath(); c.moveTo(cx, cy + rr + 2); c.quadraticCurveTo(cx + 20, cy + rr + 30, cx, cy + rr + 60); c.lineWidth = 2; c.stroke();
        inside = (u, v) => { const a = u * Math.PI * 2, r = Math.sqrt(v) * rr * 0.8; return [cx + Math.cos(a) * r * 0.9, cy - 10 + Math.sin(a) * r]; };
        drawDots(c, inside, 30, sp, '#FFFDF2');
        D.pill(c, cx, Math.min(h - 16, cy + rr + 70), t(W.v.freezer < 0 ? 'wk.inFreezer' : 'wk.inRoom', { T: tText(n.T) }), '#3C7FC9', { size: 13 });
      } else {
        const ew = R * 0.9, eh = R * 1.05, ey = cy - R * 0.25;
        c.fillStyle = '#E8833A'; c.beginPath(); c.moveTo(cx - ew * 0.35, ey + eh * 0.85); c.bezierCurveTo(cx - ew * 1.2, ey + eh * 0.2, cx - ew, ey - eh, cx, ey - eh); c.bezierCurveTo(cx + ew, ey - eh, cx + ew * 1.2, ey + eh * 0.2, cx + ew * 0.35, ey + eh * 0.85); c.closePath(); c.fill(); c.lineWidth = 3; c.stroke();
        c.fillStyle = '#8A5A2B'; c.fillRect(cx - ew * 0.2, ey + eh * 1.05, ew * 0.4, eh * 0.22);
        c.strokeStyle = Pc.text; c.lineWidth = 1.5; c.beginPath(); c.moveTo(cx - ew * 0.35, ey + eh * 0.85); c.lineTo(cx - ew * 0.2, ey + eh * 1.05); c.moveTo(cx + ew * 0.35, ey + eh * 0.85); c.lineTo(cx + ew * 0.2, ey + eh * 1.05); c.stroke();
        const flame = (W.v.hot - 15) / 105;
        if (flame > 0) { c.fillStyle = '#FFD23F'; c.beginPath(); c.ellipse(cx, ey + eh * 0.9, 6 + 8 * flame, 10 + 18 * flame, 0, 0, Math.PI * 2); c.fill(); }
        const count = Math.round(40 * K(15) / n.T);
        inside = (u, v) => [cx + (u - 0.5) * ew * 1.3 * (0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, v + 0.15))), ey - eh * 0.8 + v * eh * 1.55];
        drawDots(c, inside, count, sp, '#FFFDF2');
        D.pill(c, cx, Math.min(h - 14, ey + eh * 1.45), t('wk.lift', { kg: fix(Math.max(0, n.lift), 0) }), '#1F9D63', { size: 13 });
      }
      // the gauge and thermometer, the same as the gas screens'
      const gx = 44, gy = top + 40, gr = 28;
      c.beginPath(); c.arc(gx, gy, gr, 0, Math.PI * 2); c.fillStyle = Pc.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = Pc.text; c.stroke();
      const a = Math.PI * 0.75 + Math.min(1.02, n.P / 400) * Math.PI * 1.5;
      c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx + Math.cos(a) * gr * 0.85, gy + Math.sin(a) * gr * 0.85); c.lineWidth = 2.5; c.strokeStyle = '#D9503F'; c.stroke();
      D.text(c, pText(n.P), gx + gr + 8, gy - 8, { size: 13, color: Pc.text, weight: 800 });
      D.text(c, tText(n.T), gx + gr + 8, gy + 10, { size: 13, color: '#D9503F', weight: 800 });
      const nowT = performance.now();
      if (nowT - lastLabel > 1000) { lastLabel = nowT; ctx.stageEl.canvas.setAttribute('aria-label', t('bench.workshop') + ' ' + describe()); }
    }
    function drawDots(c, at, n, sp, color) {
      for (let i = 0; i < n; i++) {
        const d = dots[i % dots.length], u = (d.x + Math.cos(d.a) * sp * time + 10) % 1, v0 = Math.abs(((d.y + Math.sin(d.a) * sp * time) % 2 + 2) % 2), v = v0 > 1 ? 2 - v0 : v0;
        const p = at((u + i * 0.031) % 1, v);
        D.sphere(c, p[0], p[1], 4, color, { shadow: false });
      }
    }
    function down(x) { drag = { x0: x, v0: W.v[W.thing] }; }
    function move(x) { if (!drag || W.lock2) return; const o = WK[W.thing]; setV(drag.v0 + (x - drag.x0) / (geo ? geo.w : 400) * (o.max - o.min)); }
    function up() { drag = null; }
    function key(ev) {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') { ev.preventDefault(); setV(W.v[W.thing] + (ev.shiftKey ? 10 : 1)); }
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') { ev.preventDefault(); setV(W.v[W.thing] - (ev.shiftKey ? 10 : 1)); }
    }
    function refresh() {
      const n = now(), v = W.v[W.thing];
      side.read.P.textContent = t('wk.P', { P: pText(n.P) });
      side.read.V.textContent = W.thing === 'hot' ? t('wk.Vm', { v: fix(n.V / 1000, 0) }) : t('wk.V', { v: fix(n.V, n.V < 1 ? 3 : 2) });
      side.read.T.textContent = t('out.T', { T: tText(n.T) });
      side.read.n.textContent = t('wk.n', { n: n.n >= 100 ? fix(n.n, 0) : fix(n.n, 3) });
      side.read.extra.textContent = W.thing === 'tyre' ? t('wk.gauge', { g: pText(Math.max(0, n.gauge)) }) : W.thing === 'hot' ? t('wk.air', { m: fix(n.air, 0), lift: fix(n.lift, 0) }) : '';
      side.math.textContent = working();
      side.slider.set(v);
      side.what.textContent = t('wk.' + W.thing + '.d');
    }
    // side panel
    const p = ctx.panel(t('panel.thing'));
    side.thing = ctx.seg(p, { label: t('panel.thing'), value: W.thing, items: THINGS.map(k => ({ id: k, text: t('wk.' + k + '.s') })), change: setThing });
    side.what = el('p', { class: 'meta', style: 'margin:0' }); p.appendChild(side.what);
    side.label = el('p', { class: 'meta', style: 'margin:0', text: t('wk.tyre.ctl') }); p.appendChild(side.label);
    side.slider = ctx.slider(p, { label: t('wk.change'), min: WK.tyre.min, max: WK.tyre.max, step: 1, value: W.v.tyre, format: v => v + ' ' + WK[W.thing].unit, change: v => { W.v[W.thing] = v; refresh(); } });
    side.slider.input.setAttribute('data-k', 'wk-value');
    const r = ctx.panel(t('panel.readouts'));
    side.read = {};
    ['P', 'V', 'T', 'n', 'extra'].forEach(k => { const e = el('p', { class: 'gg-out', 'data-r': 'wk-' + k }); r.appendChild(e); side.read[k] = e; });
    const m = ctx.panel(t('panel.math'));
    side.math = el('p', { class: 'gg-eq', 'data-r': 'wk-math' }); m.appendChild(side.math);
    const u = ctx.panel(t('panel.units'));
    ctx.seg(u, { label: t('ctl.pUnits'), value: pref.p, items: ['kPa', 'atm', 'mmHg', 'psi'].map(x => ({ id: x, text: x })), change: v => { pref.p = v; ctx.store.set('gg.pu', v); refresh(); } });
    ctx.seg(u, { label: t('ctl.tUnits'), value: pref.t, items: [{ id: 'K', text: t('unit.K') }, { id: 'C', text: '°C' }], change: v => { pref.t = v; ctx.store.set('gg.tu', v); refresh(); } });
    ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('side.keysWk') }));
    goalEl = ctx.side.parentElement && ctx.side.parentElement.querySelector('.stage .goal');
    ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.workshop') });
    refresh();
    return {
      stop() { ctx.stageEl.stop(); },
      set(o) { if (o.thing) setThing(o.thing); if (o.P1) W.P1 = o.P1; if (o.T1 != null) { W.T1 = o.T1; W.v.tyre = o.T1; } if (o.lock) { W.lock = true; side.thing.set(W.thing); } refresh(); },
      ask(fields) {
        const pnl = el('section', { class: 'panel' }, [el('h3', { text: t('ask.title') })]);
        const get = fields.map(f => {
          const id = 'a-' + Math.random().toString(36).slice(2, 7);
          const i = el('input', { id, type: 'text', inputmode: 'decimal', autocomplete: 'off', class: 'gg-ans', 'data-ask': f.key || '' });
          pnl.appendChild(el('label', { for: id, class: 'gg-field' }, [el('span', { text: f.label }), i]));
          return () => i.value.trim();
        });
        ctx.side.insertBefore(pnl, ctx.side.children[1] || null);
        this.answers = () => get.map(g => g());
      },
      answers: () => [],
      state: () => ({ thing: W.thing, v: W.v[W.thing], ...now() }),
      debug: () => ({ mode: 'workshop', thing: W.thing, v: { ...W.v }, P1: W.P1, T1: W.T1, units: { p: pref.p, t: pref.t }, now: now(), described: describe(), geo }),
    };
  }

  // ------------------------------------------------------------------------------------------------ challenges
  const randFor = () => G.rng(Math.floor(Math.random() * 4294967296));
  const pick = (rand, list) => list[Math.floor(rand() * list.length)];
  const num = s => parseNum(s);
  const ok = text => ({ ok: true, text });
  const no = text => ({ ok: false, text });
  /** A typed pressure, read in the player's units, back to kPa (null if not a number yet). */
  const typedP = s => { const v = num(s); return v == null ? null : G.fromUnit(v, pref.p); };
  const typedT = s => { const v = num(s); return v == null ? null : tFrom(v); };
  const P0 = 100 * G.KB * 300 / (G.W0 * G.H) * (G.U_KG * 1e33 / G.D);   // 100 big ones at 300 K in the 10 nm box: 517.7 kPa

  const LEVELS = [
    { id: 'double', screen: 'garage',
      goal: t => t('goal.double', { p: pText(2 * P0) }),
      setup: (ctx, i) => i.set({ big: 100, W: 10000, T: 300 }),
      check: (ctx, i) => {
        const s = i.state(), t = ctx.t;
        if (s.blown) return no(t('check.blown'));
        if (Math.abs(s.T - 300) > 30) return no(t('check.keepT', { T: tText(300) }));
        if (s.P < 1.9 * P0 || s.P > 2.1 * P0) return no(t('check.double', { p: pText(s.P), want: pText(2 * P0) }));
        return ok(t('ok.double'));
      } },
    { id: 'lid', screen: 'garage',
      goal: t => t('goal.lid', { lo: pText(1600), hi: pText(G.PMAX) }),
      setup: (ctx, i) => i.set({ big: 100, W: 10000, T: 300 }),
      check: (ctx, i) => {
        const s = i.state(), t = ctx.t;
        if (s.blown) return no(t('check.blown'));
        if (s.P < 1600) return no(t('check.lid', { p: pText(s.P), lo: pText(1600) }));
        return ok(t('ok.lid', { p: pText(s.P) }));
      } },
    { id: 'half', screen: 'laws',
      setup: (ctx, i) => { i.set({ big: 100, W: 10000, T: 300, hold: 'T', hide: { P: true } }); i.ask([{ label: ctx.t('ask.halfP', { u: pref.p }), key: 'p' }]); },
      goal: t => t('goal.half', { p: pText(P0) }),
      check: (ctx, i) => {
        const s = i.state(), t = ctx.t, p = typedP(i.answers()[0]);
        if (p == null) return no(t('check.typeP'));
        if (Math.abs(p - 2 * P0) > 0.08 * 2 * P0) return no(t('check.halfP'));
        if (Math.abs(s.W - 5000) > 150) return no(t('check.halfW'));
        if (s.hold !== 'T') return no(t('check.holdT'));
        return ok(t('ok.half', { p: pText(s.P) }));
      } },
    { id: 'wide', screen: 'laws',
      setup: (ctx, i) => { i.set({ big: 100, W: 8000, T: 300, hold: 'PV' }); i.ask([{ label: ctx.t('ask.times'), key: 'x' }]); },
      check: (ctx, i) => {
        const s = i.state(), t = ctx.t, x = num(i.answers()[0]);
        if (s.hold !== 'PV') return no(t('check.holdPV'));
        if (s.T < 440 || s.T > 460) return no(t('check.wideT', { T: tText(s.T), want: tText(450) }));
        if (x == null) return no(t('check.typeX'));
        if (Math.abs(x - 1.5) > 0.06) return no(t('check.wideX'));
        return ok(t('ok.wide', { w: nm(s.W) }));
      } },
    (function () {
      const L = { id: 'heat', screen: 'laws', target: 0 };
      L.goal = t => { const T = pick(randFor(), [450, 500, 540, 600]); L.T = T; L.target = Math.round(P0 * T / 300 / 10) * 10; return t('goal.heat', { p: pText(L.target) }); };
      L.setup = (ctx, i) => { i.set({ big: 100, W: 10000, T: 300, hold: 'V' }); i.ask([{ label: ctx.t('ask.temp', { u: tUnit() }), key: 't' }]); };
      L.check = (ctx, i) => {
        const s = i.state(), t = ctx.t, T = typedT(i.answers()[0]);
        if (s.hold !== 'V') return no(t('check.holdV'));
        if (Math.abs(s.P - L.target) > 0.03 * L.target) return no(t('check.heatP', { p: pText(s.P), want: pText(L.target) }));
        if (T == null) return no(t('check.typeT'));
        if (Math.abs(T - s.T) > 0.03 * s.T + 2) return no(t('check.readT'));
        return ok(t('ok.heat', { T: tText(s.T) }));
      };
      return L;
    })(),
    { id: 'twice', screen: 'laws',
      setup: (ctx, i) => i.set({ big: 50, W: 10000, T: 300, hold: 'T', lock: { wall: true } }),
      check: (ctx, i) => {
        const s = i.state(), t = ctx.t;
        if (s.hold !== 'T') return no(t('check.holdT'));
        if (s.P < 0.97 * P0 || s.P > 1.03 * P0) return no(t('check.twice', { p: pText(s.P), want: pText(P0), n: s.N }));
        return ok(t('ok.twice', { n: s.N }));
      } },
    { id: 'squeeze', screen: 'push',
      setup: (ctx, i) => i.set({ big: 100, W: 12000, T: 300, lock: { heater: true, lid: true, pump: true } }),
      check: (ctx, i) => {
        const s = i.state(), t = ctx.t;
        if (s.blown) return no(t('check.blown'));
        if (s.T < 350) return no(t('check.squeeze', { T: tText(s.T), want: tText(350) }));
        return ok(t('ok.squeeze', { T: tText(s.T) }));
      } },
    { id: 'pull', screen: 'push',
      setup: (ctx, i) => i.set({ big: 100, W: 6000, T: 300, lock: { heater: true, lid: true, pump: true } }),
      check: (ctx, i) => {
        const s = i.state(), t = ctx.t;
        if (s.T >= 250) return no(t('check.pull', { T: tText(s.T), want: tText(250) }));
        return ok(t('ok.pull', { T: tText(s.T) }));
      } },
    { id: 'faster', screen: 'speeds',
      setup: (ctx, i) => { i.set({ big: 100, small: 100, T: 300, settle: 60 }); const t = ctx.t; i.ask([{ label: t('ask.faster'), choices: [{ id: 'big', text: t('kind.0') }, { id: 'small', text: t('kind.1') }] }, { label: t('ask.times'), key: 'x' }]); },
      check: (ctx, i) => {
        const [k, xs] = i.answers(), x = num(xs), t = ctx.t;
        if (!k) return no(t('check.pickKind'));
        if (k !== 'small') return no(t('check.faster'));
        if (x == null) return no(t('check.typeX'));
        if (x < 2.2 || x > 3.0) return no(t('check.fasterX'));
        return ok(t('ok.faster'));
      } },
    { id: 'energy', screen: 'speeds',
      setup: (ctx, i) => { i.set({ big: 100, small: 100, T: 300, settle: 60 }); const t = ctx.t; i.ask([{ label: t('ask.energy'), choices: [{ id: 'big', text: t('energy.big') }, { id: 'same', text: t('energy.same') }, { id: 'small', text: t('energy.small') }] }]); },
      check: (ctx, i) => {
        const k = i.answers()[0], t = ctx.t;
        if (!k) return no(t('check.pickOne'));
        if (k !== 'same') return no(t('check.energy'));
        return ok(t('ok.energy'));
      } },
    { id: 'bumps', screen: 'speeds',
      setup: (ctx, i) => { i.set({ big: 150, T: 300, collide: false, oneSpeed: true }); const t = ctx.t; i.ask([{ label: t('ask.bumps'), choices: [{ id: 'one', text: t('bumps.one') }, { id: 'spread', text: t('bumps.spread') }, { id: 'stop', text: t('bumps.stop') }] }]); },
      check: (ctx, i) => {
        const s = i.state(), k = i.answers()[0], t = ctx.t;
        if (!s.collide) return no(t('check.bumpsOn'));
        if (!k) return no(t('check.pickOne'));
        if (k !== 'spread') return no(t('check.bumps'));
        if (s.spread < 5) return no(t('check.bumpsWait'));
        return ok(t('ok.bumps'));
      } },
    (function () {
      const L = { id: 'mystery', screen: 'speeds', m: 32 };
      L.goal = t => { L.m = pick(randFor(), [16, 20, 32, 40, 44]); return t('goal.mystery', { T: tText(300) }); };
      L.setup = (ctx, i) => { i.set({ mystery: L.m, big: 150, T: 300, hide: { mass: true } }); i.ask([{ label: ctx.t('ask.mass'), key: 'm' }]); };
      L.check = (ctx, i) => {
        const m = num(i.answers()[0]), t = ctx.t;
        if (m == null) return no(t('check.typeM'));
        if (Math.abs(m - L.m) > 0.12 * L.m) return no(t(m > L.m ? 'check.massHigh' : 'check.massLow'));
        return ok(t('ok.mystery', { m: L.m }));
      };
      L.hint = (t) => t('hint.mystery', { v: fix(G.meanSpeed(28, 300), 0) });
      return L;
    })(),
    { id: 'fast', screen: 'mixing',
      check: (ctx, i) => {
        const s = i.state(), t = ctx.t;
        if (s.removedAt == null) return no(t('check.dividerOut'));
        if (s.half == null) return no(t('check.notHalf'));
        if (s.half >= 10) return no(t('check.tooSlow', { t: fix(s.half, 1) }));
        return ok(t('ok.fast', { t: fix(s.half, 1) }));
      } },
    { id: 'slow', screen: 'mixing',
      check: (ctx, i) => {
        const s = i.state(), t = ctx.t;
        if (s.removedAt == null) return no(t('check.dividerOut'));
        if (s.half != null && s.half <= 50) return no(t('check.tooFast', { t: fix(s.half, 1) }));
        if (s.half == null && s.t - s.removedAt <= 50) return no(t('check.waitSlow'));
        return ok(t('ok.slow'));
      } },
    (function () {
      const L = { id: 'tyre', screen: 'workshop' };
      L.goal = t => { const r = randFor(); L.P1 = pick(r, [200, 220, 240, 260]); L.T2 = pick(r, [40, 50, 60]); L.P2 = G.tyre(L.P1, 283.15, L.T2 + 273.15); return t('goal.tyre', { p: pText(L.P1), t1: '10 °C', t2: L.T2 + ' °C' }); };
      L.setup = (ctx, i) => { i.set({ thing: 'tyre', P1: L.P1, T1: 10, lock: true }); i.ask([{ label: ctx.t('ask.tyreP', { u: pref.p }), key: 'p' }]); };
      L.check = (ctx, i) => {
        const s = i.state(), t = ctx.t, p = typedP(i.answers()[0]);
        if (p == null) return no(t('check.typeP'));
        if (Math.abs(p - L.P2) > 0.02 * L.P2) return no(t('check.tyreP'));
        if (s.v !== L.T2) return no(t('check.tyreT', { t: L.T2 + ' °C' }));
        return ok(t('ok.tyre', { p: pText(L.P2) }));
      };
      return L;
    })(),
  ];

  Lab.app({
    id: 'gas-garage',
    title: (() => { const l = (typeof BRB !== 'undefined' && BRB.user && BRB.user.lang) || 'en'; return (I18N[l] || I18N[l.split('-')[0]] || {}).title || I18N.en.title; })(),
    strings: I18N,
    about: ABOUT,
    hero,
    screens: [
      { id: 'garage', icon: '🔧', mount: gasScreen('garage') },
      { id: 'laws', icon: '📈', mount: gasScreen('laws') },
      { id: 'push', icon: '↔️', mount: gasScreen('push') },
      { id: 'speeds', icon: '📊', mount: gasScreen('speeds') },
      { id: 'mixing', icon: '🌀', mount: gasScreen('mixing') },
      { id: 'workshop', icon: '🛠️', mount: workshop },
    ],
    levels: LEVELS,
  });
})();
