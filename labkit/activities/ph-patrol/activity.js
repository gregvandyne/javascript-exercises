// pH Patrol (labkit/activities/ph-patrol): acids, bases and the pH scale, from the kitchen shelf to a titration.
// Seven screens: Kitchen (22 everyday liquids, a dropper, a water tap, a drain, a probe on a 0-14 line, mixing, a copy
// to compare and how many times more acidic), Ions (hydronium, hydroxide and water as markers on a log or even scale,
// per liter or in the beaker, ratio dots, a magnifier, particle counts, the ten-times ladder), Dial (set the pH or drag
// an ion: the other follows), Strength (water, strong and weak acids and bases: particles, a bar graph, the equation,
// how much split, a probe, pH paper and a bulb tester), Brew (your own acid or base: how much, how strong, a copy beside
// it), Neutralize (a burette over a flask, the pH curve, the end point, indicators) and Indicators (red cabbage, litmus,
// phenolphthalein, bromothymol blue, methyl orange, universal; one or all six; their color bands). Fifteen challenges.
// Colors always come with words: every liquid, indicator and ion is named, and the canvas has a text twin (its label,
// the side panel, Describe). The chemistry is labkit/models/acidbase.js (Acidbase here); the shell is labkit/core/lab.js.
/* global Lab, Acidbase, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const M = Acidbase;
  const MINUS = '−';
  /** Each kind of particle: its color and, so color is never the only clue, its shape. */
  const ION = { H3O: '#E0533D', OH: '#3C7FC9', H2O: '#8FA3B0', HA: '#6E9A2E', A: '#1E9E95', B: '#8A6BBE', BH: '#C2569E', M: '#D49A1E', MOH: '#8C8C86' };
  const GLYPH = { H3O: '+', OH: MINUS, A: MINUS, BH: '+', M: '+' };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // ------------------------------------------------------------------------------------------------ colors and text
  let palAt = 0, pal = null;
  function colors() {
    const now = performance.now();
    if (pal && now - palAt < 500) return pal;
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    pal = { card: v('--card'), card2: v('--card-2'), line: v('--line'), text: v('--text'), muted: v('--muted'), bg: v('--bg'), ok: v('--ok'), bad: v('--bad') };
    palAt = now;
    return pal;
  }
  const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '-': '⁻', '+': '⁺' };
  const sup = s => String(s).split('').map(c => SUP[c] || c).join('');
  /** 3.2 × 10⁻⁵ */
  function sciText(x) { if (!x) return '0'; const s = M.sci(x); return s.m + ' × 10' + sup(s.e); }
  /** A pH to two decimals, a true minus sign. */
  const fmtPH = p => (p < 0 ? MINUS : '') + Math.abs(p).toFixed(2);
  /** "about 3,000" or "about 3.2 × 10⁷" times. */
  const times = (t, x) => (x < 1e6 ? Math.round(x).toLocaleString('en-US') : sciText(x));
  /** "3,000 times more hydronium than hydroxide", "the same", or the other way. */
  function ratioWords(t, pHv) {
    const r = Math.pow(10, Math.abs(14 - 2 * pHv));
    if (r < 1.05) return t('ratio.same');
    return t(pHv < 7 ? 'ratio.moreH' : 'ratio.moreOH', { n: times(t, r) });
  }
  const liquidName = (t, id) => t('liq.' + id);
  const colorName = (t, key) => t('color.' + key);

  /** The goal card's bottom, from the stage's top (a challenge's card covers the stage's top): 0 on a screen. */
  function goalTop(ctx, cv) {
    const g = ctx.side.parentElement && ctx.side.parentElement.querySelector('.stage .goal');
    if (!g || !cv) return 0;
    const gr = g.getBoundingClientRect(), sr = cv.getBoundingClientRect();
    return Math.max(0, gr.bottom - sr.top + 6);
  }
  /** A tiny repeatable random number from two integers (particle spots that don't jump between frames). */
  function hash(i, s) { let x = Math.imul(i + 1, 2654435761) ^ Math.imul(s + 7, 40503); x ^= x >>> 15; x = Math.imul(x, 2246822519); x ^= x >>> 13; return ((x >>> 0) % 10000) / 10000; }

  // ------------------------------------------------------------------------------------------------ side panel pieces
  /** A labelled select. */
  function select(ctx, into, label, k, items, value, change) {
    const id = 'pp-' + k + '-' + Math.random().toString(36).slice(2, 6);
    const s = ctx.el('select', { id, class: 'pp-select', 'data-k': k }, items.map(it => ctx.el('option', { value: it.id, text: it.text })));
    s.value = value;
    s.addEventListener('change', () => change(s.value));
    into.appendChild(ctx.el('label', { for: id, class: 'pp-field' }, [ctx.el('span', { text: label }), s]));
    return s;
  }
  /** A button that acts once on a press and keeps acting while held (a dropper, the pH spinner). */
  function holdButton(ctx, into, text, k, fn, cls) {
    const b = ctx.el('button', { type: 'button', class: 'btn ' + (cls || ''), 'data-k': k, text });
    let t1 = 0, t2 = 0;
    const stop = () => { clearTimeout(t1); clearInterval(t2); };
    b.addEventListener('pointerdown', e => { if (e.button) return; fn(1); stop(); t1 = setTimeout(() => { t2 = setInterval(() => fn(2), 90); }, 380); });
    ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(ev => b.addEventListener(ev, stop));
    b.addEventListener('click', e => { if (e.detail === 0) fn(1); });   // the keyboard's Enter or Space
    into.appendChild(b);
    return b;
  }
  /**
   * Answer boxes for a challenge, at the top of the side panel. A field: { key, label } (a text box), { key, label,
   * choices: [{ id, text }] } (one choice) or { key, label, order: [{ id, text }] } (put in order with up and down).
   * -> answers(): { key: text | chosen id ('' while none) | [ids in order] }.
   */
  function askPanel(ctx, fields) {
    const el = ctx.el, t = ctx.t;
    const pnl = el('section', { class: 'panel pp-ask' }, [el('h3', { text: t('ask.title') })]);
    const get = {};
    fields.forEach(f => {
      if (f.choices) {
        let v = '';
        const wrap = el('div', { class: 'pp-field', role: 'group', 'aria-label': f.label, 'data-ask': f.key }, [el('span', { text: f.label })]);
        pnl.appendChild(wrap);
        ctx.seg(wrap, { label: f.label, value: null, items: f.choices, change: id => { v = id; } });
        get[f.key] = () => v;
      } else if (f.order) {
        const list = f.order.slice();
        const box = el('ol', { class: 'pp-order', 'data-ask': f.key, 'aria-label': f.label });
        const draw = () => {
          box.replaceChildren(...list.map((it, i) => el('li', { 'data-id': it.id }, [
            el('span', { class: 'pp-oname', text: it.text }),
            el('button', { type: 'button', class: 'btn btn-icon', 'data-move': 'up', 'aria-label': t('ask.up', { what: it.text }), disabled: i === 0, text: '↑', onclick: () => { list.splice(i - 1, 0, list.splice(i, 1)[0]); draw(); box.querySelector(`[data-id="${it.id}"] [data-move="up"]`).focus(); } }),
            el('button', { type: 'button', class: 'btn btn-icon', 'data-move': 'down', 'aria-label': t('ask.down', { what: it.text }), disabled: i === list.length - 1, text: '↓', onclick: () => { list.splice(i + 1, 0, list.splice(i, 1)[0]); draw(); box.querySelector(`[data-id="${it.id}"] [data-move="down"]`).focus(); } }),
          ])));
        };
        draw();
        pnl.append(el('p', { class: 'meta', style: 'margin:0', text: f.label }), box);
        get[f.key] = () => list.map(x => x.id);
      } else {
        const id = 'a-' + Math.random().toString(36).slice(2, 7);
        const i = el('input', { id, type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', class: 'pp-ans', 'data-ask': f.key });
        pnl.appendChild(el('label', { for: id, class: 'pp-field' }, [el('span', { text: f.label }), i]));
        get[f.key] = () => i.value.trim();
      }
    });
    ctx.side.insertBefore(pnl, ctx.side.children[1] || null);
    return () => { const o = {}; for (const k of Object.keys(get)) o[k] = get[k](); return o; };
  }

  // ------------------------------------------------------------------------------------------------ drawing pieces
  /** The 0 to 14 line: universal-indicator colors, a number at every step, the two ends and neutral in words. */
  function drawScale(c, t, g, P, value, hideNum) {
    const D = Lab.draw;
    const grd = c.createLinearGradient(g.x, 0, g.x + g.w, 0);
    for (let p = 0; p <= 14; p++) grd.addColorStop(p / 14, M.paperColor(p).color);
    D.rr(c, g.x, g.y, g.w, g.h, g.h / 2); c.fillStyle = grd; c.fill(); c.lineWidth = 1.5; c.strokeStyle = P.text; c.stroke();
    const X = p => g.x + (p / 14) * g.w;
    for (let p = 0; p <= 14; p++) {
      const x = X(p);
      c.fillStyle = P.text; c.fillRect(x - 0.5, g.y + g.h, 1, p === 7 ? 8 : 5);
      if (g.w > 300 || p % 2 === 0 || p === 7) D.text(c, String(p), x, g.y + g.h + 15, { color: P.text, size: 11, weight: p === 7 ? 800 : 600, align: 'center' });
    }
    D.text(c, t('scale.acidic'), g.x, g.y - 9, { color: P.text, size: 12, weight: 800 });
    D.text(c, t('scale.neutral'), X(7), g.y - 9, { color: P.text, size: 12, weight: 800, align: 'center' });
    D.text(c, t('scale.basic'), g.x + g.w, g.y - 9, { color: P.text, size: 12, weight: 800, align: 'right' });
    if (value == null) return;
    const x = X(clamp(value, 0, 14));
    c.beginPath(); c.moveTo(x, g.y + g.h + 2); c.lineTo(x - 8, g.y + g.h + 14); c.lineTo(x + 8, g.y + g.h + 14); c.closePath();
    c.fillStyle = P.text; c.fill();
    c.beginPath(); c.moveTo(x, g.y - 1); c.lineTo(x - 7, g.y - 12); c.lineTo(x + 7, g.y - 12); c.closePath(); c.fill();
    if (!hideNum) D.pill(c, clamp(x, g.x + 40, g.x + g.w - 40), g.y + g.h + 30, 'pH ' + fmtPH(value), P.text, { size: 12 });
  }
  /** A glass beaker with its marks and liquid. g: { x, y, w, h } (its outside); fill 0-1; color (or null: empty).
   *  -> the liquid's box. */
  function drawBeaker(c, t, g, P, fillFrac, color, o) {
    o = o || {};
    const D = Lab.draw, lip = 6, inX = g.x + 4, inW = g.w - 8, inB = g.y + g.h - 4, inH = g.h - 14;
    const top = inB - inH * clamp(fillFrac, 0, 1);
    // the liquid
    if (color && fillFrac > 0.001) {
      c.save(); D.rr(c, inX, top, inW, inB - top, 8); c.clip();
      const grd = c.createLinearGradient(inX, 0, inX + inW, 0);
      grd.addColorStop(0, D.shade(color, -0.12)); grd.addColorStop(0.5, color); grd.addColorStop(1, D.shade(color, -0.2));
      c.globalAlpha = 0.9; c.fillStyle = grd; c.fillRect(inX, top, inW, inB - top);
      c.globalAlpha = 0.35; c.fillStyle = '#fff'; c.fillRect(inX, top, inW, 3);
      c.restore();
    }
    // the glass
    c.save();
    c.beginPath(); c.moveTo(g.x - lip, g.y); c.lineTo(g.x, g.y + 6); c.lineTo(g.x, g.y + g.h - 12); c.quadraticCurveTo(g.x, g.y + g.h, g.x + 12, g.y + g.h);
    c.lineTo(g.x + g.w - 12, g.y + g.h); c.quadraticCurveTo(g.x + g.w, g.y + g.h, g.x + g.w, g.y + g.h - 12); c.lineTo(g.x + g.w, g.y + 6); c.lineTo(g.x + g.w + lip, g.y);
    c.lineWidth = 3; c.strokeStyle = P.text; c.globalAlpha = 0.8; c.stroke();
    c.globalAlpha = 0.18; c.fillStyle = '#fff'; c.fillRect(g.x + 8, g.y + 12, 6, g.h - 30);
    c.restore();
    // the marks: every tenth of the beaker's 1.2 L, a number every 0.2 L
    if (o.marks !== false) {
      const steps = o.steps || 12;
      for (let i = 1; i <= steps; i++) {
        const y = inB - (inH * i) / steps, long = i % 2 === 0;
        c.fillStyle = P.text; c.globalAlpha = 0.7; c.fillRect(g.x + g.w - (long ? 18 : 10), y, long ? 18 : 10, 1.5); c.globalAlpha = 1;
        if (long && g.w > 90) D.text(c, (o.markText || (k => (k * 0.1).toFixed(1)))(i), g.x + g.w - 22, y, { color: P.text, size: 10, weight: 700, align: 'right' });
      }
    }
    return { x: inX, y: top, w: inW, h: inB - top, bottom: inB, full: inH };
  }
  /** Particles in a box (dots) or a circle (the magnifier), spread evenly and steadily: list [{ k, n }]. */
  function drawParticles(c, area, list, time, o) {
    o = o || {};
    const D = Lab.draw;
    let s = 0;
    list.forEach(({ k, n }) => {
      for (let i = 0; i < n; i++, s++) {
        let x, y;
        const wob = o.still ? 0 : 1;
        if (area.r) {
          const a = hash(s, 1) * Math.PI * 2, d = Math.sqrt(hash(s, 2)) * (area.r - o.size - 2);
          x = area.cx + Math.cos(a) * d + Math.sin(time * 1.3 + s) * 2 * wob; y = area.cy + Math.sin(a) * d + Math.cos(time * 1.1 + s * 0.7) * 2 * wob;
        } else {
          x = area.x + o.size + hash(s, 1) * (area.w - o.size * 2) + Math.sin(time + s) * 1.5 * wob;
          y = area.y + o.size + hash(s, 2) * Math.max(0, area.h - o.size * 2) + Math.cos(time * 0.9 + s) * 1.5 * wob;
        }
        if (k === 'OH' && !area.r) {   // a diamond: hydroxide is never told by its color alone
          c.beginPath(); c.moveTo(x, y - o.size * 1.2); c.lineTo(x + o.size * 1.2, y); c.lineTo(x, y + o.size * 1.2); c.lineTo(x - o.size * 1.2, y); c.closePath();
          c.fillStyle = ION.OH; c.fill(); c.lineWidth = 1; c.strokeStyle = '#fff'; c.stroke();
        } else if (area.r) {
          D.sphere(c, x, y, o.size, ION[k], { shadow: false });
          if (GLYPH[k]) D.text(c, GLYPH[k], x, y + 0.5, { color: '#fff', size: Math.round(o.size * 1.4), weight: 800, align: 'center' });
        } else {
          c.beginPath(); c.arc(x, y, o.size, 0, Math.PI * 2); c.fillStyle = ION[k]; c.fill(); c.lineWidth = 1; c.strokeStyle = '#fff'; c.stroke();
        }
      }
    });
  }
  /** The magnifier: a lens over the liquid with a handle. */
  function drawLens(c, L, P) {
    c.save();
    c.beginPath(); c.arc(L.cx, L.cy, L.r, 0, Math.PI * 2); c.fillStyle = P.card; c.globalAlpha = 0.96; c.fill(); c.globalAlpha = 1;
    c.lineWidth = 6; c.strokeStyle = P.text; c.stroke();
    c.lineCap = 'round'; c.lineWidth = 10; c.beginPath(); c.moveTo(L.cx + L.r * 0.72, L.cy + L.r * 0.72); c.lineTo(L.cx + L.r * 1.05, L.cy + L.r * 1.05); c.stroke();
    c.restore();
  }
  /** A tap: x, y its spout's end; on: water runs to y2. */
  function drawTap(c, x, y, P, on, y2, color, flip) {
    const s = flip ? -1 : 1;
    c.save();
    if (on) { c.fillStyle = color || 'rgba(120,180,230,0.75)'; c.fillRect(x - 3, y, 6, Math.max(0, y2 - y)); }
    c.fillStyle = '#9AA3AD'; c.strokeStyle = P.text; c.lineWidth = 2;
    Lab.draw.rr(c, x - 7, y - 10, 14, 12, 3); c.fill(); c.stroke();
    Lab.draw.rr(c, Math.min(x, x + s * 40), y - 20, 40, 12, 5); c.fill(); c.stroke();
    c.fillStyle = on ? '#1F9D63' : '#C9473A';
    Lab.draw.rr(c, x + s * 22 - 9, y - 32, 18, 10, 4); c.fill(); c.stroke();
    c.restore();
  }
  /** A squeeze dropper with the liquid's color in it. */
  function drawDropper(c, x, y, color, P, on) {
    c.save();
    c.fillStyle = '#5B584F'; Lab.draw.rr(c, x - 14, y - 46, 28, 26, 12); c.fill();
    c.fillStyle = color || '#ddd'; c.strokeStyle = P.text; c.lineWidth = 2;
    c.beginPath(); c.moveTo(x - 9, y - 22); c.lineTo(x + 9, y - 22); c.lineTo(x + 4, y - 2); c.lineTo(x + 2, y + 6); c.lineTo(x - 2, y + 6); c.lineTo(x - 4, y - 2); c.closePath(); c.fill(); c.stroke();
    if (on) { c.beginPath(); c.arc(x, y + 14, 4, 0, Math.PI * 2); c.fill(); }
    c.restore();
  }

  /** The hero: a row of beakers from red to violet, a probe dipping into the middle one. */
  function hero(c, w, h, time) {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#2C1E4A'); g.addColorStop(0.5, '#3B3F8C'); g.addColorStop(1, '#1F7A6E');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const n = 7, bw = Math.min(70, (w * (w > 560 ? 0.55 : 0.9)) / n - 10), x0 = w > 560 ? w * 0.4 : w * 0.05, by = h * 0.3, bh = h * 0.5;
    for (let i = 0; i < n; i++) {
      const p = 1 + i * 2, col = M.paperColor(p).color, x = x0 + i * (bw + 10);
      const lvl = 0.55 + 0.1 * Math.sin(time * 0.8 + i);
      c.fillStyle = col; c.globalAlpha = 0.9; c.fillRect(x + 3, by + bh * (1 - lvl), bw - 6, bh * lvl - 3); c.globalAlpha = 1;
      c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 3; c.strokeRect(x, by, bw, bh);
      c.fillStyle = '#fff'; c.font = '800 14px ' + Lab.FONT; c.textAlign = 'center'; c.fillText(String(p), x + bw / 2, by - 10);
    }
    const shade = c.createLinearGradient(0, h * 0.5, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.4)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
  }

  // =========================================================================================== Kitchen and Ions
  // One bench, two screens: Kitchen measures with a probe on the 0-14 line; Ions shows what is inside (the graph, dots,
  // the magnifier, the counts). The beaker: everyday liquids by their pH (labkit/models/acidbase.js, way 1).
  function mountBeaker(mode) {
    return function (ctx) {
      const t = ctx.t, el = ctx.el, D = ctx.draw;
      const ions = mode === 'ions';
      const first = ions ? 'water' : 'orangeJuice';
      const S = {
        b: M.fill(first), liquid: first, autofill: 'fill', waterR: 0, drainR: 0, holding: 0, waterIn: 0,
        probeIn: false, drag: null, showNum: true, copy: null,
        showPH: true, showVals: true, unit: 'conc', scale: 'log', zoom: -6, graph: 'markers', dots: 'off', counts: false, waterMol: false,
        hide: { ph: false, kind: false }, only: null,
      };
      let geo = null, time = 0, dirty = true, lastRefresh = 0, stageEl = null, topAt = 0, topCache = 0;
      const side = {};

      // ---------------------------------------------------------------------------------- changing the beaker
      function pick(id) {
        S.liquid = id;
        if (S.autofill === 'fill') { S.b = M.fill(id); S.waterIn = 0; }
        if (side.liquid && side.liquid.value !== id) side.liquid.value = id;
        ctx.sfx('click'); dirty = true; refresh();
        ctx.announce(t('say.picked', { name: liquidName(t, id), color: colorName(t, M.LIQUIDS[id].colorKey) }));
      }
      function add(id, L) {
        const v = M.pour(S.b, id, L);
        if (id === 'water') S.waterIn += v;
        if (L > 0 && v <= 0) { ctx.toast(t('say.full')); return 0; }
        dirty = true; return v;
      }
      const squirt = () => { if (add(S.liquid, 0.02)) ctx.sfx('click'); };
      function out(L) { const v = M.drain(S.b, L); dirty = true; return v; }
      function emptyIt() { M.drain(S.b, S.b.V); S.waterIn = 0; dirty = true; refresh(); }
      function dip(on) { S.probeIn = on == null ? !S.probeIn : on; ctx.sfx('click'); dirty = true; refresh(); ctx.announce(readWords()); }
      function keepCopy() { S.copy = S.copy ? null : M.copy(S.b); dirty = true; refresh(); if (S.copy) ctx.announce(t('say.copied')); }
      const dipped = () => S.probeIn && S.b.V >= 0.02;
      const curPH = () => M.pH(S.b);

      // ---------------------------------------------------------------------------------- the layout
      function layout(w, h) {
        const now = performance.now();
        if (now - topAt > 400) { topCache = goalTop(ctx, stageEl && stageEl.canvas); topAt = now; }
        const top = topCache;
        if (ions) {
          const gw = clamp(w * (w < 600 ? 0.5 : 0.4), 150, 250);
          const graph = { x: 52, y: top + 26, w: gw - 52, h: h - top - 60 };
          const rest = gw + 10, rw = w - rest;
          const bw = clamp(Math.min(rw * 0.62, (h - top) * 0.42), 84, 220), bh = Math.min(h - top - 150, bw * 1.2);
          const beaker = { x: rest + rw / 2 - bw / 2, y: h - 40 - bh, w: bw, h: bh };
          return { w, h, top, graph, beaker, meter: { x: rest + rw / 2, y: top + 22 },
            dropper: { x: beaker.x + bw * 0.32, y: beaker.y - 58 }, tap: { x: beaker.x + bw * 0.8, y: beaker.y - 30 }, drain: { x: beaker.x + bw + 4, y: beaker.y + bh - 14 } };
        }
        const scale = { x: 26, y: top + 26, w: w - 52, h: 16 };
        const areaTop = scale.y + 66, room = h - areaTop - 34;
        const bw = clamp(Math.min(room * 0.7, (w - 60) * (S.copy ? 0.38 : 0.46)), 80, 230), bh = Math.min(room - 70, bw * 1.2);
        const cx = S.copy ? w * 0.46 : w * 0.54;
        const beaker = { x: cx - bw / 2, y: h - 34 - bh, w: bw, h: bh };
        const copy = S.copy ? { x: w - 16 - bw * 0.55, y: h - 34 - bh * 0.6, w: bw * 0.55, h: bh * 0.6 } : null;
        const meter = { x: 14, y: areaTop, w: Math.min(110, beaker.x - 30), h: 46 };
        return { w, h, top, scale, beaker, copy, meter,
          park: { x: meter.x + meter.w / 2, y: Math.min(meter.y + meter.h + 140, h - 40) },
          probeIn: { x: beaker.x + bw * 0.2, y: beaker.y + bh - 18 },
          dropper: { x: beaker.x + bw * 0.3, y: beaker.y - 58 }, tap: { x: beaker.x + bw * 0.82, y: beaker.y - 30 }, drain: { x: beaker.x + bw + 4, y: beaker.y + bh - 14 } };
      }

      // ---------------------------------------------------------------------------------- drawing
      function draw(c, w, h, dt) {
        time += dt;
        // the taps and a held dropper run while they are open
        if (S.waterR > 0 && S.b.V < M.MAX_L) add('water', S.waterR * dt);
        if (S.drainR > 0 && S.b.V > 0) out(S.drainR * dt);
        if (S.holding) add(S.liquid, 0.1 * dt);
        if (dirty && time - lastRefresh > 0.12) { lastRefresh = time; refresh(); }
        if (w < 160 || h < 200) return;
        geo = layout(w, h);
        const P = colors();
        c.fillStyle = P.card; c.fillRect(0, 0, w, h);
        const pHv = curPH(), col = M.colorOf(S.b);
        // the shelf under the beakers
        c.fillStyle = P.card2; c.fillRect(0, h - 30, w, 30); c.fillStyle = P.line; c.fillRect(0, h - 30, w, 2);
        if (!ions) drawScale(c, t, geo.scale, P, dipped() ? pHv : null, !S.showNum || S.hide.ph);
        else drawGraphArea(c, P, pHv);
        // dropper and taps
        drawDropper(c, geo.dropper.x, geo.dropper.y, M.LIQUIDS[S.liquid].color, P, !!S.holding);
        D.pill(c, geo.dropper.x, geo.dropper.y - 58, liquidName(t, S.liquid), P.text, { size: 12 });
        const liq = drawBeaker(c, t, geo.beaker, P, S.b.V / M.MAX_L, col);
        drawTap(c, geo.tap.x, geo.tap.y, P, S.waterR > 0 && S.b.V < M.MAX_L, liq.y, null);
        drawTap(c, geo.drain.x + 4, geo.drain.y + 22, P, S.drainR > 0 && S.b.V > 0, h - 30, col, false);
        if (S.holding && !ctx.reduce) { c.fillStyle = M.LIQUIDS[S.liquid].color; c.fillRect(geo.dropper.x - 2, geo.dropper.y + 10, 4, Math.max(0, liq.y - geo.dropper.y - 10)); }
        D.pill(c, geo.beaker.x + geo.beaker.w / 2, h - 15, t('out.volume', { v: S.b.V.toFixed(2) }), P.text, { size: 12 });
        // acidic, neutral or basic, written in the liquid (Kitchen; a challenge that asks it hides it)
        if (!ions && pHv != null && liq.h > 26 && !S.hide.kind && !S.hide.ph) D.pill(c, liq.x + liq.w / 2, liq.y + Math.min(liq.h / 2, 34), t('label.' + M.kindOf(pHv)), null, { size: 13, weight: 800 });
        // what is inside (Ions): dots or the magnifier
        if (ions && pHv != null && S.b.V > 0.005) {
          if (S.dots === 'beaker') {
            const d = M.ratioDots(pHv, Math.round(60 + 140 * S.b.V / M.MAX_L));
            drawParticles(c, liq, [{ k: 'H3O', n: d.h }, { k: 'OH', n: d.oh }], ctx.reduce ? 0 : time, { size: 3.2 });
          } else if (S.dots === 'lens') {
            const L = { cx: geo.beaker.x + geo.beaker.w / 2, cy: Math.max(liq.y + 10, geo.beaker.y + geo.beaker.h * 0.55), r: Math.min(geo.beaker.w * 0.48, 78) };
            drawLens(c, L, P);
            const d = M.ratioDots(pHv, 26);
            drawParticles(c, L, [...(S.waterMol ? [{ k: 'H2O', n: 18 }] : []), { k: 'H3O', n: d.h }, { k: 'OH', n: d.oh }], ctx.reduce ? 0 : time, { size: Math.max(5, L.r * 0.1) });
          }
        }
        if (S.copy) {
          const cl = drawBeaker(c, t, geo.copy, P, S.copy.V / M.MAX_L, M.colorOf(S.copy), { marks: false });
          const cp = M.pH(S.copy);
          D.pill(c, geo.copy.x + geo.copy.w / 2, geo.copy.y - 16, t('out.copyShort') + (cp == null ? '' : ' · pH ' + (S.showNum && !S.hide.ph ? fmtPH(cp) : '?')), P.text, { size: 12 });
          void cl;
        }
        if (!ions) drawProbe(c, P, pHv);
        else if (S.showPH) D.pill(c, geo.meter.x, geo.meter.y, pHv == null ? t('out.noPH') : 'pH ' + (S.hide.ph ? '?' : fmtPH(pHv)), P.text, { size: 15, weight: 800 });
      }
      function probeTip() {
        if (S.drag) return S.drag;
        return S.probeIn ? geo.probeIn : geo.park;
      }
      function drawProbe(c, P, pHv) {
        const m = geo.meter, tip = probeTip();
        // the meter box and its reading
        D.rr(c, m.x, m.y, m.w, m.h, 10); c.fillStyle = P.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = P.text; c.stroke();
        D.text(c, t('meter.title'), m.x + m.w / 2, m.y + 12, { color: P.muted, size: 10, align: 'center' });
        const read = dipped() && pHv != null ? (S.showNum && !S.hide.ph ? fmtPH(pHv) : '?') : '– –';
        D.text(c, read, m.x + m.w / 2, m.y + 31, { color: P.text, size: 19, weight: 800, align: 'center' });
        // the cable and the probe
        c.save(); c.strokeStyle = P.muted; c.lineWidth = 2.5; c.beginPath(); c.moveTo(m.x + m.w / 2, m.y + m.h);
        c.bezierCurveTo(m.x + m.w / 2, m.y + m.h + 60, tip.x, tip.y - 170, tip.x, tip.y - 120); c.stroke(); c.restore();
        D.rod(c, tip.x, tip.y - 120, tip.x, tip.y - 8, 10, '#6C7480');
        D.rod(c, tip.x, tip.y - 12, tip.x, tip.y, 6, '#C9D2DA');
      }
      function drawGraphArea(c, P, pHv) {
        const g = geo.graph;
        if (pHv == null) { D.text(c, t('graph.empty'), g.x + g.w / 2, g.y + g.h / 2, { color: P.muted, size: 13, align: 'center' }); return; }
        if (S.graph === 'ladder') { drawLadder(c, t, g, P, S.hide.ph ? null : pHv); return; }
        const c0 = M.conc(S.b), k = S.unit === 'mol' ? S.b.V : 1;
        drawIonGraph(c, t, g, P, { h: c0.h * k, oh: c0.oh * k, w: M.H2O_M * k }, { unit: S.unit, scale: S.scale, zoom: S.zoom, vals: S.showVals });
      }

      // ---------------------------------------------------------------------------------- the pointer and keys
      const inBox = (x, y, b, pad) => x >= b.x - (pad || 0) && x <= b.x + b.w + (pad || 0) && y >= b.y - (pad || 0) && y <= b.y + b.h + (pad || 0);
      function down(x, y) {
        if (!geo) return;
        if (Math.hypot(x - geo.dropper.x, y - (geo.dropper.y - 20)) < 32) { squirt(); S.holding = 1; return; }
        if (Math.hypot(x - geo.tap.x, y - (geo.tap.y - 16)) < 30) { setWater(S.waterR > 0 ? 0 : 0.1); return; }
        if (Math.hypot(x - geo.drain.x - 16, y - geo.drain.y - 8) < 28) { setDrain(S.drainR > 0 ? 0 : 0.1); return; }
        if (!ions) { const tip = probeTip(); if (Math.abs(x - tip.x) < 22 && y > tip.y - 130 && y < tip.y + 12) S.drag = { x, y: y + 40 }; }
      }
      function move(x, y) { if (S.drag) { S.drag.x = x; S.drag.y = y + 40; } }
      function up() {
        S.holding = 0;
        if (!S.drag) return;
        const tip = S.drag; S.drag = null;
        dip(inBox(tip.x, tip.y, geo.beaker, 12));
      }
      function key(e) {
        const k = e.key.toLowerCase();
        if (k === 'd') { e.preventDefault(); squirt(); refresh(); }
        else if (k === 'w') { e.preventDefault(); add('water', 0.05); refresh(); }
        else if (k === 'x') { e.preventDefault(); out(0.05); refresh(); }
        else if (k === 'p' && !ions) { e.preventDefault(); dip(); }
        else if (k === 'c' && !ions) { e.preventDefault(); keepCopy(); }
      }
      function setWater(v) { S.waterR = v; if (side.water) side.water.set(v); dirty = true; }
      function setDrain(v) { S.drainR = v; if (side.drain) side.drain.set(v); dirty = true; }

      // ---------------------------------------------------------------------------------- in words
      function contents(b) {
        const parts = Object.entries(b.parts).sort((a, z) => z[1] - a[1]);
        if (!parts.length) return t('out.emptyBeaker');
        return parts.map(([k, v]) => t('out.part', { v: v.toFixed(2), name: liquidName(t, k).toLowerCase() })).join(', ');
      }
      function readWords() {
        const p = curPH();
        if (p == null) return t('out.emptyBeaker');
        if (!ions && !dipped()) return t('out.dipFirst');
        if (S.hide.ph) return t('out.kindHidden');
        if (S.hide.kind) return t('out.readingOnly', { ph: S.showNum ? fmtPH(p) : '?' });
        return t('out.reading', { ph: S.showNum ? fmtPH(p) : '?', kind: t('kind.' + M.kindOf(p)) });
      }
      function describe() {
        const p = curPH(), col = M.colorOf(S.b);
        const main = M.mainPart(S.b);
        const out = [t('desc.beaker', { v: S.b.V.toFixed(2), what: contents(S.b) })];
        if (main) out.push(t('desc.looks', { color: colorName(t, M.LIQUIDS[main].colorKey) }));
        if (p != null && (ions || dipped()) && !S.hide.ph) out.push(readWords(), S.hide.kind ? '' : ratioWords(t, p));
        if (S.copy && M.pH(S.copy) != null) out.push(t('desc.copy', { v: S.copy.V.toFixed(2) }));
        void col;
        return out.filter(Boolean).join('. ') + '.';
      }

      // ---------------------------------------------------------------------------------- the side panel
      function build() {
        const pl = ctx.panel(t('panel.liquid'));
        side.liquid = select(ctx, pl, t('ctl.pick'), 'liquid', M.LIQUID_IDS.map(id => ({ id, text: liquidName(t, id) })), S.liquid, pick);
        side.looks = el('p', { class: 'meta', style: 'margin:0' });
        side.note = el('p', { class: 'meta', style: 'margin:0' });
        side.hazard = el('p', { class: 'pp-hazard', role: 'note' });
        pl.append(side.looks, side.note, side.hazard);
        pl.appendChild(el('p', { class: 'meta', style: 'margin:4px 0 0', text: t('ctl.autofill') }));
        side.autofill = ctx.seg(pl, { label: t('ctl.autofill'), value: S.autofill, items: [{ id: 'fill', text: t('autofill.fill') }, { id: 'keep', text: t('autofill.keep') }], change: v => { S.autofill = v; } });

        const pp = ctx.panel(t('panel.pour'));
        const r1 = el('div', { class: 'row' }); pp.appendChild(r1);
        side.drop = holdButton(ctx, r1, t('ctl.drop'), 'drop', n => { if (n === 1) squirt(); else add(S.liquid, 0.02); refresh(); }, 'btn-go');
        side.empty = ctx.button(r1, t('ctl.empty'), emptyIt); side.empty.dataset.k = 'empty';
        side.water = ctx.slider(pp, { label: t('ctl.water'), min: 0, max: 0.25, step: 0.01, value: 0, format: v => t('out.rate', { v: v.toFixed(2) }), change: v => { S.waterR = v; } });
        side.water.input.dataset.k = 'water';
        side.drain = ctx.slider(pp, { label: t('ctl.drain'), min: 0, max: 0.25, step: 0.01, value: 0, format: v => t('out.rate', { v: v.toFixed(2) }), change: v => { S.drainR = v; } });
        side.drain.input.dataset.k = 'drain';
        side.inside = el('p', { class: 'meta', style: 'margin:0' }); pp.appendChild(side.inside);

        if (!ions) {
          const pm = ctx.panel(t('panel.meter'));
          side.read = el('p', { class: 'readout pp-read', 'aria-live': 'off' }); pm.appendChild(side.read);
          side.ratio = el('p', { class: 'meta', style: 'margin:0' }); pm.appendChild(side.ratio);
          const r2 = el('div', { class: 'row' }); pm.appendChild(r2);
          side.probe = ctx.button(r2, t('ctl.dip'), () => dip()); side.probe.dataset.k = 'probe';
          side.showNum = ctx.check(pm, t('show.number'), S.showNum, v => { S.showNum = v; refresh(); });
          const pc = ctx.panel(t('panel.compare'));
          side.copy = ctx.button(pc, t('ctl.copy'), keepCopy); side.copy.dataset.k = 'copy';
          side.compare = el('p', { class: 'meta', style: 'margin:0' }); pc.appendChild(side.compare);
        } else {
          const pm = ctx.panel(t('panel.ions'));
          side.read = el('p', { class: 'readout pp-read' }); pm.appendChild(side.read);
          side.ratio = el('p', { class: 'meta', style: 'margin:0' }); pm.appendChild(side.ratio);
          side.vals = el('p', { class: 'meta pp-vals', style: 'margin:0' }); pm.appendChild(side.vals);
          side.countsOut = el('p', { class: 'meta pp-counts', style: 'margin:0' }); pm.appendChild(side.countsOut);
          const pg = ctx.panel(t('panel.graph'));
          side.graph = ctx.seg(pg, { label: t('panel.graph'), value: S.graph, items: [{ id: 'markers', text: t('graph.markers') }, { id: 'ladder', text: t('graph.ladder') }], change: v => { S.graph = v; refresh(); } });
          side.unit = ctx.seg(pg, { label: t('graph.unit'), value: S.unit, items: [{ id: 'conc', text: t('unit.conc') }, { id: 'mol', text: t('unit.mol') }], change: v => { S.unit = v; refresh(); } });
          side.scale = ctx.seg(pg, { label: t('graph.scale'), value: S.scale, items: [{ id: 'log', text: t('scale.log') }, { id: 'lin', text: t('scale.lin') }], change: v => { S.scale = v; if (v === 'lin') fitZoom(); refresh(); } });
          const zr = el('div', { class: 'row' }); pg.appendChild(zr);
          side.zoomIn = ctx.button(zr, t('ctl.zoomIn'), () => { S.zoom = Math.max(-16, S.zoom - 1); refresh(); }); side.zoomIn.dataset.k = 'zoom-in';
          side.zoomOut = ctx.button(zr, t('ctl.zoomOut'), () => { S.zoom = Math.min(2, S.zoom + 1); refresh(); }); side.zoomOut.dataset.k = 'zoom-out';
          side.showPH = ctx.check(pg, t('show.ph'), S.showPH, v => { S.showPH = v; refresh(); });
          side.showVals = ctx.check(pg, t('show.values'), S.showVals, v => { S.showVals = v; refresh(); });
          side.counts = ctx.check(pg, t('show.counts'), S.counts, v => { S.counts = v; refresh(); });
          const pd = ctx.panel(t('panel.dots'));
          side.dots = ctx.seg(pd, { label: t('panel.dots'), value: S.dots, items: [{ id: 'off', text: t('dots.off') }, { id: 'beaker', text: t('dots.beaker') }, { id: 'lens', text: t('dots.lens') }], change: v => { S.dots = v; refresh(); } });
          side.waterMol = ctx.check(pd, t('show.water'), S.waterMol, v => { S.waterMol = v; refresh(); });
          side.dotsKey = el('p', { class: 'meta', style: 'margin:0', text: t('dots.key') }); pd.appendChild(side.dotsKey);
        }
        side.describe = ctx.button(ctx.panel(), t('ctl.describe'), () => { const s = describe(); side.said.textContent = s; ctx.announce(s); ctx.say(s); });
        side.describe.dataset.k = 'describe';
        side.said = el('p', { class: 'meta pp-said', style: 'margin:0' }); side.describe.parentElement.appendChild(side.said);
        ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t(ions ? 'keys.ions' : 'keys.kitchen') }));
      }
      function fitZoom() { const c0 = M.conc(S.b); if (c0) S.zoom = clamp(Math.ceil(Math.log10(Math.max(c0.h, c0.oh) * (S.unit === 'mol' ? S.b.V : 1)) + 1e-9), -16, 2); }
      function refresh() {
        dirty = false;
        if (!side.liquid) return;
        const id = S.liquid, L = M.LIQUIDS[id], p = curPH();
        side.liquid.disabled = !!S.only && S.only.length < 2;
        if (S.only) [...side.liquid.options].forEach(o => { o.disabled = !S.only.includes(o.value); });
        side.looks.textContent = t('out.looks', { name: liquidName(t, id), color: colorName(t, L.colorKey) });
        side.note.textContent = t('note.' + id);
        side.hazard.textContent = L.hazard ? t('hazard.' + id) : '';
        side.hazard.hidden = !L.hazard;
        side.inside.textContent = t('out.inside', { what: contents(S.b) });
        side.empty.disabled = S.b.V <= 0;
        side.read.textContent = readWords();
        const showRatio = p != null && (ions ? S.showPH : dipped()) && !S.hide.ph && !S.hide.kind;
        side.ratio.textContent = showRatio ? ratioWords(t, p) : '';
        if (!ions) {
          side.probe.textContent = t(S.probeIn ? 'ctl.lift' : 'ctl.dip');
          side.copy.textContent = t(S.copy ? 'ctl.uncopy' : 'ctl.copy');
          const cp = S.copy && M.pH(S.copy);
          side.compare.textContent = !S.copy ? t('out.noCopy') : cp == null || p == null ? t('out.copyEmpty') : S.hide.ph || !S.showNum ? t('out.copyHidden') : compareWords(p, cp);
        } else {
          side.read.hidden = !S.showPH;
          const c0 = M.conc(S.b), k = S.unit === 'mol' ? S.b.V : 1, u = t(S.unit === 'mol' ? 'unit.molShort' : 'unit.concShort');
          side.vals.hidden = !S.showVals || !c0 || S.hide.ph;
          if (c0) side.vals.textContent = t('out.vals', { h: sciText(c0.h * k), oh: sciText(c0.oh * k), w: sciText(M.H2O_M * k), u });
          side.countsOut.hidden = !S.counts || !c0;
          if (c0) { const n = M.particles(S.b); side.countsOut.textContent = t('out.counts', { h: sciText(n.h), oh: sciText(n.oh), w: sciText(n.w) }); }
          side.zoomIn.disabled = S.scale !== 'lin' || S.zoom <= -16; side.zoomOut.disabled = S.scale !== 'lin' || S.zoom >= 2;
          side.waterMol.disabled = S.dots !== 'lens';
        }
        if (stageEl) stageEl.canvas.setAttribute('aria-label', t('bench.' + mode) + ' ' + describe());
      }
      function compareWords(p, cp) {
        if (Math.abs(p - cp) < 0.005) return t('out.sameAcid');
        const more = p < cp ? 'beaker' : 'copy', x = M.timesMoreAcidic(Math.min(p, cp), Math.max(p, cp));
        return t('out.more.' + more, { n: x < 100 ? x.toFixed(x < 10 ? 2 : 1) : times(t, x) });
      }

      build();
      stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.' + mode) });
      refresh();

      return {
        stop() { stageEl.stop(); },
        state: () => S,
        /** For a challenge: a beaker to start from, the liquids allowed, what is hidden. */
        set(o) {
          if (o.beaker) { S.b = o.beaker; S.waterIn = 0; }
          if (o.liquid) { S.liquid = o.liquid; side.liquid.value = o.liquid; }
          if (o.autofill) { S.autofill = o.autofill; side.autofill.set(o.autofill); }
          if (o.only) S.only = o.only;
          if (o.hide) Object.assign(S.hide, o.hide);
          if (o.probeIn != null) S.probeIn = o.probeIn;
          refresh();
        },
        ask(fields) { this.answers = askPanel(ctx, fields); },
        answers: () => ({}),
        // (the tests' and the cover's hands: the same as the buttons, without waiting for a tap to run)
        pick, add: (id, L) => { const v = add(id, L); refresh(); return v; }, drainOut: L => { out(L); refresh(); }, dip,
        debug: () => ({ mode, V: S.b.V, pH: curPH(), parts: { ...S.b.parts }, liquid: S.liquid, autofill: S.autofill, probeIn: S.probeIn, dipped: dipped(), copy: S.copy && { V: S.copy.V, pH: M.pH(S.copy) },
          waterR: S.waterR, drainR: S.drainR, waterIn: S.waterIn, showNum: S.showNum, hide: { ...S.hide }, unit: S.unit, scale: S.scale, zoom: S.zoom, graph: S.graph, dots: S.dots, counts: S.counts, waterMol: S.waterMol,
          showPH: S.showPH, showVals: S.showVals, described: describe(), q: inst.q,
          geo: geo && { beaker: geo.beaker, dropper: geo.dropper, tap: geo.tap, drain: geo.drain, probeIn: geo.probeIn, park: geo.park, scale: geo.scale, graph: geo.graph, copy: geo.copy } }),
      };
    };
  }
  const inst = { q: null };   // the open challenge's drawn question (debug())

  /** The ions graph: H3O+, OH- and water as markers on a log scale (1e-16 to 1e2) or an even one (0 to 10^zoom). */
  function ionY(g, v, o) {
    if (o.scale === 'log') { const lv = v > 0 ? Math.log10(v) : -99; return { y: g.y + ((2 - clamp(lv, -16, 2)) / 18) * g.h, off: lv > 2 ? 1 : lv < -16 ? -1 : 0 }; }
    const top = Math.pow(10, o.zoom), f = v / top;
    return { y: g.y + g.h - clamp(f, 0, 1) * g.h, off: f > 1 ? 1 : 0 };
  }
  function ionValue(g, y, o) {
    const f = clamp((y - g.y) / g.h, 0, 1);
    if (o.scale === 'log') return Math.pow(10, 2 - f * 18);
    return Math.max(1e-30, (1 - f) * Math.pow(10, o.zoom));
  }
  function drawIonGraph(c, t, g, P, v, o) {
    const D = Lab.draw;
    D.rr(c, g.x, g.y, g.w, g.h, 6); c.fillStyle = P.card2; c.fill(); c.lineWidth = 1.5; c.strokeStyle = P.line; c.stroke();
    // the axis
    if (o.scale === 'log') {
      for (let e = 2; e >= -16; e -= 2) {
        const y = g.y + ((2 - e) / 18) * g.h;
        c.fillStyle = P.line; c.fillRect(g.x, y, g.w, 1);
        D.text(c, '10' + sup(e), g.x - 6, y, { color: P.muted, size: 10, align: 'right' });
      }
    } else {
      for (let i = 0; i <= 4; i++) {
        const y = g.y + g.h - (i / 4) * g.h;
        c.fillStyle = P.line; c.fillRect(g.x, y, g.w, 1);
        D.text(c, i ? (i / 4 * 10).toFixed(1).replace(/\.0$/, '') + '×10' + sup(o.zoom - 1) : '0', g.x - 6, y, { color: P.muted, size: 9, align: 'right' });
      }
    }
    D.text(c, t(o.unit === 'mol' ? 'unit.mol' : 'unit.conc') + (o.scale === 'log' ? '' : ' · ' + t('scale.lin')), g.x, g.y - 12, { color: P.muted, size: 11 });
    // the markers: one column each
    const cols = [['H3O', v.h], ['OH', v.oh], ['H2O', v.w]];
    const out = {};
    cols.forEach(([k, val], i) => {
      const x = g.x + (g.w * (i + 0.5)) / 3, at = ionY(g, val, o), cw = g.w / 3 - 8;
      out[k] = { x, y: at.y };
      c.fillStyle = ION[k]; c.globalAlpha = 0.25; c.fillRect(x - 2, at.y, 4, g.y + g.h - at.y); c.globalAlpha = 1;
      // a marker: a bar with a point, its name on it (never color alone)
      D.rr(c, x - cw / 2, at.y - 9, cw, 18, 6); c.fillStyle = ION[k]; c.fill(); c.lineWidth = 2; c.strokeStyle = P.text; c.stroke();
      D.text(c, t('ion.' + k), x, at.y, { color: '#fff', size: 11, weight: 800, align: 'center' });
      if (at.off) D.text(c, at.off > 0 ? '▲' : '▼', x, at.y + (at.off > 0 ? -16 : 16), { color: P.text, size: 12, align: 'center' });
      if (o.vals) { const dy = 20 + (cw < 60 && i === 1 ? 13 : 0); D.text(c, sciText(val), x, at.y + (at.y > g.y + g.h - 44 ? -dy : dy), { color: P.text, size: cw < 60 ? 9 : 10, weight: 700, align: 'center' }); }
    });
    return out;
  }
  /** The ten-times ladder: a rung for each pH from 0 to 14, its [H3O+], and "× 10" between rungs; the pH marked. */
  function drawLadder(c, t, g, P, pHv) {
    const D = Lab.draw, step = g.h / 14;
    c.fillStyle = P.card2; D.rr(c, g.x, g.y, g.w, g.h, 6); c.fill();
    for (let p = 0; p <= 14; p++) {
      const y = g.y + p * step;
      c.fillStyle = M.paperColor(p).color; c.fillRect(g.x, y - 1, g.w, 2);
      D.text(c, String(p), g.x - 6, y, { color: P.text, size: 10, weight: 800, align: 'right' });
      if (step > 13 || p % 2 === 0) D.text(c, '10' + sup(-p), g.x + 6, y - (p === 14 ? 6 : -6) * 0, { color: P.text, size: 10, weight: 700 });
      if (p < 14 && step > 16) D.text(c, t('ladder.times'), g.x + g.w - 4, y + step / 2, { color: P.muted, size: 9, align: 'right' });
    }
    D.text(c, t('ladder.title'), g.x, g.y - 12, { color: P.muted, size: 11 });
    if (pHv != null) {
      const y = g.y + clamp(pHv, 0, 14) * step;
      c.fillStyle = ION.H3O; c.beginPath(); c.moveTo(g.x + g.w + 2, y); c.lineTo(g.x + g.w + 12, y - 7); c.lineTo(g.x + g.w + 12, y + 7); c.closePath(); c.fill();
    }
  }

  // =========================================================================================== Dial
  // Set the pH yourself: up and down (hold to go fast), or drag hydronium or hydroxide on the graph and the other moves
  // with it ([H3O+][OH-] = 1e-14). Half a liter of a clear liquid that never changes color.
  function mountDial(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    const V = 0.5;
    const S = { pH: 7, unit: 'conc', scale: 'log', zoom: -6, dots: 'off', counts: false, showVals: true, hide: { ph: false, vals: false }, lock: false, drag: null };
    let geo = null, time = 0, stageEl = null, topAt = 0, topCache = 0, dirty = false;
    const side = {};
    const ions = () => M.ionsAt(S.pH);
    function setPH(v, quiet) {
      if (S.lock) return;
      S.pH = Math.round(clamp(v, -1, 15) * 100) / 100;
      dirty = true;
      if (!quiet) refresh();
    }
    function layout(w, h) {
      const now = performance.now();
      if (now - topAt > 400) { topCache = goalTop(ctx, stageEl && stageEl.canvas); topAt = now; }
      const top = topCache, gw = clamp(w * 0.5, 170, 300);
      const graph = { x: 54, y: top + 30, w: gw - 54, h: h - top - 64 };
      const rw = w - gw - 10, bw = clamp(Math.min(rw * 0.7, (h - top) * 0.4), 80, 200), bh = Math.min(h - top - 120, bw * 1.15);
      const beaker = { x: gw + 10 + rw / 2 - bw / 2, y: h - 36 - bh, w: bw, h: bh };
      return { w, h, top, graph, beaker, readout: { x: beaker.x + bw / 2, y: Math.max(top + 24, beaker.y - 40) } };
    }
    function draw(c, w, h, dt) {
      time += dt;
      if (dirty && Math.round(time * 8) % 1 === 0) refresh();
      if (w < 160 || h < 200) return;
      geo = layout(w, h);
      const P = colors();
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      c.fillStyle = P.card2; c.fillRect(0, h - 32, w, 32);
      const io = ions(), k = S.unit === 'mol' ? V : 1;
      geo.marks = drawIonGraph(c, t, geo.graph, P, { h: io.h * k, oh: io.oh * k, w: M.H2O_M * k }, { unit: S.unit, scale: S.scale, zoom: S.zoom, vals: S.showVals && !S.hide.vals });
      const liq = drawBeaker(c, t, geo.beaker, P, V / M.MAX_L, '#E3F1F8');
      if (S.dots === 'beaker') { const d = M.ratioDots(S.pH, 120); drawParticles(c, liq, [{ k: 'H3O', n: d.h }, { k: 'OH', n: d.oh }], ctx.reduce ? 0 : time, { size: 3.2 }); }
      else if (S.dots === 'lens') {
        const L = { cx: geo.beaker.x + geo.beaker.w / 2, cy: liq.y + liq.h / 2, r: Math.min(geo.beaker.w * 0.46, 72) };
        drawLens(c, L, P);
        const d = M.ratioDots(S.pH, 26);
        drawParticles(c, L, [{ k: 'H3O', n: d.h }, { k: 'OH', n: d.oh }], ctx.reduce ? 0 : time, { size: Math.max(5, L.r * 0.1) });
      }
      D.pill(c, geo.readout.x, geo.readout.y, 'pH ' + (S.hide.ph ? '?' : fmtPH(S.pH)), P.text, { size: 18, weight: 800 });
      D.pill(c, geo.beaker.x + geo.beaker.w / 2, h - 16, t('out.volume', { v: V.toFixed(2) }), P.text, { size: 12 });
    }
    function down(x, y) {
      if (!geo || !geo.marks || S.lock) return;
      for (const k of ['H3O', 'OH']) { const m = geo.marks[k]; if (Math.abs(x - m.x) < geo.graph.w / 6 && Math.abs(y - m.y) < 16) { S.drag = k; return; } }
    }
    function move(x, y) {
      if (!S.drag) return;
      const val = ionValue(geo.graph, y, { scale: S.scale, zoom: S.zoom }) / (S.unit === 'mol' ? V : 1);
      setPH(S.drag === 'H3O' ? -Math.log10(val) : 14 + Math.log10(val), true);
    }
    function up() { if (S.drag) { S.drag = null; refresh(); ctx.announce(readWords()); } }
    function key(e) {
      const step = e.key === 'PageUp' || e.key === 'PageDown' ? 1 : e.shiftKey ? 0.1 : 0.01;
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight' || e.key === 'PageUp') { e.preventDefault(); setPH(S.pH + step); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'PageDown') { e.preventDefault(); setPH(S.pH - step); }
    }
    function readWords() {
      if (S.hide.ph) return t('out.kindHidden');
      return t('out.reading', { ph: fmtPH(S.pH), kind: t('kind.' + M.kindOf(S.pH)) });
    }
    function describe() {
      const io = ions(), out = [t('desc.dial'), readWords()];
      if (!S.hide.vals) out.push(t('out.vals', { h: sciText(io.h), oh: sciText(io.oh), w: sciText(M.H2O_M), u: t('unit.concShort') }));
      if (!S.hide.ph) out.push(ratioWords(t, S.pH));
      return out.join('. ') + '.';
    }
    function build() {
      const pd = ctx.panel(t('panel.dial'));
      side.read = el('p', { class: 'readout pp-read' }); pd.appendChild(side.read);
      const r = el('div', { class: 'row pp-spin' }); pd.appendChild(r);
      side.down = holdButton(ctx, r, '▼ ' + t('ctl.lower'), 'ph-down', n => setPH(S.pH - (n === 1 ? 0.01 : 0.05)));
      side.up = holdButton(ctx, r, '▲ ' + t('ctl.raise'), 'ph-up', n => setPH(S.pH + (n === 1 ? 0.01 : 0.05)));
      side.ratio = el('p', { class: 'meta', style: 'margin:0' }); pd.appendChild(side.ratio);
      side.vals = el('p', { class: 'meta pp-vals', style: 'margin:0' }); pd.appendChild(side.vals);
      side.countsOut = el('p', { class: 'meta pp-counts', style: 'margin:0' }); pd.appendChild(side.countsOut);
      pd.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('dial.clear') }));
      const pg = ctx.panel(t('panel.graph'));
      side.unit = ctx.seg(pg, { label: t('graph.unit'), value: S.unit, items: [{ id: 'conc', text: t('unit.conc') }, { id: 'mol', text: t('unit.mol') }], change: v => { S.unit = v; refresh(); } });
      side.scale = ctx.seg(pg, { label: t('graph.scale'), value: S.scale, items: [{ id: 'log', text: t('scale.log') }, { id: 'lin', text: t('scale.lin') }], change: v => { S.scale = v; if (v === 'lin') { const io = ions(); S.zoom = clamp(Math.ceil(Math.log10(Math.max(io.h, io.oh) * (S.unit === 'mol' ? V : 1)) + 1e-9), -16, 2); } refresh(); } });
      const zr = el('div', { class: 'row' }); pg.appendChild(zr);
      side.zoomIn = ctx.button(zr, t('ctl.zoomIn'), () => { S.zoom = Math.max(-16, S.zoom - 1); refresh(); }); side.zoomIn.dataset.k = 'zoom-in';
      side.zoomOut = ctx.button(zr, t('ctl.zoomOut'), () => { S.zoom = Math.min(2, S.zoom + 1); refresh(); }); side.zoomOut.dataset.k = 'zoom-out';
      side.showVals = ctx.check(pg, t('show.values'), S.showVals, v => { S.showVals = v; refresh(); });
      side.counts = ctx.check(pg, t('show.counts'), S.counts, v => { S.counts = v; refresh(); });
      const pdots = ctx.panel(t('panel.dots'));
      side.dots = ctx.seg(pdots, { label: t('panel.dots'), value: S.dots, items: [{ id: 'off', text: t('dots.off') }, { id: 'beaker', text: t('dots.beaker') }, { id: 'lens', text: t('dots.lens') }], change: v => { S.dots = v; refresh(); } });
      pdots.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('dots.key') }));
      side.describe = ctx.button(ctx.panel(), t('ctl.describe'), () => { const s = describe(); side.said.textContent = s; ctx.announce(s); ctx.say(s); });
      side.describe.dataset.k = 'describe';
      side.said = el('p', { class: 'meta pp-said', style: 'margin:0' }); side.describe.parentElement.appendChild(side.said);
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.dial') }));
    }
    function refresh() {
      dirty = false;
      if (!side.read) return;
      const io = ions(), k = S.unit === 'mol' ? V : 1, u = t(S.unit === 'mol' ? 'unit.molShort' : 'unit.concShort');
      side.read.textContent = readWords();
      side.ratio.textContent = S.hide.ph ? '' : ratioWords(t, S.pH);
      side.vals.hidden = !S.showVals || S.hide.vals;
      side.vals.textContent = t('out.vals', { h: sciText(io.h * k), oh: sciText(io.oh * k), w: sciText(M.H2O_M * k), u });
      side.countsOut.hidden = !S.counts;
      side.countsOut.textContent = t('out.counts', { h: sciText(io.h * V * M.NA), oh: sciText(io.oh * V * M.NA), w: sciText(M.H2O_M * V * M.NA) });
      side.up.disabled = S.lock || S.pH >= 15; side.down.disabled = S.lock || S.pH <= -1;
      side.zoomIn.disabled = S.scale !== 'lin' || S.zoom <= -16; side.zoomOut.disabled = S.scale !== 'lin' || S.zoom >= 2;
      side.showVals.disabled = S.hide.vals;
      if (stageEl) stageEl.canvas.setAttribute('aria-label', t('bench.dial') + ' ' + describe());
    }
    build();
    stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.dial') });
    refresh();
    return {
      stop() { stageEl.stop(); },
      set(o) { if (o.pH != null) S.pH = o.pH; if (o.hide) Object.assign(S.hide, o.hide); S.lock = !!o.lock; refresh(); },
      ask(fields) { this.answers = askPanel(ctx, fields); },
      answers: () => ({}),
      setPH: v => setPH(v),
      dragTo: (k, val) => { S.drag = k; const g = geo.graph; const y = ionY(g, val * (S.unit === 'mol' ? V : 1), { scale: S.scale, zoom: S.zoom }).y; move(0, y); up(); },
      state: () => S,
      debug: () => ({ pH: S.pH, h: ions().h, oh: ions().oh, unit: S.unit, scale: S.scale, zoom: S.zoom, dots: S.dots, counts: S.counts, showVals: S.showVals, hide: { ...S.hide }, lock: S.lock, described: describe(), q: inst.q,
        geo: geo && { graph: geo.graph, marks: geo.marks, beaker: geo.beaker } }),
    };
  }

  // =========================================================================================== Strength and Brew
  // Made solutions, solved exactly (labkit/models/acidbase.js, way 2). Strength: five set solutions at 0.010 M. Brew:
  // your own acid or base, how much (0.001 to 1 mol/L) and how strong (K from 1e-10 to 1e2), a copy beside it.
  const SOLS = ['water', 'strongAcid', 'weakAcid', 'strongBase', 'weakBase'];
  function solSpec(sol, formula) {
    if (sol === 'water') return { type: 'water' };
    const real = formula === 'real';
    if (sol === 'strongAcid') return { type: 'acid', C: M.STD_C, K: Infinity };
    if (sol === 'weakAcid') return { type: 'acid', C: M.STD_C, K: real ? M.REAL.weakAcid.K : M.GENERIC_K };
    if (sol === 'strongBase') return { type: 'base', C: M.STD_C, K: Infinity };
    return { type: 'base', C: M.STD_C, K: real ? M.REAL.weakBase.K : M.GENERIC_K };
  }
  /** Which particles a solution has, in the graph's order. */
  function speciesOf(spec) {
    const strong = !isFinite(spec.K);
    if (spec.type === 'acid') return ['HA', 'H2O', 'A', 'H3O', 'OH'];
    if (spec.type === 'base') return strong ? ['MOH', 'H2O', 'M', 'OH', 'H3O'] : ['B', 'H2O', 'BH', 'OH', 'H3O'];
    return ['H2O', 'H3O', 'OH'];
  }
  /** The equation: [left terms], arrow, [right terms]. */
  function equationOf(spec) {
    const strong = !isFinite(spec.K);
    if (spec.type === 'acid') return [['HA', 'H2O'], strong ? '→' : '⇌', ['H3O', 'A']];
    if (spec.type === 'base') return strong ? [['MOH'], '→', ['M', 'OH']] : [['B', 'H2O'], '⇌', ['BH', 'OH']];
    return [['H2O2'], '⇌', ['H3O', 'OH']];
  }
  /** A particle's formula: general (HA, MOH, B) or the real example's (hydrochloric and acetic acid, lye, ammonia). */
  function formulaOf(t, k, spec, formula) {
    if (formula === 'real' && spec.type !== 'water') {
      const strong = !isFinite(spec.K), key = (spec.type === 'acid' ? (strong ? 'hcl' : 'acetic') : strong ? 'naoh' : 'nh3') + '.' + k;
      const s = t('real.' + key);
      if (s !== 'real.' + key) return s;
    }
    return t('ion.' + k);
  }
  /** How many to draw in the magnifier: about 22 at 0.010 mol/L, by the square root (so 1 mol/L is not 2,200). */
  const lensCount = c => (c <= 0 ? 0 : Math.min(140, Math.max(c >= 1e-6 ? 1 : 0, Math.round(22 * Math.sqrt(c / 0.01)))));
  function bulbWords(t, b) { return t(b > 0.7 ? 'bulb.bright' : b > 0.3 ? 'bulb.glow' : b > 0.02 ? 'bulb.dim' : 'bulb.dark'); }

  function mountSolution(mode) {
    return function (ctx) {
      const t = ctx.t, el = ctx.el, D = ctx.draw;
      const brew = mode === 'brew';
      const S = { sol: 'weakAcid', formula: 'general', kind: 'acid', logC: -2, strong: false, logK: -5, showK: false,
        view: 'particles', water: false, tool: 'probe', dipped: false, paper: null, copy: null, hide: { sol: false } };
      let geo = null, time = 0, stageEl = null, topAt = 0, topCache = 0;
      const side = {};
      const spec = () => (brew ? { type: S.kind, C: Math.pow(10, S.logC), K: S.strong ? Infinity : Math.pow(10, S.logK) } : solSpec(S.sol, S.formula));
      const res = () => M.solve(spec());
      function changed() { S.paper = null; refresh(); }
      function dip(on) {
        S.dipped = on == null ? !S.dipped : on;
        if (S.dipped && S.tool === 'paper') S.paper = res().pH;
        ctx.sfx('click'); refresh(); ctx.announce(toolWords());
      }
      function keepCopy() { S.copy = S.copy ? null : { spec: spec(), strong: S.strong, kind: S.kind }; refresh(); if (S.copy) ctx.announce(t('say.copied')); }

      function layout(w, h) {
        const now = performance.now();
        if (now - topAt > 400) { topCache = goalTop(ctx, stageEl && stageEl.canvas); topAt = now; }
        const top = topCache, eqH = 64;
        const room = h - top - eqH - 110;
        const bw = clamp(Math.min(room * 0.85, w * (S.copy ? 0.36 : 0.44)), 90, 240), bh = clamp(room, 80, bw * 0.95);
        const cx = S.copy ? w * 0.4 : w * 0.5;
        const beaker = { x: cx - bw / 2, y: h - eqH - 12 - bh, w: bw, h: bh };
        const copy = S.copy ? { x: w - 18 - bw * 0.5, y: h - eqH - 12 - bh * 0.55, w: bw * 0.5, h: bh * 0.55 } : null;
        return { w, h, top, beaker, copy, eq: { x: 10, y: h - eqH, w: w - 20, h: eqH }, tool: { x: beaker.x + bw * 0.22, y: beaker.y - 20 } };
      }
      function draw(c, w, h, dt) {
        time += dt;
        if (w < 160 || h < 220) return;
        geo = layout(w, h);
        const P = colors(), r = res(), sp = spec();
        c.fillStyle = P.card; c.fillRect(0, 0, w, h);
        const liq = drawBeaker(c, t, geo.beaker, P, 0.62, '#DDEEF6', { steps: 10, markText: i => (i === 10 ? '1 L' : '') });
        // the view: particles in a magnifier, a bar graph, or just the liquid
        if (S.view === 'particles' && !S.hide.sol) {
          const L = { cx: geo.beaker.x + geo.beaker.w / 2, cy: geo.beaker.y + geo.beaker.h * 0.55, r: Math.min(geo.beaker.w * 0.46, geo.beaker.h * 0.4, 96) };
          drawLens(c, L, P);
          const list = speciesOf(sp).filter(k => k !== 'H2O' || S.water).map(k => ({ k, n: k === 'H2O' ? 24 : lensCount(r.species[k] || 0) }));
          drawParticles(c, L, list, ctx.reduce ? 0 : time, { size: Math.max(4.5, L.r * 0.075) });
        } else if (S.view === 'graph' && !S.hide.sol) drawBars(c, P, r, sp);
        // the tool
        drawTool(c, P, r, liq);
        if (S.copy) {
          drawBeaker(c, t, geo.copy, P, 0.62, '#DDEEF6', { marks: false });
          const cr = M.solve(S.copy.spec);
          D.pill(c, geo.copy.x + geo.copy.w / 2, geo.copy.y - 16, t('out.copyShort') + ' · pH ' + fmtPH(cr.pH), P.text, { size: 12 });
        }
        if (!S.hide.sol) drawEquation(c, P, r, sp);
        else D.text(c, t('eq.hidden'), w / 2, geo.eq.y + geo.eq.h / 2, { color: P.muted, size: 14, align: 'center' });
      }
      function drawBars(c, P, r, sp) {
        const b = geo.beaker, g = { x: b.x - 10 + 40, y: Math.max(geo.top + 40, b.y - 30), w: b.w + 20 - 40, h: b.h + 10 };
        D.rr(c, g.x - 40, g.y - 22, g.w + 46, g.h + 52, 10); c.fillStyle = P.card2; c.fill(); c.lineWidth = 1.5; c.strokeStyle = P.line; c.stroke();
        D.text(c, t('graph.eqConc'), g.x - 34, g.y - 10, { color: P.muted, size: 10 });
        const Y = v => g.y + g.h - (clamp(Math.log10(Math.max(v, 1e-30)), -8, 2) + 8) / 10 * g.h;
        for (let e = 2; e >= -8; e -= 2) { const y = Y(Math.pow(10, e)); c.fillStyle = P.line; c.fillRect(g.x, y, g.w, 1); D.text(c, '10' + sup(e), g.x - 4, y, { color: P.muted, size: 9, align: 'right' }); }
        const ks = speciesOf(sp), bw = g.w / ks.length;
        ks.forEach((k, i) => {
          const v = r.species[k] || 0, x = g.x + i * bw + 4, y = Y(v);
          c.fillStyle = ION[k]; c.fillRect(x, y, bw - 8, g.y + g.h - y);
          D.text(c, v < 1e-8 ? t('graph.negligible') : sciText(v), x + (bw - 8) / 2, Math.min(y - 8, g.y + g.h - 8), { color: P.text, size: 9, weight: 700, align: 'center' });
          D.text(c, formulaOf(t, k, sp, S.formula), x + (bw - 8) / 2, g.y + g.h + 12, { color: P.text, size: 11, weight: 800, align: 'center' });
        });
      }
      function drawTool(c, P, r, liq) {
        const tx = geo.tool.x, tipY = S.dipped ? liq.y + Math.min(40, liq.h * 0.5) : geo.beaker.y - 16;
        if (S.tool === 'probe') {
          const box = { x: Math.max(8, geo.beaker.x - 120), y: geo.beaker.y - 6, w: 100, h: 46 };
          D.rr(c, box.x, box.y, box.w, box.h, 10); c.fillStyle = P.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = P.text; c.stroke();
          D.text(c, t('meter.title'), box.x + box.w / 2, box.y + 12, { color: P.muted, size: 10, align: 'center' });
          D.text(c, S.dipped ? fmtPH(r.pH) : '– –', box.x + box.w / 2, box.y + 31, { color: P.text, size: 19, weight: 800, align: 'center' });
          c.strokeStyle = P.muted; c.lineWidth = 2.5; c.beginPath(); c.moveTo(box.x + box.w, box.y + 20); c.quadraticCurveTo(tx, box.y - 40, tx, tipY - 110); c.stroke();
          D.rod(c, tx, tipY - 110, tx, tipY - 8, 10, '#6C7480'); D.rod(c, tx, tipY - 12, tx, tipY, 6, '#C9D2DA');
        } else if (S.tool === 'paper') {
          c.fillStyle = '#F4EFD8'; c.strokeStyle = P.text; c.lineWidth = 1.5;
          c.fillRect(tx - 9, tipY - 120, 18, 120); c.strokeRect(tx - 9, tipY - 120, 18, 120);
          if (S.paper != null) { c.fillStyle = M.paperColor(S.paper).color; c.fillRect(tx - 9, tipY - 40, 18, 40); }
          if (S.paper != null) D.pill(c, tx + 60, tipY - 80, colorName(t, M.paperColor(S.paper).key), P.text, { size: 12 });
        } else {
          const b = S.dipped ? M.brightness(r.kappa) : 0, bx = tx + 50, by = Math.max(geo.top + 40, geo.beaker.y - 90);
          if (b > 0) { const gl = c.createRadialGradient(bx, by, 4, bx, by, 60); gl.addColorStop(0, `rgba(255,220,90,${0.9 * b})`); gl.addColorStop(1, 'rgba(255,220,90,0)'); c.fillStyle = gl; c.beginPath(); c.arc(bx, by, 60, 0, Math.PI * 2); c.fill(); }
          c.beginPath(); c.arc(bx, by, 16, 0, Math.PI * 2); c.fillStyle = b > 0.02 ? `rgb(255,${200 + Math.round(40 * b)},${80 + Math.round(60 * b)})` : '#E6E3D6'; c.fill(); c.lineWidth = 2; c.strokeStyle = P.text; c.stroke();
          c.fillStyle = '#555'; c.fillRect(bx - 7, by + 14, 14, 10);
          c.fillStyle = '#2B2B2B'; c.fillRect(bx + 30, by - 10, 34, 18); c.fillStyle = '#C9473A'; c.fillRect(bx + 64, by - 5, 5, 8);
          c.strokeStyle = P.text; c.lineWidth = 2;
          c.beginPath(); c.moveTo(bx - 6, by + 24); c.lineTo(tx, by + 30); c.lineTo(tx, tipY); c.stroke();
          c.beginPath(); c.moveTo(bx + 30, by); c.lineTo(tx + 34, by + 30); c.lineTo(tx + 34, tipY); c.stroke();
          D.text(c, MINUS, tx - 8, tipY - 14, { color: P.text, size: 14, weight: 800, align: 'center' });
          D.text(c, '+', tx + 42, tipY - 14, { color: P.text, size: 14, weight: 800, align: 'center' });
          D.pill(c, bx, by - 30, bulbWords(t, b), P.text, { size: 12 });
        }
      }
      function drawEquation(c, P, r, sp) {
        const [left, arrow, right] = equationOf(sp), g = geo.eq;
        const terms = [];
        const size = v => Math.round(12 + 14 * clamp((Math.log10(Math.max(v, 1e-30)) + 8) / 10, 0, 1));
        left.forEach((k, i) => { if (i) terms.push({ s: '+', size: 16 }); terms.push({ k, s: k === 'H2O2' ? '2 ' + t('ion.H2O') : formulaOf(t, k, sp, S.formula), size: size(r.species[k === 'H2O2' ? 'H2O' : k] || 0) }); });
        terms.push({ s: arrow, size: 22 });
        right.forEach((k, i) => { if (i) terms.push({ s: '+', size: 16 }); terms.push({ k, s: formulaOf(t, k, sp, S.formula), size: size(r.species[k] || 0) }); });
        c.save();
        const wd = terms.map(x => { c.font = '800 ' + x.size + 'px ' + Lab.FONT; return c.measureText(x.s).width + 12; });
        const tot = wd.reduce((a, b) => a + b, 0), sc = Math.min(1, g.w / tot);
        let x = g.x + (g.w - tot * sc) / 2;
        terms.forEach((x0, i) => {
          const cx = x + (wd[i] * sc) / 2;
          if (x0.k) { const k = x0.k === 'H2O2' ? 'H2O' : x0.k; D.sphere(c, cx, g.y + 12, 7 * sc + 2, ION[k], { shadow: false }); }
          D.text(c, x0.s, cx, g.y + 40, { color: P.text, size: Math.max(10, Math.round(x0.size * sc)), weight: 800, align: 'center' });
          x += wd[i] * sc;
        });
        c.restore();
      }
      function down(x, y) {
        if (!geo) return;
        if (Math.abs(x - geo.tool.x) < 60 && y < geo.beaker.y + geo.beaker.h * 0.6 && y > geo.beaker.y - 160) dip();
      }
      function key(e) { if (e.key.toLowerCase() === 'd') { e.preventDefault(); dip(); } }

      function toolWords() {
        const r = res();
        if (S.tool === 'paper') return S.paper == null ? t('tool.paperDry') : t('tool.paperRead', { color: colorName(t, M.paperColor(S.paper).key), ph: Math.round(S.paper) });
        if (!S.dipped) return t('tool.dipFirst');
        if (S.tool === 'probe') return t('out.reading', { ph: fmtPH(r.pH), kind: t('kind.' + M.kindOf(r.pH)) });
        return t('tool.bulbRead', { b: bulbWords(t, M.brightness(r.kappa)) });
      }
      function splitWords(r, sp) {
        if (sp.type === 'water') return t('split.water');
        const pct = r.split * 100;
        return t(sp.type === 'acid' ? 'split.acid' : 'split.base', { p: pct >= 99.95 ? '100' : pct >= 1 ? pct.toFixed(1) : pct >= 0.01 ? pct.toFixed(2) : '< 0.01' });
      }
      function eqText(sp) {
        const [l, a, rr] = equationOf(sp);
        const f = k => (k === 'H2O2' ? '2 ' + t('ion.H2O') : formulaOf(t, k, sp, S.formula));
        return l.map(f).join(' + ') + ' ' + a + ' ' + rr.map(f).join(' + ');
      }
      function describe() {
        const r = res(), sp = spec(), out = [];
        if (!S.hide.sol) out.push(brew ? t('desc.brew', { kind: t('kind.' + S.kind), c: sp.C.toFixed(3), s: t(S.strong ? 'str.strong' : 'str.weak') }) : t('desc.sol', { name: t('sol.' + S.sol) }), eqText(sp), splitWords(r, sp));
        else out.push(t('desc.mystery'));
        out.push(toolWords());
        return out.join('. ') + '.';
      }
      function keyWords(sp) {
        return speciesOf(sp).map(k => t('key.item', { color: t('icolor.' + k), name: formulaOf(t, k, sp, S.formula), what: t('what.' + k) })).join(' ');
      }
      function build() {
        const ps = ctx.panel(t(brew ? 'panel.brew' : 'panel.solution'));
        if (!brew) {
          side.sol = ctx.seg(ps, { label: t('panel.solution'), value: S.sol, items: SOLS.map(id => ({ id, text: t('sol.' + id) })), change: v => { S.sol = v; changed(); } });
          ps.appendChild(el('p', { class: 'meta', style: 'margin:4px 0 0', text: t('ctl.formula') }));
          side.formula = ctx.seg(ps, { label: t('ctl.formula'), value: S.formula, items: [{ id: 'general', text: t('formula.general') }, { id: 'real', text: t('formula.real') }], change: v => { S.formula = v; changed(); } });
          side.real = el('p', { class: 'meta', style: 'margin:0' }); ps.appendChild(side.real);
        } else {
          side.kind = ctx.seg(ps, { label: t('ctl.kind'), value: S.kind, items: [{ id: 'acid', text: t('kind.acid') }, { id: 'base', text: t('kind.base') }], change: v => { S.kind = v; changed(); } });
          side.conc = ctx.slider(ps, { label: t('ctl.conc'), min: -3, max: 0, step: 0.01, value: S.logC, format: v => t('out.conc', { c: Math.pow(10, v).toPrecision(2) }), change: v => { S.logC = v; changed(); } });
          side.conc.input.dataset.k = 'conc';
          side.strong = ctx.seg(ps, { label: t('ctl.strength'), value: S.strong ? 'strong' : 'weak', items: [{ id: 'weak', text: t('str.weak') }, { id: 'strong', text: t('str.strong') }], change: v => { S.strong = v === 'strong'; changed(); } });
          side.k = ctx.slider(ps, { label: t('ctl.k'), min: -10, max: 2, step: 0.1, value: S.logK, format: v => (S.showK ? 'K = ' + sciText(Math.pow(10, v)) : t('k.hidden')), change: v => { S.logK = v; changed(); } });
          side.k.input.dataset.k = 'k';
          side.showK = ctx.check(ps, t('show.k'), S.showK, v => { S.showK = v; side.k.set(S.logK); });
          const pc = ctx.panel(t('panel.compare'));
          side.copy = ctx.button(pc, t('ctl.copy'), keepCopy); side.copy.dataset.k = 'copy';
          side.compare = el('p', { class: 'meta', style: 'margin:0' }); pc.appendChild(side.compare);
        }
        const pv = ctx.panel(t('panel.view'));
        side.view = ctx.seg(pv, { label: t('panel.view'), value: S.view, items: [{ id: 'particles', text: t('view.particles') }, { id: 'graph', text: t('view.graph') }, { id: 'liquid', text: t('view.liquid') }], change: v => { S.view = v; refresh(); } });
        side.water = ctx.check(pv, t('show.water'), S.water, v => { S.water = v; refresh(); });
        side.key = el('p', { class: 'meta', style: 'margin:0' }); pv.appendChild(side.key);
        const pt = ctx.panel(t('panel.tool'));
        side.tool = ctx.seg(pt, { label: t('panel.tool'), value: S.tool, items: [{ id: 'probe', text: t('tool.probe') }, { id: 'paper', text: t('tool.paper') }, { id: 'bulb', text: t('tool.bulb') }], change: v => { S.tool = v; S.dipped = false; S.paper = null; refresh(); } });
        side.dip = ctx.button(pt, t('ctl.dip'), () => dip()); side.dip.dataset.k = 'dip';
        side.read = el('p', { class: 'readout pp-read' }); pt.appendChild(side.read);
        side.paperKey = el('div', { class: 'pp-paperkey', role: 'img', 'aria-label': t('paper.key') });
        for (let p = 0; p <= 14; p++) side.paperKey.appendChild(el('span', { style: 'background:' + M.paperColor(p).color, title: p + ': ' + colorName(t, M.paperColor(p).key), text: String(p) }));
        side.paperNames = el('p', { class: 'meta', style: 'margin:0', text: t('paper.names') });
        pt.append(side.paperKey, side.paperNames);
        const pe = ctx.panel(t('panel.equation'));
        side.eq = el('p', { class: 'pp-eq', style: 'margin:0' }); pe.appendChild(side.eq);
        side.split = el('p', { class: 'meta', style: 'margin:0' });
        side.splitBar = el('div', { class: 'pp-bar', role: 'img' }, [el('span')]);
        pe.append(side.split, side.splitBar);
        side.describe = ctx.button(ctx.panel(), t('ctl.describe'), () => { const s = describe(); side.said.textContent = s; ctx.announce(s); ctx.say(s); });
        side.describe.dataset.k = 'describe';
        side.said = el('p', { class: 'meta pp-said', style: 'margin:0' }); side.describe.parentElement.appendChild(side.said);
        ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.solution') }));
      }
      function refresh() {
        if (!side.read) return;
        const r = res(), sp = spec();
        if (S.dipped && S.tool === 'paper' && S.paper == null) S.paper = r.pH;
        side.read.textContent = toolWords();
        side.dip.textContent = t(S.dipped ? 'ctl.lift' : 'ctl.dip');
        side.paperKey.hidden = side.paperNames.hidden = S.tool !== 'paper';
        side.eq.textContent = S.hide.sol ? t('eq.hidden') : eqText(sp);
        side.split.textContent = S.hide.sol ? '' : splitWords(r, sp);
        side.splitBar.hidden = S.hide.sol || sp.type === 'water';
        side.splitBar.firstChild.style.width = (r.split * 100).toFixed(1) + '%';
        side.splitBar.setAttribute('aria-label', splitWords(r, sp));
        side.key.textContent = S.hide.sol ? '' : keyWords(sp);
        side.water.disabled = S.view !== 'particles';
        side.view.set(S.view);
        [...side.view.el.querySelectorAll('button')].forEach(b => { b.disabled = S.hide.sol; });
        if (!brew) {
          [...side.sol.el.querySelectorAll('button')].forEach(b => { b.disabled = S.hide.sol; });
          side.real.textContent = S.formula === 'real' && sp.type !== 'water' && !S.hide.sol ? t('real.note.' + S.sol) : '';
        } else {
          side.k.input.disabled = S.strong;
          side.copy.textContent = t(S.copy ? 'ctl.uncopy' : 'ctl.copy');
          if (!S.copy) side.compare.textContent = t('out.noCopy');
          else {
            const cr = M.solve(S.copy.spec);
            side.compare.textContent = t('out.brewCompare', { a: fmtPH(r.pH), b: fmtPH(cr.pH), sa: (r.split * 100).toPrecision(2), sb: (cr.split * 100).toPrecision(2), ba: bulbWords(t, M.brightness(r.kappa)), bb: bulbWords(t, M.brightness(cr.kappa)) })
              + ' ' + (Math.abs(r.pH - cr.pH) <= 0.05 ? t('out.samePH') : '');
          }
        }
        if (stageEl) stageEl.canvas.setAttribute('aria-label', t('bench.' + mode) + ' ' + describe());
      }
      build();
      // (a seg's buttons, for disabling: ctx.seg returns set() only)
      side.view.el = ctx.side.querySelector('[aria-label="' + t('panel.view') + '"]');
      if (side.sol) side.sol.el = ctx.side.querySelector('[aria-label="' + t('panel.solution') + '"]');
      stageEl = ctx.stage({ draw, down, key, label: t('bench.' + mode) });
      refresh();
      return {
        stop() { stageEl.stop(); },
        set(o) {
          if (o.sol) { S.sol = o.sol; side.sol && side.sol.set(o.sol); }
          if (o.hide) Object.assign(S.hide, o.hide);
          if (S.hide.sol) S.view = 'liquid';
          refresh();
        },
        ask(fields) { this.answers = askPanel(ctx, fields); },
        answers: () => ({}),
        setBrew(o) { Object.assign(S, o); if (side.conc) { side.conc.set(S.logC); side.k.set(S.logK); side.kind.set(S.kind); side.strong.set(S.strong ? 'strong' : 'weak'); } changed(); },
        keepCopy, dip,
        result: () => ({ spec: spec(), r: res(), copy: S.copy && { spec: S.copy.spec, r: M.solve(S.copy.spec) } }),
        debug: () => { const r = res(); return { mode, sol: S.sol, formula: S.formula, kind: S.kind, C: spec().C, K: spec().K, strong: S.strong, showK: S.showK, view: S.view, water: S.water, tool: S.tool, dipped: S.dipped, paper: S.paper,
          pH: r.pH, split: r.split, bright: M.brightness(r.kappa), species: r.species, copy: S.copy && M.solve(S.copy.spec).pH, hide: { ...S.hide }, eq: eqText(spec()), described: describe(), q: inst.q, geo: geo && { beaker: geo.beaker, tool: geo.tool } }; },
      };
    };
  }

  // =========================================================================================== Neutralize
  // A burette over a flask: 25.0 mL of 0.100 mol/L acid (or base) in the flask, 0.100 mol/L of the other in the burette.
  // The pH after each drop (labkit/models/acidbase.js titrate, charge balance), its curve, the end point, an indicator.
  const FLASK_ML = 25, CB = 0.1, BURETTE_ML = 50;
  const NEUT_IND = ['none', 'phenolphthalein', 'bromothymol', 'methylOrange'];
  function mountNeutralize(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    const S = { flask: 'acid', acid: 'strong', ind: 'bromothymol', added: 0, stream: false, pts: [], showEq: false, particles: true, C: 0.1, Ka: M.REAL.weakAcid.K, lock: false, hideEq: false, hideC: false };
    let geo = null, time = 0, stageEl = null, topAt = 0, topCache = 0, lastPt = -1, dirtyT = 0;
    const side = {};
    const acidK = () => (S.acid === 'strong' ? Infinity : S.Ka);
    const opts = () => ({ flask: { kind: S.flask, C: S.C, V: FLASK_ML / 1000, K: S.flask === 'acid' ? acidK() : Infinity }, burette: { C: CB, K: S.flask === 'acid' ? Infinity : acidK() } });
    const now = () => M.titrate({ ...opts(), added: S.added / 1000 });
    const eqML = () => (S.C * FLASK_ML) / CB;
    function record() { const p = now().pH; const v = Math.round(S.added * 100) / 100; if (v !== lastPt) { S.pts.push([v, p]); lastPt = v; } }
    function restart() { S.added = 0; S.stream = false; S.pts = []; lastPt = -1; record(); refresh(); }
    function addML(v) {
      if (S.added >= BURETTE_ML) { ctx.toast(t('say.buretteEmpty')); S.stream = false; return; }
      S.added = Math.min(BURETTE_ML, Math.round((S.added + v) * 100) / 100); record();
    }
    function layout(w, h) {
      const tn = performance.now();
      if (tn - topAt > 400) { topCache = goalTop(ctx, stageEl && stageEl.canvas); topAt = tn; }
      const top = topCache, lw = clamp(w * 0.42, 150, 300);
      const bx = lw * 0.5, bTop = top + 20, bBot = top + (h - top) * 0.52;
      const fw = Math.min(lw * 0.8, 170), fh = Math.min((h - top) * 0.36, 150);
      return { w, h, top, burette: { x: bx, y: bTop, h: bBot - bTop }, flask: { x: bx - fw / 2, y: h - 16 - fh, w: fw, h: fh },
        graph: { x: lw + 40, y: top + 30, w: w - lw - 56, h: h - top - 76 }, lens: { cx: Math.min(lw - 30, bx + fw / 2 + 26), cy: bBot + 10, r: Math.min(40, lw * 0.15) } };
    }
    function flaskColor(pHv) { return S.ind === 'none' ? '#E6F1F7' : M.indicatorColor(S.ind, pHv).color; }
    function draw(c, w, h, dt) {
      time += dt;
      if (S.stream) { addML(1.0 * dt); dirtyT += dt; if (dirtyT > 0.15) { dirtyT = 0; refresh(); } }
      if (w < 200 || h < 220) return;
      geo = layout(w, h);
      const P = colors(), cur = now();
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      // the burette
      const B = geo.burette, tw = 18;
      c.fillStyle = '#F7E9D2'; c.globalAlpha = 0.9;
      const lvl = B.y + (S.added / BURETTE_ML) * B.h;
      c.fillRect(B.x - tw / 2 + 3, lvl, tw - 6, B.y + B.h - lvl); c.globalAlpha = 1;
      c.strokeStyle = P.text; c.lineWidth = 2; c.strokeRect(B.x - tw / 2, B.y, tw, B.h);
      for (let m = 0; m <= BURETTE_ML; m += 5) {
        const y = B.y + (m / BURETTE_ML) * B.h;
        c.fillStyle = P.text; c.fillRect(B.x - tw / 2, y, m % 10 ? 5 : 9, 1.2);
        if (m % 10 === 0) D.text(c, String(m), B.x - tw / 2 - 4, y, { color: P.muted, size: 9, align: 'right' });
      }
      D.text(c, t('neut.mL'), B.x + tw / 2 + 4, B.y + 6, { color: P.muted, size: 10 });
      c.fillStyle = S.stream ? '#1F9D63' : '#C9473A'; c.fillRect(B.x - 12, B.y + B.h + 2, 24, 7);
      c.fillStyle = P.text; c.fillRect(B.x - 2, B.y + B.h + 9, 4, 12);
      if (S.stream && !ctx.reduce) { c.fillStyle = '#F2E6CF'; c.fillRect(B.x - 1.5, B.y + B.h + 21, 3, geo.flask.y + geo.flask.h * 0.5 - (B.y + B.h + 21)); }
      // the flask
      const F = geo.flask, fill = 0.35 + 0.25 * (S.added / BURETTE_ML);
      c.save();
      c.beginPath(); c.moveTo(F.x + F.w * 0.38, F.y); c.lineTo(F.x + F.w * 0.38, F.y + F.h * 0.3); c.lineTo(F.x, F.y + F.h); c.lineTo(F.x + F.w, F.y + F.h); c.lineTo(F.x + F.w * 0.62, F.y + F.h * 0.3); c.lineTo(F.x + F.w * 0.62, F.y);
      c.save(); c.clip(); c.fillStyle = flaskColor(cur.pH); c.globalAlpha = 0.92; c.fillRect(F.x, F.y + F.h * (1 - fill), F.w, F.h * fill); c.restore();
      c.lineWidth = 3; c.strokeStyle = P.text; c.stroke(); c.restore();
      D.pill(c, F.x + F.w / 2, F.y + F.h - 14, 'pH ' + fmtPH(cur.pH), P.text, { size: 13, weight: 800 });
      // the particles
      if (S.particles) {
        const L = geo.lens;
        drawLens(c, L, P);
        const d = M.ratioDots(cur.pH, 14);
        drawParticles(c, L, [{ k: 'H3O', n: d.h }, { k: 'OH', n: d.oh }], ctx.reduce ? 0 : time, { size: Math.max(3.5, L.r * 0.12) });
      }
      // the curve
      const g = geo.graph;
      if (g.w > 60) {
        D.rr(c, g.x, g.y, g.w, g.h, 6); c.fillStyle = P.card2; c.fill(); c.lineWidth = 1.5; c.strokeStyle = P.line; c.stroke();
        const X = v => g.x + (v / BURETTE_ML) * g.w, Y = p => g.y + g.h - (clamp(p, 0, 14) / 14) * g.h;
        for (let p = 0; p <= 14; p += 2) { c.fillStyle = P.line; c.fillRect(g.x, Y(p), g.w, 1); D.text(c, String(p), g.x - 5, Y(p), { color: P.muted, size: 9, align: 'right' }); }
        for (let v = 0; v <= BURETTE_ML; v += 10) D.text(c, String(v), X(v), g.y + g.h + 10, { color: P.muted, size: 9, align: 'center' });
        D.text(c, t('neut.axis'), g.x + g.w / 2, g.y + g.h + 24, { color: P.muted, size: 10, align: 'center' });
        D.text(c, 'pH', g.x - 24, g.y - 10, { color: P.muted, size: 10 });
        c.setLineDash([4, 4]); c.strokeStyle = P.muted; c.lineWidth = 1; c.beginPath(); c.moveTo(g.x, Y(7)); c.lineTo(g.x + g.w, Y(7)); c.stroke(); c.setLineDash([]);
        if (S.ind !== 'none') { const [a, b] = M.changeRange(S.ind); c.fillStyle = M.indicatorColor(S.ind, (a + b) / 2).color; c.globalAlpha = 0.22; c.fillRect(g.x, Y(b), g.w, Y(a) - Y(b)); c.globalAlpha = 1; }
        if (S.showEq && !S.hideEq) {
          c.strokeStyle = ION.H3O; c.lineWidth = 2; c.setLineDash([6, 4]); c.beginPath(); c.moveTo(X(eqML()), g.y); c.lineTo(X(eqML()), g.y + g.h); c.stroke(); c.setLineDash([]);
          D.pill(c, clamp(X(eqML()), g.x + 50, g.x + g.w - 50), g.y + 14, t('neut.eqAt', { v: eqML().toFixed(1) }), ION.H3O, { size: 11 });
        }
        c.strokeStyle = P.text; c.lineWidth = 2; c.beginPath();
        S.pts.forEach(([v, p], i) => { if (i) c.lineTo(X(v), Y(p)); else c.moveTo(X(v), Y(p)); }); c.stroke();
        S.pts.forEach(([v, p]) => { c.beginPath(); c.arc(X(v), Y(p), 2.5, 0, Math.PI * 2); c.fillStyle = ION.OH; c.fill(); });
      }
    }
    function down(x, y) {
      if (!geo) return;
      const B = geo.burette;
      if (Math.abs(x - B.x) < 24 && y > B.y + B.h - 10 && y < B.y + B.h + 30) { S.stream = !S.stream; refresh(); }
    }
    function key(e) {
      const k = e.key.toLowerCase();
      if (k === 'd') { e.preventDefault(); addML(0.05); refresh(); }
      else if (k === 'm') { e.preventDefault(); addML(1); refresh(); }
      else if (k === 's') { e.preventDefault(); S.stream = !S.stream; refresh(); }
      else if (k === 'r') { e.preventDefault(); restart(); }
    }
    function indWords(pHv) {
      if (S.ind === 'none') return t('neut.noInd');
      const ic = M.indicatorColor(S.ind, pHv);
      return t('neut.indIs', { ind: t('ind.' + S.ind), color: colorName(t, ic.key) });
    }
    function describe() {
      const cur = now(), out = [];
      out.push(t('desc.neut', { flask: t(S.flask === 'acid' ? 'neut.flaskAcid' : 'neut.flaskBase', { s: t(S.acid === 'strong' ? 'str.strong' : 'str.weak') }), v: S.added.toFixed(2) }));
      out.push(t('out.reading', { ph: fmtPH(cur.pH), kind: t('kind.' + M.kindOf(cur.pH)) }), indWords(cur.pH));
      return out.join('. ') + '.';
    }
    function build() {
      const pf = ctx.panel(t('panel.neut'));
      pf.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('neut.inFlask') }));
      side.flask = ctx.seg(pf, { label: t('neut.inFlask'), value: S.flask, items: [{ id: 'acid', text: t('kind.acid') }, { id: 'base', text: t('kind.base') }], change: v => { S.flask = v; restart(); } });
      pf.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('neut.theAcid') }));
      side.acid = ctx.seg(pf, { label: t('neut.theAcid'), value: S.acid, items: [{ id: 'strong', text: t('str.strong') }, { id: 'weak', text: t('str.weak') }], change: v => { S.acid = v; restart(); } });
      side.what = el('p', { class: 'meta', style: 'margin:0' }); pf.appendChild(side.what);
      const pa = ctx.panel(t('panel.add'));
      const r = el('div', { class: 'row' }); pa.appendChild(r);
      side.drop = ctx.button(r, t('neut.drop'), () => { addML(0.05); refresh(); }, 'btn-go'); side.drop.dataset.k = 'drop';
      side.ml = ctx.button(r, t('neut.ml'), () => { addML(1); refresh(); }); side.ml.dataset.k = 'ml';
      const r2 = el('div', { class: 'row' }); pa.appendChild(r2);
      side.stream = ctx.button(r2, t('neut.open'), () => { S.stream = !S.stream; refresh(); }); side.stream.dataset.k = 'stream';
      side.refill = ctx.button(r2, t('neut.refill'), restart); side.refill.dataset.k = 'refill';
      side.read = el('p', { class: 'readout pp-read' }); pa.appendChild(side.read);
      side.ind = el('p', { class: 'meta', style: 'margin:0' }); pa.appendChild(side.ind);
      const pi = ctx.panel(t('panel.indicator'));
      side.indSel = select(ctx, pi, t('ctl.indicator'), 'indicator', NEUT_IND.map(id => ({ id, text: t(id === 'none' ? 'ind.none' : 'ind.' + id) })), S.ind, v => { S.ind = v; refresh(); });
      side.range = el('p', { class: 'meta', style: 'margin:0' }); pi.appendChild(side.range);
      const ps = ctx.panel(t('panel.show'));
      side.showEq = ctx.check(ps, t('show.eq'), S.showEq, v => { S.showEq = v; refresh(); });
      side.particles = ctx.check(ps, t('show.particles'), S.particles, v => { S.particles = v; });
      ps.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('neut.reaction') }));
      side.eqOut = el('p', { class: 'meta', style: 'margin:0' }); ps.appendChild(side.eqOut);
      side.describe = ctx.button(ctx.panel(), t('ctl.describe'), () => { const s = describe(); side.said.textContent = s; ctx.announce(s); ctx.say(s); });
      side.describe.dataset.k = 'describe';
      side.said = el('p', { class: 'meta pp-said', style: 'margin:0' }); side.describe.parentElement.appendChild(side.said);
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.neut') }));
    }
    function refresh() {
      if (!side.read) return;
      const cur = now();
      side.read.textContent = t('neut.read', { v: S.added.toFixed(2), ph: fmtPH(cur.pH) });
      side.ind.textContent = indWords(cur.pH);
      side.stream.textContent = t(S.stream ? 'neut.close' : 'neut.open');
      side.what.textContent = t('neut.what.' + S.flask + '.' + S.acid, { c: S.hideC ? '?' : S.C.toFixed(3) });
      side.range.textContent = S.ind === 'none' ? '' : t('range.' + S.ind);
      side.showEq.disabled = S.hideEq;
      side.eqOut.textContent = S.showEq && !S.hideEq ? t('neut.eqAt', { v: eqML().toFixed(1) }) : '';
      [side.flask, side.acid].forEach(s => s.el && s.el.querySelectorAll('button').forEach(b => { b.disabled = S.lock; }));
      side.drop.disabled = side.ml.disabled = S.added >= BURETTE_ML;
      if (stageEl) stageEl.canvas.setAttribute('aria-label', t('bench.neutralize') + ' ' + describe());
    }
    build();
    side.flask.el = ctx.side.querySelector('[aria-label="' + t('neut.inFlask') + '"]');
    side.acid.el = ctx.side.querySelector('[aria-label="' + t('neut.theAcid') + '"]');
    record();
    stageEl = ctx.stage({ draw, down, key, label: t('bench.neutralize') });
    refresh();
    return {
      stop() { stageEl.stop(); },
      set(o) {
        Object.assign(S, o.state || {});
        if (o.state) { side.flask.set(S.flask); side.acid.set(S.acid); side.indSel.value = S.ind; side.showEq.checked = S.showEq; }
        S.pts = []; lastPt = -1; S.added = 0; record(); refresh();
      },
      ask(fields) { this.answers = askPanel(ctx, fields); },
      answers: () => ({}),
      addML: v => { addML(v); refresh(); },
      state: () => S,
      debug: () => { const cur = now(); return { flask: S.flask, acid: S.acid, ind: S.ind, added: S.added, pH: cur.pH, eq: eqML(), pts: S.pts.length, stream: S.stream, showEq: S.showEq, particles: S.particles, lock: S.lock, C: S.hideC ? null : S.C, described: describe(), q: inst.q, geo: geo && { burette: geo.burette, flask: geo.flask, graph: geo.graph } }; },
    };
  }

  // =========================================================================================== Indicators
  const IND_IDS = M.INDICATOR_IDS;
  function mountIndicators(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    const S = { ind: 'cabbage', liquid: 'lemonJuice', view: 'one', mystery: null, hide: { ph: false } };
    let geo = null, stageEl = null, topAt = 0, topCache = 0;
    const side = {};
    const pHof = id => M.LIQUIDS[id].pH;
    function layout(w, h) {
      const tn = performance.now();
      if (tn - topAt > 400) { topCache = goalTop(ctx, stageEl && stageEl.canvas); topAt = tn; }
      const top = topCache;
      return { w, h, top, band: { x: 26, y: h - 64, w: w - 52, h: 18 }, area: { x: 10, y: top + 14, w: w - 20, h: h - top - 100 } };
    }
    function tube(c, P, x, y, w, h, color, label, sub) {
      c.save();
      c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + h - w / 2); c.arc(x + w / 2, y + h - w / 2, w / 2, Math.PI, 0, true); c.lineTo(x + w, y);
      c.save(); c.clip(); c.fillStyle = color; c.globalAlpha = 0.92; c.fillRect(x, y + h * 0.35, w, h); c.restore();
      c.lineWidth = 2.5; c.strokeStyle = P.text; c.stroke(); c.restore();
      if (label) D.text(c, label, x + w / 2, y - 12, { color: P.text, size: 12, weight: 800, align: 'center' });
      if (sub) D.text(c, sub, x + w / 2, y + h + 14, { color: P.text, size: 11, weight: 700, align: 'center' });
    }
    function draw(c, w, h) {
      if (w < 160 || h < 200) return;
      geo = layout(w, h);
      const P = colors(), A = geo.area;
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      if (S.view === 'mystery' && S.mystery) {
        const n = S.mystery.length, tw = Math.min(70, A.w / (n * 2)), gap = (A.w - n * tw) / (n + 1);
        S.mystery.forEach((id, i) => {
          const ic = M.indicatorColor('cabbage', pHof(id));
          tube(c, P, A.x + gap + i * (tw + gap), A.y + 30, tw, A.h - 60, ic.color, t('mystery.tube', { n: 'ABC'[i] }), colorName(t, ic.key));
        });
      } else if (S.view === 'all') {
        const n = IND_IDS.length, tw = Math.min(54, A.w / (n * 1.7)), gap = (A.w - n * tw) / (n + 1), p = pHof(S.liquid);
        IND_IDS.forEach((id, i) => {
          const ic = M.indicatorColor(id, p), x = A.x + gap + i * (tw + gap);
          tube(c, P, x, A.y + 40 + (i % 2) * 14, tw, A.h - 84, ic.color, i % 2 ? '' : t('indShort.' + id), colorName(t, ic.key));
          if (i % 2) D.text(c, t('indShort.' + id), x + tw / 2, A.y + 14, { color: P.text, size: 12, weight: 800, align: 'center' });
        });
      } else if (S.ind === 'litmus') {
        const lp = M.litmusPaper(pHof(S.liquid)), cx = A.x + A.w / 2, bw = Math.min(200, A.w * 0.5), bh = Math.min(A.h * 0.6, 160);
        const liq = drawBeaker(c, t, { x: cx - bw / 2, y: A.y + A.h - bh, w: bw, h: bh }, P, 0.5, M.LIQUIDS[S.liquid].color, { marks: false });
        [['red', -1], ['blue', 1]].forEach(([k, s]) => {
          const x = cx + s * bw * 0.2 - 10, top = A.y + A.h - bh - 70;
          c.fillStyle = k === 'red' ? '#C93A3A' : '#3D5FC0'; c.fillRect(x, top, 20, liq.y - top);
          c.fillStyle = lp[k] === 'red' ? '#C93A3A' : '#3D5FC0'; c.fillRect(x, liq.y, 20, 46);
          c.strokeStyle = P.text; c.lineWidth = 1.5; c.strokeRect(x, top, 20, liq.y - top + 46);
          D.pill(c, x + 10, top - 14, t('litmus.' + k + 'Paper'), P.text, { size: 11 });
        });
      } else {
        const ic = M.indicatorColor(S.ind, pHof(S.liquid)), tw = Math.min(80, A.w * 0.2);
        tube(c, P, A.x + A.w / 2 - tw / 2, A.y + 30, tw, A.h - 50, ic.color, liquidName(t, S.liquid) + ' + ' + t('indShort.' + S.ind), colorName(t, ic.key));
      }
      // the indicator's band on 0-14 (in the mystery, cabbage's)
      const id = S.view === 'mystery' ? 'cabbage' : S.view === 'all' ? null : S.ind, B = geo.band;
      if (id) {
        for (let i = 0; i < B.w; i += 2) { c.fillStyle = M.indicatorColor(id, (i / B.w) * 14).color; c.fillRect(B.x + i, B.y, 2, B.h); }
        c.strokeStyle = P.text; c.lineWidth = 1.5; c.strokeRect(B.x, B.y, B.w, B.h);
        D.text(c, t('ind.' + id) + ': ' + t('band.title'), B.x, B.y - 10, { color: P.muted, size: 11 });
      } else drawScale(c, t, B, P, null, true);
      for (let p = 0; p <= 14; p += (B.w > 300 ? 1 : 2)) D.text(c, String(p), B.x + (p / 14) * B.w, B.y + B.h + 11, { color: P.text, size: 10, align: 'center' });
      if (S.view !== 'mystery' && !S.hide.ph) {
        const x = B.x + (pHof(S.liquid) / 14) * B.w;
        c.fillStyle = P.text; c.beginPath(); c.moveTo(x, B.y + B.h + 18); c.lineTo(x - 7, B.y + B.h + 30); c.lineTo(x + 7, B.y + B.h + 30); c.closePath(); c.fill();
        D.text(c, liquidName(t, S.liquid) + ' · pH ' + pHof(S.liquid).toFixed(1), clamp(x, B.x + 70, B.x + B.w - 70), B.y + B.h + 40, { color: P.text, size: 11, weight: 800, align: 'center' });
      }
    }
    function key(e) {
      const i = IND_IDS.indexOf(S.ind);
      if (e.key === 'ArrowRight') { e.preventDefault(); setInd(IND_IDS[(i + 1) % IND_IDS.length]); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); setInd(IND_IDS[(i + IND_IDS.length - 1) % IND_IDS.length]); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const j = M.LIQUID_IDS.indexOf(S.liquid) + (e.key === 'ArrowDown' ? 1 : -1); setLiquid(M.LIQUID_IDS[(j + M.LIQUID_IDS.length) % M.LIQUID_IDS.length]); }
    }
    function setInd(v) { S.ind = v; side.ind.value = v; refresh(); ctx.announce(readWords()); }
    function setLiquid(v) { S.liquid = v; side.liquid.value = v; refresh(); ctx.announce(readWords()); }
    function readWords() {
      const p = pHof(S.liquid), name = liquidName(t, S.liquid).toLowerCase();
      if (S.view === 'mystery' && S.mystery) return S.mystery.map((id, i) => t('mystery.says', { n: 'ABC'[i], color: colorName(t, M.indicatorColor('cabbage', pHof(id)).key) })).join(' ');
      if (S.view === 'all') return IND_IDS.map(id => t('ind.in', { ind: t('ind.' + id), color: colorName(t, M.indicatorColor(id, p).key) })).join('; ') + '.';
      if (S.ind === 'litmus') { const lp = M.litmusPaper(p); return t('litmus.read', { name, red: colorName(t, lp.red), blue: colorName(t, lp.blue) }) + ' ' + t(lp.red === 'blue' ? 'litmus.base' : lp.blue === 'red' ? 'litmus.acid' : 'litmus.neither'); }
      return t('ind.reads', { ind: t('ind.' + S.ind), name, color: colorName(t, M.indicatorColor(S.ind, p).key) });
    }
    function stopsWords(id) { return M.INDICATORS[id].map(s => t('ind.stop', { color: colorName(t, s[2]), ph: s[0] })).join(', ') + '.'; }
    function build() {
      const pl = ctx.panel(t('panel.test'));
      side.liquid = select(ctx, pl, t('ctl.liquid'), 'liquid', M.LIQUID_IDS.map(id => ({ id, text: liquidName(t, id) })), S.liquid, v => setLiquid(v));
      side.ind = select(ctx, pl, t('ctl.indicator'), 'indicator', IND_IDS.map(id => ({ id, text: t('ind.' + id) })), S.ind, v => setInd(v));
      pl.appendChild(el('p', { class: 'meta', style: 'margin:4px 0 0', text: t('ctl.indView') }));
      side.view = ctx.seg(pl, { label: t('ctl.indView'), value: S.view, items: [{ id: 'one', text: t('indView.one') }, { id: 'all', text: t('indView.all') }], change: v => { S.view = v; refresh(); } });
      side.read = el('p', { class: 'readout pp-read' }); pl.appendChild(side.read);
      const pk = ctx.panel(t('panel.colors'));
      side.stops = el('p', { class: 'meta', style: 'margin:0' }); pk.appendChild(side.stops);
      side.about = el('p', { class: 'meta', style: 'margin:0' }); pk.appendChild(side.about);
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.ind') }));
    }
    function refresh() {
      if (!side.read) return;
      side.read.textContent = readWords();
      const id = S.view === 'mystery' ? 'cabbage' : S.ind;
      side.stops.textContent = t('ind.' + id) + ': ' + stopsWords(id);
      side.about.textContent = t('about.' + id);
      side.liquid.disabled = side.ind.disabled = S.view === 'mystery';
      if (stageEl) stageEl.canvas.setAttribute('aria-label', t('bench.indicators') + ' ' + readWords());
    }
    build();
    stageEl = ctx.stage({ draw, key, label: t('bench.indicators') });
    refresh();
    return {
      stop() { stageEl.stop(); },
      set(o) { if (o.mystery) { S.mystery = o.mystery; S.view = 'mystery'; } if (o.hide) Object.assign(S.hide, o.hide); refresh(); },
      ask(fields) { this.answers = askPanel(ctx, fields); },
      answers: () => ({}),
      setInd, setLiquid,
      debug: () => ({ ind: S.ind, liquid: S.liquid, view: S.view, mystery: S.mystery && S.mystery.slice(), color: M.indicatorColor(S.ind, pHof(S.liquid)).key, read: readWords(), q: inst.q, geo: geo && { band: geo.band } }),
    };
  }

  // =========================================================================================== Challenges
  // Fifteen, from sorting a shelf to a titration. Several draw their liquids, pH or acid when they open (a new one each
  // time); the drawn question is inst.q (debug()). Every check reads the bench and the answer boxes, nothing else.
  const randNow = () => M.rng(Math.floor(Math.random() * 4294967296));
  const shuffle = (rand, list) => M.pickSome(rand, list, list.length);
  const num = s => M.parseNum(s);
  const KINDS3 = t => [{ id: 'acidic', text: t('kind.acidic') }, { id: 'neutral', text: t('kind.neutral') }, { id: 'basic', text: t('kind.basic') }];
  const onlyOf = (parts, ids) => Object.keys(parts).every(k => ids.includes(k));
  function drawn(L, fn) { L.goal = t => { L.q = fn(randNow()); inst.q = L.q; return L.text(t, L.q); }; return L; }

  const LEVELS = [
    drawn({ id: 'sort', screen: 'kitchen',
      text: t => t('goal.sort'),
      setup: (ctx, i) => { const L = LEVELS[0]; i.ask([{ key: 'order', label: ctx.t('ask.order'), order: L.q.shown.map(id => ({ id, text: liquidName(ctx.t, id) })) }]); },
      check: (ctx, i) => {
        const o = i.answers().order, want = LEVELS[0].q.ids.slice().sort((a, b) => M.LIQUIDS[a].pH - M.LIQUIDS[b].pH);
        const k = o.findIndex((id, j) => id !== want[j]);
        return k < 0 ? { ok: true, text: ctx.t('ok.sort', { list: want.map(id => liquidName(ctx.t, id) + ' ' + M.LIQUIDS[id].pH.toFixed(1)).join(', ') }) } : { ok: false, text: ctx.t('check.sort', { name: liquidName(ctx.t, o[k]) }) };
      } }, rand => {
      const ids = [];
      for (const id of shuffle(rand, M.LIQUID_IDS)) if (ids.length < 5 && ids.every(x => Math.abs(M.LIQUIDS[x].pH - M.LIQUIDS[id].pH) >= 0.5)) ids.push(id);
      let shown = shuffle(rand, ids);
      const sorted = ids.slice().sort((a, b) => M.LIQUIDS[a].pH - M.LIQUIDS[b].pH);
      if (shown.join() === sorted.join()) shown = shown.reverse();
      return { ids, shown };
    }),
    drawn({ id: 'classify', screen: 'kitchen',
      text: t => t('goal.classify'),
      setup: (ctx, i) => { i.set({ hide: { kind: true } }); i.ask(LEVELS[1].q.ids.map(id => ({ key: id, label: liquidName(ctx.t, id), choices: KINDS3(ctx.t) }))); },
      check: (ctx, i) => {
        const a = i.answers(), ids = LEVELS[1].q.ids;
        if (ids.some(id => !a[id])) return { ok: false, text: ctx.t('check.pickAll') };
        const bad = ids.find(id => a[id] !== M.kindOf(M.LIQUIDS[id].pH));
        return bad ? { ok: false, text: ctx.t('check.classify', { name: liquidName(ctx.t, bad) }) } : { ok: true, text: ctx.t('ok.classify') };
      } }, rand => {
      const acid = M.LIQUID_IDS.filter(id => M.LIQUIDS[id].pH < 6), base = M.LIQUID_IDS.filter(id => M.LIQUIDS[id].pH > 8);
      const a = M.pickSome(rand, acid, 2), b = M.pickSome(rand, base, 1);
      return { ids: shuffle(rand, [...a, ...b, 'water']) };
    }),
    { id: 'coffee6', screen: 'kitchen',
      setup: (ctx, i) => i.set({ beaker: M.empty(), liquid: 'coffee', autofill: 'keep', only: ['coffee', 'water'], probeIn: true }),
      check: (ctx, i) => {
        const b = i.state().b, p = M.pH(b);
        if (!b.parts.coffee) return { ok: false, text: ctx.t('check.coffeeEmpty') };
        if (!onlyOf(b.parts, ['coffee', 'water'])) return { ok: false, text: ctx.t('check.onlyCoffee') };
        if (p < 5.95) return { ok: false, text: ctx.t('check.moreWater', { ph: fmtPH(p) }) };
        if (p > 6.05) return { ok: false, text: ctx.t('check.tooFar', { ph: fmtPH(p) }) };
        return { ok: true, text: ctx.t('ok.coffee6', { c: b.parts.coffee.toFixed(2), w: (b.parts.water || 0).toFixed(2) }) };
      } },
    { id: 'never7', screen: 'kitchen',
      setup: (ctx, i) => {
        const b = M.fill('coffee', 0.02); i.set({ beaker: b, liquid: 'coffee', autofill: 'keep', only: ['coffee', 'water'], probeIn: true });
        i.ask([{ key: 'p', label: ctx.t('ask.never7'), choices: [{ id: 'past', text: ctx.t('never7.past') }, { id: 'near', text: ctx.t('never7.near') }, { id: 'same', text: ctx.t('never7.same') }] }]);
      },
      check: (ctx, i) => {
        const b = i.state().b, a = i.answers().p;
        if (b.V < 1.15 || !onlyOf(b.parts, ['coffee', 'water'])) return { ok: false, text: ctx.t('check.fillUp') };
        if (!a) return { ok: false, text: ctx.t('check.pickAll') };
        if (a !== 'near') return { ok: false, text: ctx.t('check.never7') };
        return { ok: true, text: ctx.t('ok.never7', { ph: fmtPH(M.pH(b)) }) };
      } },
    { id: 'tenTimes', screen: 'kitchen',
      setup: (ctx, i) => { i.set({ beaker: M.fill('orangeJuice', 0.1), liquid: 'orangeJuice', autofill: 'keep', only: ['orangeJuice', 'water'], probeIn: true }); i.ask([{ key: 'w', label: ctx.t('ask.water') }]); },
      check: (ctx, i) => {
        const S = i.state(), b = S.b, p = M.pH(b), w = num(i.answers().w);
        if (!b.parts.orangeJuice || !onlyOf(b.parts, ['orangeJuice', 'water'])) return { ok: false, text: ctx.t('check.onlyOJ') };
        if (p < 4.45) return { ok: false, text: ctx.t('check.moreWater', { ph: fmtPH(p) }) };
        if (p > 4.55) return { ok: false, text: ctx.t('check.tooFar', { ph: fmtPH(p) }) };
        if (w == null) return { ok: false, text: ctx.t('check.typeWater') };
        if (Math.abs(w - S.waterIn) > 0.03) return { ok: false, text: ctx.t('check.waterWrong') };
        return { ok: true, text: ctx.t('ok.tenTimes', { w: S.waterIn.toFixed(2) }) };
      } },
    drawn({ id: 'cabbage', screen: 'indicators',
      text: t => t('goal.cabbage'),
      setup: (ctx, i) => {
        const q = LEVELS[5].q, names = q.cands.map(id => ({ id, text: liquidName(ctx.t, id) }));
        i.set({ mystery: q.ids, hide: { ph: true } });
        i.ask(q.ids.map((_, k) => ({ key: 'ABC'[k], label: ctx.t('mystery.tube', { n: 'ABC'[k] }), choices: names })));
      },
      check: (ctx, i) => {
        const a = i.answers(), q = LEVELS[5].q;
        if (q.ids.some((_, k) => !a['ABC'[k]])) return { ok: false, text: ctx.t('check.pickAll') };
        const k = q.ids.findIndex((id, j) => a['ABC'[j]] !== id);
        return k < 0 ? { ok: true, text: ctx.t('ok.cabbage') } : { ok: false, text: ctx.t('check.cabbage', { n: 'ABC'[k] }) };
      } }, rand => {
      const cands = [M.pickSome(rand, ['lemonJuice', 'vinegar', 'soda'], 1)[0], 'water', M.pickSome(rand, ['ammonia', 'soap', 'bleach'], 1)[0]];
      return { cands, ids: shuffle(rand, cands) };
    }),
    { id: 'neutral', screen: 'neutralize',
      setup: (ctx, i) => { i.set({ state: { flask: 'acid', acid: 'strong', ind: 'bromothymol', lock: true, hideEq: true, showEq: false } }); i.ask([{ key: 'ml', label: ctx.t('ask.ml') }]); },
      check: (ctx, i) => {
        const d = i.debug(), v = num(i.answers().ml);
        if (d.pH < 6) return { ok: false, text: ctx.t('check.stillAcid', { ph: fmtPH(d.pH) }) };
        if (d.pH > 8) return { ok: false, text: ctx.t('check.overshot', { ph: fmtPH(d.pH) }) };
        if (v == null) return { ok: false, text: ctx.t('check.typeML') };
        if (Math.abs(v - d.added) > 0.1) return { ok: false, text: ctx.t('check.mlWrong') };
        return { ok: true, text: ctx.t('ok.neutral', { v: d.added.toFixed(2) }) };
      } },
    drawn({ id: 'readIons', screen: 'dial',
      text: (t, q) => t('goal.readIons', { ph: fmtPH(q.pH) }),
      setup: (ctx, i) => { i.set({ pH: LEVELS[7].q.pH, lock: true, hide: { vals: true } }); i.ask([{ key: 'h', label: ctx.t('ask.h') }, { key: 'oh', label: ctx.t('ask.oh') }]); },
      check: (ctx, i) => {
        const a = i.answers(), io = M.ionsAt(LEVELS[7].q.pH), h = num(a.h), oh = num(a.oh);
        if (h == null || oh == null) return { ok: false, text: ctx.t('check.answerAll') };
        if (!M.near(h, io.h, 0.05)) return { ok: false, text: ctx.t('check.h') };
        if (!M.near(oh, io.oh, 0.05)) return { ok: false, text: ctx.t('check.oh') };
        return { ok: true, text: ctx.t('ok.readIons', { h: sciText(io.h), oh: sciText(io.oh) }) };
      } }, rand => ({ pH: [2, 3, 4, 5, 9, 10, 11, 12][Math.floor(rand() * 8)] })),
    drawn({ id: 'dialIt', screen: 'dial',
      text: (t, q) => t('goal.dialIt', { oh: '1.0 × 10' + sup(q.e) }),
      setup: (ctx, i) => { i.set({ pH: 7, hide: { ph: true } }); i.ask([{ key: 'ph', label: ctx.t('ask.ph') }]); },
      check: (ctx, i) => {
        const e = LEVELS[8].q.e, d = i.debug(), p = num(i.answers().ph);
        if (Math.abs(Math.log10(d.oh) - e) > 0.02) return { ok: false, text: ctx.t('check.dialIt') };
        if (p == null) return { ok: false, text: ctx.t('check.typePH') };
        if (Math.abs(p - (14 + e)) > 0.05) return { ok: false, text: ctx.t('check.dialPH') };
        return { ok: true, text: ctx.t('ok.dialIt', { ph: fmtPH(14 + e), poh: -e }) };
      } }, rand => ({ e: [-3, -4, -5, -9, -10, -11][Math.floor(rand() * 6)] })),
    { id: 'ocean', screen: 'dial',
      setup: (ctx, i) => { i.set({ pH: 8.2 }); i.ask([{ key: 'x', label: ctx.t('ask.ocean') }]); },
      check: (ctx, i) => {
        const d = i.debug(), x = num(i.answers().x);
        if (Math.abs(d.pH - 8.1) > 0.005) return { ok: false, text: ctx.t('check.ocean') };
        if (x == null) return { ok: false, text: ctx.t('check.typeTimes') };
        const ok = (x >= 1.24 && x <= 1.28) || (x >= 24 && x <= 28);
        return ok ? { ok: true, text: ctx.t('ok.ocean') } : { ok: false, text: ctx.t('check.times') };
      } },
    drawn({ id: 'mystery', screen: 'strength',
      text: t => t('goal.mystery'),
      setup: (ctx, i) => { i.set({ sol: LEVELS[10].q.sol, hide: { sol: true } }); i.ask([{ key: 's', label: ctx.t('ask.mystery'), choices: SOLS.map(id => ({ id, text: ctx.t('sol.' + id) })) }]); },
      check: (ctx, i) => {
        const a = i.answers().s, sol = LEVELS[10].q.sol;
        if (!a) return { ok: false, text: ctx.t('check.pickAll') };
        if (a === sol) return { ok: true, text: ctx.t('ok.mystery', { name: ctx.t('sol.' + sol) }) };
        const sa = solSpec(a), ss = solSpec(sol);
        return { ok: false, text: ctx.t(sa.type !== ss.type ? 'check.mysteryKind' : 'check.mysteryStrength') };
      } }, rand => ({ sol: SOLS[Math.floor(rand() * SOLS.length)] })),
    { id: 'samePH', screen: 'brew',
      setup: (ctx, i) => i.ask([{ key: 'd', label: ctx.t('ask.samePH'), choices: [{ id: 'bulb', text: ctx.t('same.bulb') }, { id: 'paper', text: ctx.t('same.paper') }, { id: 'amount', text: ctx.t('same.amount') }] }]),
      check: (ctx, i) => {
        const r = i.result();
        if (!r.copy) return { ok: false, text: ctx.t('check.needCopy') };
        const pair = [r.spec, r.copy.spec];
        const strong = pair.find(s => s.type === 'acid' && !isFinite(s.K)), weak = pair.find(s => s.type === 'acid' && isFinite(s.K));
        if (!strong || !weak) return { ok: false, text: ctx.t('check.strongWeak') };
        if (Math.abs(r.r.pH - r.copy.r.pH) > 0.05) return { ok: false, text: ctx.t('check.samePH', { a: fmtPH(r.r.pH), b: fmtPH(r.copy.r.pH) }) };
        const a = i.answers().d;
        if (!a) return { ok: false, text: ctx.t('check.pickAll') };
        if (a !== 'amount') return { ok: false, text: ctx.t('check.sameWhy') };
        return { ok: true, text: ctx.t('ok.samePH', { cs: strong.C.toPrecision(2), cw: weak.C.toPrecision(2) }) };
      } },
    { id: 'strongVsConc', screen: 'brew',
      setup: (ctx, i) => i.ask([{ key: 'c', label: ctx.t('ask.claim'), choices: [{ id: 'yes', text: ctx.t('claim.yes') }, { id: 'no', text: ctx.t('claim.no') }] }]),
      check: (ctx, i) => {
        const r = i.result();
        if (!r.copy) return { ok: false, text: ctx.t('check.needCopy') };
        const both = [[r.spec, r.r], [r.copy.spec, r.copy.r]];
        const s = both.find(x => x[0].type === 'acid' && !isFinite(x[0].K)), w = both.find(x => x[0].type === 'acid' && isFinite(x[0].K));
        if (!s || !w) return { ok: false, text: ctx.t('check.strongWeak') };
        if (!(w[1].pH < s[1].pH - 0.05)) return { ok: false, text: ctx.t('check.weakLower', { w: fmtPH(w[1].pH), s: fmtPH(s[1].pH) }) };
        const a = i.answers().c;
        if (!a) return { ok: false, text: ctx.t('check.pickAll') };
        if (a !== 'no') return { ok: false, text: ctx.t('check.claim') };
        return { ok: true, text: ctx.t('ok.strongVsConc', { w: fmtPH(w[1].pH), s: fmtPH(s[1].pH) }) };
      } },
    drawn({ id: 'endPoint', screen: 'neutralize',
      text: t => t('goal.endPoint'),
      setup: (ctx, i) => { i.set({ state: { flask: 'acid', acid: 'strong', ind: 'phenolphthalein', C: LEVELS[13].q.C, lock: true, hideEq: true, hideC: true, showEq: false } }); i.ask([{ key: 'c', label: ctx.t('ask.conc') }]); },
      check: (ctx, i) => {
        const C = LEVELS[13].q.C, v = num(i.answers().c);
        if (v == null) return { ok: false, text: ctx.t('check.typeConc') };
        return M.near(v, C, 0.03) ? { ok: true, text: ctx.t('ok.endPoint', { c: C.toFixed(3), v: (C * FLASK_ML / CB).toFixed(1) }) } : { ok: false, text: ctx.t('check.conc') };
      } }, rand => ({ C: Math.round((0.06 + Math.floor(rand() * 17) * 0.005) * 1000) / 1000 })),
    drawn({ id: 'halfway', screen: 'neutralize',
      text: t => t('goal.halfway'),
      setup: (ctx, i) => { i.set({ state: { flask: 'acid', acid: 'weak', ind: 'phenolphthalein', Ka: LEVELS[14].q.Ka, C: 0.1, lock: true, hideEq: false, hideC: false, showEq: true } }); i.ask([{ key: 'pka', label: ctx.t('ask.pka') }]); },
      check: (ctx, i) => {
        const pKa = -Math.log10(LEVELS[14].q.Ka), v = num(i.answers().pka);
        if (v == null) return { ok: false, text: ctx.t('check.typePKa') };
        return Math.abs(v - pKa) <= 0.1 ? { ok: true, text: ctx.t('ok.halfway', { pka: pKa.toFixed(2), name: ctx.t('acid.' + LEVELS[14].q.id) }) } : { ok: false, text: ctx.t('check.pka') };
      } }, rand => {
      // real weak acids (CRC "Dissociation constants of organic acids in aqueous solution", 25 °C)
      const list = [['acetic', 1.75e-5], ['propanoic', 1.34e-5], ['benzoic', 6.25e-5], ['lactic', 1.38e-4], ['formic', 1.77e-4]];
      const [id, Ka] = list[Math.floor(rand() * list.length)];
      return { id, Ka };
    }),
  ];
  // the fixed challenges' goals are their strings (goal.<id>); a drawn one's text is its own
  LEVELS.forEach(L => { if (!L.goal) L.goal = t => { inst.q = null; return t('goal.' + L.id); }; });

  Lab.app({
    id: 'ph-patrol',
    title: (() => { const l = (typeof BRB !== 'undefined' && BRB.user && BRB.user.lang) || 'en'; return (I18N[l] || I18N[l.split('-')[0]] || {}).title || I18N.en.title; })(),
    strings: I18N,
    about: ABOUT,
    hero,
    screens: [
      { id: 'kitchen', icon: '🧃', mount: mountBeaker('kitchen') },
      { id: 'ions', icon: '🔬', mount: mountBeaker('ions') },
      { id: 'dial', icon: '🎚️', mount: mountDial },
      { id: 'strength', icon: '💪', mount: mountSolution('strength') },
      { id: 'brew', icon: '⚗️', mount: mountSolution('brew') },
      { id: 'neutralize', icon: '🤝', mount: mountNeutralize },
      { id: 'indicators', icon: '🌈', mount: mountIndicators },
    ],
    levels: LEVELS,
  });
})();
