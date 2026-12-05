// Phase Station (labkit/activities/phase-station): heat and cool a sample through solid, liquid and gas.
// Screens: States (a closed box of particles on a scale, a heater and cooler, a thermometer, cooling all the way to
// absolute zero), Heating curve (the box and the curve of temperature against energy added, growing as it heats),
// Pressure (a box of real attracting particles with a lid, a pump, a gauge, the phase diagram and the energy between two
// of them) and Forces (two particles and the energy between them); seventeen challenges. Everything the pointer does,
// the side panel and the keys do too. Pause and Step on every screen.
// The physics is labkit/models/phases.js (Phases here) and labkit/models/particles.js (Particles); the shell is
// labkit/core/lab.js (Lab).
/* global Lab, Phases, Particles, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const PH = Phases, PA = Particles;
  const N = 40, COLS = 8;
  const COLOR = { water: '#3C7FC9', oxygen: '#E0645A', iron: '#8A8F98', neon: '#E8A33D', argon: '#7B4FC9', custom: '#1F9D63' };
  const HCOLOR = '#EEF1F5';
  /** How each substance's particles are drawn: one atom, two joined atoms (O₂), or a bent H₂O. */
  const SHAPE = { water: 'bent', oxygen: 'pair', iron: 'atom', neon: 'atom', argon: 'atom', custom: 'atom' };
  const MINUS = '−';

  let palAt = 0, pal = null;
  function colors() {
    const now = performance.now();
    if (pal && now - palAt < 500) return pal;
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    pal = { card: v('--card'), card2: v('--card-2'), line: v('--line'), text: v('--text'), muted: v('--muted'), bg: v('--bg') };
    palAt = now;
    return pal;
  }
  const deg = T => { const r = Math.round(T); return r < 0 ? MINUS + Math.abs(r) : String(r); };
  /** The temperature shown: °C or kelvin, the same on every screen (the Units choice). */
  let units = 'C';
  const inUnits = T => (units === 'K' ? T + 273.15 : T);
  const temp = T => (units === 'K' ? deg(T + 273.15) + ' K' : deg(T) + ' °C');
  const simple = ph => (ph === 'melting' ? 'solid' : ph === 'boiling' ? 'liquid' : ph);

  /** One particle: an atom, an O₂ (two atoms joined) or an H₂O (an O with two H, bent), turned by angle a. */
  function particle(D, c, x, y, r, a, shape, color) {
    if (shape === 'pair') {
      const dx = Math.cos(a) * r * 0.42, dy = Math.sin(a) * r * 0.42;
      D.sphere(c, x - dx, y - dy, r * 0.62, color, { shadow: false }); D.sphere(c, x + dx, y + dy, r * 0.62, color, { shadow: false });
    } else if (shape === 'bent') {
      for (const s of [-1, 1]) { const b = a + s * 0.91; D.sphere(c, x + Math.cos(b) * r * 0.72, y + Math.sin(b) * r * 0.72, r * 0.42, HCOLOR, { shadow: false }); }
      D.sphere(c, x, y, r * 0.8, color, { shadow: false });
    } else D.sphere(c, x, y, r, color, { shadow: false });
  }
  /** In a challenge, the room the goal card takes at the top of the stage (the bench is drawn below it, so nothing
   *  to drag is ever under the card). */
  function goalPad(ctx) {
    if (!ctx.level || !ctx.stageEl) return 0;
    const g = ctx.stageEl.canvas.parentElement.querySelector('.goal');
    return g ? g.offsetTop + g.offsetHeight + 4 : 0;
  }
  /** Pause, Step and Normal or Slow for a screen: { paused(), rate(), set } (Step pauses and moves on by one small step;
   *  Slow runs the particles at a quarter of the speed, to watch one bounce). */
  function timeControls(ctx, onStep) {
    const t = ctx.t, p = ctx.panel(t('panel.time')), row = ctx.el('div', { class: 'row' }); p.appendChild(row);
    let paused = false, slow = false;
    const play = ctx.button(row, t('ctl.pause'), () => set(!paused));
    play.setAttribute('data-k', 'play'); play.setAttribute('aria-pressed', 'false');
    const st = ctx.button(row, t('ctl.step'), () => { if (!paused) set(true); onStep(); });
    st.setAttribute('data-k', 'step');
    function set(v) { paused = v; play.textContent = t(paused ? 'ctl.play' : 'ctl.pause'); play.setAttribute('aria-pressed', String(paused)); ctx.announce(t(paused ? 'say.paused' : 'say.playing')); }
    const sp = ctx.seg(p, { label: t('ctl.speed'), value: 'normal', items: [{ id: 'normal', text: t('speed.normal') }, { id: 'slow', text: t('speed.slow') }], change: v => { slow = v === 'slow'; ctx.announce(t('say.' + v)); } });
    return { paused: () => paused, rate: () => (slow ? 0.25 : 1), slow: () => slow, set, setSlow: v => { slow = !!v; sp.set(slow ? 'slow' : 'normal'); } };
  }
  /** A small picture of a substance's particle beside its name: one atom, two joined atoms (O₂) or a bent H₂O. */
  function swatch(btn, id, shape) {
    const c = COLOR[id] || '#888', k = shape || SHAPE[id] || 'atom';
    const dots = k === 'pair' ? '<circle cx="6" cy="8" r="4.5"/><circle cx="13" cy="8" r="4.5"/>'
      : k === 'bent' ? '<circle cx="9.5" cy="6" r="5"/><circle cx="4" cy="11.5" r="3" fill="#E8E4DA" stroke="#999"/><circle cx="15" cy="11.5" r="3" fill="#E8E4DA" stroke="#999"/>'
        : '<circle cx="9.5" cy="8" r="5.5"/>';
    const s = document.createElement('span');
    s.className = 'ps-swatch' + (shape ? '' : ' ps-keep'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('data-shape', k);
    s.innerHTML = `<svg width="15" height="13" viewBox="0 0 19 16" focusable="false"><g fill="${c}">${dots}</g></svg>`;
    btn.prepend(s);
  }

  // ------------------------------------------------------------------------------------------------ the hero
  function hero(c, w, h, time) {
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#2D5FA8'); g.addColorStop(0.5, '#4B8FD6'); g.addColorStop(1, '#E0723F');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const r = Math.max(5, Math.min(w, h) * 0.035), x0 = w > 560 ? w * 0.6 : w * 0.08, span = w - x0 - r * 4, base = w > 560 ? h * 0.62 : h * 0.4;
    // a solid (rows), a liquid (a puddle) and a gas (scattered), left to right
    for (let i = 0; i < 12; i++) Lab.draw.sphere(c, x0 + (i % 4) * r * 2.1 + Math.sin(time * 9 + i) * 0.8, base - Math.floor(i / 4) * r * 2.1, r, '#CFE6FF', { shadow: false });
    for (let i = 0; i < 12; i++) Lab.draw.sphere(c, x0 + span * 0.42 + (i % 5) * r * 2 + Math.sin(time * 2 + i * 1.7) * r * 0.5, base - Math.floor(i / 5) * r * 1.9 + Math.cos(time * 2 + i) * r * 0.3, r, '#9CC8F5', { shadow: false });
    for (let i = 0; i < 9; i++) {
      const a = time * (0.6 + (i % 3) * 0.25) + i * 2.3;
      Lab.draw.sphere(c, x0 + span * 0.82 + Math.cos(a) * span * 0.12, h * 0.45 + Math.sin(a * 1.3) * h * 0.3, r, '#FFD7B0', { shadow: false });
    }
    const shade = c.createLinearGradient(0, h * 0.5, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.35)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
  }

  // ------------------------------------------------------------------------------------------------ States and Heating curve
  function mount(mode) {
    return function (ctx) {
      const t = ctx.t, el = ctx.el, D = ctx.draw;
      const curveScreen = mode === 'curve';
      let sub = 'water', q = PH.heatFor('water', 'solid', -20), heat = 0, locked = false, melted = false;
      const hidden = { state: false, temp: false };
      let geo = null, time = 0, trail = [];
      let parts = [], lastPhase = null;
      const side = {};
      /** The coldest this screen goes: absolute zero on States; the curve's start on Heating curve. */
      const floorQ = () => (curveScreen ? 0 : PH.zeroQ(sub));

      function reseed() {
        parts = [];
        for (let i = 0; i < N; i++) parts.push({ u: (i % COLS + 0.5) / COLS, v: 0.95 - Math.floor(i / COLS) * 0.1, vu: Math.random() - 0.5, vv: Math.random() - 0.5, a: Math.random() * 6.3, spin: Math.random() < 0.5 ? -1 : 1 });
      }
      reseed();
      const now = () => PH.stateAt(sub, q);

      // ---------------------------------------------------------------------------------- changing the sample
      function setHeat(v) {
        if (locked) return;
        heat = Math.max(-3, Math.min(3, Math.round(v)));
        if (side.slider) side.slider.set(heat);
      }
      function setQ(v, keepTrail) {
        q = Math.max(floorQ(), Math.min(PH.maxHeat(sub), v));
        if (!keepTrail) trail = [];
        refresh();
      }
      function jump(state) {
        if (locked) return;
        heat = 0; if (side.slider) side.slider.set(0);
        setQ(PH.heatFor(sub, state, PH.middle(sub, state)));
        ctx.sfx('click');
      }
      function setSub(id) {
        if (locked || id === sub) return;
        const st = simple(now().phase);
        sub = id; heat = 0; if (side.slider) side.slider.set(0);
        setQ(PH.heatFor(sub, st, PH.middle(sub, st)));
        if (side.sub) side.sub.set(sub);
      }
      function step(dt) {
        if (!heat || locked) return;
        const max = PH.maxHeat(sub), next = q + (heat / 3) * (max / 30) * dt;
        if (next >= max && heat > 0) { setQ(max, true); setHeat(0); ctx.toast(t('limit.hot')); return; }
        if (next <= floorQ() && heat < 0) { setQ(floorQ(), true); setHeat(0); ctx.toast(t(curveScreen ? 'limit.cold' : 'limit.zero')); ctx.announce(t(curveScreen ? 'limit.cold' : 'limit.zero')); return; }
        q = next;
        if (curveScreen) { trail.push(q); if (trail.length > 600) trail.shift(); }
        refresh();
      }

      // ---------------------------------------------------------------------------------- the layout
      function layout(w, h) {
        const wide = w > 560;
        let area;
        if (curveScreen) area = wide ? { x: 0, y: 0, w: w * 0.44, h } : { x: 0, y: 0, w, h: h * 0.5 };
        else area = { x: 0, y: 0, w, h };
        const thermoW = 54, plateH = 44;
        const bw = Math.max(120, Math.min(460, area.w - thermoW - 36, (area.h - plateH - 40) * 1.15));
        const bh = Math.max(100, Math.min(area.h - plateH - 40, bw * 0.85));
        const box = { x: area.x + (area.w - thermoW - bw) / 2, y: area.y + 16, w: bw, h: bh };
        const thermo = { x: box.x + bw + 30, y: box.y + 24, h: bh - 30 };
        const plate = { x: box.x - 6, y: box.y + bh + 6, w: bw + 12, h: plateH - 10 };
        const graph = curveScreen ? (wide ? { x: w * 0.44 + 50, y: 20, w: w * 0.56 - 70, h: h - 64 } : { x: 54, y: h * 0.5 + 16, w: w - 74, h: h * 0.5 - 56 }) : null;
        const r = Math.max(4, Math.min(16, bw / (COLS * 2.7)));
        return { w, h, box, thermo, plate, graph, r };
      }

      // ---------------------------------------------------------------------------------- the particles
      /** Moves the particles one frame: the first ones solid (in rows from the bottom), then liquid, the last gas. Ice
       *  (water's solid) keeps room between its molecules, so it stands taller than the same water as a liquid. */
      function moveParts(dt) {
        const s = now(), b = geo.box, r = geo.r;
        const nGas = Math.round(s.gas * N), nLiq = Math.round(s.liquid * N), nSol = N - nGas - nLiq;
        const sp = PH.speed(sub, s.T), still = ctx.reduce ? 0 : 1;
        const open = sub === 'water';
        const gap = r * (open ? 2.7 : 2.15), lgap = r * 2.15, latW = COLS * gap, x0 = b.x + (b.w - latW) / 2 + gap / 2;
        const bottom = b.y + b.h - r - 3;
        const solidRows = Math.ceil(nSol / COLS), liqRows = Math.ceil(nLiq / COLS);
        const liqTop = b.y + b.h - (solidRows * gap * (open ? 0.92 : 1) + liqRows * lgap * 1.1) - r * 2;
        parts.forEach((p, i) => {
          let x = b.x + p.u * b.w, y = b.y + p.v * b.h;
          if (i < nSol) {
            // (ice: a honeycomb-like open lattice, the rows offset; others: tight rows)
            const row = Math.floor(i / COLS), sx = x0 + (i % COLS) * gap + (open && row % 2 ? gap * 0.25 : 0), sy = bottom - row * gap * (open ? 0.92 : 1), a = sp * r * 0.35 * still;
            x = Math.min(b.x + b.w - r, sx + Math.sin(time * 40 + i * 1.3) * a); y = sy + Math.cos(time * 37 + i * 2.1) * a;
            p.kind = 'solid';
            p.a = (open ? (row % 2 ? 0.6 : -0.6) - Math.PI / 2 : 0.4) + Math.sin(time * 9 + i) * 0.2 * sp * still;
          } else if (i < nSol + nLiq) {
            const v = sp * b.w * 0.25 * still;
            p.vu += (Math.random() - 0.5) * 0.6; p.vv += (Math.random() - 0.5) * 0.6;
            const m = Math.hypot(p.vu, p.vv) || 1; p.vu /= m; p.vv /= m;
            x += p.vu * v * dt; y += p.vv * v * dt + (still ? 30 * dt : 0);
            if (y < liqTop) { y = liqTop; p.vv = Math.abs(p.vv); }
            p.kind = 'liquid';
            p.a += p.spin * sp * 3 * dt * still;
          } else {
            const v = sp * b.w * 1.1 * still;
            x += p.vu * v * dt; y += p.vv * v * dt;
            if (p.kind !== 'gas') { const a = Math.random() * Math.PI * 2; p.vu = Math.cos(a); p.vv = Math.sin(a); }
            p.kind = 'gas';
            p.a += p.spin * sp * 8 * dt * still;
          }
          if (x < b.x + r) { x = b.x + r; p.vu = Math.abs(p.vu); } if (x > b.x + b.w - r) { x = b.x + b.w - r; p.vu = -Math.abs(p.vu); }
          if (y < b.y + r) { y = b.y + r; p.vv = Math.abs(p.vv); } if (y > bottom) { y = bottom; p.vv = -Math.abs(p.vv); }
          p.u = (x - b.x) / b.w; p.v = (y - b.y) / b.h; p.x = x; p.y = y;
        });
        // liquid particles push out of each other and out of the solid, so the puddle has a level
        for (let k = 0; k < 2; k++) parts.forEach((p, i) => {
          if (p.kind !== 'liquid') return;
          parts.forEach((o, j) => {
            if (i === j || o.kind === 'gas') return;
            const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy) || 0.01, need = r * 2;
            if (d < need) { const push = (need - d) / (o.kind === 'solid' ? 1 : 2); p.x += dx / d * push; p.y += dy / d * push; }
          });
          p.x = Math.max(b.x + r, Math.min(b.x + b.w - r, p.x)); p.y = Math.max(b.y + r, Math.min(bottom, p.y));
          p.u = (p.x - b.x) / b.w; p.v = (p.y - b.y) / b.h;
        });
      }

      // ---------------------------------------------------------------------------------- drawing
      function draw(c, w, h, dt) {
        const run = !tc.paused();
        dt *= tc.rate();
        if (run) { time += dt; step(dt); }
        geo = layout(w, h);
        const P = colors(), s = now();
        c.fillStyle = P.card; c.fillRect(0, 0, w, h);
        if (run || !parts[0].kind) moveParts(run ? dt : 0);
        drawBox(c, P, s);
        drawPlate(c, P);
        drawThermo(c, P, s);
        if (geo.graph) drawGraph(c, P, s);
        if (!run) D.pill(c, geo.box.x + geo.box.w / 2, geo.box.y + geo.box.h - 16, t('say.paused'), P.text, { size: 12 });
      }
      function drawBox(c, P, s) {
        const b = geo.box;
        D.rr(c, b.x - 4, b.y - 4, b.w + 8, b.h + 8, 10);
        c.fillStyle = P.card2; c.fill(); c.lineWidth = 3; c.strokeStyle = P.text; c.stroke();
        parts.forEach(p => particle(D, c, p.x, p.y, geo.r, p.a, SHAPE[sub], COLOR[sub]));
        // the lid: the box is closed
        c.fillStyle = P.text; c.fillRect(b.x - 8, b.y - 8, b.w + 16, 6);
        if (!hidden.state) D.pill(c, b.x + b.w / 2, b.y + 18, t('phase.' + s.phase), s.phase === 'solid' || s.phase === 'melting' ? '#2D5FA8' : s.phase === 'gas' ? '#C0602A' : '#1F7F8C');
      }
      function drawPlate(c, P) {
        const p = geo.plate;
        D.rr(c, p.x, p.y, p.w, p.h, 10);
        c.fillStyle = heat > 0 ? `rgba(224,100,58,${0.35 + heat * 0.2})` : heat < 0 ? `rgba(60,127,201,${0.35 - heat * 0.2})` : P.card2;
        c.fill(); c.lineWidth = 2; c.strokeStyle = P.line; c.stroke();
        const label = heat > 0 ? t('heat.on', { n: heat }) : heat < 0 ? t('heat.cool', { n: -heat }) : t('heat.off');
        D.text(c, label, p.x + 12, p.y + p.h / 2, { color: P.text, size: 13, weight: 800 });
        // the scale's display: the mass, always
        D.text(c, t('scale.mass', { m: PH.MASS }), p.x + p.w - 12, p.y + p.h / 2, { color: P.text, size: 15, weight: 800, align: 'right' });
      }
      function drawThermo(c, P, s) {
        const th = geo.thermo, S = PH.SUBSTANCES[sub], x = th.x, lo = curveScreen ? S.low : PH.ZERO;
        D.rr(c, x - 7, th.y, 14, th.h - 14, 7);
        c.fillStyle = P.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = P.line; c.stroke();
        c.beginPath(); c.arc(x, th.y + th.h - 8, 11, 0, Math.PI * 2); c.fillStyle = '#D9503F'; c.fill();
        if (!hidden.temp) {
          const f = Math.max(0, Math.min(1, (s.T - lo) / (S.high - lo))), top = th.y + th.h - 14 - f * (th.h - 22);
          c.fillStyle = '#D9503F'; c.fillRect(x - 3, top, 6, th.y + th.h - 14 - top);
        }
        D.text(c, hidden.temp ? '?' : temp(s.T), x, th.y - 2, { color: P.text, size: 13, weight: 800, align: 'center', base: 'bottom' });
      }
      function drawGraph(c, P, s) {
        const g = geo.graph, S = PH.SUBSTANCES[sub], max = PH.maxHeat(sub);
        const X = qq => g.x + (qq / max) * g.w, Y = T => g.y + g.h - ((T - S.low) / (S.high - S.low)) * g.h;
        c.save(); c.strokeStyle = P.line; c.lineWidth = 2;
        c.beginPath(); c.moveTo(g.x, g.y); c.lineTo(g.x, g.y + g.h); c.lineTo(g.x + g.w, g.y + g.h); c.stroke();
        // the whole curve, faint; then the part already heated through, bold
        c.setLineDash([5, 5]); c.beginPath();
        PH.curve(sub).forEach(([qq, T], i) => (i ? c.lineTo(X(qq), Y(T)) : c.moveTo(X(qq), Y(T)))); c.stroke(); c.setLineDash([]);
        c.restore();
        if (trail.length > 1) {
          c.save(); c.strokeStyle = COLOR[sub]; c.lineWidth = 4; c.beginPath();
          trail.forEach((qq, i) => { const T = PH.stateAt(sub, qq).T; i ? c.lineTo(X(qq), Y(T)) : c.moveTo(X(qq), Y(T)); }); c.stroke(); c.restore();
        }
        // the temperatures that matter, and the flat parts named (freezing and condensing while it cools)
        const [a, b, cc, d] = PH.marks(sub), cooling = heat < 0;
        [S.low, S.melt, S.boil, S.high].forEach(T => D.text(c, deg(inUnits(T)), g.x - 6, Y(T), { color: P.muted, size: 11, align: 'right' }));
        D.text(c, t(cooling ? 'curve.freeze' : 'curve.melt'), X((a + b) / 2), Y(S.melt) - 10, { color: P.muted, size: 11, align: 'center' });
        D.text(c, t(cooling ? 'curve.condense' : 'curve.boil'), X((cc + d) / 2), Y(S.boil) - 10, { color: P.muted, size: 11, align: 'center' });
        D.text(c, t('axis.energy'), g.x + g.w / 2, g.y + g.h + 18, { color: P.muted, size: 12, align: 'center' });
        D.text(c, '0', g.x, g.y + g.h + 10, { color: P.muted, size: 11, align: 'center' });
        D.text(c, String(Math.round(max * PH.MASS / 1000)), g.x + g.w, g.y + g.h + 10, { color: P.muted, size: 11, align: 'right' });
        c.save(); c.translate(g.x - 40, g.y + g.h / 2); c.rotate(-Math.PI / 2);
        D.text(c, t(units === 'K' ? 'axis.tempK' : 'axis.temp'), 0, 0, { color: P.muted, size: 12, align: 'center' }); c.restore();
        // where the sample is now
        if (!hidden.temp) { c.beginPath(); c.arc(X(q), Y(s.T), 7, 0, Math.PI * 2); c.fillStyle = COLOR[sub]; c.fill(); c.lineWidth = 2; c.strokeStyle = P.text; c.stroke(); }
      }

      // ---------------------------------------------------------------------------------- the keys
      function key(ev) {
        if (ev.key === 'ArrowUp' || ev.key === 'ArrowRight') { ev.preventDefault(); setHeat(heat + 1); refresh(); }
        else if (ev.key === 'ArrowDown' || ev.key === 'ArrowLeft') { ev.preventDefault(); setHeat(heat - 1); refresh(); }
        else if (ev.key === '0' || ev.key === ' ') { ev.preventDefault(); setHeat(0); refresh(); }
      }

      // ---------------------------------------------------------------------------------- the side panel
      let tc = null;
      function build() {
        const ps = ctx.panel(t('panel.substance'));
        side.sub = ctx.seg(ps, { label: t('panel.substance'), value: sub, items: PH.SUBSTANCE_IDS.map(id => ({ id, text: t('sub.' + id) })), change: setSub });
        side.subButtons = [...ps.querySelectorAll('button')];
        side.subButtons.forEach((bt, i) => swatch(bt, PH.SUBSTANCE_IDS[i]));

        const ph = ctx.panel(t('panel.heat'));
        side.slider = ctx.slider(ph, { label: t('ctl.heat'), min: -3, max: 3, step: 1, value: 0,
          format: v => (v > 0 ? t('heat.on', { n: v }) : v < 0 ? t('heat.cool', { n: -v }) : t('heat.off')), change: v => { setHeat(v); refresh(); } });
        side.slider.input.setAttribute('data-k', 'heat');
        const row = el('div', { class: 'row' }); ph.appendChild(row);
        side.off = ctx.button(row, t('ctl.off'), () => { setHeat(0); refresh(); }); side.off.setAttribute('data-k', 'off');

        const pn = ctx.panel(t('panel.now'));
        side.temp = el('p', { class: 'ps-out' });
        side.state = el('p', { class: 'ps-out' });
        side.mass = el('p', { class: 'ps-out' });
        side.vol = el('p', { class: 'ps-out' });
        side.energy = el('p', { class: 'meta', style: 'margin:0' });
        side.about = el('p', { class: 'meta', style: 'margin:0' });
        pn.append(side.temp, side.state, side.mass, side.vol, side.energy, side.about);

        tc = timeControls(ctx, () => { time += 0.1; step(0.1); moveParts(0.1); refresh(); });

        const pu = ctx.panel(t('panel.units'));
        side.units = ctx.seg(pu, { label: t('panel.units'), value: units, items: [{ id: 'C', text: t('units.C') }, { id: 'K', text: t('units.K') }], change: v => { units = v; refresh(); } });

        const pj = ctx.panel(t('panel.jump'));
        const jr = el('div', { class: 'row ps-jump' }); pj.appendChild(jr);
        side.jump = PH.STATES.map(st => { const b = ctx.button(jr, t('phase.' + st), () => jump(st)); b.setAttribute('data-k', 'jump-' + st); return b; });
        ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('side.keys') }));
      }
      function refresh() {
        if (!side.temp) return;
        const s = now();
        if (s.phase === 'liquid') melted = true;
        side.temp.textContent = t('out.temp', { T: hidden.temp ? t('hidden') : temp(s.T) });
        side.state.textContent = hidden.state ? t('out.state', { s: t('hidden') })
          : s.phase === 'melting' ? t('out.melting', { n: Math.round(s.liquid * 100) })
            : s.phase === 'boiling' ? t('out.boiling', { n: Math.round(s.gas * 100) })
              : t('out.state', { s: t('phase.' + s.phase) });
        side.mass.textContent = t('out.mass', { m: PH.MASS });
        const v = PH.volume(sub, s);
        side.vol.textContent = hidden.state ? '' : v == null ? t('out.volumeGas') : t('out.volume', { v: Math.round(v) });
        side.energy.textContent = hidden.temp ? '' : t('out.energy', { e: (q * PH.MASS / 1000).toFixed(1) });
        side.about.textContent = hidden.state ? '' : s.T - PH.ZERO < 0.5 ? t('about.zero') : (s.phase === 'melting' || s.phase === 'boiling') ? t('about.' + s.phase, { T: temp(s.T) }) : t('about.' + s.phase);
        side.slider.input.disabled = locked; side.off.disabled = locked;
        side.jump.forEach(b => { b.disabled = locked; });
        side.subButtons.forEach(b => { b.disabled = locked; });
        if (s.phase !== lastPhase && lastPhase && !hidden.state) ctx.announce(t('say.phase', { s: t('phase.' + s.phase) }));
        lastPhase = s.phase;
        if (ctx.stageEl) ctx.stageEl.canvas.setAttribute('aria-label', t('bench.' + mode) + ' ' + t('sub.' + sub) + '. ' + side.temp.textContent + '. ' + side.state.textContent + '.');
      }

      build();
      ctx.stageEl = ctx.stage({ draw, key, label: t('bench.' + mode) });
      refresh();

      return {
        stop() { ctx.stageEl.stop(); },
        sample: () => ({ sub, q, heat, melted, K: now().T - PH.ZERO, paused: tc.paused(), slow: tc.slow(), volume: PH.volume(sub, now()), ...now() }),
        /** Sets the sample up for a challenge: { sub, state, T, f (melting or boiling), heat, hide, lock }. */
        set(o) {
          if (o.sub) { sub = o.sub; if (side.sub) side.sub.set(sub); reseed(); }
          if (o.state) setQ(PH.heatFor(sub, o.state, o.T != null ? o.T : PH.middle(sub, o.state), o.f));
          Object.assign(hidden, o.hide || {});
          locked = false; heat = 0; side.slider.set(0);
          if (o.heat) setHeat(o.heat);
          locked = !!o.lock;
          melted = false;
          refresh();
        },
        ask: askBox(ctx),
        choose: chooseBox(ctx),
        answers: () => [],
        debug: () => ({ mode, sub, q, heat, locked, paused: tc.paused(), slow: tc.slow(), hidden: { ...hidden }, s: now(), trail: trail.length,
          geo: geo && { box: geo.box, thermo: geo.thermo, plate: geo.plate, graph: geo.graph, r: geo.r },
          parts: parts.map(p => ({ kind: p.kind, x: Math.round(p.x), y: Math.round(p.y) })) }),
      };
    };
  }
  /** An answer box (typed): i.ask([labels]) adds it to the side panel; i.answers() reads it. */
  function askBox(ctx) {
    return function (fields) {
      const el = ctx.el, pnl = el('section', { class: 'panel' }, [el('h3', { text: ctx.t('ask.title') })]);
      const ins = fields.map(f => { const id = 'a-' + Math.random().toString(36).slice(2, 7); const i = el('input', { id, type: 'text', autocomplete: 'off', class: 'ps-ans' }); pnl.appendChild(el('label', { for: id, class: 'ps-field' }, [el('span', { text: f }), i])); return i; });
      ctx.side.insertBefore(pnl, ctx.side.children[1] || null);
      this.answers = () => ins.map(i => i.value.trim());
    };
  }
  /** An answer by buttons: i.choose(label, [{ id, text }]); i.answers() reads [the id picked]. */
  function chooseBox(ctx) {
    return function (label, items) {
      const pnl = ctx.el('section', { class: 'panel ps-choose' }, [ctx.el('h3', { text: ctx.t('ask.title') }), ctx.el('p', { class: 'ps-q', text: label })]);
      let picked = '';
      ctx.seg(pnl, { label, value: '', items, change: id => { picked = id; } });
      ctx.side.insertBefore(pnl, ctx.side.children[1] || null);
      this.answers = () => [picked];
    };
  }

  // ------------------------------------------------------------------------------------------------ Pressure
  // Particles that attract and repel (labkit/models/particles.js) in a box with a lid: heat or cool them (held at a
  // temperature, or insulated so squeezing warms them), push the lid down, pump more in, read the pressure gauge, see
  // the box's point on the phase diagram (from what the particles are doing) and the energy between two of them. Too
  // much pressure blows the lid off and particles escape.
  const ATOM_IDS = ['neon', 'argon', 'oxygen', 'water', 'custom'];
  function mountPressure(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    let sub = 'neon', heat = 0, locked = false, lidLock = false, over = 0, pSmooth = 0, pAt = 0, readAt = 0, warned = false, held = true;
    let customEps = 1;
    const show = { diagram: true, energy: true };
    let b = PA.box({ sub, t: 0.4 * PA.TRIPLE * PA.ATOMS.neon.eps, thermostat: true, h: 17.5 });
    /** The last 2 seconds of readings (8, one every quarter second) and of the box's state, for a steady Check. */
    let hist = [], states = [], shown = { state: 'solid', with: false }, tSm = 0;
    let geo = null, drag = null;
    const side = {};
    const T = () => PA.temperature(b);
    const K = () => PA.kelvin(sub, T());
    const tempK = k => (units === 'K' ? Math.round(k) + ' K' : deg(k - 273.15) + ' °C');
    const atm = () => pSmooth;
    const mean = () => (hist.length >= 8 ? hist.slice(-8).reduce((s, x) => s + x, 0) / 8 : 0);

    function fresh() { hist = []; states = []; over = 0; warned = false; pSmooth = 0; pAt = 0; readAt = 0; PA.pressure(b); }
    /** A new box of this substance at temperature tt (reduced): a solid block on the floor that heats or cools there. */
    function restart(tt, h, n, from) {
      const s = PA.substance(sub, { eps: customEps });
      const lo = 0.02 * s.eps, hi = s.hotK / PA.KU;
      tt = Math.max(lo, Math.min(hi, tt));
      b = PA.box({ sub, eps: customEps, t: from || tt, h: h || 17.5, thermostat: true, n: n || 48 });
      // (from: start as a hot gas, then cool toward tt, so it condenses in front of you)
      if (from) { PA.step(b, 6); b.target = tt; }
      if (!held) b.target = null;
      tSm = tt;
      fresh(); heat = 0; if (side.slider) side.slider.set(0); syncLid(); classify(); refresh();
    }
    function syncLid() { if (side.lid) side.lid.set(Math.round(b.lidTo * 10)); }
    function setHeat(v) { if (locked) return; heat = Math.max(-3, Math.min(3, Math.round(v))); if (side.slider) side.slider.set(heat); refresh(); }
    function lid(h) { if (locked || lidLock || b.open) return; PA.moveLid(b, h); syncLid(); refresh(); }
    function pumpIn() {
      if (locked || b.open) return;
      if (b.n >= b.maxN) { ctx.toast(t('pump.full')); return; }
      let k = 0; for (let i = 0; i < 4; i++) if (PA.pump(b, Math.max(PA.tripleOf(b) * 0.8, T()))) k++;
      if (!k) ctx.toast(t('pump.noRoom')); else { ctx.sfx('click'); hist = []; }
      refresh();
    }
    function jump(st) {
      if (locked) return;
      heat = 0; side.slider.set(0);
      const tt = PA.jumpTo(b, st);
      if (b.target != null) b.target = tt;
      PA.setTemp(b, tt); hist = []; states = [];
      refresh();
    }
    function setSub(id) { if (locked) return; sub = id; side.sub.set(sub); side.custom.hidden = id !== 'custom'; restart(b.target != null ? b.target : T()); }
    function setHeld(v) {
      if (locked) return;
      held = v; b.target = v ? T() : null;
      if (side.held) side.held.checked = v;
      refresh();
    }

    function layout(w, h) {
      const wide = w > 560;
      const area = wide ? { w: w * 0.55, h } : { w, h: h * 0.56 };
      const gaugeR = 28, thermoW = 64, pumpW = 46;
      const bw = Math.max(110, Math.min(420, area.w - thermoW - pumpW - 40, (area.h - 52) / 1.25));
      const scale = bw / b.w, bh = scale * PA.maxLid(b);
      const floor = Math.min(area.h - 12, 40 + bh);
      const box = { x: pumpW + 8 + (area.w - pumpW - 8 - thermoW - bw) / 2, y: floor - bh, w: bw, h: bh, floor, s: scale };
      // the gauge clear of the box's corner, its reading on a line under the dial (never under the needle)
      const gauge = { x: box.x + bw + gaugeR + 12, y: Math.max(gaugeR + 4, box.y + gaugeR + 2), r: gaugeR };
      const thermo = { x: box.x + bw + 24, y: Math.max(gauge.y + gaugeR + 50, floor - bh * 0.6), h: 0 }; thermo.h = floor - 6 - thermo.y;
      // the phase diagram and the energy graph: beside the box (one over the other), or under it on a phone
      let diagram = null, energy = null;
      const both = show.diagram && show.energy;
      if (wide) {
        const x = w * 0.55 + 46, gw = w * 0.45 - 70, top = 24, all = h - 64;
        if (both) { diagram = { x, y: top, w: gw, h: all * 0.58 - 30 }; energy = { x, y: top + all * 0.58 + 10, w: gw, h: all * 0.42 - 10 }; }
        else if (show.diagram) diagram = { x, y: top, w: gw, h: Math.min(all, gw * 0.9) };
        else if (show.energy) energy = { x, y: top, w: gw, h: Math.min(all, gw * 0.7) };
      } else {
        const y = h * 0.56 + 18, gh = h * 0.44 - 62;
        if (both) { diagram = { x: 40, y, w: w / 2 - 56, h: gh }; energy = { x: w / 2 + 34, y, w: w / 2 - 50, h: gh }; }
        else if (show.diagram) diagram = { x: 50, y, w: w - 70, h: gh };
        else if (show.energy) energy = { x: 50, y, w: w - 70, h: gh };
      }
      return { w, h, box, gauge, thermo, diagram, energy };
    }
    const lidY = () => geo.box.floor - b.h * geo.box.s;

    /** One step of the box (dt in seconds): the heater, the lid, the particles, the gauge, the lid's limit. */
    function advance(dt) {
      const rdt = Math.min(dt, 0.05) * 2.5, hot = PA.hottest(b), cold = 0.02 * b.eps;
      if (heat && !locked) {
        if (b.target != null) b.target = Math.max(cold, Math.min(hot, b.target * (1 + heat * 0.12 * rdt) + heat * 0.01 * b.eps * rdt));
      }
      PA.step(b, rdt, b.target == null && heat && !locked ? heat * 0.15 : 0);
      const now = T();
      if (b.target == null && now > hot) PA.setTemp(b, hot);
      if (heat > 0 && (b.target != null ? b.target >= hot : now >= hot * 0.99)) { setHeat(0); ctx.toast(t('limit.hot')); }
      if (heat < 0 && (b.target != null ? b.target <= cold : now <= cold)) { setHeat(0); ctx.toast(t('limit.cold')); }
      if (b.open) { const gone = PA.escape(b, PA.maxLid(b) + 2); if (gone) { hist = []; refresh(); } }
      readAt += dt;
      // the gauge: the push on the side walls and the lid, a reading every quarter second, smoothed over about a second
      if (readAt >= 0.25) {
        const p = PA.pressure(b) * PA.ATM;
        pSmooth = pAt ? pSmooth * 0.8 + p * 0.2 : p; pAt = 1; readAt = 0;
        hist.push(p); if (hist.length > 16) hist.shift();
        classify(); refresh();
      }
      // too much pressure: the gauge turns red first, then (held there) the lid blows off
      if (!b.open && pSmooth > PA.WARN && !warned) { warned = true; ctx.announce(t('gauge.warn')); }
      if (pSmooth < PA.WARN * 0.9) warned = false;
      if (!b.open && pSmooth > PA.BURST) { over += dt; if (over > 0.6) blowOff(); } else over = 0;
    }
    /** What the particles are doing (the most common of the last few looks, so the readout doesn't flicker). */
    function classify() {
      // (the temperature: a held box's setting, else the particles' own, smoothed; a few dozen particles jitter)
      tSm = tSm ? tSm * 0.7 + T() * 0.3 : T();
      const s = PA.stateOf(b, PA.census(b), b.target != null ? b.target : tSm);
      states.push(s); if (states.length > 6) states.shift();
      const count = {}; states.forEach(x => { const k = x.state + (x.with ? '+' : ''); count[k] = (count[k] || 0) + 1; });
      const top = Object.keys(count).sort((a, c) => count[c] - count[a])[0];
      shown = { state: top.replace('+', ''), with: top.endsWith('+') };
    }
    function point() { return PA.diagramPoint(b, shown, atm()); }

    let pad = 0;
    function draw(c, w, h, dt) {
      pad = goalPad(ctx);
      geo = layout(w, h - pad);
      const P = colors();
      if (!tc.paused()) advance(dt * tc.rate());
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      c.save(); c.translate(0, pad);
      drawBench(c, P);
      c.restore();
    }
    function drawBench(c, P) {
      const bx = geo.box, s = bx.s;
      // the box: walls and floor (open at the top, the lid sits on it)
      c.save(); c.lineWidth = 4; c.strokeStyle = P.text; c.beginPath();
      c.moveTo(bx.x - 2, bx.y); c.lineTo(bx.x - 2, bx.floor + 2); c.lineTo(bx.x + bx.w + 2, bx.floor + 2); c.lineTo(bx.x + bx.w + 2, bx.y); c.stroke(); c.restore();
      // the particles (drawn at their own size, so ice's open spacing shows as room between them)
      const r = Math.max(2.5, s * b.sigma * 0.48), col = COLOR[sub] || COLOR.water, shape = SHAPE[sub] || 'atom';
      c.save(); c.beginPath(); c.rect(bx.x - 30, 0, bx.w + 60, bx.floor); c.clip();
      for (let i = 0; i < b.n; i++) particle(D, c, bx.x + b.x[i] * s, bx.floor - b.y[i] * s, r, ctx.reduce ? 0.4 : b.th[i], shape, col);
      c.restore();
      // the lid and its handle
      if (!b.open) {
        const y = lidY();
        c.fillStyle = P.text; c.fillRect(bx.x - 8, y - 6, bx.w + 16, 6);
        D.rr(c, bx.x + bx.w / 2 - 34, y - 26, 68, 20, 8); c.fillStyle = P.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = lidLock ? P.line : P.text; c.stroke();
        D.text(c, lidLock ? '🔒' : '↕', bx.x + bx.w / 2, y - 16, { color: P.text, size: 14, weight: 800, align: 'center' });
      } else {
        D.text(c, t('lid.off'), bx.x + bx.w / 2, bx.y + 14, { color: '#C0392B', size: 14, weight: 800, align: 'center' });
      }
      drawPump(c, P);
      drawGauge(c, P);
      // the thermometer (its top is the heater's hottest)
      const th = geo.thermo, f = Math.min(1, T() / PA.hottest(b));
      D.rr(c, th.x - 7, th.y, 14, th.h - 14, 7); c.fillStyle = P.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = P.line; c.stroke();
      c.beginPath(); c.arc(th.x, th.y + th.h - 8, 11, 0, Math.PI * 2); c.fillStyle = '#D9503F'; c.fill();
      const top = th.y + th.h - 14 - f * (th.h - 22); c.fillRect(th.x - 3, top, 6, th.y + th.h - 14 - top);
      D.text(c, tempK(K()), th.x, th.y - 6, { color: P.text, size: 12, weight: 800, align: 'center', base: 'bottom' });
      if (geo.diagram) drawDiagram(c, P);
      if (geo.energy) drawEnergy(c, P);
      if (drag) D.text(c, t('lid.drag'), bx.x + bx.w / 2, bx.floor + 14, { color: P.muted, size: 12, align: 'center' });
      if (tc.paused()) D.pill(c, bx.x + bx.w / 2, bx.y + 34, t('say.paused'), P.text, { size: 12 });
    }
    /** The pump on the left wall: its spout where particles come in, and bars for how many more fit. */
    function drawPump(c, P) {
      const bx = geo.box, s = bx.s, sy = bx.floor - PA.inlet(b) * s;
      c.fillStyle = P.muted; c.fillRect(bx.x - 20, sy - 5, 18, 10);
      const px = bx.x - 44, ph = Math.min(90, bx.floor - bx.y - 10), py = bx.floor - ph;
      c.fillRect(px + 8, Math.min(sy, py), 6, Math.abs(py - sy) + 4); c.fillRect(px + 8, sy - 5, 18, 10);
      D.rr(c, px - 4, py, 30, ph, 6); c.fillStyle = P.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = P.text; c.stroke();
      const room = (b.maxN - b.n) / b.maxN, bars = 6;
      for (let i = 0; i < bars; i++) {
        const y = py + ph - 8 - (i + 1) * ((ph - 12) / bars);
        c.fillStyle = i < Math.ceil(room * bars - 1e-9) ? '#1F9D63' : P.line;
        c.fillRect(px + 2, y + 2, 18, (ph - 12) / bars - 3);
      }
    }
    function drawGauge(c, P) {
      const g = geo.gauge, p = atm(), warn = !b.open && p > PA.WARN;
      c.beginPath(); c.arc(g.x, g.y, g.r, 0, Math.PI * 2); c.fillStyle = warn ? '#F6C9C3' : P.card2; c.fill(); c.lineWidth = 3; c.strokeStyle = warn ? '#C0392B' : P.text; c.stroke();
      const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, full = PA.BURST * 1.25;
      c.beginPath(); c.arc(g.x, g.y, g.r - 6, a0 + (a1 - a0) * (PA.WARN / full), a1); c.strokeStyle = '#C0392B'; c.lineWidth = 4; c.stroke();
      const ang = a0 + (a1 - a0) * Math.min(1, p / full);
      c.beginPath(); c.moveTo(g.x, g.y); c.lineTo(g.x + Math.cos(ang) * (g.r - 8), g.y + Math.sin(ang) * (g.r - 8)); c.strokeStyle = P.text; c.lineWidth = 3; c.stroke();
      c.beginPath(); c.arc(g.x, g.y, 3.5, 0, Math.PI * 2); c.fillStyle = P.text; c.fill();
      D.text(c, p.toFixed(1) + ' ' + t('gauge.atm'), g.x, g.y + g.r + 14, { color: warn ? '#C0392B' : P.text, size: 13, weight: 800, align: 'center' });
      if (warn) D.pill(c, g.x - g.r - 46, g.y, t('gauge.high'), '#C0392B', { size: 11, ink: '#C0392B' });
    }
    function drawDiagram(c, P) {
      const g = geo.diagram, X = v => g.x + v * g.w, Y = v => g.y + g.h - v * g.h, L = PA.diagramLines(), small = g.w < 200;
      c.save(); c.strokeStyle = P.line; c.lineWidth = 2; c.beginPath(); c.moveTo(g.x, g.y); c.lineTo(g.x, g.y + g.h); c.lineTo(g.x + g.w, g.y + g.h); c.stroke();
      c.strokeStyle = P.text; c.lineWidth = 3;
      ['subl', 'melt', 'boil'].forEach(k => { c.beginPath(); L[k].forEach(([a, bb], i) => (i ? c.lineTo(X(a), Y(bb)) : c.moveTo(X(a), Y(bb)))); c.stroke(); });
      // everyday pressure: where it crosses the lines are the melting and boiling points
      const ev = PA.everyday();
      c.setLineDash([4, 5]); c.strokeStyle = P.muted; c.lineWidth = 1.5; c.beginPath(); c.moveTo(g.x, Y(ev.pp)); c.lineTo(g.x + g.w, Y(ev.pp)); c.stroke(); c.setLineDash([]);
      c.restore();
      [[ev.melt, 'diagram.melts'], [ev.boil, 'diagram.boils']].forEach(([x, k]) => { c.beginPath(); c.arc(X(x), Y(ev.pp), 4, 0, Math.PI * 2); c.fillStyle = P.muted; c.fill(); if (!small) D.text(c, t(k), X(x) + 6, Y(ev.pp) + 10, { color: P.muted, size: 10 }); });
      if (!small) D.text(c, t('diagram.everyday'), g.x + g.w - 2, Y(ev.pp) - 8, { color: P.muted, size: 10, align: 'right' });
      const fs = small ? 11 : 13;
      D.text(c, t('phase.solid'), X(0.13), Y(0.62), { color: P.muted, size: fs, weight: 800, align: 'center' });
      D.text(c, t('phase.liquid'), X(0.52), Y(0.72), { color: P.muted, size: fs, weight: 800, align: 'center' });
      D.text(c, t('phase.gas'), X(0.66), Y(0.18), { color: P.muted, size: fs, weight: 800, align: 'center' });
      if (!small) D.text(c, t('diagram.fluid'), X(0.99), Y(0.93), { color: P.muted, size: 11, weight: 800, align: 'right' });
      D.text(c, t('diagram.triple'), X(PA.DIAGRAM.triple[0]) + 8, Y(PA.DIAGRAM.triple[1]) + 10, { color: P.muted, size: 10 });
      D.text(c, t('diagram.critical'), X(PA.DIAGRAM.critical[0]) - 4, Y(PA.DIAGRAM.critical[1]) - 10, { color: P.muted, size: 10, align: 'right' });
      D.text(c, t('diagram.temp'), g.x + g.w / 2, g.y + g.h + 14, { color: P.muted, size: 12, align: 'center' });
      c.save(); c.translate(g.x - 14, g.y + g.h / 2); c.rotate(-Math.PI / 2); D.text(c, t('diagram.pressure'), 0, 0, { color: P.muted, size: 12, align: 'center' }); c.restore();
      const [tt, pp] = point();
      c.beginPath(); c.arc(X(tt), Y(pp), 7, 0, Math.PI * 2); c.fillStyle = '#D9503F'; c.fill(); c.lineWidth = 2; c.strokeStyle = P.text; c.stroke();
    }
    /** The energy between two of these particles against how far apart they are (fixed axes: argon's size and pull). */
    function drawEnergy(c, P) {
      const g = geo.energy, r0 = 0.6, r1 = 3, u0 = -3.6, u1 = 2;
      const X = r => g.x + ((r - r0) / (r1 - r0)) * g.w, Y = u => g.y + g.h - ((Math.max(u0, Math.min(u1 * 2, u)) - u0) / (u1 - u0)) * g.h;
      c.save(); c.strokeStyle = P.line; c.lineWidth = 2; c.beginPath(); c.moveTo(g.x, g.y); c.lineTo(g.x, g.y + g.h); c.lineTo(g.x + g.w, g.y + g.h); c.stroke();
      c.setLineDash([4, 6]); c.beginPath(); c.moveTo(g.x, Y(0)); c.lineTo(g.x + g.w, Y(0)); c.stroke(); c.setLineDash([]);
      c.beginPath(); c.rect(g.x, g.y, g.w, g.h); c.clip();
      const sg = PA.size(b);
      c.strokeStyle = COLOR[sub] || P.text; c.lineWidth = 3; c.beginPath();
      for (let i = 0; i <= 80; i++) { const r = r0 + ((r1 - r0) * i) / 80; const u = PA.potential(r, sg, b.eps); i ? c.lineTo(X(r), Y(u)) : c.moveTo(X(r), Y(u)); }
      c.stroke(); c.restore();
      D.text(c, t('graph.wellDepth', { e: Math.round(b.eps * 120) }), Math.min(g.x + g.w - 4, X(PA.rest(sg)) + 8), Math.min(g.y + g.h - 8, Y(-b.eps) + 12), { color: P.muted, size: 10, align: g.w < 200 ? 'right' : 'left' });
      D.text(c, t('graph.short'), g.x + g.w / 2, g.y + g.h + 14, { color: P.muted, size: 11, align: 'center' });
      c.save(); c.translate(g.x - 12, g.y + g.h / 2); c.rotate(-Math.PI / 2); D.text(c, t('graph.energy'), 0, 0, { color: P.muted, size: 11, align: 'center' }); c.restore();
    }
    function blowOff() {
      PA.blow(b); over = 0; heat = 0; side.slider.set(0); hist = [];
      ctx.sfx('hit'); ctx.toast(t('lid.blew')); ctx.announce(t('lid.blew'));
      refresh();
    }
    /** The lid goes back on at the top; the particles still in the box stay, at their temperature. */
    function putLidBack() { if (locked || !b.open) return; PA.closeLid(b); fresh(); syncLid(); refresh(); ctx.announce(t('lid.back', { n: b.n })); }

    // the pointer: drag the lid's handle up or down
    function down(x, y) {
      y -= pad;
      if (!geo || locked || lidLock || b.open) return;
      const ly = lidY();
      if (Math.abs(y - (ly - 14)) < 24 && x > geo.box.x - 10 && x < geo.box.x + geo.box.w + 10) drag = { y0: y, h0: b.lidTo };
    }
    function move(x, y) { if (drag) lid(drag.h0 + (drag.y0 - (y - pad)) / geo.box.s); }
    function up() { drag = null; }
    function key(ev) {
      if (ev.key === 'ArrowUp' || ev.key === 'ArrowRight') { ev.preventDefault(); setHeat(heat + 1); }
      else if (ev.key === 'ArrowDown' || ev.key === 'ArrowLeft') { ev.preventDefault(); setHeat(heat - 1); }
      else if (ev.key === '0' || ev.key === ' ') { ev.preventDefault(); setHeat(0); }
      else if (ev.key === '[') { ev.preventDefault(); lid(b.lidTo - 0.5); }
      else if (ev.key === ']') { ev.preventDefault(); lid(b.lidTo + 0.5); }
      else if (ev.key.toLowerCase() === 'p') { ev.preventDefault(); pumpIn(); }
    }

    let tc = null;
    function build() {
      const ps = ctx.panel(t('panel.substance'));
      side.sub = ctx.seg(ps, { label: t('panel.substance'), value: sub, items: ATOM_IDS.map(id => ({ id, text: t('sub.' + id) })), change: setSub });
      side.subButtons = [...ps.querySelectorAll('button')];
      side.subButtons.forEach((bt, i) => swatch(bt, ATOM_IDS[i]));
      side.custom = el('div'); ps.appendChild(side.custom); side.custom.hidden = true;
      side.attract = ctx.slider(side.custom, { label: t('ctl.strength'), min: 30, max: 400, step: 5, value: 120, format: x => t('strength.k', { n: x }), change: x => { customEps = x / 120; restart(b.target != null ? b.target : T()); } });
      side.attract.input.setAttribute('data-k', 'attract');
      const ph = ctx.panel(t('panel.heat'));
      side.slider = ctx.slider(ph, { label: t('ctl.heat'), min: -3, max: 3, step: 1, value: 0,
        format: v => (v > 0 ? t('heat.on', { n: v }) : v < 0 ? t('heat.cool', { n: -v }) : t('heat.off')), change: v => setHeat(v) });
      side.slider.input.setAttribute('data-k', 'heat');
      side.held = ctx.check(ph, t('ctl.held'), held, v => setHeld(v)); side.held.setAttribute('data-k', 'held');
      side.heldNote = el('p', { class: 'meta', style: 'margin:0' }); ph.appendChild(side.heldNote);
      const pl = ctx.panel(t('panel.lid'));
      side.lid = ctx.slider(pl, { label: t('ctl.lid'), min: 30, max: Math.round(PA.maxLid(b) * 10), step: 1, value: Math.round(b.h * 10), format: v => t('lid.height', { n: Math.round((v / (PA.maxLid(b) * 10)) * 100) }), change: v => lid(v / 10) });
      side.lid.input.setAttribute('data-k', 'lid');
      const lr = el('div', { class: 'row' }); pl.appendChild(lr);
      side.pump = ctx.button(lr, t('ctl.pump'), pumpIn); side.pump.setAttribute('data-k', 'pump');
      side.back = ctx.button(lr, t('ctl.lidBack'), putLidBack); side.back.setAttribute('data-k', 'lid-back');
      side.room = el('p', { class: 'meta', style: 'margin:0' }); pl.appendChild(side.room);
      const pn = ctx.panel(t('panel.now'));
      side.temp = el('p', { class: 'ps-out' }); side.press = el('p', { class: 'ps-out' }); side.count = el('p', { class: 'ps-out' });
      side.where = el('p', { class: 'meta', style: 'margin:0' });
      pn.append(side.temp, side.press, side.count, side.where);
      tc = timeControls(ctx, () => { advance(0.1); refresh(); });
      const pd = ctx.panel(t('panel.show'));
      ctx.check(pd, t('ctl.diagram'), show.diagram, v => { show.diagram = v; }).setAttribute('data-k', 'show-diagram');
      ctx.check(pd, t('ctl.energy'), show.energy, v => { show.energy = v; }).setAttribute('data-k', 'show-energy');
      const pu = ctx.panel(t('panel.units'));
      ctx.seg(pu, { label: t('panel.units'), value: units, items: [{ id: 'C', text: t('units.C') }, { id: 'K', text: t('units.K') }], change: v => { units = v; refresh(); } });
      const pj = ctx.panel(t('panel.jump'));
      const jr = el('div', { class: 'row ps-jump' }); pj.appendChild(jr);
      side.jump = PH.STATES.map(st => { const bt = ctx.button(jr, t('phase.' + st), () => jump(st)); bt.setAttribute('data-k', 'jump-' + st); return bt; });
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('side.keysPressure') }));
    }
    function whereText() {
      if (b.open) return t('lid.blew');
      const s = shown.state;
      if (s === 'fluid') return t('region.fluid');
      if (shown.with && s === 'liquid') return t('region.liquidGas');
      if (shown.with && s === 'solid') return t('region.solidGas');
      return t('out.region', { s: t('phase.' + s) });
    }
    function refresh() {
      if (!side.temp) return;
      side.temp.textContent = t('out.temp', { T: tempK(K()) });
      side.press.textContent = t('out.pressure', { p: atm().toFixed(1) });
      side.count.textContent = t('out.atoms', { n: b.n });
      side.where.textContent = whereText();
      side.room.textContent = t('out.room', { n: b.maxN - b.n });
      side.heldNote.textContent = t(held ? 'note.held' : 'note.insulated');
      side.slider.input.disabled = locked; side.lid.input.disabled = locked || lidLock || b.open; side.pump.disabled = locked || b.open; side.back.hidden = !b.open;
      side.held.disabled = locked;
      side.jump.forEach(x => { x.disabled = locked; }); side.subButtons.forEach(x => { x.disabled = locked; });
      if (ctx.stageEl) ctx.stageEl.canvas.setAttribute('aria-label', t('bench.pressure') + ' ' + side.temp.textContent + '. ' + side.press.textContent + '. ' + side.count.textContent + '. ' + side.where.textContent);
    }
    build();
    ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.pressure') });
    classify(); refresh();
    return {
      stop() { ctx.stageEl.stop(); },
      sample: () => ({ sub, heat, held, slow: tc.slow(), lidOff: b.open, n: b.n, h: b.h, lidTo: b.lidTo, w: b.w, target: b.target, T: T(), K: K(), atm: atm(), mean: mean(), readings: hist.length,
        state: shown.state, with: shown.with, states: states.map(s => s.state + (s.with ? '+' : '')), region: PA.region(...point()), point: point(), paused: tc.paused(), slow: tc.slow(), eps: b.eps }),
      /** Sets the box up for a challenge: { sub, k (kelvin) or t (reduced), h (the lid), held, heat, lidLock, lock }. */
      set(o) {
        locked = false;
        if (o.sub) { sub = o.sub; side.sub.set(sub); side.custom.hidden = sub !== 'custom'; }
        if (o.held != null) { held = o.held; side.held.checked = held; }
        if (o.k != null || o.t != null || o.sub) restart(o.k != null ? PA.reduced(sub, o.k) : o.t != null ? o.t : b.target != null ? b.target : T(), o.h, o.n, o.from);
        else if (o.h != null) { b.h = b.lidTo = o.h; syncLid(); }
        if (o.heat != null) setHeat(o.heat);
        lidLock = !!o.lidLock;
        locked = !!o.lock; refresh();
      },
      lidAt: () => ({ x: geo.box.x + geo.box.w / 2, y: lidY() - 14 + pad }),
      ask: askBox(ctx), choose: chooseBox(ctx), answers: () => [],
      debug: () => ({ mode: 'pressure', sub, heat, lidOff: b.open, n: b.n, h: b.h, T: T(), atm: atm(), locked, show: { ...show }, geo: geo && { box: geo.box, gauge: geo.gauge, thermo: geo.thermo, diagram: geo.diagram, energy: geo.energy } }),
    };
  }

  // ------------------------------------------------------------------------------------------------ Forces
  // Two particles and the energy between them: drag the free one closer or farther (or the dot on the graph) and let
  // go; they attract when a little apart and repel when too close, and rest at the bottom of the energy well. Real
  // atoms (neon, argon, oxygen) in any pair, or a custom one whose size and pull you set (sliders, or the handles on
  // the curve). The graph's axes stay put (picometres and kelvin), so a bigger or stronger atom visibly changes the well.
  const PAIR = { neon: { sigma: 275, eps: 35.6 }, argon: { sigma: 340, eps: 120 }, oxygen: { sigma: 343, eps: 113 } };
  const PAIR_IDS = ['neon', 'argon', 'oxygen', 'custom'];
  /** The graph's axes at each zoom: distance (pm) and energy (in kelvin, × k). */
  const ZOOM = [{ r0: 150, r1: 1300, u0: -320, u1: 220 }, { r0: 200, r1: 800, u0: -160, u1: 110 }, { r0: 250, r1: 560, u0: -80, u1: 55 }];
  function mountForces(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    let pa = 'neon', pb = 'neon', custom = { sigma: 340, eps: 120 }, show = 'total', locked = false, zoom = 0, settle = false;
    let r = 0, v = 0, held = null, geo = null, recent = [];
    const side = {};
    const atomOf = id => (id === 'custom' ? custom : PAIR[id]);
    const pair = () => PA.mix(atomOf(pa), atomOf(pb));
    const F = rr => { const p = pair(); return PA.force(rr, p.sigma, p.eps); };      // K/pm along r (positive: apart)
    const U = rr => { const p = pair(); return PA.potential(rr, p.sigma, p.eps); };  // K (× k)
    const rMin = () => pair().sigma * 0.85, rMax = () => ZOOM[0].r1 - 20;
    const restAt = () => PA.rest(pair().sigma);
    const KE = () => 25 * v * v;      // (a mass of 50 in these units: v changes by F × 0.02 per unit time)

    function home() { r = restAt() * 1.42; v = 0; recent = []; }
    function setAtom(which, id) {
      if (locked) return;
      if (which === 'a') pa = id; else pb = id;
      syncCustom(); home(); refresh();
    }
    function syncCustom() {
      const on = pa === 'custom' || pb === 'custom';
      side.custom.hidden = !on;
      side.size.set(Math.round(custom.sigma)); side.strength.set(Math.round(custom.eps));
    }
    function layout(w, h) {
      const top = { x: 30, y: 20, w: w - 60, h: Math.min(150, h * 0.3) };
      const graph = { x: 70, y: top.y + top.h + 30, w: w - 100, h: h - top.h - 90 };
      const px = Math.min(top.w / (ZOOM[0].r1 + 120), (top.h * 0.7) / 450);
      return { w, h, top, graph, px, x0: top.x + 450 * 0.5 * px + 4, cy: top.y + top.h / 2 };
    }
    function axes() {
      const g = geo.graph, z = ZOOM[zoom];
      const X = rr => g.x + ((rr - z.r0) / (z.r1 - z.r0)) * g.w, Y = u => g.y + g.h - ((u - z.u0) / (z.u1 - z.u0)) * g.h;
      const R = x => z.r0 + ((x - g.x) / g.w) * (z.r1 - z.r0), E = y => z.u0 + ((g.y + g.h - y) / g.h) * (z.u1 - z.u0);
      return { X, Y, R, E, z };
    }
    /** Moves the free atom on by dt seconds (velocity Verlet, small steps); it bounces off the far edge. */
    function advance(dt) {
      if (held) return;
      const steps = 20, hh = Math.min(dt, 0.05) * 400 / steps;
      for (let i = 0; i < steps; i++) {
        v += 0.5 * hh * F(r) * 0.02; r += hh * v; v += 0.5 * hh * F(r) * 0.02;
        if (settle) v *= 1 - 0.004 * hh;
        if (r < rMin()) { r = rMin(); v = Math.abs(v); } if (r > rMax()) { r = rMax(); v = -Math.abs(v); }
      }
    }
    let pad = 0;
    function draw(c, w, h, dt) {
      pad = goalPad(ctx);
      geo = layout(w, h - pad);
      const P = colors();
      if (!tc.paused() && !ctx.reduce) advance(dt * tc.rate());
      recent.push({ r, held: !!held }); if (recent.length > 60) recent.shift();
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      c.save(); c.translate(0, pad);
      drawBench(c, P, w);
      c.restore();
      if (Math.abs(v) > 0.001 || held) refresh();
    }
    function drawBench(c, P, w) {
      const A = atomOf(pa), B = atomOf(pb), ax = geo.x0, bx = geo.x0 + r * geo.px;
      const ra = A.sigma * 0.5 * geo.px, rb = B.sigma * 0.5 * geo.px;
      const shape = id => (id === 'oxygen' ? 'pair' : 'atom');
      particle(D, c, ax, geo.cy, ra, 0, shape(pa), COLOR[pa]);
      particle(D, c, bx, geo.cy, rb, 0, shape(pb), COLOR[pb]);
      if (held === 'atom') { c.beginPath(); c.arc(bx, geo.cy, rb + 4, 0, Math.PI * 2); c.lineWidth = 3; c.strokeStyle = P.text; c.stroke(); }
      // a pin on the fixed atom
      D.text(c, '📌', ax, geo.cy - ra - 8, { size: 14, align: 'center' });
      // the forces on the moving atom, in real units (the same scale for every pair)
      const f = F(r), scale = 160;
      const arrow = (val, color, dy, label) => { const len = Math.max(-150, Math.min(150, val * scale)); if (Math.abs(len) < 3) return; Lab.draw.arrow(c, bx, geo.cy + dy, bx + len, geo.cy + dy, color, 5); D.text(c, label, bx + len / 2, geo.cy + dy - 12, { color, size: 11, weight: 800, align: 'center' }); };
      if (show === 'total') arrow(f, '#1F7F8C', rb + 18, t('force.total'));
      if (show === 'parts') { const p = pair(), pr = PA.parts(r, p.sigma, p.eps); arrow(pr.repel, '#C0602A', rb + 20, t('force.repel')); arrow(pr.attract, '#2D5FA8', rb + 50, t('force.attract')); }
      drawGraph(c, P);
      if (tc.paused()) D.pill(c, w / 2, geo.top.y + 8, t('say.paused'), P.text, { size: 12 });
    }
    function drawGraph(c, P) {
      const g = geo.graph, { X, Y, z } = axes(), p = pair(), col = COLOR[pb] || '#7B4FC9';
      c.save(); c.strokeStyle = P.line; c.lineWidth = 2; c.beginPath(); c.moveTo(g.x, g.y); c.lineTo(g.x, g.y + g.h); c.lineTo(g.x + g.w, g.y + g.h); c.stroke();
      c.setLineDash([4, 6]); c.beginPath(); c.moveTo(g.x, Y(0)); c.lineTo(g.x + g.w, Y(0)); c.stroke(); c.setLineDash([]);
      // tick labels: the axes stay put, so a deeper or wider well is plain to see
      c.restore();
      for (let k = 0; k <= 4; k++) { const rr = z.r0 + ((z.r1 - z.r0) * k) / 4; D.text(c, String(Math.round(rr)), X(rr), g.y + g.h + 10, { color: P.muted, size: 10, align: 'center' }); }
      for (const u of [z.u0, 0, z.u1]) D.text(c, u > 0 ? '+' + Math.round(u) : u < 0 ? MINUS + Math.round(-u) : '0', g.x - 6, Y(u), { color: P.muted, size: 10, align: 'right' });
      c.save(); c.beginPath(); c.rect(g.x, g.y, g.w, g.h); c.clip();
      c.strokeStyle = P.text; c.lineWidth = 3; c.beginPath();
      let started = false;
      for (let i = 0; i <= 160; i++) { const rr = z.r0 + ((z.r1 - z.r0) * i) / 160; if (rr < p.sigma * 0.8) continue; const y = Y(Math.min(z.u1 * 3, U(rr))); started ? c.lineTo(X(rr), y) : c.moveTo(X(rr), y); started = true; }
      c.stroke();
      // the total energy (motion + position): the atom turns back where it meets the curve
      if (!held && Math.abs(v) > 0.001) { const e = U(r) + KE(); c.setLineDash([6, 5]); c.strokeStyle = '#C0602A'; c.lineWidth = 2; c.beginPath(); c.moveTo(g.x, Y(e)); c.lineTo(g.x + g.w, Y(e)); c.stroke(); c.setLineDash([]); D.text(c, t('graph.total'), g.x + g.w - 4, Y(e) - 8, { color: '#C0602A', size: 10, align: 'right' }); }
      // force is the slope: the tangent at the dot
      const slope = -F(r), dx = 26, dr = dx / (g.w / (z.r1 - z.r0));
      c.strokeStyle = '#1F7F8C'; c.lineWidth = 2; c.beginPath(); c.moveTo(X(r) - dx, Y(U(r) - slope * dr)); c.lineTo(X(r) + dx, Y(U(r) + slope * dr)); c.stroke();
      c.restore();
      // σ (where the energy is zero) and the well's depth ε, marked; handles to drag on a custom pair
      const editable = pa === 'custom' || pb === 'custom';
      const sx = X(p.sigma), wx = X(PA.rest(p.sigma)), wy = Y(-p.eps);
      c.beginPath(); c.arc(sx, Y(0), editable ? 8 : 5, 0, Math.PI * 2); c.fillStyle = editable ? '#E8A33D' : P.muted; c.fill(); if (editable) { c.lineWidth = 2; c.strokeStyle = P.text; c.stroke(); }
      D.text(c, t('graph.sigma', { n: Math.round(p.sigma) }), sx, Y(0) - 14, { color: P.muted, size: 11, align: 'center' });
      c.beginPath(); c.arc(wx, wy, editable ? 8 : 5, 0, Math.PI * 2); c.fillStyle = editable ? '#E8A33D' : P.muted; c.fill(); if (editable) { c.lineWidth = 2; c.strokeStyle = P.text; c.stroke(); }
      D.text(c, t('graph.well', { e: Math.round(p.eps) }), wx + 12, Math.min(g.y + g.h - 8, wy + 14), { color: P.muted, size: 11 });
      D.text(c, t('graph.distance'), g.x + g.w / 2, g.y + g.h + 26, { color: P.muted, size: 12, align: 'center' });
      c.save(); c.translate(g.x - 40, g.y + g.h / 2); c.rotate(-Math.PI / 2); D.text(c, t('graph.energyK'), 0, 0, { color: P.muted, size: 12, align: 'center' }); c.restore();
      c.beginPath(); c.arc(X(r), Y(Math.min(z.u1, U(r))), 7, 0, Math.PI * 2); c.fillStyle = col; c.fill(); c.lineWidth = 2; c.strokeStyle = P.text; c.stroke();
    }
    /** Sets the pair's size and depth from the graph's handles: the custom atom takes what makes the pair right. */
    function setPair(sigma, eps) {
      const other = pa === 'custom' && pb === 'custom' ? null : atomOf(pa === 'custom' ? pb : pa);
      const cs = other ? 2 * sigma - other.sigma : sigma, ce = other ? (eps * eps) / other.eps : eps;
      custom = { sigma: Math.max(200, Math.min(450, cs)), eps: Math.max(20, Math.min(300, ce)) };
      syncCustom(); r = Math.max(rMin(), r); v = 0; refresh();
    }
    const near = (x, y) => geo && Math.hypot(x - (geo.x0 + r * geo.px), y - geo.cy) < atomOf(pb).sigma * 0.5 * geo.px + 14;
    function down(x, y) {
      y -= pad;
      if (locked || !geo) return;
      const { X, Y } = axes(), p = pair(), editable = pa === 'custom' || pb === 'custom';
      if (near(x, y)) held = 'atom';
      else if (editable && Math.hypot(x - X(p.sigma), y - Y(0)) < 16) held = 'sigma';
      else if (editable && Math.hypot(x - X(PA.rest(p.sigma)), y - Y(-p.eps)) < 16) held = 'eps';
      else if (Math.hypot(x - X(r), y - Y(Math.min(ZOOM[zoom].u1, U(r)))) < 18) held = 'dot';
      if (held) { v = 0; move(x, y + pad); }
    }
    function move(x, y) {
      if (!held) return;
      y -= pad;
      const { R, E } = axes(), p = pair();
      if (held === 'atom') r = Math.max(rMin(), Math.min(rMax(), (x - geo.x0) / geo.px));
      else if (held === 'dot') r = Math.max(rMin(), Math.min(rMax(), R(x)));
      else if (held === 'sigma') setPair(R(x), p.eps);
      else if (held === 'eps') setPair(p.sigma, -E(y));
      v = 0;
    }
    function up() {
      if (!held) return;
      const was = held; held = null; v = 0;
      // with reduced motion the atom doesn't swing: it goes straight to where the pull and push balance
      if (ctx.reduce && (was === 'atom' || was === 'dot')) { const k = pullOf(); r = restAt(); if (k !== 'rest') ctx.announce(t('say.toRest')); }
      refresh();
    }
    function key(ev) {
      if (locked) return;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') { ev.preventDefault(); r = Math.max(rMin(), Math.min(rMax(), r + (ev.key === 'ArrowRight' ? 10 : -10) / (zoom + 1))); v = 0; refresh(); }
    }
    let tc = null;
    function build() {
      const ps = ctx.panel(t('panel.atoms'));
      ps.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('ctl.pinned') }));
      side.a = ctx.seg(ps, { label: t('ctl.pinned'), value: pa, items: PAIR_IDS.map(id => ({ id, text: t('sym.' + id) })), change: id => setAtom('a', id) });
      ps.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('ctl.free') }));
      side.b = ctx.seg(ps, { label: t('ctl.free'), value: pb, items: PAIR_IDS.map(id => ({ id, text: t('sym.' + id) })), change: id => setAtom('b', id) });
      side.segButtons = [...ps.querySelectorAll('button')];
      side.segButtons.forEach((bt, i) => swatch(bt, PAIR_IDS[i % PAIR_IDS.length], 'atom'));
      side.custom = el('div'); ps.appendChild(side.custom);
      side.size = ctx.slider(side.custom, { label: t('ctl.size'), min: 200, max: 450, step: 5, value: custom.sigma, format: x => t('size.pm', { n: x }), change: x => { custom.sigma = x; v = 0; r = Math.max(rMin(), Math.min(rMax(), r)); refresh(); } });
      side.strength = ctx.slider(side.custom, { label: t('ctl.strength'), min: 20, max: 300, step: 1, value: custom.eps, format: x => t('strength.k', { n: x }), change: x => { custom.eps = x; v = 0; refresh(); } });
      side.size.input.setAttribute('data-k', 'size'); side.strength.input.setAttribute('data-k', 'strength');
      side.custom.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('note.handles') }));
      const pf = ctx.panel(t('panel.forces'));
      ctx.seg(pf, { label: t('panel.forces'), value: show, items: [{ id: 'none', text: t('forces.none') }, { id: 'total', text: t('forces.total') }, { id: 'parts', text: t('forces.parts') }], change: x => { show = x; } });
      const pn = ctx.panel(t('panel.pair'));
      side.dist = el('p', { class: 'ps-out' }); side.pull = el('p', { class: 'ps-out' }); side.depth = el('p', { class: 'meta', style: 'margin:0' }); side.note = el('p', { class: 'meta', style: 'margin:0' });
      pn.append(side.dist, side.pull, side.depth, side.note);
      const row = el('div', { class: 'row' }); pn.appendChild(row);
      side.ret = ctx.button(row, t('ctl.return'), () => { if (locked) return; home(); refresh(); }); side.ret.setAttribute('data-k', 'return');
      side.settle = ctx.check(pn, t('ctl.settle'), settle, x => { settle = x; }); side.settle.setAttribute('data-k', 'settle');
      const pg = ctx.panel(t('panel.graph'));
      const zr = el('div', { class: 'row' }); pg.appendChild(zr);
      side.zin = ctx.button(zr, t('ctl.zoomIn'), () => { zoom = Math.min(ZOOM.length - 1, zoom + 1); refresh(); }); side.zin.setAttribute('data-k', 'zoom-in');
      side.zout = ctx.button(zr, t('ctl.zoomOut'), () => { zoom = Math.max(0, zoom - 1); refresh(); }); side.zout.setAttribute('data-k', 'zoom-out');
      pg.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('note.boil') }));
      tc = timeControls(ctx, () => { advance(0.05); refresh(); });
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('side.keysForces') }));
    }
    function pullOf() { const f = F(r), p = pair(); return Math.abs(f) < (p.eps / p.sigma) * 0.05 ? 'rest' : f > 0 ? 'apart' : 'together'; }
    function refresh() {
      if (!side.dist) return;
      const k = pullOf(), p = pair();
      side.dist.textContent = t('out.distance', { d: Math.round(r) });
      side.pull.textContent = t('pull.' + k);
      side.depth.textContent = t('out.depth', { e: Math.round(p.eps), s: Math.round(PA.rest(p.sigma)) });
      side.note.textContent = t('note.' + k);
      side.ret.disabled = locked; side.segButtons.forEach(x => { x.disabled = locked; });
      side.zin.disabled = zoom >= ZOOM.length - 1; side.zout.disabled = zoom <= 0;
      if (ctx.stageEl) ctx.stageEl.canvas.setAttribute('aria-label', t('bench.forces') + ' ' + side.dist.textContent + '. ' + side.pull.textContent + '. ' + side.depth.textContent);
    }
    build();
    home(); syncCustom();
    ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.forces') });
    refresh();
    return {
      stop() { ctx.stageEl.stop(); },
      sample: () => ({ a: pa, b: pb, sigma: pair().sigma, eps: pair().eps, custom: { ...custom }, r, v, rest: restAt(), held: !!held, show, zoom, settle, paused: tc.paused(), slow: tc.slow(),
        /** the last second or so of the atom's place (one per frame), for a Check that never hangs on one frame */
        recent: recent.slice(-30).map(x => x.r), heldLately: recent.slice(-30).some(x => x.held) }),
      /** Sets the pair up: { a, b, sub (both), r, custom: { sigma, eps }, settle, lock }. */
      set(o) {
        locked = false;
        if (o.sub) { pa = pb = o.sub; }
        if (o.a) pa = o.a;
        if (o.b) pb = o.b;
        if (o.custom) custom = { ...o.custom };
        if (o.settle != null) { settle = o.settle; side.settle.checked = settle; }
        side.a.set(pa); side.b.set(pb); syncCustom(); home();
        if (o.r != null) { r = o.r; v = 0; }
        locked = !!o.lock; refresh();
      },
      atomAt: () => ({ x: geo.x0 + r * geo.px, y: geo.cy + pad, px: geo.px, x0: geo.x0 }),
      graphAt: () => { const { X, Y } = axes(), p = pair(); return { dot: { x: X(r), y: Y(Math.min(ZOOM[zoom].u1, U(r))) + pad }, sigma: { x: X(p.sigma), y: Y(0) + pad }, eps: { x: X(PA.rest(p.sigma)), y: Y(-p.eps) + pad }, rest: { x: X(PA.rest(p.sigma)) } }; },
      debug: () => ({ mode: 'forces', a: pa, b: pb, sigma: pair().sigma, eps: pair().eps, r, v, show, zoom, held, geo: geo && { top: geo.top, graph: geo.graph, px: geo.px, x0: geo.x0, cy: geo.cy } }),
    };
  }

  // ------------------------------------------------------------------------------------------------ challenges
  /** A number typed in a box: "-183", "−183" or "0"; null if it isn't one. */
  const num = s => { const v = String(s || '').replace(MINUS, '-').replace(/\s|°C?/g, ''); return /^-?\d+(\.\d+)?$/.test(v) ? +v : null; };
  /** Checks the sample is all of one state (and the right substance). */
  function all(ctx, i, id, sub, state, ok) {
    const s = i.sample();
    if (s.sub !== sub) return { ok: false, text: ctx.t('check.substance', { name: ctx.t('sub.' + sub) }) };
    if (s.phase === state) return ok ? ok(s) : { ok: true, text: ctx.t('ok.' + id) };
    if (state === 'liquid') {
      const cooling = id === 'oxygen' || id === 'condense';
      if (s.phase === 'solid') return { ok: false, text: ctx.t(cooling ? 'check.tooCold' : 'check.solid') };
      if (s.phase === 'melting') return { ok: false, text: ctx.t(cooling ? 'check.tooCold' : 'check.melting') };
      return { ok: false, text: ctx.t(id === 'melt' ? 'check.tooHot' : 'check.notLiquid') };
    }
    if (state === 'gas') return { ok: false, text: ctx.t(s.phase === 'boiling' ? 'check.boiling' : 'check.notGas') };
    return { ok: false, text: ctx.t('check.notLiquid') };
  }
  /** Three answer buttons for a state. */
  const STATE_ITEMS = ctx => PH.STATES.map(id => ({ id, text: ctx.t('phase.' + id) }));
  const LEVELS = [
    { id: 'melt', screen: 'states', setup: (ctx, i) => i.set({ sub: 'water', state: 'solid', T: -20 }), check: (ctx, i) => all(ctx, i, 'melt', 'water', 'liquid') },
    { id: 'boil', screen: 'states', setup: (ctx, i) => i.set({ sub: 'water', state: 'liquid', T: 60 }), check: (ctx, i) => all(ctx, i, 'boil', 'water', 'gas') },
    { id: 'meltTemp', screen: 'curve',
      setup: (ctx, i) => { i.set({ sub: 'water', state: 'solid', T: -30 }); i.ask([ctx.t('ask.temp')]); },
      check: (ctx, i) => { const a = num(i.answers()[0]); if (a == null) return { ok: false, text: ctx.t('check.answer') }; return a === 0 ? { ok: true, text: ctx.t('ok.meltTemp') } : { ok: false, text: ctx.t('check.meltTemp') }; } },
    { id: 'mass', screen: 'states',
      setup: (ctx, i) => { i.set({ sub: 'water', state: 'solid', T: -20 }); i.ask([ctx.t('ask.mass')]); },
      check: (ctx, i) => {
        const s = i.sample();
        if (s.phase !== 'gas') return { ok: false, text: ctx.t(s.phase === 'boiling' ? 'check.boiling' : 'check.notGas') };
        const a = num(i.answers()[0]);
        if (a == null) return { ok: false, text: ctx.t('check.answer') };
        return a === PH.MASS ? { ok: true, text: ctx.t('ok.mass') } : { ok: false, text: ctx.t('check.mass') };
      } },
    { id: 'oxygen', screen: 'states', setup: (ctx, i) => i.set({ sub: 'oxygen', state: 'gas', T: -160 }), check: (ctx, i) => all(ctx, i, 'oxygen', 'oxygen', 'liquid') },
    { id: 'boilPoint', screen: 'curve',
      setup: (ctx, i) => { i.set({ sub: 'oxygen', state: 'liquid', T: -200 }); i.ask([ctx.t('ask.temp')]); },
      check: (ctx, i) => { const a = num(i.answers()[0]); if (a == null) return { ok: false, text: ctx.t('check.answer') }; return Math.abs(a - PH.SUBSTANCES.oxygen.boil) <= 2 ? { ok: true, text: ctx.t('ok.boilPoint') } : { ok: false, text: ctx.t('check.boilPoint') }; } },
    { id: 'condense', screen: 'states', setup: (ctx, i) => i.set({ sub: 'water', state: 'gas', T: 120 }),
      check: (ctx, i) => all(ctx, i, 'condense', 'water', 'liquid', s => (s.T >= 20 && s.T <= 40 ? { ok: true, text: ctx.t('ok.condense') } : { ok: false, text: ctx.t('check.range', { T: Math.round(s.T) }) })) },
    // the squeeze: the mean of the last 2 seconds of readings (never one jittery reading), with the lid on
    { id: 'squeeze', screen: 'pressure', setup: (ctx, i) => i.set({ sub: 'argon', t: 1.0, h: 17.5, held: true }),
      check: (ctx, i) => {
        const s = i.sample();
        if (s.lidOff) return { ok: false, text: ctx.t('check.squeezeOff') };
        if (s.sub !== 'argon') return { ok: false, text: ctx.t('check.substance', { name: ctx.t('sub.argon') }) };
        if (s.readings < 8) return { ok: false, text: ctx.t('check.wait') };
        return s.mean >= 5 ? { ok: true, text: ctx.t('ok.squeeze') } : { ok: false, text: ctx.t('check.squeezeLow', { p: s.mean.toFixed(1) }) };
      } },
    // at rest: the atom stayed within 5% of the bottom of the well for the last half second or so, and was let go
    { id: 'well', screen: 'forces', setup: (ctx, i) => i.set({ sub: 'argon' }),
      check: (ctx, i) => {
        const s = i.sample();
        if (s.held || s.heldLately) return { ok: false, text: ctx.t('check.wellMoving') };
        const far = s.recent.reduce((m, x) => Math.max(m, Math.abs(x - s.rest)), Math.abs(s.r - s.rest));
        if (Math.abs(s.r - s.rest) > s.rest * 0.05) return { ok: false, text: ctx.t('check.wellFar', { k: ctx.t(s.r > s.rest ? 'pull.together' : 'pull.apart').toLowerCase() }) };
        if (far > s.rest * 0.05 || s.recent.length < 10) return { ok: false, text: ctx.t('check.wellMoving') };
        return { ok: true, text: ctx.t('ok.well') };
      } },
    { id: 'which', screen: 'states',
      setup: (ctx, i) => { i.set({ sub: 'iron', state: 'liquid', T: 2000, hide: { state: true, temp: true }, lock: true }); i.choose(ctx.t('ask.state'), STATE_ITEMS(ctx)); },
      check: (ctx, i) => {
        const a = i.answers()[0];
        if (!a) return { ok: false, text: ctx.t('check.whichEmpty') };
        return a === 'liquid' ? { ok: true, text: ctx.t('ok.which') } : { ok: false, text: ctx.t('check.which') };
      } },
    // melt it, then freeze it back: a change heating and cooling can undo (grade 2)
    { id: 'refreeze', screen: 'states', setup: (ctx, i) => i.set({ sub: 'water', state: 'solid', T: -10 }),
      check: (ctx, i) => {
        const s = i.sample();
        if (s.sub !== 'water') return { ok: false, text: ctx.t('check.substance', { name: ctx.t('sub.water') }) };
        if (!s.melted) return { ok: false, text: ctx.t('check.notMelted') };
        return s.phase === 'solid' ? { ok: true, text: ctx.t('ok.refreeze') } : { ok: false, text: ctx.t('check.notFrozen') };
      } },
    { id: 'zero', screen: 'states', setup: (ctx, i) => i.set({ sub: 'argon', state: 'solid', T: -200 }),
      check: (ctx, i) => { const s = i.sample(); return s.K < 1 ? { ok: true, text: ctx.t('ok.zero') } : { ok: false, text: ctx.t('check.zero', { k: Math.round(s.K) }) }; } },
    { id: 'ice', screen: 'states',
      setup: (ctx, i) => { i.set({ sub: 'water', state: 'solid', T: -10 }); i.choose(ctx.t('ask.ice'), [{ id: 'ice', text: ctx.t('ans.ice') }, { id: 'liquid', text: ctx.t('ans.liquidWater') }, { id: 'same', text: ctx.t('ans.same') }]); },
      check: (ctx, i) => { const a = i.answers()[0]; if (!a) return { ok: false, text: ctx.t('check.pick') }; return a === 'ice' ? { ok: true, text: ctx.t('ok.ice') } : { ok: false, text: ctx.t('check.ice') }; } },
    { id: 'weakest', screen: 'pressure',
      setup: (ctx, i) => { i.set({ sub: 'argon', k: 40, h: 17.5, held: true }); i.choose(ctx.t('ask.weakest'), ['neon', 'argon', 'oxygen'].map(id => ({ id, text: ctx.t('sub.' + id) }))); },
      check: (ctx, i) => { const a = i.answers()[0]; if (!a) return { ok: false, text: ctx.t('check.pick') }; return a === 'neon' ? { ok: true, text: ctx.t('ok.weakest') } : { ok: false, text: ctx.t('check.weakest') }; } },
    { id: 'hotter', screen: 'pressure', setup: (ctx, i) => i.set({ sub: 'argon', t: 1.0, h: 17.5, held: true, lidLock: true }),
      check: (ctx, i) => {
        const s = i.sample();
        if (s.lidOff) return { ok: false, text: ctx.t('check.squeezeOff') };
        if (s.readings < 8) return { ok: false, text: ctx.t('check.wait') };
        return s.mean >= 5 ? { ok: true, text: ctx.t('ok.hotter') } : { ok: false, text: ctx.t('check.hotterLow', { p: s.mean.toFixed(1) }) };
      } },
    // squeeze it to a liquid: the box's point in the liquid region (no gas left above it) for the last 1.5 seconds
    // (five of the last six looks: a few dozen particles, one may hop out of the liquid now and then)
    { id: 'toLiquid', screen: 'pressure', setup: (ctx, i) => i.set({ sub: 'argon', t: 0.48, from: 1.0, n: 24, h: 17.5, held: true }),
      check: (ctx, i) => {
        const s = i.sample();
        if (s.lidOff) return { ok: false, text: ctx.t('check.squeezeOff') };
        if (s.states.length < 6) return { ok: false, text: ctx.t('check.wait') };
        if (s.states.filter(x => x === 'liquid').length >= 5) return { ok: true, text: ctx.t('ok.toLiquid') };
        if (s.states.some(x => x === 'gas' || x === 'fluid')) return { ok: false, text: ctx.t('check.toLiquidGas') };
        if (s.states.some(x => x.startsWith('solid'))) return { ok: false, text: ctx.t('check.toLiquidSolid') };
        return { ok: false, text: ctx.t('check.toLiquidWith') };
      } },
    { id: 'deeper', screen: 'forces', setup: (ctx, i) => i.set({ a: 'custom', b: 'custom', custom: { sigma: 340, eps: 120 } }),
      check: (ctx, i) => {
        const s = i.sample();
        if (s.a !== 'custom' || s.b !== 'custom') return { ok: false, text: ctx.t('check.deeperPair') };
        if (Math.abs(s.eps - 240) <= 12) return { ok: true, text: ctx.t('ok.deeper') };
        return { ok: false, text: ctx.t('check.deeper', { e: Math.round(s.eps) }) };
      } },
  ];

  Lab.app({
    id: 'phase-station',
    title: (() => { const l = (typeof BRB !== 'undefined' && BRB.user && BRB.user.lang) || 'en'; return (I18N[l] || I18N[l.split('-')[0]] || {}).title || I18N.en.title; })(),
    strings: I18N,
    about: ABOUT,
    hero,
    screens: [
      { id: 'states', icon: '🧊', mount: mount('states') },
      { id: 'curve', icon: '📈', mount: mount('curve') },
      { id: 'pressure', icon: '🎈', mount: mountPressure },
      { id: 'forces', icon: '🧲', mount: mountForces },
    ],
    levels: LEVELS,
  });
})();
