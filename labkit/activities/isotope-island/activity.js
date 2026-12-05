// Isotope Island (labkit/activities/isotope-island): isotopes, atomic mass and how common each isotope is in nature.
// Screens: Isotope (pick an element, add or take away neutrons from a bucket, the counts, the isotope's name and symbol
// card, a scale that weighs it as a mass number or in atomic mass units, stable or unstable with a shaking nucleus, how
// common it is in nature as a pie, a cloud sized for the element, a strip of every isotope you can build), Mix (a sample
// jar of up to 100 atoms filled from one bucket per isotope or with sliders, its makeup as a pie and a table, its
// average atomic mass on a number line, nature's own sample, random scoops of 10, 100 or 1000, the math) and Spectrum
// (a mass spectrum: a peak per isotope, its height the abundance, the average from the peaks, a mystery to name).
// Fourteen challenges: build, sort, predict, choose why, mix to a target, type an average, read a spectrum; four of them
// drawn fresh each time they open. Everything the pointer does, the side panel and the keys do too.
// The numbers are labkit/models/isotopes.js (Isotopes here); the shell is labkit/core/lab.js (Lab).
/* global Lab, Isotopes, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const M = Isotopes;
  const P_COL = '#D9503F', N_COL = '#8C8C86';
  const ISO_COL = ['#3C7FC9', '#D9503F', '#1F9D63', '#C99A00', '#7B4FC9', '#E07B39'];
  const MINUS = '−';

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
  const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' };
  const sup = s => String(s).split('').map(c => SUP[c] || c).join('');
  const sub = s => String(s).split('').map(c => SUB[c] || c).join('');
  const symText = (z, a) => sup(a) + sub(z) + M.ELEMENTS[z].sym;
  const nameOf = (t, z) => t('el.' + z);
  /** The name inside a sentence: carbon, not Carbon. */
  const low = (t, z) => nameOf(t, z).toLowerCase();
  const isoName = (t, z, a) => nameOf(t, z) + '-' + a;
  const names = t => { const o = {}; M.ZS.forEach(z => { o[z] = nameOf(t, z); }); return o; };
  const u5 = m => m.toFixed(5);
  const pctText = p => (p >= 1 ? String(+p.toFixed(4)) : String(p)) + '%';
  const randFor = () => M.rng(Math.floor(Math.random() * 2 ** 32));
  const nearestGoal = (ctx) => ctx.side.parentElement && ctx.side.parentElement.querySelector('.stage .goal');

  /** The periodic table (1-20) and the heavier row, as buttons. o: { onPick(z), allow(z) } -> { set(z), lock(on), cells } */
  function picker(ctx, into, o) {
    const el = ctx.el, t = ctx.t, cells = {};
    const table = el('div', { class: 'ii-table', role: 'group', 'aria-label': t('panel.table') });
    for (let z = 1; z <= 20; z++) {
      const [r, col0] = M.PLACE[z], col = col0 <= 2 ? col0 : col0 - 9;   // (the main groups only: 1, 2, a gap, 13-18)
      cells[z] = el('button', { type: 'button', class: 'ii-cell', 'data-z': String(z), style: `grid-row:${r};grid-column:${col}`, 'aria-label': t('table.cell', { name: nameOf(t, z), z }), onclick: () => o.onPick(z) }, [
        el('small', { text: String(z) }), el('b', { text: M.ELEMENTS[z].sym })]);
      table.appendChild(cells[z]);
    }
    const heavy = el('div', { class: 'ii-heavy', role: 'group', 'aria-label': t('table.heavy') });
    M.HEAVY.forEach(z => {
      cells[z] = el('button', { type: 'button', class: 'ii-cell', 'data-z': String(z), 'aria-label': t('table.cell', { name: nameOf(t, z), z }), onclick: () => o.onPick(z) }, [
        el('small', { text: String(z) }), el('b', { text: M.ELEMENTS[z].sym })]);
      heavy.appendChild(cells[z]);
    });
    into.append(table, el('p', { class: 'meta', style: 'margin:0', text: t('table.heavy') }), heavy);
    return {
      cells,
      set(z) { Object.keys(cells).forEach(k => { cells[k].classList.toggle('on', +k === z); cells[k].setAttribute('aria-pressed', String(+k === z)); }); },
      lock(on) { Object.values(cells).forEach(c => { c.disabled = on; }); },
    };
  }
  /** A pie (a conic gradient) with words for a screen reader. slices: [{ pct, color }] */
  function setPie(pie, slices, label) {
    let at = 0;
    const stops = slices.filter(s => s.pct > 0).map(s => { const a = at, b = at + s.pct; at = b; return `${s.color} ${a.toFixed(3)}% ${b.toFixed(3)}%`; });
    pie.style.background = stops.length ? `conic-gradient(${stops.join(', ')})` : 'var(--line)';
    pie.setAttribute('aria-label', label);
  }
  /** Answer boxes for a challenge, in a panel at the top of the side. A field is { label, key } (a text box),
   * { label, key, element: true } (a box the periodic table writes into) or { label, key, choices: [{ id, text }] }. */
  function askPanel(ctx, fields, onElementBox) {
    const el = ctx.el, t = ctx.t;
    const pnl = el('section', { class: 'panel ii-ask' }, [el('h3', { text: t('ask.title') })]);
    const get = fields.map(o => {
      if (o.choices) {
        let v = '';
        const wrap = el('div', { class: 'ii-field', role: 'group', 'aria-label': o.label, 'data-ask': o.key || '' }, [el('span', { text: o.label })]);
        pnl.appendChild(wrap);
        ctx.seg(wrap, { label: o.label, value: null, items: o.choices, change: id => { v = id; } });
        return () => v;
      }
      const id = 'a-' + Math.random().toString(36).slice(2, 7);
      const i = el('input', { id, type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', inputmode: o.element ? 'text' : 'decimal', class: 'ii-ans', 'data-ask': o.key || '' });
      pnl.appendChild(el('label', { for: id, class: 'ii-field' }, [el('span', { text: o.label }), i]));
      if (o.element && onElementBox) onElementBox(i);
      return () => i.value.trim();
    });
    ctx.side.insertBefore(pnl, ctx.side.children[1] || null);
    return () => get.map(g => g());
  }

  // ------------------------------------------------------------------------------------------------ the hero
  function hero(c, w, h, time) {
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#5FB8F0'); sky.addColorStop(0.55, '#9ED8F2'); sky.addColorStop(0.56, '#2E8FB8'); sky.addColorStop(1, '#1D6A8C');
    c.fillStyle = sky; c.fillRect(0, 0, w, h);
    // the island, its sand and a palm
    const ix = w > 560 ? w * 0.7 : w * 0.55, iy = h * 0.6;
    c.fillStyle = '#F2D79B'; c.beginPath(); c.ellipse(ix, iy, Math.min(w * 0.26, 220), h * 0.1, 0, Math.PI, 0); c.fill();
    c.strokeStyle = '#8A5A2B'; c.lineWidth = 7; c.lineCap = 'round';
    c.beginPath(); c.moveTo(ix - 30, iy - 4); c.quadraticCurveTo(ix - 40, iy - h * 0.25, ix - 10, iy - h * 0.4); c.stroke();
    c.fillStyle = '#1F9D63';
    for (let k = 0; k < 5; k++) { const a = -Math.PI + k * 0.6 + Math.sin(time * 0.8) * 0.05; c.beginPath(); c.ellipse(ix - 10 + Math.cos(a) * 26, iy - h * 0.4 + Math.sin(a) * 10, 30, 8, a, 0, Math.PI * 2); c.fill(); }
    // three atoms of one element floating over the water: the same protons, different neutrons (their nuclei grow)
    [6, 7, 8].forEach((n, i) => {
      const x = (w > 560 ? w * 0.45 : w * 0.2) + i * Math.min(90, w * 0.12), y = h * 0.3 + Math.sin(time * 1.2 + i) * 6;
      c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.arc(x, y, 26, 0, Math.PI * 2); c.fill();
      const list = []; for (let k = 0; k < 6 + n; k++) list.push(k % 2 ? 'n' : 'p');
      nucleonSpots(list, 4).forEach(s => Lab.draw.sphere(c, x + s.x, y + s.y, 4, s.k === 'p' ? P_COL : N_COL, { shadow: false }));
    });
    const shade = c.createLinearGradient(0, h * 0.5, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.35)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
  }
  function nucleonSpots(list, r) {
    const golden = Math.PI * (3 - Math.sqrt(5));
    return list.map((k, i) => { const d = r * 0.95 * Math.sqrt(i), a = i * golden; return { k, x: Math.cos(a) * d, y: Math.sin(a) * d }; });
  }
  /** Protons and neutrons mixed evenly: each spot in the spiral has a fixed random rank, and the z lowest ranks among
   * the first z + n spots are the protons (so one more neutron moves few of them). */
  function nucleonList(z, n) {
    const A = z + n, rank = i => { const x = Math.sin((i + 1) * 12.9898) * 43758.5453; return x - Math.floor(x); };
    const order = Array.from({ length: A }, (_, i) => i).sort((a, b) => rank(a) - rank(b));
    const out = new Array(A).fill('n');
    order.slice(0, z).forEach(i => { out[i] = 'p'; });
    return out;
  }

  // ================================================================================================ the Isotope screen
  function mountIsotope(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    let z = 6, n = 6, scaleMode = 'number';
    const seen = new Set();
    const hidden = { abundance: false, strip: false };
    let lockEl = false, carry = null, geo = null, time = 0, cache = null;
    const side = {};
    let getAnswers = () => [];

    const range = () => M.nRange(z);
    const A = () => z + n;
    function note() { seen.add(z + '-' + A()); }
    function setN(v, quiet) {
      const [lo, hi] = range();
      if (v < lo || v > hi) { if (!quiet) ctx.toast(t(v < lo ? 'iso.fewest' : 'iso.most', { name: low(t, z) })); return false; }
      n = v; note(); ctx.sfx('click'); refresh();
      ctx.announce(t('say.isotope', { name: isoName(t, z, A()), kind: kindWords(M.kindOf(z, A())) }));
      return true;
    }
    function setZ(v) {
      if (lockEl || !M.ELEMENTS[v]) return;
      z = v; n = M.mostCommon(z) - z; note(); ctx.sfx('click'); refresh();
      ctx.announce(t('say.element', { name: nameOf(t, z), z }));
    }
    const kindWords = k => t('kind.' + k);

    // ---------------------------------------------------------------- layout and drawing
    function layout(w, h) {
      const goal = nearestGoal(ctx);
      let top = 12;
      if (goal && ctx.stageEl) { const gr = goal.getBoundingClientRect(), sr = ctx.stageEl.canvas.getBoundingClientRect(); top = Math.max(12, gr.bottom - sr.top + 8); }
      const bandH = Math.max(92, Math.min(130, h * 0.22));
      const bw = Math.min(150, w * 0.3);
      const bucket = { x: 12 + bw / 2, y: h - bandH / 2 - 6, w: bw, h: bandH - 14 };
      const mainX0 = bw + 24;
      const cx = (mainX0 + w) / 2;
      const sw = Math.min(240, w - mainX0 - 12);
      const scale = { x: cx, y: h - bandH / 2 - 6, w: sw, h: bandH - 14 };
      const cardW = Math.min(118, bw);
      const card = { x: 12, y: top, w: cardW, h: cardW * 1.05 };
      const atomTop = top + 4, atomBottom = scale.y - scale.h / 2 - 34;
      const R = Math.max(40, Math.min((w - mainX0) / 2 - 10, (atomBottom - atomTop) / 2));
      const cy = atomTop + (atomBottom - atomTop) / 2;
      const nucMax = R * 0.42, count = Math.max(1, A());
      const pr = Math.max(2, Math.min(12, nucMax / (0.95 * Math.sqrt(Math.max(0, count - 1)) + 1)));
      const cloudR = R * (0.38 + 0.62 * Math.min(1, M.ELEMENTS[z].radius / 243));   // (relative sizes only)
      return { w, h, cx, cy, R, pr, bucket, scale, card, top, cloudR };
    }
    const nucleusR = () => (A() ? geo.pr * 0.95 * Math.sqrt(Math.max(0, A() - 1)) + geo.pr : 0);
    function nucleusImage(P) {
      const dpr = Math.min(2, window.devicePixelRatio || 1), key = [z, n, geo.pr.toFixed(2), dpr].join('|');
      if (cache && cache.key === key) return cache;
      const r = nucleusR() + 4, cv = document.createElement('canvas');
      cv.width = cv.height = Math.ceil(r * 2 * dpr);
      const c = cv.getContext('2d'); c.scale(dpr, dpr);
      nucleonSpots(nucleonList(z, n), geo.pr).forEach(s => D.sphere(c, r + s.x, r + s.y, geo.pr, s.k === 'p' ? P_COL : N_COL, { shadow: false }));
      cache = { key, cv, r };
      return cache;
    }
    function draw(c, w, h, dt) {
      time += dt;
      if (w < 120 || h < 200) return;
      geo = layout(w, h);
      const P = colors(), iso = M.isotope(z, A()), k = iso.kind;
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      // the electron cloud, sized for the element (relative sizes only)
      const cloudR = geo.cloudR;
      const g = c.createRadialGradient(geo.cx, geo.cy, 0, geo.cx, geo.cy, cloudR);
      g.addColorStop(0, 'rgba(60,127,201,0.42)'); g.addColorStop(0.7, 'rgba(60,127,201,0.18)'); g.addColorStop(1, 'rgba(60,127,201,0)');
      c.fillStyle = g; c.beginPath(); c.arc(geo.cx, geo.cy, cloudR, 0, Math.PI * 2); c.fill();
      c.save(); c.strokeStyle = P.line; c.setLineDash([4, 8]); c.lineWidth = 2; c.beginPath(); c.arc(geo.cx, geo.cy, geo.R, 0, Math.PI * 2); c.stroke(); c.restore();
      // the nucleus: it shakes when unstable (with reduced motion, a dashed ring says so instead)
      const img = nucleusImage(P), unstable = k !== 'stable';
      const sx = unstable && !ctx.reduce ? Math.sin(time * 47) * 2.2 : 0, sy = unstable && !ctx.reduce ? Math.cos(time * 39) * 1.6 : 0;
      c.drawImage(img.cv, geo.cx - img.r + sx, geo.cy - img.r + sy, img.r * 2, img.r * 2);
      if (unstable) { c.save(); c.strokeStyle = '#C0392B'; c.lineWidth = 2; c.setLineDash([5, 5]); c.beginPath(); c.arc(geo.cx, geo.cy, img.r + 6, 0, Math.PI * 2); c.stroke(); c.restore(); }
      // its name and stable or unstable
      D.pill(c, geo.cx, Math.min(geo.cy + geo.R + 14, geo.scale.y - geo.scale.h / 2 - 16), isoName(t, z, A()) + ' · ' + t(unstable ? 'unstable' : 'stable'), unstable ? '#C0392B' : '#1F9D63');
      drawCard(c, geo.card, P);
      drawBucket(c, geo.bucket, P);
      drawScale(c, geo.scale, P, iso);
      if (carry) D.sphere(c, carry.x, carry.y, Math.max(7, geo.pr), N_COL, { ring: P.text });
    }
    function drawCard(c, k, P) {
      D.rr(c, k.x, k.y, k.w, k.h, 12); c.fillStyle = P.card2; c.fill(); c.lineWidth = 3; c.strokeStyle = P.text; c.stroke();
      const big = Math.round(k.w * 0.34), small = Math.round(k.w * 0.14);
      D.text(c, M.ELEMENTS[z].sym, k.x + k.w * 0.58, k.y + k.h * 0.58, { size: big, weight: 800, align: 'center', color: P.text });
      D.text(c, String(A()), k.x + k.w * 0.2, k.y + k.h * 0.26, { size: small, weight: 800, align: 'center', color: '#7B4FC9' });
      D.text(c, String(z), k.x + k.w * 0.2, k.y + k.h * 0.84, { size: small, weight: 800, align: 'center', color: P_COL });
    }
    function drawBucket(c, b, P) {
      const [, hi] = range();
      D.rr(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, 16); c.fillStyle = P.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = P.line; c.stroke();
      const r = Math.max(4, Math.min(9, b.w / 14, (b.h - 44) / 3.6)), shown = Math.min(8, hi - n);
      for (let i = 0; i < shown; i++) D.sphere(c, b.x - 3 * r + (i % 4) * r * 2, b.y - b.h / 2 + 6 + r + Math.floor(i / 4) * r * 1.8, r, N_COL, { shadow: false });
      D.text(c, t('n.many'), b.x, b.y + b.h / 2 - 30, { size: 14, weight: 800, align: 'center', color: P.text });
      D.text(c, t('bucket.drag'), b.x, b.y + b.h / 2 - 12, { size: 11, align: 'center', color: P.muted });
    }
    function drawScale(c, s, P, iso) {
      // the pan under the atom, then the body with its window
      c.fillStyle = '#9AA3AE'; D.rr(c, s.x - s.w * 0.36, s.y - s.h / 2, s.w * 0.72, 9, 4); c.fill();
      c.fillStyle = '#6B7682'; c.fillRect(s.x - 5, s.y - s.h / 2 + 8, 10, 10);
      D.rr(c, s.x - s.w / 2, s.y - s.h / 2 + 16, s.w, s.h - 16, 14); c.fillStyle = '#3B4452'; c.fill();
      const wy = s.y - s.h / 2 + 24, wh = Math.min(40, s.h - 46);
      D.rr(c, s.x - s.w / 2 + 12, wy, s.w - 24, wh, 8); c.fillStyle = '#16211A'; c.fill();
      D.text(c, scaleText(iso), s.x, wy + wh / 2, { size: Math.min(24, wh * 0.62), weight: 800, align: 'center', color: '#7BE39F' });
      D.text(c, t(scaleMode === 'number' ? 'scale.number' : 'scale.u'), s.x, s.y + s.h / 2 - 12, { size: 12, weight: 700, align: 'center', color: '#E6EAF0' });
    }
    function scaleText(iso) {
      if (scaleMode === 'number') return String(A());
      return iso.mass == null ? '— u' : u5(iso.mass) + ' u';
    }

    // ---------------------------------------------------------------- pointer and keys
    const inBucket = (x, y) => geo && Math.abs(x - geo.bucket.x) <= geo.bucket.w / 2 && Math.abs(y - geo.bucket.y) <= geo.bucket.h / 2;
    function down(x, y) {
      if (!geo) return;
      if (inBucket(x, y)) { if (n >= range()[1]) { ctx.toast(t('iso.most', { name: low(t, z) })); return; } carry = { x, y, from: 'bucket' }; return; }
      if (Math.hypot(x - geo.cx, y - geo.cy) <= nucleusR() + 6 && n > range()[0]) { n--; note(); refresh(); carry = { x, y, from: 'atom' }; }
    }
    function move(x, y) { if (carry) { carry.x = x; carry.y = y; } }
    function up(x, y) {
      if (!carry) return;
      const inside = Math.hypot(x - geo.cx, y - geo.cy) <= geo.R && !inBucket(x, y);
      carry = null;
      if (inside) setN(n + 1);
      else { ctx.sfx('click'); refresh(); ctx.announce(t('say.isotope', { name: isoName(t, z, A()), kind: kindWords(M.kindOf(z, A())) })); }
    }
    function key(ev) {
      const k = ev.key;
      if (k === 'n' || k === 'N') { ev.preventDefault(); setN(n + (ev.shiftKey ? -1 : 1)); }
      else if (k === 'm' || k === 'M') { ev.preventDefault(); setMode(scaleMode === 'number' ? 'u' : 'number'); }
      else if (k === ']' || k === '[') {
        ev.preventDefault();
        if (lockEl) { ctx.toast(t('el.locked')); return; }
        const i = M.ZS.indexOf(z), j = Math.max(0, Math.min(M.ZS.length - 1, i + (k === ']' ? 1 : -1)));
        setZ(M.ZS[j]);
      }
    }
    function setMode(m) { scaleMode = m; side.mode && side.mode.set(m); refresh(); ctx.announce(scaleWords()); }
    function scaleWords() { const iso = M.isotope(z, A()); return t('say.scale', { v: scaleText(iso), what: t(scaleMode === 'number' ? 'scale.number' : 'scale.u') }); }

    // ---------------------------------------------------------------- in words
    function natureWords(iso) {
      if (hidden.abundance) return t('nature.hidden');
      if (iso.kind === 'made') return t('nature.made');
      if (iso.kind === 'trace') return t('nature.trace');
      return t('nature.pct', { pct: pctText(iso.pct), name: low(t, z) }) + (iso.kind === 'natural' ? ' ' + t('nature.decays') : '');
    }
    function describe() {
      const iso = M.isotope(z, A());
      return [t('desc.iso', { name: isoName(t, z, A()), p: z, n, e: z }), t(iso.kind === 'stable' ? 'desc.stable' : 'desc.unstable'),
        iso.mass == null ? t('mass.none') : t('mass.u', { m: u5(iso.mass) }), natureWords(iso)].join(' ');
    }

    // ---------------------------------------------------------------- the side panel
    function build() {
      const pe = ctx.panel(t('panel.element'));
      side.pick = picker(ctx, pe, { onPick: v => { if (lockEl) { ctx.toast(t('el.locked')); return; } setZ(v); } });
      side.elNote = el('p', { class: 'meta', style: 'margin:0' }); pe.appendChild(side.elNote);

      const pp = ctx.panel(t('panel.particles'));
      const row = (label, kids) => el('div', { class: 'ii-prow' }, [el('span', { text: label }), ...kids]);
      side.pOut = el('b', { class: 'ii-pn' }); side.nOut = el('b', { class: 'ii-pn' }); side.eOut = el('b', { class: 'ii-pn' });
      side.minus = el('button', { type: 'button', class: 'btn btn-icon', 'data-k': 'minus-n', 'aria-label': t('ctl.lessN'), text: MINUS, onclick: () => setN(n - 1) });
      side.plus = el('button', { type: 'button', class: 'btn btn-icon', 'data-k': 'plus-n', 'aria-label': t('ctl.moreN'), text: '+', onclick: () => setN(n + 1) });
      pp.append(row(t('p.many'), [side.pOut, el('span', { class: 'meta', text: t('p.set') })]), row(t('n.many'), [side.minus, side.nOut, side.plus]), row(t('e.many'), [side.eOut, el('span', { class: 'meta', text: t('e.set') })]));

      const pi = ctx.panel(t('panel.isotope'));
      side.name = el('p', { class: 'ii-big' });
      side.sym = el('p', { class: 'ii-out' });
      side.massNo = el('p', { class: 'ii-out' });
      side.massU = el('p', { class: 'ii-out' });
      side.massWhy = el('p', { class: 'meta', style: 'margin:0', text: t('mass.why') });
      side.stab = el('p', { class: 'ii-out' });
      side.pieRow = el('div', { class: 'ii-pierow' });
      side.pie = el('div', { class: 'ii-pie', role: 'img' });
      side.nature = el('p', { class: 'ii-out', style: 'margin:0' });
      side.pieRow.append(side.pie, side.nature);
      pi.append(side.name, side.sym, side.massNo, side.massU, side.massWhy, side.stab, el('h4', { class: 'ii-h4', text: t('nature.title') }), side.pieRow);

      const ps = ctx.panel(t('panel.scale'));
      side.mode = ctx.seg(ps, { label: t('panel.scale'), value: scaleMode, items: [{ id: 'number', text: t('scale.number') }, { id: 'u', text: t('scale.u') }], change: v => setMode(v) });

      side.stripPanel = ctx.panel('');
      side.stripHead = el('h3'); side.stripPanel.appendChild(side.stripHead);
      side.strip = el('div', { class: 'ii-strip', role: 'group' }); side.stripPanel.appendChild(side.strip);
      side.stripPanel.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('strip.key') }));

      const pd = el('div', { class: 'row' }); ctx.side.appendChild(pd);
      side.describe = ctx.button(pd, t('ctl.describe'), () => { const s = describe(); side.said.textContent = s; ctx.announce(s); ctx.say(s); });
      side.describe.setAttribute('data-k', 'describe');
      side.said = el('p', { class: 'meta ii-said', style: 'margin:0' }); ctx.side.appendChild(side.said);
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.isotope') }));
    }
    function refresh() {
      if (!side.pOut) return;
      const iso = M.isotope(z, A()), [lo, hi] = range();
      side.pick.set(z); side.pick.lock(lockEl);
      side.elNote.textContent = t('el.now', { name: nameOf(t, z), z, w: M.ELEMENTS[z].weight });
      side.pOut.textContent = z; side.nOut.textContent = n; side.eOut.textContent = z;
      side.minus.disabled = n <= lo; side.plus.disabled = n >= hi;
      side.name.textContent = isoName(t, z, A());
      side.sym.textContent = t('out.symbol', { sym: symText(z, A()) });
      side.massNo.textContent = t('out.massNumber', { p: z, n, a: A() });
      side.massU.textContent = iso.mass == null ? t('mass.none') : t('mass.u', { m: u5(iso.mass) });
      side.stab.textContent = t(iso.kind === 'stable' ? 'out.stable' : 'out.unstable');
      side.stab.className = 'ii-out ' + (iso.kind === 'stable' ? 'ii-ok' : 'ii-bad');
      side.pieRow.hidden = false;
      const nat = M.natural(z);
      if (hidden.abundance) { setPie(side.pie, [], t('nature.hidden')); side.pie.classList.add('off'); }
      else {
        side.pie.classList.remove('off');
        setPie(side.pie, nat.map((x, i) => ({ pct: x.pct, color: x.a === A() ? P_COL : (i % 2 ? '#B8B3A1' : '#8C8C86') })), nat.map(x => isoName(t, z, x.a) + ' ' + pctText(x.pct)).join(', '));
      }
      side.nature.textContent = natureWords(iso);
      // the strip of every isotope you can build
      side.stripPanel.hidden = hidden.strip;
      side.stripHead.textContent = t('strip.title', { name: low(t, z) });
      side.strip.setAttribute('aria-label', t('strip.title', { name: low(t, z) }));
      side.strip.replaceChildren();
      for (let a = z + lo; a <= z + hi; a++) {
        const kk = M.kindOf(z, a);
        side.strip.appendChild(el('button', { type: 'button', class: 'ii-iso k-' + kk + (a === A() ? ' on' : ''), 'data-a': String(a), 'aria-pressed': String(a === A()), 'aria-label': isoName(t, z, a) + ', ' + kindWords(kk), onclick: () => setN(a - z) }, [
          el('b', { text: String(a) }), el('small', { text: t('mark.' + kk) })]));
      }
      ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.isotope') + ' ' + describe());
    }

    build();
    ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.isotope') });
    note(); refresh();
    return {
      stop() { ctx.stageEl.stop(); },
      state: () => ({ z, n, a: A(), seen: [...seen], scaleMode }),
      set(o) {
        if (o.z) { z = o.z; n = o.n != null ? o.n : M.mostCommon(z) - z; }
        if (o.mode) setMode(o.mode);
        Object.assign(hidden, o.hide || {});
        lockEl = !!o.lockEl;
        seen.clear(); note(); refresh();
      },
      ask(fields) { getAnswers = askPanel(ctx, fields); },
      answers: () => getAnswers(),
      debug: () => { if (geo) geo = layout(geo.w, geo.h); return dbg(); },
    };
    function dbg() { return ({ screen: 'isotope', z, n, a: A(), kind: M.kindOf(z, A()), seen: [...seen], scaleMode, scale: geo ? scaleText(M.isotope(z, A())) : '', hidden: { ...hidden }, lockEl, carrying: !!carry, described: describe(),
        geo: geo && { cx: geo.cx, cy: geo.cy, R: geo.R, bucket: { ...geo.bucket }, scale: { ...geo.scale }, card: { ...geo.card }, nucleusR: nucleusR(), cloudR: geo.cloudR, w: geo.w, h: geo.h } }); }
  }

  // ================================================================================================ the Mix screen
  function mountMix(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    let z = 17, view = 'yours', input = 'buckets', showMath = false;
    let counts = {}, atoms = [];          // your sample: counts, and the order the atoms came in (so the jar doesn't reshuffle)
    let lastScoop = null; const scoops = [];
    const hidden = { avg: false, nature: false, scoop: false, math: false };
    let lockEl = false, carry = null, geo = null;
    const side = {};
    let getAnswers = () => [];
    const iso = () => M.natural(z);
    const colOf = a => ISO_COL[Math.max(0, iso().findIndex(x => x.a === a)) % ISO_COL.length];
    const shown = () => (view === 'nature' ? M.natureSample(z, M.JAR).counts : counts);
    const tot = () => M.total(counts);
    const cap = () => Math.max(M.JAR, tot());

    function rebuildAtoms(c) {
      // round robin by share, so a set sample (sliders, a scoop, nature's) looks mixed
      const list = [], left = {}; let k = 0;
      iso().forEach(x => { left[x.a] = c[x.a] || 0; });
      const n = M.total(left);
      for (let i = 0; i < n; i++) {
        let best = null, bs = -1;
        iso().forEach(x => { if (!left[x.a]) return; const s = left[x.a] / (c[x.a] || 1) + (k++ % 2 ? 1e-6 : 0); if (s > bs) { bs = s; best = x.a; } });
        list.push(best); left[best]--;
      }
      return list;
    }
    function setCounts(c, quiet) {
      counts = {}; iso().forEach(x => { counts[x.a] = Math.max(0, c[x.a] || 0); });
      atoms = rebuildAtoms(counts);
      if (!quiet) ctx.sfx('click');
      refresh();
    }
    function add(a, quiet) {
      if (view === 'nature') { if (!quiet) ctx.toast(t('mix.natureLocked')); return false; }
      if (tot() >= M.JAR) { if (!quiet) ctx.toast(t('mix.full', { n: M.JAR })); return false; }
      counts[a] = (counts[a] || 0) + 1; atoms.push(a); lastScoop = null;
      ctx.sfx('click'); refresh(); announceAvg();
      return true;
    }
    function remove(a) {
      if (view === 'nature') { ctx.toast(t('mix.natureLocked')); return false; }
      if (!counts[a]) return false;
      counts[a]--; const i = atoms.lastIndexOf(a); if (i >= 0) atoms.splice(i, 1); else atoms = rebuildAtoms(counts);
      lastScoop = null;
      ctx.sfx('click'); refresh(); announceAvg();
      return true;
    }
    function empty() { if (view === 'nature') { ctx.toast(t('mix.natureLocked')); return; } lastScoop = null; setCounts({}); ctx.announce(t('mix.emptied')); }
    function setZ(v) {
      if (lockEl) { ctx.toast(t('el.locked')); return; }
      if (!M.ELEMENTS[v]) return;
      z = v; lastScoop = null; scoops.length = 0; setCounts({}, true); buildInputs(); refresh();
      ctx.announce(t('say.element', { name: nameOf(t, z), z }) + (iso().length === 1 ? ' ' + t('mix.single', { name: nameOf(t, z) }) : ''));
    }
    function setView(v) {
      if (v === 'nature' && hidden.nature) return;
      view = v; side.view && side.view.set(v); refresh();
      ctx.announce(sampleWords());
    }
    function scoop(size) {
      if (hidden.scoop) return;
      if (view === 'nature') setView('yours');
      const c = M.randomScoop(z, size, randFor());
      lastScoop = size; setCounts(c);
      const avg = M.averageMass(z, c);
      scoops.unshift({ size, avg }); if (scoops.length > 6) scoops.pop();
      refresh();
      ctx.announce(t('scoop.said', { n: size, avg: hidden.avg ? '?' : avg.toFixed(3) }));
    }
    function announceAvg() { const a = M.averageMass(z, shown()); ctx.announce(hidden.avg || a == null ? t('mix.count', { n: M.total(shown()) }) : t('mix.avgSay', { n: M.total(shown()), avg: a.toFixed(3) })); }

    // ---------------------------------------------------------------- layout and drawing
    function layout(w, h) {
      const goal = nearestGoal(ctx);
      let top = 10;
      if (goal && ctx.stageEl) { const gr = goal.getBoundingClientRect(), sr = ctx.stageEl.canvas.getBoundingClientRect(); top = Math.max(10, gr.bottom - sr.top + 6); }
      const lineH = 72, bandH = Math.max(84, Math.min(112, h * 0.2));
      const line = { x0: 28, x1: w - 28, y: top + 46 };
      const k = iso().length, bw = Math.min(130, (w - 24 - (k - 1) * 8) / k);
      const buckets = iso().map((x, i) => ({ a: x.a, x: w / 2 + (i - (k - 1) / 2) * (bw + 8), y: h - bandH / 2 - 6, w: bw, h: bandH - 12 }));
      const jarTop = top + lineH + 4, jarBottom = h - bandH - 14;
      const jw = Math.min(w - 32, Math.max(160, (jarBottom - jarTop) * 1.9)), jh = Math.max(60, jarBottom - jarTop);
      const jar = { x: w / 2 - jw / 2, y: jarTop, w: jw, h: jh };
      // the slots: a grid inside the jar, filled in a fixed shuffled order so the isotopes look mixed
      const cols = Math.max(4, Math.round(Math.sqrt(M.JAR * (jw - 24) / (jh - 20)))), rows = Math.ceil(M.JAR / cols);
      const cw = (jw - 24) / cols, ch = (jh - 20) / rows, r = Math.max(3, Math.min(cw, ch) * 0.42);
      const rand = M.rng(7), slots = [];
      for (let i = 0; i < cols * rows; i++) { const cc = i % cols, rr = Math.floor(i / cols); slots.push({ x: jar.x + 12 + cw * (cc + 0.5) + (rand() - 0.5) * cw * 0.2, y: jar.y + 10 + ch * (rr + 0.5) + (rand() - 0.5) * ch * 0.2 }); }
      for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
      return { w, h, line, buckets, jar, slots, r, top };
    }
    /** The atoms drawn in the jar: [{ a, x, y }]; a sample over 100 shows 100 in the same shares. */
    function jarAtoms() {
      let list;
      if (view === 'nature') list = rebuildAtoms(shown());
      else if (tot() > M.JAR) list = rebuildAtoms(scaleTo(counts, M.JAR));
      else list = atoms;
      return list.slice(0, geo.slots.length).map((a, i) => ({ a, x: geo.slots[i].x, y: geo.slots[i].y }));
    }
    function scaleTo(c, n) {
      const keys = iso().map(x => x.a), T = M.total(c), raw = keys.map(a => ((c[a] || 0) / T) * n), got = raw.map(Math.floor);
      let left = n - got.reduce((s, v) => s + v, 0);
      raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { got[i]++; left--; } });
      const o = {}; keys.forEach((a, i) => { o[a] = got[i]; }); return o;
    }
    function draw(c, w, h) {
      if (w < 120 || h < 200) return;
      geo = layout(w, h);
      const P = colors();
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      drawLine(c, P);
      // the jar: a tide pool on the sand
      const j = geo.jar;
      D.rr(c, j.x - 8, j.y - 6, j.w + 16, j.h + 12, 34); c.fillStyle = '#E9D29C'; c.fill();
      const water = c.createLinearGradient(0, j.y, 0, j.y + j.h);
      water.addColorStop(0, '#BFE7F2'); water.addColorStop(1, '#5DB3CF');
      D.rr(c, j.x, j.y, j.w, j.h, 28); c.fillStyle = water; c.fill();
      const list = jarAtoms();
      list.forEach(s => { D.sphere(c, s.x, s.y, geo.r, colOf(s.a), { shadow: false }); if (geo.r >= 8) D.text(c, String(s.a), s.x, s.y + 0.5, { size: Math.max(8, Math.round(geo.r * 0.78)), weight: 800, align: 'center', color: '#fff' }); });
      const T = M.total(shown());
      D.pill(c, j.x + j.w / 2, j.y + j.h - 2, view === 'nature' ? t('jar.nature', { n: T }) : T > M.JAR ? t('jar.big', { n: T, s: M.JAR }) : t('jar.count', { n: T, max: M.JAR }), view === 'nature' ? '#1F9D63' : '#2B3A67', { size: 12 });
      geo.buckets.forEach(b => drawBucket(c, b, P));
      if (carry) D.sphere(c, carry.x, carry.y, Math.max(8, geo.r), colOf(carry.a), { ring: P.text });
    }
    const xOf = m => { const L = geo.line, ms = iso().map(x => x.mass), lo = Math.min(...ms), hi = Math.max(...ms), pad = Math.max(0.6, (hi - lo) * 0.18); return L.x0 + ((m - (lo - pad)) / (hi - lo + 2 * pad)) * (L.x1 - L.x0); };
    function drawLine(c, P) {
      const L = geo.line;
      c.save(); c.strokeStyle = P.text; c.lineWidth = 2; c.beginPath(); c.moveTo(L.x0, L.y); c.lineTo(L.x1, L.y); c.stroke(); c.restore();
      iso().forEach(x => {
        const X = xOf(x.mass);
        c.save(); c.strokeStyle = colOf(x.a); c.lineWidth = 3; c.beginPath(); c.moveTo(X, L.y - 8); c.lineTo(X, L.y + 8); c.stroke(); c.restore();
        D.text(c, String(x.a), X, L.y + 18, { size: 11, weight: 800, align: 'center', color: P.text });
      });
      D.text(c, t('line.title'), L.x0, L.y - 40, { size: 11, weight: 700, color: P.muted });
      const avg = M.averageMass(z, shown());
      if (avg != null && !hidden.avg) {
        const X = xOf(avg);
        c.fillStyle = '#C0392B'; c.beginPath(); c.moveTo(X, L.y - 3); c.lineTo(X - 7, L.y - 15); c.lineTo(X + 7, L.y - 15); c.closePath(); c.fill();
        D.pill(c, Math.max(L.x0 + 40, Math.min(L.x1 - 40, X)), L.y - 24, avg.toFixed(3) + ' u', '#C0392B', { size: 11 });
      }
    }
    function drawBucket(c, b, P) {
      D.rr(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, 14); c.fillStyle = P.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = P.line; c.stroke();
      const r = Math.max(3, Math.min(9, b.w / 12, (b.h - 44) / 3.9));
      for (let i = 0; i < 5; i++) D.sphere(c, b.x - 2 * r * 1.05 + (i % 3) * r * 2.1 + (i >= 3 ? r : 0), b.y - b.h / 2 + 6 + r + Math.floor(i / 3) * r * 1.7, r, colOf(b.a), { shadow: false });
      D.text(c, M.ELEMENTS[z].sym + '-' + b.a, b.x, b.y + b.h / 2 - 28, { size: 13, weight: 800, align: 'center', color: P.text });
      D.text(c, b.w < 90 ? String(counts[b.a] || 0) : (counts[b.a] || 0) + ' ' + t('in.jar'), b.x, b.y + b.h / 2 - 11, { size: 11, align: 'center', color: P.muted });
    }

    // ---------------------------------------------------------------- pointer and keys
    const bucketAt = (x, y) => geo && geo.buckets.find(b => Math.abs(x - b.x) <= b.w / 2 && Math.abs(y - b.y) <= b.h / 2);
    const inJar = (x, y) => geo && x >= geo.jar.x && x <= geo.jar.x + geo.jar.w && y >= geo.jar.y && y <= geo.jar.y + geo.jar.h;
    function down(x, y) {
      if (!geo) return;
      if (view === 'nature') { if (bucketAt(x, y) || inJar(x, y)) ctx.toast(t('mix.natureLocked')); return; }
      const b = bucketAt(x, y);
      if (b) { if (tot() >= M.JAR) { ctx.toast(t('mix.full', { n: M.JAR })); return; } carry = { a: b.a, x, y, from: 'bucket' }; return; }
      if (inJar(x, y) && tot() <= M.JAR) {
        let best = null, bd = 1e9;
        jarAtoms().forEach(s => { const d = Math.hypot(x - s.x, y - s.y); if (d < bd) { bd = d; best = s; } });
        if (best && bd <= geo.r * 1.5) { remove(best.a); carry = { a: best.a, x, y, from: 'jar' }; }
      }
    }
    function move(x, y) { if (carry) { carry.x = x; carry.y = y; } }
    function up(x, y) {
      if (!carry) return;
      const a = carry.a; carry = null;
      if (inJar(x, y)) add(a);
    }
    function key(ev) {
      const m = /^Digit([1-6])$/.exec(ev.code || '');
      if (m) {
        ev.preventDefault();
        const x = iso()[+m[1] - 1];
        if (x) { if (ev.shiftKey) remove(x.a); else add(x.a); }
      } else if (ev.key === '0') { ev.preventDefault(); empty(); }
    }

    // ---------------------------------------------------------------- in words
    function sampleWords() {
      const c = shown(), T = M.total(c);
      if (!T) return t('mix.emptyWords', { name: low(t, z) });
      const parts = M.makeup(z, c).map(x => t('mix.part', { n: x.count, name: isoName(t, z, x.a), pct: x.pct.toFixed(1) }));
      const avg = M.averageMass(z, c);
      return t(view === 'nature' ? 'mix.wordsNature' : 'mix.words', { name: low(t, z), n: T }) + ' ' + parts.join('; ') + '. ' + (hidden.avg ? '' : t('mix.avgWords', { avg: avg.toFixed(3) }));
    }
    function mathText(c) {
      const mk = M.makeup(z, c).filter(x => x.count), T = M.total(c);
      if (!T) return '';
      return mk.map(x => `${(x.count / T).toFixed(4)} × ${u5(x.mass)}`).join(' + ') + ` = ${M.averageMass(z, c).toFixed(3)} u`;
    }

    // ---------------------------------------------------------------- the side panel
    function build() {
      const pe = ctx.panel(t('panel.element'));
      side.pick = picker(ctx, pe, { onPick: v => setZ(v) });
      side.elNote = el('p', { class: 'meta', style: 'margin:0' }); pe.appendChild(side.elNote);

      side.viewPanel = ctx.panel(t('panel.sample'));
      side.view = ctx.seg(side.viewPanel, { label: t('panel.sample'), value: view, items: [{ id: 'yours', text: t('view.yours') }, { id: 'nature', text: t('view.nature') }], change: v => setView(v) });
      side.viewNote = el('p', { class: 'meta', style: 'margin:0' }); side.viewPanel.appendChild(side.viewNote);

      side.addPanel = ctx.panel(t('panel.add'));
      side.input = ctx.seg(side.addPanel, { label: t('panel.add'), value: input, items: [{ id: 'buckets', text: t('input.buckets') }, { id: 'sliders', text: t('input.sliders') }], change: v => { input = v; buildInputs(); refresh(); } });
      side.inputs = el('div', { class: 'ii-inputs' }); side.addPanel.appendChild(side.inputs);
      const er = el('div', { class: 'row' }); side.addPanel.appendChild(er);
      side.empty = ctx.button(er, t('ctl.empty'), empty); side.empty.setAttribute('data-k', 'empty');
      side.describe = ctx.button(er, t('ctl.describeMix'), () => { const s = sampleWords(); side.said.textContent = s; ctx.announce(s); ctx.say(s); });
      side.describe.setAttribute('data-k', 'describe');
      side.said = el('p', { class: 'meta ii-said', style: 'margin:0' }); side.addPanel.appendChild(side.said);

      side.scoopPanel = ctx.panel(t('panel.scoop'));
      side.scoopPanel.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('scoop.what') }));
      const sr = el('div', { class: 'row' }); side.scoopPanel.appendChild(sr);
      [10, 100, 1000].forEach(s => { const b = ctx.button(sr, t('scoop.n', { n: s }), () => scoop(s)); b.setAttribute('data-k', 'scoop-' + s); });
      side.scoops = el('ul', { class: 'ii-scoops' }); side.scoopPanel.appendChild(side.scoops);

      const pm = ctx.panel(t('panel.makeup'));
      side.pieRow = el('div', { class: 'ii-pierow' });
      side.pie = el('div', { class: 'ii-pie', role: 'img' });
      side.avg = el('p', { class: 'ii-big ii-avg' });
      side.pieRow.append(side.pie, side.avg);
      side.table = el('table', { class: 'ii-tbl' });
      pm.append(side.pieRow, side.table);
      side.mathBox = ctx.check(pm, t('show.math'), showMath, v => { showMath = v; refresh(); });
      side.mathBox.setAttribute('data-k', 'math');
      side.math = el('p', { class: 'meta ii-math', style: 'margin:0' }); pm.appendChild(side.math);
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.mix') }));
      buildInputs();
    }
    /** The +/− rows (buckets) or a slider and number box per isotope (sliders). */
    function buildInputs() {
      if (!side.inputs) return;
      side.inputs.replaceChildren(); side.rows = {};
      iso().forEach((x, i) => {
        const name = isoName(t, z, x.a), dot = el('span', { class: 'ii-dot', style: 'background:' + colOf(x.a) });
        if (input === 'buckets') {
          const out = el('b', { class: 'ii-pn' });
          const minus = el('button', { type: 'button', class: 'btn btn-icon', 'data-k': 'minus-' + x.a, 'aria-label': t('ctl.lessAtom', { name }), text: MINUS, onclick: () => remove(x.a) });
          const plus = el('button', { type: 'button', class: 'btn btn-icon', 'data-k': 'plus-' + x.a, 'aria-label': t('ctl.moreAtom', { name }), text: '+', onclick: () => add(x.a) });
          side.inputs.appendChild(el('div', { class: 'ii-mrow' }, [dot, el('span', { text: name + ' (' + (i + 1) + ')' }), minus, out, plus]));
          side.rows[x.a] = { out, minus, plus };
        } else {
          const id = 'n-' + x.a + '-' + Math.random().toString(36).slice(2, 6);
          const box = el('input', { id, type: 'number', min: '0', max: String(M.JAR), step: '1', class: 'ii-num', 'data-k': 'num-' + x.a, 'aria-label': t('ctl.count', { name }) });
          const sl = ctx.slider(side.inputs, { label: name, min: 0, max: M.JAR, value: counts[x.a] || 0, change: v => setOne(x.a, v) });
          sl.input.setAttribute('data-k', 'slider-' + x.a);
          box.addEventListener('change', () => setOne(x.a, Math.round(+box.value || 0)));
          const lab = sl.input.parentElement.querySelector('label');
          lab.prepend(dot);
          sl.input.parentElement.appendChild(box);
          side.rows[x.a] = { sl, box };
        }
      });
    }
    function setOne(a, v) {
      if (view === 'nature') setView('yours');
      const others = tot() - (counts[a] || 0);
      const c = { ...counts, [a]: Math.max(0, Math.min(M.JAR - Math.min(others, M.JAR), v)) };
      if (others > M.JAR) { ctx.toast(t('mix.full', { n: M.JAR })); refresh(); return; }
      lastScoop = null; setCounts(c, true); announceAvg();
    }
    function refresh() {
      if (!side.pick) return;
      const c = shown(), T = M.total(c), avg = M.averageMass(z, c), mk = M.makeup(z, c);
      side.pick.set(z); side.pick.lock(lockEl);
      side.elNote.textContent = (iso().length === 1 ? t('mix.single', { name: nameOf(t, z) }) + ' ' : '') + (hidden.avg ? '' : t('el.nature', { name: nameOf(t, z), w: M.ELEMENTS[z].weight }));
      side.viewPanel.hidden = hidden.nature;
      if (view === 'nature') {
        const ns = M.natureSample(z, M.JAR);
        side.viewNote.textContent = ns.exact ? t('nature.exact', { n: M.JAR }) : t('nature.approx', { n: M.JAR, missing: ns.missing.map(a => isoName(t, z, a)).join(', ') || t('nature.none') });
      } else side.viewNote.textContent = t('view.yoursNote');
      side.scoopPanel.hidden = hidden.scoop;
      side.scoops.replaceChildren(...scoops.map(s => el('li', { text: t('scoop.row', { n: s.size, avg: hidden.avg ? '?' : s.avg.toFixed(3) }) })));
      Object.keys(side.rows || {}).forEach(a => {
        const r = side.rows[a], v = counts[a] || 0;
        if (r.out) { r.out.textContent = v; r.minus.disabled = view === 'nature' || !v; r.plus.disabled = view === 'nature' || tot() >= M.JAR; }
        else { r.sl.set(v); r.box.value = String(v); r.sl.input.disabled = view === 'nature' || tot() > M.JAR; r.box.disabled = r.sl.input.disabled; }
      });
      side.empty.disabled = view === 'nature' || !tot();
      setPie(side.pie, mk.map(x => ({ pct: x.pct, color: colOf(x.a) })), T ? mk.map(x => isoName(t, z, x.a) + ' ' + x.pct.toFixed(1) + '%').join(', ') : t('mix.emptyWords', { name: low(t, z) }));
      side.avg.textContent = hidden.avg ? t('avg.hidden') : avg == null ? t('avg.none') : t('avg.is', { avg: avg.toFixed(3) });
      const head = el('tr', {}, [t('tbl.iso'), t('tbl.count'), t('tbl.pct'), t('tbl.mass')].map(s => el('th', { scope: 'col', text: s })));
      side.table.replaceChildren(el('caption', { class: 'meta', text: t('tbl.caption', { n: T }) }), head, ...mk.map(x => el('tr', {}, [
        el('th', { scope: 'row' }, [el('span', { class: 'ii-dot', style: 'background:' + colOf(x.a) }), ' ' + isoName(t, z, x.a)]),
        el('td', { text: String(x.count) }), el('td', { text: x.pct.toFixed(1) + '%' }), el('td', { text: u5(x.mass) })])));
      side.mathBox.parentElement.hidden = hidden.math;
      side.math.hidden = !(showMath && !hidden.math && !hidden.avg && T);
      side.math.textContent = mathText(c);
      ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.mix') + ' ' + sampleWords());
    }

    build();
    ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.mix') });
    setCounts({}, true);
    return {
      stop() { ctx.stageEl.stop(); },
      state: () => ({ z, counts: { ...counts }, total: tot(), avg: M.averageMass(z, counts), view, scoops: scoops.map(s => s.size) }),
      set(o) {
        if (o.z) { z = o.z; scoops.length = 0; }
        if (o.input) { input = o.input; side.input.set(input); }
        Object.assign(hidden, o.hide || {});
        lockEl = !!o.lockEl;
        view = 'yours'; side.view.set('yours');
        buildInputs(); setCounts(o.counts || {}, true);
      },
      ask(fields) { getAnswers = askPanel(ctx, fields); },
      answers: () => getAnswers(),
      debug: () => { if (geo) geo = layout(geo.w, geo.h); return dbg(); },
    };
    function dbg() { return ({ screen: 'mix', z, counts: { ...counts }, shown: { ...shown() }, total: tot(), avg: M.averageMass(z, counts), view, input, showMath, lastScoop, scoops: scoops.map(s => s.size), hidden: { ...hidden }, lockEl, described: sampleWords(),
        geo: geo && { w: geo.w, h: geo.h, jar: { ...geo.jar }, r: geo.r, line: { ...geo.line }, buckets: geo.buckets.map(b => ({ a: b.a, x: b.x, y: b.y, w: b.w, h: b.h })) },
        drawn: geo ? jarAtoms().map(s => [s.a, Math.round(s.x), Math.round(s.y)]) : [] }); }
  }

  // ================================================================================================ the Spectrum screen
  const MYSTERY = [3, 5, 10, 12, 14, 17, 29, 35, 47, 82];
  function mountSpectrum(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    let z = 12, sel = 0, mystery = false, showMath = false, guessBox = null;
    const hidden = { avg: false, math: false, name: false };
    let lockEl = false, geo = null;
    const side = {};
    let getAnswers = () => [];
    const peaks = () => M.spectrum(z);
    const nameHidden = () => mystery || hidden.name;

    function setZ(v) {
      if (guessBox) { guessBox.value = M.ELEMENTS[v].sym; guessBox.dispatchEvent(new Event('input', { bubbles: true })); ctx.sfx('click'); return; }
      if (lockEl) { ctx.toast(t('el.locked')); return; }
      if (!M.ELEMENTS[v]) return;
      z = v; sel = peaks().reduce((b, p, i, a) => (p.pct > a[b].pct ? i : b), 0); ctx.sfx('click'); refresh();
      ctx.announce(t('say.spectrum', { name: nameOf(t, z), n: peaks().length }));
    }
    function select(i) { const ps = peaks(); sel = (i + ps.length) % ps.length; refresh(); ctx.announce(peakWords(ps[sel])); }
    function peakWords(p) { return nameHidden() ? t('peak.anon', { a: p.a, m: u5(p.mass), pct: pctText(p.pct) }) : t('peak.words', { name: isoName(t, z, p.a), m: u5(p.mass), pct: pctText(p.pct) }); }
    function startMystery() {
      const r = randFor(); let v = z;
      while (v === z) v = MYSTERY[Math.floor(r() * MYSTERY.length)];
      z = v; sel = 0; mystery = true; side.result.textContent = '';
      guessBox = side.guess; side.guess.value = ''; side.mysteryPanel.classList.add('on');
      refresh(); ctx.announce(t('mystery.started', { n: peaks().length }));
    }
    function guess() {
      const v = M.parseElement(side.guess.value, names(t));
      if (!v) { side.result.textContent = t('mystery.type'); return; }
      side.result.textContent = v === z ? t('mystery.right', { name: low(t, z) }) : t('mystery.wrong');
      if (v === z) reveal(true);
      ctx.announce(side.result.textContent);
    }
    function reveal(kept) { mystery = false; guessBox = null; side.mysteryPanel.classList.remove('on'); if (!kept) side.result.textContent = t('mystery.was', { name: low(t, z) }); refresh(); }

    function layout(w, h) {
      const goal = nearestGoal(ctx);
      let top = 12;
      if (goal && ctx.stageEl) { const gr = goal.getBoundingClientRect(), sr = ctx.stageEl.canvas.getBoundingClientRect(); top = Math.max(12, gr.bottom - sr.top + 8); }
      const plot = { x0: 56, x1: w - 20, y0: top + 52, y1: h - 48 };
      const ps = peaks(), ms = ps.map(p => p.mass), lo = Math.floor(Math.min(...ms)) - 1, hi = Math.ceil(Math.max(...ms)) + 1;
      return { w, h, plot, lo, hi, top };
    }
    const X = m => geo.plot.x0 + ((m - geo.lo) / (geo.hi - geo.lo)) * (geo.plot.x1 - geo.plot.x0);
    const Y = pct => geo.plot.y1 - (pct / 100) * (geo.plot.y1 - geo.plot.y0);
    function draw(c, w, h) {
      if (w < 120 || h < 200) return;
      geo = layout(w, h);
      const P = colors(), pl = geo.plot, ps = peaks();
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      D.text(c, nameHidden() ? t('spec.mysteryTitle') : t('spec.title', { name: low(t, z) }), w / 2, geo.top + 12, { size: 15, weight: 800, align: 'center', color: P.text });
      // the axes and the grid
      c.save(); c.strokeStyle = P.line; c.lineWidth = 1;
      for (let p = 0; p <= 100; p += 25) { c.beginPath(); c.moveTo(pl.x0, Y(p)); c.lineTo(pl.x1, Y(p)); c.stroke(); D.text(c, p + '%', pl.x0 - 6, Y(p), { size: 11, align: 'right', color: P.muted }); }
      c.restore();
      c.save(); c.strokeStyle = P.text; c.lineWidth = 2; c.beginPath(); c.moveTo(pl.x0, pl.y0); c.lineTo(pl.x0, pl.y1); c.lineTo(pl.x1, pl.y1); c.stroke(); c.restore();
      const step = Math.max(1, Math.ceil((geo.hi - geo.lo) / Math.max(4, (pl.x1 - pl.x0) / 46)));
      for (let m = geo.lo; m <= geo.hi; m += step) D.text(c, String(m), X(m), pl.y1 + 12, { size: 11, align: 'center', color: P.muted });
      D.text(c, t('spec.x'), (pl.x0 + pl.x1) / 2, pl.y1 + 32, { size: 12, weight: 700, align: 'center', color: P.muted });
      D.text(c, t('spec.y'), pl.x0 - 44, pl.y0 - 22, { size: 12, weight: 700, color: P.muted });
      // the peaks (a tiny one still shows as a stub)
      ps.forEach((p, i) => {
        const x = X(p.mass), y = Math.min(pl.y1 - 3, Y(p.pct)), on = i === sel;
        c.save(); c.strokeStyle = on ? '#C0392B' : '#3C7FC9'; c.lineWidth = on ? 6 : 4; c.lineCap = 'round';
        c.beginPath(); c.moveTo(x, pl.y1); c.lineTo(x, y); c.stroke(); c.restore();
        D.text(c, String(p.a), x, y - 10, { size: 12, weight: 800, align: 'center', color: on ? '#C0392B' : P.text });
      });
      // the average from the peaks
      const avg = M.averageOf(ps);
      if (!hidden.avg) {
        const x = X(avg);
        c.save(); c.strokeStyle = '#1F9D63'; c.lineWidth = 2; c.setLineDash([6, 5]); c.beginPath(); c.moveTo(x, pl.y0 - 8); c.lineTo(x, pl.y1); c.stroke(); c.restore();
        D.pill(c, Math.max(pl.x0 + 60, Math.min(pl.x1 - 60, x)), pl.y0 - 18, t('spec.avg', { avg: avg.toFixed(3) }), '#1F9D63', { size: 12 });
      }
      const p = ps[sel];
      D.pill(c, Math.max(pl.x0 + 90, Math.min(pl.x1 - 90, X(p.mass))), Math.max(pl.y0 + 14, Math.min(pl.y1 - 20, Y(p.pct) + 24)), (nameHidden() ? p.a + ' u' : isoName(t, z, p.a)) + ': ' + pctText(p.pct), '#C0392B', { size: 12 });
    }
    function down(x) {
      if (!geo) return;
      let best = 0, bd = 1e9;
      peaks().forEach((p, i) => { const d = Math.abs(X(p.mass) - x); if (d < bd) { bd = d; best = i; } });
      if (bd <= 30) select(best);
    }
    function key(ev) {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') { ev.preventDefault(); select(sel + 1); }
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') { ev.preventDefault(); select(sel - 1); }
    }

    function build() {
      side.elPanel = ctx.panel(t('panel.element'));
      side.pick = picker(ctx, side.elPanel, { onPick: v => setZ(v) });
      side.pickNote = el('p', { class: 'meta', style: 'margin:0', hidden: true, text: t('table.pickNote') }); side.elPanel.appendChild(side.pickNote);

      const pk = ctx.panel(t('panel.peaks'));
      side.peaks = el('div', { class: 'ii-peaks', role: 'group', 'aria-label': t('panel.peaks') }); pk.appendChild(side.peaks);
      side.peak = el('p', { class: 'ii-out', style: 'margin:0' }); pk.appendChild(side.peak);

      const pa = ctx.panel(t('panel.peakAvg'));
      side.avg = el('p', { class: 'ii-big ii-avg' }); pa.appendChild(side.avg);
      side.mathBox = ctx.check(pa, t('show.math'), showMath, v => { showMath = v; refresh(); });
      side.math = el('p', { class: 'meta ii-math', style: 'margin:0' }); pa.appendChild(side.math);

      side.mysteryPanel = ctx.panel(t('panel.mystery'));
      side.mysteryPanel.classList.add('ii-mystery');
      side.mysteryPanel.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('mystery.what') }));
      const mr = el('div', { class: 'row' }); side.mysteryPanel.appendChild(mr);
      side.start = ctx.button(mr, t('mystery.start'), startMystery); side.start.setAttribute('data-k', 'mystery');
      const gid = 'g-' + Math.random().toString(36).slice(2, 6);
      side.guess = el('input', { id: gid, type: 'text', class: 'ii-ans', autocomplete: 'off', 'data-k': 'guess' });
      side.guessRow = el('div', { class: 'row' }, [el('label', { for: gid, class: 'ii-field' }, [el('span', { text: t('mystery.label') }), side.guess])]);
      side.mysteryPanel.appendChild(side.guessRow);
      const gr = el('div', { class: 'row' }); side.mysteryPanel.appendChild(gr);
      side.guessBtn = ctx.button(gr, t('mystery.guess'), guess, 'btn-spark'); side.guessBtn.setAttribute('data-k', 'guess-go');
      side.reveal = ctx.button(gr, t('mystery.reveal'), () => { reveal(false); ctx.announce(side.result.textContent); }); side.reveal.setAttribute('data-k', 'reveal');
      side.result = el('p', { class: 'ii-out', role: 'status', style: 'margin:0' }); side.mysteryPanel.appendChild(side.result);
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.spectrum') }));
    }
    function refresh() {
      if (!side.pick) return;
      const ps = peaks(), avg = M.averageOf(ps);
      side.pick.set(nameHidden() ? 0 : z); side.pick.lock(lockEl && !guessBox);
      side.pickNote.hidden = !guessBox;
      side.peaks.replaceChildren(...ps.map((p, i) => el('button', { type: 'button', class: 'ii-iso' + (i === sel ? ' on' : ''), 'aria-pressed': String(i === sel), 'data-peak': String(i), onclick: () => select(i) }, [
        el('b', { text: p.a + ' u' }), el('small', { text: pctText(p.pct) })])));
      side.peak.textContent = peakWords(ps[sel]);
      side.avg.textContent = hidden.avg ? t('avg.hidden') : t('avg.is', { avg: avg.toFixed(3) });
      side.mathBox.parentElement.hidden = hidden.math || hidden.avg;
      side.math.hidden = !(showMath && !hidden.math && !hidden.avg);
      side.math.textContent = '(' + ps.map(p => `${pctText(p.pct).replace('%', '')} × ${u5(p.mass)}`).join(' + ') + `) ÷ 100 = ${avg.toFixed(3)} u`;
      const inGame = !!ctx.level;
      side.mysteryPanel.hidden = inGame;
      side.guessRow.hidden = side.guessBtn.hidden = side.reveal.hidden = !mystery;
      ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.spectrum') + ' ' + (nameHidden() ? t('spec.mysteryTitle') : t('spec.title', { name: low(t, z) })) + '. ' + ps.map(peakWords).join(' ') + (hidden.avg ? '' : ' ' + t('avg.is', { avg: avg.toFixed(3) })));
    }

    build();
    ctx.stageEl = ctx.stage({ draw, down, key, label: t('bench.spectrum') });
    setZ(12);
    return {
      stop() { ctx.stageEl.stop(); },
      set(o) {
        if (o.z) { z = o.z; sel = 0; }
        Object.assign(hidden, o.hide || {});
        lockEl = !!o.lockEl; refresh();
      },
      ask(fields) { getAnswers = askPanel(ctx, fields, box => { guessBox = box; refresh(); }); },
      answers: () => getAnswers(),
      debug: () => { if (geo) geo = layout(geo.w, geo.h); return dbg(); },
    };
    function dbg() { return ({ screen: 'spectrum', z, sel, mystery, hidden: { ...hidden }, lockEl, peaks: peaks(), avg: M.averageOf(peaks()), showMath,
        geo: geo && { w: geo.w, h: geo.h, plot: { ...geo.plot }, lo: geo.lo, hi: geo.hi, xs: peaks().map(p => Math.round(X(p.mass))) } }); }
  }

  // ================================================================================================ challenges
  const ok = text => ({ ok: true, text });
  const no = text => ({ ok: false, text });
  const choices = (t, ids, pre) => ids.map(id => ({ id: String(id), text: typeof pre === 'function' ? pre(id) : t(pre + id) }));

  /** Six nucleus cards around one element: three of its isotopes, three of its neighbours (some with the same mass
   * number, the usual trap). The same seed, the same cards. */
  function sameCards(rand) {
    const z = 3 + Math.floor(rand() * 14), cards = [];
    const ns = new Set();
    while (ns.size < 3) ns.add(z - 1 + Math.floor(rand() * 5));
    [...ns].forEach(n => cards.push({ p: z, n }));
    const others = [z - 1, z + 1, z + (rand() < 0.5 ? 2 : -2)];
    others.forEach((p, i) => { const a = cards[i].p + cards[i].n; cards.push({ p, n: i === 0 ? a - p : p + Math.floor(rand() * 3) - 1 }); });
    for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
    return { z, cards };
  }
  const LETTERS = 'ABCDEF';

  const LEVELS = [
    { id: 'hydrogens', screen: 'isotope',
      setup: (ctx, i) => { i.set({ z: 1, n: 0, lockEl: true }); i.ask([{ label: ctx.t('ask.hTrace'), key: 'trace', choices: choices(ctx.t, [1, 2, 3], id => isoName(ctx.t, 1, id)) }]); },
      check: (ctx, i) => {
        const s = i.state(), left = [1, 2, 3].filter(a => !s.seen.includes('1-' + a));
        if (left.length) return no(ctx.t('check.makeAll', { left: left.map(a => isoName(ctx.t, 1, a)).join(', ') }));
        const c = i.answers()[0];
        if (!c) return no(ctx.t('check.pick'));
        return c === '3' ? ok(ctx.t('ok.hydrogens')) : no(ctx.t('check.hTrace'));
      } },
    { id: 'same', screen: 'isotope', q: null,
      goal(t) { this.q = sameCards(randFor()); return t('goal.same', { name: low(t, this.q.z) }); },
      setup(ctx, i) {
        const t = ctx.t, q = this.q;
        i.set({ z: q.z });
        i.ask(q.cards.map((c, k) => ({ key: 'card' + k, label: t('card.label', { k: LETTERS[k], p: c.p, n: c.n }), choices: [{ id: 'same', text: t('card.same', { name: low(t, q.z) }) }, { id: 'other', text: t('card.other') }] })));
      },
      check(ctx, i) {
        const t = ctx.t, q = this.q, a = i.answers();
        if (a.some(x => !x)) return no(t('check.pickAll'));
        const bad = q.cards.findIndex((c, k) => (c.p === q.z ? 'same' : 'other') !== a[k]);
        return bad < 0 ? ok(t('ok.same', { name: low(t, q.z), z: q.z })) : no(t('check.card', { k: LETTERS[bad] }));
      },
      hint: (t) => t('hint.same') },
    { id: 'stable', screen: 'isotope',
      setup: (ctx, i) => i.set({ z: 8, n: 6, lockEl: true, hide: { strip: true } }),
      check: (ctx, i) => {
        const s = i.state(), found = [16, 17, 18].filter(a => s.seen.includes('8-' + a));
        return found.length === 3 ? ok(ctx.t('ok.stable')) : no(ctx.t('check.stable', { n: found.length }));
      } },
    { id: 'common', screen: 'isotope',
      setup: (ctx, i) => {
        const t = ctx.t;
        i.set({ z: 6, hide: { abundance: true } });
        const row = (z, as) => ({ key: 'c' + z, label: t('ask.common', { name: low(t, z) }), choices: [...as.map(a => ({ id: String(a), text: isoName(t, z, a) })), { id: 'equal', text: t('pick.equal') }] });
        i.ask([row(6, [12, 13]), row(3, [6, 7]), row(17, [35, 37])]);
      },
      check: (ctx, i) => {
        const t = ctx.t, a = i.answers();
        if (a.some(x => !x)) return no(t('check.pickAll'));
        const right = ['12', '7', '35'], zs = [6, 3, 17];
        if (a.includes('equal')) return no(t('check.equal'));
        const bad = a.findIndex((x, k) => x !== right[k]);
        return bad < 0 ? ok(t('ok.common')) : no(t('check.common', { name: low(t, zs[bad]) }));
      } },
    { id: 'trace', screen: 'isotope',
      setup: (ctx, i) => { i.set({ z: 6, n: 8, lockEl: true }); i.ask([{ key: 'why', label: ctx.t('ask.why14'), choices: choices(ctx.t, ['made', 'never', 'stable'], 'why14.') }]); },
      check: (ctx, i) => { const c = i.answers()[0]; return !c ? no(ctx.t('check.pick')) : c === 'made' ? ok(ctx.t('ok.trace')) : no(ctx.t('check.trace.' + c)); } },
    { id: 'whole', screen: 'isotope',
      setup: (ctx, i) => { i.set({ z: 6, n: 7, lockEl: true, mode: 'u' }); i.ask([{ key: 'whole', label: ctx.t('ask.whole'), choices: choices(ctx.t, ['count', 'electrons', 'rounded'], 'whole.') }]); },
      check: (ctx, i) => { const c = i.answers()[0]; return !c ? no(ctx.t('check.pick')) : c === 'count' ? ok(ctx.t('ok.whole')) : no(ctx.t('check.whole.' + c)); } },
    { id: 'boron', screen: 'mix',
      setup: (ctx, i) => i.set({ z: 5, lockEl: true, hide: { nature: true, scoop: true } }),
      check: (ctx, i) => {
        const s = i.state();
        if (s.total < 5) return no(ctx.t('check.atLeast', { n: 5 }));
        const d = s.avg - 10.81;
        if (Math.abs(d) <= 0.01) return ok(ctx.t('ok.boron', { a: s.counts[10], b: s.counts[11], avg: s.avg.toFixed(3) }));
        return no(ctx.t(d > 0 ? 'check.tooHeavy' : 'check.tooLight', { avg: s.avg.toFixed(3) }));
      } },
    { id: 'bromine', screen: 'mix',
      setup: (ctx, i) => { i.set({ z: 35, lockEl: true, input: 'sliders', hide: { nature: true, scoop: true } }); i.ask([{ key: 'more', label: ctx.t('ask.more'), choices: [{ id: '79', text: isoName(ctx.t, 35, 79) }, { id: '81', text: isoName(ctx.t, 35, 81) }, { id: 'equal', text: ctx.t('pick.equal') }] }]); },
      check: (ctx, i) => {
        const s = i.state(), t = ctx.t;
        if (s.total < 10) return no(t('check.atLeast', { n: 10 }));
        const d = s.avg - 79.90;
        if (Math.abs(d) > 0.01) return no(t(d > 0 ? 'check.tooHeavy' : 'check.tooLight', { avg: s.avg.toFixed(3) }));
        const c = i.answers()[0];
        if (!c) return no(t('check.pickMore'));
        return c === '79' ? ok(t('ok.bromine', { pct: (100 * s.counts[79] / s.total).toFixed(0) })) : no(t('check.more'));
      } },
    { id: 'chlorine', screen: 'mix',
      setup: (ctx, i) => { i.set({ z: 17, lockEl: true, hide: { avg: true, nature: true, scoop: true, math: true } }); i.ask([{ key: 'avg', label: ctx.t('ask.avg') }]); },
      check: (ctx, i) => {
        const v = M.parseNumber(i.answers()[0]);
        if (v == null) return no(ctx.t('check.number'));
        return Math.abs(v - 35.45) <= 0.01 ? ok(ctx.t('ok.chlorine')) : no(ctx.t(v < 35 || v > 37 ? 'check.range' : 'check.weighted'));
      } },
    { id: 'which', screen: 'mix',
      setup: (ctx, i) => { i.set({ z: 12, lockEl: true, counts: { 24: 8, 25: 1, 26: 1 }, hide: { nature: true, scoop: true } }); i.ask([{ key: 'way', label: ctx.t('ask.way'), choices: choices(ctx.t, ['up', 'same', 'down'], 'way.') }]); },
      check: (ctx, i) => {
        const c = i.answers()[0], s = i.state(), t = ctx.t;
        if (!c) return no(t('check.predict'));
        if (c !== 'up') return no(t('check.way'));
        if (s.counts[24] !== 8 || s.counts[25] !== 1 || s.counts[26] !== 11) return no(t('check.addTen', { n: s.counts[26] || 0 }));
        return ok(t('ok.which', { avg: s.avg.toFixed(3) }));
      } },
    { id: 'neon', screen: 'mix',
      setup: (ctx, i) => i.set({ z: 10, lockEl: true, hide: { nature: true, scoop: true } }),
      check: (ctx, i) => {
        const s = i.state(), t = ctx.t;
        if (s.total !== 20) return no(t('check.twenty', { n: s.total }));
        const c = s.counts;
        return c[20] === 18 && c[21] === 0 && c[22] === 2 ? ok(t('ok.neon')) : no(t('check.neon'));
      } },
    { id: 'scoop', screen: 'mix',
      setup: (ctx, i) => { i.set({ z: 17, lockEl: true, hide: { nature: true } }); i.ask([{ key: 'scoop', label: ctx.t('ask.scoop'), choices: choices(ctx.t, ['10', '1000', 'same'], 'scoopPick.') }]); },
      check: (ctx, i) => {
        const s = i.state(), t = ctx.t;
        if (!s.scoops.includes(10) || !s.scoops.includes(1000)) return no(t('check.scoops'));
        const c = i.answers()[0];
        if (!c) return no(t('check.pick'));
        return c === '1000' ? ok(t('ok.scoop')) : no(t('check.scoop'));
      } },
    { id: 'mystery', screen: 'spectrum', q: null,
      goal(t) { const r = randFor(); this.q = { z: MYSTERY[Math.floor(r() * MYSTERY.length)] }; return t('goal.mystery'); },
      setup(ctx, i) { i.set({ z: this.q.z, lockEl: true, hide: { name: true } }); i.ask([{ key: 'element', label: ctx.t('ask.element'), element: true }]); },
      check(ctx, i) {
        const s = i.answers()[0];
        if (!s) return no(ctx.t('check.element'));
        const v = M.parseElement(s, names(ctx.t));
        return v === this.q.z ? ok(ctx.t('ok.mystery', { name: low(ctx.t, v), avg: M.natureAverage(v).toFixed(3) })) : no(ctx.t(v ? 'check.notIt' : 'check.unknown'));
      },
      hint: (t) => t('hint.mystery') },
    { id: 'peaks', screen: 'spectrum', q: null,
      goal(t) { const r = randFor(); this.q = { z: [3, 5, 12, 17, 29, 35, 47][Math.floor(r() * 7)] }; return t('goal.peaks', { name: low(t, this.q.z) }); },
      setup(ctx, i) { i.set({ z: this.q.z, lockEl: true, hide: { avg: true, math: true } }); i.ask([{ key: 'avg', label: ctx.t('ask.avg') }]); },
      check(ctx, i) {
        const v = M.parseNumber(i.answers()[0]), want = M.natureAverage(this.q.z);
        if (v == null) return no(ctx.t('check.number'));
        return Math.abs(v - want) <= 0.01 ? ok(ctx.t('ok.peaks', { avg: want.toFixed(3), name: nameOf(ctx.t, this.q.z) })) : no(ctx.t('check.peaks'));
      } },
  ];

  Lab.app({
    id: 'isotope-island',
    title: (() => { const l = (typeof BRB !== 'undefined' && BRB.user && BRB.user.lang) || 'en'; return (I18N[l] || I18N[l.split('-')[0]] || {}).title || I18N.en.title; })(),
    strings: I18N,
    about: ABOUT,
    hero,
    screens: [
      { id: 'isotope', icon: '⚛️', mount: mountIsotope },
      { id: 'mix', icon: '🫙', mount: mountMix },
      { id: 'spectrum', icon: '📊', mount: mountSpectrum },
    ],
    levels: LEVELS,
  });
})();
