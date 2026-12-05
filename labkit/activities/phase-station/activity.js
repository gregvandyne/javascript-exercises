// Phase Station (labkit/activities/phase-station): heat and cool a sample through solid, liquid and gas.
// Screens: States (a closed box of particles on a scale, a heater and cooler, a thermometer) and Heating curve (the box
// and the curve of temperature against energy added, growing as it heats); eight challenges. Everything the slider does,
// the keys do too (Up or Right heats more, Down or Left cools more, 0 turns it off).
// The physics is labkit/models/phases.js (Phases here); the shell is labkit/core/lab.js (Lab).
/* global Lab, Phases, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const PH = Phases;
  const N = 40, COLS = 8;
  const COLOR = { water: '#3C7FC9', oxygen: '#E0645A', iron: '#8A8F98' };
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
  const simple = ph => (ph === 'melting' ? 'solid' : ph === 'boiling' ? 'liquid' : ph);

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

  // ------------------------------------------------------------------------------------------------ a screen
  function mount(mode) {
    return function (ctx) {
      const t = ctx.t, el = ctx.el, D = ctx.draw;
      const curveScreen = mode === 'curve';
      let sub = 'water', q = PH.heatFor('water', 'solid', -20), heat = 0, locked = false;
      const hidden = { state: false, temp: false };
      let geo = null, time = 0, trail = [];
      let parts = [], lastPhase = null;
      const side = {};

      function reseed() {
        parts = [];
        for (let i = 0; i < N; i++) parts.push({ u: (i % COLS + 0.5) / COLS, v: 0.95 - Math.floor(i / COLS) * 0.1, vu: Math.random() - 0.5, vv: Math.random() - 0.5 });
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
        q = Math.max(0, Math.min(PH.maxHeat(sub), v));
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
        if (next <= 0 && heat < 0) { setQ(0, true); setHeat(0); ctx.toast(t('limit.cold')); return; }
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
        const r = Math.max(4, Math.min(18, bw / (COLS * 2.6)));
        return { w, h, box, thermo, plate, graph, r };
      }

      // ---------------------------------------------------------------------------------- the particles
      /** Moves the particles one frame: the first ones solid (in rows from the bottom), then liquid, the last gas. */
      function moveParts(dt) {
        const s = now(), b = geo.box, r = geo.r;
        const nGas = Math.round(s.gas * N), nLiq = Math.round(s.liquid * N), nSol = N - nGas - nLiq;
        const sp = PH.speed(sub, s.T), still = ctx.reduce ? 0 : 1;
        const gap = r * 2.15, latW = COLS * gap, x0 = b.x + (b.w - latW) / 2 + gap / 2;
        const bottom = b.y + b.h - r - 3;
        const liqTop = b.y + b.h - Math.ceil((nSol + nLiq) / COLS) * gap * 1.1 - r * 2;
        parts.forEach((p, i) => {
          let x = b.x + p.u * b.w, y = b.y + p.v * b.h;
          if (i < nSol) {
            const sx = x0 + (i % COLS) * gap, sy = bottom - Math.floor(i / COLS) * gap, a = sp * r * 0.35 * still;
            x = sx + Math.sin(time * 40 + i * 1.3) * a; y = sy + Math.cos(time * 37 + i * 2.1) * a;
            p.kind = 'solid';
          } else if (i < nSol + nLiq) {
            const v = sp * b.w * 0.25 * still;
            p.vu += (Math.random() - 0.5) * 0.6; p.vv += (Math.random() - 0.5) * 0.6;
            const m = Math.hypot(p.vu, p.vv) || 1; p.vu /= m; p.vv /= m;
            x += p.vu * v * dt; y += p.vv * v * dt + (still ? 30 * dt : 0);
            if (y < liqTop) { y = liqTop; p.vv = Math.abs(p.vv); }
            p.kind = 'liquid';
          } else {
            const v = sp * b.w * 1.1 * still;
            x += p.vu * v * dt; y += p.vv * v * dt;
            if (p.kind !== 'gas') { const a = Math.random() * Math.PI * 2; p.vu = Math.cos(a); p.vv = Math.sin(a); }
            p.kind = 'gas';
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
        time += dt;
        step(dt);
        geo = layout(w, h);
        const P = colors(), s = now();
        c.fillStyle = P.card; c.fillRect(0, 0, w, h);
        moveParts(dt);
        drawBox(c, P, s);
        drawPlate(c, P);
        drawThermo(c, P, s);
        if (geo.graph) drawGraph(c, P, s);
      }
      function drawBox(c, P, s) {
        const b = geo.box;
        D.rr(c, b.x - 4, b.y - 4, b.w + 8, b.h + 8, 10);
        c.fillStyle = P.card2; c.fill(); c.lineWidth = 3; c.strokeStyle = P.text; c.stroke();
        parts.forEach(p => D.sphere(c, p.x, p.y, geo.r, COLOR[sub], { shadow: false }));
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
        const th = geo.thermo, S = PH.SUBSTANCES[sub], x = th.x;
        D.rr(c, x - 7, th.y, 14, th.h - 14, 7);
        c.fillStyle = P.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = P.line; c.stroke();
        c.beginPath(); c.arc(x, th.y + th.h - 8, 11, 0, Math.PI * 2); c.fillStyle = '#D9503F'; c.fill();
        if (!hidden.temp) {
          const f = (s.T - S.low) / (S.high - S.low), top = th.y + th.h - 14 - f * (th.h - 22);
          c.fillStyle = '#D9503F'; c.fillRect(x - 3, top, 6, th.y + th.h - 14 - top);
        }
        D.text(c, hidden.temp ? '? °C' : deg(s.T) + ' °C', x, th.y - 2, { color: P.text, size: 13, weight: 800, align: 'center', base: 'bottom' });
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
        // the temperatures that matter, and the flat parts named
        const [a, b, cc, d] = PH.marks(sub);
        [S.low, S.melt, S.boil, S.high].forEach(T => D.text(c, deg(T), g.x - 6, Y(T), { color: P.muted, size: 11, align: 'right' }));
        D.text(c, t('curve.melt'), X((a + b) / 2), Y(S.melt) - 10, { color: P.muted, size: 11, align: 'center' });
        D.text(c, t('curve.boil'), X((cc + d) / 2), Y(S.boil) - 10, { color: P.muted, size: 11, align: 'center' });
        D.text(c, t('axis.energy'), g.x + g.w / 2, g.y + g.h + 18, { color: P.muted, size: 12, align: 'center' });
        D.text(c, '0', g.x, g.y + g.h + 10, { color: P.muted, size: 11, align: 'center' });
        D.text(c, String(Math.round(max * PH.MASS / 1000)), g.x + g.w, g.y + g.h + 10, { color: P.muted, size: 11, align: 'right' });
        c.save(); c.translate(g.x - 40, g.y + g.h / 2); c.rotate(-Math.PI / 2);
        D.text(c, t('axis.temp'), 0, 0, { color: P.muted, size: 12, align: 'center' }); c.restore();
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
      function build() {
        const ps = ctx.panel(t('panel.substance'));
        side.sub = ctx.seg(ps, { label: t('panel.substance'), value: sub, items: PH.SUBSTANCE_IDS.map(id => ({ id, text: t('sub.' + id) })), change: setSub });
        side.subButtons = [...ps.querySelectorAll('button')];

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
        side.energy = el('p', { class: 'meta', style: 'margin:0' });
        side.about = el('p', { class: 'meta', style: 'margin:0' });
        pn.append(side.temp, side.state, side.mass, side.energy, side.about);

        const pj = ctx.panel(t('panel.jump'));
        const jr = el('div', { class: 'row ps-jump' }); pj.appendChild(jr);
        side.jump = PH.STATES.map(st => { const b = ctx.button(jr, t('phase.' + st), () => jump(st)); b.setAttribute('data-k', 'jump-' + st); return b; });
        ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('side.keys') }));
      }
      function refresh() {
        if (!side.temp) return;
        const s = now();
        side.temp.textContent = t('out.temp', { T: hidden.temp ? t('hidden') : deg(s.T) });
        side.state.textContent = hidden.state ? t('out.state', { s: t('hidden') })
          : s.phase === 'melting' ? t('out.melting', { n: Math.round(s.liquid * 100) })
            : s.phase === 'boiling' ? t('out.boiling', { n: Math.round(s.gas * 100) })
              : t('out.state', { s: t('phase.' + s.phase) });
        side.mass.textContent = t('out.mass', { m: PH.MASS });
        side.energy.textContent = hidden.temp ? '' : t('out.energy', { e: (q * PH.MASS / 1000).toFixed(1) });
        side.about.textContent = hidden.state ? '' : (s.phase === 'melting' || s.phase === 'boiling') ? t('about.' + s.phase, { T: deg(s.T) }) : t('about.' + s.phase);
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
        sample: () => ({ sub, q, heat, ...now() }),
        /** Sets the sample up for a challenge: { sub, state, T, f (melting or boiling), heat, hide, lock }. */
        set(o) {
          if (o.sub) { sub = o.sub; if (side.sub) side.sub.set(sub); reseed(); }
          if (o.state) setQ(PH.heatFor(sub, o.state, o.T != null ? o.T : PH.middle(sub, o.state), o.f));
          Object.assign(hidden, o.hide || {});
          locked = false; heat = 0; side.slider.set(0);
          if (o.heat) setHeat(o.heat);
          locked = !!o.lock;
          refresh();
        },
        ask(fields) {
          const pnl = el('section', { class: 'panel' }, [el('h3', { text: t('ask.title') })]);
          const ins = fields.map(f => { const id = 'a-' + Math.random().toString(36).slice(2, 7); const i = el('input', { id, type: 'text', autocomplete: 'off', class: 'ps-ans' }); pnl.appendChild(el('label', { for: id, class: 'ps-field' }, [el('span', { text: f }), i])); return i; });
          ctx.side.insertBefore(pnl, ctx.side.children[1] || null);
          this.answers = () => ins.map(i => i.value.trim());
        },
        answers: () => [],
        debug: () => ({ mode, sub, q, heat, locked, hidden: { ...hidden }, s: now(), trail: trail.length,
          geo: geo && { box: geo.box, thermo: geo.thermo, plate: geo.plate, graph: geo.graph, r: geo.r },
          parts: parts.map(p => ({ kind: p.kind, x: Math.round(p.x), y: Math.round(p.y) })) }),
      };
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
    { id: 'which', screen: 'states',
      setup: (ctx, i) => { i.set({ sub: 'iron', state: 'liquid', T: 2000, hide: { state: true, temp: true }, lock: true }); i.ask([ctx.t('ask.state')]); },
      check: (ctx, i) => {
        const a = (i.answers()[0] || '').toLowerCase();
        if (!a) return { ok: false, text: ctx.t('check.whichEmpty') };
        return a === 'liquid' || a === ctx.t('phase.liquid').toLowerCase() ? { ok: true, text: ctx.t('ok.which') } : { ok: false, text: ctx.t('check.which') };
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
    ],
    levels: LEVELS,
  });
})();
