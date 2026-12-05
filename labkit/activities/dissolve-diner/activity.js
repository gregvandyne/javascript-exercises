// Dissolve Diner (labkit/activities/dissolve-diner): solutes, solvents, concentration, molarity, saturation, dilution
// and solubility against temperature.
// Screens: Counter (a 1 L beaker with a water tap, a drain tap and an evaporating lamp; a shelf of eight lab solutes and
// four kitchen ones, added as a solid from a shaker or as a strong stock from a dropper; crystals past the limit and a
// saturated sign; a meter with a probe for the beaker and the taps' and dropper's streams, in mol/L, g/L, percent or ppm;
// either volume rule; the volume and the dissolved solute; a balance; a particle window; the meter recorded as a line;
// predict first; a tone), Recipe (moles and liters sliders, the molarity bar with each solute's limit, the numbers shown
// or hidden, the working, grams from moles), Dilute (a stock bottle, a pipette, three volumetric flasks, C1V1 = C2V2 as you
// go, a dilution of a dilution) and Heat (a hot plate and an ice bath, the thermometer, the solubility curve with the
// beaker's point, crystals dissolving and coming back, supersaturation and a seed crystal). Fourteen challenges, some
// drawn fresh each time they open. Everything the pointer does, the side panel and the keys do too.
// The chemistry is labkit/models/solutions.js (Solutions here); the shell is labkit/core/lab.js (Lab).
/* global Lab, Solutions, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const S = Solutions;
  const SQUEEZE_L = 0.002, DRIP_LPS = 0.02, SHAKE_MOL = 0.05, STEP_L = 0.01;

  // ------------------------------------------------------------------------------------------------ small helpers
  let palAt = 0, pal = null;
  function colors() {
    const now = performance.now();
    if (pal && now - palAt < 500) return pal;
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    pal = { card: v('--card'), card2: v('--card-2'), line: v('--line'), text: v('--text'), muted: v('--muted'), bg: v('--bg'), ok: v('--ok'), bad: v('--bad') };
    palAt = now;
    return pal;
  }
  const fx = (v, d) => (v == null ? '—' : (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rgba = (c, a) => `rgba(${c.r},${c.g},${c.b},${a})`;
  /** A reading in a unit, as words: "0.500 mol/L". */
  function fmtUnit(t, id, M, unit) {
    if (M == null) return t('meter.none');
    const v = S.inUnits(id, M, unit);
    const d = unit === 'mol' ? 3 : unit === 'gL' ? 1 : unit === 'pct' ? 2 : 0;
    const s = unit === 'ppm' ? Math.round(v).toLocaleString('en-US') : fx(v, d);
    return t('fmt.' + unit, { v: s });
  }
  /** Answer boxes in the side panel for a challenge: a text box (label, key) or one choice ({ label, key, choices }). */
  function askPanel(ctx, fields) {
    const el = ctx.el, t = ctx.t;
    const pnl = el('section', { class: 'panel dd-ask' }, [el('h3', { text: t('ask.title') })]);
    const get = fields.map(o => {
      if (o.choices) {
        let v = '';
        const wrap = el('div', { class: 'dd-field', role: 'group', 'aria-label': o.label, 'data-ask': o.key || '' }, [el('span', { text: o.label })]);
        pnl.appendChild(wrap);
        ctx.seg(wrap, { label: o.label, value: null, items: o.choices, change: id => { v = id; } });
        wrap.querySelectorAll('button').forEach((b, k) => b.setAttribute('data-v', o.choices[k].id));
        return () => v;
      }
      const id = 'a-' + Math.random().toString(36).slice(2, 7);
      const i = el('input', { id, type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', class: 'dd-ans', 'data-ask': o.key || '' });
      pnl.appendChild(el('label', { for: id, class: 'dd-field' }, [el('span', { text: o.label }), i]));
      return () => i.value.trim();
    });
    ctx.side.insertBefore(pnl, ctx.side.children[1] || null);
    return () => get.map(g => g());
  }
  /** A side-panel choice with a data-k, its buttons reachable to disable. */
  function segK(ctx, into, k, o) {
    const s = ctx.seg(into, o), g = into.lastElementChild;
    g.setAttribute('data-k', k);
    g.querySelectorAll('button').forEach((b, i) => {
      b.setAttribute('data-v', o.items[i].id);
      // a solute's color swatch (a clear solute's is an empty ring), as on a lab bottle's label
      if (k === 'shelf' && S.SOLUTES[o.items[i].id]) b.prepend(ctx.el('span', { class: 'dd-sw', 'aria-hidden': 'true', style: S.SOLUTES[o.items[i].id].color ? 'background:' + S.SOLUTES[o.items[i].id].color : '' }));
    });
    s.el = g;
    s.disable = on => g.querySelectorAll('button').forEach(b => { b.disabled = on; });
    return s;
  }
  /** How far down the stage the challenge's goal card reaches (0 on a screen): the bench is laid out below it. */
  function room(ctx) {
    const g = ctx.side.parentElement && ctx.side.parentElement.querySelector('.stage .goal'), cv = ctx.stageEl && ctx.stageEl.canvas;
    if (!g || !cv) return 0;
    return Math.max(0, g.getBoundingClientRect().bottom - cv.getBoundingClientRect().top);
  }
  function sliderK(ctx, into, k, o) { const s = ctx.slider(into, o); s.input.setAttribute('data-k', k); return s; }
  function btnK(ctx, into, k, text, fn, cls) { const b = ctx.button(into, text, fn, cls); b.setAttribute('data-k', k); return b; }

  // ------------------------------------------------------------------------------------------------ the tone
  // An optional tone (off by default, always with words beside it): its pitch falls as the solution gets stronger, and
  // past the limit a sparkle of short high notes, quicker the further past. Plain Web Audio, nothing loaded.
  function makeTone() {
    let ac = null, osc = null, gain = null, last = 0, on = false;
    return {
      set(v) {
        on = v;
        try {
          if (on && !ac) {
            const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
            ac = new AC(); osc = ac.createOscillator(); gain = ac.createGain();
            osc.type = 'sine'; gain.gain.value = 0; osc.connect(gain); gain.connect(ac.destination); osc.start();
          }
          if (gain) gain.gain.setTargetAtTime(on ? 0.05 : 0, ac.currentTime, 0.05);
        } catch (e) { /* no sound here */ }
      },
      update(frac, over, now) {
        if (!on || !ac) return;
        try {
          osc.frequency.setTargetAtTime(220 + 660 * (1 - clamp(frac, 0, 1)), ac.currentTime, 0.08);
          if (over > 0 && now - last > Math.max(0.12, 0.5 - over * 0.4)) {
            last = now;
            const o = ac.createOscillator(), g = ac.createGain();
            o.frequency.value = 1600 + Math.random() * 800; g.gain.value = 0.03;
            g.gain.setTargetAtTime(0, ac.currentTime + 0.03, 0.03);
            o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + 0.15);
          }
        } catch (e) { /* fine */ }
      },
      stop() { try { if (ac) ac.close(); } catch (e) { /* gone */ } ac = null; },
    };
  }

  // ------------------------------------------------------------------------------------------------ drawing pieces
  /** A beaker's glass: walls, a lip and tick marks. ticks: [{ y, label }]. */
  function glass(c, x, y, w, h, P, ticks) {
    c.save();
    c.strokeStyle = P.text; c.lineWidth = 3; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(x - 8, y - 6); c.lineTo(x, y); c.lineTo(x, y + h - 10); c.quadraticCurveTo(x, y + h, x + 10, y + h);
    c.lineTo(x + w - 10, y + h); c.quadraticCurveTo(x + w, y + h, x + w, y + h - 10); c.lineTo(x + w, y); c.lineTo(x + w + 8, y - 6); c.stroke();
    c.globalAlpha = 0.18; c.fillStyle = '#ffffff'; c.fillRect(x + 6, y + 6, 6, h - 20); c.globalAlpha = 1;
    (ticks || []).forEach(k => {
      c.beginPath(); c.moveTo(x, k.y); c.lineTo(x + (k.label ? 16 : 9), k.y); c.lineWidth = 2; c.stroke();
      if (k.label) Lab.draw.text(c, k.label, x + 20, k.y, { size: 12, color: P.text });
    });
    c.restore();
  }
  /** The liquid in a box: a pale water tint and the solute's color on top. */
  function liquid(c, x, y, w, h, col, a) {
    if (h <= 0.5) return;
    c.save();
    c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + h - 9); c.quadraticCurveTo(x, y + h, x + 9, y + h); c.lineTo(x + w - 9, y + h);
    c.quadraticCurveTo(x + w, y + h, x + w, y + h - 9); c.lineTo(x + w, y); c.closePath(); c.clip();
    c.fillStyle = 'rgba(176,222,242,0.6)'; c.fillRect(x, y, w, h);
    if (a > 0) { c.fillStyle = rgba(col, Math.min(0.96, a)); c.fillRect(x, y, w, h); }
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x, y, w, 3);
    c.restore();
  }
  /** A heap of small crystals on a floor, n of them. */
  function crystals(c, x, floor, w, n, hex) {
    const fill = hex ? Lab.draw.shade(hex, -0.15) : '#F4F4F2', edge = hex ? Lab.draw.shade(hex, -0.5) : '#8C8C86';
    c.save(); c.lineWidth = 1;
    for (let i = 0; i < n; i++) {
      const row = Math.floor(Math.sqrt(i) * 0.9), spread = Math.max(0.15, 1 - row * 0.12);
      const u = (((i * 0.618034) % 1) - 0.5) * spread;
      const cx = x + w / 2 + u * (w - 16), cy = floor - 4 - row * 4.2 - ((i * 7) % 3);
      c.save(); c.translate(cx, cy); c.rotate((i * 1.7) % 3.14);
      c.fillStyle = fill; c.strokeStyle = edge; c.fillRect(-3, -3, 6, 6); c.strokeRect(-3, -3, 6, 6); c.restore();
    }
    c.restore();
  }
  // ---------------------------------------------------------------------------------------------- the hero
  function hero(c, w, h, time) {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#FF7A59'); g.addColorStop(0.5, '#E8467C'); g.addColorStop(1, '#7B4FC9');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // the diner counter: a checked strip, three glasses from weak to strong, a sugar shaker
    const top = h * 0.78;
    c.fillStyle = '#3A2546'; c.fillRect(0, top, w, h - top);
    for (let i = 0; i * 18 < w; i++) { c.fillStyle = i % 2 ? '#141414' : '#FFFDF2'; c.fillRect(i * 18, top, 18, 7); }
    const base = w > 560 ? w * 0.5 : w * 0.18, gw = Math.min(70, w * 0.1), gh = gw * 1.6;
    [0.25, 0.55, 0.9].forEach((k, i) => {
      const x = base + i * (gw + 22), y = top - gh;
      c.save(); c.beginPath(); c.moveTo(x, y); c.lineTo(x + gw, y); c.lineTo(x + gw * 0.88, top); c.lineTo(x + gw * 0.12, top); c.closePath();
      c.fillStyle = 'rgba(255,255,255,0.35)'; c.fill();
      c.clip(); c.fillStyle = `rgba(227,38,46,${k})`; c.fillRect(x, y + gh * 0.25, gw, gh);
      for (let b = 0; b < 4; b++) {
        const by = top - ((time * 30 + b * 23 + i * 11) % (gh * 0.7)), bx = x + gw * (0.3 + 0.13 * b);
        c.beginPath(); c.arc(bx, by, 2.5, 0, 7); c.fillStyle = 'rgba(255,255,255,0.6)'; c.fill();
      }
      c.restore();
      c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + gw * 0.12, top); c.lineTo(x + gw * 0.88, top); c.lineTo(x + gw, y); c.stroke();
      c.strokeStyle = '#5FB8F0'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(x + gw * 0.6, top - gh * 0.3); c.lineTo(x + gw * 0.8, y - gh * 0.3); c.stroke();
    });
    const sx = base + 3 * (gw + 22) + 10;
    if (sx + 40 < w) {
      c.fillStyle = '#D9D6CC'; Lab.draw.rr(c, sx, top - 70, 36, 70, 8); c.fill();
      c.fillStyle = '#8C8C86'; Lab.draw.rr(c, sx - 2, top - 84, 40, 16, 6); c.fill();
    }
    const shade = c.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0.4, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.25)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
  }

  // ================================================================================================ the counter
  function mountCounter(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    let b = S.beaker('drink', 0.5, 0);
    let form = 'solid', unit = 'mol', rule = 'water', marks = 'L';
    const flow = { in: 0, out: 0, evap: 0 };
    let dripping = false, probe = { spot: 'beaker', x: null, y: null }, dragging = null, shakerX = null, lastShakeX = null;
    const show = { volume: false, amount: false, particles: false, record: false, predict: false, tone: false };
    const lim = { noRemove: false, noSolid: false, lockRule: false, lockSolute: false, mystery: null };
    let q = null;   // a challenge's question (the tests' view)
    const pred = { choice: '', base: null, shownM: null, said: '', dirty: false };   // dirty: the beaker changed since the meter was shown
    let trace = [], traceT = 0, time = 0, geo = null, wasSat = false, answers = () => [];
    const tone = makeTone();
    const side = {};
    const solName = id => t('sol.' + (lim.mystery ? 'mystery' : id));

    // ---------------------------------------------------------------------------------- the state
    const M = () => S.molarity(b, rule);
    function reading() {
      const sp = probe.spot;
      if (sp === 'beaker') return b.waterL > 1e-6 ? M() : null;
      if (sp === 'tap') return flow.in > 0 && b.waterL < S.BEAKER_L ? 0 : null;
      if (sp === 'drain') return flow.out > 0 && b.waterL > 1e-6 ? M() : null;
      if (sp === 'dropper') return dripping && form === 'solution' ? S.SOLUTES[b.solute].stock : null;
      return null;
    }
    const hiddenMeter = () => show.predict && (pred.shownM == null || pred.dirty);
    function setBeaker(n, quiet) {
      if (!quiet && n.mol >= S.MAX_MOL - 1e-9 && b.mol < S.MAX_MOL - 1e-9) ctx.toast(t('maxed'));
      if (show.predict && (n.waterL !== b.waterL || n.mol !== b.mol || n.solute !== b.solute)) pred.dirty = true;
      b = n;
      const sat = S.saturated(b) && S.solid(b) > 0;
      if (sat !== wasSat) { ctx.announce(t(sat ? 'say.sat' : 'say.unsat')); wasSat = sat; }
      refresh();
    }
    function water(L) { if (b.waterL >= S.BEAKER_L - 1e-9 && L > 0) { ctx.toast(t('full')); return; } setBeaker(S.addWater(b, L)); }
    function drainL(L) { if (b.waterL <= 1e-9) { ctx.toast(t('empty')); return; } setBeaker(S.drain(b, L)); }
    function evapL(L) { setBeaker(S.evaporate(b, L)); }
    function shake(mol) { if (lim.noSolid || form !== 'solid') return; ctx.sfx('click'); setBeaker(S.addSolid(b, mol)); }
    function squeeze(L) { if (form !== 'solution') return; setBeaker(S.addStock(b, L)); }
    function removeSolute() { if (lim.noRemove) return; setBeaker(S.emptySolute(b)); }
    function pickSolute(id) {
      if (lim.lockSolute) return;
      if (b.mol > 0) ctx.toast(t('swap'));
      b = S.beaker(id, b.waterL, 0); wasSat = false; refresh();
    }
    const SPOTS = ['beaker', 'tap', 'drain', 'dropper', 'air'];
    function setProbe(sp) { probe = { spot: sp, x: null, y: null }; refresh(); }

    // ---------------------------------------------------------------------------------- the layout
    function layout(w, h) {
      const top0 = room(ctx);
      const rc = clamp(w * 0.27, 96, 230), la = w - rc - 12;
      const by = top0 + clamp(h * 0.2, 100, 130), maxBh = h - by - 40;
      let bw = Math.min(la * 0.78, h * 0.78), bh = bw * 0.82;
      if (bh > maxBh) { bh = Math.max(60, maxBh); bw = bh / 0.82; }
      const bx = 10 + (la - bw) * 0.42;
      const tap = { x: bx + bw * 0.16, y: by - 56 };
      const disp = { x: shakerX != null ? clamp(shakerX, bx + 20, bx + bw - 20) : bx + bw * 0.62, y: by - 50 };
      const drain = { x: bx + bw + 26, y: by + bh - 14 };
      const mx = w - rc - 4;
      const meter = { x: mx, y: top0 + 8, w: rc, h: 62 };
      const pw = Math.min(rc, h * 0.2);
      const parts = { x: mx + (rc - pw) / 2, y: meter.y + meter.h + 54, w: pw, h: pw };
      const rec = { x: mx, y: parts.y + (show.particles ? pw + 22 : 0), w: rc, h: Math.min(90, h * 0.17) };
      const bal = { x: bx - 10, y: by + bh + 4, w: bw + 20, h: 26 };
      return { w, h, bx, by, bw, bh, tap, disp, drain, meter, parts, rec, bal };
    }
    const levelY = () => geo.by + geo.bh * (1 - clamp(volShown(), 0, S.BEAKER_L) / S.BEAKER_L);
    const volShown = () => (rule === 'solution' ? S.solutionL(b) : b.waterL);
    function probeHome() { return { x: geo.meter.x + geo.meter.w * 0.3, y: geo.meter.y + geo.meter.h + 30 }; }
    function spotAt(x, y) {
      const top = levelY();
      if (x >= geo.bx && x <= geo.bx + geo.bw && y >= top - 2 && y <= geo.by + geo.bh) return 'beaker';
      if (Math.abs(x - geo.tap.x) < 16 && y > geo.tap.y && y < top) return 'tap';
      if (Math.abs(x - (geo.drain.x + 4)) < 16 && y > geo.drain.y + 8) return 'drain';
      if (Math.abs(x - geo.disp.x) < 16 && y > geo.disp.y + 20 && y < top) return 'dropper';
      return 'air';
    }
    /** Where the probe is drawn for its spot (or where it was dropped). */
    function probeAt() {
      if (probe.x != null) return { x: probe.x, y: probe.y };
      const top = levelY();
      if (probe.spot === 'beaker') return { x: geo.bx + geo.bw * 0.78, y: Math.min(geo.by + geo.bh - 18, Math.max(top + 18, geo.by + geo.bh * 0.7)) };
      if (probe.spot === 'tap') return { x: geo.tap.x, y: (geo.tap.y + top) / 2 + 10 };
      if (probe.spot === 'drain') return { x: geo.drain.x + 4, y: Math.min(geo.h - 16, geo.drain.y + 50) };
      if (probe.spot === 'dropper') return { x: geo.disp.x, y: (geo.disp.y + 40 + top) / 2 };
      return probeHome();
    }

    // ---------------------------------------------------------------------------------- drawing
    function draw(c, w, h, dt) {
      time += dt;
      // the flows
      if (dt > 0) {
        if (flow.in > 0) { if (b.waterL >= S.BEAKER_L - 1e-9) { stopFlow('in'); ctx.toast(t('full')); } else setBeaker(S.addWater(b, flow.in * dt), true); }
        if (flow.out > 0) { if (b.waterL <= 1e-9) stopFlow('out'); else setBeaker(S.drain(b, flow.out * dt), true); }
        if (flow.evap > 0 && b.waterL > 0) setBeaker(S.evaporate(b, flow.evap * dt), true);
        if (dripping && form === 'solution') setBeaker(S.addStock(b, DRIP_LPS * dt), true);
        if (show.record) { traceT += dt; if (traceT >= 0.25) { traceT = 0; trace.push(reading()); if (trace.length > 240) trace.shift(); } }
        if (show.tone) { const m = M() || 0; tone.update(m / S.SOLUTES[b.solute].sol, S.overBy(b), time); }
      }
      if (w < 120 || h < 160) return;
      geo = layout(w, h);
      const P = colors(), sol = S.SOLUTES[b.solute], m = M();
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      // the lamp under the beaker (glows while it evaporates)
      if (flow.evap > 0) {
        const gl = c.createRadialGradient(geo.bx + geo.bw / 2, geo.by + geo.bh, 4, geo.bx + geo.bw / 2, geo.by + geo.bh, geo.bw * 0.6);
        gl.addColorStop(0, `rgba(255,180,60,${0.25 + flow.evap})`); gl.addColorStop(1, 'rgba(255,180,60,0)');
        c.fillStyle = gl; c.fillRect(geo.bx - 20, geo.by, geo.bw + 40, geo.bh + 30);
        for (let i = 0; i < 4; i++) { // wisps of vapor
          const k = ((time * 0.6 + i / 4) % 1), x = geo.bx + geo.bw * (0.2 + 0.2 * i), y = levelY() - k * 50;
          c.strokeStyle = `rgba(150,150,150,${0.5 * (1 - k)})`; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 6, y - 8, x, y - 16); c.stroke();
        }
      }
      // the balance
      D.rr(c, geo.bal.x, geo.bal.y, geo.bal.w, geo.bal.h, 8); c.fillStyle = P.card2; c.fill(); c.strokeStyle = P.line; c.lineWidth = 2; c.stroke();
      D.text(c, t('out.balance', { g: fx(S.massG(b), 1) }), geo.bal.x + geo.bal.w / 2, geo.bal.y + geo.bal.h / 2, { size: 12, align: 'center', color: P.text });
      // the liquid, the crystals, the glass
      const top = levelY();
      const col = S.color(b.solute, m || 0);
      liquid(c, geo.bx, top, geo.bw, geo.by + geo.bh - top, col, col.a);
      const sl = S.solid(b);
      if (sl > 0) crystals(c, geo.bx + 4, geo.by + geo.bh - 2, geo.bw - 8, Math.min(140, Math.ceil(8 + sl * 90)), sol.color);
      const ticks = [];
      for (let i = 1; i <= 10; i++) ticks.push({ y: geo.by + geo.bh * (1 - i / 10), label: i === 5 || i === 10 ? (marks === 'L' ? (i === 5 ? '0.5 L' : '1 L') : (i * 100) + ' mL') : '' });
      glass(c, geo.bx, geo.by, geo.bw, geo.bh, P, ticks);
      if (S.saturated(b) && sl > 0) D.pill(c, geo.bx + geo.bw / 2, geo.by - 14, t('out.saturated').split(':')[0], '#C0392B');
      // the water tap and its stream
      c.save(); c.fillStyle = '#9AA3AD';
      D.rr(c, -10, geo.tap.y - 26, geo.tap.x + 10, 16, 6); c.fill();
      D.rr(c, geo.tap.x - 12, geo.tap.y - 26, 24, 26, 6); c.fill();
      c.fillStyle = '#3C7FC9'; c.beginPath(); c.arc(geo.tap.x, geo.tap.y - 32, 7 + flow.in * 20, 0, 7); c.fill();
      c.restore();
      if (flow.in > 0) { c.fillStyle = 'rgba(120,190,235,0.8)'; c.fillRect(geo.tap.x - 2 - flow.in * 16, geo.tap.y, 4 + flow.in * 32, top - geo.tap.y); }
      // the drain tap and its stream
      c.save(); c.fillStyle = '#9AA3AD';
      D.rr(c, geo.bx + geo.bw - 2, geo.drain.y - 7, 30, 14, 5); c.fill();
      D.rr(c, geo.drain.x - 8, geo.drain.y - 7, 24, 22, 5); c.fill();
      c.fillStyle = '#3C7FC9'; c.beginPath(); c.arc(geo.drain.x + 18, geo.drain.y - 12, 6 + flow.out * 20, 0, 7); c.fill(); c.restore();
      if (flow.out > 0 && b.waterL > 0) { c.fillStyle = col.a ? rgba(col, Math.max(0.35, col.a)) : 'rgba(120,190,235,0.8)'; c.fillRect(geo.drain.x + 4 - 2 - flow.out * 16, geo.drain.y + 15, 4 + flow.out * 32, h - geo.drain.y); }
      // the shaker or the dropper
      const dx = geo.disp.x, dy = geo.disp.y;
      if (lim.noSolid && form === 'solid') { /* (no shaker in a dropper-only challenge) */ } else if (form === 'solid') {
        const wob = dragging === 'shaker' ? Math.sin(time * 30) * 0.15 : 0;
        c.save(); c.translate(dx, dy); c.rotate(-0.5 + wob);
        D.rr(c, -18, -34, 36, 56, 9); c.fillStyle = '#D9D6CC'; c.fill(); c.strokeStyle = P.text; c.lineWidth = 2; c.stroke();
        c.fillStyle = sol.color || '#FFFFFF'; c.fillRect(-14, -8, 28, 14); c.strokeRect(-14, -8, 28, 14);
        D.rr(c, -20, 18, 40, 12, 5); c.fillStyle = '#8C8C86'; c.fill();
        c.restore();
        D.text(c, solName(b.solute), dx, dy - 46, { size: 11, align: 'center', color: P.muted });
      } else {
        c.save();
        D.rr(c, dx - 9, dy - 30, 18, 14, 6); c.fillStyle = '#3C3C3C'; c.fill();
        D.rr(c, dx - 7, dy - 16, 14, 44, 4); c.fillStyle = 'rgba(200,220,235,0.7)'; c.fill(); c.strokeStyle = P.text; c.lineWidth = 2; c.stroke();
        const sc = S.color(b.solute, sol.stock); if (sc.a) { c.fillStyle = rgba(sc, sc.a); c.fillRect(dx - 5, dy - 2, 10, 28); }
        c.beginPath(); c.moveTo(dx - 4, dy + 28); c.lineTo(dx, dy + 40); c.lineTo(dx + 4, dy + 28); c.fillStyle = P.text; c.fill();
        c.restore();
        if (dripping) for (let i = 0; i < 3; i++) {
          const k = (time * 2 + i / 3) % 1, y = dy + 42 + k * (top - dy - 42);
          c.beginPath(); c.arc(dx, y, 3.5, 0, 7); c.fillStyle = sc.a ? rgba(sc, Math.max(0.5, sc.a)) : 'rgba(120,190,235,0.9)'; c.fill();
        }
        D.text(c, solName(b.solute), dx, dy - 42, { size: 11, align: 'center', color: P.muted });
      }
      // the meter and the probe
      const mt = geo.meter, pr = probeAt();
      c.save(); c.strokeStyle = '#555'; c.lineWidth = 3; c.beginPath(); c.moveTo(mt.x + mt.w * 0.3, mt.y + mt.h);
      c.bezierCurveTo(mt.x + mt.w * 0.3, mt.y + mt.h + 40, pr.x + 30, pr.y - 30, pr.x, pr.y - 12); c.stroke(); c.restore();
      D.rr(c, mt.x, mt.y, mt.w, mt.h, 12); c.fillStyle = '#7A1E4E'; c.fill();
      D.rr(c, mt.x + 8, mt.y + 26, mt.w - 16, 28, 7); c.fillStyle = '#FFFDF2'; c.fill();
      D.text(c, t('panel.meter'), mt.x + mt.w / 2, mt.y + 14, { size: 12, align: 'center', color: '#FFFDF2' });
      const rd = hiddenMeter() ? t('meter.hidden') : fmtUnit(t, b.solute, reading(), unit);
      D.text(c, rd, mt.x + mt.w / 2, mt.y + 40, { size: mt.w < 130 ? 11 : 14, weight: 800, align: 'center', color: '#141414' });
      c.beginPath(); c.arc(pr.x, pr.y, 12, 0, 7); c.fillStyle = '#7A1E4E'; c.fill();
      c.beginPath(); c.arc(pr.x, pr.y, 6, 0, 7); c.fillStyle = '#FFFDF2'; c.fill();
      c.strokeStyle = '#7A1E4E'; c.lineWidth = 2; c.beginPath(); c.moveTo(pr.x - 9, pr.y); c.lineTo(pr.x + 9, pr.y); c.moveTo(pr.x, pr.y - 9); c.lineTo(pr.x, pr.y + 9); c.stroke();
      // the particle window: the same little cube of solution, its solute particles
      if (show.particles) {
        const pw = geo.parts, n = S.particlesInCube(m || 0);
        D.rr(c, pw.x, pw.y, pw.w, pw.h, 8); c.fillStyle = 'rgba(176,222,242,0.5)'; c.fill(); c.strokeStyle = P.text; c.lineWidth = 2; c.stroke();
        for (let i = 0; i < n; i++) {
          const u = ((i * 0.7548776662 + 0.5) % 1), v = ((i * 0.5698402910 + 0.5) % 1);   // (an even spread: the R2 sequence)
          const jig = ctx.reduce ? 0 : Math.sin(time * 3 + i) * 1.2;
          c.beginPath(); c.arc(pw.x + 6 + u * (pw.w - 12) + jig, pw.y + 6 + Math.abs(v) * (pw.h - 12), 3, 0, 7); c.fillStyle = sol.color || '#5B584F'; c.fill();
        }
        D.text(c, t('show.particles'), pw.x + pw.w / 2, pw.y + pw.h + 10, { size: 10, align: 'center', color: P.muted });
      }
      // the recorded line
      if (show.record) {
        const r = geo.rec;
        D.rr(c, r.x, r.y, r.w, r.h, 8); c.fillStyle = P.card2; c.fill(); c.strokeStyle = P.line; c.lineWidth = 2; c.stroke();
        const vals = trace.filter(v => v != null), top2 = Math.max(1, ...vals) * 1.1;
        c.strokeStyle = '#7A1E4E'; c.lineWidth = 2; c.beginPath();
        let pen = false;
        trace.forEach((v, i) => {
          if (v == null) { pen = false; return; }
          const x = r.x + 4 + (i / 240) * (r.w - 8), y = r.y + r.h - 4 - (v / top2) * (r.h - 8);
          if (pen) c.lineTo(x, y); else c.moveTo(x, y); pen = true;
        });
        c.stroke();
        D.text(c, fx(top2, 1), r.x + 4, r.y + 9, { size: 9, color: P.muted });
      }
    }

    // ---------------------------------------------------------------------------------- the pointer and the keys
    function down(x, y) {
      if (!geo) return;
      const pr = probeAt();
      if (Math.hypot(x - pr.x, y - pr.y) < 22) { dragging = 'probe'; return; }
      if (Math.hypot(x - geo.disp.x, y - geo.disp.y) < 40) {
        if (form === 'solid' && !lim.noSolid) { dragging = 'shaker'; lastShakeX = x; } else if (form === 'solution') { dragging = 'dropper'; dripping = true; refresh(); }
      }
    }
    function move(x, y) {
      if (dragging === 'probe') { probe = { spot: spotAt(x, y), x, y }; side.probe.set(probe.spot); refresh(); }
      else if (dragging === 'shaker') {
        shakerX = x;
        if (lastShakeX != null && x > geo.bx && x < geo.bx + geo.bw) { const d = Math.abs(x - lastShakeX); if (d > 0) setBeaker(S.addSolid(b, d * 0.0015), true); }
        lastShakeX = x;
      }
    }
    function up() { if (dragging === 'dropper') { dripping = false; refresh(); } dragging = null; lastShakeX = null; }
    function key(e) {
      const k = e.key.toLowerCase(), big = e.shiftKey ? 10 : 1;
      if (k === 'w') water(STEP_L * big);
      else if (k === 'd') drainL(STEP_L * big);
      else if (k === 'e') evapL(STEP_L * big);
      else if (k === 's') { if (form !== 'solid') setForm('solid'); shake(SHAKE_MOL); }
      else if (k === 'p') { if (form !== 'solution') setForm('solution'); squeeze(SQUEEZE_L); }
      else if (k === 'x') removeSolute();
      else if (k === 'm') { setProbe(SPOTS[(SPOTS.indexOf(probe.spot) + 1) % SPOTS.length]); side.probe.set(probe.spot); ctx.announce(probeWords()); }
      else return;
      e.preventDefault();
    }
    function stopFlow(k) { flow[k] = 0; side.flows[k].set(0); refresh(); }
    function setForm(f) { if (lim.noSolid && f === 'solid') return; form = f; side.form.set(f); dripping = false; refresh(); }

    // ---------------------------------------------------------------------------------- words
    function strength() {
      const m = M() || 0, s = S.SOLUTES[b.solute].sol;
      if (S.saturated(b)) return t('strength.limit');
      return t(m < s * 0.2 ? 'strength.weak' : m < s * 0.6 ? 'strength.medium' : 'strength.strong');
    }
    const volText = L => (marks === 'L' ? fx(L, 3) + ' L' : fx(L * 1000, 0) + ' mL');
    function describe() {
      if (b.waterL <= 1e-9 && b.mol <= 0) return t('desc.empty');
      if (b.mol <= 0) return t('desc.water', { v: volText(volShown()) });
      let s = t('desc.sol', { v: volText(volShown()), color: t('col.' + (lim.mystery ? 'mystery' : b.solute)), name: solName(b.solute).toLowerCase(), strength: strength() });
      if (S.solid(b) > 0) s += ', ' + t('desc.crystals');
      s += '. ' + (hiddenMeter() ? '' : probeWords());
      return s.trim();
    }
    function probeWords() { const r = reading(); return r == null ? t('meter.noLiquid') : t('meter.reads', { v: fmtUnit(t, b.solute, r, unit) }); }

    // ---------------------------------------------------------------------------------- the side panel
    function build() {
      const pm = ctx.panel(t('panel.meter'));
      side.reading = el('p', { class: 'readout', 'data-k': 'reading' }); pm.appendChild(side.reading);
      pm.appendChild(el('span', { class: 'meta', text: t('probe.label') }));
      side.probe = segK(ctx, pm, 'probe', { label: t('probe.label'), value: probe.spot, items: SPOTS.map(id => ({ id, text: t('probe.' + id) })), change: v => setProbe(v) });
      pm.appendChild(el('span', { class: 'meta', text: t('units.label') }));
      side.unit = segK(ctx, pm, 'unit', { label: t('units.label'), value: unit, items: ['mol', 'gL', 'pct', 'ppm'].map(id => ({ id, text: t('unit.' + id) })), change: v => { unit = v; refresh(); } });
      pm.appendChild(el('span', { class: 'meta', text: t('rule.label') }));
      side.rule = segK(ctx, pm, 'rule', { label: t('rule.label'), value: rule, items: [{ id: 'water', text: t('rule.water') }, { id: 'solution', text: t('rule.solution') }], change: v => { if (lim.lockRule) { side.rule.set(rule); return; } rule = v; refresh(); } });
      side.ruleDiff = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'rule-diff' }); pm.appendChild(side.ruleDiff);

      const ps = ctx.panel(t('panel.shelf'));
      side.shelf = segK(ctx, ps, 'shelf', { label: t('panel.shelf'), value: b.solute, items: S.SHELF.map(id => ({ id, text: t('sol.' + id) })), change: v => pickSolute(v) });
      side.mystery = el('p', { class: 'readout-sm', hidden: true, text: t('sol.mystery') }); ps.appendChild(side.mystery);
      ps.appendChild(el('span', { class: 'meta', text: t('form.label') }));
      side.form = segK(ctx, ps, 'form', { label: t('form.label'), value: form, items: [{ id: 'solid', text: t('form.solid') }, { id: 'solution', text: t('form.solution') }], change: v => setForm(v) });
      const row = el('div', { class: 'row' }); ps.appendChild(row);
      side.shake = btnK(ctx, row, 'shake', t('ctl.shake'), () => shake(SHAKE_MOL));
      side.squeeze = btnK(ctx, row, 'squeeze', t('ctl.squeeze'), () => squeeze(SQUEEZE_L));
      side.drip = btnK(ctx, row, 'drip', t('ctl.drip'), () => {});
      const startDrip = () => { if (form === 'solution') { dripping = true; refresh(); } }, endDrip = () => { if (dripping) { dripping = false; refresh(); } };
      side.drip.addEventListener('pointerdown', startDrip); side.drip.addEventListener('pointerup', endDrip); side.drip.addEventListener('pointerleave', endDrip); side.drip.addEventListener('pointercancel', endDrip);
      side.drip.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); startDrip(); } });
      side.drip.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') endDrip(); });
      side.remove = btnK(ctx, row, 'remove', t('ctl.remove'), removeSolute);
      side.safety = el('p', { class: 'meta dd-safety', style: 'margin:0', 'data-k': 'safety' }); ps.appendChild(side.safety);

      const pt = ctx.panel(t('panel.taps'));
      const rate = v => (v ? t('flow.rate', { v: Math.round(v * 1000) }) : t('flow.off'));
      side.flows = {};
      [['in', 'flow.in'], ['out', 'flow.out'], ['evap', 'flow.evap']].forEach(([k, label]) => {
        side.flows[k] = sliderK(ctx, pt, 'flow-' + k, { label: t(label), min: 0, max: S.FLOW_MAX, step: 0.005, value: 0, format: rate, change: v => { flow[k] = v; refresh(); } });
      });
      // the lamp works only while its slider is held: let go and it springs back to off
      ['pointerup', 'pointercancel', 'blur'].forEach(ev => side.flows.evap.input.addEventListener(ev, () => { if (flow.evap) stopFlow('evap'); }));
      pt.appendChild(el('span', { class: 'meta', text: t('marks.label') }));
      side.marks = segK(ctx, pt, 'marks', { label: t('marks.label'), value: marks, items: [{ id: 'L', text: t('marks.L') }, { id: 'mL', text: t('marks.mL') }], change: v => { marks = v; refresh(); } });

      const pb = ctx.panel(t('panel.beaker'));
      side.volume = el('p', { class: 'dd-out', 'data-k': 'volume' });
      side.amount = el('p', { class: 'dd-out', 'data-k': 'amount' });
      side.solid = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'solid' });
      side.balance = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'balance' });
      side.limit = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'limit' });
      side.parts = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'particles' });
      side.toneWords = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'tone', text: t('out.tone') });
      pb.append(side.volume, side.amount, side.solid, side.balance, side.limit, side.parts, side.toneWords, el('p', { class: 'meta', style: 'margin:0', text: t('out.max') }));
      const dr = el('div', { class: 'row' }); pb.appendChild(dr);
      btnK(ctx, dr, 'describe', t('ctl.describe'), () => { const s = describe(); ctx.announce(s); ctx.say(s); side.said.textContent = s; });
      side.said = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'said' }); pb.appendChild(side.said);

      const pw = ctx.panel(t('panel.show'));
      side.toggles = {};
      ['volume', 'amount', 'particles', 'record', 'predict', 'tone'].forEach(k => {
        side.toggles[k] = ctx.check(pw, t('show.' + k), show[k], v => {
          show[k] = v;
          if (k === 'record') trace = [];
          if (k === 'tone') tone.set(v);
          if (k === 'predict') { pred.base = M(); pred.shownM = null; pred.dirty = false; pred.choice = ''; side.pred.set(''); side.predOut.textContent = ''; }
          refresh();
        });
        side.toggles[k].dataset.k = 'show-' + k;
      });
      side.predPanel = ctx.panel(t('panel.predict'));
      side.predPanel.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('pred.note') }));
      side.pred = segK(ctx, side.predPanel, 'pred', { label: t('panel.predict'), value: '', items: ['up', 'down', 'same'].map(id => ({ id, text: t('pred.' + id) })), change: v => { pred.choice = v; } });
      const rr = el('div', { class: 'row' }); side.predPanel.appendChild(rr);
      btnK(ctx, rr, 'reveal', t('pred.reveal'), reveal);
      side.predOut = el('p', { class: 'dd-out', 'data-k': 'pred-out' }); side.predPanel.appendChild(side.predOut);
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('side.keys') }));
    }
    function reveal() {
      if (!pred.choice) { side.predOut.textContent = t('pred.pick'); return; }
      const now = M() || 0, was = pred.base || 0, d = now - was;
      const way = Math.abs(d) < 0.0005 ? 'same' : d > 0 ? 'up' : 'down';
      const vars = { way: t('way.' + way), from: fmtUnit(t, b.solute, was, unit), to: fmtUnit(t, b.solute, now, unit) };
      side.predOut.textContent = t(pred.choice === way ? 'pred.right' : 'pred.wrong', vars);
      ctx.announce(side.predOut.textContent);
      pred.base = now; pred.shownM = now; pred.dirty = false; pred.choice = ''; side.pred.set('');
      refresh();
    }
    function refresh() {
      if (!side.reading) return;
      const m = M(), sol = S.SOLUTES[b.solute], g = S.grams(b.solute, S.dissolved(b)), sl = S.solid(b);
      side.reading.textContent = hiddenMeter() ? t('meter.hidden') : fmtUnit(t, b.solute, reading(), unit);
      const mw = S.molarity(b, 'water'), ms = S.molarity(b, 'solution');
      side.ruleDiff.textContent = mw ? t('rule.diff', { a: fmtUnit(t, b.solute, mw, 'mol'), b: fmtUnit(t, b.solute, ms, 'mol'), p: fx(100 * (1 - ms / mw), 1) }) : '';
      side.rule.disable(lim.lockRule);
      side.volume.hidden = !show.volume; side.volume.textContent = t('out.volume', { v: volText(volShown()) });
      side.amount.hidden = !show.amount; side.amount.textContent = t('out.amount', { g: fx(g, 1), m: fx(S.dissolved(b), 3) });
      side.solid.textContent = b.mol > 0 ? (sl > 0 ? t('out.saturated') + ' ' + t('out.solid', { g: fx(S.grams(b.solute, sl), 1), m: fx(sl, 3) }) : t('out.noSolid')) : '';
      side.balance.textContent = t('out.balance', { g: fx(S.massG(b), 1) });
      side.limit.hidden = !!lim.mystery;
      side.limit.textContent = t('out.limit', { name: solName(b.solute), s: fx(sol.sol, 2), t: sol.tempC });
      side.parts.hidden = !show.particles; side.parts.textContent = t('out.particles', { n: S.particlesInCube(m || 0) });
      side.toneWords.hidden = !show.tone;
      side.predPanel.hidden = !show.predict;
      side.shelf.el.hidden = !!lim.mystery; side.mystery.hidden = !lim.mystery;
      side.shelf.disable(lim.lockSolute);
      side.safety.textContent = lim.mystery ? t('hazard.mystery') : sol.kind === 'lab' ? t('hazard.lab') + ' ' + t('hazard.' + b.solute) : t('hazard.kitchen');
      side.form.disable(lim.noSolid);
      side.shake.hidden = form !== 'solid'; side.shake.disabled = lim.noSolid;
      side.squeeze.hidden = side.drip.hidden = form !== 'solution';
      side.remove.disabled = lim.noRemove || b.mol <= 0;
      ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.counter') + ' ' + describe());
    }

    build();
    ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.counter') });
    refresh();
    return {
      stop() { ctx.stageEl.stop(); tone.stop(); },
      beaker: () => b, reading, molarity: () => S.molarity(b, 'water'), form: () => form,
      /** Sets the counter up for a challenge. */
      set(o) {
        if (o.beaker) { b = o.beaker; wasSat = S.saturated(b) && S.solid(b) > 0; side.shelf.set(b.solute); }
        if (o.lim) Object.assign(lim, o.lim);
        if (o.form) { form = o.form; side.form.set(form); }
        if (o.probe) { probe = { spot: o.probe, x: null, y: null }; side.probe.set(o.probe); }
        if (lim.lockRule) { rule = 'water'; side.rule.set('water'); }
        if (o.q) q = o.q;
        refresh();
      },
      ask(fields) { answers = askPanel(ctx, fields); },
      answers: () => answers(),
      debug: () => ({ b: { ...b }, M: M(), Mw: S.molarity(b, 'water'), solid: S.solid(b), saturated: S.saturated(b), reading: reading(), form, unit, rule, marks, flow: { ...flow }, dripping,
        probe: { ...probe }, show: { ...show }, lim: { ...lim }, hidden: hiddenMeter(), q, trace: trace.length, described: describe(),
        geo: geo && { bx: geo.bx, by: geo.by, bw: geo.bw, bh: geo.bh, w: geo.w, h: geo.h, disp: geo.disp, tap: geo.tap, drain: geo.drain, meter: geo.meter, parts: geo.parts, rec: geo.rec, bal: geo.bal, probe: probeAt(), level: levelY() } }),
    };
  }

  // ================================================================================================ the recipe
  function mountRecipe(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    let id = 'drink', mol = 0.5, L = 0.5, values = false, geo = null, time = 0, answers = () => [];
    const hide = { M: false, grams: false }, lock = { mol: false, solute: false };
    let q = null;
    const tone = makeTone(); let toneOn = false;
    const side = {};
    const r = () => S.recipe(id, mol, L);
    const qMol = m => t('q.mol.' + (m <= 0 ? 0 : m < 0.34 ? 1 : m < 0.67 ? 2 : 3));
    const qL = l => t('q.L.' + (l < 0.45 ? 0 : l < 0.8 ? 1 : 2));
    const qM = m => t('q.M.' + (m <= 0 ? 0 : m < 1.67 ? 1 : m < 3.34 ? 2 : 3));
    const Mtext = () => (hide.M ? t('rec.hidden') : values ? fx(r().M, 3) + ' mol/L' : qM(r().M));
    function layout(w, h) {
      const top0 = room(ctx), hh = h - top0;
      const barW = 34, barH = Math.min(hh - 80, 360), barX = w - barW - Math.max(40, w * 0.08), barY = top0 + 40 + (hh - 80 - barH) / 2;
      const bw = Math.min(barX - 60, hh * 0.6, 300), bh = Math.min(hh - 70, bw * 1.15);
      const bx = Math.max(16, (barX - bw) / 2 - 10), by = top0 + (hh - bh) / 2 + 10;
      return { w, h, bx, by, bw, bh, barX, barY, barW, barH };
    }
    function draw(c, w, h, dt) {
      time += dt;
      if (toneOn && dt > 0) tone.update(r().M / 5, r().over, time);
      if (w < 120 || h < 160) return;
      geo = layout(w, h);
      const P = colors(), rr = r(), sol = S.SOLUTES[id];
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      const top = geo.by + geo.bh * (1 - L);
      const col = S.color(id, rr.M);
      liquid(c, geo.bx, top, geo.bw, geo.by + geo.bh - top, col, col.a);
      if (rr.solid > 0) crystals(c, geo.bx + 4, geo.by + geo.bh - 2, geo.bw - 8, Math.min(140, Math.ceil(rr.over * 50) + 4), sol.color);
      const ticks = []; for (let i = 1; i <= 10; i++) ticks.push({ y: geo.by + geo.bh * (1 - i / 10), label: values && (i === 5 || i === 10) ? (i === 5 ? '0.5 L' : '1 L') : '' });
      glass(c, geo.bx, geo.by, geo.bw, geo.bh, P, ticks);
      D.pill(c, geo.bx + geo.bw / 2, geo.by + geo.bh * 0.28, t('sol.' + id), P.line, { size: 15 });
      D.text(c, sol.formula, geo.bx + geo.bw / 2, geo.by + geo.bh * 0.28 + 24, { size: 12, align: 'center', color: P.muted });
      if (rr.saturated && rr.solid > 0) D.pill(c, geo.bx + geo.bw / 2, geo.by - 14, t('out.saturated').split(':')[0], '#C0392B');
      // the molarity bar: 0 to 5 mol/L, shaded in the solute's color, the limit marked
      const { barX, barY, barW, barH } = geo;
      const g = c.createLinearGradient(0, barY + barH, 0, barY);
      const full = S.color(id, Math.min(5, sol.sol));
      g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, sol.color ? rgba(full, 1) : 'rgba(140,140,134,0.8)');
      c.fillStyle = g; c.fillRect(barX, barY, barW, barH); c.strokeStyle = P.text; c.lineWidth = 2; c.strokeRect(barX, barY, barW, barH);
      D.text(c, values ? '5 mol/L' : t('rec.high'), barX + barW / 2, barY - 12, { size: 12, align: 'center', color: P.text });
      D.text(c, values ? '0' : t('rec.zero'), barX + barW / 2, barY + barH + 12, { size: 12, align: 'center', color: P.text });
      if (sol.sol <= 5) {
        const ly = barY + barH * (1 - sol.sol / 5);
        if (rr.saturated) { c.fillStyle = '#A3A39D'; c.fillRect(barX + 1, barY + 1, barW - 2, ly - barY - 1); }   // past the limit: nothing above it can be reached
        c.setLineDash([5, 4]); c.beginPath(); c.moveTo(barX - 8, ly); c.lineTo(barX + barW + 8, ly); c.stroke(); c.setLineDash([]);
        D.text(c, t('rec.limitMark'), barX - 10, ly, { size: 11, align: 'right', color: P.muted });
      }
      if (!hide.M) {
        const py = barY + barH * (1 - Math.min(5, rr.M) / 5);
        c.beginPath(); c.moveTo(barX + barW + 4, py); c.lineTo(barX + barW + 20, py - 9); c.lineTo(barX + barW + 20, py + 9); c.closePath();
        c.fillStyle = P.text; c.fill();
        if (values) D.text(c, fx(rr.M, 2), barX + barW + 24, py, { size: 12, color: P.text });
      }
    }
    function key(e) {
      const big = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { if (lock.mol) return; mol = clamp(Math.round((mol + (e.key === 'ArrowUp' ? 0.01 : -0.01) * big) * 100) / 100, 0, 1); side.mol.set(mol); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { L = clamp(Math.round((L + (e.key === 'ArrowRight' ? 0.01 : -0.01) * big) * 100) / 100, 0.2, 1); side.L.set(L); }
      else return;
      e.preventDefault(); refresh();
    }
    function build() {
      const pr = ctx.panel(t('panel.result'));
      side.M = el('p', { class: 'readout', 'data-k': 'molarity' });
      side.work = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'work' });
      side.grams = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'grams' });
      side.sat = el('p', { class: 'dd-out', 'data-k': 'sat' });
      side.lim = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'limit' });
      pr.append(side.M, side.work, side.grams, side.sat, side.lim);
      const pc = ctx.panel(t('panel.recipe'));
      side.mol = sliderK(ctx, pc, 'mol', { label: t('rec.mol'), min: 0, max: 1, step: 0.01, value: mol, format: v => (values ? fx(v, 2) + ' mol' : qMol(v)), change: v => { if (lock.mol) { side.mol.set(mol); return; } mol = v; refresh(); } });
      side.L = sliderK(ctx, pc, 'liters', { label: t('rec.L'), min: 0.2, max: 1, step: 0.01, value: L, format: v => (values ? fx(v, 2) + ' L' : qL(v)), change: v => { L = v; refresh(); } });
      side.values = ctx.check(pc, t('rec.values'), values, v => { values = v; side.mol.set(mol); side.L.set(L); refresh(); }); side.values.dataset.k = 'values';
      const ps = ctx.panel(t('panel.shelf'));
      side.shelf = segK(ctx, ps, 'shelf', { label: t('panel.shelf'), value: id, items: S.RECIPE.map(x => ({ id: x, text: t('sol.' + x) })), change: v => { if (lock.solute) { side.shelf.set(id); return; } id = v; refresh(); } });
      side.safety = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'safety' }); ps.appendChild(side.safety);
      side.tone = ctx.check(ps, t('show.tone'), false, v => { toneOn = v; tone.set(v); refresh(); }); side.tone.dataset.k = 'tone';
      side.toneWords = el('p', { class: 'meta', style: 'margin:0', text: t('out.tone') }); ps.appendChild(side.toneWords);
      const dr = el('div', { class: 'row' }); ps.appendChild(dr);
      btnK(ctx, dr, 'describe', t('ctl.describe'), () => { const s = describe(); ctx.announce(s); ctx.say(s); side.said.textContent = s; });
      side.said = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'said' }); ps.appendChild(side.said);
    }
    const describe = () => t('desc.recipe', { name: t('sol.' + id), m: values ? fx(mol, 2) + ' mol' : qMol(mol), l: values ? fx(L, 2) + ' L' : qL(L), M: Mtext() }) + (r().solid > 0 ? '. ' + t('rec.sat', { s: fx(r().solid, 2) }) : '.');
    function refresh() {
      if (!side.M) return;
      const rr = r(), sol = S.SOLUTES[id];
      side.M.textContent = t('rec.M', { v: Mtext() });
      side.work.hidden = !values || hide.M; side.work.textContent = t('rec.work', { m: fx(rr.dissolved, 2), l: fx(L, 2), M: fx(rr.M, 3) });
      side.grams.hidden = !values || hide.grams; side.grams.textContent = t('rec.grams', { m: fx(mol, 2), mm: fx(sol.mm, 1), g: fx(mol * sol.mm, 1), name: t('sol.' + id).toLowerCase() });
      side.sat.textContent = rr.solid > 0 ? t('rec.sat', { s: fx(rr.solid, 2) }) : '';
      side.lim.textContent = t('rec.limit', { name: t('sol.' + id), s: fx(sol.sol, 2), where: t(sol.sol <= 5 ? 'rec.limitOn' : 'rec.limitOff') });
      side.safety.textContent = sol.kind === 'lab' ? t('hazard.lab') + ' ' + t('hazard.' + id) : t('hazard.kitchen');
      side.toneWords.hidden = !toneOn;
      side.mol.input.disabled = lock.mol; side.shelf.disable(lock.solute);
      ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.recipe') + ' ' + describe());
    }
    build();
    ctx.stageEl = ctx.stage({ draw, key, label: t('bench.recipe') });
    refresh();
    return {
      stop() { ctx.stageEl.stop(); tone.stop(); },
      get: () => ({ id, mol, L, ...r() }),
      set(o) {
        if (o.id) { id = o.id; side.shelf.set(id); }
        if (o.mol != null) { mol = o.mol; }
        if (o.L != null) { L = o.L; }
        if (o.values != null) { values = o.values; side.values.checked = values; }
        side.mol.set(mol); side.L.set(L);
        Object.assign(hide, o.hide || {}); Object.assign(lock, o.lock || {});
        if (o.q) q = o.q;
        refresh();
      },
      ask(fields) { answers = askPanel(ctx, fields); },
      answers: () => answers(),
      debug: () => ({ q, id, mol, L, values, toneOn, hide: { ...hide }, lock: { ...lock }, r: r(), described: describe(), geo }),
    };
  }

  // ================================================================================================ dilute
  function mountDilute(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    const NAMES = ['A', 'B', 'C'];
    let id = 'copper', stockM = S.SOLUTES.copper.stock, pipV = 0.01, src = 'stock', into = 0, meterOn = 'stock', unit = 'mol';
    let flasks = [S.flask(0.1), S.flask(0.1), S.flask(0.1)];
    const last = [null, null, null];    // the one pour in each flask so far: { M, V } (several pours: null + many)
    const many = [false, false, false];
    const hide = { numbers: false }, lock = { stock: false };
    let q = null;
    let geo = null, time = 0, flash = 0;
    const side = {};
    const srcM = () => (src === 'stock' ? stockM : S.flaskM(flasks[+src]));
    const fname = i => t('fl.' + NAMES[i]);
    function pipette() {
      if (src !== 'stock' && +src === into) { ctx.toast(t('pip.same')); return; }
      const M = srcM();
      if (src !== 'stock') {
        const f = flasks[+src];
        if (!f.liquidL) { ctx.toast(t('pip.emptySrc')); return; }
        if (f.liquidL < pipV - 1e-9) { ctx.toast(t('pip.notEnough')); return; }
      }
      const n = S.pipetteInto(flasks[into], M, pipV);
      if (!n) { ctx.toast(t('pip.over')); return; }
      if (src !== 'stock') { const f = flasks[+src]; flasks[+src] = { ...f, mol: Math.max(0, f.mol - M * pipV), liquidL: Math.max(0, f.liquidL - pipV) }; }
      if (flasks[into].liquidL > 0) many[into] = true; else last[into] = { M, V: pipV };
      flasks[into] = n; flash = 0.6; ctx.sfx('click'); refresh();
    }
    function fill() { flasks[into] = S.fillToLine(flasks[into]); ctx.sfx('click'); refresh(); }
    function emptyFlask() { flasks[into] = S.flask(flasks[into].size); last[into] = null; many[into] = false; refresh(); }
    function setSize(v) {
      if (flasks[into].liquidL > 0) { ctx.toast(t('pip.sizeLocked')); side.size.set(String(flasks[into].size * 1000)); return; }
      flasks[into] = S.flask(+v / 1000); refresh();
    }
    function layout(w, h) {
      const narrow = w < 520, top0 = room(ctx), pl = narrow ? 44 : 64;
      const fw = Math.min(150, (w - 40) / (narrow ? 3.4 : 4.6)), fh = Math.min(fw * 1.9, (h - top0) * (narrow ? 0.4 : 0.62));
      const floor = h - 44;
      const stock = { x: 14, y: floor - fh * 0.8, w: fw * 0.9, h: fh * 0.8 };
      const f0 = narrow ? 14 : stock.x + stock.w + fw * 0.6;
      const fl = NAMES.map((_, i) => ({ x: narrow ? f0 + i * (fw + (w - 28 - 3 * fw) / 2) : f0 + i * (fw + 18), y: floor - fh, w: fw, h: fh }));
      if (narrow) { stock.y = top0 + 66; stock.h = Math.max(30, Math.min(stock.h, floor - fh - pl - 40 - stock.y)); }
      const mw = Math.min(200, w * 0.45);
      return { w, h, floor, stock, fl, narrow, pl, meter: { x: w - mw - 8, y: top0 + 8, w: mw, h: 50 } };
    }
    const shown = M => (hide.numbers ? '?' : fmtUnit(t, id, M, unit));
    function draw(c, w, h, dt) {
      time += dt; flash = Math.max(0, flash - dt);
      if (w < 120 || h < 160) return;
      geo = layout(w, h);
      const P = colors();
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      c.fillStyle = P.card2; c.fillRect(0, geo.floor, w, h - geo.floor);
      // the stock bottle
      const s = geo.stock, sc = S.color(id, stockM);
      D.rr(c, s.x, s.y, s.w, s.h, 10); c.fillStyle = 'rgba(176,222,242,0.5)'; c.fill();
      c.save(); D.rr(c, s.x, s.y + s.h * 0.2, s.w, s.h * 0.8, 10); c.clip(); c.fillStyle = sc.a ? rgba(sc, sc.a) : 'rgba(176,222,242,0.8)'; c.fillRect(s.x, s.y, s.w, s.h); c.restore();
      D.rr(c, s.x, s.y, s.w, s.h, 10); c.strokeStyle = P.text; c.lineWidth = 2; c.stroke();
      D.rr(c, s.x + s.w * 0.3, s.y - 14, s.w * 0.4, 16, 4); c.fillStyle = '#3C3C3C'; c.fill();
      D.text(c, t('src.stock'), s.x + s.w / 2, s.y + s.h + 12, { size: 11, align: 'center', color: P.text });
      D.text(c, fmtUnit(t, id, stockM, 'mol'), s.x + s.w / 2, s.y + s.h + 26, { size: 10, align: 'center', color: P.muted });
      // the flasks: a bulb, a neck and the line
      geo.fl.forEach((f, i) => {
        const fk = flasks[i], M = S.flaskM(fk), cx = f.x + f.w / 2, bulbR = f.w * 0.46, bulbY = f.y + f.h - bulbR;
        const neckW = f.w * 0.22, neckTop = f.y + 6, lineY = f.y + f.h * 0.3;
        const totalH = (f.y + f.h) - lineY;    // from the floor to the line: the flask's size
        const lvl = f.y + f.h - totalH * (fk.liquidL / fk.size);
        const col = S.color(id, M || 0);
        const a = Math.asin(neckW / 2 / bulbR), joinY = bulbY - bulbR * Math.cos(a);
        c.save(); c.beginPath();
        c.moveTo(cx - neckW / 2, neckTop); c.lineTo(cx - neckW / 2, joinY); c.arc(cx, bulbY, bulbR, -Math.PI / 2 - a, -Math.PI / 2 + a - Math.PI * 2, true);
        c.lineTo(cx + neckW / 2, neckTop); c.closePath();
        c.save(); c.clip(); c.fillStyle = 'rgba(176,222,242,0.18)'; c.fillRect(f.x - 10, f.y, f.w + 20, f.h);
        if (fk.liquidL > 0) { c.fillStyle = 'rgba(176,222,242,0.6)'; c.fillRect(f.x - 10, lvl, f.w + 20, f.y + f.h - lvl); if (col.a) { c.fillStyle = rgba(col, col.a); c.fillRect(f.x - 10, lvl, f.w + 20, f.y + f.h - lvl); } }
        c.restore();
        c.strokeStyle = into === i ? '#1F9D63' : P.text; c.lineWidth = into === i ? 3.5 : 2; c.stroke(); c.restore();
        c.strokeStyle = P.text; c.lineWidth = 2; c.beginPath(); c.moveTo(cx - neckW / 2 - 5, lineY); c.lineTo(cx + neckW / 2 + 5, lineY); c.stroke();
        D.text(c, NAMES[i] + ' · ' + Math.round(fk.size * 1000) + ' mL', cx, f.y + f.h + 12, { size: 11, align: 'center', color: P.text });
        D.text(c, fk.liquidL ? shown(M) : '—', cx, f.y + f.h + 26, { size: 10, align: 'center', color: P.muted });
      });
      // the pipette over the flask it pours into
      const tf = geo.fl[into], px = tf.x + tf.w / 2, pl = geo.pl, pTop = tf.y - pl - 6;
      const pc = S.color(id, srcM() || 0);
      D.rr(c, px - 5, pTop, 10, pl, 4); c.fillStyle = 'rgba(176,222,242,0.5)'; c.fill(); c.strokeStyle = P.text; c.lineWidth = 1.5; c.stroke();
      const fillH = (pl - 4) * (pipV / 0.05);
      c.fillStyle = pc.a ? rgba(pc, Math.max(0.3, pc.a)) : 'rgba(120,190,235,0.8)'; c.fillRect(px - 4, pTop + pl - 2 - fillH, 8, fillH);
      if (flash > 0 && !ctx.reduce) { c.beginPath(); c.arc(px, pTop + pl + 6 + (0.6 - flash) * 20, 3, 0, 7); c.fill(); }
      D.text(c, fx(pipV * 1000, 1) + ' mL', px + 10, pTop + 10, { size: 10, color: P.muted });
      // the meter
      const mt = geo.meter;
      D.rr(c, mt.x, mt.y, mt.w, mt.h, 10); c.fillStyle = '#7A1E4E'; c.fill();
      const mm = meterOn === 'stock' ? stockM : S.flaskM(flasks[+meterOn]);
      D.text(c, (meterOn === 'stock' ? t('src.stock') : fname(+meterOn)) + ': ' + (meterOn === 'stock' ? fmtUnit(t, id, mm, unit) : shown(mm)), mt.x + mt.w / 2, mt.y + mt.h / 2, { size: mt.w < 170 ? 11 : 13, weight: 800, align: 'center', color: '#FFFDF2' });
    }
    function key(e) {
      if (['1', '2', '3'].includes(e.key)) { into = +e.key - 1; side.into.set(String(into)); refresh(); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { pipV = clamp(Math.round((pipV + (e.key === 'ArrowUp' ? 0.0005 : -0.0005) * (e.shiftKey ? 10 : 1)) * 20000) / 20000, 0.0005, 0.05); side.pip.set(pipV * 1000); refresh(); }
      else if (e.key.toLowerCase() === 'p') pipette();
      else if (e.key.toLowerCase() === 'f') fill();
      else if (e.key.toLowerCase() === 'x') emptyFlask();
      else return;
      e.preventDefault();
    }
    function build() {
      const pf = ctx.panel(t('panel.flasks'));
      side.lines = NAMES.map((_, i) => { const p = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'flask-' + i }); pf.appendChild(p); return p; });
      side.work = el('p', { class: 'dd-out', 'data-k': 'work' }); pf.appendChild(side.work);
      pf.appendChild(el('span', { class: 'meta', text: t('meter.on') }));
      side.meter = segK(ctx, pf, 'meter', { label: t('meter.on'), value: meterOn, items: [{ id: 'stock', text: t('src.stock') }, ...NAMES.map((n, i) => ({ id: String(i), text: n }))], change: v => { meterOn = v; refresh(); } });
      side.unit = segK(ctx, pf, 'unit', { label: t('units.label'), value: unit, items: ['mol', 'mmol', 'gL', 'ppm'].map(x => ({ id: x, text: t('unit.' + x) })), change: v => { unit = v; refresh(); } });
      const pp = ctx.panel(t('panel.pipette'));
      pp.appendChild(el('span', { class: 'meta', text: t('pip.from') }));
      side.src = segK(ctx, pp, 'from', { label: t('pip.from'), value: src, items: [{ id: 'stock', text: t('src.stock') }, { id: '0', text: t('fl.A') }, { id: '1', text: t('fl.B') }], change: v => { src = v; refresh(); } });
      side.pip = sliderK(ctx, pp, 'pip', { label: t('pip.V'), min: 0.5, max: 50, step: 0.5, value: pipV * 1000, format: v => fx(v, 1) + ' mL', change: v => { pipV = v / 1000; refresh(); } });
      pp.appendChild(el('span', { class: 'meta', text: t('pip.into') }));
      side.into = segK(ctx, pp, 'into', { label: t('pip.into'), value: String(into), items: NAMES.map((n, i) => ({ id: String(i), text: t('fl.' + n) })), change: v => { into = +v; side.size.set(String(Math.round(flasks[into].size * 1000))); refresh(); } });
      pp.appendChild(el('span', { class: 'meta', text: t('pip.size') }));
      side.size = segK(ctx, pp, 'size', { label: t('pip.size'), value: '100', items: ['50', '100', '250'].map(x => ({ id: x, text: x + ' mL' })), change: setSize });
      const row = el('div', { class: 'row' }); pp.appendChild(row);
      btnK(ctx, row, 'pipette', t('ctl.pipette'), pipette, 'btn-go');
      btnK(ctx, row, 'fill', t('ctl.fill'), fill);
      btnK(ctx, row, 'empty', t('ctl.emptyFlask'), emptyFlask);
      const ps = ctx.panel(t('panel.stock'));
      side.shelf = segK(ctx, ps, 'shelf', { label: t('panel.stock'), value: id, items: S.STOCKS.map(x => ({ id: x, text: t('sol.' + x) })), change: v => { if (lock.stock) { side.shelf.set(id); return; } id = v; stockM = Math.min(S.SOLUTES[id].stock, maxStock()); side.stock.input.max = maxStock(); side.stock.set(stockM); refresh(); } });
      side.stock = sliderK(ctx, ps, 'stock', { label: t('stock.M'), min: 0.1, max: maxStock(), step: 0.05, value: stockM, format: v => fx(v, 2) + ' mol/L', change: v => { if (lock.stock) { side.stock.set(stockM); return; } stockM = v; refresh(); } });
      side.safety = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'safety' }); ps.appendChild(side.safety);
      const dr = el('div', { class: 'row' }); ps.appendChild(dr);
      btnK(ctx, dr, 'describe', t('ctl.describe'), () => { const s = describe(); ctx.announce(s); ctx.say(s); side.said.textContent = s; });
      side.said = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'said' }); ps.appendChild(side.said);
    }
    const maxStock = () => Math.min(5, Math.floor(S.SOLUTES[id].sol * 20) / 20);
    function flaskLine(i) {
      const f = flasks[i], M = S.flaskM(f), v = fx(f.liquidL * 1000, 1);
      if (!f.liquidL) return t('fl.empty', { f: fname(i) });
      if (hide.numbers) return t('fl.hidden', { f: fname(i), v });
      return t(Math.abs(f.liquidL - f.size) < 1e-9 ? 'fl.full' : 'fl.part', { f: fname(i), v, M: fmtUnit(t, id, M, unit) });
    }
    function workLine(i) {
      const f = flasks[i];
      if (!f.liquidL || hide.numbers) return '';
      if (!many[i] && last[i]) return t('fl.work', { f: fname(i), M1: fx(last[i].M, 4), v1: fx(last[i].V * 1000, 1), v2: fx(f.liquidL * 1000, 1), M2: fx(S.flaskM(f), 5) });
      return t('fl.workMany', { f: fname(i), mm: fx(f.mol * 1000, 4), v: fx(f.liquidL * 1000, 1), M: fx(S.flaskM(f), 5) });
    }
    const describe = () => t('desc.dilute', { M: fmtUnit(t, id, stockM, 'mol'), name: t('sol.' + id).toLowerCase(), flasks: NAMES.map((_, i) => flaskLine(i)).join('. ') + '.' });
    function refresh() {
      if (!side.lines) return;
      side.lines.forEach((p, i) => { p.textContent = flaskLine(i); });
      side.work.textContent = workLine(into);
      const sol = S.SOLUTES[id];
      side.safety.textContent = sol.kind === 'lab' ? t('hazard.lab') + ' ' + t('hazard.' + id) : t('hazard.kitchen');
      side.shelf.disable(lock.stock); side.stock.input.disabled = lock.stock;
      ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.dilute') + ' ' + describe());
    }
    build();
    ctx.stageEl = ctx.stage({ draw, key, label: t('bench.dilute') });
    refresh();
    return {
      stop() { ctx.stageEl.stop(); },
      flasks: () => flasks.map(f => ({ ...f, M: S.flaskM(f) })), stock: () => ({ id, M: stockM }),
      set(o) {
        if (o.id) { id = o.id; side.shelf.set(id); side.stock.input.max = maxStock(); }
        if (o.stockM) { stockM = o.stockM; side.stock.set(stockM); }
        Object.assign(hide, o.hide || {}); Object.assign(lock, o.lock || {});
        if (o.q) q = o.q;
        refresh();
      },
      debug: () => ({ q, id, stockM, pipV, src, into, meterOn, unit, flasks: flasks.map(f => ({ ...f, M: S.flaskM(f) })), hide: { ...hide }, described: describe(), geo }),
    };
  }

  // ================================================================================================ heat
  function mountHeat(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    let s = S.warmBeaker('saltpeter', 40, 20), target = 20, slow = false, bloomed = false, bloomT = 0, geo = null, time = 0, answers = () => [];
    let lastRegion = '', q = null;
    const side = {};
    const name = id => t('sol.' + id);
    function step(dt) {
      if (Math.abs(s.T - target) < 1e-9) return;
      const rate = slow ? 4 : 25;
      const T = ctx.reduce || dt === Infinity ? target : s.T + clamp(target - s.T, -rate * dt, rate * dt);
      s = S.setTemp(s, Math.abs(T - target) < 0.05 ? target : T, slow);
      refresh();
    }
    function addG(g) { s = S.addGrams(s, g); bloomed = false; ctx.sfx('click'); refresh(); }
    function pourOut() { s = { ...S.warmBeaker(s.id, 0, s.T) }; bloomed = false; refresh(); }
    function seedIt() {
      const grew = s.sup && s.g > S.warmLimit(s);
      s = S.seed(s); bloomed = bloomed || grew; if (grew) bloomT = 1.2;
      refresh();
      ctx.toast(t(grew ? 'heat.seeded' : 'heat.noSeed'));
    }
    function pick(id) { s = S.warmBeaker(id, 0, s.T); bloomed = false; refresh(); }
    function layout(w, h) {
      const narrow = w < 560, top0 = room(ctx), hh = h - top0;
      const left = narrow ? { x: 0, y: top0, w, h: hh * 0.5 } : { x: 0, y: top0, w: w * 0.42, h: hh };
      const graph = narrow ? { x: 46, y: top0 + hh * 0.5 + 20, w: w - 62, h: hh * 0.5 - 56 } : { x: w * 0.42 + 46, y: top0 + 30, w: w * 0.58 - 66, h: hh - 76 };
      const bw = Math.min(left.w * 0.55, left.h * 0.5), bh = bw * 0.85;
      const bx = left.x + (left.w - bw) / 2 - 10, by = left.y + left.h - bh - 46;
      return { w, h, narrow, left, graph, bx, by, bw, bh };
    }
    function draw(c, w, h, dt) {
      time += dt; bloomT = Math.max(0, bloomT - dt);
      if (dt > 0) step(dt);
      if (w < 120 || h < 160) return;
      geo = layout(w, h);
      const P = colors(), sol = S.SOLUTES[s.id];
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      // the hot plate (glowing as it warms) or the ice bath
      const plateY = geo.by + geo.bh + 2;
      D.rr(c, geo.bx - 16, plateY, geo.bw + 32, 22, 6); c.fillStyle = '#5B584F'; c.fill();
      if (s.T > 25) { c.fillStyle = `rgba(255,90,40,${clamp((s.T - 25) / 75, 0, 1) * 0.9})`; c.fillRect(geo.bx - 8, plateY + 3, geo.bw + 16, 5); }
      D.text(c, t(s.T < 15 ? 'heat.cold' : 'heat.hot'), geo.bx + geo.bw / 2, plateY + 34, { size: 11, align: 'center', color: P.muted });
      if (s.T < 15) {
        c.fillStyle = 'rgba(150,200,240,0.35)'; c.fillRect(geo.bx - 14, geo.by + geo.bh * 0.35, geo.bw + 28, geo.bh * 0.65);
        for (let i = 0; i < 6; i++) { c.fillStyle = 'rgba(220,240,255,0.95)'; D.rr(c, geo.bx - 12 + (i % 2) * (geo.bw + 12), geo.by + geo.bh * (0.4 + 0.18 * Math.floor(i / 2)), 12, 12, 3); c.fill(); }
      }
      const top = geo.by + geo.bh * 0.35;
      const dis = S.warmDissolved(s), solid = S.warmSolid(s);
      const tint = sol.color ? S.color(s.id, Math.min(sol.sol, (dis * 10 * 0.997) / sol.mm)) : { a: 0 };
      liquid(c, geo.bx, top, geo.bw, geo.by + geo.bh - top, tint, tint.a);
      if (solid > 0) crystals(c, geo.bx + 4, geo.by + geo.bh - 2, geo.bw - 8, Math.min(140, Math.ceil(solid * (bloomT > 0 ? 1.4 - bloomT * 0.5 : 1.4)) + 2), sol.color);
      glass(c, geo.bx, geo.by, geo.bw, geo.bh, P, []);
      // the thermometer
      const tx = geo.bx + geo.bw + 26, ty0 = geo.by - 10, ty1 = geo.by + geo.bh - 10;
      D.rr(c, tx - 5, ty0, 10, ty1 - ty0, 5); c.fillStyle = P.card2; c.fill(); c.strokeStyle = P.text; c.lineWidth = 1.5; c.stroke();
      const ty = ty1 - (ty1 - ty0 - 6) * (s.T / 100);
      c.fillStyle = '#D9503F'; c.fillRect(tx - 2.5, ty, 5, ty1 - ty); c.beginPath(); c.arc(tx, ty1 + 4, 8, 0, 7); c.fill();
      D.text(c, Math.round(s.T) + ' °C', tx, ty0 - 10, { size: 12, weight: 800, align: 'center', color: P.text });
      // the graph: the curve, the regions, the beaker's point
      const g = geo.graph, ys = S.CURVES[s.id], ymax = Math.max(...ys) * 1.15;
      const X = T => g.x + (T / 100) * g.w, Y = v => g.y + g.h - (v / ymax) * g.h;
      c.save(); c.beginPath(); c.moveTo(X(0), Y(ys[0]));
      for (let T = 0; T <= 100; T += 2) c.lineTo(X(T), Y(S.curveAt(s.id, T)));
      c.lineTo(X(100), g.y); c.lineTo(X(0), g.y); c.closePath(); c.fillStyle = 'rgba(255,122,89,0.13)'; c.fill(); c.restore();
      c.save(); c.beginPath(); c.moveTo(X(0), Y(ys[0]));
      for (let T = 0; T <= 100; T += 2) c.lineTo(X(T), Y(S.curveAt(s.id, T)));
      c.lineTo(X(100), g.y + g.h); c.lineTo(X(0), g.y + g.h); c.closePath(); c.fillStyle = 'rgba(102,199,146,0.15)'; c.fill(); c.restore();
      c.strokeStyle = P.text; c.lineWidth = 2; c.beginPath(); c.moveTo(g.x, g.y); c.lineTo(g.x, g.y + g.h); c.lineTo(g.x + g.w, g.y + g.h); c.stroke();
      for (let T = 0; T <= 100; T += 20) D.text(c, String(T), X(T), g.y + g.h + 10, { size: 10, align: 'center', color: P.muted });
      const yStep = ymax > 300 ? 100 : ymax > 120 ? 50 : ymax > 60 ? 20 : 10;
      for (let v = 0; v <= ymax; v += yStep) { D.text(c, String(v), g.x - 6, Y(v), { size: 10, align: 'right', color: P.muted }); c.strokeStyle = P.line; c.lineWidth = 1; c.beginPath(); c.moveTo(g.x, Y(v)); c.lineTo(g.x + g.w, Y(v)); c.stroke(); }
      D.text(c, t('graph.x'), g.x + g.w / 2, g.y + g.h + 24, { size: 11, align: 'center', color: P.muted });
      D.text(c, t('graph.y'), g.x + 4, g.y - 10, { size: 11, color: P.muted });
      D.text(c, t('graph.under'), X(78), Y(S.curveAt(s.id, 78)) + 22, { size: 11, align: 'center', color: P.ok });
      D.text(c, t('graph.over'), X(22), Math.max(g.y + 10, Y(S.curveAt(s.id, 22)) - 22), { size: 11, align: 'center', color: '#C0392B' });
      c.strokeStyle = '#D9503F'; c.lineWidth = 3; c.beginPath(); c.moveTo(X(0), Y(ys[0]));
      for (let T = 0; T <= 100; T += 2) c.lineTo(X(T), Y(S.curveAt(s.id, T)));
      c.stroke();
      const py = Y(Math.min(ymax, dis));
      c.beginPath(); c.arc(X(s.T), py, 7, 0, 7); c.fillStyle = '#2B3A67'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
    }
    function key(e) {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { target = clamp(target + (e.key === 'ArrowUp' ? 5 : -5), 0, 100); side.T.set(target); refresh(); }
      else if (e.key.toLowerCase() === 'a') addG(10);
      else if (e.key.toLowerCase() === 'k') seedIt();
      else return;
      e.preventDefault();
    }
    function build() {
      const pn = ctx.panel(t('panel.beaker'));
      side.now = el('p', { class: 'readout', 'data-k': 'temp' });
      side.in = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'in' });
      side.dis = el('p', { class: 'dd-out', 'data-k': 'dissolved' });
      side.line = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'line' });
      side.region = el('p', { class: 'dd-out', 'data-k': 'region' });
      pn.append(side.now, side.in, side.dis, side.line, side.region);
      const ph = ctx.panel(t('panel.heat'));
      side.T = sliderK(ctx, ph, 'temp', { label: t('heat.T'), min: 0, max: 100, step: 1, value: target, format: v => v + ' °C', change: v => { target = v; refresh(); } });
      ph.appendChild(el('span', { class: 'meta', text: t('heat.speed') }));
      side.speed = segK(ctx, ph, 'speed', { label: t('heat.speed'), value: 'fast', items: [{ id: 'fast', text: t('heat.fast') }, { id: 'slow', text: t('heat.slow') }], change: v => { slow = v === 'slow'; } });
      const row = el('div', { class: 'row' }); ph.appendChild(row);
      btnK(ctx, row, 'add10', t('ctl.add10'), () => addG(10));
      btnK(ctx, row, 'add1', t('ctl.add1'), () => addG(1));
      btnK(ctx, row, 'seed', t('ctl.seed'), seedIt);
      btnK(ctx, row, 'pour', t('ctl.takeOut'), pourOut);
      const ps = ctx.panel(t('panel.shelf'));
      side.shelf = segK(ctx, ps, 'shelf', { label: t('panel.shelf'), value: s.id, items: S.HEAT.map(x => ({ id: x, text: t('sol.' + x) })), change: pick });
      side.safety = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'safety' }); ps.appendChild(side.safety);
      const dr = el('div', { class: 'row' }); ps.appendChild(dr);
      btnK(ctx, dr, 'describe', t('ctl.describe'), () => { const x = describe(); ctx.announce(x); ctx.say(x); side.said.textContent = x; });
      side.said = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'said' }); ps.appendChild(side.said);
    }
    const regionWords = () => t('heat.' + S.region(s));
    const describe = () => t('desc.heat', { t: Math.round(s.T), g: fx(s.g, 0), name: name(s.id).toLowerCase(), d: fx(S.warmDissolved(s), 1), s: fx(S.warmSolid(s), 1), region: s.g ? regionWords() : '' }).trim();
    function refresh() {
      if (!side.now) return;
      side.now.textContent = t('heat.now', { t: Math.round(s.T) });
      side.in.textContent = t('heat.in', { g: fx(s.g, 0), name: name(s.id).toLowerCase() });
      side.dis.textContent = t('heat.dis', { d: fx(S.warmDissolved(s), 1), s: fx(S.warmSolid(s), 1) });
      side.line.textContent = t('heat.line', { t: Math.round(s.T), g: fx(S.curveAt(s.id, s.T), 1) });
      const rg = s.g ? S.region(s) : '';
      side.region.textContent = rg ? regionWords() : '';
      if (rg && rg !== lastRegion) ctx.announce(regionWords());
      lastRegion = rg;
      const sol = S.SOLUTES[s.id];
      side.safety.textContent = sol.kind === 'lab' ? t('hazard.lab') + ' ' + t('hazard.' + s.id) : t('hazard.kitchen');
      ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.heat') + ' ' + describe());
    }
    build();
    ctx.stageEl = ctx.stage({ draw, key, label: t('bench.heat') });
    refresh();
    return {
      stop() { ctx.stageEl.stop(); },
      state: () => ({ ...s }), bloomed: () => bloomed,
      set(o) {
        if (o.s) { s = o.s; target = s.T; side.T.set(target); side.shelf.set(s.id); }
        if (o.lockSolute) side.shelf.disable(true);
        if (o.q) q = o.q;
        refresh();
      },
      ask(fields) { answers = askPanel(ctx, fields); },
      answers: () => answers(),
      debug: () => ({ q, s: { ...s }, target, slow, bloomed, dissolved: S.warmDissolved(s), solid: S.warmSolid(s), region: S.region(s), limit: S.warmLimit(s), described: describe(), geo }),
    };
  }

  // ================================================================================================ challenges
  const randFor = () => S.rng(Math.floor(Math.random() * 4294967296));
  const pickOf = (rand, xs) => xs[Math.floor(rand() * xs.length)];
  const num = s => S.parseNum(s);
  const ok = text => ({ ok: true, text });
  const no = text => ({ ok: false, text });

  // the predict challenge: the base beaker and its changes, answered by the model itself
  const PRED_BASE = { unsat: () => S.beaker('copper', 0.5, 0.3), sat: () => S.beaker('permanganate', 0.5, 0.5) };
  const PRED_DO = {
    water: b => S.addWater(b, 0.1), drain: b => S.drain(b, 0.1), evap: b => S.evaporate(b, 0.1), solid: b => S.addSolid(b, 0.1), stock: b => S.addStock(b, 0.02),
  };
  function predAnswer(base, k) {
    const a = S.molarity(base, 'water'), z = S.molarity(PRED_DO[k](base), 'water');
    return Math.abs(z - a) < 1e-6 ? 'same' : z > a ? 'up' : 'down';
  }

  const RECIPE_PAIRS = [[0.30, 1.5], [0.45, 1.5], [0.60, 2.0], [0.90, 1.5], [0.80, 2.0], [0.50, 1.25]];
  const LEVELS = [
    { id: 'onemolar', screen: 'counter',
      setup: (ctx, i) => i.set({ beaker: S.beaker('copper', 0.5, 0), form: 'solid', probe: 'beaker', lim: { lockRule: true, lockSolute: true } }),
      check: (ctx, i) => {
        const b = i.beaker(), M = i.molarity(), t = ctx.t;
        if (S.solid(b) > 0) return no(t('check.crystals'));
        if (M == null || M < 0.98) return no(t('check.onemolar.low', { M: fx(M || 0, 3) }));
        if (M > 1.02) return no(t('check.onemolar.high', { M: fx(M, 3) }));
        return ok(t('ok.onemolar', { M: fx(M, 3), m: fx(b.mol, 2), l: fx(b.waterL, 3) }));
      } },
    { id: 'halfwater', screen: 'counter',
      setup: (ctx, i) => i.set({ beaker: S.beaker('drink', 0.6, 0.48), probe: 'beaker', lim: { lockRule: true, lockSolute: true } }),
      check: (ctx, i) => {
        const b = i.beaker(), M = i.molarity() || 0, t = ctx.t;
        if (b.waterL < 0.28 || b.waterL > 0.32) return no(t('check.halfwater.vol', { v: fx(b.waterL, 3) + ' L' }));
        if (M < 0.78 || M > 0.82) return no(t('check.halfwater.M', { M: fx(M, 3) }));
        return ok(t('ok.halfwater', { M: fx(M, 2) }));
      } },
    (() => {
      const L = { id: 'predict', screen: 'counter', q: null };
      L.goal = t => {
        const rand = randFor(), kind = rand() < 0.5 ? 'unsat' : 'sat', ks = Object.keys(PRED_DO).slice();
        const pickK = []; while (pickK.length < 4) pickK.push(ks.splice(Math.floor(rand() * ks.length), 1)[0]);
        L.q = { kind, ks: pickK, answers: pickK.map(k => predAnswer(PRED_BASE[kind](), k)) };
        return t('goal.predict', { state: t('state.' + kind) });
      };
      L.setup = (ctx, i) => {
        i.set({ beaker: PRED_BASE[L.q.kind](), probe: 'beaker', q: L.q, lim: { lockRule: true, lockSolute: true } });
        const three = ['up', 'down', 'same'].map(id => ({ id, text: ctx.t('pred.' + id) }));
        i.ask(L.q.ks.map(k => ({ label: ctx.t('pq.' + k), key: k, choices: three })));
      };
      L.check = (ctx, i) => {
        const a = i.answers();
        if (a.some(x => !x)) return no(ctx.t('check.pick'));
        const right = a.filter((x, k) => x === L.q.answers[k]).length;
        return right === a.length ? ok(ctx.t('ok.predict')) : no(ctx.t('check.predict', { n: right, of: a.length }));
      };
      L.hint = t => t('hint.predict');
      return L;
    })(),
    (() => {
      const L = { id: 'limit', screen: 'counter', q: null };
      L.goal = t => { L.q = { id: pickOf(randFor(), ['permanganate', 'dichromate', 'copper']) }; return t('goal.limit', { name: t('sol.' + L.q.id).toLowerCase() }); };
      L.setup = (ctx, i) => { i.set({ beaker: S.beaker(L.q.id, 0.5, 0), form: 'solid', probe: 'beaker', q: L.q, lim: { lockRule: true, lockSolute: true } }); i.ask([{ label: ctx.t('ask.limit'), key: 'limit' }]); };
      L.check = (ctx, i) => {
        const t = ctx.t, v = num(i.answers()[0]), b = i.beaker(), sol = S.SOLUTES[L.q.id].sol;
        if (!(S.solid(b) > 0)) return no(t('check.limit.sat'));
        if (v == null) return no(t('check.answer'));
        if (Math.abs(v - sol) > 0.02) return no(t('check.limit.num'));
        return ok(t('ok.limit', { name: t('sol.' + L.q.id), s: fx(sol, 2) }));
      };
      return L;
    })(),
    { id: 'rescue', screen: 'counter',
      setup: (ctx, i) => i.set({ beaker: S.beaker('copper', 0.5, 1.0), probe: 'beaker', lim: { noRemove: true, lockRule: true, lockSolute: true, noSolid: true }, form: 'solution' }),
      check: (ctx, i) => {
        const b = i.beaker(), sl = S.solid(b);
        if (sl > 0) return no(ctx.t('check.rescue', { g: fx(S.grams(b.solute, sl), 1) }));
        if (b.mol <= 0) return no(ctx.t('check.rescue', { g: '0' }));
        return ok(ctx.t('ok.rescue', { m: fx(b.mol, 2) }));
      } },
    { id: 'dropper', screen: 'counter',
      setup: (ctx, i) => i.set({ beaker: S.beaker('nickel', 0.5, 0), form: 'solution', probe: 'beaker', lim: { noSolid: true, lockRule: true, lockSolute: true } }),
      check: (ctx, i) => {
        const M = i.molarity() || 0, b = i.beaker();
        if (M < 0.49 || M > 0.51) return no(ctx.t('check.dropper', { M: fx(M, 3) }));
        return ok(ctx.t('ok.dropper', { M: fx(M, 3), l: fx(b.waterL, 3) + ' L' }));
      } },
    (() => {
      const L = { id: 'mystery', screen: 'counter', q: null };
      L.goal = t => { L.q = { id: pickOf(randFor(), ['sugar', 'salt', 'soda']) }; return t('goal.mystery'); };
      L.setup = (ctx, i) => {
        i.set({ beaker: S.beaker(L.q.id, 0.5, 0), form: 'solid', probe: 'beaker', q: L.q, lim: { mystery: L.q.id, lockRule: true, lockSolute: true } });
        i.ask([{ label: ctx.t('ask.mystery'), key: 'which', choices: ['sugar', 'salt', 'soda'].map(id => ({ id, text: ctx.t('sol.' + id) })) }]);
      };
      L.check = (ctx, i) => {
        const t = ctx.t, a = i.answers()[0], b = i.beaker();
        if (!(S.solid(b) > 0)) return no(t('check.mystery.sat'));
        if (!a) return no(t('check.pick'));
        if (a !== L.q.id) return no(t('check.mystery.no'));
        return ok(t('ok.mystery', { name: t('sol.' + a).toLowerCase(), s: fx(S.SOLUTES[a].sol, 2) }));
      };
      return L;
    })(),
    (() => {
      const L = { id: 'recipe', screen: 'recipe', q: null };
      L.goal = t => { const [m, M] = pickOf(randFor(), RECIPE_PAIRS); L.q = { m, M, L: Math.round((m / M) * 100) / 100 }; return t('goal.recipe', { m: fx(m, 2), M: fx(M, 2) }); };
      L.setup = (ctx, i) => i.set({ id: 'cobaltChloride', mol: L.q.m, L: 1, values: true, q: L.q, hide: { M: true }, lock: { mol: true, solute: true } });
      L.check = (ctx, i) => {
        const g = i.get(), t = ctx.t;
        if (Math.abs(g.L - L.q.L) > 0.004) return no(t('check.recipe', { m: fx(L.q.m, 2), l: fx(g.L, 2), M: fx(L.q.M, 2) }));
        return ok(t('ok.recipe', { m: fx(L.q.m, 2), l: fx(g.L, 2), M: fx(L.q.M, 2) }));
      };
      return L;
    })(),
    (() => {
      const L = { id: 'weigh', screen: 'recipe', q: null };
      L.goal = t => {
        const rand = randFor(), id = pickOf(rand, ['sugar', 'salt', 'copper']);
        const opts = [];
        [0.2, 0.4, 0.5, 0.8].forEach(M => [0.25, 0.5, 0.75].forEach(V => { const m = M * V; if (Math.abs(m * 100 - Math.round(m * 100)) < 1e-9 && m <= 1) opts.push([M, V]); }));
        const [M, V] = pickOf(rand, opts);
        L.q = { id, M, V, m: Math.round(M * V * 100) / 100, g: M * V * S.SOLUTES[id].mm };
        return t('goal.weigh', { l: fx(V, 2), M: fx(M, 2), name: t('sol.' + id).toLowerCase() });
      };
      L.setup = (ctx, i) => { i.set({ id: L.q.id, mol: 0, L: 1, values: true, q: L.q, hide: { grams: true }, lock: { solute: true } }); i.ask([{ label: ctx.t('ask.grams'), key: 'grams' }]); };
      L.check = (ctx, i) => {
        const g = i.get(), t = ctx.t, v = num(i.answers()[0]);
        if (Math.abs(g.mol - L.q.m) > 0.004 || Math.abs(g.L - L.q.V) > 0.004) return no(t('check.weigh.sliders', { l: fx(L.q.V, 2), M: fx(L.q.M, 2) }));
        if (v == null) return no(t('check.answer'));
        if (Math.abs(v - L.q.g) > L.q.g * 0.01 + 0.05) return no(t('check.weigh.g'));
        return ok(t('ok.weigh', { m: fx(L.q.m, 2), mm: fx(S.SOLUTES[L.q.id].mm, 1), g: fx(L.q.g, 1) }));
      };
      L.hint = t => t('hint.weigh', { mm: fx(S.SOLUTES[L.q.id].mm, 1) });
      return L;
    })(),
    (() => {
      const L = { id: 'dilute', screen: 'dilute', q: null };
      L.goal = t => { const rand = randFor(); L.q = { S: pickOf(rand, [2.0, 1.0]), M: pickOf(rand, [0.25, 0.2, 0.1]) }; return t('goal.dilute', { S: fx(L.q.S, 2), M: fx(L.q.M, 2) }); };
      L.setup = (ctx, i) => i.set({ id: 'nickel', stockM: L.q.S, q: L.q, hide: { numbers: true }, lock: { stock: true } });
      L.check = (ctx, i) => {
        const f = i.flasks()[0], t = ctx.t, v = { M: fx(L.q.M, 2), S: fx(L.q.S, 2) };
        if (!f.liquidL) return no(t('check.dilute.empty'));
        if (Math.abs(f.size - 0.1) > 1e-9) return no(t('check.dilute.size'));
        if (Math.abs(f.liquidL - f.size) > 1e-9) return no(t('check.dilute.fill'));
        if (Math.abs(f.M - L.q.M) > L.q.M * 0.01) return no(t('check.dilute.M', v));
        return ok(t('ok.dilute', { ...v, v: fx(S.volumeNeeded(L.q.S, L.q.M, 0.1) * 1000, 1) }));
      };
      L.hint = t => t('hint.dilute', { M: fx(L.q.M, 2), S: fx(L.q.S, 2) });
      return L;
    })(),
    { id: 'serial', screen: 'dilute',
      setup: (ctx, i) => i.set({ id: 'copper', stockM: 1.0, lock: { stock: true } }),
      check: (ctx, i) => {
        const f = i.flasks()[2];
        if (!f.liquidL || Math.abs(f.liquidL - f.size) > 1e-9 || Math.abs(f.M - 0.001) > 0.00001) return no(ctx.t('check.serial'));
        return ok(ctx.t('ok.serial', { M: fx(f.M, 5) }));
      } },
    { id: 'warm', screen: 'heat',
      setup: (ctx, i) => i.set({ s: S.warmBeaker('sugar', 210, 20), lockSolute: true }),
      check: (ctx, i) => {
        const s = i.state(), t = ctx.t;
        if (s.T < 78) return no(t('check.warm.T'));
        if (S.warmSolid(s) > 0) return no(t('check.warm.solid'));
        if (S.warmDissolved(s) < S.warmLimit(s) * 0.985) return no(t('check.warm.more'));
        return ok(t('ok.warm', { t: Math.round(s.T), g: fx(s.g, 0) }));
      } },
    { id: 'grow', screen: 'heat',
      setup: (ctx, i) => i.set({ s: S.warmBeaker('saltpeter', 60, 60), lockSolute: true }),
      check: (ctx, i) => (i.bloomed() ? ok(ctx.t('ok.grow')) : no(ctx.t('check.grow'))) },
    (() => {
      const L = { id: 'readcurve', screen: 'heat', q: null };
      L.goal = t => {
        const rand = randFor(), id = pickOf(rand, ['saltpeter', 'copper']), g = pickOf(rand, id === 'saltpeter' ? [40, 60, 80, 100] : [25, 35, 50]);
        L.q = { id, g, T: S.tempFor(id, g) };
        return t('goal.readcurve', { g, name: t('sol.' + id).toLowerCase() });
      };
      L.setup = (ctx, i) => { i.set({ s: S.warmBeaker(L.q.id, 0, 20), q: L.q, lockSolute: true }); i.ask([{ label: ctx.t('ask.temp'), key: 'temp' }]); };
      L.check = (ctx, i) => {
        const v = num(i.answers()[0]), t = ctx.t;
        if (v == null) return no(t('check.answer'));
        if (Math.abs(v - L.q.T) > 2.5) return no(t('check.readcurve', { g: L.q.g }));
        return ok(t('ok.readcurve', { t: Math.round(L.q.T) }));
      };
      L.hint = t => t('hint.readcurve', { g: L.q.g });
      return L;
    })(),
  ];

  Lab.app({
    id: 'dissolve-diner',
    title: (() => { const l = (typeof BRB !== 'undefined' && BRB.user && BRB.user.lang) || 'en'; return (I18N[l] || I18N[l.split('-')[0]] || {}).title || I18N.en.title; })(),
    strings: I18N,
    about: ABOUT,
    hero,
    screens: [
      { id: 'counter', icon: '🥤', mount: mountCounter },
      { id: 'recipe', icon: '🧾', mount: mountRecipe },
      { id: 'dilute', icon: '⚗️', mount: mountDilute },
      { id: 'heat', icon: '🔥', mount: mountHeat },
    ],
    levels: LEVELS,
  });
})();
