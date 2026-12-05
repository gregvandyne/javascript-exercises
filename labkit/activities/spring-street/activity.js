// Spring Street (labkit/activities/spring-street): masses bouncing on springs.
// Screens: Intro (two springs, a shelf of masses with three mystery crates, the natural length and rest lines, a ruler,
// a marker line, stiffness, friction and gravity), Forces (arrows for weight, the spring's pull, friction and the total,
// with values), Energy (bars for motion, spring, height and heat, and a height zero line to move) and Lab (any mass by a
// slider, a stopwatch, a trace of the bounce and the period); eight challenges. Everything the pointer does, the side
// panel does too, and the bench takes keys (1 and 2 pick a spring, arrows pull it, Space lets go, P pauses).
// The physics is labkit/models/spring.js (Spring here); the shell is labkit/core/lab.js (Lab).
/* global Lab, Spring, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const S = Spring, RULER = S.RULER;
  const L0 = 0.3;                       // the springs' natural length (metres), drawn from the hook
  const PLANETS = ['earth', 'moon', 'mars', 'jupiter', 'custom'];
  const COLORS = ['#2A9D8F', '#E9813A'];   // spring 1, spring 2
  const SHELF = [
    { id: 'm50', kg: 0.05, color: '#8C8C86' },
    { id: 'm100', kg: 0.1, color: '#7A7A73' },
    { id: 'm250', kg: 0.25, color: '#5E5E58' },
    { id: 'red', kg: 0.18, color: '#D9503F', mystery: true },
    { id: 'green', kg: 0.32, color: '#3E9E5B', mystery: true },
    { id: 'blue', kg: 0.07, color: '#3C7FC9', mystery: true },
  ];
  const fmt = (v, d) => (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d);

  // ------------------------------------------------------------------------------------------------ colors
  let palAt = 0, pal = null;
  function colors() {
    const now = performance.now();
    if (pal && now - palAt < 500) return pal;
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    pal = { card: v('--card'), card2: v('--card-2'), line: v('--line'), text: v('--text'), muted: v('--muted'), bg: v('--bg'), ok: v('--ok'), bad: v('--bad') };
    palAt = now;
    return pal;
  }
  const ARROW = { weight: '#3C7FC9', spring: '#2A9D8F', friction: '#C0392B', total: '#7B4FC9' };
  const BAR = { motion: '#3C7FC9', spring: '#2A9D8F', height: '#E9A23B', heat: '#D9503F', total: '#555550' };

  // ------------------------------------------------------------------------------------------------ drawing helpers
  /** A coil spring from (x, y1) to (x, y2): thicker wire for a stiffer spring. */
  function coil(c, x, y1, y2, k, color) {
    const lead = Math.min(8, (y2 - y1) / 6), len = Math.max(6, y2 - y1 - lead * 2), n = Math.max(3, Math.min(14, Math.floor(len / 6))), wd = 11;
    c.save(); c.strokeStyle = color; c.lineWidth = 1.5 + Math.min(4, k / 9); c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x, y1); c.lineTo(x, y1 + lead);
    for (let i = 0; i <= n * 2; i++) c.lineTo(x + (i === 0 || i === n * 2 ? 0 : (i % 2 ? wd : -wd)), y1 + lead + (len * i) / (n * 2));
    c.lineTo(x, y2); c.stroke(); c.restore();
  }
  const boxSize = kg => { const s = 18 + Math.cbrt(kg) * 62; return { w: s, h: s * 0.86 }; };
  /** A mass: a metal block with its grams, or a coloured crate with a "?" (a mystery mass). */
  function block(c, x, y, m, label, P, lift) {
    const { w, h } = boxSize(m.kg);
    c.save();
    if (lift) { c.shadowColor = 'rgba(0,0,0,0.25)'; c.shadowBlur = 12; c.shadowOffsetY = 6; }
    Lab.draw.rr(c, x - w / 2, y, w, h, 6);
    const g = c.createLinearGradient(x - w / 2, y, x + w / 2, y + h);
    g.addColorStop(0, Lab.draw.shade(m.color, 0.35)); g.addColorStop(1, Lab.draw.shade(m.color, -0.25));
    c.fillStyle = g; c.fill(); c.shadowColor = 'transparent';
    c.lineWidth = 2; c.strokeStyle = Lab.draw.shade(m.color, -0.45); c.stroke();
    // the hook on top
    c.beginPath(); c.arc(x, y - 4, 4, Math.PI, 0); c.lineWidth = 2.5; c.strokeStyle = '#4A4A45'; c.stroke();
    Lab.draw.text(c, label, x, y + h / 2 + 1, { size: m.mystery ? 18 : Math.max(10, Math.min(13, w / 4)), weight: 800, align: 'center', color: '#fff' });
    c.restore();
  }

  // ------------------------------------------------------------------------------------------------ the hero
  function hero(c, w, h, time) {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#E9813A'); g.addColorStop(0.5, '#E3A34A'); g.addColorStop(1, '#2A9D8F');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(20,20,20,0.18)'; c.fillRect(0, 0, w, 16);
    const xs = [0.12, 0.3, 0.5, 0.7, 0.88], ks = [8, 14, 6, 20, 11], ms = [SHELF[1], SHELF[3], SHELF[2], SHELF[4], SHELF[5]];
    xs.forEach((fx, i) => {
      const om = Math.sqrt(ks[i] / ms[i].kg) * 0.35, base = h * (0.42 + (i % 2) * 0.08), amp = h * 0.12;
      const y = base + Math.sin(time * om + i * 1.7) * amp;
      coil(c, fx * w, 16, y, ks[i], 'rgba(255,255,255,0.9)');
      block(c, fx * w, y + 4, ms[i], ms[i].mystery ? '?' : Math.round(ms[i].kg * 1000) + ' g', null, false);
    });
    const shade = c.createLinearGradient(0, h * 0.5, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.35)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
  }

  // ------------------------------------------------------------------------------------------------ a screen
  function mount(mode) {
    return function (ctx) {
      const t = ctx.t, P0 = () => colors();
      const two = mode === 'intro', lab = mode === 'lab';
      const gram = kg => Math.round(kg * 1000) + ' g';
      const massLabel = m => (m.mystery ? '?' : gram(m.kg));
      const massName = m => (m.mystery ? t('mass.' + m.id) : gram(m.kg));
      const cm = y => fmt(y * 100, 1) + ' cm';

      // state
      const masses = (lab ? [{ id: 'any', kg: 0.1, color: '#6A6A63' }] : SHELF.filter(m => two || !m.mystery)).map(m => ({ ...m, at: 'shelf', x: 0, y: 0 }));
      let gname = 'earth', gCustom = 9.8, friction = 0.1, paused = false, slow = false, pick = 0;
      const springs = (two ? [5, 8] : [5]).map((k, i) => ({ i, s: S.newSpring({ k, m: 0.1, friction }), mass: null, held: false, hideK: false, cross: [], period: null, last: 0 }));
      const show = { natural: true, rest: false, ruler: true, marker: false, weight: true, spring: true, friction: false, total: true, values: false, zero: true, watch: true, trace: true, period: true };
      if (mode === 'forces') show.rest = true;
      let marker = 0.2, zeroAt = RULER, zeroMoved = false, eScale = 0, trace = [], watch = { on: false, t: 0 }, drag = null, hand = null;
      const gOf = () => (gname === 'custom' ? gCustom : S.G[gname]);
      const geo = { w: 1, h: 1, top: 16, hook: 30, ppm: 200, floor: 300, shelf: 0, sx: [], slots: [], ruler: 0, watch: null };

      function layout(w, h) {
        geo.w = w; geo.h = h;
        geo.top = ctx.level ? 92 : 14;
        geo.hook = geo.top + 14;
        const shelfH = lab ? 0 : 72;
        geo.ppm = Math.max(60, (h - geo.hook - 50 - shelfH - 8) / (L0 + RULER));
        geo.floor = geo.hook + (L0 + RULER) * geo.ppm + 46;
        geo.shelf = shelfH;
        geo.sx = two ? [w * 0.38, w * 0.68] : [Math.max(110, w * (mode === 'intro' ? 0.4 : 0.28))];
        geo.ruler = geo.sx[0] - 66;
        const slotW = Math.min(76, (w - 24) / Math.max(1, masses.length));
        const x0 = (w - slotW * masses.length) / 2 + slotW / 2;
        geo.slots = masses.map((m, i) => ({ id: m.id, x: x0 + i * slotW, y: geo.floor + shelfH - 14 }));
        geo.watch = lab ? { x: w - 150, y: geo.top + 8, w: 136, h: 54 } : null;
      }
      const endY = sp => geo.hook + (L0 + sp.s.y) * geo.ppm;
      const stretchAt = py => (py - geo.hook) / geo.ppm - L0;
      const restOf = sp => S.restStretch(sp.s);
      const slotOf = m => geo.slots.find(q => q.id === m.id);

      // ---------------------------------------------------------------------------------------------- physics
      function setAll() {
        for (const sp of springs) { sp.s.g = gOf(); sp.s.friction = friction; }
      }
      function hang(sp, m, y) {
        if (sp.mass) unhang(sp);
        if (m.at !== 'shelf' && m.at !== 'hand') { const old = springs[m.at]; if (old) { old.mass = null; old.s.y = 0; old.s.v = 0; } }
        m.at = sp.i; sp.mass = m; sp.s.m = m.kg; S.hold(sp.s, y == null ? 0 : y); sp.cross = []; sp.period = null;
        eScale = 0; refresh();
        ctx.announce(t('say.hung', { mass: massName(m), n: sp.i + 1 })); ctx.sfx('click');
      }
      function unhang(sp) {
        if (!sp.mass) return;
        sp.mass.at = 'shelf'; sp.mass = null; sp.s.y = 0; sp.s.v = 0; sp.s.heat = 0; sp.cross = []; sp.period = null;
        refresh();
      }
      function letGo(sp) { sp.held = false; sp.s.v = 0; sp.cross = []; sp.period = null; eScale = 0; }
      function pull(sp, y) { if (!sp.mass) return; S.hold(sp.s, y); letGo(sp); refresh(); ctx.announce(t('say.pulled', { n: sp.i + 1, d: cm(sp.s.y) })); }
      function settle(sp) { if (!sp.mass) return; S.hold(sp.s, Math.min(RULER, restOf(sp))); sp.cross = []; refresh(); ctx.announce(t('say.rest', { n: sp.i + 1, d: cm(sp.s.y) })); }
      function tick(dt) {
        const d = dt * (slow ? 0.25 : 1);
        for (const sp of springs) {
          if (!sp.mass) { sp.s.y = 0; sp.s.v = 0; continue; }
          if (sp.held) continue;
          const before = sp.s.y;
          S.step(sp.s, d);
          // the floor and the hook stop it: what it had in motion goes to heat (the total stays the same)
          if (sp.s.y > RULER) { sp.s.heat += 0.5 * sp.s.m * sp.s.v * sp.s.v; sp.s.y = RULER; sp.s.v = 0; }
          if (sp.s.y < -0.2) { sp.s.heat += 0.5 * sp.s.m * sp.s.v * sp.s.v; sp.s.y = -0.2; sp.s.v = 0; }
          // the period: the time between two passes down through the rest line
          const r = restOf(sp);
          if (before < r && sp.s.y >= r && Math.abs(sp.s.v) > 0.02) {
            sp.cross.push(sp.s.t); if (sp.cross.length > 3) sp.cross.shift();
            if (sp.cross.length >= 2) sp.period = sp.cross[sp.cross.length - 1] - sp.cross[sp.cross.length - 2];
          }
        }
        if (watch.on) watch.t += d;
        if (lab && springs[0].mass) { trace.push({ t: springs[0].s.t, y: springs[0].s.y }); while (trace.length && springs[0].s.t - trace[0].t > 6) trace.shift(); }
      }

      // ---------------------------------------------------------------------------------------------- the pointer
      const inR = (x, y, r, pad) => x >= r.x - (pad || 0) && x <= r.x + r.w + (pad || 0) && y >= r.y - (pad || 0) && y <= r.y + r.h + (pad || 0);
      function massRect(m) {
        const { w, h } = boxSize(m.kg);
        if (m.at === 'hand') return { x: m.x - w / 2, y: m.y - h / 2, w, h };
        if (m.at === 'shelf') { const q = slotOf(m); return { x: q.x - w / 2, y: q.y - h, w, h }; }
        const sp = springs[m.at]; return { x: geo.sx[sp.i] - w / 2, y: endY(sp) + 6, w, h };
      }
      function down(x, y) {
        drag = null;
        if (geo.watch && inR(x, y, geo.watch)) { watch.on = !watch.on; refresh(); return; }
        if (show.marker) { const my = geo.hook + (L0 + marker) * geo.ppm; if (Math.abs(y - my) < 16 && x > geo.w - 70) { drag = { kind: 'marker' }; return; } }
        if (mode === 'energy' && show.zero) { const zy = geo.hook + (L0 + zeroAt) * geo.ppm + boxSize(springs[0].mass ? springs[0].mass.kg : 0.1).h + 6; if (Math.abs(y - zy) < 16 && x > geo.w - 90) { drag = { kind: 'zero' }; return; } }
        for (const sp of springs) if (sp.mass && inR(x, y, massRect(sp.mass), 10)) { pick = sp.i; sp.held = true; drag = { kind: 'hung', sp, dy: y - endY(sp) }; return; }
        for (const m of masses) if (m.at === 'shelf' && inR(x, y, massRect(m), 8)) { m.at = 'hand'; m.x = x; m.y = y; hand = m; drag = { kind: 'free', m }; return; }
      }
      function move(x, y, e, dragging) {
        if (!drag || !dragging) return;
        if (drag.kind === 'marker') { marker = Math.max(-0.25, Math.min(RULER, stretchAt(y))); return; }
        if (drag.kind === 'zero') { zeroMoved = true; eScale = 0; zeroAt = Math.max(-0.2, Math.min(RULER, (y - geo.hook) / geo.ppm - L0 - boxSize(springs[0].mass ? springs[0].mass.kg : 0.1).h / geo.ppm - 6 / geo.ppm)); return; }
        if (drag.kind === 'hung') {
          const sp = drag.sp;
          if (!lab && Math.abs(x - geo.sx[sp.i]) > 60) { const m = sp.mass; unhang(sp); m.at = 'hand'; m.x = x; m.y = y; hand = m; sp.held = false; drag = { kind: 'free', m }; return; }
          S.hold(sp.s, stretchAt(y - drag.dy));
          return;
        }
        if (drag.kind === 'free') { drag.m.x = x; drag.m.y = y; }
      }
      function up(x, y) {
        const d = drag; drag = null;
        if (!d) return;
        if (d.kind === 'hung') { letGo(d.sp); if (Math.abs(d.sp.s.y - restOf(d.sp)) > 0.005) ctx.announce(t('say.pulled', { n: d.sp.i + 1, d: cm(d.sp.s.y) })); refresh(); return; }
        if (d.kind === 'free') {
          const m = d.m; hand = null;
          const sp = springs.find(q => Math.abs(x - geo.sx[q.i]) < 56 && y > geo.hook && y < geo.floor + 10);
          if (sp && !sp.mass) { m.at = 'shelf'; hang(sp, m, Math.min(RULER, stretchAt(y - boxSize(m.kg).h / 2 - 6))); letGo(sp); return; }
          if (sp && sp.mass) ctx.toast(t('toast.taken', { n: sp.i + 1 }));
          m.at = 'shelf'; refresh();
        }
      }
      function key(e) {
        const sp = springs[pick];
        if (e.key === '1' || e.key === '2') { const n = +e.key - 1; if (springs[n]) { pick = n; ctx.announce(t('say.pick', { n: n + 1 })); } return; }
        if (e.key === 'p' || e.key === 'P') { setPaused(!paused); return; }
        if (!sp || !sp.mass) return;
        const mv = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (mv) { e.preventDefault(); sp.held = true; S.hold(sp.s, sp.s.y + mv * (e.shiftKey ? 0.1 : 0.02)); ctx.announce(cm(sp.s.y)); return; }
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); letGo(sp); ctx.announce(t('say.letGo', { n: sp.i + 1 })); }
      }

      // ---------------------------------------------------------------------------------------------- drawing
      function draw(c, w, h, dt) {
        if (w !== geo.w || h !== geo.h) layout(w, h);
        if (!paused) tick(dt);
        // the height zero starts at the rest line (height energy 0 where the mass stops), until it is moved
        if (mode === 'energy' && !zeroMoved && springs[0].mass) zeroAt = Math.min(RULER, restOf(springs[0]));
        const P = P0();
        c.fillStyle = P.bg; c.fillRect(0, 0, w, h);
        // the beam the springs hang from
        Lab.draw.rr(c, 8, geo.hook - 14, w - 16, 12, 6); c.fillStyle = '#4A4A45'; c.fill();
        // the floor and the shelf
        c.fillStyle = P.card2; c.fillRect(0, geo.floor, w, h - geo.floor);
        c.fillStyle = P.line; c.fillRect(0, geo.floor, w, 2);
        if (geo.shelf) { c.fillStyle = Lab.draw.shade('#C8A46A', 0); c.fillRect(8, geo.floor + geo.shelf - 14, w - 16, 8); }
        // the ruler: 0 at the natural length, centimetres down
        if (show.ruler) drawRuler(c, P);
        if (mode === 'energy' && show.zero) drawZero(c, w, P);
        for (const sp of springs) drawSpring(c, sp, P);
        if (show.marker) {
          const my = geo.hook + (L0 + marker) * geo.ppm;
          c.save(); c.setLineDash([8, 6]); c.strokeStyle = '#7B4FC9'; c.lineWidth = 2; c.beginPath(); c.moveTo(8, my); c.lineTo(w - 40, my); c.stroke(); c.restore();
          Lab.draw.rr(c, w - 40, my - 12, 30, 24, 8); c.fillStyle = '#7B4FC9'; c.fill();
          Lab.draw.text(c, '↕', w - 25, my + 1, { size: 14, weight: 800, align: 'center', color: '#fff' });
        }
        if (mode === 'forces') drawForces(c, springs[0], P);
        if (mode === 'energy') drawEnergy(c, springs[0], P);
        if (lab) drawLab(c, springs[0], P);
        // the shelf's masses, and the one in the hand on top
        for (const m of masses) if (m.at === 'shelf') { const q = slotOf(m); block(c, q.x, q.y - boxSize(m.kg).h, m, massLabel(m), P, false); }
        if (hand) block(c, hand.x, hand.y - boxSize(hand.kg).h / 2, hand, massLabel(hand), P, true);
        if (paused) Lab.draw.pill(c, w / 2, geo.top + 12 + (ctx.level ? 0 : 0), t('paused'), '#141414', { size: 13 });
      }
      function drawRuler(c, P) {
        const x = Math.max(10, geo.ruler), y0 = geo.hook + L0 * geo.ppm - 14, y1 = geo.hook + (L0 + RULER) * geo.ppm;
        Lab.draw.rr(c, x, y0, 34, y1 - y0 + 14, 5); c.fillStyle = '#F6D97A'; c.fill(); c.strokeStyle = '#B8962E'; c.lineWidth = 1.5; c.stroke();
        for (let k = 0; k <= RULER * 100; k += 2) {
          const yy = geo.hook + (L0 + k / 100) * geo.ppm, big = k % 10 === 0;
          c.fillStyle = '#5B4A12'; c.fillRect(x + 34 - (big ? 14 : 7), yy - 0.5, big ? 14 : 7, 1);
          if (big && (geo.ppm > 150 || k % 20 === 0)) Lab.draw.text(c, String(k), x + 4, yy, { size: 10, weight: 700, color: '#5B4A12' });
        }
        Lab.draw.text(c, 'cm', x + 4, y0 + 6, { size: 9, weight: 800, color: '#5B4A12' });
      }
      function drawSpring(c, sp, P) {
        const x = geo.sx[sp.i], ey = endY(sp), col = COLORS[sp.i];
        // the lines: natural length (the spring alone) and rest (where this mass would stop)
        if (show.natural) { const ny = geo.hook + L0 * geo.ppm; dash(c, x - 46, x + 46, ny + 6, '#3C7FC9'); }
        if (show.rest && sp.mass) { const ry = geo.hook + (L0 + Math.min(RULER, restOf(sp))) * geo.ppm; dash(c, x - 46, x + 46, ry + 6, '#1F9D63'); }
        coil(c, x, geo.hook - 2, ey + 2, sp.s.k, col);
        // the hook at the end
        c.beginPath(); c.moveTo(x, ey); c.lineTo(x, ey + 4); c.strokeStyle = '#4A4A45'; c.lineWidth = 2.5; c.stroke();
        if (sp.mass) block(c, x, ey + 6, sp.mass, massLabel(sp.mass), P, sp.held);
        // its name and a mark for the one the keys move
        if (two) Lab.draw.pill(c, x, geo.hook - 8, t('spring.n', { n: sp.i + 1 }), col, { size: 11 });
        if (two && pick === sp.i && document.activeElement === ctx.stageEl.canvas) { c.beginPath(); c.arc(x, geo.hook + 26, 3, 0, Math.PI * 2); c.fillStyle = col; c.fill(); }
      }
      function dash(c, x1, x2, y, color) { c.save(); c.setLineDash([6, 5]); c.strokeStyle = color; c.lineWidth = 2.5; c.beginPath(); c.moveTo(x1, y); c.lineTo(x2, y); c.stroke(); c.restore(); }
      /** Forces on the mass, down positive: weight, the spring's pull, friction and their total. */
      function forcesOf(sp) {
        const s = sp.s, W = s.m * s.g, F = -s.k * s.y, R = -S.dampingOf(s) * s.v;
        return { weight: W, spring: F, friction: R, total: W + F + R };
      }
      function drawForces(c, sp, P) {
        if (!sp.mass) { Lab.draw.text(c, t('forces.none'), geo.sx[0] + 60, geo.hook + 80, { size: 14, weight: 700, color: P.muted }); return; }
        const r = massRect(sp.mass), cy = r.y + r.h / 2, f = forcesOf(sp), scale = 60;
        let x = r.x + r.w + 22;
        for (const k of ['weight', 'spring', 'friction', 'total']) {
          if (!show[k]) continue;
          const v = f[k], len = Math.max(-geo.h * 0.42, Math.min(geo.h * 0.42, v * scale));
          if (Math.abs(len) > 2) Lab.draw.arrow(c, x, cy, x, cy + len, ARROW[k], k === 'total' ? 7 : 6);
          else { c.beginPath(); c.arc(x, cy, 4, 0, Math.PI * 2); c.fillStyle = ARROW[k]; c.fill(); }
          if (show.values) Lab.draw.pill(c, x, cy + len + (len >= 0 ? 16 : -16), fmt(Math.abs(v), 2) + ' N', ARROW[k], { size: 11 });
          x += show.values ? 62 : 30;
        }
        // a key to the colours
        let ky = geo.hook + 14;
        for (const k of ['weight', 'spring', 'friction', 'total']) if (show[k]) { c.fillStyle = ARROW[k]; c.fillRect(geo.w - 150, ky, 14, 6); Lab.draw.text(c, t('arrow.' + k), geo.w - 130, ky + 3, { size: 12, color: P.text }); ky += 18; }
      }
      /** Energies now (joules), height measured from the height zero line. */
      function energyOf(sp) {
        const e = S.energy(sp.s), height = sp.s.m * sp.s.g * (zeroAt - sp.s.y);
        return { motion: e.motion, spring: e.spring, height, heat: e.heat, total: e.motion + e.spring + height + e.heat };
      }
      function drawZero(c, w) {
        const zy = geo.hook + (L0 + zeroAt) * geo.ppm + boxSize(springs[0].mass ? springs[0].mass.kg : 0.1).h + 6;
        c.save(); c.setLineDash([3, 5]); c.strokeStyle = BAR.height; c.lineWidth = 2.5; c.beginPath(); c.moveTo(8, zy); c.lineTo(w - 90, zy); c.stroke(); c.restore();
        Lab.draw.pill(c, w - 50, zy, t('energy.zero'), BAR.height, { size: 11 });
      }
      function drawEnergy(c, sp, P) {
        const x0 = Math.max(geo.sx[0] + 80, geo.w * 0.5), x1 = geo.w - 12, top = geo.top + 20, base = top + (geo.floor - 60 - top) * 0.7, neg = geo.floor - 58 - base;
        const e = sp.mass ? energyOf(sp) : { motion: 0, spring: 0, height: 0, heat: 0, total: 0 };
        const keys = ['motion', 'spring', 'height', 'heat', 'total'];
        if (!eScale) eScale = (base - top) * 0.8 / Math.max(0.05, ...keys.map(k => Math.abs(e[k])));
        const bw = Math.min(64, (x1 - x0) / keys.length - 10);
        Lab.draw.rr(c, x0 - 6, top - 10, x1 - x0 + 12, geo.floor - top - 4, 12); c.fillStyle = P.card; c.fill();
        Lab.draw.text(c, t('energy.title'), x0 + 4, top + 4, { size: 13, weight: 800, color: P.text });
        c.fillStyle = P.line; c.fillRect(x0, base, x1 - x0, 2);
        keys.forEach((k, i) => {
          const x = x0 + 6 + i * (bw + 10), v = e[k], hgt = Math.max(-neg, Math.min(base - top - 20, v * eScale));
          c.fillStyle = BAR[k]; if (Math.abs(hgt) > 0.5) c.fillRect(x, hgt >= 0 ? base - hgt : base + 2, bw, Math.abs(hgt));
          if (v * eScale > base - top - 20) Lab.draw.text(c, '↑', x + bw / 2, top + 22, { size: 14, weight: 800, align: 'center', color: BAR[k] });
          if (v * eScale < -neg) Lab.draw.text(c, '↓', x + bw / 2, base + neg - 6, { size: 14, weight: 800, align: 'center', color: '#fff' });
          Lab.draw.text(c, t('bar.' + k), x + bw / 2, geo.floor - 40, { size: 10, weight: 700, align: 'center', color: P.text });
          if (show.values) Lab.draw.text(c, fmt(v, 2), x + bw / 2, geo.floor - 24, { size: 10, weight: 700, align: 'center', color: P.muted });
        });
        if (show.values) Lab.draw.text(c, 'J', x1 - 6, geo.floor - 24, { size: 10, weight: 700, align: 'right', color: P.muted });
      }
      function drawLab(c, sp, P) {
        // the trace: where the mass was over the last seconds, drawn level with it and moving away to the right
        if (show.trace && trace.length > 1) {
          const x0 = geo.sx[0] + 40, x1 = geo.watch ? geo.w - 12 : geo.w - 12, pxs = (x1 - x0) / 6, now = sp.s.t, off = boxSize(sp.mass ? sp.mass.kg : 0.1).h / 2 + 6;
          c.save(); c.strokeStyle = COLORS[0]; c.lineWidth = 2.5; c.beginPath();
          trace.forEach((q, i) => { const x = x0 + (now - q.t) * pxs, y = geo.hook + (L0 + q.y) * geo.ppm + off; if (i) c.lineTo(x, y); else c.moveTo(x, y); });
          c.stroke(); c.restore();
          for (let s = 1; s <= 5; s++) { const x = x0 + s * pxs; c.fillStyle = P.line; c.fillRect(x, geo.floor - 10, 1, 8); Lab.draw.text(c, s + ' s', x, geo.floor - 18, { size: 9, align: 'center', color: P.muted }); }
        }
        if (show.watch && geo.watch) {
          const r = geo.watch;
          Lab.draw.rr(c, r.x, r.y, r.w, r.h, 14); c.fillStyle = '#141414'; c.fill();
          Lab.draw.text(c, fmt(watch.t, 2) + ' s', r.x + r.w / 2, r.y + 24, { size: 22, weight: 800, align: 'center', color: '#FFFDF2' });
          Lab.draw.text(c, t(watch.on ? 'watch.tapStop' : 'watch.tapStart'), r.x + r.w / 2, r.y + 44, { size: 10, weight: 700, align: 'center', color: '#B8B3A1' });
        }
        if (show.period) {
          const y = geo.watch ? geo.watch.y + geo.watch.h + 18 : geo.top + 18;
          Lab.draw.pill(c, geo.w - 82, y, t('period.now', { s: sp.period ? fmt(sp.period, 2) : '–' }), COLORS[0], { size: 12 });
        }
      }

      // ---------------------------------------------------------------------------------------------- the side panel
      const side = {}, readouts = [];
      const kSliders = [];
      function springPanel(sp) {
        const p = ctx.panel(two ? t('spring.n', { n: sp.i + 1 }) : t('spring.one'));
        if (lab) {
          ctx.slider(p, { label: t('ctl.mass'), min: 20, max: 300, step: 10, value: 100, format: v => v + ' g', change: v => { masses[0].kg = v / 1000; sp.s.m = v / 1000; sp.cross = []; sp.period = null; eScale = 0; } });
        } else {
          const sel = ctx.el('select', { 'aria-label': t('ctl.hang', { n: sp.i + 1 }), style: 'min-height:44px;border-radius:12px;padding:0 10px;border:2px solid var(--line);background:var(--card)' });
          sel.addEventListener('change', () => { const m = masses.find(q => q.id === sel.value); if (m) hang(sp, m, 0); else unhang(sp); letGo(sp); });
          sp.sel = sel;
          p.appendChild(ctx.el('label', { class: 'slider' }, [ctx.el('span', { style: 'font-weight:700;font-size:14px', text: t('ctl.mass') }), sel]));
        }
        const k = ctx.slider(p, { label: t('ctl.stiff'), min: 2, max: 40, step: 1, value: sp.s.k, format: v => (sp.hideK ? '?' : v + ' N/m'), change: v => { sp.s.k = v; sp.cross = []; sp.period = null; eScale = 0; } });
        kSliders[sp.i] = { k, p };
        const row = ctx.el('div', { class: 'row' }); p.appendChild(row);
        ctx.button(row, t('ctl.pull'), () => pull(sp, Math.min(RULER, (sp.s.y || 0) + 0.1)));
        ctx.button(row, t('ctl.settle'), () => settle(sp));
        const ro = ctx.el('p', { class: 'meta', style: 'margin:0' }); p.appendChild(ro); readouts.push([sp, ro]);
      }
      function setPaused(v) { paused = v; if (side.play) { side.play.textContent = t(paused ? 'ctl.play' : 'ctl.pause'); side.play.setAttribute('aria-pressed', String(paused)); } ctx.announce(t(paused ? 'paused' : 'ctl.play')); }
      function build() {
        springs.forEach(springPanel);
        if (mode === 'forces') {
          const p = ctx.panel(t('panel.arrows'));
          for (const k of ['weight', 'spring', 'friction', 'total', 'values']) ctx.check(p, t(k === 'values' ? 'ctl.values' : 'arrow.' + k), show[k], v => { show[k] = v; });
        }
        if (mode === 'energy') {
          const p = ctx.panel(t('panel.energy'));
          ctx.check(p, t('ctl.values'), show.values, v => { show.values = v; });
          ctx.check(p, t('ctl.zero'), show.zero, v => { show.zero = v; });
          const row = ctx.el('div', { class: 'row' }); p.appendChild(row);
          ctx.button(row, t('ctl.zeroUp'), () => { zeroMoved = true; eScale = 0; zeroAt = Math.max(-0.2, zeroAt - 0.1); ctx.announce(t('say.zero', { d: cm(zeroAt) })); });
          ctx.button(row, t('ctl.zeroDown'), () => { zeroMoved = true; eScale = 0; zeroAt = Math.min(RULER, zeroAt + 0.1); ctx.announce(t('say.zero', { d: cm(zeroAt) })); });
          ctx.button(row, t('ctl.clearHeat'), () => { springs[0].s.heat = 0; eScale = 0; });
        }
        if (lab) {
          const p = ctx.panel(t('panel.tools'));
          ctx.check(p, t('ctl.watch'), show.watch, v => { show.watch = v; });
          const row = ctx.el('div', { class: 'row' }); p.appendChild(row);
          side.watchBtn = ctx.button(row, t('watch.start'), () => { watch.on = !watch.on; refresh(); });
          ctx.button(row, t('watch.reset'), () => { watch.on = false; watch.t = 0; refresh(); });
          ctx.check(p, t('ctl.trace'), show.trace, v => { show.trace = v; trace = []; });
          ctx.check(p, t('ctl.period'), show.period, v => { show.period = v; });
        }
        const g = ctx.panel(t('panel.gravity'));
        ctx.seg(g, { label: t('panel.gravity'), value: gname, items: PLANETS.map(id => ({ id, text: t('planet.' + id) })), change: id => { gname = id; side.custom.hidden = id !== 'custom'; setAll(); eScale = 0; ctx.announce(t('say.gravity', { g: fmt(gOf(), 1) })); } });
        side.custom = ctx.el('div'); g.appendChild(side.custom); side.custom.hidden = true;
        ctx.slider(side.custom, { label: t('ctl.customG'), min: 1, max: 30, step: 0.1, value: gCustom, format: v => fmt(v, 1) + ' N/kg', change: v => { gCustom = v; setAll(); } });
        side.gOut = ctx.el('p', { class: 'meta', style: 'margin:0' }); g.appendChild(side.gOut);
        const f = ctx.panel(t('panel.friction'));
        ctx.slider(f, { label: t('ctl.friction'), min: 0, max: 100, step: 5, value: friction * 100, format: v => (v === 0 ? t('friction.none') : v < 35 ? t('friction.some') : t('friction.lots')), change: v => { friction = v / 100; setAll(); } });
        const sh = ctx.panel(t('panel.show'));
        ctx.check(sh, t('ctl.natural'), show.natural, v => { show.natural = v; });
        ctx.check(sh, t('ctl.rest'), show.rest, v => { show.rest = v; });
        ctx.check(sh, t('ctl.ruler'), show.ruler, v => { show.ruler = v; });
        ctx.check(sh, t('ctl.marker'), show.marker, v => { show.marker = v; });
        const tm = ctx.panel(t('panel.time'));
        const row = ctx.el('div', { class: 'row' }); tm.appendChild(row);
        side.play = ctx.button(row, t('ctl.pause'), () => setPaused(!paused));
        side.play.setAttribute('aria-pressed', 'false'); side.play.setAttribute('data-k', 'play');
        ctx.button(row, t('ctl.step'), () => { if (!paused) setPaused(true); tick(1 / 30); });
        ctx.check(tm, t('ctl.slow'), slow, v => { slow = v; });
        if (!lab) {
          const k = ctx.el('p', { class: 'meta', style: 'margin:0', text: t('side.keys' + (two ? '2' : '')) }); ctx.side.appendChild(k);
        }
      }
      function refresh() {
        for (const sp of springs) {
          if (sp.sel) {
            const cur = sp.mass ? sp.mass.id : '';
            sp.sel.replaceChildren(ctx.el('option', { value: '', text: t('ctl.noMass') }), ...masses.filter(m => m.at === 'shelf' || m.at === sp.i).map(m => ctx.el('option', { value: m.id, text: massName(m) })));
            sp.sel.value = cur;
          }
        }
        if (side.watchBtn) side.watchBtn.textContent = t(watch.on ? 'watch.stop' : 'watch.start');
        if (side.gOut) readout();
      }
      function readout() {
        for (const [sp, ro] of readouts) {
          ro.textContent = !sp.mass ? t('ro.empty') : t('ro.now', { mass: massName(sp.mass), d: cm(sp.s.y), rest: sp.mass.mystery || sp.hideK ? '?' : cm(restOf(sp)) });
        }
        if (side.gOut) side.gOut.textContent = t('ro.gravity', { g: fmt(gOf(), 1) });
      }
      build();
      layout(Math.max(1, ctx.side.parentElement.clientWidth || 1), 600);
      // something on the spring to start with (the Intro starts with an empty street and a full shelf)
      if (!two) { const m = masses.find(q => q.id === 'm100') || masses[0]; hang(springs[0], m, 0); letGo(springs[0]); }
      refresh();
      const ro = setInterval(readout, 250); readout();

      ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.' + mode) });
      return {
        stop() { clearInterval(ro); ctx.stageEl.stop(); },
        // for the challenges
        springs: () => springs.map(sp => ({ k: sp.s.k, kg: sp.mass ? sp.mass.kg : 0, id: sp.mass ? sp.mass.id : null, y: sp.s.y, v: sp.s.v, rest: restOf(sp), heat: sp.s.heat, period: S.period(sp.s), measured: sp.period, held: sp.held })),
        gravity: () => gname,
        set(o) {
          if (o.k) o.k.forEach((k, i) => { springs[i].s.k = k; kSliders[i].k.set(k); });
          if (o.hideK) { springs[0].hideK = true; kSliders[0].k.input.disabled = true; kSliders[0].k.set(springs[0].s.k); }
          if (o.kg && lab) { masses[0].kg = o.kg; springs[0].s.m = o.kg; const sl = kSliders[0].p.querySelector('input[type=range]'); sl.value = Math.round(o.kg * 1000); sl.dispatchEvent(new Event('input')); sl.disabled = !!o.lockMass; }
          if (o.empty) for (const sp of springs) unhang(sp);
          refresh();
        },
        /** A number box in the side panel for a challenge's answer. */
        ask(label, unit) {
          const p = ctx.el('section', { class: 'panel' }, [ctx.el('h3', { text: t('ask.title') })]);
          const id = 'ans-' + Math.random().toString(36).slice(2, 7);
          const inp = ctx.el('input', { id, type: 'number', inputmode: 'decimal', step: 'any', style: 'min-height:44px;border-radius:12px;padding:0 12px;border:2px solid var(--line);background:var(--card);width:9em' });
          p.append(ctx.el('label', { for: id, style: 'font-weight:700' , text: label }), ctx.el('div', { class: 'row' }, [inp, ctx.el('span', { text: unit })]));
          ctx.side.insertBefore(p, ctx.side.children[1] || null);
          this.answer = () => parseFloat(inp.value);
        },
        answer: () => NaN,
        debug: () => ({ mode, g: gOf(), gname, friction, paused, watch: { ...watch }, zeroAt, marker,
          springs: springs.map(sp => ({ k: sp.s.k, m: sp.s.m, id: sp.mass ? sp.mass.id : null, y: sp.s.y, v: sp.s.v, heat: sp.s.heat, rest: restOf(sp), period: sp.period, held: sp.held, x: geo.sx[sp.i], end: endY(sp) })),
          energy: lab || mode !== 'energy' || !springs[0].mass ? null : energyOf(springs[0]), forces: springs[0].mass ? forcesOf(springs[0]) : null,
          shelf: masses.filter(m => m.at === 'shelf').map(m => { const r = massRect(m); return { id: m.id, x: r.x + r.w / 2, y: r.y + r.h / 2 }; }),
          geo: { hook: geo.hook, ppm: geo.ppm, floor: geo.floor, watch: geo.watch }, trace: trace.length }),
      };
    };
  }

  // ------------------------------------------------------------------------------------------------ challenges
  const close = (a, b, tol) => Math.abs(a - b) <= tol;
  const LEVELS = [
    { id: 'hang', screen: 'intro', setup: (ctx, i) => i.set({ k: [5, 8] }),
      check: (ctx, i) => {
        const s = i.springs()[0];
        if (s.id !== 'm250') return { ok: false, text: ctx.t('check.hang') };
        if (Math.abs(s.v) > 0.03 || !close(s.y, s.rest, 0.01)) return { ok: false, text: ctx.t('check.still') };
        return { ok: true, text: ctx.t('ok.hang', { d: (s.rest * 100).toFixed(1) }) };
      } },
    { id: 'mystery', screen: 'intro', setup: (ctx, i) => { i.set({ k: [5, 5] }); i.ask(ctx.t('ask.mystery'), 'g'); },
      check: (ctx, i) => { const a = i.answer(); if (!(a > 0)) return { ok: false, text: ctx.t('check.answer') }; return close(a, 180, 18) ? { ok: true, text: ctx.t('ok.mystery') } : { ok: false, text: ctx.t(a > 180 ? 'check.tooBig' : 'check.tooSmall') }; } },
    { id: 'planet', screen: 'intro', setup: (ctx, i) => i.set({ k: [10, 8] }),
      check: (ctx, i) => {
        const s = i.springs()[0];
        if (s.id !== 'm100') return { ok: false, text: ctx.t('check.hang100') };
        return i.gravity() === 'jupiter' ? { ok: true, text: ctx.t('ok.planet') } : { ok: false, text: ctx.t('check.planet', { d: (s.rest * 100).toFixed(1) }) };
      } },
    { id: 'balance', screen: 'forces',
      check: (ctx, i) => { const s = i.springs()[0]; if (!s.id) return { ok: false, text: ctx.t('check.anyMass') }; return Math.abs(s.v) < 0.03 && close(s.y, s.rest, 0.008) ? { ok: true, text: ctx.t('ok.balance') } : { ok: false, text: ctx.t('check.balance') }; } },
    { id: 'stiff', screen: 'forces',
      check: (ctx, i) => { const s = i.springs()[0]; if (s.id !== 'm100') return { ok: false, text: ctx.t('check.hang100') }; return close(s.rest, 0.05, 0.003) ? { ok: true, text: ctx.t('ok.stiff', { k: s.k }) } : { ok: false, text: ctx.t('check.stiff', { d: (s.rest * 100).toFixed(1) }) }; } },
    { id: 'heat', screen: 'energy',
      check: (ctx, i) => { const s = i.springs()[0]; return s.heat >= 0.2 ? { ok: true, text: ctx.t('ok.heat') } : { ok: false, text: ctx.t('check.heat', { j: s.heat.toFixed(2) }) }; } },
    { id: 'period', screen: 'lab',
      check: (ctx, i) => { const s = i.springs()[0]; return close(s.period, 1, 0.05) ? { ok: true, text: ctx.t('ok.period', { g: Math.round(s.kg * 1000), k: s.k }) } : { ok: false, text: ctx.t(s.period > 1 ? 'check.slow' : 'check.fast', { s: s.period.toFixed(2) }) }; } },
    { id: 'measure', screen: 'lab', setup: (ctx, i) => { i.set({ k: [16], hideK: true, kg: 0.2, lockMass: true }); i.ask(ctx.t('ask.stiff'), 'N/m'); },
      check: (ctx, i) => { const a = i.answer(); if (!(a > 0)) return { ok: false, text: ctx.t('check.answer') }; return close(a, 16, 1.3) ? { ok: true, text: ctx.t('ok.measure') } : { ok: false, text: ctx.t(a > 16 ? 'check.tooBig' : 'check.tooSmall') }; } },
  ];

  Lab.app({
    id: 'spring-street',
    title: (() => { const l = (typeof BRB !== 'undefined' && BRB.user && BRB.user.lang) || 'en'; return (I18N[l] || I18N[l.split('-')[0]] || {}).title || I18N.en.title; })(),
    strings: I18N,
    about: ABOUT,
    hero,
    screens: [
      { id: 'intro', icon: '🪀', mount: mount('intro') },
      { id: 'forces', icon: '➡️', mount: mount('forces') },
      { id: 'energy', icon: '⚡', mount: mount('energy') },
      { id: 'lab', icon: '⏱️', mount: mount('lab') },
    ],
    levels: LEVELS,
  });
})();
