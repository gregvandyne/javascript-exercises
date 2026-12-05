// Spring Street (labkit/activities/spring-street): masses bouncing on springs, and springs held by a hand.
// Screens: Intro (two springs, a shelf of masses with three mystery crates, natural length and rest lines, a ruler to
// drag, a marker line, stiffness, natural length, friction and gravity with Planet X), Forces (arrows for weight, the
// spring's pull, friction and the total, velocity and acceleration arrows, a stretch arrow and the centre line, one or
// two springs), Energy (bars for motion, spring, height and heat, a height zero line, zoom), Lab (any mass by a slider or
// three mystery crates, one or two springs, a stopwatch, traces, the period, energy bars), Stretch (Hooke's law: a hand
// pulls or pushes a spring, force and stretch arrows, force-stretch and energy-stretch graphs) and Teams (two springs in
// a row or side by side). Everything the pointer does, the side panel does too, and the stage takes keys.
// The physics is labkit/models/spring.js (Spring here); the shell is labkit/core/lab.js (Lab).
/* global Lab, Spring, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const S = Spring, RULER = S.RULER;
  const LREF = 0.3;                     // the springs' natural length (metres) unless it is changed; the street's height
  const PLANETS = ['earth', 'moon', 'mars', 'jupiter', 'planetX', 'custom'];
  const PLANET_X = [5.4, 6.8, 7.9, 11.6, 13.2, 15.5];     // Planet X's gravity: one of these, new each time
  const COLORS = ['#2A9D8F', '#E9813A'];   // spring 1, spring 2
  const SHELF = [
    { id: 'm50', kg: 0.05, color: '#8C8C86' },
    { id: 'm100', kg: 0.1, color: '#7A7A73' },
    { id: 'm250', kg: 0.25, color: '#5E5E58' },
    { id: 'red', kg: 0.18, color: '#D9503F', mystery: true },
    { id: 'green', kg: 0.32, color: '#3E9E5B', mystery: true },
    { id: 'blue', kg: 0.07, color: '#3C7FC9', mystery: true },
  ];
  // the Lab's crates: made of different stuff, so their size gives nothing away (a big light one, a small heavy one)
  const CRATES = [
    { id: 'pink', color: '#D9508F', size: 66, from: 50, to: 110 },
    { id: 'gold', color: '#C9940E', size: 30, from: 200, to: 300 },
    { id: 'lime', color: '#6FA82A', size: 46, from: 120, to: 180 },
  ];
  const fmt = (v, d) => (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pickOf = a => a[Math.floor(Math.random() * a.length)];
  const grams = (from, to) => (from + 5 * Math.floor(Math.random() * ((to - from) / 5 + 1))) / 1000;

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
  const ARROW = { weight: '#3C7FC9', spring: '#2A9D8F', friction: '#C0392B', total: '#7B4FC9', velocity: '#0B6E99', accel: '#C2185B', disp: '#555550', applied: '#7B4FC9' };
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
  /** The same, lying down: from (x1, y) to (x2, y); the wire thicker for a stiffer spring. */
  function coilX(c, x1, x2, y, k, color) {
    const lead = Math.min(8, Math.abs(x2 - x1) / 6), len = Math.max(6, x2 - x1 - lead * 2), n = Math.max(4, Math.min(16, Math.floor(len / 7))), wd = 11;
    c.save(); c.strokeStyle = color; c.lineWidth = 1.5 + Math.min(4, k / 25); c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x1, y); c.lineTo(x1 + lead, y);
    for (let i = 0; i <= n * 2; i++) c.lineTo(x1 + lead + (len * i) / (n * 2), y + (i === 0 || i === n * 2 ? 0 : (i % 2 ? wd : -wd)));
    c.lineTo(x2, y); c.stroke(); c.restore();
  }
  const boxOf = m => { const s = m.size || 18 + Math.cbrt(m.kg) * 62; return { w: s, h: s * 0.86 }; };
  /** A mass: a metal block with its grams, or a coloured crate with a "?" (a mystery mass). */
  function block(c, x, y, m, label, P, lift) {
    const { w, h } = boxOf(m);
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
  function dash(c, x1, x2, y, color, pat) { c.save(); c.setLineDash(pat || [6, 5]); c.strokeStyle = color; c.lineWidth = 2.5; c.beginPath(); c.moveTo(x1, y); c.lineTo(x2, y); c.stroke(); c.restore(); }
  function vdash(c, x, y1, y2, color) { c.save(); c.setLineDash([6, 5]); c.strokeStyle = color; c.lineWidth = 2.5; c.beginPath(); c.moveTo(x, y1); c.lineTo(x, y2); c.stroke(); c.restore(); }

  /** A number box or a choice in the side panel, for a challenge's answer. A typed number counts once it is entered
   *  (Enter, or leaving the box), so a half-typed "1" on the way to "100" is never judged. */
  function answers(ctx) {
    const t = ctx.t;
    let typed = NaN, chosen = null;
    const panelOf = () => { const p = ctx.el('section', { class: 'panel' }, [ctx.el('h3', { text: t('ask.title') })]); ctx.side.insertBefore(p, ctx.side.children[1] || null); return p; };
    return {
      ask(label, unit) {
        const p = panelOf(), id = 'ans-' + Math.random().toString(36).slice(2, 7);
        const inp = ctx.el('input', { id, type: 'number', inputmode: 'decimal', step: 'any', style: 'min-height:44px;border-radius:12px;padding:0 12px;border:2px solid var(--line);background:var(--card);width:9em' });
        const commit = () => { typed = inp.value.trim() === '' ? NaN : parseFloat(inp.value); };
        inp.addEventListener('change', commit);
        inp.addEventListener('keydown', e => { if (e.key === 'Enter') commit(); });
        inp.addEventListener('input', () => { if (inp.value.trim() === '') typed = NaN; });
        p.append(ctx.el('label', { for: id, style: 'font-weight:700', text: label }), ctx.el('div', { class: 'row' }, [inp, ctx.el('span', { text: unit })]));
      },
      choose(label, items) {
        const p = panelOf();
        p.appendChild(ctx.el('p', { style: 'margin:0;font-weight:700', text: label }));
        ctx.seg(p, { label, value: null, items: items.map(id => ({ id, text: t('pick.' + id) })), change: id => { chosen = id; } });
      },
      answer: () => typed,
      choice: () => chosen,
    };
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

  // ------------------------------------------------------------------------------------------------ a hanging screen
  function mount(mode) {
    return function (ctx) {
      const t = ctx.t, P0 = () => colors();
      const intro = mode === 'intro', forces = mode === 'forces', energyM = mode === 'energy', lab = mode === 'lab';
      const canTwo = forces || lab, dial = lab || energyM;
      const gram = kg => Math.round(kg * 1000) + ' g';
      const massLabel = m => (m.mystery ? '?' : gram(m.kg));
      const massName = m => (m.mystery ? t('mass.' + m.id) : gram(m.kg));
      const cm = y => fmt(y * 100, 1) + ' cm';

      // state: the shelf (Intro, Forces), or a mass by the slider for each spring and the Lab's crates
      const masses = intro ? SHELF.map(m => ({ ...m, kg: m.id === 'red' ? grams(140, 220) : m.kg })) : forces ? SHELF.filter(m => !m.mystery).map(m => ({ ...m })) : [];
      for (const m of masses) { m.at = 'shelf'; m.x = 0; m.y = 0; }
      const dials = [0.1, 0.25].map(kg => ({ id: 'any', kg, color: '#6A6A63' }));
      const crates = lab ? CRATES.map(q => ({ id: q.id, kg: grams(q.from, q.to), color: q.color, size: q.size, mystery: true, at: 'shelf' })) : [];
      let gname = 'earth', gCustom = 9.8, gx = pickOf(PLANET_X), friction = 0.1, paused = false, slow = false, pick = 0, stepBy = 0.01;
      let count = intro ? 2 : 1, lenKeep = 'wire';
      const springs = (intro || canTwo ? [5, 8] : [5]).map((k, i) => ({ i, s: S.newSpring({ k, m: 0.1, friction }), mass: null, held: false, hideK: false, cross: [], period: null, L: LREF, trace: [] }));
      const show = { natural: true, rest: false, ruler: true, marker: false, weight: true, spring: true, friction: false, total: true, values: false, zero: true,
        watch: lab, trace: true, period: true, velocity: false, accel: false, disp: false, centre: false, energy: false };
      if (forces) show.rest = true;
      let mk = 0.5, zeroAt = RULER, zeroMoved = false, eScale = 0, eZoom = 1, watch = { on: false, t: 0, at: null }, drag = null, hand = null;
      const ruler = { x: null, z: LREF };
      const on = () => springs.slice(0, count);
      const gOf = () => (gname === 'custom' ? gCustom : gname === 'planetX' ? gx : S.G[gname]);
      const geo = { w: 1, h: 1, top: 16, hook: 30, ppm: 200, floor: 300, shelf: 0, sx: [], slots: [], watch: null };

      function layout(w, h) {
        geo.w = w; geo.h = h;
        geo.top = ctx.level ? 92 : 14;
        geo.hook = geo.top + 14;
        const shelfH = intro || forces ? 72 : 0;
        geo.ppm = Math.max(60, (h - geo.hook - 50 - shelfH - 8) / (LREF + RULER));
        geo.floor = geo.hook + (LREF + RULER) * geo.ppm + 46;
        geo.shelf = shelfH;
        geo.sx = intro ? [w * 0.38, w * 0.68]
          : forces ? (count === 2 ? [Math.max(124, w * 0.24), Math.max(250, w * 0.6)] : [Math.max(124, w * 0.3)])
            : lab ? (count === 2 ? [Math.max(110, w * 0.15), Math.max(200, w * 0.15 + 100)] : [Math.max(110, w * 0.2)])
              : [Math.max(110, w * 0.28)];
        if (ruler.x == null) ruler.def = true;
        if (ruler.def) ruler.x = geo.sx[0] - (forces ? 104 : 66);
        ruler.x = clamp(ruler.x, 4, w - 40);
        const slotW = Math.min(76, (w - 24) / Math.max(1, masses.length));
        const x0 = (w - slotW * masses.length) / 2 + slotW / 2;
        geo.slots = masses.map((m, i) => ({ id: m.id, x: x0 + i * slotW, y: geo.floor + shelfH - 14 }));
        // the stopwatch (every screen): the Lab's at the top right, the others' at the top left, until it is dragged
        geo.watchHome = lab ? { x: w - 150, y: geo.top + 8, w: 136, h: 54 } : { x: 10, y: geo.top + 8, w: 136, h: 54 };
        placeWatch();
      }
      function placeWatch() {
        const r = geo.watchHome, at = watch.at;
        geo.watch = at ? { x: clamp(at.x, 4, geo.w - r.w - 4), y: clamp(at.y, 4, geo.h - r.h - 4), w: r.w, h: r.h } : { ...r };
      }
      function toggleWatch() { watch.on = !watch.on; refresh(); ctx.announce(watch.on ? t('say.watchOn') : t('say.watchOff', { s: fmt(watch.t, 2) })); }
      const ymax = sp => LREF + RULER - sp.L;
      const endY = sp => geo.hook + (sp.L + sp.s.y) * geo.ppm;
      const stretchAt = (sp, py) => (py - geo.hook) / geo.ppm - sp.L;
      const restOf = sp => S.restStretch(sp.s);
      const slotOf = m => geo.slots.find(q => q.id === m.id);
      const secret = sp => !!(sp.mass && sp.mass.mystery) || sp.hideK || gname === 'planetX';
      const holdAt = (sp, y) => S.hold(sp.s, Math.min(ymax(sp), y));

      // ---------------------------------------------------------------------------------------------- physics
      function setAll() { for (const sp of springs) { sp.s.g = gOf(); sp.s.friction = friction; } }
      function fresh(sp) { sp.cross = []; sp.period = null; sp.trace = []; eScale = 0; }
      function hang(sp, m, y) {
        if (sp.mass) unhang(sp);
        if (m.at !== 'shelf' && m.at !== 'hand') { const old = springs[m.at]; if (old) { old.mass = null; old.s.y = 0; old.s.v = 0; } }
        m.at = sp.i; sp.mass = m; sp.s.m = m.kg; holdAt(sp, y == null ? 0 : y); fresh(sp);
        refresh();
        ctx.announce(t('say.hung', { mass: massName(m), n: sp.i + 1 })); ctx.sfx('click');
      }
      function unhang(sp) {
        if (!sp.mass) return;
        sp.mass.at = 'shelf'; sp.mass = null; sp.s.y = 0; sp.s.v = 0; sp.s.heat = 0; fresh(sp);
        refresh();
      }
      function letGo(sp) { sp.held = false; sp.s.v = 0; fresh(sp); }
      function pull(sp, y) { if (!sp.mass) return; holdAt(sp, y); letGo(sp); refresh(); ctx.announce(t('say.pulled', { n: sp.i + 1, d: cm(sp.s.y) })); }
      function settle(sp) { if (!sp.mass) return; holdAt(sp, Math.min(ymax(sp), restOf(sp))); sp.held = false; sp.cross = []; refresh(); ctx.announce(t('say.rest', { n: sp.i + 1, d: secret(sp) ? '?' : cm(sp.s.y) })); }
      function tick(dt) {
        const d = dt * (slow ? 0.25 : 1);
        for (const sp of springs) {
          if (!sp.mass) { sp.s.y = 0; sp.s.v = 0; continue; }
          if (sp.held) continue;
          const before = sp.s.y;
          S.step(sp.s, d);
          // the floor and the hook stop it: what it had in motion goes to heat (the total stays the same)
          if (sp.s.y > ymax(sp)) { sp.s.heat += 0.5 * sp.s.m * sp.s.v * sp.s.v; sp.s.y = ymax(sp); sp.s.v = 0; }
          if (sp.s.y < -0.2) { sp.s.heat += 0.5 * sp.s.m * sp.s.v * sp.s.v; sp.s.y = -0.2; sp.s.v = 0; }
          // the period: the time between two passes down through the rest line (said the first time it is known)
          const r = restOf(sp);
          if (before < r && sp.s.y >= r && Math.abs(sp.s.v) > 0.02) {
            sp.cross.push(sp.s.t); if (sp.cross.length > 3) sp.cross.shift();
            if (sp.cross.length >= 2) {
              const first = sp.period == null;
              sp.period = sp.cross[sp.cross.length - 1] - sp.cross[sp.cross.length - 2];
              if (first && lab) ctx.announce(t('say.period', { n: sp.i + 1, s: fmt(sp.period, 2) }));
            }
          }
          if (lab) { sp.trace.push({ t: sp.s.t, y: sp.s.y }); while (sp.trace.length && sp.s.t - sp.trace[0].t > 6) sp.trace.shift(); }
        }
        if (watch.on) watch.t += d;
      }

      // ---------------------------------------------------------------------------------------------- the pointer
      const inR = (x, y, r, pad) => x >= r.x - (pad || 0) && x <= r.x + r.w + (pad || 0) && y >= r.y - (pad || 0) && y <= r.y + r.h + (pad || 0);
      function massRect(m) {
        const { w, h } = boxOf(m);
        if (m.at === 'hand') return { x: m.x - w / 2, y: m.y - h / 2, w, h };
        if (m.at === 'shelf') { const q = slotOf(m); return { x: q.x - w / 2, y: q.y - h, w, h }; }
        const sp = springs[m.at]; return { x: geo.sx[sp.i] - w / 2, y: endY(sp) + 6, w, h };
      }
      const rulerRect = () => ({ x: ruler.x, y: geo.hook + ruler.z * geo.ppm - 14, w: 34, h: RULER * geo.ppm + 14 });
      const zeroY = () => geo.hook + (springs[0].L + zeroAt) * geo.ppm + boxOf(springs[0].mass || { kg: 0.1 }).h + 6;
      function down(x, y) {
        drag = null;
        // the stopwatch: a tap starts or stops it, a drag moves it
        if (geo.watch && show.watch && inR(x, y, geo.watch)) { drag = { kind: 'watch', dx: x - geo.watch.x, dy: y - geo.watch.y, x0: x, y0: y, moved: false }; return; }
        if (show.marker) { const my = geo.hook + mk * geo.ppm; if (Math.abs(y - my) < 16 && x > geo.w - 70) { drag = { kind: 'marker' }; return; } }
        if (energyM && show.zero) { if (Math.abs(y - zeroY()) < 16 && x > geo.w - 90) { drag = { kind: 'zero' }; return; } }
        for (const sp of on()) if (sp.mass && inR(x, y, massRect(sp.mass), 10)) { pick = sp.i; sp.held = true; drag = { kind: 'hung', sp, dy: y - endY(sp) }; return; }
        for (const m of masses) if (m.at === 'shelf' && inR(x, y, massRect(m), 8)) { m.at = 'hand'; m.x = x; m.y = y; hand = m; drag = { kind: 'free', m }; return; }
        if (show.ruler && inR(x, y, rulerRect(), 4)) { drag = { kind: 'ruler', dx: x - ruler.x, dz: (y - geo.hook) / geo.ppm - ruler.z }; ruler.def = false; }
      }
      function move(x, y, e, dragging) {
        if (!drag || !dragging) return;
        if (drag.kind === 'watch') { if (Math.hypot(x - drag.x0, y - drag.y0) > 6) drag.moved = true; if (drag.moved) { watch.at = { x: x - drag.dx, y: y - drag.dy }; placeWatch(); } return; }
        if (drag.kind === 'marker') { mk = clamp((y - geo.hook) / geo.ppm, 0, LREF + RULER + 0.1); return; }
        if (drag.kind === 'ruler') { ruler.x = clamp(x - drag.dx, 4, geo.w - 40); ruler.z = clamp((y - geo.hook) / geo.ppm - drag.dz, 0, LREF + RULER); return; }
        if (drag.kind === 'zero') { zeroMoved = true; eScale = 0; zeroAt = clamp((y - geo.hook) / geo.ppm - springs[0].L - boxOf(springs[0].mass || { kg: 0.1 }).h / geo.ppm - 6 / geo.ppm, -0.2, RULER); return; }
        if (drag.kind === 'hung') {
          const sp = drag.sp;
          if (!dial && Math.abs(x - geo.sx[sp.i]) > 60) { const m = sp.mass; unhang(sp); m.at = 'hand'; m.x = x; m.y = y; hand = m; sp.held = false; drag = { kind: 'free', m }; return; }
          holdAt(sp, stretchAt(sp, y - drag.dy));
          return;
        }
        if (drag.kind === 'free') { drag.m.x = x; drag.m.y = y; }
      }
      function up(x, y) {
        const d = drag; drag = null;
        if (!d) return;
        if (d.kind === 'ruler') { ctx.announce(t('say.ruler')); return; }
        if (d.kind === 'watch') { if (!d.moved) toggleWatch(); return; }
        if (d.kind === 'hung') { letGo(d.sp); if (Math.abs(d.sp.s.y - restOf(d.sp)) > 0.005) ctx.announce(t('say.pulled', { n: d.sp.i + 1, d: cm(d.sp.s.y) })); refresh(); return; }
        if (d.kind === 'free') {
          const m = d.m; hand = null;
          const sp = on().find(q => Math.abs(x - geo.sx[q.i]) < 56 && y > geo.hook && y < geo.floor + 10);
          if (sp && !sp.mass) { m.at = 'shelf'; hang(sp, m, Math.min(ymax(sp), stretchAt(sp, y - boxOf(m).h / 2 - 6))); letGo(sp); return; }
          if (sp && sp.mass) ctx.toast(t('toast.taken', { n: sp.i + 1 }));
          m.at = 'shelf'; refresh();
        }
      }
      function rulerTo(sp) { ruler.def = false; ruler.x = clamp(geo.sx[sp.i] - (forces ? 104 : 66), 4, geo.w - 40); ruler.z = sp.L; ctx.announce(t('say.rulerTo', { n: sp.i + 1 })); }
      function key(e) {
        const sp = springs[pick];
        if (e.key === '1' || e.key === '2') { const n = +e.key - 1; if (on()[n]) { pick = n; ctx.announce(t('say.pick', { n: n + 1 })); } return; }
        if (e.key === 'p' || e.key === 'P') { setPaused(!paused); return; }
        if (e.key === 'w' || e.key === 'W') { if (!show.watch) { show.watch = true; if (side.watchCk) side.watchCk.checked = true; } toggleWatch(); return; }
        if (e.key === 'r' || e.key === 'R') { show.ruler = true; if (side.rulerCk) side.rulerCk.checked = true; rulerTo(sp); return; }
        if (!sp || !sp.mass) return;
        const mv = { ArrowDown: 1, ArrowUp: -1 }[e.key];
        if (mv) { e.preventDefault(); sp.held = true; holdAt(sp, sp.s.y + mv * (e.shiftKey ? 0.1 : 0.02)); ctx.announce(cm(sp.s.y)); return; }
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); letGo(sp); ctx.announce(t('say.letGo', { n: sp.i + 1 })); }
      }

      // ---------------------------------------------------------------------------------------------- drawing
      function draw(c, w, h, dt) {
        if (w !== geo.w || h !== geo.h) layout(w, h);
        if (!paused) tick(dt);
        if (w < 120 || h < 120) return;      // (not laid out yet)
        // the height zero starts at the rest line (height energy 0 where the mass stops), until it is moved
        if ((energyM || lab) && !zeroMoved && springs[0].mass) zeroAt = Math.min(ymax(springs[0]), restOf(springs[0]));
        const P = P0();
        c.fillStyle = P.bg; c.fillRect(0, 0, w, h);
        // the beam the springs hang from
        Lab.draw.rr(c, 8, geo.hook - 14, w - 16, 12, 6); c.fillStyle = '#4A4A45'; c.fill();
        // the floor and the shelf
        c.fillStyle = P.card2; c.fillRect(0, geo.floor, w, h - geo.floor);
        c.fillStyle = P.line; c.fillRect(0, geo.floor, w, 2);
        if (geo.shelf) { c.fillStyle = '#C8A46A'; c.fillRect(8, geo.floor + geo.shelf - 14, w - 16, 8); }
        if (energyM && show.zero) drawZero(c, w);
        if (lab) drawLab(c, P);
        for (const sp of on()) drawSpring(c, sp, P);
        if (show.ruler) drawRuler(c);
        if (show.marker) {
          const my = geo.hook + mk * geo.ppm;
          c.save(); c.setLineDash([8, 6]); c.strokeStyle = '#7B4FC9'; c.lineWidth = 2; c.beginPath(); c.moveTo(8, my); c.lineTo(w - 40, my); c.stroke(); c.restore();
          Lab.draw.rr(c, w - 40, my - 12, 30, 24, 8); c.fillStyle = '#7B4FC9'; c.fill();
          Lab.draw.text(c, '↕', w - 25, my + 1, { size: 14, weight: 800, align: 'center', color: '#fff' });
        }
        if (forces) { for (const sp of on()) drawForces(c, sp, P); drawKey(c, P); }
        if (forces || lab) for (const sp of on()) drawMotion(c, sp);
        if (energyM) drawEnergy(c, springs[0], P, { x0: Math.max(geo.sx[0] + 80, geo.w * 0.5), x1: geo.w - 12, top: geo.top + 20, bottom: geo.floor });
        // the shelf's masses, and the one in the hand on top
        for (const m of masses) if (m.at === 'shelf') { const q = slotOf(m); block(c, q.x, q.y - boxOf(m).h, m, massLabel(m), P, false); }
        if (hand) block(c, hand.x, hand.y - boxOf(hand).h / 2, hand, massLabel(hand), P, true);
        if (side.watchOut) { const ws = t('watch.read', { s: fmt(watch.t, 2) }); if (side.watchOut.textContent !== ws) side.watchOut.textContent = ws; }
        if (show.watch && geo.watch) {
          const r = geo.watch;
          Lab.draw.rr(c, r.x, r.y, r.w, r.h, 14); c.fillStyle = '#141414'; c.fill();
          Lab.draw.text(c, fmt(watch.t, 2) + ' s', r.x + r.w / 2, r.y + 24, { size: 22, weight: 800, align: 'center', color: '#FFFDF2' });
          Lab.draw.text(c, t(watch.on ? 'watch.tapStop' : 'watch.tapStart'), r.x + r.w / 2, r.y + 44, { size: 10, weight: 700, align: 'center', color: '#B8B3A1' });
        }
        if (paused) Lab.draw.pill(c, w / 2, geo.top + 12, t('paused'), '#141414', { size: 13 });
      }
      function drawRuler(c) {
        const r = rulerRect(), x = r.x, y0 = r.y, y1 = r.y + r.h;
        c.save(); c.shadowColor = 'rgba(0,0,0,0.18)'; c.shadowBlur = 6; c.shadowOffsetY = 2;
        Lab.draw.rr(c, x, y0, 34, y1 - y0, 5); c.fillStyle = '#F6D97A'; c.fill(); c.restore();
        Lab.draw.rr(c, x, y0, 34, y1 - y0, 5); c.strokeStyle = '#B8962E'; c.lineWidth = 1.5; c.stroke();
        for (let k = 0; k <= RULER * 100; k += 2) {
          const yy = geo.hook + (ruler.z + k / 100) * geo.ppm, big = k % 10 === 0;
          c.fillStyle = '#5B4A12'; c.fillRect(x + 34 - (big ? 14 : 7), yy - 0.5, big ? 14 : 7, 1);
          if (big && (geo.ppm > 150 || k % 20 === 0)) Lab.draw.text(c, String(k), x + 4, yy, { size: 10, weight: 700, color: '#5B4A12' });
        }
        Lab.draw.text(c, 'cm', x + 4, y0 + 6, { size: 9, weight: 800, color: '#5B4A12' });
      }
      function centreY(sp) { return geo.hook + (sp.L + Math.min(ymax(sp), restOf(sp))) * geo.ppm + 6 + boxOf(sp.mass).h / 2; }
      function drawSpring(c, sp, P) {
        const x = geo.sx[sp.i], ey = endY(sp), col = COLORS[sp.i];
        // the lines: natural length (the spring alone), rest (where this mass would stop) and the bounce's centre
        if (show.natural) dash(c, x - 46, x + 46, geo.hook + sp.L * geo.ppm + 6, '#3C7FC9');
        if (show.rest && sp.mass) dash(c, x - 46, x + 46, geo.hook + (sp.L + Math.min(ymax(sp), restOf(sp))) * geo.ppm + 6, '#1F9D63');
        if (show.centre && sp.mass) dash(c, x - 56, x + 56, centreY(sp), ARROW.accel, [2, 4]);
        // the wire's thickness: stiffness times length (a longer spring of the same wire is softer)
        coil(c, x, geo.hook - 2, ey + 2, (sp.s.k * sp.L) / LREF, col);
        c.beginPath(); c.moveTo(x, ey); c.lineTo(x, ey + 4); c.strokeStyle = '#4A4A45'; c.lineWidth = 2.5; c.stroke();
        if (sp.mass) block(c, x, ey + 6, sp.mass, massLabel(sp.mass), P, sp.held);
        // the stretch arrow: from the natural length to where the spring's end is now
        if (show.disp && (forces || lab)) {
          const ny = geo.hook + sp.L * geo.ppm, ax = x + 18;
          if (Math.abs(ey - ny) > 3) Lab.draw.arrow(c, ax, ny, ax, ey, ARROW.disp, 3);
        }
        if (count === 2) Lab.draw.pill(c, x, geo.hook - 8, t('spring.n', { n: sp.i + 1 }), col, { size: 11 });
        if (count === 2 && pick === sp.i && document.activeElement === ctx.stageEl.canvas) { c.beginPath(); c.arc(x, geo.hook + 26, 3, 0, Math.PI * 2); c.fillStyle = col; c.fill(); }
      }
      /** Forces on the mass, down positive: weight, the spring's pull, friction and their total. */
      function forcesOf(sp) {
        const s = sp.s, W = s.m * s.g, F = -s.k * s.y, R = -S.dampingOf(s) * s.v;
        return { weight: W, spring: F, friction: R, total: W + F + R };
      }
      function drawForces(c, sp, P) {
        if (!sp.mass) { Lab.draw.text(c, t('forces.none'), geo.sx[sp.i] + 30, geo.hook + 80 + sp.i * 24, { size: 13, weight: 700, color: P.muted }); return; }
        const r = massRect(sp.mass), cy = r.y + r.h / 2, f = forcesOf(sp), scale = 60;
        const keys = ['weight', 'spring', 'friction', 'total'].filter(k => show[k]);
        const limit = count === 2 && sp.i === 0 ? geo.sx[1] - 40 : geo.w - 160;
        const gap = clamp((limit - (r.x + r.w + 22)) / Math.max(1, keys.length), 18, show.values ? 62 : 30);
        let x = r.x + r.w + 22;
        for (const k of keys) {
          const v = f[k], len = clamp(v * scale, -geo.h * 0.42, geo.h * 0.42);
          if (Math.abs(len) > 2) Lab.draw.arrow(c, x, cy, x, cy + len, ARROW[k], k === 'total' ? 7 : 6);
          else { c.beginPath(); c.arc(x, cy, 4, 0, Math.PI * 2); c.fillStyle = ARROW[k]; c.fill(); }
          if (show.values) Lab.draw.pill(c, x, cy + len + (len >= 0 ? 16 : -16), (secret(sp) ? '?' : fmt(Math.abs(v), 2)) + ' N', ARROW[k], { size: 11 });
          x += gap;
        }
      }
      function drawKey(c, P) {
        let ky = geo.hook + 14;
        for (const k of ['weight', 'spring', 'friction', 'total', 'velocity', 'accel', 'disp']) if (show[k]) {
          c.fillStyle = ARROW[k]; c.fillRect(geo.w - 150, ky, 14, 6); Lab.draw.text(c, t('arrow.' + k), geo.w - 130, ky + 3, { size: 12, color: P.text }); ky += 18;
        }
      }
      /** Velocity and acceleration arrows from the middle of the mass, on its left. */
      function drawMotion(c, sp) {
        if (!sp.mass || !(show.velocity || show.accel)) return;
        const r = massRect(sp.mass), cy = r.y + r.h / 2;
        if (show.velocity) { const len = clamp(sp.s.v * 90, -geo.h * 0.3, geo.h * 0.3), x = r.x - 12; if (Math.abs(len) > 2) Lab.draw.arrow(c, x, cy, x, cy + len, ARROW.velocity, 4); else { c.beginPath(); c.arc(x, cy, 3, 0, Math.PI * 2); c.fillStyle = ARROW.velocity; c.fill(); } }
        if (show.accel) { const a = S.accelOf(sp.s), len = clamp(a * 9, -geo.h * 0.3, geo.h * 0.3), x = r.x - (show.velocity ? 26 : 12); if (Math.abs(len) > 2) Lab.draw.arrow(c, x, cy, x, cy + len, ARROW.accel, 4); else { c.beginPath(); c.arc(x, cy, 3, 0, Math.PI * 2); c.fillStyle = ARROW.accel; c.fill(); } }
      }
      /** Energies now (joules), height measured from the height zero line. */
      function energyOf(sp) {
        const e = S.energy(sp.s), height = sp.s.m * sp.s.g * (zeroAt - sp.s.y);
        return { motion: e.motion, spring: e.spring, height, heat: e.heat, total: e.motion + e.spring + height + e.heat };
      }
      function drawZero(c, w) {
        const zy = zeroY();
        c.save(); c.setLineDash([3, 5]); c.strokeStyle = BAR.height; c.lineWidth = 2.5; c.beginPath(); c.moveTo(8, zy); c.lineTo(w - 90, zy); c.stroke(); c.restore();
        Lab.draw.pill(c, w - 50, zy, t('energy.zero'), BAR.height, { size: 11 });
      }
      function drawEnergy(c, sp, P, box) {
        const { x0, x1, top, bottom } = box;
        if (bottom - top < 120 || x1 - x0 < 60) return;
        const base = top + (bottom - 60 - top) * 0.7, neg = bottom - 58 - base;
        const e = sp.mass ? energyOf(sp) : { motion: 0, spring: 0, height: 0, heat: 0, total: 0 };
        const keys = ['motion', 'spring', 'height', 'heat', 'total'];
        if (!eScale) eScale = (base - top) * 0.8 / Math.max(0.05, ...keys.map(k => Math.abs(e[k])));
        const sc = eScale * eZoom, bw = Math.max(8, Math.min(64, (x1 - x0) / keys.length - 10));
        Lab.draw.rr(c, x0 - 6, top - 10, x1 - x0 + 12, bottom - top - 4, 12); c.fillStyle = P.card; c.fill();
        Lab.draw.text(c, t(count === 2 ? 'energy.title1' : 'energy.title'), x0 + 4, top + 4, { size: 13, weight: 800, color: P.text });
        c.fillStyle = P.line; c.fillRect(x0, base, x1 - x0, 2);
        keys.forEach((k, i) => {
          const x = x0 + 6 + i * (bw + 10), v = e[k], hgt = Math.max(-neg, Math.min(base - top - 20, v * sc));
          c.fillStyle = BAR[k]; if (Math.abs(hgt) > 0.5) c.fillRect(x, hgt >= 0 ? base - hgt : base + 2, bw, Math.abs(hgt));
          if (v * sc > base - top - 20) Lab.draw.text(c, '↑', x + bw / 2, top + 22, { size: 14, weight: 800, align: 'center', color: BAR[k] });
          if (v * sc < -neg) Lab.draw.text(c, '↓', x + bw / 2, base + neg - 6, { size: 14, weight: 800, align: 'center', color: '#fff' });
          Lab.draw.text(c, t('bar.' + k), x + bw / 2, bottom - 40, { size: 10, weight: 700, align: 'center', color: P.text });
          if (show.values && energyM) Lab.draw.text(c, fmt(v, 2), x + bw / 2, bottom - 24, { size: 10, weight: 700, align: 'center', color: P.muted });
        });
        if (show.values && energyM) Lab.draw.text(c, 'J', x1 - 6, bottom - 24, { size: 10, weight: 700, align: 'right', color: P.muted });
      }
      function drawLab(c, P) {
        const last = geo.sx[count - 1], eBox = show.energy ? { x0: Math.max(last + 70, geo.w * 0.56), x1: geo.w - 12, top: geo.watchHome.y + geo.watchHome.h + 34 + count * 26, bottom: geo.floor } : null;
        // the traces: where each mass was over the last seconds, drawn level with it and moving away to the right
        if (show.trace) {
          const x0 = last + 40, x1 = eBox ? eBox.x0 - 16 : geo.w - 12, pxs = (x1 - x0) / 6;
          for (const sp of on()) {
            if (sp.trace.length < 2 || !sp.mass) continue;
            const now = sp.s.t, off = boxOf(sp.mass).h / 2 + 6;
            c.save(); c.strokeStyle = COLORS[sp.i]; c.lineWidth = 2.5; c.beginPath();
            c.rect(x0, 0, x1 - x0, geo.h); c.clip(); c.beginPath();
            sp.trace.forEach((q, i) => { const x = x0 + (now - q.t) * pxs, y = geo.hook + (sp.L + q.y) * geo.ppm + off; if (i) c.lineTo(x, y); else c.moveTo(x, y); });
            c.stroke(); c.restore();
          }
          for (let s = 1; s <= 5; s++) { const x = x0 + s * pxs; c.fillStyle = P.line; c.fillRect(x, geo.floor - 10, 1, 8); Lab.draw.text(c, s + ' s', x, geo.floor - 18, { size: 9, align: 'center', color: P.muted }); }
        }
        if (show.period) on().forEach((sp, i) => {
          const y = geo.watchHome.y + geo.watchHome.h + 18 + i * 26;
          Lab.draw.pill(c, geo.w - 82, y, t(count === 2 ? 'period.n' : 'period.now', { n: sp.i + 1, s: sp.period ? fmt(sp.period, 2) : '–' }), COLORS[sp.i], { size: 12 });
        });
        if (eBox) drawEnergy(c, springs[0], P, eBox);
      }

      // ---------------------------------------------------------------------------------------------- the side panel
      const side = {}, readouts = [], kSliders = [], panels = [];
      function springPanel(sp) {
        const p = ctx.panel(count === 2 || canTwo ? t('spring.n', { n: sp.i + 1 }) : t('spring.one'));
        panels[sp.i] = p;
        if (lab) {
          sp.massSeg = ctx.seg(p, { label: t('ctl.massPick', { n: sp.i + 1 }), value: 'any', items: ['any', ...CRATES.map(q => q.id)].map(id => ({ id, text: t('crate.' + id) })), change: id => chooseMass(sp, id) });
        }
        if (dial) {
          sp.massSl = ctx.slider(p, { label: t('ctl.mass'), min: 20, max: 300, step: 10, value: Math.round(dials[sp.i].kg * 1000), format: v => (sp.mass && sp.mass.mystery ? '?' : v + ' g'), change: v => { dials[sp.i].kg = v / 1000; if (sp.mass === dials[sp.i]) { sp.s.m = v / 1000; fresh(sp); } } });
        } else {
          const sel = ctx.el('select', { 'aria-label': t('ctl.hang', { n: sp.i + 1 }), style: 'min-height:44px;border-radius:12px;padding:0 10px;border:2px solid var(--line);background:var(--card)' });
          sel.addEventListener('change', () => { const m = masses.find(q => q.id === sel.value); if (m) hang(sp, m, 0); else unhang(sp); letGo(sp); });
          sp.sel = sel;
          p.appendChild(ctx.el('label', { class: 'slider' }, [ctx.el('span', { style: 'font-weight:700;font-size:14px', text: t('ctl.mass') }), sel]));
        }
        const k = ctx.slider(p, { label: t('ctl.stiff'), min: 2, max: 40, step: 0.5, value: sp.s.k, format: v => (sp.hideK ? '?' : v + ' N/m'), change: v => { sp.s.k = v; fresh(sp); } });
        kSliders[sp.i] = { k, p };
        if (intro) {
          sp.lenSl = ctx.slider(p, { label: t('ctl.length'), min: 20, max: 40, step: 5, value: sp.L * 100, format: v => v + ' cm', change: v => {
            // keep the wire: a longer spring is softer; keep the stiffness: a longer spring needs a thicker wire
            const L = v / 100, nk = lenKeep === 'k' ? sp.s.k : clamp(Math.round(S.kForLength(sp.s.k, sp.L, L) * 2) / 2, 2, 40);
            sp.L = L; sp.s.k = nk; k.set(nk); if (sp.s.y > ymax(sp)) holdAt(sp, ymax(sp)); fresh(sp);
            ctx.announce(t(lenKeep === 'k' ? 'say.lengthK' : 'say.length', { n: sp.i + 1, L: v, k: fmt(nk, 1) }));
          } });
          if (sp.i === 0) {
            p.appendChild(ctx.el('p', { class: 'meta', style: 'margin:0', text: t('ctl.lenKeep') }));
            side.lenKeep = ctx.seg(p, { label: t('ctl.lenKeep'), value: lenKeep, items: [{ id: 'wire', text: t('lenKeep.wire') }, { id: 'k', text: t('lenKeep.k') }], change: id => { lenKeep = id; for (const q of springs) if (q.lenKeepSeg) q.lenKeepSeg.set(id); } });
          }
        }
        const row = ctx.el('div', { class: 'row' }); p.appendChild(row);
        ctx.button(row, t('ctl.pull'), () => pull(sp, Math.min(ymax(sp), (sp.s.y || 0) + 0.1)));
        ctx.button(row, t('ctl.settle'), () => settle(sp));
        const ro = ctx.el('p', { class: 'meta', style: 'margin:0' }); p.appendChild(ro); readouts.push([sp, ro]);
      }
      /** The Lab: the mass by the slider, or one of the crates (each crate on one spring at a time). */
      function chooseMass(sp, id) {
        const want = id === 'any' ? dials[sp.i] : crates.find(q => q.id === id);
        const other = springs.find(q => q !== sp && q.mass === want);
        if (other && id !== 'any') { ctx.toast(t('toast.crate', { n: other.i + 1 })); sp.massSeg.set(sp.mass && sp.mass.mystery ? sp.mass.id : 'any'); return; }
        const y = sp.s.y;
        if (sp.mass && sp.mass !== want && sp.mass.mystery) sp.mass.at = 'shelf';
        sp.mass = want; want.at = sp.i; sp.s.m = want.kg; holdAt(sp, y); letGo(sp);
        sp.massSl.input.disabled = id !== 'any' || !!sp.lockMass; sp.massSl.set(Math.round(dials[sp.i].kg * 1000));
        ctx.announce(t('say.hung', { mass: massName(want), n: sp.i + 1 })); refresh();
      }
      function setCount(n) {
        count = n; pick = Math.min(pick, n - 1);
        if (panels[1]) panels[1].hidden = n < 2;
        if (n === 2 && !springs[1].mass) {
          if (dial) chooseMass(springs[1], 'any');
          else { const m = masses.find(q => q.at === 'shelf' && q.id === 'm250') || masses.find(q => q.at === 'shelf'); if (m) { hang(springs[1], m, 0); letGo(springs[1]); } }
        }
        if (n === 1 && springs[1] && springs[1].mass && !dial) unhang(springs[1]);
        if (side.twoCk) side.twoCk.checked = n === 2;
        layout(geo.w, geo.h); refresh();
      }
      function setPaused(v) { paused = v; if (side.play) { side.play.textContent = t(paused ? 'ctl.play' : 'ctl.pause'); side.play.setAttribute('aria-pressed', String(paused)); } ctx.announce(t(paused ? 'paused' : 'ctl.play')); }
      function zoomRow(p) {
        const row = ctx.el('div', { class: 'row' }); p.appendChild(row);
        ctx.button(row, t('ctl.zoomIn'), () => { eZoom = Math.min(8, eZoom * 1.5); ctx.announce(t('say.zoom', { x: fmt(eZoom, 1) })); });
        ctx.button(row, t('ctl.zoomOut'), () => { eZoom = Math.max(0.125, eZoom / 1.5); ctx.announce(t('say.zoom', { x: fmt(eZoom, 1) })); });
      }
      function describe() {
        const parts = on().map(sp => {
          if (!sp.mass) return t('desc.empty', { n: sp.i + 1 });
          const s = sp.s, f = forcesOf(sp), a = S.accelOf(s), hid = secret(sp);
          const dir = v => t(Math.abs(v) < 0.005 ? 'desc.still' : v > 0 ? 'desc.down' : 'desc.up');
          let line = t('desc.spring', { n: sp.i + 1, mass: massName(sp.mass), d: cm(s.y), v: fmt(Math.abs(s.v), 2), vdir: dir(s.v), a: fmt(Math.abs(a), 2), adir: dir(a) });
          if (forces) line += ' ' + t('desc.forces', { w: hid ? '?' : fmt(f.weight, 2), s: hid ? '?' : fmt(Math.abs(f.spring), 2), sdir: t(f.spring <= 0 ? 'desc.upw' : 'desc.downw'), tot: hid ? '?' : fmt(Math.abs(f.total), 2), tdir: dir(f.total) });
          if ((energyM || (lab && show.energy)) && sp.i === 0) { const e = energyOf(sp); line += ' ' + t('desc.energy', { m: fmt(e.motion, 3), s: fmt(e.spring, 3), h: fmt(e.height, 3), q: fmt(e.heat, 3), tot: fmt(e.total, 3) }); }
          return line;
        });
        const text = parts.join(' ');
        side.desc.textContent = text; ctx.announce(text);
      }
      function build() {
        springs.forEach(springPanel);
        if (canTwo) {
          const p = ctx.panel(t('panel.compare'));
          side.twoCk = ctx.check(p, t('ctl.two'), count === 2, v => setCount(v ? 2 : 1));
          panels[1].hidden = true;
        }
        if (forces) {
          const p = ctx.panel(t('panel.arrows'));
          for (const k of ['weight', 'spring', 'friction', 'total', 'values']) ctx.check(p, t(k === 'values' ? 'ctl.values' : 'arrow.' + k), show[k], v => { show[k] = v; });
          const m = ctx.panel(t('panel.motion'));
          for (const k of ['velocity', 'accel', 'disp', 'centre']) ctx.check(m, t('ctl.' + k), show[k], v => { show[k] = v; });
        }
        if (energyM) {
          const p = ctx.panel(t('panel.energy'));
          ctx.check(p, t('ctl.values'), show.values, v => { show.values = v; });
          ctx.check(p, t('ctl.zero'), show.zero, v => { show.zero = v; });
          const row = ctx.el('div', { class: 'row' }); p.appendChild(row);
          ctx.button(row, t('ctl.zeroUp'), () => { zeroMoved = true; eScale = 0; zeroAt = Math.max(-0.2, zeroAt - 0.1); ctx.announce(t('say.zero', { d: cm(zeroAt) })); });
          ctx.button(row, t('ctl.zeroDown'), () => { zeroMoved = true; eScale = 0; zeroAt = Math.min(RULER, zeroAt + 0.1); ctx.announce(t('say.zero', { d: cm(zeroAt) })); });
          ctx.button(row, t('ctl.clearHeat'), () => { springs[0].s.heat = 0; eScale = 0; });
          zoomRow(p);
        }
        if (lab) {
          const p = ctx.panel(t('panel.tools'));
          watchControls(p);
          ctx.check(p, t('ctl.trace'), show.trace, v => { show.trace = v; for (const sp of springs) sp.trace = []; });
          ctx.check(p, t('ctl.period'), show.period, v => { show.period = v; });
          ctx.check(p, t('ctl.va'), show.velocity, v => { show.velocity = v; show.accel = v; });
          ctx.check(p, t('ctl.centre'), show.centre, v => { show.centre = v; });
          ctx.check(p, t('ctl.energyBars'), show.energy, v => { show.energy = v; eScale = 0; });
          zoomRow(p);
        }
        if (!lab) watchControls(ctx.panel(t('panel.watch')));
        const g = ctx.panel(t('panel.gravity'));
        side.gSeg = ctx.seg(g, { label: t('panel.gravity'), value: gname, items: PLANETS.map(id => ({ id, text: t('planet.' + id) })), change: id => setGravity(id) });
        side.custom = ctx.el('div'); g.appendChild(side.custom); side.custom.hidden = true;
        ctx.slider(side.custom, { label: t('ctl.customG'), min: 0, max: 30, step: 0.1, value: gCustom, format: v => fmt(v, 1) + ' N/kg', change: v => { gCustom = v; setAll(); fresh(springs[0]); if (springs[1]) fresh(springs[1]); } });
        side.gOut = ctx.el('p', { class: 'meta', style: 'margin:0' }); g.appendChild(side.gOut);
        const f = ctx.panel(t('panel.friction'));
        side.fr = ctx.slider(f, { label: t('ctl.friction'), min: 0, max: 100, step: 5, value: friction * 100, format: v => (v === 0 ? t('friction.none') : v < 35 ? t('friction.some') : t('friction.lots')), change: v => { friction = v / 100; setAll(); } });
        const sh = ctx.panel(t('panel.show'));
        ctx.check(sh, t('ctl.natural'), show.natural, v => { show.natural = v; });
        ctx.check(sh, t('ctl.rest'), show.rest, v => { show.rest = v; });
        side.rulerCk = ctx.check(sh, t('ctl.ruler'), show.ruler, v => { show.ruler = v; });
        const rrow = ctx.el('div', { class: 'row' }); sh.appendChild(rrow);
        side.rulerAt = 0;
        ctx.button(rrow, t('ctl.rulerTo'), () => { show.ruler = true; side.rulerCk.checked = true; side.rulerAt = (side.rulerAt + 1) % count; rulerTo(springs[side.rulerAt]); });
        side.markerCk = ctx.check(sh, t('ctl.marker'), show.marker, v => { show.marker = v; });
        const mrow = ctx.el('div', { class: 'row' }); sh.appendChild(mrow);
        const markTo = v => { show.marker = true; side.markerCk.checked = true; mk = clamp(v, 0, LREF + RULER + 0.1); ctx.announce(t('say.marker', { d: cm(mk - LREF) })); };
        ctx.button(mrow, t('ctl.markUp'), () => markTo(mk - 0.01));
        ctx.button(mrow, t('ctl.markDown'), () => markTo(mk + 0.01));
        ctx.button(mrow, t('ctl.markMass'), () => { const sp = springs[pick]; markTo(sp.L + sp.s.y); });
        const tm = ctx.panel(t('panel.time'));
        const row = ctx.el('div', { class: 'row' }); tm.appendChild(row);
        side.play = ctx.button(row, t('ctl.pause'), () => setPaused(!paused));
        side.play.setAttribute('aria-pressed', 'false'); side.play.setAttribute('data-k', 'play');
        ctx.button(row, t('ctl.step'), () => { if (!paused) setPaused(true); tick(stepBy); ctx.announce(t('say.step', { s: fmt(stepBy, 2) })); });
        ctx.seg(tm, { label: t('ctl.stepSize'), value: '0.01', items: [{ id: '0.01', text: t('ctl.step001') }, { id: '0.1', text: t('ctl.step01') }], change: id => { stepBy = +id; } });
        ctx.check(tm, t('ctl.slow'), slow, v => { slow = v; });
        ctx.button(tm, t('ctl.describe'), describe);
        side.desc = ctx.el('p', { class: 'meta', style: 'margin:0', 'aria-live': 'off' }); tm.appendChild(side.desc);
        const k = ctx.el('p', { class: 'meta', style: 'margin:0', text: t(count === 2 || canTwo ? 'side.keys2' : 'side.keys') }); ctx.side.appendChild(k);
      }
      /** The stopwatch's controls: show it, Start or Stop, Reset (the W key starts and stops it on the street too). */
      function watchControls(p) {
        side.watchCk = ctx.check(p, t('ctl.watch'), show.watch, v => { show.watch = v; });
        side.watchCk.setAttribute('data-k', 'watch');
        const row = ctx.el('div', { class: 'row' }); p.appendChild(row);
        side.watchBtn = ctx.button(row, t('watch.start'), () => { if (!show.watch) { show.watch = true; side.watchCk.checked = true; } toggleWatch(); });
        side.watchBtn.setAttribute('data-k', 'watchGo');
        ctx.button(row, t('watch.reset'), () => { watch.on = false; watch.t = 0; refresh(); ctx.announce(t('say.watchReset')); }).setAttribute('data-k', 'watchReset');
        side.watchOut = ctx.el('p', { class: 'meta', style: 'margin:0', 'aria-live': 'off' }); p.appendChild(side.watchOut);
      }
      function setGravity(id) {
        gname = id; side.custom.hidden = id !== 'custom'; side.gSeg.set(id); setAll(); for (const sp of springs) fresh(sp);
        ctx.announce(id === 'planetX' ? t('say.planetX') : t('say.gravity', { g: fmt(gOf(), 1) }));
        refresh();
      }
      function refresh() {
        for (const sp of springs) {
          if (sp.sel) {
            const cur = sp.mass ? sp.mass.id : '';
            sp.sel.replaceChildren(ctx.el('option', { value: '', text: t('ctl.noMass') }), ...masses.filter(m => m.at === 'shelf' || m.at === sp.i).map(m => ctx.el('option', { value: m.id, text: massName(m) })));
            sp.sel.value = cur;
          }
          if (sp.massSl) sp.massSl.set(sp.massSl.get());
        }
        if (side.watchBtn) side.watchBtn.textContent = t(watch.on ? 'watch.stop' : 'watch.start');
        if (side.watchOut) side.watchOut.textContent = t('watch.read', { s: fmt(watch.t, 2) });
        if (side.gOut) readout();
      }
      function readout() {
        for (const [sp, ro] of readouts) {
          ro.textContent = !sp.mass ? t('ro.empty') : t('ro.now', { mass: massName(sp.mass), d: cm(sp.s.y), rest: secret(sp) ? '?' : cm(restOf(sp)) });
        }
        if (side.gOut) side.gOut.textContent = gname === 'planetX' ? t('ro.gravityX') : t('ro.gravity', { g: fmt(gOf(), 1) });
      }
      build();
      layout(Math.max(1, ctx.side.parentElement.clientWidth || 1), 600);
      // something on the spring to start with (the Intro starts with an empty street and a full shelf)
      if (dial) { chooseMass(springs[0], 'any'); }
      else if (!intro) { const m = masses.find(q => q.id === 'm100') || masses[0]; hang(springs[0], m, 0); letGo(springs[0]); }
      refresh();
      const ro = setInterval(readout, 250); readout();

      ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.' + mode) });
      const answer = answers(ctx);
      return {
        stop() { clearInterval(ro); ctx.stageEl.stop(); },
        // for the challenges (pure reads)
        springs: () => on().map(sp => ({ k: sp.s.k, kg: sp.mass ? sp.mass.kg : 0, id: sp.mass ? sp.mass.id : null, y: sp.s.y, v: sp.s.v, a: S.accelOf(sp.s), rest: restOf(sp), heat: sp.s.heat, period: S.period(sp.s), measured: sp.period, held: sp.held, L: sp.L, m: sp.s.m, g: sp.s.g })),
        gravity: () => gname,
        gx: () => gx,
        massOf: id => { const m = masses.concat(crates).find(q => q.id === id); return m ? m.kg : 0; },
        state: () => ({ paused, count, show: { ...show } }),
        set(o) {
          if (o.two) setCount(2);
          if (o.k) o.k.forEach((k, i) => { springs[i].s.k = k; kSliders[i].k.set(k); fresh(springs[i]); });
          if (o.hideK) { springs[0].hideK = true; kSliders[0].k.input.disabled = true; kSliders[0].k.set(springs[0].s.k); }
          if (o.gx) { gx = o.gx; setAll(); }
          if (o.red) { const m = masses.find(q => q.id === 'red'); if (m) m.kg = o.red; }
          if (o.crates) for (const id in o.crates) { const q = crates.find(x => x.id === id); if (q) { q.kg = o.crates[id]; for (const sp of springs) if (sp.mass === q) sp.s.m = q.kg; } }
          if (o.kg && dial) { dials[0].kg = o.kg; springs[0].lockMass = !!o.lockMass; chooseMass(springs[0], 'any'); springs[0].massSl.set(Math.round(o.kg * 1000)); }
          if (o.empty) for (const sp of springs) unhang(sp);
          if (o.friction != null) { friction = o.friction; side.fr.set(Math.round(friction * 100)); setAll(); }
          if (o.g) setGravity(o.g);
          refresh();
        },
        ask: answer.ask, choose: answer.choose, answer: answer.answer, choice: answer.choice,
        debug: () => ({ mode, lenKeep, g: gOf(), gname, friction, paused, count, watch: { ...watch }, zeroAt, marker: mk - LREF, mk, ruler: { x: ruler.x, z: ruler.z }, stepBy, eZoom, show: { ...show },
          springs: on().map(sp => ({ k: sp.s.k, m: sp.s.m, id: sp.mass ? sp.mass.id : null, y: sp.s.y, v: sp.s.v, a: S.accelOf(sp.s), heat: sp.s.heat, rest: restOf(sp), period: sp.period, held: sp.held, x: geo.sx[sp.i], end: endY(sp), L: sp.L, trace: sp.trace.length })),
          energy: !springs[0].mass || !(energyM || lab) ? null : energyOf(springs[0]), forces: springs[0].mass ? forcesOf(springs[0]) : null,
          shelf: masses.filter(m => m.at === 'shelf').map(m => { const r = massRect(m); return { id: m.id, x: r.x + r.w / 2, y: r.y + r.h / 2 }; }),
          crates: crates.map(q => ({ id: q.id, kg: q.kg, size: q.size })),
          desc: side.desc.textContent,
          geo: { hook: geo.hook, ppm: geo.ppm, floor: geo.floor, watch: geo.watch, w: geo.w }, trace: springs[0].trace.length }),
      };
    };
  }

  // ------------------------------------------------------------------------------------------------ a held spring
  // Stretch: one spring, its far end held by a hand that pulls or pushes it, no gravity (it lies on a table). Teams: two
  // springs in a row or side by side, held the same way. The hand is set by its force or by the stretch; when the
  // stiffness changes, the one chosen to keep stays the same.
  const LN = 0.6, XMAX = 0.4;
  function mountHeld(mode) {
    return function (ctx) {
      const t = ctx.t, teams = mode === 'teams';
      // Stretch can show two systems, each its own spring and hand (sys[1]); the functions below read the one in st, and
      // withSys(i, fn) runs fn with system i in st. Keep and zoom are the same for both.
      const sys = [{ i: 0, k: teams ? [40, 40] : [40], how: 'row', x: 0, Fset: 0, keep: 'force', zoom: 1 }, { i: 1, k: [60], how: 'row', x: 0, Fset: 0, keep: 'force', zoom: 1 }];
      let st = sys[0], two = false, pick = 0;
      const active = () => (two && !teams ? [0, 1] : [0]);
      function withSys(i, fn) { const prev = st; st = sys[i]; try { return fn(); } finally { st = prev; } }
      const show = { applied: true, spring: true, disp: true, values: true, natural: true, fplot: true, eplot: true, bars: false };
      const geo = { w: 1, h: 1 };
      let drag = null, note = '';
      const kOf = () => (teams ? (st.how === 'row' ? S.seriesK(st.k[0], st.k[1]) : S.parallelK(st.k[0], st.k[1])) : st.k[0]);
      const now = () => (teams ? S.team(st.k[0], st.k[1], st.how, st.x) : { k: st.k[0], F: S.hookeForce(st.k[0], st.x), energy: S.storedEnergy(st.k[0], st.x), parts: [{ k: st.k[0], x: st.x, F: S.hookeForce(st.k[0], st.x), energy: S.storedEnergy(st.k[0], st.x) }] });
      const cm = x => fmt(Math.abs(x) * 100, 1) + ' cm';
      const N = F => fmt(Math.abs(F), 1) + ' N';
      function setX(x, quiet) { st.x = clamp(Math.round(x * 1000) / 1000, -XMAX, XMAX); st.Fset = kOf() * st.x; note = ''; sync(); if (!quiet) say(); }
      function setF(F, quiet) {
        const x = F / kOf();
        st.Fset = F; note = Math.abs(x) > XMAX + 1e-9 ? t('held.far') : '';
        st.x = clamp(x, -XMAX, XMAX); sync(); if (!quiet) say();
      }
      function stiffChanged() { if (st.keep === 'force') setF(st.Fset, true); else setX(st.x, true); readout(); }
      function sync() { const h = side.hand && side.hand[st.i]; if (h) { h.F.set(Math.round(now().F * 10) / 10); h.X.set(Math.round(st.x * 100)); } readout(); }
      function say() { ctx.announce(sentence()); }
      function sentence() {
        const n = now();
        if (Math.abs(st.x) < 0.0005) return t('held.none');
        const base = t(st.x > 0 ? 'held.pulled' : 'held.pushed', { d: cm(st.x), F: N(n.F) }) + ' ' + t('held.energy', { e: fmt(n.energy, 3) });
        if (!teams) return base;
        return t('team.k', { k: fmt(n.k, 1) }) + ' ' + base + ' ' + n.parts.map((p, i) => t('team.part', { n: i + 1, F: N(p.F), d: cm(p.x) })).join(' ');
      }

      function layout(w, h) {
        geo.w = w; geo.h = h;
        geo.top = ctx.level ? 92 : 14;
        geo.x0 = 30;
        geo.ppm = Math.max(80, (w - geo.x0 - 70) / (LN + XMAX));
        geo.sy = geo.top + (teams ? 92 : 80);
        geo.gap = 104;
        geo.plotTop = geo.sy + (teams ? 120 : 104) + (two ? geo.gap : 0);
      }
      const sysY = i => geo.sy + i * geo.gap;
      const endX = () => geo.x0 + (LN + st.x) * geo.ppm;

      // ---------------------------------------------------------------------------------------------- drawing
      function draw(c, w, h) {
        if (w !== geo.w || h !== geo.h || geo.two !== two) { geo.two = two; layout(w, h); }
        if (w < 120 || h < 120) return;
        const P = colors();
        c.fillStyle = P.bg; c.fillRect(0, 0, w, h);
        for (const i of active()) withSys(i, () => { const y0 = geo.sy; geo.sy = sysY(i); drawSystem(c, w, P, now()); geo.sy = y0; });
        const n = now();
        if (teams) Lab.draw.pill(c, Math.min(w - 90, Math.max(90, geo.x0 + LN * geo.ppm)), geo.top + 14, t('team.kShort', { k: fmt(n.k, 1) }), '#141414', { size: 13 });
        // the graphs
        const plots = [show.fplot && 'f', show.eplot && !teams && 'e', show.bars && !teams && 'b'].filter(Boolean);
        const bottom = h - 12;
        if (plots.length && bottom - geo.plotTop > 90) {
          const gw = (w - 24 - (plots.length - 1) * 12) / plots.length;
          plots.forEach((pk, i) => {
            const box = { x: 12 + i * (gw + 12), y: geo.plotTop, w: gw, h: bottom - geo.plotTop };
            if (pk === 'f') forcePlot(c, box, P, n); else if (pk === 'e') energyPlot(c, box, P, n); else barPlot(c, box, P);
          });
        }
        if (note) Lab.draw.pill(c, w / 2, geo.top + (teams ? 40 : 14), note, '#C0392B', { size: 12 });
      }
      /** One system at geo.sy: the table, the wall, the spring, the hand and the arrows. */
      function drawSystem(c, w, P, n) {
        if (two) Lab.draw.pill(c, geo.x0 + 46, geo.sy - 44, t('sys.n', { n: st.i + 1 }), COLORS[st.i], { size: 11 });
        // the table and the wall
        c.fillStyle = P.card2; c.fillRect(0, geo.sy + (teams ? 52 : 26), w, 10);
        c.fillStyle = '#4A4A45'; Lab.draw.rr(c, 8, geo.sy - (teams ? 58 : 40), geo.x0 - 8, teams ? 116 : 80, 4); c.fill();
        const nx = geo.x0 + LN * geo.ppm, ex = endX();
        if (show.natural) vdash(c, nx, geo.sy - (teams ? 64 : 46), geo.sy + (teams ? 64 : 46), '#3C7FC9');
        const rows = teams && st.how === 'side' ? [-24, 24] : [0];
        if (teams && st.how === 'row') {
          // in a row: spring 1 from the wall to the joint, spring 2 from the joint to the hand (each half as long)
          const jx = geo.x0 + (LN / 2 + n.parts[0].x) * geo.ppm;
          coilX(c, geo.x0, jx, geo.sy, st.k[0], COLORS[0]);
          coilX(c, jx, ex, geo.sy, st.k[1], COLORS[1]);
          c.beginPath(); c.arc(jx, geo.sy, 5, 0, Math.PI * 2); c.fillStyle = '#4A4A45'; c.fill();
          if (show.spring && Math.abs(n.F) > 0.05) {
            const len = clamp(-n.F * 7, -140, 140);
            Lab.draw.arrow(c, jx, geo.sy + 34, jx + len, geo.sy + 34, COLORS[0], 4);
            if (show.values) Lab.draw.pill(c, jx + len + (len > 0 ? 24 : -24), geo.sy + 34, N(n.F), COLORS[0], { size: 11 });
          }
        } else {
          rows.forEach((dy, i) => coilX(c, geo.x0, ex, geo.sy + dy, st.k[i], COLORS[teams ? i : st.i]));
          if (teams) { c.fillStyle = '#4A4A45'; c.fillRect(ex - 3, geo.sy - 32, 6, 64); }
        }
        drawHand(c, ex, geo.sy);
        // the arrows: the hand's force, the spring's pull back on the hand, the stretch
        const sc = 7;
        if (show.applied && Math.abs(n.F) > 0.05) {
          const len = clamp(n.F * sc, -160, 160), y = geo.sy - (teams ? 52 : 34);
          Lab.draw.arrow(c, ex, y, ex + len, y, ARROW.applied, 5);
          if (show.values) Lab.draw.pill(c, ex + len + (len > 0 ? 26 : -26), y, N(n.F), ARROW.applied, { size: 11 });
        }
        if (show.spring) {
          const ys = teams && st.how === 'side' ? [geo.sy - 12, geo.sy + 12] : [geo.sy + (teams ? 52 : 34)];
          const parts = teams && st.how === 'side' ? n.parts : [{ F: n.F }];
          parts.forEach((p, i) => {
            if (Math.abs(p.F) < 0.05) return;
            const len = clamp(-p.F * sc, -160, 160), col = teams ? COLORS[teams && st.how === 'side' ? i : 1] : ARROW.spring, x = teams && st.how === 'side' ? ex + 10 : ex;
            Lab.draw.arrow(c, x, ys[i], x + len, ys[i], col, 4);
            if (show.values) Lab.draw.pill(c, x + len + (len > 0 ? 26 : -26), ys[i] + (teams && st.how === 'side' ? (i ? 12 : -12) : 0), N(p.F), col, { size: 11 });
          });
        }
        if (show.disp && Math.abs(st.x) > 0.002) {
          const y = geo.sy + (teams ? 76 : 58);
          Lab.draw.arrow(c, nx, y, ex, y, ARROW.disp, 3);
          if (show.values) Lab.draw.pill(c, (nx + ex) / 2, y + 16, (st.x < 0 ? '−' : '') + cm(st.x), ARROW.disp, { size: 11 });
        }
      }
      /** Each system on show: its stiffness, stretch, force and energy, in its colour (one system: the spring's colour). */
      const sysList = () => active().map(i => withSys(i, () => { const n = now(); return { i, k: n.k, x: st.x, F: n.F, energy: n.energy, col: two ? COLORS[i] : BAR.spring }; }));
      /** The bar graph: for each system the hand's force, the spring's force (the same size, the other way) and the
       *  energy stored, on the graphs' zoom. */
      function barPlot(c, box, P) {
        axes(c, box, P, t('plot.bars'), t('plot.barsAxis'));
        const L = box.x + 10, R = box.x + box.w - 10, T = box.y + 42, B = box.y + box.h - 34, mid = (T + B) / 2;
        const fm = FMAX[st.zoom], em = EMAX[st.zoom], list = sysList(), groups = list.length;
        c.fillStyle = P.line; c.fillRect(L, mid, R - L, 1.5);
        const gw = (R - L) / groups, bw = Math.max(8, Math.min(34, gw / 3 - 8)), tight = gw / 3 < 44;   // (narrow: initials, no values)
        list.forEach((q, gi) => {
          const bars = [['applied', q.F / fm, ARROW.applied, fmt(q.F, 1) + ' N'], ['spring', -q.F / fm, ARROW.spring, fmt(-q.F, 1) + ' N'], ['energy', q.energy / em, BAR.spring, fmt(q.energy, 2) + ' J']];
          bars.forEach(([k, v, col, val], bi) => {
            const x = L + gi * gw + (gw - 3 * bw - 16) / 2 + bi * (bw + 8), hgt = clamp(v, -1.05, 1.05) * (mid - T);
            c.fillStyle = col; if (k === 'energy') c.globalAlpha = 0.55;
            if (Math.abs(hgt) > 0.5) c.fillRect(x, hgt >= 0 ? mid - hgt : mid, bw, Math.abs(hgt));
            c.globalAlpha = 1;
            if (show.values && !tight) Lab.draw.text(c, val, x + bw / 2, hgt >= 0 ? mid - hgt - 8 : mid - hgt + 10, { size: 9, weight: 700, align: 'center', color: P.muted });
            Lab.draw.text(c, t('bars.' + k + (tight ? '1' : '')), x + bw / 2, B + 12, { size: 9, weight: 700, align: 'center', color: P.text });
          });
          if (groups > 1) Lab.draw.text(c, tight ? String(q.i + 1) : t('sys.n', { n: q.i + 1 }), L + gi * gw + gw / 2, B + 26, { size: 10, weight: 800, align: 'center', color: COLORS[q.i] });
        });
      }
      function drawHand(c, x, y) {
        c.save();
        c.fillStyle = '#F6C343'; c.strokeStyle = '#8A6A12'; c.lineWidth = 2;
        Lab.draw.rr(c, x + 2, y - 16, 30, 32, 10); c.fill(); c.stroke();
        Lab.draw.rr(c, x + 8, y - 24, 14, 12, 6); c.fill(); c.stroke();      // the thumb
        c.fillStyle = '#4A4A45'; c.fillRect(x - 2, y - 3, 8, 6);
        c.restore();
      }
      const FMAX = [40, 20, 10, 5], EMAX = [8, 4, 1, 0.5];
      function axes(c, box, P, title, yLabel) {
        Lab.draw.rr(c, box.x, box.y, box.w, box.h, 12); c.fillStyle = P.card; c.fill();
        Lab.draw.text(c, title, box.x + 10, box.y + 14, { size: 12, weight: 800, color: P.text });
        Lab.draw.text(c, yLabel, box.x + 10, box.y + 30, { size: 10, weight: 700, color: P.muted });
      }
      function forcePlot(c, box, P, n) {
        axes(c, box, P, t(teams ? 'plot.forceTeam' : 'plot.force'), t('plot.forceAxis'));
        const L = box.x + 10, R = box.x + box.w - 10, T = box.y + 42, B = box.y + box.h - 22, cx = (L + R) / 2, cy = (T + B) / 2;
        const fm = FMAX[st.zoom], X = x => cx + (x / XMAX) * (R - L) / 2, Y = F => cy - clamp(F / fm, -1.05, 1.05) * (B - T) / 2;
        c.fillStyle = P.line; c.fillRect(L, cy, R - L, 1.5); c.fillRect(cx, T, 1.5, B - T);
        Lab.draw.text(c, t('plot.stretchAxis'), R, B + 12, { size: 10, weight: 700, align: 'right', color: P.muted });
        Lab.draw.text(c, '+' + fm + ' N', cx + 4, T + 6, { size: 9, color: P.muted });
        Lab.draw.text(c, '+' + XMAX * 100 + ' cm', R, cy + 10, { size: 9, align: 'right', color: P.muted });
        // the stored energy: the area under the line, from 0 to here (each system's)
        const line = (kk, col, wd) => { c.save(); c.beginPath(); c.rect(L, T - 2, R - L, B - T + 4); c.clip(); c.strokeStyle = col; c.lineWidth = wd; c.beginPath(); c.moveTo(X(-XMAX), Y(-kk * XMAX)); c.lineTo(X(XMAX), Y(kk * XMAX)); c.stroke(); c.restore(); };
        if (teams) { line(st.k[0], COLORS[0], 1.5); line(st.k[1], COLORS[1], 1.5); }
        const list = teams ? [{ k: n.k, x: st.x, F: n.F, col: '#141414' }] : sysList();
        for (const q of list) {
          c.save(); c.globalAlpha = 0.3; c.fillStyle = teams ? BAR.spring : q.col; c.beginPath(); c.moveTo(X(0), Y(0)); c.lineTo(X(q.x), Y(0)); c.lineTo(X(q.x), Y(q.k * q.x)); c.closePath(); c.fill(); c.restore();
          line(q.k, q.col, 3);
        }
        for (const q of list) { c.beginPath(); c.arc(X(q.x), Y(q.F), 6, 0, Math.PI * 2); c.fillStyle = two ? q.col : ARROW.applied; c.fill(); }
      }
      function energyPlot(c, box, P, n) {
        axes(c, box, P, t('plot.energy'), t('plot.energyAxis'));
        const L = box.x + 10, R = box.x + box.w - 10, T = box.y + 42, B = box.y + box.h - 22, cx = (L + R) / 2;
        const em = EMAX[st.zoom], X = x => cx + (x / XMAX) * (R - L) / 2, Y = E => B - Math.min(1.05, E / em) * (B - T);
        c.fillStyle = P.line; c.fillRect(L, B, R - L, 1.5); c.fillRect(cx, T, 1.5, B - T);
        Lab.draw.text(c, t('plot.stretchAxis'), R, B + 12, { size: 10, weight: 700, align: 'right', color: P.muted });
        Lab.draw.text(c, em + ' J', cx + 4, T + 6, { size: 9, color: P.muted });
        for (const q of sysList()) {
          c.save(); c.beginPath(); c.rect(L, T - 2, R - L, B - T + 4); c.clip(); c.strokeStyle = q.col; c.lineWidth = 3; c.beginPath();
          for (let i = 0; i <= 60; i++) { const x = -XMAX + (2 * XMAX * i) / 60, px = X(x), py = Y(S.storedEnergy(q.k, x)); if (i) c.lineTo(px, py); else c.moveTo(px, py); }
          c.stroke(); c.restore();
          const px = X(q.x), py = Y(q.energy);
          c.save(); c.setLineDash([3, 4]); c.strokeStyle = P.muted; c.beginPath(); c.moveTo(px, B); c.lineTo(px, py); c.stroke(); c.restore();
          c.beginPath(); c.arc(px, py, 6, 0, Math.PI * 2); c.fillStyle = two ? q.col : ARROW.applied; c.fill();
        }
      }

      // ---------------------------------------------------------------------------------------------- the pointer and keys
      function down(x, y) {
        for (const i of active()) {
          const ex = withSys(i, endX);
          if (Math.abs(x - ex - 14) < 34 && Math.abs(y - sysY(i)) < (two ? 40 : 44)) { drag = { dx: x - ex, i }; pick = i; return; }
        }
      }
      function move(x, y, e, dragging) { if (drag && dragging) withSys(drag.i, () => setX((x - drag.dx - geo.x0) / geo.ppm - LN, true)); }
      function up() { if (drag) { const i = drag.i; drag = null; withSys(i, say); } }
      function key(e) {
        if (two && (e.key === '1' || e.key === '2')) { pick = +e.key - 1; ctx.announce(t('say.sysPick', { n: pick + 1 })); return; }
        const i = two ? pick : 0;
        const mv = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (mv) { e.preventDefault(); withSys(i, () => setX(st.x + mv * (e.shiftKey ? 0.05 : 0.01))); return; }
        if (e.key === 'Home' || e.key === '0') { e.preventDefault(); withSys(i, () => setX(0)); }
      }

      // ---------------------------------------------------------------------------------------------- the side panel
      const side = {};
      function readout() { const h = side.hand && side.hand[st.i]; if (h) h.ro.textContent = sentence() + (teams ? '' : ' ' + t('held.k', { k: fmt(kOf(), 0) })); }
      if (teams) {
        const p = ctx.panel(t('panel.team'));
        side.how = ctx.seg(p, { label: t('panel.team'), value: st.how, items: [{ id: 'row', text: t('team.row') }, { id: 'side', text: t('team.side') }], change: id => { st.how = id; stiffChanged(); ctx.announce(t('say.team.' + id, { k: fmt(kOf(), 1) })); } });
      }
      if (!teams) {
        const p = ctx.panel(t('panel.systems'));
        ctx.seg(p, { label: t('panel.systems'), value: 'one', items: [{ id: 'one', text: t('sys.one') }, { id: 'two', text: t('sys.two') }], change: id => setTwo(id === 'two') });
      }
      /** A system's hand: its force and stretch sliders, Let go and the sentence. */
      function handPanel(i, p) {
        const h = {};
        h.F = ctx.slider(p, { label: t('ctl.force'), min: -10, max: 10, step: 0.1, value: 0, format: v => (v < 0 ? t('held.push', { F: fmt(-v, 1) }) : v > 0 ? t('held.pull', { F: fmt(v, 1) }) : '0 N'), change: v => withSys(i, () => setF(v)) });
        h.X = ctx.slider(p, { label: t('ctl.stretch'), min: -40, max: 40, step: 1, value: 0, format: v => (v < 0 ? t('held.squash', { d: -v }) : v + ' cm'), change: v => withSys(i, () => setX(v / 100)) });
        if (i === 0) {
          // (the choice's words over it, as its label)
          p.appendChild(ctx.el('p', { class: 'meta', style: 'margin:0', text: t('ctl.keep') }));
          ctx.seg(p, { label: t('ctl.keep'), value: st.keep, items: [{ id: 'force', text: t('keep.force') }, { id: 'stretch', text: t('keep.stretch') }], change: id => { sys.forEach(q => { q.keep = id; }); } });
        }
        const row = ctx.el('div', { class: 'row' }); p.appendChild(row);
        ctx.button(row, t('ctl.letGo'), () => withSys(i, () => setX(0)));
        h.ro = ctx.el('p', { class: 'meta', style: 'margin:0', 'aria-live': 'off' }); p.appendChild(h.ro);
        return h;
      }
      side.k = st.k.map((k, i) => {
        const p = ctx.panel(teams ? t('spring.n', { n: i + 1 }) : t('spring.one'));
        return ctx.slider(p, { label: t('ctl.stiff'), min: 10, max: 100, step: 5, value: k, format: v => v + ' N/m', change: v => { st.k[i] = v; stiffChanged(); } });
      });
      side.hand = [handPanel(0, ctx.panel(t('panel.hand')))];
      side.ro = side.hand[0].ro;
      if (!teams) {
        // the second system: its own spring and hand
        const p2 = ctx.panel(t('sys.panel2'));
        side.k2 = ctx.slider(p2, { label: t('ctl.stiff'), min: 10, max: 100, step: 5, value: sys[1].k[0], format: v => v + ' N/m', change: v => withSys(1, () => { st.k[0] = v; stiffChanged(); }) });
        side.hand[1] = handPanel(1, p2);
        side.p2 = p2; p2.hidden = true;
      }
      function setTwo(on) {
        two = on; if (side.p2) side.p2.hidden = !on; pick = 0;
        withSys(1, () => { sync(); });
        ctx.announce(t(on ? 'say.sysTwo' : 'say.sysOne'));
      }
      const ap = ctx.panel(t('panel.show'));
      for (const k of ['applied', 'spring', 'disp', 'values', 'natural', 'fplot'].concat(teams ? [] : ['eplot', 'bars'])) ctx.check(ap, t('held.' + k), show[k], v => { show[k] = v; });
      const zoomBy = d => { const z = clamp(st.zoom + d, 0, 3); sys.forEach(q => { q.zoom = z; }); ctx.announce(t('say.graphs', { F: FMAX[z], E: EMAX[z] })); };
      const zr = ctx.el('div', { class: 'row' }); ap.appendChild(zr);
      ctx.button(zr, t('ctl.zoomIn'), () => zoomBy(1));
      ctx.button(zr, t('ctl.zoomOut'), () => zoomBy(-1));
      ctx.side.appendChild(ctx.el('p', { class: 'meta', style: 'margin:0', text: t(teams ? 'side.keysHeld' : 'side.keysHeld2') }));
      readout(); if (!teams) withSys(1, readout);

      ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.' + mode) });
      const answer = answers(ctx);
      return {
        stop() { ctx.stageEl.stop(); },
        held: () => withSys(0, () => { const n = now(); return { k: n.k, k1: st.k[0], k2: st.k[1], how: teams ? st.how : null, F: n.F, x: st.x, energy: n.energy, parts: n.parts, keep: st.keep }; }),
        set(o) {
          if (o.k) o.k.forEach((k, i) => { st.k[i] = k; side.k[i].set(k); });
          if (o.how) { st.how = o.how; side.how.set(o.how); }
          if (o.x != null) setX(o.x, true);
          if (o.F != null) setF(o.F, true);
          sync();
        },
        ask: answer.ask, choose: answer.choose, answer: answer.answer, choice: answer.choice,
        debug: () => { const n = now(); return { mode, k: st.k.slice(), how: st.how, kt: n.k, F: n.F, x: st.x, energy: n.energy, parts: n.parts, keep: st.keep, zoom: st.zoom, show: { ...show }, note, text: side.ro.textContent, two, pick,
          sys2: withSys(1, () => { const m = now(); return { k: st.k[0], x: st.x, F: m.F, energy: m.energy, keep: st.keep, text: side.hand[1] ? side.hand[1].ro.textContent : '', end: endX(), sy: sysY(1) }; }),
          geo: { sy: geo.sy, ppm: geo.ppm, x0: geo.x0, end: endX(), plotTop: geo.plotTop } }; },
      };
    };
  }

  // ------------------------------------------------------------------------------------------------ challenges
  // Every check only reads (Guided polls it about twice a second): no sound, no toast, nothing changed.
  const close = (a, b, tol) => Math.abs(a - b) <= tol;
  const no = text => ({ ok: false, text });
  /** A typed answer: within tol (a fraction) of the right one. */
  function typed(ctx, i, right, tol, okText) {
    const a = i.answer();
    if (!(a > 0)) return no(ctx.t('check.answer'));
    return Math.abs(a - right) <= right * tol ? { ok: true, text: okText } : no(ctx.t(a > right ? 'check.tooBig' : 'check.tooSmall'));
  }
  function picked(ctx, i, right, okKey, noKey) {
    const c = i.choice();
    if (!c) return no(ctx.t('check.choose'));
    return c === right ? { ok: true, text: ctx.t(okKey) } : no(ctx.t(noKey));
  }
  /** How much of a bounce's energy (about its centre) is motion now, and how big the bounce is (metres). */
  function bounce(s) {
    const motion = 0.5 * s.m * s.v * s.v, osc = motion + 0.5 * s.k * (s.y - s.rest) * (s.y - s.rest);
    return { share: osc > 0 ? motion / osc : 0, amp: Math.sqrt((2 * osc) / s.k) };
  }
  const LEVELS = [
    { id: 'hang', screen: 'intro', setup: (ctx, i) => i.set({ k: [5, 8] }),
      check: (ctx, i) => {
        const s = i.springs()[0];
        if (s.id !== 'm250') return no(ctx.t('check.hang'));
        if (Math.abs(s.v) > 0.03 || !close(s.y, s.rest, 0.01)) return no(ctx.t('check.still'));
        return { ok: true, text: ctx.t('ok.hang', { d: (s.rest * 100).toFixed(1) }) };
      } },
    { id: 'mystery', screen: 'intro', setup: (ctx, i) => { i.set({ k: [5, 5] }); i.ask(ctx.t('ask.mystery'), 'g'); },
      check: (ctx, i) => {
        const g = Math.round(i.massOf('red') * 1000);
        return typed(ctx, i, g, 0.1, ctx.t('ok.mystery', { g, r: fmt(g / 100, 1) }));
      } },
    { id: 'planet', screen: 'intro', setup: (ctx, i) => i.set({ k: [10, 8] }),
      check: (ctx, i) => {
        const s = i.springs()[0];
        if (s.id !== 'm100') return no(ctx.t('check.hang100'));
        return i.gravity() === 'jupiter' ? { ok: true, text: ctx.t('ok.planet') } : no(ctx.t('check.planet', { d: (s.rest * 100).toFixed(1) }));
      } },
    { id: 'balance', screen: 'forces', setup: (ctx, i) => i.set({ friction: 0 }),
      check: (ctx, i) => { const s = i.springs()[0]; if (!s.id) return no(ctx.t('check.anyMass')); return Math.abs(s.v) < 0.03 && close(s.y, s.rest, 0.008) ? { ok: true, text: ctx.t('ok.balance') } : no(ctx.t('check.balance')); } },
    { id: 'stiff', screen: 'forces',
      check: (ctx, i) => { const s = i.springs()[0]; if (s.id !== 'm100') return no(ctx.t('check.hang100')); return close(s.rest, 0.05, 0.003) ? { ok: true, text: ctx.t('ok.stiff', { k: s.k }) } : no(ctx.t('check.stiff', { d: (s.rest * 100).toFixed(1) })); } },
    { id: 'heat', screen: 'energy',
      check: (ctx, i) => { const s = i.springs()[0]; return s.heat >= 0.2 ? { ok: true, text: ctx.t('ok.heat') } : no(ctx.t('check.heat', { j: s.heat.toFixed(2) })); } },
    { id: 'period', screen: 'lab',
      check: (ctx, i) => { const s = i.springs()[0]; if (!s.id || s.id !== 'any') return no(ctx.t('check.anyDial')); return close(s.period, 1, 0.05) ? { ok: true, text: ctx.t('ok.period', { g: Math.round(s.kg * 1000), k: s.k }) } : no(ctx.t(s.period > 1 ? 'check.slow' : 'check.fast', { s: s.period.toFixed(2) })); } },
    { id: 'measure', screen: 'lab', setup: (ctx, i) => { i.set({ k: [pickOf([12, 14, 16, 18, 20, 22])], hideK: true, kg: 0.2, lockMass: true }); i.ask(ctx.t('ask.stiff'), 'N/m'); },
      check: (ctx, i) => { const s = i.springs()[0]; return typed(ctx, i, s.k, 0.08, ctx.t('ok.measure', { k: s.k, w: fmt(s.m * s.g, 2), d: fmt(s.rest, 3) })); } },
    // (new challenges after the first eight, so a lesson's "challenge 7" stays the same one)
    { id: 'planetX', screen: 'lab', setup: (ctx, i) => { i.set({ g: 'planetX', k: [10] }); i.ask(ctx.t('ask.gx'), 'N/kg'); },
      check: (ctx, i) => { const gx = i.gx(); return i.gravity() !== 'planetX' ? no(ctx.t('check.planetX')) : typed(ctx, i, gx, 0.05, ctx.t('ok.planetX', { g: fmt(gx, 1), r: fmt(gx / 9.8, 1) })); } },
    { id: 'crate', screen: 'lab', setup: (ctx, i) => { i.set({ k: [10] }); i.ask(ctx.t('ask.crate'), 'g'); },
      check: (ctx, i) => { const g = Math.round(i.massOf('gold') * 1000); return i.gravity() === 'planetX' ? no(ctx.t('check.crateX')) : typed(ctx, i, g, 0.05, ctx.t('ok.crate', { g })); } },
    { id: 'top', screen: 'forces',
      check: (ctx, i) => {
        const s = i.springs()[0], st = i.state();
        if (!s.id) return no(ctx.t('check.anyMass'));
        if (!st.show.velocity || !st.show.accel) return no(ctx.t('check.arrowsOn'));
        const b = bounce(s);
        if (b.amp < 0.03) return no(ctx.t('check.bounce'));
        if (!st.paused || s.held) return no(ctx.t('check.pause'));
        return s.y < s.rest && b.share <= 0.12 ? { ok: true, text: ctx.t('ok.top') } : no(ctx.t('check.top'));
      } },
    { id: 'fastest', screen: 'energy',
      check: (ctx, i) => {
        const s = i.springs()[0], st = i.state(), b = bounce(s);
        if (b.amp < 0.03) return no(ctx.t('check.bounce'));
        if (!st.paused || s.held) return no(ctx.t('check.pause'));
        return b.share >= 0.88 ? { ok: true, text: ctx.t('ok.fastest') } : no(ctx.t('check.fastest'));
      } },
    { id: 'bottom', screen: 'energy', setup: (ctx, i) => i.choose(ctx.t('ask.bottom'), ['motion', 'spring', 'height']),
      check: (ctx, i) => picked(ctx, i, 'spring', 'ok.bottom', 'check.bottom') },
    { id: 'heavier', screen: 'lab', setup: (ctx, i) => i.set({ two: true }),
      check: (ctx, i) => {
        const sp = i.springs();
        if (sp.length < 2 || !sp[0].id || !sp[1].id) return no(ctx.t('check.two'));
        if (!(sp[0].kg > sp[1].kg + 0.005)) return no(ctx.t('check.heavier'));
        return sp[0].period < sp[1].period - 0.02 ? { ok: true, text: ctx.t('ok.heavier', { a: fmt(sp[0].period, 2), b: fmt(sp[1].period, 2) }) } : no(ctx.t('check.faster', { a: fmt(sp[0].period, 2), b: fmt(sp[1].period, 2) }));
      } },
    { id: 'fair', screen: 'lab', setup: (ctx, i) => i.choose(ctx.t('ask.fair'), ['longer', 'same', 'shorter']),
      check: (ctx, i) => picked(ctx, i, 'same', 'ok.fair', 'check.fair') },
    { id: 'hooke', screen: 'stretch', setup: (ctx, i) => i.set({ k: [20], x: 0 }),
      check: (ctx, i) => { const h = i.held(); if (!close(h.F, 6, 0.06)) return no(ctx.t('check.hooke6', { F: fmt(h.F, 1) })); return close(h.x, 0.15, 0.003) ? { ok: true, text: ctx.t('ok.hooke', { k: h.k }) } : no(ctx.t('check.hooke15', { d: fmt(h.x * 100, 1) })); } },
    { id: 'squash', screen: 'stretch', setup: (ctx, i) => { i.set({ k: [pickOf([20, 30, 40, 50, 60])], x: 0 }); i.ask(ctx.t('ask.squash'), 'N'); },
      check: (ctx, i) => { const h = i.held(); return typed(ctx, i, h.k1 * 0.1, 0.03, ctx.t('ok.squash', { F: fmt(h.k1 * 0.1, 1), k: h.k1 })); } },
    { id: 'double', screen: 'stretch', setup: (ctx, i) => i.choose(ctx.t('ask.double'), ['half', 'sameStretch', 'twice']),
      check: (ctx, i) => picked(ctx, i, 'half', 'ok.double', 'check.double') },
    { id: 'series', screen: 'teams', setup: (ctx, i) => i.set({ k: [40, 40], how: 'side' }),
      check: (ctx, i) => { const h = i.held(); if (h.how !== 'row') return no(ctx.t('check.row')); return close(h.k, 12, 0.25) ? { ok: true, text: ctx.t('ok.series', { a: h.k1, b: h.k2 }) } : no(ctx.t('check.teamK', { k: fmt(h.k, 1), want: 12 })); } },
    { id: 'parallel', screen: 'teams', setup: (ctx, i) => i.set({ k: [40, 40], how: 'row' }),
      check: (ctx, i) => {
        const h = i.held();
        if (h.how !== 'side') return no(ctx.t('check.side'));
        if (!close(h.k, 90, 0.5)) return no(ctx.t('check.teamK', { k: fmt(h.k, 1), want: 90 }));
        if (!close(h.x, 0.1, 0.003)) return no(ctx.t('check.parallel10', { d: fmt(h.x * 100, 1) }));
        return { ok: true, text: ctx.t('ok.parallel', { a: fmt(h.parts[0].F, 1), b: fmt(h.parts[1].F, 1) }) };
      } },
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
      { id: 'stretch', icon: '✋', mount: mountHeld('stretch') },
      { id: 'teams', icon: '🔗', mount: mountHeld('teams') },
    ],
    levels: LEVELS,
  });
})();
