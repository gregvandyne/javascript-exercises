// Salt and Sugar Splash (labkit/activities/salt-and-sugar-splash): what happens when salt, sugar and other compounds
// dissolve in water, from a beaker you can see down to the water molecules doing the work.
// Screens:
//   Beaker: a two-liter beaker of water, salt shaken in and sugar scooped in, a tap in and a tap out with handles, a warm
//     lamp that evaporates water and Dry it out, a balance for the solid, crystals on the bottom past the limit, a bulb
//     tester with a conductivity meter, a concentration meter, the amounts in moles, ready-made drinks to start from.
//   Particles: a close look at a tiny drop: eleven compounds (ionic ones come apart into ions in their formula's ratio,
//     molecular ones into whole molecules, a weak acid hardly at all), charges and charge colors, tap a particle for its
//     partners, a bar for each kind of particle in mol/L, the periodic table, water in and out, the tester here too.
//   Water: water molecules at work: partial charges, a 3D water molecule to turn, a salt or a sugar crystal pulled apart,
//     each ion wrapped in water turned the right way, temperature and stirring, pause and step.
//   Mystery: four unlabeled white powders, five tests, a notebook, name each one with the evidence; dissolve, melt or react.
// Fourteen challenges (build, predict, type a number, read the bars, find the mystery). The chemistry is
// labkit/models/dissolving.js (Dissolving here); the shell is labkit/core/lab.js (Lab).
/* global Lab, Dissolving, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const M = Dissolving;
  const MINUS = '−';

  // ------------------------------------------------------------------------------------------------ colors and words
  let palAt = 0, pal = null;
  function colors() {
    const now = performance.now();
    if (pal && now - palAt < 500) return pal;
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    pal = { card: v('--card'), card2: v('--card-2'), line: v('--line'), text: v('--text'), muted: v('--muted'), bg: v('--bg') };
    palAt = now;
    return pal;
  }
  const EL_COLOR = { Na: '#7E57C2', K: '#C2185B', Ca: '#E08A1E', Mg: '#1F9AA8', H: '#F2F2EE', Cl: '#3BAA4A', N: '#3C6FD9', O: '#D9503F', S: '#E3C12B', C: '#55555A' };
  const POS = '#D9503F', NEG = '#3C7FC9';
  const WATER = 'rgba(95,184,240,';
  const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' };
  const fmla = s => String(s).replace(/\d/g, d => SUB[d]);
  /** Each particle written as a formula. */
  const SP = { 'Na+': 'Na⁺', 'K+': 'K⁺', 'Ca2+': 'Ca²⁺', 'Mg2+': 'Mg²⁺', 'H+': 'H⁺', 'Cl-': 'Cl⁻', 'NO3-': 'NO₃⁻', 'SO42-': 'SO₄²⁻', 'HCO3-': 'HCO₃⁻',
    'CO32-': 'CO₃²⁻', 'CH3COO-': 'CH₃COO⁻', sucrose: 'C₁₂H₂₂O₁₁', glucose: 'C₆H₁₂O₆', ethanol: 'C₂H₅OH', CH3COOH: 'CH₃COOH' };
  const qText = q => (q === 1 ? '+' : q === 2 ? '2+' : q === -1 ? MINUS : q === -2 ? '2' + MINUS : '');
  const f2 = n => (Math.round(n * 100) / 100).toFixed(2);
  /** A conductivity in words: µS/cm below 1 mS/cm. */
  function kappaText(k) {
    if (k < 0.001) return (k * 1000).toFixed(3) + ' µS/cm';
    if (k < 1) return Math.round(k * 1000) + ' µS/cm';
    return (k < 100 ? k.toFixed(1) : String(Math.round(k))) + ' mS/cm';
  }
  const num = s => { const v = String(s || '').trim().replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(v) ? +v : null; };
  /** Where the stage is free below a challenge's goal card (px from the stage's top). */
  function freeTop(stageEl) {
    if (!stageEl) return 0;
    const g = stageEl.canvas.parentElement.querySelector('.goal');
    if (!g) return 0;
    return Math.max(0, g.getBoundingClientRect().bottom - stageEl.canvas.getBoundingClientRect().top + 6);
  }

  // ------------------------------------------------------------------------------------------------ particles drawn
  /** Draws one particle (an ion or a molecule) at (x, y), radius r. o: { charges, chargeColors, ring } */
  function particle(c, D, sp, x, y, r, o) {
    o = o || {};
    const info = M.SPECIES[sp], q = info.charge;
    const tint = col => (o.chargeColors ? (q > 0 ? POS : q < 0 ? NEG : '#9A988F') : col);
    const ball = (dx, dy, rr, e) => D.sphere(c, x + dx, y + dy, rr, tint(EL_COLOR[e]), { shadow: false });
    const ring = (k, rr) => { for (let i = 0; i < k; i++) { const a = (i / k) * Math.PI * 2 + 0.3; ball(Math.cos(a) * rr * 1.25, Math.sin(a) * rr * 1.25, rr * 0.55, i % 2 ? 'C' : 'O'); } };
    switch (sp) {
      case 'Na+': ball(0, 0, r * 0.85, 'Na'); break;
      case 'K+': ball(0, 0, r * 1.05, 'K'); break;
      case 'Ca2+': ball(0, 0, r * 0.9, 'Ca'); break;
      case 'Mg2+': ball(0, 0, r * 0.78, 'Mg'); break;
      case 'H+': ball(0, 0, r * 0.45, 'H'); break;
      case 'Cl-': ball(0, 0, r * 1.2, 'Cl'); break;
      case 'NO3-': for (let i = 0; i < 3; i++) { const a = i * 2.094 - 1.57; ball(Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75, r * 0.55, 'O'); } ball(0, 0, r * 0.55, 'N'); break;
      case 'SO42-': [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => ball(a * r * 0.62, b * r * 0.62, r * 0.55, 'O')); ball(0, 0, r * 0.62, 'S'); break;
      case 'CO32-': for (let i = 0; i < 3; i++) { const a = i * 2.094 - 1.57; ball(Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75, r * 0.55, 'O'); } ball(0, 0, r * 0.5, 'C'); break;
      case 'HCO3-': for (let i = 0; i < 3; i++) { const a = i * 2.094 - 1.57; ball(Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75, r * 0.55, 'O'); } ball(0, 0, r * 0.5, 'C'); ball(r * 1.15, -r * 0.55, r * 0.3, 'H'); break;
      case 'CH3COO-': ball(-r * 0.5, 0, r * 0.55, 'C'); ball(r * 0.35, 0, r * 0.5, 'C'); ball(r * 0.85, -r * 0.6, r * 0.5, 'O'); ball(r * 0.85, r * 0.6, r * 0.5, 'O'); break;
      case 'CH3COOH': ball(-r * 0.5, 0, r * 0.55, 'C'); ball(r * 0.35, 0, r * 0.5, 'C'); ball(r * 0.85, -r * 0.6, r * 0.5, 'O'); ball(r * 0.85, r * 0.6, r * 0.5, 'O'); ball(r * 1.3, r * 0.85, r * 0.28, 'H'); break;
      case 'ethanol': ball(-r * 0.55, 0, r * 0.55, 'C'); ball(r * 0.2, 0, r * 0.55, 'C'); ball(r * 0.85, -r * 0.35, r * 0.48, 'O'); ball(r * 1.25, -r * 0.05, r * 0.26, 'H'); break;
      case 'glucose': ring(6, r * 0.75); break;
      case 'sucrose': c.save(); c.translate(-r * 0.75, 0); ring(6, r * 0.62); c.restore(); c.save(); c.translate(r * 0.85, 0); ring(5, r * 0.58); c.restore(); break;
      default: ball(0, 0, r, 'C');
    }
    if (o.ring) { c.beginPath(); c.arc(x, y, r * 1.75, 0, Math.PI * 2); c.lineWidth = 3; c.strokeStyle = o.ring; c.stroke(); }
    if (o.charges && q) {
      const s = qText(q);
      c.save(); c.font = '800 ' + Math.max(10, Math.round(r * 1.05)) + 'px ' + Lab.FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,0.9)'; c.strokeText(s, x + r * 0.95, y - r * 0.95);
      c.fillStyle = q > 0 ? '#A3271C' : '#1D4E8F'; c.fillText(s, x + r * 0.95, y - r * 0.95); c.restore();
    }
  }
  /** A water molecule: its oxygen at (x, y), its hydrogens' middle in the direction a. o: { partial, num } */
  function waterMol(c, D, x, y, a, r, o) {
    o = o || {};
    const h = r * 0.95, sp = 0.91;
    const h1 = [x + Math.cos(a - sp) * h, y + Math.sin(a - sp) * h], h2 = [x + Math.cos(a + sp) * h, y + Math.sin(a + sp) * h];
    D.sphere(c, h1[0], h1[1], r * 0.45, '#EDEDE6', { shadow: false });
    D.sphere(c, h2[0], h2[1], r * 0.45, '#EDEDE6', { shadow: false });
    D.sphere(c, x, y, r * 0.7, EL_COLOR.O, { shadow: false, ring: o.ring });
    if (o.partial) {
      c.save(); c.font = '800 ' + Math.max(10, Math.round(r * 0.8)) + 'px ' + Lab.FONT; c.textAlign = 'center'; c.textBaseline = 'middle';
      const dm = [x - Math.cos(a) * r * 1.15, y - Math.sin(a) * r * 1.15];
      c.fillStyle = '#1D4E8F'; c.fillText('δ' + MINUS, dm[0], dm[1]);
      c.fillStyle = '#A3271C';
      [h1, h2].forEach(p => c.fillText('δ+', p[0] + (p[0] - x) * 0.8, p[1] + (p[1] - y) * 0.8));
      c.restore();
    }
    if (o.num) Lab.draw.pill(c, x, y - r * 1.6, String(o.num), '#141414', { size: 12 });
  }

  // ------------------------------------------------------------------------------------------------ the hero
  function hero(c, w, h, time) {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#0E6E8C'); g.addColorStop(0.6, '#2FA7C9'); g.addColorStop(1, '#9ED9C2');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const cx = w > 560 ? w * 0.72 : w * 0.5, cy = h * 0.5, R = Math.min(w * 0.26, h * 0.42);
    c.save(); c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fillStyle = 'rgba(255,255,255,0.16)'; c.fill();
    c.lineWidth = 3; c.strokeStyle = 'rgba(255,255,255,0.55)'; c.stroke(); c.clip();
    const r = Math.max(7, R * 0.08), list = ['Na+', 'Cl-', 'Na+', 'Cl-', 'sucrose', 'Na+', 'Cl-', 'sucrose', 'Cl-', 'Na+'];
    list.forEach((sp, i) => {
      const a = i * 2.4 + time * 0.25 * (i % 2 ? 1 : -1), d = R * (0.25 + 0.6 * ((i * 37) % 10) / 10);
      particle(c, Lab.draw, sp, cx + Math.cos(a) * d, cy + Math.sin(a) * d, r, { charges: true });
    });
    c.restore();
    const shade = c.createLinearGradient(0, h * 0.5, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.35)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
  }

  // ------------------------------------------------------------------------------------------------ answer boxes
  /** Answer boxes for a challenge, in the side panel: a field is { label, key } (a text box) or { label, key, choices:
   *  [{ id, text }] } (one choice). -> answers(): each box's text or chosen id ('' while none is). */
  function askPanel(ctx, fields) {
    const el = ctx.el, t = ctx.t;
    const pnl = el('section', { class: 'panel' }, [el('h3', { text: t('ask.title') })]);
    const get = fields.map(o => {
      if (o.choices) {
        let v = '';
        const wrap = el('div', { class: 'ss-field', role: 'group', 'aria-label': o.label, 'data-ask': o.key || '' }, [el('span', { text: o.label })]);
        pnl.appendChild(wrap);
        ctx.seg(wrap, { label: o.label, value: null, items: o.choices, change: id => { v = id; } });
        return () => v;
      }
      const id = 'a-' + Math.random().toString(36).slice(2, 7);
      const i = el('input', { id, type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', class: 'ss-ans', 'data-ask': o.key || '' });
      pnl.appendChild(el('label', { for: id, class: 'ss-field' }, [el('span', { text: o.label }), i]));
      return () => i.value.trim();
    });
    ctx.side.insertBefore(pnl, ctx.side.children[1] || null);
    return () => get.map(g => g());
  }

  // ================================================================================================ the beaker
  const MAXL = 2, SHAKE = 0.1, SCOOP = 0.25, FLOW = 0.1, EVAP = 0.02, DRY = 0.25, STEP = 0.1;
  const PRESETS = {
    fresh: () => M.makeState(1),
    ocean: () => M.makeState(1, { nacl: 0.55 }),            // about 32 g of salt per liter (sea water's own salts are mostly this)
    sports: () => M.makeState(1, { sucrose: 0.175, nacl: 0.02 }),   // about 60 g of sugar and 1 g of salt per liter
    tea: () => M.makeState(1, { sucrose: 0.26 }),           // about 90 g of sugar per liter
  };
  function mountBeaker(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    let s = M.makeState(1);
    let flowIn = 0, flowOut = 0, lamp = 0, drying = false, dipped = false, concOn = true, values = false;
    let grains = [], time = 0, geo = null, since = 1, hold = null, drag = null, wiggle = 0;
    let answers = () => [];
    const ui = {};
    const salt = () => s.amounts.nacl || 0, sugar = () => s.amounts.sucrose || 0;
    const putIn = () => M.grams(s, 'nacl') + M.grams(s, 'sucrose');
    const solidG = () => M.solidGrams(s, 'nacl') + M.solidGrams(s, 'sucrose');
    const kappa = () => M.conductivity(s);

    // ---------------------------------------------------------------------------------- changing it
    function spill(kind, n) {
      if (!geo) return;
      const from = kind === 'nacl' ? geo.shaker : geo.scoop;
      for (let i = 0; i < n; i++) grains.push({ kind, x: from.x + (Math.random() - 0.5) * 16, y: from.y + 24, vy: 40 + Math.random() * 60 });
      if (grains.length > 240) grains.splice(0, grains.length - 240);
    }
    function shake() { M.add(s, 'nacl', SHAKE); spill('nacl', 8); wiggle = 0.3; ctx.sfx('click'); changed(); }
    function pour() { M.add(s, 'sucrose', SCOOP); spill('sucrose', 14); ctx.sfx('click'); changed(); }
    function takeOut(id) { M.remove(s, id); ctx.sfx('click'); changed(); ctx.announce(t(id === 'nacl' ? 'say.saltOut' : 'say.sugarOut')); }
    function pourIn(L) {
      const room = MAXL - s.waterL;
      if (room <= 1e-9) { ctx.toast(t('full')); return; }
      M.addWater(s, Math.min(L, room)); changed();
    }
    function drainOut(L) { if (s.waterL > 0) { M.drain(s, L); changed(); } }
    function evapOut(L) { if (s.waterL > 0) { M.evaporate(s, L); changed(); } }
    function dryOut() {
      if (s.waterL <= 0) return;
      flowIn = 0; syncSliders();
      if (ctx.reduce) { M.evaporate(s, s.waterL); dried(); } else drying = true;
      changed();
    }
    function dried() { drying = false; ctx.announce(t('say.dried', { g: solidG().toFixed(1) })); ctx.toast(t('say.dried', { g: solidG().toFixed(1) })); }
    function preset(id) {
      s = PRESETS[id](); flowIn = flowOut = lamp = 0; drying = false; grains = []; syncSliders();
      changed(); ctx.announce(t('preset.' + id + '.d'));
    }
    function setFlow(which, v) {
      v = Math.max(0, Math.min(1, Math.round(v * 20) / 20));
      if (which === 'in') flowIn = v; else if (which === 'out') flowOut = v; else lamp = v;
      syncSliders();
    }
    function syncSliders() { if (ui.in) { ui.in.set(Math.round(flowIn * 100)); ui.out.set(Math.round(flowOut * 100)); ui.lamp.set(Math.round(lamp * 100)); } }
    function changed() { since = 1; }

    // ---------------------------------------------------------------------------------- the layout
    function layout(w, h) {
      const top = freeTop(ctx.stageEl);
      const band = Math.max(74, Math.min(120, h * 0.2));
      const scaleH = 30;
      const bw = Math.max(90, Math.min(w * (w < 560 ? 0.5 : 0.4), (h - top - band - scaleH - 34) / 1.05));
      const bh = bw * 1.05;
      const spare = Math.max(0, h - top - band - bh - scaleH - 34);
      const bx = Math.round(w / 2 - bw / 2), by = top + band + spare * 0.5, bottom = by + bh;
      const rightRoom = w - (bx + bw);
      return {
        w, h, bx, by, bw, bh, bottom, top,
        fill: L => bottom - (L / MAXL) * bh * 0.94,
        shaker: { x: bx + bw * 0.25, y: top + spare * 0.5 + band * 0.42 },
        scoop: { x: bx + bw * 0.7, y: top + spare * 0.5 + band * 0.42 },
        lamp: { x: Math.min(w - 30, bx + bw + rightRoom * 0.5), y: top + spare * 0.5 + band * 0.4 },
        tap: { y: by - 10, x0: 4, x1: bx + bw * 0.12 },
        drain: { y: bottom - 16, x0: bx + bw, x1: Math.min(w - 4, bx + bw + Math.max(50, rightRoom * 0.7)) },
        tester: { x: Math.max(26, bx * 0.45), y: by + bh * 0.42 },
        meter: { x: bx + bw + 8, y: by + 4, w: Math.max(70, Math.min(110, rightRoom - 14)), h: 56 },
        scale: { y: bottom + 6, h: scaleH },
      };
    }
    const tapKnob = () => ({ x: 18 + flowIn * Math.max(20, geo.tap.x1 - 60), y: geo.tap.y });
    const drainKnob = () => ({ x: geo.drain.x1 - 14 - flowOut * Math.max(16, geo.drain.x1 - geo.drain.x0 - 34), y: geo.drain.y });

    // ---------------------------------------------------------------------------------- each frame
    function step(dt) {
      if (dt <= 0) return;
      if (flowIn > 0) {
        if (s.waterL < MAXL - 1e-9) { M.addWater(s, Math.min(flowIn * FLOW * dt, MAXL - s.waterL)); changed(); }
        else { flowIn = 0; syncSliders(); ctx.toast(t('full')); }
      }
      if (flowOut > 0 && s.waterL > 0) { M.drain(s, flowOut * FLOW * dt); changed(); }
      if (lamp > 0 && s.waterL > 0) { M.evaporate(s, lamp * EVAP * dt); changed(); }
      if (drying) { M.evaporate(s, DRY * dt); changed(); if (s.waterL <= 0) dried(); }
      grains.forEach(g => { g.vy += 500 * dt; g.y += g.vy * dt; });
      const surf = geo ? geo.fill(s.waterL) : 0;
      grains = grains.filter(g => g.y < (s.waterL > 0 ? surf : geo ? geo.bottom - 6 : 0));
      if (hold) { hold.left -= dt; if (hold.left <= 0) { hold.left = hold.every; hold.fn(); } }
      wiggle = Math.max(0, wiggle - dt);
    }
    function draw(c, w, h, dt) {
      time += dt;
      if (w < 120 || h < 160) return;
      geo = layout(w, h);
      step(dt);
      since += dt; if (since > 0.2) { since = 0; refresh(); }
      const P = colors(), g = geo;
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      // the bench
      c.fillStyle = P.card2; c.fillRect(0, g.scale.y + g.scale.h - 4, w, h);
      // the balance under the beaker, its reading the solid's grams
      D.rr(c, g.bx - 16, g.scale.y, g.bw + 32, g.scale.h - 8, 8); c.fillStyle = '#8B8F98'; c.fill();
      D.rr(c, g.bx + g.bw * 0.5 - 40, g.scale.y + 3, 80, g.scale.h - 14, 5); c.fillStyle = '#1C2B22'; c.fill();
      D.text(c, solidG().toFixed(1) + ' g', g.bx + g.bw * 0.5, g.scale.y + g.scale.h / 2 - 3, { color: '#7BF1A8', size: 13, weight: 800, align: 'center' });
      // the liquid
      const top = g.fill(s.waterL), sugarM = M.concentration(s, 'sucrose');
      if (s.waterL > 0) {
        const tint = Math.min(0.5, sugarM * 0.12);
        c.fillStyle = `rgba(${Math.round(95 + 130 * tint)},${Math.round(184 + 20 * tint)},${Math.round(240 - 150 * tint)},0.5)`;
        c.fillRect(g.bx + 3, top, g.bw - 6, g.bottom - top - 3);
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(g.bx + 3, top, g.bw - 6, 3);
      }
      // the solid on the bottom: salt cubes and sugar grains, a heap that grows with its grams
      drawHeap(c, g);
      // the glass and its marks
      c.save(); c.lineWidth = 4; c.strokeStyle = P.text; c.globalAlpha = 0.8;
      c.beginPath(); c.moveTo(g.bx - 6, g.by - 4); c.lineTo(g.bx, g.by); c.lineTo(g.bx, g.bottom - 10); c.quadraticCurveTo(g.bx, g.bottom, g.bx + 10, g.bottom);
      c.lineTo(g.bx + g.bw - 10, g.bottom); c.quadraticCurveTo(g.bx + g.bw, g.bottom, g.bx + g.bw, g.bottom - 10); c.lineTo(g.bx + g.bw, g.by); c.stroke(); c.restore();
      for (let L = 0.25; L <= MAXL + 1e-9; L += 0.25) {
        const y = g.fill(L), major = Math.abs(L * 2 - Math.round(L * 2)) < 1e-9;
        c.fillStyle = P.text; c.fillRect(g.bx + 4, y, major ? 16 : 9, 2);
        if (major) D.text(c, L.toFixed(1) + ' L', g.bx + 24, y + 1, { color: P.muted, size: 11, weight: 700 });
      }
      drawTap(c, g, P); drawDrain(c, g, P); drawLamp(c, g, P); drawShaker(c, g); drawScoop(c, g); drawTester(c, g, P); if (concOn) drawConc(c, g, P);
      // falling grains
      grains.forEach(q => { c.fillStyle = q.kind === 'nacl' ? '#FFFFFF' : '#E9D9B5'; c.fillRect(q.x - 2, q.y - 2, 4, 4); c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 1; c.strokeRect(q.x - 2, q.y - 2, 4, 4); });
      if (values && s.waterL > 0) D.text(c, t(Object.keys(s.amounts).length ? 'stage.solution' : 'stage.waterL', { l: s.waterL.toFixed(2) }), g.bx + g.bw - 8, Math.max(top + 14, g.by + 10), { color: P.text, size: 12, align: 'right', weight: 800 });
      // a word when it is saturated
      const sat = ['nacl', 'sucrose'].filter(id => M.saturated(s, id));
      if (sat.length) D.pill(c, g.bx + g.bw / 2, Math.max(top - 16, g.by + 12), t(sat.length > 1 ? 'sat.both' : 'sat.' + sat[0]), '#B26B00', { size: 12 });
      if (!s.waterL) D.pill(c, g.bx + g.bw / 2, g.by + g.bh * 0.4, t(putIn() > 0 ? 'beaker.dry' : 'beaker.empty'), P.line, { size: 12 });
    }
    function drawHeap(c, g) {
      const items = [['nacl', M.solidGrams(s, 'nacl')], ['sucrose', M.solidGrams(s, 'sucrose')]].filter(x => x[1] > 0.05);
      let base = g.bottom - 4;
      items.forEach(([id, grams]) => {
        const hh = Math.min(g.bh * 0.3, 3 + Math.sqrt(grams) * 1.6), wide = g.bw - 14;
        c.beginPath(); c.moveTo(g.bx + 7, base); c.quadraticCurveTo(g.bx + g.bw / 2, base - hh * 2, g.bx + g.bw - 7, base); c.closePath();
        c.fillStyle = id === 'nacl' ? '#F4F4F0' : '#EAD9B0'; c.fill(); c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 1; c.stroke();
        const n = Math.min(70, Math.round(grams / 4) + 3);
        for (let i = 0; i < n; i++) {
          const u = ((i * 73) % 100) / 100, x = g.bx + 10 + u * (wide - 6), peak = (1 - Math.pow((u - 0.5) * 2, 2)) * hh, y = base - ((i * 37) % 100) / 100 * peak - 2;
          if (id === 'nacl') { c.fillStyle = '#FFFFFF'; c.fillRect(x - 2, y - 2, 4, 4); c.strokeStyle = 'rgba(0,0,0,0.3)'; c.strokeRect(x - 2, y - 2, 4, 4); }
          else { c.fillStyle = '#D8C28E'; c.beginPath(); c.arc(x, y, 2, 0, Math.PI * 2); c.fill(); }
        }
        base -= hh * 0.9;
      });
    }
    function drawTap(c, g, P) {
      c.fillStyle = '#9AA3AD'; c.fillRect(g.tap.x0, g.tap.y - 7, g.tap.x1 - g.tap.x0, 14);
      c.fillRect(g.tap.x1 - 12, g.tap.y - 7, 12, 22);
      if (flowIn > 0 && s.waterL < MAXL) { c.fillStyle = WATER + '0.8)'; const wd = 2 + flowIn * 8; c.fillRect(g.tap.x1 - 6 - wd / 2, g.tap.y + 15, wd, g.fill(s.waterL) - g.tap.y - 15); }
      const k = tapKnob(); D.sphere(c, k.x, k.y, 11, '#2F80C9', { shadow: false, ring: drag === 'in' ? P.text : null });
      D.text(c, t('stage.in'), g.tap.x0 + 4, g.tap.y - 18, { color: P.muted, size: 11 });
    }
    function drawDrain(c, g, P) {
      c.fillStyle = '#9AA3AD'; c.fillRect(g.drain.x0, g.drain.y - 6, g.drain.x1 - g.drain.x0, 12);
      c.fillRect(g.drain.x1 - 12, g.drain.y - 6, 12, 20);
      if (flowOut > 0 && s.waterL > 0) { c.fillStyle = WATER + '0.8)'; const wd = 2 + flowOut * 7; c.fillRect(g.drain.x1 - 6 - wd / 2, g.drain.y + 14, wd, g.h - g.drain.y - 14); }
      const k = drainKnob(); D.sphere(c, k.x, k.y, 10, '#C9502F', { shadow: false, ring: drag === 'out' ? P.text : null });
      D.text(c, t('stage.out'), g.drain.x1 - 2, g.drain.y - 16, { color: P.muted, size: 11, align: 'right' });
    }
    function drawLamp(c, g, P) {
      const L = g.lamp;
      if (lamp > 0) {
        const gl = c.createRadialGradient(L.x, L.y + 10, 2, L.x, L.y + 10, 60);
        gl.addColorStop(0, `rgba(255,150,40,${0.25 + 0.4 * lamp})`); gl.addColorStop(1, 'rgba(255,150,40,0)');
        c.fillStyle = gl; c.beginPath(); c.arc(L.x, L.y + 10, 60, 0, Math.PI * 2); c.fill();
        if (s.waterL > 0 && !ctx.reduce) {
          c.save(); c.strokeStyle = 'rgba(150,160,170,0.6)'; c.lineWidth = 2;
          for (let i = 0; i < 3; i++) { const x = g.bx + g.bw * (0.3 + 0.2 * i), y0 = g.fill(s.waterL) - 6; c.beginPath(); for (let k = 0; k < 6; k++) c.lineTo(x + Math.sin(time * 3 + k + i) * 4, y0 - k * 7 - ((time * 20) % 7)); c.stroke(); }
          c.restore();
        }
      }
      D.rr(c, L.x - 20, L.y - 14, 40, 22, 8); c.fillStyle = '#5B584F'; c.fill();
      c.beginPath(); c.arc(L.x, L.y + 10, 12, 0, Math.PI); c.fillStyle = lamp > 0 ? '#FFB347' : '#BDB8A8'; c.fill();
      D.text(c, t('stage.lamp') + (lamp > 0 ? ' ' + Math.round(lamp * 100) + '%' : ''), L.x, L.y - 22, { color: P.muted, size: 11, align: 'center' });
    }
    function drawShaker(c, g) {
      const x = g.shaker.x + (wiggle > 0 && !ctx.reduce ? Math.sin(time * 50) * 5 : 0), y = g.shaker.y;
      D.rr(c, x - 15, y - 24, 30, 42, 9); c.fillStyle = '#F4F2EA'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#5B584F'; c.stroke();
      D.rr(c, x - 15, y + 12, 30, 12, 5); c.fillStyle = '#B8BCC4'; c.fill(); c.stroke();
      c.fillStyle = '#5B584F'; for (let i = -1; i <= 1; i++) { c.beginPath(); c.arc(x + i * 7, y + 21, 1.6, 0, Math.PI * 2); c.fill(); }
      D.text(c, t('stage.salt'), x, y - 6, { color: '#141414', size: 11, align: 'center', weight: 800 });
    }
    function drawScoop(c, g) {
      const x = g.scoop.x, y = g.scoop.y;
      c.save(); c.translate(x, y); c.rotate(0.35);
      D.rr(c, -26, -14, 40, 28, 10); c.fillStyle = '#E3E6EA'; c.fill(); c.lineWidth = 2; c.strokeStyle = '#5B584F'; c.stroke();
      c.fillStyle = '#EAD9B0'; c.beginPath(); c.ellipse(-6, -10, 18, 6, 0, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#5B584F'; c.fillRect(14, -4, 22, 8);
      c.restore();
      D.text(c, t('stage.sugar'), x - 4, y + 26, { color: '#141414', size: 11, align: 'center', weight: 800 });
    }
    function drawTester(c, g, P) {
      const T = g.tester, k = kappa(), b = dipped && s.waterL > 0 ? M.bulb(k) : 0;
      // the battery and the bulb
      D.rr(c, T.x - 18, T.y, 36, 26, 6); c.fillStyle = '#2B2B2B'; c.fill();
      D.text(c, '+  ' + MINUS, T.x, T.y + 13, { color: '#FFD23F', size: 11, align: 'center' });
      const bx = T.x, by = T.y - 26;
      if (b > 0) { const gl = c.createRadialGradient(bx, by, 2, bx, by, 18 + 40 * b); gl.addColorStop(0, `rgba(255,220,80,${0.4 + 0.6 * b})`); gl.addColorStop(1, 'rgba(255,220,80,0)'); c.fillStyle = gl; c.beginPath(); c.arc(bx, by, 18 + 40 * b, 0, Math.PI * 2); c.fill(); }
      c.beginPath(); c.arc(bx, by, 12, 0, Math.PI * 2); c.fillStyle = b > 0 ? `rgb(255,${Math.round(200 + 50 * b)},${Math.round(80 + 100 * (1 - b))})` : '#D9D6CC'; c.fill();
      c.lineWidth = 2; c.strokeStyle = '#5B584F'; c.stroke(); c.fillStyle = '#8B8F98'; c.fillRect(bx - 6, by + 10, 12, 8);
      // the wires and the two electrodes: in the water or hanging beside the beaker
      const ex = dipped ? [g.bx + g.bw * 0.14, g.bx + g.bw * 0.26] : [T.x - 10, T.x + 10];
      const ey = dipped ? Math.max(g.fill(s.waterL) + 30, g.bottom - 26) : T.y + 70;
      c.strokeStyle = '#C0392B'; c.lineWidth = 2; c.beginPath(); c.moveTo(T.x - 10, T.y + 26); c.quadraticCurveTo(T.x - 10, ey - 50, ex[0], ey - 38); c.stroke();
      c.strokeStyle = '#141414'; c.beginPath(); c.moveTo(T.x + 10, T.y + 26); c.quadraticCurveTo(T.x + 10, ey - 50, ex[1], ey - 38); c.stroke();
      c.fillStyle = '#8B8F98'; ex.forEach(x => c.fillRect(x - 2, ey - 38, 4, 38));
      const word = !dipped ? t('tester.out') : s.waterL > 0 ? t('bulb.' + M.bulbWord(k)) : t('bulb.dark');
      D.pill(c, T.x, by - 26, word, b > 0.35 ? '#C99A00' : P.line, { size: 11 });
      if (dipped) D.text(c, s.waterL > 0 ? kappaText(k) : '0', T.x, T.y + 38, { color: P.text, size: 11, align: 'center', weight: 800 });
    }
    function drawConc(c, g, P) {
      const m = g.meter;
      D.rr(c, m.x, m.y, m.w, m.h, 8); c.fillStyle = '#1C2B22'; c.fill();
      D.text(c, t('stage.saltM', { m: f2(M.concentration(s, 'nacl')) }), m.x + 6, m.y + 13, { color: '#7BF1A8', size: 11, weight: 800 });
      D.text(c, t('stage.sugarM', { m: f2(M.concentration(s, 'sucrose')) }), m.x + 6, m.y + 29, { color: '#7BF1A8', size: 11, weight: 800 });
      D.text(c, 'mol/L', m.x + 6, m.y + 45, { color: '#7BF1A8', size: 10 });
      const py = s.waterL > 0 ? Math.min(g.bottom - 20, g.fill(s.waterL) + 26) : g.bottom - 20;
      c.strokeStyle = '#5B584F'; c.lineWidth = 2; c.beginPath(); c.moveTo(m.x + 10, m.y + m.h); c.quadraticCurveTo(m.x - 4, py - 20, g.bx + g.bw * 0.86, py); c.stroke();
      c.fillStyle = '#5B584F'; c.fillRect(g.bx + g.bw * 0.86 - 2, py - 18, 5, 22);
    }

    // ---------------------------------------------------------------------------------- the pointer and keys
    const near = (x, y, p, r) => Math.hypot(x - p.x, y - p.y) <= r;
    function down(x, y) {
      if (!geo) return;
      const g = geo;
      if (Math.abs(x - g.shaker.x) < 22 && Math.abs(y - g.shaker.y) < 30) { shake(); hold = { fn: shake, every: 0.16, left: 0.3 }; return; }
      if (Math.abs(x - g.scoop.x) < 30 && Math.abs(y - g.scoop.y) < 26) { pour(); hold = { fn: pour, every: 0.35, left: 0.45 }; return; }
      if (near(x, y, tapKnob(), 22)) { drag = 'in'; return; }
      if (near(x, y, drainKnob(), 22)) { drag = 'out'; return; }
      if (near(x, y, g.lamp, 26)) { setFlow('lamp', lamp >= 1 ? 0 : lamp >= 0.5 ? 1 : 0.5); return; }
      if (Math.abs(x - g.tester.x) < 26 && y > g.tester.y - 44 && y < g.tester.y + 30) { setDip(!dipped); return; }
      if (concOn && x >= g.meter.x && x <= g.meter.x + g.meter.w && y >= g.meter.y && y <= g.meter.y + g.meter.h) ctx.announce(concWords());
    }
    function move(x) {
      if (drag === 'in') setFlow('in', (x - 18) / Math.max(20, geo.tap.x1 - 60));
      else if (drag === 'out') setFlow('out', (geo.drain.x1 - 14 - x) / Math.max(16, geo.drain.x1 - geo.drain.x0 - 34));
    }
    function up() { hold = null; drag = null; }
    function key(ev) {
      const k = ev.key.toLowerCase();
      const done = () => ev.preventDefault();
      if (k === 's') { done(); shake(); }
      else if (k === 'p') { done(); pour(); }
      else if (ev.key === 'ArrowUp') { done(); setFlow('in', flowIn + 0.25); ctx.announce(t('say.flowIn', { n: Math.round(flowIn * 100) })); }
      else if (ev.key === 'ArrowDown') { done(); setFlow('in', flowIn - 0.25); ctx.announce(t('say.flowIn', { n: Math.round(flowIn * 100) })); }
      else if (ev.key === 'ArrowRight') { done(); setFlow('out', flowOut + 0.25); ctx.announce(t('say.flowOut', { n: Math.round(flowOut * 100) })); }
      else if (ev.key === 'ArrowLeft') { done(); setFlow('out', flowOut - 0.25); ctx.announce(t('say.flowOut', { n: Math.round(flowOut * 100) })); }
      else if (k === 'l') { done(); setFlow('lamp', lamp >= 1 ? 0 : lamp >= 0.5 ? 1 : 0.5); ctx.announce(t('say.lamp', { n: Math.round(lamp * 100) })); }
      else if (k === 't') { done(); setDip(!dipped); }
      else if (k === 'd') { done(); dryOut(); }
      else if (ev.key === '0') { done(); setFlow('in', 0); setFlow('out', 0); setFlow('lamp', 0); ctx.announce(t('say.stopped')); }
    }
    function setDip(on) { dipped = on; if (ui.dip) ui.dip.checked = on; changed(); ctx.announce(on ? t('say.dipped', { b: t('bulb.' + bulbNow()) }) : t('tester.out')); }
    const bulbNow = () => (s.waterL > 0 ? M.bulbWord(kappa()) : 'dark');

    // ---------------------------------------------------------------------------------- in words
    function concWords() { return t('out.conc', { salt: f2(M.concentration(s, 'nacl')), sugar: f2(M.concentration(s, 'sucrose')) }); }
    function describe() {
      const out = [s.waterL > 0 ? t('desc.water', { l: s.waterL.toFixed(2) }) : t(putIn() > 0 ? 'beaker.dry' : 'beaker.empty')];
      if (salt()) out.push(t('desc.salt', { g: M.grams(s, 'nacl').toFixed(1), m: f2(M.concentration(s, 'nacl')) }));
      if (sugar()) out.push(t('desc.sugar', { g: M.grams(s, 'sucrose').toFixed(1), m: f2(M.concentration(s, 'sucrose')) }));
      if (solidG() > 0.05) out.push(t('desc.solid', { g: solidG().toFixed(1) }));
      out.push(dipped ? t('desc.bulb', { b: t('bulb.' + bulbNow()), k: kappaText(s.waterL > 0 ? kappa() : 0) }) : t('tester.out'));
      return out.map(x => x.replace(/[.]$/, '')).join('. ') + '.';
    }

    // ---------------------------------------------------------------------------------- the side panel
    function build() {
      const pa = ctx.panel(t('panel.add'));
      const ra = el('div', { class: 'row' }); pa.appendChild(ra);
      ctx.button(ra, t('ctl.shake'), shake).dataset.k = 'shake';
      ctx.button(ra, t('ctl.pour'), pour).dataset.k = 'pour';
      const rr = el('div', { class: 'row' }); pa.appendChild(rr);
      ctx.button(rr, t('ctl.saltOut'), () => takeOut('nacl')).dataset.k = 'salt-out';
      ctx.button(rr, t('ctl.sugarOut'), () => takeOut('sucrose')).dataset.k = 'sugar-out';

      const pw = ctx.panel(t('panel.water'));
      ui.in = ctx.slider(pw, { label: t('ctl.tapIn'), min: 0, max: 100, step: 5, value: 0, format: v => v + '%', change: v => { flowIn = v / 100; } });
      ui.out = ctx.slider(pw, { label: t('ctl.tapOut'), min: 0, max: 100, step: 5, value: 0, format: v => v + '%', change: v => { flowOut = v / 100; } });
      ui.lamp = ctx.slider(pw, { label: t('ctl.lamp'), min: 0, max: 100, step: 5, value: 0, format: v => v + '%', change: v => { lamp = v / 100; } });
      ui.in.input.dataset.k = 'tap-in'; ui.out.input.dataset.k = 'tap-out'; ui.lamp.input.dataset.k = 'lamp';
      const rs = el('div', { class: 'row ss-steps' }); pw.appendChild(rs);
      ctx.button(rs, t('ctl.plus100'), () => pourIn(STEP)).dataset.k = 'water-plus';
      ctx.button(rs, t('ctl.drain100'), () => drainOut(STEP)).dataset.k = 'water-drain';
      ctx.button(rs, t('ctl.evap100'), () => evapOut(STEP)).dataset.k = 'water-evap';
      const rd = el('div', { class: 'row' }); pw.appendChild(rd);
      ctx.button(rd, t('ctl.dry'), dryOut, 'btn-spark').dataset.k = 'dry';
      ctx.button(rd, t('ctl.stop'), () => { setFlow('in', 0); setFlow('out', 0); setFlow('lamp', 0); }).dataset.k = 'stop';

      const pt = ctx.panel(t('panel.tools'));
      ui.dip = ctx.check(pt, t('ctl.dip'), dipped, v => setDip(v)); ui.dip.dataset.k = 'dip';
      ui.bulb = el('p', { class: 'ss-out', 'data-out': 'bulb' }); pt.appendChild(ui.bulb);
      ui.kappa = el('p', { class: 'meta', style: 'margin:0', 'data-out': 'kappa' }); pt.appendChild(ui.kappa);
      ui.conc = ctx.check(pt, t('ctl.conc'), concOn, v => { concOn = v; changed(); }); ui.conc.dataset.k = 'conc';
      ui.concOut = el('p', { class: 'ss-out', 'data-out': 'conc' }); pt.appendChild(ui.concOut);
      const pb = ctx.panel(t('panel.concBars'));
      ui.cbars = el('div', { class: 'ss-bars', role: 'list', 'data-out': 'cbars' }); pb.appendChild(ui.cbars);
      ui.vals = ctx.check(pb, t('ctl.values'), values, v => { values = v; changed(); refresh(); }); ui.vals.dataset.k = 'values';
      ui.valOut = el('div', { class: 'meta ss-vals', 'data-out': 'values' }); pb.appendChild(ui.valOut);
      ui.mass = el('p', { class: 'meta', style: 'margin:0', 'data-out': 'mass' }); pt.appendChild(ui.mass);
      ui.sat = el('p', { class: 'meta ss-sat', style: 'margin:0', 'data-out': 'sat' }); pt.appendChild(ui.sat);

      const pp = ctx.panel(t('panel.presets'));
      ui.preset = ctx.seg(pp, { label: t('panel.presets'), value: null, items: ['fresh', 'ocean', 'sports', 'tea'].map(id => ({ id, text: t('preset.' + id) })), change: preset });
      pp.querySelectorAll('.seg button').forEach((b, i) => { b.dataset.preset = ['fresh', 'ocean', 'sports', 'tea'][i]; });
      ui.presetNote = el('p', { class: 'meta', style: 'margin:0', text: t('preset.note') }); pp.appendChild(ui.presetNote);

      const pd = el('div', { class: 'row' }); ctx.side.appendChild(pd);
      ctx.button(pd, t('ctl.describe'), () => { const d = describe(); ctx.announce(d); ctx.say(d); ui.said.textContent = d; }).dataset.k = 'describe';
      ui.said = el('p', { class: 'meta', style: 'margin:0', 'data-out': 'said' }); ctx.side.appendChild(ui.said);
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.beaker') }));
    }
    function refresh() {
      if (!ui.bulb) return;
      const k = s.waterL > 0 ? kappa() : 0;
      ui.bulb.textContent = dipped ? t('out.bulb', { b: t('bulb.' + bulbNow()) }) : t('tester.out');
      ui.kappa.textContent = dipped ? t('out.kappa', { k: kappaText(k) }) : '';
      ui.concOut.hidden = !concOn; ui.concOut.textContent = concWords();
      ui.valOut.hidden = !values;
      const cs = { nacl: M.concentration(s, 'nacl'), sucrose: M.concentration(s, 'sucrose') }, cmax = Math.max(1, cs.nacl, cs.sucrose);
      ui.cbars.replaceChildren(...['nacl', 'sucrose'].map(id => el('div', { class: 'ss-bar', role: 'listitem', 'data-sp': id, 'aria-label': t('cbar.label', { what: t(id === 'nacl' ? 'stage.salt2' : 'stage.sugar'), m: f2(cs[id]) }) }, [
        el('span', { class: 'ss-bar-name', text: t(id === 'nacl' ? 'stage.salt2' : 'stage.sugar') }),
        el('span', { class: 'ss-bar-track' }, [el('span', { class: 'ss-bar-fill' + (id === 'nacl' ? ' salt' : ' sugar'), style: `width:${Math.max(1, (cs[id] / cmax) * 100)}%` })]),
        el('span', { class: 'ss-bar-num', text: values ? f2(cs[id]) : '' }),
      ])));
      ui.valOut.textContent = t('out.values', { salt: salt().toFixed(2), sugar: sugar().toFixed(2), sd: M.dissolved(s, 'nacl').toFixed(2), ud: M.dissolved(s, 'sucrose').toFixed(2), l: s.waterL.toFixed(2) });
      ui.mass.textContent = t('out.mass', { put: putIn().toFixed(1), solid: solidG().toFixed(1) });
      const sat = ['nacl', 'sucrose'].filter(id => M.saturated(s, id)).map(id => t('sat.' + id));
      ui.sat.textContent = sat.join(' ');
      if (ctx.stageEl) ctx.stageEl.canvas.setAttribute('aria-label', t('bench.beaker') + ' ' + describe());
    }

    build();
    ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.beaker') });
    refresh();
    return {
      stop() { ctx.stageEl.stop(); },
      /** A challenge's start: { state, dipped } */
      set(o) {
        if (o.state) s = M.copy(o.state);
        if (o.dipped != null) setDip(o.dipped);
        changed(); refresh();
      },
      ask(fields) { answers = askPanel(ctx, fields); },
      answers: () => answers(),
      state: () => ({ waterL: s.waterL, salt: salt(), sugar: sugar(), saltM: M.concentration(s, 'nacl'), sugarM: M.concentration(s, 'sucrose'),
        bulb: s.waterL > 0 ? M.bulbWord(kappa()) : 'dark', kappa: s.waterL > 0 ? kappa() : 0, dipped, solidG: solidG(), putG: putIn(), drying }),
      debug: () => ({ screen: 'beaker', s: M.copy(s), flowIn, flowOut, lamp, drying, dipped, concOn, values, described: describe(),
        geo: geo && { shaker: geo.shaker, scoop: geo.scoop, lamp: geo.lamp, tester: geo.tester, tapKnob: tapKnob(), drainKnob: drainKnob(), bx: geo.bx, bw: geo.bw, by: geo.by, bottom: geo.bottom, w: geo.w, h: geo.h, meter: geo.meter } }),
    };
  }

  // ================================================================================================ the particles
  const UNIT = 0.2;          // each formula unit drawn stands for 0.2 mol (in a liter: 0.2 mol/L)
  const ZMIN = 0.25, ZMAX = 2, ZSTEP = 0.25, CAP = 40;
  const METALS = [3, 4, 11, 12, 13, 19, 20];
  const PT = [null, ['H', 1, 1], ['He', 1, 18], ['Li', 2, 1], ['Be', 2, 2], ['B', 2, 13], ['C', 2, 14], ['N', 2, 15], ['O', 2, 16], ['F', 2, 17], ['Ne', 2, 18],
    ['Na', 3, 1], ['Mg', 3, 2], ['Al', 3, 13], ['Si', 3, 14], ['P', 3, 15], ['S', 3, 16], ['Cl', 3, 17], ['Ar', 3, 18], ['K', 4, 1], ['Ca', 4, 2]];
  function mountZoom(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    let s = M.makeState(1);
    let pick = 'nacl', charges = true, chargeColors = false, numbers = true, locked = false, hideName = false, selected = null;
    let time = 0, geo = null, since = 1;
    let answers = () => [];
    const ui = {}, parts = new Map();
    const units = id => Math.round((s.amounts[id] || 0) / UNIT);
    const dUnits = id => Math.round(M.dissolved(s, id) / UNIT + 1e-9);

    function addUnits(n) {
      if (locked) return;
      const room = Math.min(CAP - units(pick), 80 - Object.keys(s.amounts).reduce((a, id) => a + units(id), 0));
      if (room <= 0) { ctx.toast(t('zoom.full')); return; }
      M.add(s, pick, UNIT * Math.min(n, room)); ctx.sfx('click'); changed();
      ctx.announce(t('say.added', { n: Math.min(n, room), name: t('c.' + pick) }) + ' ' + countWords());
    }
    function takeOut() { if (locked || !s.amounts[pick]) return; M.remove(s, pick); ctx.sfx('click'); changed(); ctx.announce(t('say.removed', { name: t('c.' + pick) })); }
    function water(kind) {
      if (locked) return;
      if (kind === 'add') { if (s.waterL >= ZMAX - 1e-9) { ctx.toast(t('zoom.waterFull')); return; } M.addWater(s, ZSTEP); }
      else if (s.waterL <= ZMIN + 1e-9) { ctx.toast(t('zoom.waterLow')); return; }
      else if (kind === 'drain') M.drain(s, ZSTEP, { unit: UNIT });
      else M.evaporate(s, ZSTEP);
      ctx.sfx('click'); changed(); ctx.announce(t('say.water', { l: s.waterL.toFixed(2) }) + ' ' + countWords());
    }
    function choose(id) { pick = id; changed(); }
    function changed() { since = 1; }

    /** Every particle that should be in the water now: { key, sp, unit (its formula unit's key), id }. */
    function expected() {
      const out = [];
      Object.keys(s.amounts).forEach(id => {
        const comp = M.COMPOUNDS[id], n = dUnits(id);
        let split = 0;
        if (comp.kind === 'weak' && n) { const c = M.concentration(s, id); split = Math.round(n * M.splitOf(c, comp.ka) / c); }
        for (let u = 0; u < n; u++) {
          const list = u < split ? comp.split : comp.parts;
          let j = 0;
          list.forEach(([sp, k]) => { for (let i = 0; i < k; i++) out.push({ key: id + ':' + u + ':' + (u < split ? 's' : '') + j++, sp, unit: id + ':' + u, id }); });
        }
      });
      return out;
    }
    /** The crystals on the bottom: { id, units, x0 } per compound with solid left. */
    function crystals() {
      const list = Object.keys(s.amounts).filter(id => units(id) - dUnits(id) > 0);
      return list.map((id, i) => ({ id, units: units(id) - dUnits(id), slot: i, of: list.length }));
    }
    function layout(w, h) {
      const top = freeTop(ctx.stageEl) + 8;
      const box = { x: 10, y: top, w: w - 20, h: h - top - 10 };
      const r = Math.max(5, Math.min(11, Math.min(box.w, box.h) / 42));
      const liq = box.h * Math.min(1, s.waterL / ZMAX);
      return { w, h, box, r, liquid: { x: box.x + 4, y: box.y + box.h - liq, w: box.w - 8, h: liq } };
    }
    const toXY = (p, L) => [L.x + 10 + p.u * (L.w - 20), L.y + 10 + p.v * Math.max(1, L.h - 20)];
    function sync(dt) {
      const want = expected(), keys = new Set(want.map(x => x.key));
      for (const k of [...parts.keys()]) if (!keys.has(k)) parts.delete(k);
      const cr = crystals();
      want.forEach(x => {
        if (parts.has(x.key)) return;
        const c0 = cr.find(c => c.id === x.id);
        const u0 = c0 ? (c0.slot + 0.5) / c0.of : M.COMPOUNDS[x.id].liquid ? 0.5 : 0.3 + Math.random() * 0.4;
        const spread = ctx.reduce ? 1 : 0.3;
        parts.set(x.key, { ...x, u: Math.min(0.97, Math.max(0.03, ctx.reduce ? Math.random() : u0 + (Math.random() - 0.5) * spread)),
          v: ctx.reduce ? Math.random() * 0.85 : M.COMPOUNDS[x.id].liquid ? Math.random() * 0.2 : 0.55 + Math.random() * 0.3, vu: (Math.random() - 0.5) * 0.3, vv: -0.1 - Math.random() * 0.15 });
      });
      if (ctx.reduce || dt <= 0) return;
      parts.forEach(p => {
        p.vu += (Math.random() - 0.5) * 0.9 * dt; p.vv += (Math.random() - 0.5) * 0.9 * dt;
        p.vu = Math.max(-0.18, Math.min(0.18, p.vu * 0.995)); p.vv = Math.max(-0.18, Math.min(0.18, p.vv * 0.995));
        p.u += p.vu * dt; p.v += p.vv * dt;
        if (p.u < 0) { p.u = 0; p.vu = Math.abs(p.vu); } if (p.u > 1) { p.u = 1; p.vu = -Math.abs(p.vu); }
        if (p.v < 0) { p.v = 0; p.vv = Math.abs(p.vv); } if (p.v > 0.85) { p.v = 0.85; p.vv = -Math.abs(p.vv); }
      });
    }
    function draw(c, w, h, dt) {
      time += dt;
      if (w < 120 || h < 120) return;
      geo = layout(w, h);
      sync(dt);
      since += dt; if (since > 0.25) { since = 0; refresh(); }
      const P = colors(), g = geo, L = g.liquid;
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      D.rr(c, g.box.x, g.box.y, g.box.w, g.box.h, 18); c.fillStyle = P.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = P.line; c.stroke();
      if (L.h > 0) {
        c.save(); D.rr(c, g.box.x, g.box.y, g.box.w, g.box.h, 18); c.clip();
        const gr = c.createLinearGradient(0, L.y, 0, L.y + L.h); gr.addColorStop(0, WATER + '0.28)'); gr.addColorStop(1, WATER + '0.5)');
        c.fillStyle = gr; c.fillRect(L.x - 4, L.y, L.w + 8, L.h + 4); c.restore();
        c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(L.x, L.y, L.w, 2);
      }
      D.text(c, t('zoom.volume', { l: s.waterL.toFixed(2) }), g.box.x + 12, g.box.y + 16, { color: P.muted, size: 12 });
      // the crystals
      crystals().forEach(cr => {
        const comp = M.COMPOUNDS[cr.id], list = [];
        for (let u = 0; u < Math.min(cr.units, 30); u++) comp.parts.forEach(([sp, k]) => { for (let i = 0; i < k; i++) list.push(sp); });
        const cols = Math.max(2, Math.ceil(Math.sqrt(list.length * 1.6))), cell = g.r * 2.3;
        const cx = L.x + ((cr.slot + 0.5) / cr.of) * L.w, x0 = cx - (cols * cell) / 2 + cell / 2;
        list.forEach((sp, i) => particle(c, D, sp, x0 + (i % cols) * cell, g.box.y + g.box.h - 12 - g.r - Math.floor(i / cols) * cell, g.r, { charges: false, chargeColors }));
        D.pill(c, cx, g.box.y + g.box.h - 18 - g.r * 2 - Math.ceil(list.length / cols) * cell, hideName ? t('zoom.crystalHidden') : t('zoom.crystal', { name: t('c.' + cr.id) }), P.line, { size: 11 });
      });
      // the free particles, and the chosen one's partners
      const selUnit = selected && parts.has(selected) ? parts.get(selected).unit : null;
      const pos = {};
      parts.forEach((p, k) => { pos[k] = toXY(p, L); });
      if (selUnit) {
        const mates = [...parts.values()].filter(p => p.unit === selUnit);
        c.save(); c.setLineDash([5, 5]); c.strokeStyle = P.text; c.lineWidth = 2;
        mates.forEach((p, i) => { if (i) { const a = pos[mates[0].key], b = pos[p.key]; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); } });
        c.restore();
      }
      parts.forEach((p, k) => particle(c, D, p.sp, pos[k][0], pos[k][1], g.r, { charges, chargeColors, ring: selUnit && p.unit === selUnit ? P.text : null }));
    }

    // ---------------------------------------------------------------------------------- the pointer and keys
    function hit(x, y) {
      if (!geo) return null;
      let best = null, bd = 1e9;
      parts.forEach((p, k) => { const [px, py] = toXY(p, geo.liquid), d = Math.hypot(x - px, y - py); if (d < bd) { bd = d; best = k; } });
      return bd <= geo.r * 2.2 ? best : null;
    }
    function selectKey(k) {
      selected = k; changed(); refresh();
      if (k) ctx.announce(ui.pickOut.textContent);
    }
    function down(x, y) { selectKey(hit(x, y)); }
    function key(ev) {
      const k = ev.key.toLowerCase();
      if (k === 'a') { ev.preventDefault(); addUnits(ev.shiftKey ? 5 : 1); }
      else if (k === 'x') { ev.preventDefault(); takeOut(); }
      else if (k === 'w') { ev.preventDefault(); water('add'); }
      else if (k === 'd') { ev.preventDefault(); water('drain'); }
      else if (k === 'e') { ev.preventDefault(); water('evap'); }
      else if (k === 'n') {
        ev.preventDefault();
        const ks = [...parts.keys()];
        if (!ks.length) { ctx.announce(t('zoom.none')); return; }
        selectKey(ks[(ks.indexOf(selected) + 1) % ks.length]);
      } else if (ev.key === 'Escape') selectKey(null);
    }

    // ---------------------------------------------------------------------------------- in words
    function counts() {
      const n = {};
      expected().forEach(x => { n[x.sp] = (n[x.sp] || 0) + 1; });
      return n;
    }
    function countWords() {
      const n = counts(), ks = Object.keys(n);
      if (!ks.length) return t('zoom.none');
      return t('zoom.free', { list: ks.map(k => n[k] + ' ' + SP[k]).join(', ') });
    }
    function describe() {
      const out = [t('zoom.volume', { l: s.waterL.toFixed(2) }), countWords()];
      crystals().forEach(cr => out.push(hideName ? t('zoom.crystalLeftHidden', { n: cr.units }) : t('zoom.crystalLeft', { n: cr.units, name: t('c.' + cr.id) })));
      const k = M.conductivity(s);
      out.push(t('desc.bulb', { b: t('bulb.' + M.bulbWord(k)), k: kappaText(k) }));
      return out.map(x => x.replace(/[.]$/, '')).join('. ') + '.';
    }
    function infoWords(id) {
      const comp = M.COMPOUNDS[id];
      return t('info.' + comp.kind, { name: t('c.' + id), f: fmla(comp.formula) });
    }
    function ratioWords(id) {
      const comp = M.COMPOUNDS[id];
      if (comp.kind !== 'ionic') return t(comp.kind === 'weak' ? 'ratio.weak' : 'ratio.molecular', { f: fmla(comp.formula) });
      return t('ratio.ionic', { f: fmla(comp.formula), list: comp.parts.map(([sp, n]) => n + ' ' + SP[sp]).join(t('and')), n: M.particlesPerUnit(id) });
    }

    // ---------------------------------------------------------------------------------- the side panel
    function build() {
      const pc = ctx.panel(t('panel.compound'));
      ui.chooser = ctx.seg(pc, { label: t('panel.compound'), value: pick, items: M.SHELF.map(id => ({ id, text: t('c.' + id) })), change: choose });
      ui.chooserEl = pc.querySelector('.seg'); ui.chooserEl.classList.add('ss-compounds');
      ui.chooserEl.querySelectorAll('button').forEach((b, i) => { b.dataset.c = M.SHELF[i]; });
      ui.info = el('p', { class: 'ss-out', 'data-out': 'info' }); pc.appendChild(ui.info);
      ui.ratio = el('p', { class: 'meta', style: 'margin:0', 'data-out': 'ratio' }); pc.appendChild(ui.ratio);
      const ra = el('div', { class: 'row' }); pc.appendChild(ra);
      ui.add1 = ctx.button(ra, t('ctl.add1'), () => addUnits(1)); ui.add1.dataset.k = 'add1';
      ui.add5 = ctx.button(ra, t('ctl.add5'), () => addUnits(5)); ui.add5.dataset.k = 'add5';
      ui.out = ctx.button(ra, t('ctl.takeOut'), takeOut); ui.out.dataset.k = 'take-out';
      pc.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('zoom.unit') }));

      const pw = ctx.panel(t('panel.water'));
      const rw = el('div', { class: 'row ss-steps' }); pw.appendChild(rw);
      ui.wAdd = ctx.button(rw, t('ctl.wAdd'), () => water('add')); ui.wAdd.dataset.k = 'w-add';
      ui.wDrain = ctx.button(rw, t('ctl.wDrain'), () => water('drain')); ui.wDrain.dataset.k = 'w-drain';
      ui.wEvap = ctx.button(rw, t('ctl.wEvap'), () => water('evap')); ui.wEvap.dataset.k = 'w-evap';

      const pb = ctx.panel(t('panel.bars'));
      ui.bars = el('div', { class: 'ss-bars', role: 'list', 'data-out': 'bars' }); pb.appendChild(ui.bars);
      ui.nums = ctx.check(pb, t('ctl.numbers'), numbers, v => { numbers = v; refresh(); }); ui.nums.dataset.k = 'numbers';
      ui.count = el('p', { class: 'meta', style: 'margin:0', 'data-out': 'count' }); pb.appendChild(ui.count);

      const pt = ctx.panel(t('panel.tester'));
      ui.bulb = el('p', { class: 'ss-out', 'data-out': 'bulb' }); pt.appendChild(ui.bulb);
      ui.kappa = el('p', { class: 'meta', style: 'margin:0', 'data-out': 'kappa' }); pt.appendChild(ui.kappa);

      const ps = ctx.panel(t('panel.show'));
      ui.charges = ctx.check(ps, t('ctl.charges'), charges, v => { charges = v; }); ui.charges.dataset.k = 'charges';
      ui.colors = ctx.check(ps, t('ctl.chargeColors'), chargeColors, v => { chargeColors = v; }); ui.colors.dataset.k = 'charge-colors';
      ps.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('zoom.colorsNote') }));
      ui.pickOut = el('p', { class: 'meta', style: 'margin:0', 'data-out': 'picked', text: t('zoom.tapNote') }); ps.appendChild(ui.pickOut);

      const pp = ctx.panel(t('panel.table'));
      ui.table = el('div', { class: 'ss-table', role: 'group', 'aria-label': t('panel.table') });
      ui.cells = [];
      for (let z = 1; z <= 20; z++) {
        const [sym, r, col] = PT[z];
        const cell = el('span', { class: 'ss-cell' + (METALS.includes(z) ? ' metal' : ''), 'data-el': sym, style: `grid-row:${r};grid-column:${col}`, title: sym }, [el('b', { text: sym })]);
        ui.table.appendChild(cell); ui.cells.push(cell);
      }
      pp.appendChild(ui.table);
      ui.metals = el('p', { class: 'meta', style: 'margin:0', 'data-out': 'metals' }); pp.appendChild(ui.metals);
      pp.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('table.key') }));

      const pd = el('div', { class: 'row' }); ctx.side.appendChild(pd);
      ctx.button(pd, t('ctl.describe'), () => { const d = describe(); ctx.announce(d); ctx.say(d); ui.said.textContent = d; }).dataset.k = 'describe';
      ui.said = el('p', { class: 'meta', style: 'margin:0', 'data-out': 'said' }); ctx.side.appendChild(ui.said);
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.zoom') }));
    }
    function refresh() {
      if (!ui.info) return;
      const shown = hideName ? null : pick;
      ui.info.textContent = shown ? infoWords(shown) : t('info.hidden');
      ui.ratio.textContent = shown ? ratioWords(shown) : '';
      [ui.add1, ui.add5, ui.out, ui.wAdd, ui.wDrain, ui.wEvap].forEach(b => { b.disabled = locked; });
      ui.chooserEl.querySelectorAll('button').forEach(b => { b.disabled = locked; if (hideName) b.setAttribute('aria-pressed', 'false'); });
      // the bars: one per kind of particle, mol/L
      const sp = M.species(s), n = counts(), ks = Object.keys(sp);
      const top = Math.max(1, ...ks.map(k => sp[k]));
      ui.bars.replaceChildren(...ks.map(k => el('div', { class: 'ss-bar', role: 'listitem', 'data-sp': k, 'aria-label': t('bar.label', { sp: SP[k], m: f2(sp[k]), n: n[k] || 0 }) }, [
        el('span', { class: 'ss-bar-name', text: SP[k] }),
        el('span', { class: 'ss-bar-track' }, [el('span', { class: 'ss-bar-fill' + (M.SPECIES[k].charge > 0 ? ' pos' : M.SPECIES[k].charge < 0 ? ' neg' : ''), style: `width:${Math.max(2, (sp[k] / top) * 100)}%` })]),
        el('span', { class: 'ss-bar-num', text: numbers ? f2(sp[k]) : '' }),
      ])));
      if (!ks.length) ui.bars.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('bars.none') }));
      ui.count.textContent = countWords();
      const k = M.conductivity(s);
      ui.bulb.textContent = t('out.bulb', { b: t('bulb.' + M.bulbWord(k)) });
      ui.kappa.textContent = t('out.kappa', { k: kappaText(k) });
      // the periodic table: the chosen compound's elements lit
      const lit = shown ? M.COMPOUNDS[shown].elements : [];
      ui.cells.forEach(c => c.classList.toggle('on', lit.includes(c.dataset.el)));
      ui.metals.textContent = shown ? t('table.these', { list: lit.map(e => e + ' (' + t(METALS.includes(PT.findIndex(x => x && x[0] === e)) ? 'metal' : 'nonmetal') + ')').join(', ') }) : '';
      // the chosen particle
      if (selected && parts.has(selected)) {
        const p = parts.get(selected), mates = [...parts.values()].filter(x => x.unit === p.unit && x.key !== p.key);
        ui.pickOut.textContent = t('pick.one', { sp: SP[p.sp], name: hideName ? t('info.mystery') : t('c.' + p.id), list: mates.length ? mates.map(x => SP[x.sp]).join(', ') : t('pick.alone') });
      } else ui.pickOut.textContent = t('zoom.tapNote');
      if (ctx.stageEl) ctx.stageEl.canvas.setAttribute('aria-label', t('bench.zoom') + ' ' + describe());
    }

    build();
    ctx.stageEl = ctx.stage({ draw, down, key, label: t('bench.zoom') });
    refresh();
    return {
      stop() { ctx.stageEl.stop(); },
      /** A challenge's start: { amounts: { id: units }, waterL, lock, hideName, pick } */
      set(o) {
        if (o.amounts) { s = M.makeState(o.waterL || 1); Object.keys(o.amounts).forEach(id => M.add(s, id, o.amounts[id] * UNIT)); parts.clear(); }
        if (o.lock != null) locked = !!o.lock;
        if (o.hideName != null) hideName = !!o.hideName;
        if (o.pick) { pick = o.pick; ui.chooser.set(pick); }
        changed(); refresh();
      },
      ask(fields) { answers = askPanel(ctx, fields); },
      answers: () => answers(),
      state: () => {
        const u = {}; Object.keys(s.amounts).forEach(id => { u[id] = units(id); });
        const k = M.conductivity(s);
        return { waterL: s.waterL, units: u, species: M.species(s), kappa: k, bulb: M.bulbWord(k), counts: counts() };
      },
      debug: () => ({ screen: 'zoom', pick, s: M.copy(s), charges, chargeColors, numbers, locked, hideName, selected, selectedUnit: selected && parts.has(selected) ? parts.get(selected).unit : null,
        particles: geo ? [...parts.entries()].map(([k, p]) => ({ key: k, sp: p.sp, unit: p.unit, xy: toXY(p, geo.liquid).map(Math.round) })) : [],
        crystals: crystals(), described: describe(), geo: geo && { box: geo.box, r: geo.r, liquid: geo.liquid } }),
    };
  }

  // ================================================================================================ the water
  /** A water molecule (Å): oxygen, two hydrogens 0.96 Å away and 104.5° apart. */
  const WATER3D = { atoms: [['O', 0, -0.2, 0], ['H', 0.757, 0.386, 0], ['H', -0.757, 0.386, 0]], bonds: [[0, 1], [0, 2]] };
  /**
   * Table sugar in 3D, a simplified shape (Å): its 12 carbons and 11 oxygens in the right places relative to each other,
   * a six-membered ring (glucose's part) and a five-membered ring (fructose's part) joined by one oxygen, each OH group
   * with its hydrogen; the hydrogens on carbon are left out so the rings stay readable. Not measured coordinates.
   */
  const SUGAR3D = (() => {
    const atoms = [], bonds = [];
    const add = (e, x, y, z) => { atoms.push([e, x, y, z]); return atoms.length - 1; };
    const ring = (cx, cz, r, n, a0, names) => names.map((e, i) => { const a = a0 + (i * 2 * Math.PI) / n; return add(e, cx + r * Math.cos(a), r * Math.sin(a) * 0.95, cz + r * Math.sin(a) * 0.3 + (i % 2 ? 0.25 : -0.25)); });
    const out = (i, c, e, len, lift) => {
      const [, x, y, z] = atoms[i], dx = x - c[0], dy = y - c[1], dz = z - c[2], L = Math.hypot(dx, dy, dz) || 1;
      const j = add(e, x + (dx / L) * len, y + (dy / L) * len, z + (dz / L) * len + lift); bonds.push([i, j]); return j;
    };
    const oh = (i, c, lift) => { const o = out(i, c, 'O', 1.43, lift); out(o, c, 'H', 0.96, lift * 0.5); return o; };
    // glucose's ring: C1 (by the bridge), O5, C5, C4, C3, C2
    const r1 = ring(-1.9, 0, 1.45, 6, 0, ['C', 'O', 'C', 'C', 'C', 'C']), c1 = [-1.9, 0, 0];
    r1.forEach((a, i) => bonds.push([a, r1[(i + 1) % 6]]));
    const c6 = out(r1[2], c1, 'C', 1.52, 0.6); oh(c6, c1, 0.4);
    oh(r1[3], c1, -0.6); oh(r1[4], c1, 0.6); oh(r1[5], c1, -0.6);
    // fructose's ring: C2' (by the bridge), C3', C4', C5', O
    const r2 = ring(2.0, 0.3, 1.2, 5, Math.PI, ['C', 'C', 'C', 'C', 'O']), c2 = [2.0, 0, 0.3];
    r2.forEach((a, i) => bonds.push([a, r2[(i + 1) % 5]]));
    const c1p = out(r2[0], c2, 'C', 1.52, -0.9); oh(c1p, c2, -0.5);
    oh(r2[1], c2, 0.6); oh(r2[2], c2, -0.6);
    const c6p = out(r2[3], c2, 'C', 1.52, 0.6); oh(c6p, c2, 0.4);
    // the oxygen that joins them
    const a = atoms[r1[0]], b = atoms[r2[0]], o = add('O', (a[1] + b[1]) / 2, (a[2] + b[2]) / 2 + 0.3, (a[3] + b[3]) / 2 + 0.7);
    bonds.push([r1[0], o], [o, r2[0]]);
    // centred
    const m = [1, 2, 3].map(k => atoms.reduce((s, x) => s + x[k], 0) / atoms.length);
    atoms.forEach(x => { x[1] -= m[0]; x[2] -= m[1]; x[3] -= m[2]; });
    return { atoms, bonds };
  })();
  function mountWater(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    let temp = 25, stir = 0, paused = false, partialW = true, partialS = false;
    let mols = [], ions = [], time = 0, geo = null, since = 1, accum = { salt: 0, sugar: 0 }, carry = null, puzzle = null, stepLeft = 0;
    let view = { yaw: 0.6, pitch: 0.3, spin: true, mol: 'water', style: 'balls' }, highlight = false;
    const ui = {};
    const rate = kind => M.dissolveRate(kind === 'salt' ? 'nacl' : 'sucrose', temp, stir);
    const factor = () => Math.pow(2, (temp - 25) / 10) * (1 + stir);
    const left = kind => ions.filter(p => p.kind === kind && p.crystal).length;
    const free = kind => ions.filter(p => p.kind === kind && !p.crystal);
    const has = kind => ions.some(p => p.kind === kind);

    function layout(w, h) {
      const top = freeTop(ctx.stageEl) + 4;
      const r = Math.max(6, Math.min(13, Math.min(w, h - top) / 40));
      return { w, h, top, r, area: { x: 8, y: top + 8, w: w - 16, h: h - top - 16 }, bins: { salt: { x: 14, y: top + 12, w: 92, h: 50 }, sugar: { x: w - 106, y: top + 12, w: 92, h: 50 } } };
    }
    function seedWaters() {
      if (!geo) return;
      const a = geo.area, n = Math.max(28, Math.min(64, Math.round((a.w * a.h) / 2600)));
      while (mols.length < n) mols.push({ x: a.x + Math.random() * a.w, y: a.y + 60 + Math.random() * (a.h - 60), a: Math.random() * 6.28, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, bound: null });
    }
    /** Drops a crystal: salt is a 4 x 4 block of alternating sodium and chloride ions, sugar a 3 x 3 block of molecules. */
    function addCrystal(kind, at) {
      if (puzzle || !geo) return;
      if (has(kind)) { ctx.toast(t('water.already')); return; }
      const g = geo, n = kind === 'salt' ? 4 : 3, cell = kind === 'salt' ? g.r * 2.3 : g.r * 4.2, cellY = kind === 'salt' ? cell : g.r * 2.8;
      const cx = at ? at[0] : g.w * (kind === 'salt' ? 0.27 : 0.72), cy = at ? at[1] : g.area.y + g.area.h * (kind === 'salt' ? 0.55 : 0.72);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const sp = kind === 'salt' ? ((i + j) % 2 ? 'Cl-' : 'Na+') : 'sucrose';
        ions.push({ kind, sp, crystal: true, gi: i, gj: j, x: cx + (i - (n - 1) / 2) * cell, y: cy + (j - (n - 1) / 2) * cellY, vx: 0, vy: 0, shell: [] });
      }
      accum[kind] = 0; ctx.sfx('click'); since = 1;
      ctx.announce(t('say.crystal.' + kind));
    }
    function removeKind(kind) {
      ions.filter(p => p.kind === kind).forEach(p => p.shell.forEach(m => { m.bound = null; }));
      ions = ions.filter(p => p.kind !== kind); since = 1;
      ctx.announce(t(kind === 'salt' ? 'say.saltOut' : 'say.sugarOut'));
    }
    /** One particle leaves its crystal: the one with the fewest neighbours (a corner first), and water wraps it. */
    function pullOne(kind) {
      const inC = ions.filter(p => p.kind === kind && p.crystal);
      if (!inC.length) return;
      const at = new Set(inC.map(p => p.gi + ',' + p.gj));
      const nb = p => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => at.has((p.gi + a) + ',' + (p.gj + b))).length;
      inC.sort((a, b) => nb(a) - nb(b) || (b.y - a.y));
      const p = inC[0];
      p.crystal = false;
      const cx = inC.reduce((s, q) => s + q.x, 0) / inC.length, cy = inC.reduce((s, q) => s + q.y, 0) / inC.length;
      const d = Math.hypot(p.x - cx, p.y - cy) || 1;
      p.vx = ((p.x - cx) / d) * 50; p.vy = ((p.y - cy) / d) * 50 - 10;
      const want = kind === 'salt' ? 4 : 3;
      const freeW = mols.filter(m => !m.bound).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
      p.shell = freeW.slice(0, want);
      p.shell.forEach((m, i) => { m.bound = { ion: p, slot: (i / want) * Math.PI * 2 + Math.random() * 0.4 }; });
    }
    function step(dt) {
      if (!geo) return;
      const a = geo.area, sp = (0.5 + (temp - 5) / 60) * 70;
      ['salt', 'sugar'].forEach(kind => {
        if (!left(kind)) return;
        accum[kind] += rate(kind) * dt * 0.6;
        while (accum[kind] >= 1) { accum[kind] -= 1; pullOne(kind); }
      });
      const cx = a.x + a.w / 2, cy = a.y + a.h / 2;
      const swirl = (m, k) => { if (!stir) return; const dx = m.x - cx, dy = m.y - cy; m.vx += -dy * stir * 0.25 * k * dt; m.vy += dx * stir * 0.25 * k * dt; };
      const wander = (m, lim) => {
        m.vx += (Math.random() - 0.5) * sp * 4 * dt; m.vy += (Math.random() - 0.5) * sp * 4 * dt;
        const v = Math.hypot(m.vx, m.vy), max = lim * (1 + stir * 0.5); if (v > max) { m.vx *= max / v; m.vy *= max / v; }
        m.x += m.vx * dt; m.y += m.vy * dt;
        if (m.x < a.x + 6) { m.x = a.x + 6; m.vx = Math.abs(m.vx); } if (m.x > a.x + a.w - 6) { m.x = a.x + a.w - 6; m.vx = -Math.abs(m.vx); }
        if (m.y < a.y + 66) { m.y = a.y + 66; m.vy = Math.abs(m.vy); } if (m.y > a.y + a.h - 6) { m.y = a.y + a.h - 6; m.vy = -Math.abs(m.vy); }
      };
      ions.forEach(p => { if (!p.crystal) { swirl(p, 1); wander(p, sp * 0.6); } });
      mols.forEach(m => {
        if (m.bound) {
          const p = m.bound.ion, d = geo.r * (p.kind === 'salt' ? 2.1 : 2.9);
          m.bound.slot += dt * 0.6;
          m.x = p.x + Math.cos(m.bound.slot) * d; m.y = p.y + Math.sin(m.bound.slot) * d;
          const q = M.SPECIES[p.sp].charge;
          // oxygen toward a + ion: the hydrogens point away; a hydrogen toward a - ion
          m.a = q > 0 ? m.bound.slot : q < 0 ? m.bound.slot + Math.PI : m.bound.slot + Math.PI * 0.5;
        } else { swirl(m, 1); wander(m, sp); m.a += (Math.random() - 0.5) * 6 * dt * (sp / 50); }
      });
      if (puzzle) puzzle.forEach(pw => { const m = pw.mol; m.x = pw.ion.x + Math.cos(pw.slot) * geo.r * 2.4; m.y = pw.ion.y + Math.sin(pw.slot) * geo.r * 2.4; m.a = pw.oxygenIn ? pw.slot : pw.slot + Math.PI; });
    }
    function draw(c, w, h, dt) {
      time += dt;
      if (w < 120 || h < 140) return;
      geo = layout(w, h);
      seedWaters();
      if (paused) { if (stepLeft > 0) { const d = Math.min(stepLeft, 0.05); stepLeft -= d; step(d); } }
      else if (!ctx.reduce) step(dt);
      else step(0.001);   // (reduced motion: the dissolving still goes on, the molecules barely move)
      if (ctx.reduce && !paused) ['salt', 'sugar'].forEach(kind => { if (left(kind)) { accum[kind] += rate(kind) * dt * 0.6; while (accum[kind] >= 1) { accum[kind] -= 1; pullOne(kind); } } });
      since += dt; if (since > 0.25) { since = 0; refresh(); }
      const P = colors(), g = geo;
      const bg = c.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, WATER + '0.22)'); bg.addColorStop(1, WATER + '0.42)');
      c.fillStyle = P.card; c.fillRect(0, 0, w, h); c.fillStyle = bg; c.fillRect(0, 0, w, h);
      // the bins
      if (!puzzle) ['salt', 'sugar'].forEach(kind => {
        const b = g.bins[kind];
        D.rr(c, b.x, b.y, b.w, b.h, 12); c.fillStyle = P.card; c.fill(); c.lineWidth = 2; c.strokeStyle = P.line; c.stroke();
        D.text(c, t('bin.' + kind), b.x + b.w / 2, b.y + b.h - 12, { color: P.text, size: 12, weight: 800, align: 'center' });
        if (kind === 'salt') { particle(c, D, 'Na+', b.x + b.w / 2 - 9, b.y + 17, 7, {}); particle(c, D, 'Cl-', b.x + b.w / 2 + 9, b.y + 17, 7, {}); }
        else particle(c, D, 'sucrose', b.x + b.w / 2, b.y + 17, 8, {});
      });
      // the water molecules, then the ions and sugar
      mols.forEach(m => { if (!puzzle || !puzzle.some(p => p.mol === m)) waterMol(c, D, m.x, m.y, m.a, g.r, { partial: partialW }); });
      ions.forEach(p => {
        if (highlight && p.sp === 'sucrose') { c.save(); c.fillStyle = 'rgba(255,210,63,0.45)'; c.beginPath(); c.ellipse(p.x, p.y, g.r * 2.4, g.r * 1.7, 0, 0, Math.PI * 2); c.fill(); c.lineWidth = 2; c.strokeStyle = '#C99A00'; c.stroke(); c.restore(); }
        particle(c, D, p.sp, p.x, p.y, p.kind === 'salt' ? g.r : g.r * 1.1, { charges: true });
        if (p.sp === 'sucrose' && partialS) {
          c.save(); c.font = '800 ' + Math.max(9, Math.round(g.r * 0.75)) + 'px ' + Lab.FONT; c.textAlign = 'center';
          c.fillStyle = '#1D4E8F'; c.fillText('δ' + MINUS, p.x - g.r * 1.3, p.y - g.r * 0.9); c.fillText('δ' + MINUS, p.x + g.r * 1.4, p.y + g.r * 1.2);
          c.fillStyle = '#A3271C'; c.fillText('δ+', p.x - g.r * 1.6, p.y + g.r * 1.3); c.fillText('δ+', p.x + g.r * 1.6, p.y - g.r * 1.0); c.restore();
        }
      });
      if (puzzle) puzzle.forEach((pw, i) => waterMol(c, D, pw.mol.x, pw.mol.y, pw.mol.a, g.r * 1.15, { partial: partialW, num: i + 1 }));
      if (carry) particle(c, D, carry.kind === 'salt' ? 'Na+' : 'sucrose', carry.x, carry.y, g.r * 1.3, { ring: P.text });
      if (paused) D.pill(c, w / 2, g.area.y + g.area.h - 16, t('water.paused'), P.line, { size: 12 });
    }

    // ---------------------------------------------------------------------------------- the challenge's puzzle
    /** Three water molecules round a sodium ion and three round a chloride ion, each turned one way or the other. */
    function makePuzzle(flips) {
      if (!geo) return;
      ions = []; mols.forEach(m => { m.bound = null; });
      const g = geo, na = { kind: 'puzzle', sp: 'Na+', crystal: true, x: g.w * 0.3, y: g.area.y + g.area.h * 0.6, shell: [] }, cl = { kind: 'puzzle', sp: 'Cl-', crystal: true, x: g.w * 0.7, y: g.area.y + g.area.h * 0.6, shell: [] };
      ions.push(na, cl);
      const spare = mols.slice(0, 6);
      puzzle = spare.map((m, i) => { m.bound = { ion: i < 3 ? na : cl, slot: 0 }; return { mol: m, ion: i < 3 ? na : cl, slot: -Math.PI / 2 + (i % 3) * 2.094, oxygenIn: !!flips[i] }; });
      since = 1;
    }
    let pendingPuzzle = null;
    function flip(i) {
      if (!puzzle || !puzzle[i]) return;
      puzzle[i].oxygenIn = !puzzle[i].oxygenIn; ctx.sfx('click'); since = 1;
      ctx.announce(t('puzzle.one', { n: i + 1, ion: t(puzzle[i].ion.sp === 'Na+' ? 'ion.na' : 'ion.cl'), end: t(puzzle[i].oxygenIn ? 'end.oxygen' : 'end.hydrogen') }));
    }

    // ---------------------------------------------------------------------------------- the pointer and keys
    function inBin(x, y) { if (!geo || puzzle) return null; for (const k of ['salt', 'sugar']) { const b = geo.bins[k]; if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return k; } return null; }
    function down(x, y) {
      if (puzzle) {
        let best = -1, bd = 1e9;
        puzzle.forEach((pw, i) => { const d = Math.hypot(x - pw.mol.x, y - pw.mol.y); if (d < bd) { bd = d; best = i; } });
        if (best >= 0 && bd < geo.r * 2.2) flip(best);
        return;
      }
      const b = inBin(x, y); if (b) carry = { kind: b, x, y };
    }
    function move(x, y) { if (carry) { carry.x = x; carry.y = y; } }
    function up(x, y) {
      if (!carry) return;
      const k = carry.kind; carry = null;
      if (inBin(x, y)) return;
      addCrystal(k, [Math.max(geo.area.x + 60, Math.min(geo.area.x + geo.area.w - 60, x)), Math.max(geo.area.y + 110, Math.min(geo.area.y + geo.area.h - 50, y))]);
    }
    function key(ev) {
      const k = ev.key.toLowerCase();
      if (puzzle && /^[1-6]$/.test(ev.key)) { ev.preventDefault(); flip(+ev.key - 1); return; }
      if (k === 's') { ev.preventDefault(); addCrystal('salt'); }
      else if (k === 'u') { ev.preventDefault(); addCrystal('sugar'); }
      else if (k === ' ') { ev.preventDefault(); setPaused(!paused); }
      else if (k === '.') { ev.preventDefault(); doStep(); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); setTemp(temp + 5); }
      else if (ev.key === 'ArrowDown') { ev.preventDefault(); setTemp(temp - 5); }
      else if (ev.key === 'ArrowRight') { ev.preventDefault(); setStir(stir + 1); }
      else if (ev.key === 'ArrowLeft') { ev.preventDefault(); setStir(stir - 1); }
    }
    function setTemp(v) { temp = Math.max(5, Math.min(95, v)); if (ui.temp) ui.temp.set(temp); since = 1; ctx.announce(t('say.temp', { t: temp })); }
    function setStir(v) { stir = Math.max(0, Math.min(3, v)); if (ui.stir) ui.stir.set(stir); since = 1; ctx.announce(t('say.stir', { s: t('stir.' + stir) })); }
    function setPaused(v) { paused = v; if (ui.pause) ui.pause.textContent = t(paused ? 'ctl.play' : 'ctl.pause'); since = 1; ctx.announce(t(paused ? 'water.paused' : 'water.going')); }
    function doStep() { if (!paused) setPaused(true); stepLeft += 0.5; }

    // ---------------------------------------------------------------------------------- the 3D water molecule
    // Oxygen at the middle, the hydrogens 0.96 Å away at 104.5° apart (in Å: ±0.757 across, 0.586 down); turned by yaw
    // and pitch and drawn far atoms first.
    function draw3d() {
      const cv = ui.mol3d; if (!cv || !cv.isConnected) return;
      const W = cv.clientWidth || 200, H = cv.clientHeight || 120, d = Math.min(2, window.devicePixelRatio || 1);
      if (cv.width !== Math.round(W * d)) { cv.width = Math.round(W * d); cv.height = Math.round(H * d); }
      const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
      const P = colors(); c.fillStyle = P.card; c.fillRect(0, 0, W, H);
      if (view.spin && !ctx.reduce) view.yaw += 0.012;
      const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), spp = Math.sin(view.pitch);
      const m = view.mol === 'sugar' ? SUGAR3D : WATER3D, k = view.mol === 'sugar' ? Math.min(W, H * 1.6) / 10.5 : 52;
      const pts = m.atoms.map(([e, x, y, z]) => {
        const x1 = x * cy + z * sy, z1 = -x * sy + z * cy, y1 = y * cp - z1 * spp, z2 = y * spp + z1 * cp;
        return { e, x: W / 2 + x1 * k, y: H / 2 + y1 * k, z: z2 };
      });
      const fillR = { O: 1.52, C: 1.7, H: 1.2 }, ballR = { O: 0.42, C: 0.42, H: 0.26 };
      const col = e => (e === 'O' ? EL_COLOR.O : e === 'C' ? EL_COLOR.C : '#EDEDE6');
      if (view.style === 'balls') m.bonds.forEach(([a, b]) => Lab.draw.rod(c, pts[a].x, pts[a].y, pts[b].x, pts[b].y, Math.max(3, k * 0.16), '#BDBDB5'));
      pts.map((p, i) => i).sort((a, b) => pts[a].z - pts[b].z).forEach(i => {
        const p = pts[i], r = (view.style === 'balls' ? ballR[p.e] : fillR[p.e] * 0.78) * k;
        Lab.draw.sphere(c, p.x, p.y, r, col(p.e), { shadow: false });
      });
      if (partialW && view.mol === 'water') {
        Lab.draw.text(c, 'δ' + MINUS, pts[0].x, pts[0].y - 34, { color: '#1D4E8F', size: 14, align: 'center', weight: 800 });
        pts.slice(1).forEach(p => Lab.draw.text(c, 'δ+', p.x + (p.x - pts[0].x) * 0.5, p.y + 22, { color: '#A3271C', size: 13, align: 'center', weight: 800 }));
      }
      raf3d = requestAnimationFrame(draw3d);
    }
    let raf3d = 0;

    // ---------------------------------------------------------------------------------- in words
    function describe() {
      const out = [t('water.desc', { t: temp, s: t('stir.' + stir) })];
      ['salt', 'sugar'].forEach(kind => {
        if (!has(kind)) return;
        const f = free(kind);
        if (kind === 'salt') out.push(t('water.saltState', { na: f.filter(p => p.sp === 'Na+').length, cl: f.filter(p => p.sp === 'Cl-').length, left: left('salt') }));
        else out.push(t('water.sugarState', { n: f.length, left: left('sugar') }));
      });
      if (!has('salt') && !has('sugar') && !puzzle) out.push(t('water.noCrystal'));
      if (puzzle) out.push(t('puzzle.state', { list: puzzle.map((pw, i) => (i + 1) + ': ' + t(pw.oxygenIn ? 'end.oxygen' : 'end.hydrogen')).join(', ') }));
      out.push(t('water.speed', { f: factor().toFixed(1) }));
      return out.map(x => x.replace(/[.]$/, '')).join('. ') + '.';
    }

    // ---------------------------------------------------------------------------------- the side panel
    function build() {
      const pc = ctx.panel(t('panel.crystals'));
      const r1 = el('div', { class: 'row' }); pc.appendChild(r1);
      ui.addSalt = ctx.button(r1, t('ctl.saltCrystal'), () => addCrystal('salt')); ui.addSalt.dataset.k = 'salt-crystal';
      ui.addSugar = ctx.button(r1, t('ctl.sugarCrystal'), () => addCrystal('sugar')); ui.addSugar.dataset.k = 'sugar-crystal';
      const r2 = el('div', { class: 'row' }); pc.appendChild(r2);
      ui.outSalt = ctx.button(r2, t('ctl.saltOut'), () => removeKind('salt')); ui.outSalt.dataset.k = 'salt-out';
      ui.outSugar = ctx.button(r2, t('ctl.sugarOut'), () => removeKind('sugar')); ui.outSugar.dataset.k = 'sugar-out';
      ui.state = el('p', { class: 'ss-out', 'data-out': 'state' }); pc.appendChild(ui.state);

      const pm = ctx.panel(t('panel.motion'));
      ui.temp = ctx.slider(pm, { label: t('ctl.temp'), min: 5, max: 95, step: 5, value: temp, format: v => v + ' °C', change: v => { temp = v; since = 1; } });
      ui.temp.input.dataset.k = 'temp';
      ui.stir = ctx.slider(pm, { label: t('ctl.stir'), min: 0, max: 3, step: 1, value: stir, format: v => t('stir.' + v), change: v => { stir = v; since = 1; } });
      ui.stir.input.dataset.k = 'stir';
      ui.speed = el('p', { class: 'ss-out', 'data-out': 'speed' }); pm.appendChild(ui.speed);
      ui.speedNote = el('p', { class: 'meta', style: 'margin:0', 'data-out': 'speed-note' }); pm.appendChild(ui.speedNote);
      const rp = el('div', { class: 'row' }); pm.appendChild(rp);
      ui.pause = ctx.button(rp, t('ctl.pause'), () => setPaused(!paused)); ui.pause.dataset.k = 'pause';
      ctx.button(rp, t('ctl.step'), doStep).dataset.k = 'step';

      const ps = ctx.panel(t('panel.charges'));
      ui.pw = ctx.check(ps, t('ctl.partialWater'), partialW, v => { partialW = v; }); ui.pw.dataset.k = 'partial-water';
      ui.ps = ctx.check(ps, t('ctl.partialSugar'), partialS, v => { partialS = v; }); ui.ps.dataset.k = 'partial-sugar';
      ui.hl = ctx.check(ps, t('ctl.highlight'), highlight, v => { highlight = v; }); ui.hl.dataset.k = 'highlight';
      ps.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('water.partialNote') }));

      const p3 = ctx.panel(t('panel.mol3d'));
      ui.mol3d = el('canvas', { class: 'ss-3d', tabindex: '0', role: 'img', 'aria-label': t('mol3d.label.water'), 'data-k': 'mol3d' });
      ui.molSeg = ctx.seg(p3, { label: t('mol3d.which'), value: 'water', items: [{ id: 'water', text: t('mol3d.water') }, { id: 'sugar', text: t('mol3d.sugar') }], change: v => { view.mol = v; ui.molNote.textContent = t('mol3d.note.' + v); ui.mol3d.setAttribute('aria-label', t('mol3d.label.' + v)); ctx.announce(t('mol3d.label.' + v)); } });
      p3.lastChild.querySelectorAll('button').forEach((b, i) => { b.dataset.mol = ['water', 'sugar'][i]; });
      p3.appendChild(ui.mol3d);
      ui.styleSeg = ctx.seg(p3, { label: t('mol3d.style'), value: 'balls', items: [{ id: 'balls', text: t('mol3d.balls') }, { id: 'fill', text: t('mol3d.fill') }], change: v => { view.style = v; } });
      p3.lastChild.querySelectorAll('button').forEach((b, i) => { b.dataset.style = ['balls', 'fill'][i]; });
      ui.molNote = el('p', { class: 'meta', style: 'margin:0', text: t('mol3d.note.water') }); p3.appendChild(ui.molNote);
      let last = null;
      ui.mol3d.addEventListener('pointerdown', e => { last = [e.clientX, e.clientY]; view.spin = false; try { ui.mol3d.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } });
      ui.mol3d.addEventListener('pointermove', e => { if (!last) return; view.yaw += (e.clientX - last[0]) * 0.02; view.pitch += (e.clientY - last[1]) * 0.02; last = [e.clientX, e.clientY]; });
      ui.mol3d.addEventListener('pointerup', () => { last = null; });
      ui.mol3d.addEventListener('keydown', e => {
        const k = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.2], ArrowDown: [0, 0.2] }[e.key];
        if (k) { e.preventDefault(); view.spin = false; view.yaw += k[0]; view.pitch += k[1]; ctx.announce(t('mol3d.turned')); }
      });

      const pd = el('div', { class: 'row' }); ctx.side.appendChild(pd);
      ctx.button(pd, t('ctl.describe'), () => { const d = describe(); ctx.announce(d); ctx.say(d); ui.said.textContent = d; }).dataset.k = 'describe';
      ui.said = el('p', { class: 'meta', style: 'margin:0', 'data-out': 'said' }); ctx.side.appendChild(ui.said);
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.water') }));
    }
    function refresh() {
      if (!ui.state) return;
      const st = [];
      if (has('salt')) st.push(t('water.saltShort', { n: free('salt').length, left: left('salt') }));
      if (has('sugar')) st.push(t('water.sugarShort', { n: free('sugar').length, left: left('sugar') }));
      ui.state.textContent = st.length ? st.join(' ') : t(puzzle ? 'puzzle.note' : 'water.noCrystal');
      ui.speed.textContent = t('water.speed', { f: factor().toFixed(1) });
      ui.speedNote.textContent = temp !== 25 ? t('water.warmNote', { m: (M.solubility('sucrose', temp) * M.COMPOUNDS.sucrose.molarMass / 10).toFixed(0) }) : stir ? t('water.stirNote') : t('water.baseNote');
      [ui.addSalt, ui.addSugar, ui.outSalt, ui.outSugar].forEach(b => { b.disabled = !!puzzle; });
      if (ctx.stageEl) ctx.stageEl.canvas.setAttribute('aria-label', t(puzzle ? 'bench.puzzle' : 'bench.water') + ' ' + describe());
    }

    build();
    ctx.stageEl = ctx.stage({ draw: (c, w, h, dt) => { draw(c, w, h, dt); if (pendingPuzzle && geo) { makePuzzle(pendingPuzzle); pendingPuzzle = null; } }, down, move, up, key, label: t('bench.water') });
    raf3d = requestAnimationFrame(draw3d);
    refresh();
    return {
      stop() { ctx.stageEl.stop(); cancelAnimationFrame(raf3d); },
      /** A challenge's start: { crystal: 'sugar', puzzle: [six booleans: oxygen toward the ion] } */
      set(o) {
        if (o.puzzle) { if (geo) makePuzzle(o.puzzle); else pendingPuzzle = o.puzzle; }
        if (o.crystal) { const go = () => { if (geo) addCrystal(o.crystal); else setTimeout(go, 50); }; go(); }
        since = 1;
      },
      state: () => ({ temp, stir, paused, factor: factor(), saltLeft: left('salt'), sugarLeft: left('sugar'), saltFree: free('salt').length, sugarFree: free('sugar').length,
        puzzle: puzzle ? puzzle.map(pw => ({ ion: pw.ion.sp, oxygenIn: pw.oxygenIn })) : null }),
      debug: () => ({ screen: 'water', temp, stir, paused, partialW, partialS, highlight, mol3d: view.mol, style3d: view.style, sugarAtoms: SUGAR3D.atoms.map(a => a[0]).join(''), factor: factor(), yaw: view.yaw, spin: view.spin, waters: mols.length, bound: mols.filter(m => m.bound).length,
        ions: ions.map(p => ({ sp: p.sp, kind: p.kind, crystal: p.crystal, shell: p.shell.length, x: Math.round(p.x), y: Math.round(p.y),
          facing: p.shell.map(m => { const dx = p.x - m.x, dy = p.y - m.y, toIon = Math.atan2(dy, dx); return Math.cos(m.a - toIon) < 0 ? 'oxygen' : 'hydrogen'; }) })),
        puzzle: puzzle ? puzzle.map(pw => ({ ion: pw.ion.sp, oxygenIn: pw.oxygenIn, x: Math.round(pw.mol.x), y: Math.round(pw.mol.y) })) : null,
        bins: geo && geo.bins, area: geo && geo.area, described: describe() }),
    };
  }

  // ================================================================================================ the mystery
  const LETTERS = ['A', 'B', 'C', 'D'];
  function mountMystery(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    let seed = Math.floor(Math.random() * 4294967296);
    let set = M.mystery(seed), chosen = 0, last = null, demo = null, time = 0, geo = null;
    let run = [[], [], [], []];
    const names = ['', '', '', ''];
    const ui = {};

    function runTest(k) {
      if (!run[chosen].includes(k)) run[chosen].push(k);
      last = { i: chosen, k, at: time }; demo = null;
      const r = M.powderTests(set[chosen])[k];
      const words = t('res.' + k + '.' + r);
      ctx.sfx('click');
      ctx.announce(t('say.result', { p: LETTERS[chosen], test: t('test.' + k), r: words }));
      refresh();
    }
    function choose(i) { chosen = i; ui.pick.set(String(i)); refresh(); ctx.announce(t('say.powder', { p: LETTERS[i] })); }
    function layout(w, h) {
      const top = freeTop(ctx.stageEl) + 8;
      const jw = Math.min(90, (w - 50) / 4), jh = jw * 1.2;
      const jars = LETTERS.map((L, i) => ({ i, x: w / 2 + (i - 1.5) * (jw + 12), y: top + 8 + jh / 2, w: jw, h: jh }));
      return { w, h, top, jars, test: { x: w / 2, y: top + jh + 24 + (h - top - jh - 24) / 2, r: Math.min(w * 0.38, (h - top - jh - 40) / 2) } };
    }
    function draw(c, w, h, dt) {
      time += dt;
      if (w < 120 || h < 160) return;
      geo = layout(w, h);
      const P = colors(), g = geo;
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      // the shelf and the jars
      c.fillStyle = '#B88A55'; c.fillRect(10, g.jars[0].y + g.jars[0].h / 2 + 2, w - 20, 8);
      g.jars.forEach(j => {
        D.rr(c, j.x - j.w / 2, j.y - j.h / 2, j.w, j.h, 12); c.fillStyle = 'rgba(220,235,245,0.6)'; c.fill();
        c.lineWidth = j.i === chosen ? 4 : 2; c.strokeStyle = j.i === chosen ? P.text : P.line; c.stroke();
        c.fillStyle = '#F7F7F2'; c.beginPath(); c.ellipse(j.x, j.y + j.h * 0.22, j.w * 0.38, j.h * 0.18, 0, 0, Math.PI * 2); c.fill();
        D.rr(c, j.x - j.w * 0.3, j.y - j.h * 0.3, j.w * 0.6, j.h * 0.3, 6); c.fillStyle = '#FFFDF2'; c.fill();
        D.text(c, LETTERS[j.i], j.x, j.y - j.h * 0.15, { color: '#141414', size: 18, weight: 800, align: 'center' });
        if (names[j.i]) D.text(c, t('p.' + names[j.i]), j.x, j.y + j.h / 2 + 18, { color: P.muted, size: 10, align: 'center' });
      });
      // the test area
      const T = g.test;
      D.rr(c, 14, T.y - T.r - 10, w - 28, T.r * 2 + 20, 16); c.fillStyle = P.card2; c.fill();
      if (demo) drawDemo(c, T, P);
      else if (last) drawResult(c, T, P, set[last.i], last.k, M.powderTests(set[last.i])[last.k]);
      else D.text(c, t('mystery.start'), T.x, T.y, { color: P.muted, size: 14, align: 'center' });
    }
    function beakerAt(c, x, y, s, fill) {
      c.fillStyle = fill; c.fillRect(x - s * 0.5 + 3, y - s * 0.3, s - 6, s * 0.75);
      c.lineWidth = 3; c.strokeStyle = '#5B584F'; c.beginPath(); c.moveTo(x - s * 0.5, y - s * 0.6); c.lineTo(x - s * 0.5, y + s * 0.45); c.lineTo(x + s * 0.5, y + s * 0.45); c.lineTo(x + s * 0.5, y - s * 0.6); c.stroke();
    }
    function bubbles(c, x, y, s, n) {
      c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 1.5;
      for (let i = 0; i < n; i++) { const ph = (time * 0.7 + i * 0.37) % 1, bx = x + (((i * 29) % 17) / 17 - 0.5) * s * 0.8, by = y + s * 0.4 - ph * s * 0.7; c.beginPath(); c.arc(bx, by, 2 + (i % 3), 0, Math.PI * 2); c.stroke(); }
    }
    function drawResult(c, T, P, id, k, r) {
      const s = T.r * 1.4, x = T.x, y = T.y;
      const label = t('res.' + k + '.' + r);
      if (k === 'dissolve') {
        beakerAt(c, x, y, s, r === 'all' ? WATER + '0.45)' : 'rgba(225,228,230,0.85)');
        if (r === 'little') { c.fillStyle = '#F4F4F0'; c.fillRect(x - s * 0.45, y + s * 0.32, s * 0.9, s * 0.1); }
      } else if (k === 'bulb') {
        beakerAt(c, x, y + s * 0.1, s * 0.8, WATER + '0.45)');
        const b = r === 'bright' ? 1 : r === 'dim' ? 0.3 : 0;
        if (b) { const gl = c.createRadialGradient(x, y - s * 0.55, 2, x, y - s * 0.55, 50 * b + 14); gl.addColorStop(0, 'rgba(255,220,80,0.9)'); gl.addColorStop(1, 'rgba(255,220,80,0)'); c.fillStyle = gl; c.beginPath(); c.arc(x, y - s * 0.55, 50 * b + 14, 0, Math.PI * 2); c.fill(); }
        c.beginPath(); c.arc(x, y - s * 0.55, 11, 0, Math.PI * 2); c.fillStyle = b ? '#FFE27A' : '#D9D6CC'; c.fill(); c.strokeStyle = '#5B584F'; c.lineWidth = 2; c.stroke();
        c.beginPath(); c.moveTo(x - 6, y - s * 0.47); c.lineTo(x - 12, y + s * 0.2); c.moveTo(x + 6, y - s * 0.47); c.lineTo(x + 12, y + s * 0.2); c.stroke();
      } else if (k === 'dry') {
        c.fillStyle = '#E6E2D6'; c.beginPath(); c.ellipse(x, y + s * 0.2, s * 0.6, s * 0.18, 0, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#8B8F98'; c.lineWidth = 2; c.stroke();
        for (let i = 0; i < 14; i++) {
          const px = x + (((i * 37) % 23) / 23 - 0.5) * s * 0.85, py = y + s * 0.2 + (((i * 17) % 11) / 11 - 0.5) * s * 0.18;
          c.fillStyle = r === 'clear' ? 'rgba(240,235,215,0.85)' : '#FFFFFF'; c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1;
          if (r === 'cubes') { c.fillRect(px - 5, py - 5, 10, 10); c.strokeRect(px - 5, py - 5, 10, 10); }
          else if (r === 'needles') { c.save(); c.translate(px, py); c.rotate(i * 0.7); c.fillRect(-12, -1.5, 24, 3); c.strokeRect(-12, -1.5, 24, 3); c.restore(); }
          else if (r === 'clear') { c.beginPath(); c.moveTo(px - 6, py); c.lineTo(px - 2, py - 7); c.lineTo(px + 6, py - 3); c.lineTo(px + 3, py + 5); c.closePath(); c.fill(); c.stroke(); }
          else if (r === 'crust') { c.beginPath(); c.ellipse(px, py, 9, 3, 0, 0, Math.PI * 2); c.fill(); c.stroke(); }
          else { c.beginPath(); c.arc(px, py, 1.8, 0, Math.PI * 2); c.fill(); }
        }
      } else if (k === 'zoom') {
        c.save(); c.beginPath(); c.arc(x, y, T.r * 0.85, 0, Math.PI * 2); c.fillStyle = WATER + '0.35)'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#5B584F'; c.stroke(); c.clip();
        const rr = Math.max(7, T.r * 0.1);
        const list = { ions11: ['Na+', 'Cl-'], ions11poly: ['Na+', 'HCO3-'], ions22poly: ['Mg2+', 'SO42-'], molecules: ['sucrose'] }[r];
        if (list) for (let i = 0; i < 6; i++) { const a = i * 1.05 + time * 0.3 * (ctx.reduce ? 0 : 1), d = T.r * (0.25 + 0.4 * ((i * 7) % 5) / 5); particle(c, D, list[i % list.length], x + Math.cos(a) * d, y + Math.sin(a) * d, rr, { charges: true, chargeColors: true }); }
        else for (let i = 0; i < 16; i++) particle(c, D, i % 2 ? 'CO32-' : 'Ca2+', x + ((i % 4) - 1.5) * rr * 2.3, y + T.r * 0.3 + (Math.floor(i / 4) - 1.5) * rr * 2.3 * 0.6, rr * 0.8, { chargeColors: true });
        c.restore();
      } else {
        beakerAt(c, x, y, s, 'rgba(240,230,200,0.6)');
        D.text(c, t('fizz.vinegar'), x, y - s * 0.4, { color: P.muted, size: 11, align: 'center' });
        if (r === 'bubbles') bubbles(c, x, y, s, 26);
      }
      D.pill(c, x, T.y + T.r - 4, LETTERS[last.i] + ': ' + label, P.text, { size: 12 });
    }
    function drawDemo(c, T, P) {
      const s = T.r * 1.4, x = T.x, y = T.y, ph = ctx.reduce ? 1 : Math.min(1, (time - demo.at) / 2.5);
      if (demo.k === 'dissolve') {
        beakerAt(c, x, y, s, WATER + '0.45)');
        c.fillStyle = `rgba(234,217,176,${1 - ph})`; c.fillRect(x - 10, y + s * 0.2 - 8, 20, 8);
      } else if (demo.k === 'melt') {
        c.fillStyle = '#5B584F'; c.fillRect(x - s * 0.5, y + s * 0.1, s, 8); c.fillRect(x + s * 0.5, y + s * 0.1, s * 0.3, 5);
        const col = ph < 0.5 ? '#EAD9B0' : `rgb(${Math.round(234 - 120 * (ph - 0.5) * 2)},${Math.round(217 - 140 * (ph - 0.5) * 2)},${Math.round(176 - 150 * (ph - 0.5) * 2)})`;
        c.fillStyle = col; c.beginPath(); c.ellipse(x, y + s * 0.08, s * (0.15 + 0.25 * ph), 6 - 3 * ph, 0, 0, Math.PI * 2); c.fill();
        const fl = c.createLinearGradient(0, y + s * 0.2, 0, y + s * 0.45); fl.addColorStop(0, '#FFB347'); fl.addColorStop(1, '#E2541B');
        c.fillStyle = fl; c.beginPath(); c.moveTo(x - 20, y + s * 0.45); c.quadraticCurveTo(x, y + s * 0.12, x + 20, y + s * 0.45); c.fill();
      } else {
        beakerAt(c, x, y, s, 'rgba(240,230,200,0.6)');
        bubbles(c, x, y, s, 30);
      }
      D.pill(c, x, T.y + T.r - 4, t('demo.' + demo.k + '.short'), P.text, { size: 12 });
    }
    function down(x, y) {
      if (!geo) return;
      const j = geo.jars.find(q => Math.abs(x - q.x) <= q.w / 2 && Math.abs(y - q.y) <= q.h / 2);
      if (j) choose(j.i);
    }
    function key(ev) {
      const k = ev.key.toUpperCase();
      const i = LETTERS.indexOf(k);
      if (i >= 0) { ev.preventDefault(); choose(i); return; }
      if (/^[1-5]$/.test(ev.key)) { ev.preventDefault(); runTest(M.TESTS[+ev.key - 1]); }
    }

    /** The names given, checked: all four named, each right, each with evidence in the notebook. */
    function verdict() {
      if (names.some(n => !n)) return { ok: false, text: t('check.nameAll') };
      for (let i = 0; i < 4; i++) if (names[i] !== set[i]) return { ok: false, text: t('check.wrongName', { p: LETTERS[i] }) };
      for (let i = 0; i < 4; i++) if (!M.evidenceEnough(set[i], run[i])) return { ok: false, text: t('check.evidence', { p: LETTERS[i] }) };
      return { ok: true, text: t('ok.mystery') };
    }
    function describe() {
      const out = [t('mystery.chosen', { p: LETTERS[chosen] })];
      LETTERS.forEach((L, i) => {
        const r = M.powderTests(set[i]);
        if (run[i].length) out.push(t('mystery.row', { p: L, list: run[i].map(k => t('test.' + k) + ': ' + t('res.' + k + '.' + r[k])).join(', ') }));
      });
      return out.join('. ') + '.';
    }

    function build() {
      const pp = ctx.panel(t('panel.powder'));
      ui.pick = ctx.seg(pp, { label: t('panel.powder'), value: '0', items: LETTERS.map((L, i) => ({ id: String(i), text: L, 'aria-label': t('powder', { p: L }) })), change: v => choose(+v) });
      pp.querySelectorAll('.seg button').forEach((b, i) => { b.dataset.p = LETTERS[i]; });
      const pt = ctx.panel(t('panel.tests'));
      const rt = el('div', { class: 'row ss-tests' }); pt.appendChild(rt);
      M.TESTS.forEach(k => { ctx.button(rt, t('test.' + k), () => runTest(k)).dataset.test = k; });
      ui.result = el('p', { class: 'ss-out', 'data-out': 'result' }); pt.appendChild(ui.result);

      const pn = ctx.panel(t('panel.notebook'));
      ui.book = el('table', { class: 'ss-book', 'data-out': 'notebook' });
      ui.book.appendChild(el('thead', {}, [el('tr', {}, [el('th', { text: '' }), ...M.TESTS.map(k => el('th', { scope: 'col', text: t('test.' + k + '.short') }))])]));
      ui.rows = LETTERS.map(L => { const tr = el('tr', {}, [el('th', { scope: 'row', text: L }), ...M.TESTS.map(k => el('td', { 'data-test': k }))]); return tr; });
      ui.book.appendChild(el('tbody', {}, ui.rows));
      pn.appendChild(ui.book);

      const pa = ctx.panel(t('panel.name'));
      ui.selects = LETTERS.map((L, i) => {
        const id = 'nm-' + L;
        const sel = el('select', { id, class: 'ss-select', 'data-name': L, onchange: () => { names[i] = sel.value; refresh(); } }, [el('option', { value: '', text: t('name.pick') }), ...M.POWDERS.map(p => el('option', { value: p, text: t('p.' + p) }))]);
        pa.appendChild(el('label', { for: id, class: 'ss-field' }, [el('span', { text: t('name.label', { p: L }) }), sel]));
        return sel;
      });
      ui.evidence = el('p', { class: 'meta', style: 'margin:0', text: t('name.evidence') }); pa.appendChild(ui.evidence);
      if (!ctx.level) {
        const rc = el('div', { class: 'row' }); pa.appendChild(rc);
        ctx.button(rc, t('ctl.checkNames'), () => { const v = verdict(); ui.verdict.textContent = v.text; ctx.announce(v.text); ctx.say(v.text); }, 'btn-go').dataset.k = 'check-names';
        ctx.button(rc, t('ctl.newSet'), () => { seed = Math.floor(Math.random() * 4294967296); set = M.mystery(seed); run = [[], [], [], []]; names.fill(''); ui.selects.forEach(s => { s.value = ''; }); last = null; refresh(); ctx.announce(t('say.newSet')); }).dataset.k = 'new-set';
        ui.verdict = el('p', { class: 'ss-out', 'data-out': 'verdict' }); pa.appendChild(ui.verdict);
      }

      const pd = ctx.panel(t('panel.demo'));
      const rd = el('div', { class: 'row' }); pd.appendChild(rd);
      ['dissolve', 'melt', 'react'].forEach(k => { ctx.button(rd, t('demo.' + k), () => { demo = { k, at: time }; ui.demoOut.textContent = t('demo.' + k + '.d'); ctx.announce(t('demo.' + k + '.d')); }).dataset.demo = k; });
      ui.demoOut = el('p', { class: 'meta', style: 'margin:0', 'data-out': 'demo' }); pd.appendChild(ui.demoOut);

      const pk = el('div', { class: 'row' }); ctx.side.appendChild(pk);
      ctx.button(pk, t('ctl.describe'), () => { const d = describe(); ctx.announce(d); ctx.say(d); ui.said.textContent = d; }).dataset.k = 'describe';
      ui.said = el('p', { class: 'meta', style: 'margin:0', 'data-out': 'said' }); ctx.side.appendChild(ui.said);
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.mystery') }));
    }
    function refresh() {
      if (!ui.rows) return;
      ui.rows.forEach((tr, i) => {
        const r = M.powderTests(set[i]);
        tr.querySelectorAll('td').forEach(td => { const k = td.dataset.test; td.textContent = run[i].includes(k) ? t('res.' + k + '.' + r[k] + '.short') : ''; });
      });
      ui.result.textContent = last ? t('say.result', { p: LETTERS[last.i], test: t('test.' + last.k), r: t('res.' + last.k + '.' + M.powderTests(set[last.i])[last.k]) }) : t('mystery.start');
      if (ctx.stageEl) ctx.stageEl.canvas.setAttribute('aria-label', t('bench.mystery') + ' ' + describe());
    }

    build();
    ctx.stageEl = ctx.stage({ draw, down, key, label: t('bench.mystery') });
    refresh();
    return {
      stop() { ctx.stageEl.stop(); },
      verdict,
      state: () => ({ set: set.slice(), names: names.slice(), run: run.map(r => r.slice()) }),
      debug: () => ({ screen: 'mystery', seed, set: set.slice(), chosen, names: names.slice(), run: run.map(r => r.slice()), last, demo: demo && demo.k, described: describe(),
        jars: geo && geo.jars.map(j => ({ x: Math.round(j.x), y: Math.round(j.y) })) }),
    };
  }

  // ================================================================================================ challenges
  const rand = () => M.rng(Math.floor(Math.random() * 4294967296));
  const within = (v, target, frac) => Math.abs(v - target) <= Math.abs(target) * frac;
  const BOTH = ['ionic', 'covalent'];
  const LEVELS = [
    // 1. any ionic compound lights the bulb (the particle screen's shelf)
    { id: 'glow', screen: 'zoom',
      check: (ctx, i) => {
        const st = i.state(), t = ctx.t;
        if (!Object.keys(st.units).length) return { ok: false, text: t('check.addFirst') };
        if (st.bulb === 'dark') return { ok: false, text: t('check.stillDark') };
        return { ok: true, text: t('ok.glow', { b: t('bulb.' + st.bulb) }) };
      } },
    // 2. sweet but dark
    { id: 'dark', screen: 'beaker', setup: (ctx, i) => i.set({ dipped: true }),
      check: (ctx, i) => {
        const st = i.state(), t = ctx.t;
        if (!st.dipped) return { ok: false, text: t('check.dip') };
        if (st.bulb !== 'dark') return { ok: false, text: t('check.lit') };
        if (st.sugarM < 1 - 1e-9) return { ok: false, text: t('check.sweeter', { m: f2(st.sugarM) }) };
        return { ok: true, text: t('ok.dark', { m: f2(st.sugarM) }) };
      } },
    // 3. count the pieces: n CaCl2 free, then n NaNO3
    (() => {
      const L = { id: 'count', screen: 'zoom', n: 3 };
      L.goal = t => { L.n = 2 + Math.floor(rand()() * 3); return t('goal.count', { n: L.n }); };
      L.setup = (ctx, i) => { i.set({ amounts: { cacl2: L.n }, lock: true, pick: 'cacl2' }); i.ask([{ label: ctx.t('ask.free'), key: 'free' }, { label: ctx.t('ask.more', { n: L.n }), key: 'more' }]); };
      L.check = (ctx, i) => {
        const [a, b] = i.answers().map(num), t = ctx.t;
        if (a == null || b == null) return { ok: false, text: t('check.answerBoth') };
        if (a !== 3 * L.n) return { ok: false, text: a === L.n ? t('check.countUnits') : t('check.countAgain') };
        if (b !== 2 * L.n) return { ok: false, text: b === 4 * L.n || b === 5 * L.n ? t('check.nitrate') : t('check.countNitrate') };
        return { ok: true, text: t('ok.count', { a: 3 * L.n, b: 2 * L.n, n: L.n }) };
      };
      return L;
    })(),
    // 4. ionic or covalent: six compounds from the shelf
    (() => {
      const L = { id: 'sort', screen: 'zoom', list: [] };
      L.goal = t => { const r = rand(), pool = M.SHELF.slice(); L.list = []; while (L.list.length < 6) L.list.push(pool.splice(Math.floor(r() * pool.length), 1)[0]); return t('goal.sort'); };
      L.setup = (ctx, i) => { i.ask(L.list.map(id => ({ label: fmla(M.COMPOUNDS[id].formula), key: id, choices: BOTH.map(k => ({ id: k, text: ctx.t('kind.' + k) })) }))); };
      L.check = (ctx, i) => {
        const a = i.answers(), t = ctx.t;
        if (a.some(x => !x)) return { ok: false, text: t('check.sortAll') };
        const bad = L.list.findIndex((id, k) => a[k] !== (M.kindOf(id) === 'ionic' ? 'ionic' : 'covalent'));
        if (bad >= 0) return { ok: false, text: t('check.sortOne', { f: fmla(M.COMPOUNDS[L.list[bad]].formula) }) };
        return { ok: true, text: t('ok.sort') };
      };
      return L;
    })(),
    // 5. halve the sugar with water
    { id: 'halve', screen: 'beaker', setup: (ctx, i) => i.set({ state: M.makeState(0.5, { sucrose: 0.4 }) }),
      check: (ctx, i) => {
        const st = i.state(), t = ctx.t;
        if (Math.abs(st.sugar - 0.4) > 1e-9) return { ok: false, text: t('check.keepSugar') };
        if (st.salt) return { ok: false, text: t('check.noSalt') };
        if (!within(st.sugarM, 0.4, 0.03)) return { ok: false, text: t('check.halve', { m: f2(st.sugarM) }) };
        return { ok: true, text: t('ok.halve', { l: st.waterL.toFixed(2) }) };
      } },
    // 6. double the salt without adding any
    { id: 'double', screen: 'beaker', setup: (ctx, i) => i.set({ state: M.makeState(1, { nacl: 0.5 }) }),
      check: (ctx, i) => {
        const st = i.state(), t = ctx.t;
        if (Math.abs(st.salt - 0.5) > 1e-9) return { ok: false, text: st.salt > 0.5 ? t('check.noAdding') : t('check.keepSalt') };
        if (!within(st.saltM, 1.0, 0.03)) return { ok: false, text: t('check.double', { m: f2(st.saltM) }) };
        return { ok: true, text: t('ok.double', { l: st.waterL.toFixed(2) }) };
      } },
    // 7. get the salt back from half a liter of ocean water
    { id: 'recover', screen: 'beaker',
      setup: (ctx, i) => { i.set({ state: M.makeState(0.5, { nacl: 0.275 }) }); i.ask([{ label: ctx.t('ask.grams'), key: 'grams' }]); },
      check: (ctx, i) => {
        const st = i.state(), t = ctx.t, g = num(i.answers()[0]);
        if (Math.abs(st.salt - 0.275) > 1e-9) return { ok: false, text: t('check.sameSea') };
        if (st.waterL > 0) return { ok: false, text: t('check.dryFirst') };
        if (g == null) return { ok: false, text: t('check.typeGrams') };
        if (Math.abs(g - st.solidG) > 0.3) return { ok: false, text: t('check.readScale') };
        return { ok: true, text: t('ok.recover', { g: st.solidG.toFixed(1) }) };
      } },
    // 8. match salt's glow with calcium chloride
    (() => {
      const L = { id: 'match', screen: 'zoom' };
      const target = () => M.conductivity(M.makeState(1, { nacl: 2 * UNIT }));
      L.goal = t => t('goal.match', { k: kappaText(target()) });
      L.setup = (ctx, i) => i.set({ pick: 'cacl2' });
      L.check = (ctx, i) => {
        const st = i.state(), t = ctx.t, ids = Object.keys(st.units);
        if (ids.some(id => id !== 'cacl2')) return { ok: false, text: t('check.onlyCacl2') };
        if (!ids.length) return { ok: false, text: t('check.addFirst') };
        if (!within(st.kappa, target(), 0.08)) return { ok: false, text: t(st.kappa > target() ? 'check.tooBright' : 'check.tooDim', { k: kappaText(st.kappa) }) };
        return { ok: true, text: t('ok.match', { n: st.units.cacl2 }) };
      };
      return L;
    })(),
    // 9. which way does water turn?
    (() => {
      const L = { id: 'turn', screen: 'water', flips: [] };
      L.goal = t => {
        const r = rand(); let f;
        do { f = [0, 1, 2, 3, 4, 5].map(() => r() < 0.5); } while (f.filter((x, k) => x === (k < 3)).length > 3);
        L.flips = f; return t('goal.turn');
      };
      L.setup = (ctx, i) => i.set({ puzzle: L.flips });
      L.check = (ctx, i) => {
        const p = i.state().puzzle, t = ctx.t;
        if (!p) return { ok: false, text: t('check.turnAll') };
        const bad = p.findIndex(x => x.oxygenIn !== (x.ion === 'Na+'));
        if (bad >= 0) return { ok: false, text: t(p[bad].ion === 'Na+' ? 'check.turnNa' : 'check.turnCl', { n: bad + 1 }) };
        return { ok: true, text: t('ok.turn') };
      };
      return L;
    })(),
    // 10. faster, not more
    { id: 'faster', screen: 'water', setup: (ctx, i) => i.set({ crystal: 'sugar' }),
      check: (ctx, i) => {
        const st = i.state(), t = ctx.t;
        if (st.temp !== 25) return { ok: false, text: t('check.warmer') };
        if (st.factor < 2 - 1e-9) return { ok: false, text: t('check.faster', { f: st.factor.toFixed(1) }) };
        return { ok: true, text: t('ok.faster', { f: st.factor.toFixed(1) }) };
      } },
    // 11. read the bars: which compound is it?
    (() => {
      const L = { id: 'bars', screen: 'zoom', id2: 'na2so4' };
      const POOL = ['na2so4', 'cacl2', 'kcl', 'nano3', 'mgso4', 'nahco3'];
      L.goal = t => { L.id2 = POOL[Math.floor(rand()() * POOL.length)]; return t('goal.bars'); };
      L.setup = (ctx, i) => { i.set({ amounts: { [L.id2]: 2 }, lock: true, hideName: true }); i.ask([{ label: ctx.t('ask.which'), key: 'which', choices: POOL.map(id => ({ id, text: fmla(M.COMPOUNDS[id].formula) })) }]); };
      L.check = (ctx, i) => {
        const a = i.answers()[0], t = ctx.t;
        if (!a) return { ok: false, text: t('check.pickOne') };
        if (a !== L.id2) return { ok: false, text: t('check.bars') };
        return { ok: true, text: t('ok.bars', { name: t('c.' + L.id2), f: fmla(M.COMPOUNDS[L.id2].formula) }) };
      };
      return L;
    })(),
    // 12. strong, weak or non-electrolyte
    (() => {
      const L = { id: 'electrolytes', screen: 'zoom' };
      const THREE = ['nacl', 'acetic', 'ethanol'];
      L.setup = (ctx, i) => i.ask(THREE.map(id => ({ label: ctx.t('c.' + id), key: id, choices: ['strong', 'weak', 'non'].map(k => ({ id: k, text: ctx.t('el.' + k) })) })));
      L.check = (ctx, i) => {
        const a = i.answers(), t = ctx.t;
        if (a.some(x => !x)) return { ok: false, text: t('check.sortAll') };
        const bad = THREE.findIndex((id, k) => a[k] !== M.electrolyte(id));
        if (bad >= 0) return { ok: false, text: t('check.electrolyte', { name: t('c.' + THREE[bad]) }) };
        return { ok: true, text: t('ok.electrolytes') };
      };
      return L;
    })(),
    // 13. shared chloride
    { id: 'shared', screen: 'zoom', setup: (ctx, i) => i.set({ pick: 'nacl' }),
      check: (ctx, i) => {
        const st = i.state(), t = ctx.t, sp = st.species, ids = Object.keys(st.units);
        if (ids.some(id => id !== 'nacl' && id !== 'cacl2')) return { ok: false, text: t('check.onlyTwo') };
        if (!within(sp['Na+'] || 0, 0.4, 0.03)) return { ok: false, text: t('check.sodium', { m: f2(sp['Na+'] || 0) }) };
        if (!within(sp['Cl-'] || 0, 1.0, 0.03)) return { ok: false, text: t('check.chloride', { m: f2(sp['Cl-'] || 0) }) };
        return { ok: true, text: t('ok.shared', { a: st.units.nacl || 0, b: st.units.cacl2 || 0, l: st.waterL.toFixed(2) }) };
      } },
    // 14. the mystery powders
    { id: 'mystery', screen: 'mystery', check: (ctx, i) => i.verdict() },
  ];
  LEVELS.forEach(L => { if (!L.hint) L.hint = t => t('hint.' + L.id); });

  Lab.app({
    id: 'salt-and-sugar-splash',
    title: (() => { const l = (typeof BRB !== 'undefined' && BRB.user && BRB.user.lang) || 'en'; return (I18N[l] || I18N[l.split('-')[0]] || {}).title || I18N.en.title; })(),
    strings: I18N,
    about: ABOUT,
    hero,
    screens: [
      { id: 'beaker', icon: '🫗', mount: mountBeaker },
      { id: 'zoom', icon: '🔬', mount: mountZoom },
      { id: 'water', icon: '💧', mount: mountWater },
      { id: 'mystery', icon: '🕵️', mount: mountMystery },
    ],
    levels: LEVELS,
  });
})();
