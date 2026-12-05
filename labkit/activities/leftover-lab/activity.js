// Leftover Lab (labkit/activities/leftover-lab; docs/plans/lab-parity/leftover-lab.md): limiting reactants, products and
// leftovers, first with bike parts, then with molecules.
// Screens:
// - Bike shop: ready builds (a bike, a trike, a wagon) or your own build of up to four kinds of part (0-4 of each, "no
//   build yet" until two kinds are used); the parts you start with (0-10 each); the Before and After boxes lined up by
//   kind with counts; the build as a recipe with an arrow; the part that runs out first, named; have and need bars; guess
//   first; hide the parts, the numbers or the recipe; described in words.
// - Reactions: making water, making ammonia, burning methane and more than thirty other reactions (one product, two
//   products, three reactants, everyday ones); 0-8 molecules of each reactant; the same boxes, bars and guess; the atoms
//   of each element before and after; a note when the reactant that ran out first still has a molecule left.
// - Watch it: the molecules react one reaction at a time or all at once, breaking into atoms and joining into
//   products, the leftovers sliding aside; an atom counter; play, pause and step.
// - Run out: hold one reactant, change the other; the products and leftovers graphed, the turn marked, a table to copy.
// - Scale up: amounts in molecules, moles or grams; molar mass cards; the limiting reactant, the most product in grams,
//   the excess left, an actual yield you weigh and the percent yield.
// Sixteen challenges, most drawn fresh each time they open. The chemistry is labkit/models/reactions.js (Reactions);
// the shell is labkit/core/lab.js (Lab). Everything the pointer does, the side panel does too; each stage takes keys.
/* global Lab, Reactions, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const R = Reactions;
  const ARROW = '→';
  const MINUS = '−';
  const pf = R.pretty;

  // ------------------------------------------------------------------------------------------------ colors
  let palAt = 0, pal = null;
  function colors() {
    const now = performance.now();
    if (pal && now - palAt < 500) return pal;
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    pal = { card: v('--card'), card2: v('--card-2'), line: v('--line'), text: v('--text'), muted: v('--muted'), ok: v('--ok'), bad: v('--bad'), okBg: v('--ok-bg') };
    palAt = now;
    return pal;
  }
  const inkOn = hex => { const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55 ? '#141414' : '#FFFFFF'; };
  const fmt = (x, d = 2) => { const v = Math.round(x * Math.pow(10, d)) / Math.pow(10, d); return String(+v.toFixed(d)); };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  const ease = k => k * k * (3 - 2 * k);

  // ------------------------------------------------------------------------------------------------ molecules
  const shapes = {}, sizes = {};
  const shape = f => shapes[f] || (shapes[f] = R.shapeOf(f));
  const msize = f => sizes[f] || (sizes[f] = R.sizeOf(f));
  function atom(c, el, x, y, r) {
    const E = R.ELEMENTS[el];
    if (!(r > 0.5)) return;
    Lab.draw.sphere(c, x, y, r, E.color, { shadow: false });
    c.save(); c.lineWidth = Math.max(1, r * 0.09); c.strokeStyle = E.edge; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke(); c.restore();
    if (r >= 6.5) Lab.draw.text(c, el, x, y + 0.5, { size: Math.max(8, Math.round(r * (el.length > 1 ? 0.82 : 1.02))), weight: 800, align: 'center', color: inkOn(E.color) });
  }
  function molecule(c, f, x, y, s) { shape(f).forEach(a => atom(c, a.el, x + a.x * s, y + a.y * s, a.r * s)); }

  // ------------------------------------------------------------------------------------------------ bike parts
  const PART_COLOR = { frame: '#D9503F', wheel: '#2B2B2B', seat: '#6B3F1F', handlebar: '#3C7FC9' };
  function wheel(c, x, y, r) {
    c.save();
    c.lineWidth = Math.max(2, r * 0.22); c.strokeStyle = '#2B2B2B'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
    c.lineWidth = Math.max(1, r * 0.06); c.strokeStyle = '#9A9A92';
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85); c.stroke(); }
    c.fillStyle = '#C9C9C0'; c.beginPath(); c.arc(x, y, Math.max(1.5, r * 0.16), 0, Math.PI * 2); c.fill();
    c.restore();
  }
  function tube(c, pts, w, color) {
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = color; c.lineWidth = w;
    c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); c.stroke(); c.restore();
  }
  function seat(c, x, y, s) {
    c.save(); c.fillStyle = PART_COLOR.seat;
    c.beginPath(); c.ellipse(x, y, s * 0.55, s * 0.2, -0.08, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.25)'; c.beginPath(); c.ellipse(x - s * 0.15, y - s * 0.06, s * 0.25, s * 0.06, 0, 0, Math.PI * 2); c.fill(); c.restore();
  }
  function bar(c, x, y, s) {
    tube(c, [[x - s * 0.55, y + s * 0.1], [x - s * 0.3, y - s * 0.15], [x + s * 0.3, y - s * 0.15], [x + s * 0.55, y + s * 0.1]], Math.max(2, s * 0.13), PART_COLOR.handlebar);
    tube(c, [[x - s * 0.62, y + s * 0.15], [x - s * 0.5, y + s * 0.05]], Math.max(3, s * 0.2), '#2B2B2B');
    tube(c, [[x + s * 0.62, y + s * 0.15], [x + s * 0.5, y + s * 0.05]], Math.max(3, s * 0.2), '#2B2B2B');
  }
  function frameShape(c, x, y, s) {
    const w = Math.max(2, s * 0.16);
    tube(c, [[x - s * 0.7, y + s * 0.45], [x - s * 0.1, y + s * 0.45], [x - s * 0.35, y - s * 0.35], [x - s * 0.7, y + s * 0.45]], w, PART_COLOR.frame);
    tube(c, [[x - s * 0.35, y - s * 0.35], [x + s * 0.45, y - s * 0.35], [x - s * 0.1, y + s * 0.45]], w, PART_COLOR.frame);
    tube(c, [[x + s * 0.45, y - s * 0.35], [x + s * 0.7, y + s * 0.45]], w, PART_COLOR.frame);
  }
  /** One part, centred at (x, y), about 2s across. */
  function part(c, k, x, y, s) {
    if (k === 'wheel') wheel(c, x, y, s * 0.9);
    else if (k === 'frame') frameShape(c, x, y, s);
    else if (k === 'seat') { tube(c, [[x, y + s * 0.1], [x, y + s * 0.6]], Math.max(2, s * 0.14), '#8C8C86'); seat(c, x, y, s); }
    else bar(c, x, y, s);
  }
  /** A build from its recipe [frames, wheels, seats, handlebars], centred at (x, y), about 3.4s by 2.6s. A wagon (four
   *  wheels or more, no seat): a bed on wheels with a pull handle; otherwise a bike shape with its wheels (a trike's back
   *  pair side by side), its seat and its handlebar. More than one of a part shows as a little "×n" tag. */
  function build(c, rec, x, y, s) {
    const [f, w, st, h] = rec;
    if (w >= 4 && !st) {
      c.save(); c.fillStyle = PART_COLOR.frame; Lab.draw.rr(c, x - s * 1.35, y - s * 0.55, s * 2.4, s * 0.75, s * 0.15); c.fill(); c.restore();
      [-1.0, 0.6].forEach(dx => wheel(c, x + dx * s, y + s * 0.6, s * 0.5));
      if (h) tube(c, [[x + s * 1.05, y - s * 0.3], [x + s * 1.65, y - s * 1.0]], Math.max(2, s * 0.13), PART_COLOR.handlebar);
    } else {
      const back = x - s * 1.05, front = x + s * 1.05, wy = y + s * 0.55, wr = s * 0.68;
      if (w >= 3) wheel(c, back - s * 0.28, wy - s * 0.08, wr * 0.92);
      if (w >= 1) wheel(c, back, wy, wr);
      if (w >= 2) wheel(c, front, wy, wr);
      if (f) {
        const ww = Math.max(2, s * 0.15);
        tube(c, [[back, wy], [x - s * 0.1, wy], [x - s * 0.35, y - s * 0.45], [back, wy]], ww, PART_COLOR.frame);
        tube(c, [[x - s * 0.35, y - s * 0.45], [x + s * 0.7, y - s * 0.45], [x - s * 0.1, wy]], ww, PART_COLOR.frame);
        tube(c, [[x + s * 0.7, y - s * 0.45], [front, wy]], ww, PART_COLOR.frame);
      }
      if (st) seat(c, x - s * 0.4, y - s * 0.72, s * 0.9);
      if (h) bar(c, x + s * 0.72, y - s * 0.72, s * 0.75);
    }
    const extra = rec.map((n, i) => (n > 1 && !(i === 1 && n <= 4) ? '×' + n : '')).filter(Boolean);
    if (extra.length) Lab.draw.pill(c, x, y - s * 1.2, extra.join(' '), null, { size: Math.max(9, Math.round(s * 0.45)) });
  }

  // ------------------------------------------------------------------------------------------------ boxes of items
  /** An item to draw: { mol: 'H2O' } | { part: 'wheel' } | { build: [1, 2, 1, 1] }; its size in units. */
  const isize = it => (it.mol ? msize(it.mol) : it.part ? { w: 2.2, h: 2.2 } : { w: 3.6, h: 3 });
  function item(c, it, x, y, s) { if (it.mol) molecule(c, it.mol, x, y, s); else if (it.part) part(c, it.part, x, y, s); else build(c, it.build, x, y, s); }
  const LABEL = 34;
  const gweights = groups => groups.map(g => Math.max(2.6, Math.sqrt(Math.max(1, g.n)) * (isize(g.it).w + 0.8)));
  /** The largest scale at which every group fits its column of the rect (the label rows at the bottom). */
  function fitBox(rect, groups) {
    const ws = gweights(groups), sum = ws.reduce((a, b) => a + b, 0) || 1, gh = rect.h - LABEL;
    let s = Infinity;
    groups.forEach((g, i) => {
      if (!g.n) return;
      const gw = rect.w * ws[i] / sum, z = isize(g.it);
      let best = 0;
      for (let cols = 1; cols <= g.n; cols++) best = Math.max(best, Math.min(gw / (cols * (z.w + 0.5)), gh / (Math.ceil(g.n / cols) * (z.h + 0.5))));
      s = Math.min(s, best);
    });
    return s;
  }
  /** The centres of each group's items at a scale, each column's label point and box. */
  function placeBox(rect, groups, s) {
    const ws = gweights(groups), sum = ws.reduce((a, b) => a + b, 0) || 1, gh = rect.h - LABEL;
    let x = rect.x;
    return groups.map((g, i) => {
      const gw = rect.w * ws[i] / sum, z = isize(g.it), cw = (z.w + 0.5) * s, ch = (z.h + 0.5) * s;
      const cols = Math.max(1, Math.min(g.n, Math.floor(gw / cw) || 1)), rows = Math.ceil(g.n / cols), at = [];
      for (let k = 0; k < g.n; k++) {
        const r = Math.floor(k / cols), col = k % cols, inRow = r === rows - 1 ? g.n - cols * (rows - 1) : cols;
        at.push({ x: x + gw / 2 + (col - (inRow - 1) / 2) * cw, y: rect.y + gh / 2 + (r - (rows - 1) / 2) * ch });
      }
      const out = Object.assign({}, g, { at, lx: x + gw / 2, ly: rect.y + rect.h - LABEL, gw });
      x += gw;
      return out;
    });
  }
  function boxFrame(c, r, title, P, dim) {
    Lab.draw.rr(c, r.x, r.y, r.w, r.h, 16);
    c.fillStyle = P.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = dim ? P.line : P.muted; c.stroke();
    Lab.draw.text(c, title, r.x + 12, r.y + 15, { size: 14, weight: 800, color: P.text });
  }
  function labels(c, placed, P) {
    placed.forEach(g => {
      const mw = Math.max(20, g.gw - 2);
      c.save(); c.beginPath(); c.rect(g.lx - mw / 2, g.ly, mw, LABEL); c.clip();
      if (g.num != null) Lab.draw.text(c, String(g.num), g.lx, g.ly + 9, { size: 15, weight: 800, align: 'center', color: g.left ? P.bad : P.text });
      fitText(c, g.name, g.lx, g.ly + (g.num != null ? 25 : 15), mw - 2, 11, { color: P.muted });
      c.restore();
    });
  }
  /** Text shrunk until it fits a width. */
  function fitText(c, s, x, y, maxW, size, opt) {
    let z = size;
    c.save(); c.font = `800 ${z}px ${Lab.FONT}`;
    while (z > 7 && c.measureText(s).width > maxW) { z--; c.font = `800 ${z}px ${Lab.FONT}`; }
    c.restore();
    Lab.draw.text(c, s, x, y, Object.assign({ size: z, weight: 800, align: 'center' }, opt || {}));
  }

  // ------------------------------------------------------------------------------------------------ words
  function words(t) {
    const sub = f => { const k = 'sub.' + f; const s = t(k); return s === k ? pf(f) : s; };
    const partName = (k, n) => t('part.' + k + (n === 1 ? '.one' : '.many'));
    const buildName = (id, n) => t('build.' + id + (n === 1 ? '.one' : '.many'));
    const molWord = (n, f) => t(n === 1 ? 'say.mol1' : 'say.mols', { n, f: pf(f), name: sub(f) });
    const list = xs => (xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' ' + t('say.and') + ' ' + xs[xs.length - 1]);
    function eqText(eq, coeffs) {
      const ts = R.terms(eq), nL = eq.reactants.length;
      const one = i => (coeffs[i] !== 1 ? coeffs[i] + ' ' : '') + pf(ts[i]);
      return ts.slice(0, nL).map((_, i) => one(i)).join(' + ') + ' ' + ARROW + ' ' + ts.slice(nL).map((_, i) => one(i + nL)).join(' + ');
    }
    return { sub, partName, buildName, molWord, list, eqText };
  }

  /** Answer boxes in the side panel for a challenge: { label, key } (a number box that counts once finished: on Enter or
   *  leaving it, never while typing) or { label, key, choices }. -> answers() */
  function asker(ctx) {
    let get = [];
    return {
      ask(fields) {
        const el = ctx.el, pnl = el('section', { class: 'panel ll-ask' }, [el('h3', { text: ctx.t('ask.title') })]);
        const grid = el('div', { class: 'll-askgrid' }); pnl.appendChild(grid);
        get = fields.map(o => {
          if (o.choices) {
            let v = '';
            const wrap = el('div', { class: 'll-field wide', role: 'group', 'aria-label': o.label, 'data-ask': o.key }, [el('span', { text: o.label })]);
            grid.appendChild(wrap);
            ctx.seg(wrap, { label: o.label, value: null, items: o.choices, change: id => { v = id; } });
            return () => v;
          }
          const id = 'a-' + Math.random().toString(36).slice(2, 7);
          let v = '';
          const i = el('input', { id, type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', class: 'll-ans', 'data-ask': o.key });
          i.addEventListener('change', () => { v = i.value.trim(); });
          i.addEventListener('keydown', e => { if (e.key === 'Enter') v = i.value.trim(); });
          grid.appendChild(el('label', { for: id, class: 'll-field' }, [el('span', { text: o.label }), i]));
          return () => v;
        });
        ctx.side.insertBefore(pnl, ctx.side.children[1] || null);
      },
      answers: () => get.map(g => g()),
    };
  }
  const numOf = s => (/^\d+$/.test(String(s).trim()) ? +String(s).trim() : null);
  const decOf = s => { const x = String(s).replace(',', '.').replace(/[^\d.]/g, ''); const v = parseFloat(x); return /\d/.test(s) && Number.isFinite(v) ? v : null; };

  /** A row with − / a number box / +: o = { label, min, max, value, key, change(v) } -> { set(v), get(), input } */
  function stepper(ctx, into, o) {
    const el = ctx.el;
    let v = o.value;
    const input = el('input', { type: 'number', inputmode: 'numeric', min: String(o.min), max: String(o.max), step: '1', value: String(v), class: 'll-num', 'data-k': 'have-' + o.key, 'aria-label': o.label });
    const minus = el('button', { type: 'button', class: 'btn btn-icon', 'data-k': 'minus-' + o.key, 'aria-label': ctx.t('ctl.less', { what: o.label }), text: MINUS });
    const plus = el('button', { type: 'button', class: 'btn btn-icon', 'data-k': 'plus-' + o.key, 'aria-label': ctx.t('ctl.more', { what: o.label }), text: '+' });
    const name = el('span', { class: 'll-sname', text: o.label });
    const row = el('div', { class: 'll-step' }, [name, minus, input, plus]);
    into.appendChild(row);
    let locked = false;
    function show() { input.value = String(v); minus.disabled = locked || v <= o.min; plus.disabled = locked || v >= o.max; input.disabled = locked; }
    function set(nv, quiet) { nv = clamp(Math.round(nv), o.min, o.max); if (nv === v) { show(); return; } v = nv; show(); if (!quiet) o.change(v); }
    minus.onclick = () => set(v - 1); plus.onclick = () => set(v + 1);
    input.addEventListener('change', () => { const n = parseInt(input.value, 10); set(Number.isFinite(n) ? n : v); });
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { const n = parseInt(input.value, 10); set(Number.isFinite(n) ? n : v); } });
    show();
    return { set: (nv) => set(nv, true), get: () => v, input, row, name, lock(on) { locked = on; show(); } };
  }

  // ------------------------------------------------------------------------------------------------ the hero
  function hero(c, w, h, time) {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#1F4E5F'); g.addColorStop(0.55, '#2E8C7A'); g.addColorStop(1, '#E3B23C');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const cx = w > 560 ? w * 0.72 : w * 0.5, cy = h * 0.4, s = Math.max(14, Math.min(30, w / 22));
    const bob = k => Math.sin(time * 1.5 + k) * s * 0.12;
    // two bikes built, a wheel left over
    build(c, [1, 2, 1, 1], cx - s * 2.4, cy + bob(0), s);
    build(c, [1, 2, 1, 1], cx + s * 2.0, cy + bob(1), s);
    wheel(c, cx + s * 5.0, cy + s * 0.6 + bob(2), s * 0.7);
    // and below, 2 H2 + O2 -> 2 H2O, a hydrogen left over
    const y = cy + s * 3.2, m = s * 0.55;
    molecule(c, 'H2', cx - s * 4.2, y + bob(3), m); molecule(c, 'H2', cx - s * 4.2, y + s * 1.2 + bob(4), m);
    molecule(c, 'O2', cx - s * 2.7, y + s * 0.6 + bob(5), m);
    c.save(); c.fillStyle = 'rgba(255,255,255,0.85)'; c.font = `800 ${Math.round(s * 1.1)}px ${Lab.FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(ARROW, cx - s * 1.2, y + s * 0.6); c.restore();
    molecule(c, 'H2O', cx + s * 0.4, y + bob(6), m); molecule(c, 'H2O', cx + s * 0.4, y + s * 1.2 + bob(7), m);
    const shade = c.createLinearGradient(0, h * 0.5, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.4)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
  }

  /** How far down the stage's content starts: under a challenge's goal card. */
  function topFor(ctx, stage) {
    const goalEl = ctx.side.parentElement.querySelector('.stage .goal');
    if (!goalEl || !stage) return 10;
    const gr = goalEl.getBoundingClientRect(), sr = stage.canvas.getBoundingClientRect();
    return Math.max(10, gr.bottom - sr.top + 8);
  }

  const QUICK = ['water', 'ammonia', 'methane'];
  const GROUPS = ['one', 'two', 'three', 'everyday'];
  /** A select of every reaction on the bench, in groups. */
  function reactionSelect(ctx, into, W, ids, value, change) {
    const el = ctx.el;
    const sel = el('select', { class: 'll-select', 'data-k': 'recipe', 'aria-label': ctx.t('panel.more') });
    GROUPS.forEach(g => {
      const og = el('optgroup', { label: ctx.t('group.' + g) });
      R.BENCH[g].filter(id => !ids || ids.includes(id)).forEach(id => { const r = R.benchRecipe(id); og.appendChild(el('option', { value: id, text: W.eqText(r, r.answer) })); });
      if (og.children.length) sel.appendChild(og);
    });
    sel.value = value;
    sel.addEventListener('change', () => change(sel.value));
    into.appendChild(el('label', { class: 'll-field wide' }, [el('span', { text: ctx.t('panel.more') }), sel]));
    return sel;
  }

  // ================================================================================================ Bike shop and Reactions
  function mountBench(mode) {
    return function (ctx) {
      const t = ctx.t, el = ctx.el, W = words(t), bikes = mode === 'bike-shop';
      const MAX = bikes ? 10 : 8, CMAX = 4;
      // the bike shop: a build and the parts you have (PARTS order); the reactions: a reaction and its reactants' molecules
      let buildId = 'bike', own = [0, 0, 0, 0], parts = [3, 5, 3, 3];
      let rid = 'water', have = [5, 3];
      let sel = 0, hideMol = false, hideNum = false, hideEq = false, guessOn = false, revealed = false, guess = null;
      const hide = { after: false, result: false, bars: false, audit: false };
      const lock = { recipe: false, have: false };
      let stg = null, geo = null, typed = '', typedAt = 0, question = null;
      const ask = asker(ctx);
      const side = {};

      // ---------------------------------------------------------------------------------- the state, whatever the mode
      const recipeNow = () => (buildId === 'own' ? own : R.BUILDS[buildId]);
      /** The reactants shown (with their have), the products, and what happened. */
      function now() {
        if (bikes) {
          const rec = recipeNow();
          const shown = buildId === 'own' ? [0, 1, 2, 3] : [0, 1, 2, 3].filter(i => rec[i] > 0);
          const r = R.buildFrom(rec, parts);
          return {
            rec, shown, coeffs: shown.map(i => rec[i]), have: shown.map(i => parts[i]), valid: !!r,
            products: r ? [r.made] : [0], pcoeffs: [1],
            leftovers: shown.map(i => (r ? r.leftovers[i] : parts[i])),
            limiting: r ? shown.map((p, k) => (r.limiting.includes(p) ? k : -1)).filter(k => k >= 0) : [],
            extent: r ? r.extent : 0,
            used: shown.map(i => rec[i] > 0),
          };
        }
        const eq = R.benchRecipe(rid), r = R.react(eq, eq.answer, have);
        return { eq, coeffs: eq.answer.slice(0, eq.reactants.length), pcoeffs: eq.answer.slice(eq.reactants.length), have: have.slice(), valid: true,
          products: r.products, leftovers: r.leftovers, limiting: r.limiting, extent: r.extent, used: have.map(() => true) };
      }
      const rName = (k, n) => (bikes ? W.partName(R.PARTS[now().shown[k]], n) : pf(R.benchRecipe(rid).reactants[k]));
      const rItem = k => (bikes ? { part: R.PARTS[now().shown[k]] } : { mol: R.benchRecipe(rid).reactants[k] });
      const pName = (j, n) => (bikes ? W.buildName(buildId, n) : pf(R.benchRecipe(rid).products[j]));
      const pItem = j => (bikes ? { build: recipeNow() } : { mol: R.benchRecipe(rid).products[j] });
      const afterHidden = () => hide.after || (guessOn && !revealed);

      function eqText() {
        const s = now();
        if (bikes) {
          if (!s.valid) return t('eq.none');
          const ps = s.shown.filter(i => s.rec[i] > 0).map(i => s.rec[i] + ' ' + W.partName(R.PARTS[i], s.rec[i]));
          return ps.join(' + ') + ' ' + ARROW + ' 1 ' + W.buildName(buildId, 1);
        }
        return W.eqText(s.eq, s.eq.answer);
      }

      // ---------------------------------------------------------------------------------- changes
      function changed() { revealed = false; refresh(); }
      function setHave(k, v) {
        if (lock.have) return;
        v = clamp(v, 0, MAX);
        if (bikes) parts[now().shown[k]] = v; else have[k] = v;
        changed();
      }
      function setBuild(id) {
        if (lock.recipe) return;
        buildId = id; sel = 0; rebuildSteppers(); changed();
      }
      function setOwn(i, v) { if (lock.recipe) return; own[i] = clamp(v, 0, CMAX); rebuildSteppers(); changed(); }
      function setReaction(id) {
        if (lock.recipe) return;
        const old = have; rid = id;
        const n = R.benchRecipe(id).reactants.length;
        have = Array.from({ length: n }, (_, i) => (old[i] != null ? old[i] : 3)); sel = 0;
        rebuildSteppers(); changed();
      }

      // ---------------------------------------------------------------------------------- drawing
      function draw(c, w, h) {
        const P = colors();
        c.fillStyle = P.card; c.fillRect(0, 0, w, h);
        if (w < 120 || h < 140) return;
        let top = topFor(ctx, stg);
        const s = now();
        geo = { w, h, top };
        // the recipe as an equation with an arrow
        if (!hideEq) {
          Lab.draw.rr(c, 10, top, w - 20, 40, 14); c.fillStyle = P.card2; c.fill();
          c.lineWidth = 2; c.strokeStyle = P.line; c.stroke();
          fitText(c, eqText(), w / 2, top + 20, w - 40, 18, { color: s.valid ? P.text : P.muted });
          geo.eq = { y: top, h: 40 };
          top += 48;
        }
        // side by side, or (a narrow stage: a phone) one above the other
        const gap = 26, tall = w < 560 && h > w * 0.9;
        const bw = tall ? w - 20 : (w - 20 - gap) / 2, bh = tall ? Math.max(60, (h - top - 10 - gap) / 2) : Math.max(60, h - top - 10);
        const before = { x: 10, y: top, w: bw, h: bh }, after = tall ? { x: 10, y: top + bh + gap, w: bw, h: bh } : { x: 10 + bw + gap, y: top, w: bw, h: bh };
        const inner = r => ({ x: r.x + 6, y: r.y + 30, w: r.w - 12, h: r.h - 34 });
        const bg = s.have.map((n, k) => ({ it: rItem(k), n: hideMol ? 0 : n, num: hideNum ? null : n, name: rName(k, n), k }));
        const ag = [];
        if (!afterHidden()) {
          s.products.forEach((n, j) => ag.push({ it: pItem(j), n: hideMol ? 0 : n, num: hideNum ? null : n, name: pName(j, n), product: true }));
          s.leftovers.forEach((n, k) => ag.push({ it: rItem(k), n: hideMol ? 0 : n, num: hideNum ? null : n, name: t('box.left', { what: rName(k, n) }), left: true, k }));
        }
        const cap = bikes ? 16 : 15;
        const sc = Math.min(cap, fitBox(inner(before), bg), ag.length ? fitBox(inner(after), ag) : Infinity);
        boxFrame(c, before, t('box.before'), P);
        boxFrame(c, after, t('box.after'), P, afterHidden());
        const pb = placeBox(inner(before), bg, sc);
        pb.forEach(g => g.at.forEach(p => item(c, g.it, p.x, p.y, sc)));
        if (sel < pb.length && !lock.have) { const g = pb[sel]; c.save(); c.strokeStyle = '#E3B23C'; c.lineWidth = 3; c.setLineDash([6, 5]); Lab.draw.rr(c, g.lx - g.gw / 2 + 2, before.y + 26, g.gw - 4, before.h - 28, 10); c.stroke(); c.restore(); }
        labels(c, pb, P);
        if (hideMol) Lab.draw.text(c, t(bikes ? 'box.partsHidden' : 'box.molHidden'), before.x + before.w / 2, before.y + before.h / 2 - 10, { size: 13, align: 'center', color: P.muted });
        let pa = [];
        if (afterHidden()) {
          Lab.draw.text(c, '?', after.x + after.w / 2, after.y + after.h / 2, { size: 64, weight: 800, align: 'center', color: P.muted });
        } else if (bikes && !s.valid) {
          Lab.draw.text(c, t('box.noBuild'), after.x + after.w / 2, after.y + after.h / 2, { size: 15, align: 'center', color: P.muted });
        } else {
          pa = placeBox(inner(after), ag, sc);
          pa.forEach(g => g.at.forEach(p => item(c, g.it, p.x, p.y, sc)));
          // the leftovers' columns tinted, so they read apart from what was made
          labels(c, pa, P);
          if (hideMol) Lab.draw.text(c, t(bikes ? 'box.partsHidden' : 'box.molHidden'), after.x + after.w / 2, after.y + after.h / 2 - 10, { size: 13, align: 'center', color: P.muted });
        }
        Lab.draw.text(c, tall ? '↓' : ARROW, tall ? w / 2 : w / 2, tall ? top + bh + gap / 2 : top + bh / 2, { size: 22, weight: 800, align: 'center', color: P.muted });
        geo.before = before; geo.after = after; geo.s = sc;
        geo.groups = pb.map(g => ({ name: g.name, n: g.at.length, lx: g.lx, gw: g.gw }));
        geo.afterGroups = pa.map(g => ({ name: g.name, n: g.at.length }));
      }

      // ---------------------------------------------------------------------------------- the pointer and keys
      function down(x, y) {
        if (!geo || !geo.groups || lock.have) return;
        const b = geo.before;
        if (x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h) return;
        const k = geo.groups.findIndex(g => Math.abs(x - g.lx) <= g.gw / 2);
        if (k >= 0) { sel = k; ctx.announce(rName(k, 2) + ': ' + now().have[k]); }
      }
      function key(e) {
        const n = now().have.length;
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); sel = (sel + (e.key === 'ArrowRight' ? 1 : n - 1)) % n; ctx.announce(rName(sel, 2) + ': ' + now().have[sel]); return; }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setHave(sel, now().have[sel] + (e.key === 'ArrowUp' ? 1 : -1)); ctx.announce(rName(sel, 2) + ': ' + now().have[sel]); return; }
        if (/^\d$/.test(e.key)) {
          e.preventDefault();
          const at = Date.now();
          typed = at - typedAt < 900 && typed.length < 2 ? typed + e.key : e.key; typedAt = at;
          setHave(sel, +typed > MAX ? +e.key : +typed); return;
        }
        const k = e.key.toLowerCase();
        if (k === 'm') { hideMol = !hideMol; side.hideMol.checked = hideMol; refresh(); }
        else if (k === 'n') { hideNum = !hideNum; side.hideNum.checked = hideNum; refresh(); }
        else if (k === 'e') { hideEq = !hideEq; side.hideEq.checked = hideEq; refresh(); }
        else if (k === 'd') say();
      }

      // ---------------------------------------------------------------------------------- in words
      function resultText() {
        const s = now();
        if (bikes && !s.valid) return t('res.noBuild');
        const made = bikes ? t('res.made', { what: s.extent + ' ' + W.buildName(buildId, s.extent) })
          : t('res.made', { what: s.products.map((n, j) => n + ' ' + pf(s.eq.products[j])).join(', ') });
        const lefts = s.leftovers.map((n, k) => (n ? n + ' ' + rName(k, n) : '')).filter(Boolean);
        return made + ' ' + (lefts.length ? t('res.left', { what: W.list(lefts) }) : t('res.noneLeft'));
      }
      function firstText() {
        const s = now();
        if (bikes && !s.valid) return '';
        if (s.have.every(h => !h)) return t('res.empty');
        const names = s.limiting.map(k => rName(k, 2));
        const base = s.limiting.length > 1 ? t('res.firstTie', { what: W.list(names) }) : t('res.first', { what: names[0] });
        // molecules come whole: the reactant that ran out first can still have one left
        const k = s.limiting.find(i => s.leftovers[i] > 0);
        const note = k != null ? ' ' + t(bikes ? 'res.wholeParts' : 'res.whole', { what: rName(k, 2), n: s.leftovers[k], need: s.coeffs[k] }) : '';
        return base + note;
      }
      function describe() {
        const s = now();
        const bef = s.have.map((n, k) => n + ' ' + (bikes ? rName(k, n) : W.sub(R.benchRecipe(rid).reactants[k]))).join(', ');
        const out = [t('say.recipe', { eq: eqText() }), t('say.before', { what: bef })];
        if (!afterHidden()) out.push(resultText(), firstText());
        if (!bikes) out.push(t('say.colors', { list: R.elementsOf(s.eq).map(e => e + ' ' + t('el.' + e) + ' (' + t('color.' + R.ELEMENTS[e].word) + ')').join(', ') }));
        return out.filter(Boolean).join(' ');
      }
      function say() { const d = describe(); side.said.textContent = d; ctx.announce(d); ctx.say(d); }

      // ---------------------------------------------------------------------------------- the side panel
      function build_() {
        const pr = ctx.panel(t(bikes ? 'panel.build' : 'panel.reaction'));
        side.recipePanel = pr;
        if (bikes) {
          side.buildSeg = ctx.seg(pr, { label: t('panel.build'), value: buildId, items: ['bike', 'trike', 'wagon', 'own'].map(id => ({ id, text: t('pick.' + id) })), change: setBuild });
          side.own = el('div', { class: 'll-own' }); pr.appendChild(side.own);
        } else {
          side.quick = ctx.seg(pr, { label: t('panel.reaction'), value: rid, items: QUICK.map(id => ({ id, text: t('quick.' + id) })), change: id => { side.select.value = id; setReaction(id); } });
          side.select = reactionSelect(ctx, pr, W, null, rid, id => { side.quick.set(id); setReaction(id); });
          side.everyday = el('p', { class: 'meta', style: 'margin:0' }); pr.appendChild(side.everyday);
        }
        side.startPanel = ctx.panel(t('panel.start'));
        side.steps = el('div', { class: 'll-steps' }); side.startPanel.appendChild(side.steps);

        side.resPanel = ctx.panel(t('panel.result'));
        side.result = el('p', { class: 'll-out', 'data-k': 'result' }); side.first = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'first' });
        side.resPanel.append(side.result, side.first);

        side.barsPanel = ctx.panel(t('panel.bars'));
        side.barsPanel.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('bars.note') }));
        side.bars = el('div', { class: 'll-bars', 'data-k': 'bars' }); side.barsPanel.appendChild(side.bars);

        if (!bikes) {
          side.auditPanel = ctx.panel(t('panel.audit'));
          side.audit = el('div', { class: 'll-audit', 'data-k': 'audit' }); side.auditPanel.appendChild(side.audit);
        }

        const ps = ctx.panel(t('panel.show'));
        side.hideMol = ctx.check(ps, t(bikes ? 'show.hideParts' : 'show.hideMol'), hideMol, v => { hideMol = v; refresh(); });
        side.hideNum = ctx.check(ps, t('show.hideNum'), hideNum, v => { hideNum = v; refresh(); });
        side.hideEq = ctx.check(ps, t(bikes ? 'show.hideRecipe' : 'show.hideEq'), hideEq, v => { hideEq = v; refresh(); });
        side.guessBox = ctx.check(ps, t(bikes ? 'show.guessBuild' : 'show.guessReact'), guessOn, v => { guessOn = v; revealed = false; buildGuess(); refresh(); });
        side.guessPanel = el('section', { class: 'panel', hidden: true }); ps.after(side.guessPanel);

        const pd = ctx.panel(t('panel.words'));
        const rd = el('div', { class: 'row' }); pd.appendChild(rd);
        side.describe = ctx.button(rd, t('ctl.describe'), say); side.describe.setAttribute('data-k', 'describe');
        side.said = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'said' }); pd.appendChild(side.said);
        pd.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t(bikes ? 'keys.bike' : 'keys.bench') }));
        rebuildSteppers();
      }
      function rebuildSteppers() {
        if (!side.steps) return;
        const s = now();
        side.steps.replaceChildren();
        side.st = s.have.map((n, k) => stepper(ctx, side.steps, { label: bikes ? cap1(rName(k, 2)) : pf(R.benchRecipe(rid).reactants[k]) + ' (' + W.sub(R.benchRecipe(rid).reactants[k]) + ')', min: 0, max: MAX, value: n, key: String(k), change: v => setHave(k, v) }));
        if (bikes) {
          side.own.replaceChildren();
          side.own.hidden = buildId !== 'own';
          if (buildId === 'own') {
            side.own.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('own.note') }));
            side.ownSt = R.PARTS.map((p, i) => stepper(ctx, side.own, { label: cap1(W.partName(p, 2)), min: 0, max: CMAX, value: own[i], key: 'own-' + i, change: v => setOwn(i, v) }));
          }
        }
      }
      const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
      function buildGuess() {
        const gp = side.guessPanel;
        gp.replaceChildren();
        gp.hidden = !guessOn || hide.after;
        if (gp.hidden) { guess = null; return; }
        const s = now();
        gp.appendChild(el('h3', { text: t('guess.title') }));
        const grid = el('div', { class: 'll-askgrid' }); gp.appendChild(grid);
        const field = (label, key) => { const i = el('input', { type: 'text', inputmode: 'numeric', class: 'll-ans', 'data-k': 'guess-' + key, 'aria-label': label }); grid.appendChild(el('label', { class: 'll-field' }, [el('span', { text: label }), i])); return i; };
        guess = { p: s.products.map((_, j) => field(t('guess.made', { what: pName(j, 2) }), 'p' + j)), l: s.leftovers.map((_, k) => field(t('guess.left', { what: rName(k, 2) }), 'l' + k)) };
        const row = el('div', { class: 'row' }); gp.appendChild(row);
        const b = ctx.button(row, t(bikes ? 'guess.build' : 'guess.react'), reveal, 'btn-go'); b.setAttribute('data-k', 'reveal');
        side.guessOut = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'guess-out' }); gp.appendChild(side.guessOut);
      }
      function reveal() {
        if (!guess) return;
        const s = now(), bad = [];
        guess.p.forEach((i, j) => { if (numOf(i.value) !== s.products[j]) bad.push(t('guess.was', { what: pName(j, 2), you: i.value || '?', it: s.products[j] })); });
        guess.l.forEach((i, k) => { if (numOf(i.value) !== s.leftovers[k]) bad.push(t('guess.was', { what: t('box.left', { what: rName(k, 2) }), you: i.value || '?', it: s.leftovers[k] })); });
        revealed = true;
        side.guessOut.textContent = bad.length ? t('guess.some') + ' ' + bad.join(' ') : t('guess.right');
        ctx.announce(side.guessOut.textContent);
        refresh(false);
      }
      function refresh(clearGuess) {
        if (!side.st) return;
        const s = now();
        s.have.forEach((n, k) => { if (side.st[k]) { side.st[k].set(n); side.st[k].lock(lock.have); } });
        if (side.ownSt) side.ownSt.forEach((x, i) => { x.set(own[i]); x.lock(lock.recipe); });
        if (side.buildSeg) side.buildSeg.set(buildId);
        if (side.quick) { side.quick.set(rid); side.select.value = rid; side.select.disabled = lock.recipe; side.quick && side.recipePanel.querySelectorAll('.seg button').forEach(b => { b.disabled = lock.recipe; }); }
        if (bikes) side.recipePanel.querySelectorAll(':scope > .seg button').forEach(b => { b.disabled = lock.recipe; });
        if (side.everyday) { const r = R.benchRecipe(rid); side.everyday.textContent = r.everyday ? t('everyday.' + r.everyday) : ''; side.everyday.hidden = !r.everyday; }
        const hid = afterHidden();
        side.resPanel.hidden = hide.result;
        side.result.textContent = hid ? t('res.hidden') : resultText();
        side.first.textContent = hid ? '' : firstText();
        // have and need: have / need for each reactant, the shortest bar runs out first
        side.barsPanel.hidden = hide.bars;
        side.bars.replaceChildren();
        if (s.valid) {
          const rs = s.have.map((n, k) => n / s.coeffs[k]), top = Math.max(1, ...rs);
          rs.forEach((v, k) => {
            const lim = s.limiting.includes(k) && s.have.some(h => h);
            side.bars.appendChild(el('div', { class: 'll-bar' + (lim ? ' lim' : ''), 'data-bar': String(k) }, [
              el('span', { class: 'll-bname', text: cap1(rName(k, 2)) }),
              el('span', { class: 'll-track' }, [el('i', { style: `width:${(v / top) * 100}%` })]),
              el('span', { class: 'll-bnum', text: t('bars.calc', { have: s.have[k], need: s.coeffs[k], v: fmt(v, 2) }) + (lim ? ' · ' + t('bars.first') : '') }),
            ]));
          });
        }
        if (side.audit) {
          side.auditPanel.hidden = hide.audit;
          const a = R.audit(s.eq, s.eq.answer, s.have);
          side.audit.replaceChildren(el('div', { class: 'll-arow head' }, [el('b', { text: t('audit.el') }), el('b', { text: t('audit.before') }), el('b', { text: t('audit.after') })]),
            ...a.map(r => el('div', { class: 'll-arow', 'data-el': r.el }, [el('span', { text: t('el.' + r.el) + ' (' + r.el + ')' }), el('span', { text: String(r.before) }), el('span', { text: hid ? '?' : String(r.after) })])));
        }
        if (clearGuess !== false && guessOn && !revealed && side.guessOut) side.guessOut.textContent = '';
        stg && stg.canvas.setAttribute('aria-label', t(bikes ? 'bench.bike' : 'bench.react') + ' ' + describe());
      }

      build_();
      stg = ctx.stage({ draw, down, key, label: t(bikes ? 'bench.bike' : 'bench.react') });
      refresh();

      return {
        stop() { stg.stop(); },
        /** A challenge's setup: o = { build, own, parts, reaction, have, lock: { recipe, have }, hide: {...}, hideMol, hideNum } */
        set(o) {
          if (o.q) question = o.q;
          if (o.build) buildId = o.build;
          if (o.own) own = o.own.slice();
          if (o.parts) parts = o.parts.slice();
          if (o.reaction) { rid = o.reaction; have = R.benchRecipe(rid).reactants.map(() => 0); }
          if (o.have) have = o.have.slice();
          Object.assign(lock, o.lock || {}); Object.assign(hide, o.hide || {});
          if (o.hideMol != null) { hideMol = o.hideMol; side.hideMol.checked = hideMol; side.hideMol.disabled = true; }
          if (o.hideNum != null) { hideNum = o.hideNum; side.hideNum.checked = hideNum; side.hideNum.disabled = true; }
          if (hide.after) { guessOn = false; side.guessBox.checked = false; side.guessBox.disabled = true; buildGuess(); }
          sel = 0; rebuildSteppers(); refresh();
        },
        ask: f => ask.ask(f),
        answers: () => ask.answers(),
        now,
        debug: () => {
          const s = now();
          return { mode, buildId, own: own.slice(), parts: parts.slice(), rid, have: s.have, coeffs: s.coeffs, products: s.products, leftovers: s.leftovers, limiting: s.limiting,
            valid: s.valid, extent: s.extent, eq: eqText(), q: question, sel, hideMol, hideNum, hideEq, guessOn, revealed, hide: Object.assign({}, hide), lock: Object.assign({}, lock),
            described: describe(), audit: s.eq ? R.audit(s.eq, s.eq.answer, s.have) : null, geo: geo && { top: geo.top, before: geo.before, after: geo.after, s: geo.s, groups: geo.groups, afterGroups: geo.afterGroups, eq: geo.eq } };
        },
      };
    };
  }

  // ================================================================================================ Watch it
  const DUR = 1.8, SLIDE = 0.9;
  function mountWatch(ctx) {
    const t = ctx.t, el = ctx.el, W = words(t);
    let rid = 'water', have = [5, 3], k = 0, phase = -1, playing = false, single = false, slide = 0, hideCounter = false;
    let stg = null, geo = null, sel = 0, lockAmt = false, question = null;
    const side = {};
    const ask = asker(ctx);
    const eq = () => R.benchRecipe(rid);
    const res = () => { const e = eq(); return R.react(e, e.answer, have); };
    const plan = () => { const e = eq(); return R.steps(e, e.answer); };

    function reset() { k = 0; phase = -1; playing = false; slide = 0; refresh(); }
    function stepOnce() { if (phase >= 0 || k >= res().extent) { if (k >= res().extent && slide === 0) slide = ctx.reduce ? 1 : 0.0001; return; } single = true; begin(); }
    function begin() { if (ctx.reduce) { k++; phase = -1; if (k >= res().extent && !slide) slide = 1; refresh(); return; } phase = 0; }
    function play() {
      if (playing) { playing = false; refresh(); return; }
      if (k >= res().extent && (slide >= 1 || !res().extent)) { k = 0; slide = 0; }
      playing = true; single = false;
      if (ctx.reduce) { k = res().extent; slide = 1; playing = false; refresh(); return; }
      if (phase < 0) begin();
      refresh();
    }

    // the zones, and where each molecule sits in them
    function layoutFor(w, h) {
      const top = topFor(ctx, stg);
      const e = eq(), r = res(), nL = e.reactants.length;
      const gap = 10, zw = (w - 20 - 2 * gap) / 3.2, mid = w - 20 - 2 * zw - 2 * gap;
      const zh = Math.max(80, h - top - 10);
      const L = { x: 10, y: top, w: zw, h: zh }, M = { x: 10 + zw + gap, y: top, w: mid, h: zh }, A = { x: 10 + zw + gap + mid + gap, y: top, w: zw, h: zh };
      const inner = z => ({ x: z.x + 4, y: z.y + 28, w: z.w - 8, h: z.h - 32 });
      const lg = e.reactants.map((f, i) => ({ it: { mol: f }, n: have[i], f }));
      const pg = e.products.map((f, j) => ({ it: { mol: f }, n: r.products[j], f }));
      const leftg = e.reactants.map((f, i) => ({ it: { mol: f }, n: r.leftovers[i], f }));
      const ai = inner(A), ahalf = { x: ai.x, y: ai.y, w: ai.w, h: ai.h * 0.62 }, aleft = { x: ai.x, y: ai.y + ai.h * 0.62, w: ai.w, h: ai.h * 0.38 };
      const s = Math.min(14, fitBox(inner(L), lg), fitBox(ahalf, pg.map(g => Object.assign({}, g, { n: Math.max(1, g.n) }))), fitBox(aleft, leftg.map(g => Object.assign({}, g, { n: Math.max(1, g.n) }))), (M.w / 2.4) / Math.max(...e.reactants.concat(e.products).map(f => msize(f).w + 1)));
      return { top, L, M, A, s, lp: placeBox(inner(L), lg, s), pp: placeBox(ahalf, pg, s), leftp: placeBox(aleft, leftg, s), aleft };
    }
    function draw(c, w, h, dt) {
      const P = colors();
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      if (w < 160 || h < 140) return;
      const e = eq(), r = res(), nL = e.reactants.length;
      // time
      if (phase >= 0) {
        phase += dt / DUR;
        if (phase >= 1) {
          k++; phase = -1;
          if (k >= r.extent) { playing = false; slide = 0.0001; }
          else if (playing && !single) phase = 0;
          refresh();
        }
      } else if (playing && k < r.extent) phase = 0;
      if (slide > 0 && slide < 1) { slide = Math.min(1, slide + dt / SLIDE); if (slide >= 1) refresh(); }
      if (playing && k >= r.extent && phase < 0 && !slide) { playing = false; slide = 0.0001; refresh(); }
      geo = layoutFor(w, h);
      const g = geo, s = g.s;
      boxFrame(c, g.L, t('watch.before'), P); boxFrame(c, g.M, t('watch.spot'), P, true); boxFrame(c, g.A, t('watch.after'), P);
      const mx = g.M.x + g.M.w / 2, my = g.M.y + g.M.h / 2;
      // the reactants still waiting: the last ones of each group go first
      const animating = phase >= 0 ? k : -1;
      const gone = i => e.answer[i] * k + (animating >= 0 ? e.answer[i] : 0);
      const left = slide > 0;
      g.lp.forEach((grp, i) => {
        const stay = have[i] - e.answer[i] * k - (animating >= 0 ? e.answer[i] : 0);
        grp.at.forEach((p, q) => {
          if (q >= Math.max(0, stay)) return;
          if (left && q < r.leftovers[i]) {
            const to = g.leftp[i].at[q], a = ease(Math.min(1, slide));
            molecule(c, grp.f, lerp(p.x, to.x, a), lerp(p.y, to.y, a), s);
          } else molecule(c, grp.f, p.x, p.y, s);
        });
      });
      // the products made
      g.pp.forEach((grp, j) => { for (let q = 0; q < e.answer[nL + j] * k && q < grp.at.length; q++) molecule(c, grp.f, grp.at[q].x, grp.at[q].y, s); });
      // the reaction in the middle: molecules come together, break into atoms, the atoms join into products, which move on
      if (animating >= 0) {
        const pl = plan(), ph = phase;
        const mol = (term, copy) => {
          if (term < nL) { const grp = g.lp[term]; const q = have[term] - e.answer[term] * (k + 1) + copy; return grp.at[q] || { x: mx, y: my }; }
          const j = term - nL, grp = g.pp[j]; return grp.at[e.answer[term] * k + copy] || { x: mx, y: my };
        };
        // the gathering places: reactants in a row above the middle, products in a row below it
        const row = (list, y) => { const tot = list.length; return list.map((x, i) => ({ x: mx + (i - (tot - 1) / 2) * (g.M.w / Math.max(2, tot + 0.5)), y })); };
        const rl = [], plist = [];
        for (let i = 0; i < nL; i++) for (let c2 = 0; c2 < e.answer[i]; c2++) rl.push([i, c2]);
        for (let j = nL; j < e.answer.length; j++) for (let d = 0; d < e.answer[j]; d++) plist.push([j, d]);
        const rpos = row(rl, my - g.M.h * 0.18), ppos = row(plist, my + g.M.h * 0.18);
        const gat = (tm, cp) => (tm < nL ? rpos[rl.findIndex(x => x[0] === tm && x[1] === cp)] : ppos[plist.findIndex(x => x[0] === tm && x[1] === cp)]);
        pl.atoms.forEach(a => {
          const fs = shape(R.terms(e)[a.from.term])[a.from.at], ts = shape(R.terms(e)[a.to.term])[a.to.at];
          const S = mol(a.from.term, a.from.copy), G = gat(a.from.term, a.from.copy), Tg = gat(a.to.term, a.to.copy), T = mol(a.to.term, a.to.copy);
          const p1 = { x: S.x + fs.x * s, y: S.y + fs.y * s }, p2 = { x: G.x + fs.x * s, y: G.y + fs.y * s };
          const ang = Math.atan2(p2.y - my, p2.x - mx) || 0, p3 = { x: p2.x + Math.cos(ang) * s * 1.4, y: p2.y + Math.sin(ang) * s * 1.4 };
          const p4 = { x: Tg.x + ts.x * s, y: Tg.y + ts.y * s }, p5 = { x: T.x + ts.x * s, y: T.y + ts.y * s };
          let x, y;
          const seg = (a0, b0, from, to) => { const q = ease(clamp((ph - from) / (to - from), 0, 1)); return { x: lerp(a0.x, b0.x, q), y: lerp(a0.y, b0.y, q) }; };
          const pts = ph < 0.3 ? seg(p1, p2, 0, 0.3) : ph < 0.45 ? seg(p2, p3, 0.3, 0.45) : ph < 0.75 ? seg(p3, p4, 0.45, 0.75) : seg(p4, p5, 0.75, 1);
          x = pts.x; y = pts.y;
          atom(c, a.el, x, y, fs.r * s);
        });
        if (ph > 0.3 && ph < 0.75) Lab.draw.pill(c, mx, g.M.y + g.M.h - 18, t(ph < 0.45 ? 'watch.break' : 'watch.join'), '#E3B23C', { size: 12 });
      }
      // the leftovers, once they have slid aside
      if (left) {
        Lab.draw.text(c, t('watch.leftovers'), g.aleft.x + 4, g.aleft.y + 2, { size: 12, weight: 800, color: P.bad });
      }
      Lab.draw.text(c, t('watch.count', { k, of: r.extent }), mx, g.M.y + 46, { size: 13, weight: 800, align: 'center', color: P.text });
    }
    /** The atoms of each element on the bench right now: waiting, in the middle, made, left over. */
    function counter() {
      const e = eq(), r = res(), nL = e.reactants.length, out = {};
      const add = (f, n) => { const c = R.parseFormula(f); for (const el2 in c) out[el2] = (out[el2] || 0) + c[el2] * n; };
      e.reactants.forEach((f, i) => add(f, have[i] - e.answer[i] * k - (phase >= 0 ? e.answer[i] : 0)));
      if (phase >= 0) e.reactants.forEach((f, i) => add(f, e.answer[i]));
      e.products.forEach((f, j) => add(f, e.answer[nL + j] * k));
      return R.elementsOf(e).map(x => ({ el: x, n: out[x] || 0 }));
    }
    function key(ev) {
      const n = have.length, kk = ev.key.toLowerCase();
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') { ev.preventDefault(); sel = (sel + (ev.key === 'ArrowRight' ? 1 : n - 1)) % n; ctx.announce(pf(eq().reactants[sel]) + ': ' + have[sel]); }
      else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); setHave(sel, have[sel] + (ev.key === 'ArrowUp' ? 1 : -1)); }
      else if (kk === ' ' || kk === 'p') { ev.preventDefault(); play(); }
      else if (kk === 's') stepOnce();
      else if (kk === 'r') reset();
    }
    function setHave(i, v) { if (lockAmt) return; have[i] = clamp(v, 0, 8); reset(); }
    function setReaction(id) { rid = id; const n = eq().reactants.length; have = Array.from({ length: n }, (_, i) => (have[i] != null ? have[i] : 3)); sel = 0; rebuild(); reset(); }

    function build_() {
      const pr = ctx.panel(t('panel.reaction'));
      side.quick = ctx.seg(pr, { label: t('panel.reaction'), value: rid, items: QUICK.map(id => ({ id, text: t('quick.' + id) })), change: id => { side.select.value = id; setReaction(id); } });
      side.select = reactionSelect(ctx, pr, W, null, rid, id => { side.quick.set(id); setReaction(id); });
      side.eq = el('p', { class: 'll-out', 'data-k': 'eq' }); pr.appendChild(side.eq);
      side.startPanel = ctx.panel(t('panel.start'));
      side.steps = el('div', { class: 'll-steps' }); side.startPanel.appendChild(side.steps);
      const pp = ctx.panel(t('panel.play'));
      const row = el('div', { class: 'row' }); pp.appendChild(row);
      side.play = ctx.button(row, t('ctl.playAll'), play, 'btn-go'); side.play.setAttribute('data-k', 'play');
      side.step = ctx.button(row, t('ctl.step'), stepOnce); side.step.setAttribute('data-k', 'step');
      side.rewind = ctx.button(row, t('ctl.rewind'), reset); side.rewind.setAttribute('data-k', 'rewind');
      side.status = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'status' }); pp.appendChild(side.status);
      side.counterPanel = ctx.panel(t('panel.counter'));
      side.counter = el('div', { class: 'll-audit', 'data-k': 'counter' }); side.counterPanel.appendChild(side.counter);
      side.counterPanel.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('counter.note') }));
      ctx.panel(t('panel.words')).appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.watch') }));
      rebuild();
    }
    function rebuild() {
      side.steps.replaceChildren();
      side.st = have.map((n, i) => stepper(ctx, side.steps, { label: pf(eq().reactants[i]) + ' (' + W.sub(eq().reactants[i]) + ')', min: 0, max: 8, value: n, key: String(i), change: v => setHave(i, v) }));
    }
    let lastStatus = '';
    function refresh() {
      if (!side.st) return;
      const r = res(), e = eq();
      side.st.forEach((x, i) => { x.set(have[i]); x.lock(lockAmt); });
      side.select.disabled = lockAmt; side.quick.set(rid);
      side.eq.textContent = W.eqText(e, e.answer);
      side.play.textContent = t(playing ? 'ctl.pause' : 'ctl.playAll');
      side.play.setAttribute('aria-pressed', String(playing));
      const done = k >= r.extent;
      const st = !r.extent ? t('watch.none') : done ? t('watch.done', { k, what: r.leftovers.map((n, i) => (n ? n + ' ' + pf(e.reactants[i]) : '')).filter(Boolean).join(', ') || t('watch.nothing') }) : t('watch.status', { k, of: r.extent });
      side.status.textContent = st;
      if (st !== lastStatus) { lastStatus = st; ctx.announce(st); }
      side.counterPanel.hidden = hideCounter;
      side.counter.replaceChildren(...counter().map(x => el('div', { class: 'll-arow', 'data-el': x.el }, [el('span', { text: t('el.' + x.el) + ' (' + x.el + ')' }), el('b', { text: String(x.n) })])));
      stg && stg.canvas.setAttribute('aria-label', t('bench.watch') + ' ' + W.eqText(e, e.answer) + '. ' + st);
    }
    build_();
    stg = ctx.stage({ draw, key, label: t('bench.watch') });
    refresh();
    // (the counter is updated as atoms move: a few times a second is enough)
    const tick = setInterval(() => { if (phase >= 0) refresh(); }, 250);
    return {
      stop() { clearInterval(tick); stg.stop(); },
      set(o) { if (o.q) question = o.q; if (o.reaction) { rid = o.reaction; have = o.have.slice(); rebuild(); } if (o.lock) lockAmt = true; if (o.hideCounter) hideCounter = true; reset(); },
      ask: f => ask.ask(f), answers: () => ask.answers(),
      debug: () => ({ q: question, rid, have: have.slice(), k, phase, playing, slide, extent: res().extent, counter: counter(), hideCounter, lock: lockAmt, geo: geo && { top: geo.top, L: geo.L, M: geo.M, A: geo.A, s: geo.s } }),
    };
  }

  // ================================================================================================ Run out
  const RUN = ['water', 'ammonia', 'methane', 'co', 'hcl', 'so3', 'ph3', 'burnethane', 'ethene', 'propane', 'ammoniano'];
  const VMAX = 16;
  function mountRunOut(ctx) {
    const t = ctx.t, el = ctx.el, W = words(t);
    let rid = 'water', hold = 1, holdN = 5, vary = 6, showLeft = true, showTurn = true, lockAll = false, question = null;
    let stg = null, geo = null;
    const side = {}, ask = asker(ctx);
    const eq = () => R.benchRecipe(rid);
    const data = () => { const e = eq(); return R.runOut(e, e.answer, hold, holdN, VMAX); };
    const LINE = ['#2E8C7A', '#7B4FC9'], LEFT = ['#D9503F', '#E3B23C'];

    function draw(c, w, h) {
      const P = colors();
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      if (w < 160 || h < 140) return;
      const top = topFor(ctx, stg), e = eq(), d = data(), nL = 2;
      const box = { x: 50, y: top + 34, w: w - 70, h: Math.max(60, h - top - 34 - 46) };
      const ymax = Math.max(4, ...d.points.map(p => Math.max(...p.products, ...(showLeft ? p.leftovers : [0]))));
      const X = n => box.x + (n / VMAX) * box.w, Y = v => box.y + box.h - (v / ymax) * box.h;
      // the grid
      c.save(); c.strokeStyle = P.line; c.lineWidth = 1;
      const ystep = ymax > 20 ? 5 : ymax > 10 ? 2 : 1;
      for (let v = 0; v <= ymax; v += ystep) { c.beginPath(); c.moveTo(box.x, Y(v)); c.lineTo(box.x + box.w, Y(v)); c.stroke(); Lab.draw.text(c, String(v), box.x - 8, Y(v), { size: 11, align: 'right', color: P.muted }); }
      for (let n = 0; n <= VMAX; n += 2) Lab.draw.text(c, String(n), X(n), box.y + box.h + 12, { size: 11, align: 'center', color: P.muted });
      c.strokeStyle = P.muted; c.lineWidth = 2; c.beginPath(); c.moveTo(box.x, box.y); c.lineTo(box.x, box.y + box.h); c.lineTo(box.x + box.w, box.y + box.h); c.stroke(); c.restore();
      Lab.draw.text(c, t('run.x', { what: pf(e.reactants[d.vary]) }), box.x + box.w / 2, box.y + box.h + 30, { size: 12, weight: 800, align: 'center', color: P.text });
      Lab.draw.text(c, t('run.y'), 10, top + 12, { size: 12, weight: 800, color: P.text });
      // the turn: where the held reactant is used up exactly
      if (showTurn && d.turn <= VMAX) {
        c.save(); c.strokeStyle = P.text; c.setLineDash([5, 5]); c.lineWidth = 2; c.beginPath(); c.moveTo(X(d.turn), box.y); c.lineTo(X(d.turn), box.y + box.h); c.stroke(); c.restore();
        Lab.draw.pill(c, clamp(X(d.turn), box.x + 70, box.x + box.w - 70), box.y - 12, t('run.turn', { n: fmt(d.turn, 1), what: pf(e.reactants[hold]) }), P.text, { size: 11 });
      }
      const line = (vals, color, dash) => {
        c.save(); c.strokeStyle = color; c.fillStyle = color; c.lineWidth = 3; if (dash) c.setLineDash([7, 5]);
        c.beginPath(); vals.forEach((v, n) => (n ? c.lineTo(X(n), Y(v)) : c.moveTo(X(n), Y(v)))); c.stroke();
        c.setLineDash([]); vals.forEach((v, n) => { c.beginPath(); c.arc(X(n), Y(v), 3, 0, Math.PI * 2); c.fill(); }); c.restore();
      };
      e.products.forEach((f, j) => line(d.points.map(p => p.products[j]), LINE[j % 2]));
      if (showLeft) for (let i = 0; i < nL; i++) line(d.points.map(p => p.leftovers[i]), LEFT[i], true);
      // where you are
      c.save(); c.strokeStyle = '#E3B23C'; c.lineWidth = 3; c.beginPath(); c.moveTo(X(vary), box.y); c.lineTo(X(vary), box.y + box.h); c.stroke(); c.restore();
      // the legend, colors named in words too
      const leg = e.products.map((f, j) => [LINE[j % 2], t('run.made', { what: pf(f) }), false]).concat(showLeft ? [0, 1].map(i => [LEFT[i], t('run.leftOf', { what: pf(e.reactants[i]) }), true]) : []);
      let lx = box.x + 6;
      leg.forEach(([col, txt, dash]) => {
        c.save(); c.strokeStyle = col; c.lineWidth = 3; if (dash) c.setLineDash([5, 3]); c.beginPath(); c.moveTo(lx, top + 30); c.lineTo(lx + 16, top + 30); c.stroke(); c.restore();
        c.save(); c.font = `700 11px ${Lab.FONT}`; const tw = c.measureText(txt).width; c.restore();
        Lab.draw.text(c, txt, lx + 20, top + 30, { size: 11, color: P.text }); lx += tw + 34;
      });
      geo = { top, box, ymax };
    }
    function key(ev) {
      if (lockAll && ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') { ev.preventDefault(); setVary(vary + 1); }
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') { ev.preventDefault(); setVary(vary - 1); }
      else if (ev.key.toLowerCase() === 'l') { showLeft = !showLeft; side.left.checked = showLeft; refresh(); }
    }
    function setVary(v) { vary = clamp(v, 0, VMAX); side.vary.set(vary); refresh(); const p = data().points[vary]; ctx.announce(pointText(p)); }
    function pointText(p) {
      const e = eq(), d = data();
      return t('run.point', { n: p.n, what: pf(e.reactants[d.vary]), made: e.products.map((f, j) => p.products[j] + ' ' + pf(f)).join(', '), left: p.leftovers.map((l, i) => l + ' ' + pf(e.reactants[i])).join(', ') });
    }
    function tableText() {
      const e = eq(), d = data();
      const head = [pf(e.reactants[d.vary])].concat(e.products.map(f => t('run.made', { what: pf(f) })), e.reactants.map(f => t('run.leftOf', { what: pf(f) })));
      return [head.join('\t')].concat(d.points.map(p => [p.n].concat(p.products, p.leftovers).join('\t'))).join('\n');
    }
    function build_() {
      const pr = ctx.panel(t('panel.reaction'));
      side.quick = ctx.seg(pr, { label: t('panel.reaction'), value: rid, items: QUICK.map(id => ({ id, text: t('quick.' + id) })), change: id => { side.select.value = id; setReaction(id); } });
      side.select = reactionSelect(ctx, pr, W, RUN, rid, id => { side.quick.set(id); setReaction(id); });
      const ph = ctx.panel(t('panel.hold'));
      side.holdWrap = el('div'); ph.appendChild(side.holdWrap);
      side.holdN = stepper(ctx, ph, { label: t('run.holdN'), min: 1, max: 8, value: holdN, key: 'holdn', change: v => { holdN = v; refresh(); } });
      side.vary = ctx.slider(ph, { label: t('run.vary'), min: 0, max: VMAX, value: vary, change: v => { vary = v; refresh(); } });
      side.vary.input.setAttribute('data-k', 'vary');
      side.now = el('p', { class: 'll-out', 'data-k': 'point' }); ph.appendChild(side.now);
      const ps = ctx.panel(t('panel.show'));
      side.left = ctx.check(ps, t('run.showLeft'), showLeft, v => { showLeft = v; refresh(); });
      side.turnBox = ctx.check(ps, t('run.showTurn'), showTurn, v => { showTurn = v; refresh(); });
      const pt = ctx.panel(t('panel.table'));
      const row = el('div', { class: 'row' }); pt.appendChild(row);
      side.copy = ctx.button(row, t('ctl.copy'), () => {
        const s = tableText();
        try { navigator.clipboard.writeText(s).then(() => ctx.toast(t('copied')), () => ctx.toast(t('copyFail'))); } catch (e) { ctx.toast(t('copyFail')); }
      });
      side.copy.setAttribute('data-k', 'copy');
      side.tableWrap = el('div', { class: 'll-tablewrap' }); pt.appendChild(side.tableWrap);
      ctx.panel(t('panel.words')).appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.run') }));
      buildHold();
    }
    function buildHold() {
      const e = eq();
      side.holdWrap.replaceChildren();
      side.holdSeg = ctx.seg(side.holdWrap, { label: t('panel.hold'), value: String(hold), items: e.reactants.map((f, i) => ({ id: String(i), text: t('run.holdThis', { what: pf(f) }) })), change: v => { hold = +v; refresh(); } });
    }
    function setReaction(id) { rid = id; buildHold(); refresh(); }
    function refresh() {
      if (!side.now) return;
      const e = eq(), d = data();
      side.quick.set(rid); side.select.value = rid;
      [side.select, side.vary.input].forEach(x => { x.disabled = false; });
      side.select.disabled = lockAll; side.holdN.lock(lockAll); side.turnBox.disabled = lockAll;
      side.holdWrap.querySelectorAll('button').forEach(b => { b.disabled = lockAll; });
      side.quick && side.select.parentElement.parentElement.querySelectorAll('.seg button').forEach(b => { b.disabled = lockAll; });
      side.holdN.name.textContent = t('run.holdN') + ' (' + pf(e.reactants[hold]) + ')';
      side.now.textContent = pointText(d.points[vary]);
      const tb = el('table', { class: 'll-table', 'data-k': 'table' });
      const rows = tableText().split('\n');
      rows.forEach((r, i) => { const tr = el('tr', { class: i && d.points[i - 1].n === vary ? 'on' : '' }); r.split('\t').forEach(x => tr.appendChild(el(i ? 'td' : 'th', { text: x }))); tb.appendChild(tr); });
      side.tableWrap.replaceChildren(tb);
      stg && stg.canvas.setAttribute('aria-label', t('bench.run') + ' ' + pointText(d.points[vary]));
    }
    build_();
    stg = ctx.stage({ draw, key, label: t('bench.run') });
    refresh();
    return {
      stop() { stg.stop(); },
      set(o) { if (o.q) question = o.q; if (o.reaction) rid = o.reaction; if (o.hold != null) hold = o.hold; if (o.holdN) holdN = o.holdN; if (o.vary != null) vary = o.vary; if (o.hideTurn) { showTurn = false; side.turnBox.checked = false; } lockAll = !!o.lock; side.holdN.set(holdN); side.vary.set(vary); buildHold(); refresh(); },
      ask: f => ask.ask(f), answers: () => ask.answers(),
      debug: () => ({ q: question, rid, hold, holdN, vary, turn: data().turn, point: data().points[vary], showLeft, showTurn, lock: lockAll, table: tableText(), geo }),
    };
  }

  // ================================================================================================ Scale up
  const SCALE = ['water', 'ammonia', 'methane', 'propane', 'rust', 'co2', 'salt'];
  const UNITS = ['molecules', 'moles', 'grams'];
  const PILE = ['#5FB8F0', '#FF7A59', '#66C792', '#B07FD9', '#FFD23F'];
  function mountScale(ctx) {
    const t = ctx.t, el = ctx.el, W = words(t);
    let rid = 'water', unit = 'grams', amt = [10, 64], actual = 50, lockAll = false, question = null;
    const hide = { limiting: false, products: false, excess: false, yield: false };
    let stg = null, geo = null;
    const side = {}, ask = asker(ctx);
    const eq = () => R.benchRecipe(rid);
    /** What happened, in moles and grams (molecules: whole reactions only, masses in u). */
    function result() {
      const e = eq(), nL = e.reactants.length, ts = R.terms(e);
      if (unit === 'molecules') {
        const r = R.react(e, e.answer, amt.map(a => Math.round(a)));
        return { r, products: r.products, leftovers: r.leftovers, pmass: r.products.map((p, j) => p * R.massOf(ts[nL + j])), lmass: r.leftovers.map((l, i) => l * R.massOf(ts[i])), inMass: amt.map((a, i) => Math.round(a) * R.massOf(ts[i])) };
      }
      if (unit === 'moles') {
        const r = R.reactMoles(e, e.answer, amt);
        return { r, products: r.products, leftovers: r.leftovers, pmass: r.products.map((p, j) => p * R.massOf(ts[nL + j])), lmass: r.leftovers.map((l, i) => l * R.massOf(ts[i])), inMass: amt.map((a, i) => a * R.massOf(ts[i])) };
      }
      const r = R.reactGrams(e, e.answer, amt);
      return { r, products: r.products, leftovers: r.leftovers, pmass: r.productGrams, lmass: r.leftoverGrams, inMass: amt.slice() };
    }
    const massUnit = () => (unit === 'molecules' ? 'u' : 'g');
    function draw(c, w, h) {
      const P = colors();
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      if (w < 160 || h < 140) return;
      const top = topFor(ctx, stg), e = eq(), res = result(), nL = e.reactants.length;
      const total = res.inMass.reduce((a, b) => a + b, 0), after = res.pmass.reduce((a, b) => a + b, 0) + res.lmass.reduce((a, b) => a + b, 0);
      Lab.draw.text(c, W.eqText(e, e.answer), w / 2, top + 14, { size: 17, weight: 800, align: 'center', color: P.text });
      const baseY = h - 46, maxH = Math.max(40, baseY - top - 70), bw = Math.min(120, w * 0.25);
      const cols = [{ x: w * 0.3, title: t('scale.before'), parts: res.inMass.map((m, i) => ({ m, f: e.reactants[i], left: false })) },
        { x: w * 0.7, title: t('scale.after'), parts: res.pmass.map((m, j) => ({ m, f: e.products[j] })).concat(res.lmass.map((m, i) => ({ m, f: e.reactants[i], left: true }))) }];
      const scaleH = total > 0 ? maxH / total : 0;
      cols.forEach((col, ci) => {
        let y = baseY;
        col.parts.forEach(p => {
          if (!(p.m > 1e-9)) return;
          const hh = p.m * scaleH, colr = PILE[R.terms(e).indexOf(p.f) % PILE.length];
          const hideIt = ci === 1 && (p.left ? hide.excess : hide.products);
          Lab.draw.rr(c, col.x - bw / 2, y - hh, bw, hh, 6); c.fillStyle = hideIt ? P.line : colr; c.fill(); c.lineWidth = 2; c.strokeStyle = p.left ? P.bad : P.text; c.stroke();
          if (hh > 16) Lab.draw.pill(c, col.x, y - hh / 2, pf(p.f) + (p.left ? ' ' + t('scale.leftTag') : '') + ': ' + (hideIt ? '?' : fmt(p.m, 1) + ' ' + massUnit()), null, { size: 11 });
          y -= hh;
        });
        Lab.draw.text(c, col.title, col.x, top + 44, { size: 14, weight: 800, align: 'center', color: P.text });
        // a scale pan under each pile
        c.save(); c.fillStyle = P.muted; Lab.draw.rr(c, col.x - bw / 2 - 12, baseY + 2, bw + 24, 8, 4); c.fill(); c.fillRect(col.x - 4, baseY + 10, 8, 14); c.restore();
        const m = ci ? after : total, hideTot = ci === 1 && (hide.products || hide.excess);
        Lab.draw.text(c, hideTot ? '?' : fmt(m, 2) + ' ' + massUnit(), col.x, baseY + 30, { size: 13, weight: 800, align: 'center', color: P.text });
      });
      Lab.draw.text(c, ARROW, w / 2, baseY - maxH / 2, { size: 26, weight: 800, align: 'center', color: P.muted });
      geo = { top, total, after };
    }
    function build_() {
      const pr = ctx.panel(t('panel.reaction'));
      side.quick = ctx.seg(pr, { label: t('panel.reaction'), value: rid, items: QUICK.map(id => ({ id, text: t('quick.' + id) })), change: id => { side.select.value = id; setReaction(id); } });
      side.select = reactionSelect(ctx, pr, W, SCALE, rid, id => { side.quick.set(id); setReaction(id); });
      const pu = ctx.panel(t('panel.unit'));
      side.unit = ctx.seg(pu, { label: t('panel.unit'), value: unit, items: UNITS.map(id => ({ id, text: t('unit.' + id) })), change: v => { unit = v; if (unit === 'molecules') amt = amt.map(a => Math.max(0, Math.round(a))); rebuild(); refresh(); } });
      side.unitNote = el('p', { class: 'meta', style: 'margin:0', 'data-k': 'unit-note' }); pu.appendChild(side.unitNote);
      side.amtPanel = ctx.panel(t('panel.amounts'));
      side.amts = el('div', { class: 'll-askgrid' }); side.amtPanel.appendChild(side.amts);
      side.resPanel = ctx.panel(t('panel.result'));
      side.res = el('div', { class: 'll-res', 'data-k': 'scale-result' }); side.resPanel.appendChild(side.res);
      side.yieldPanel = ctx.panel(t('panel.yield'));
      const yid = 'y-' + Math.random().toString(36).slice(2, 7);
      side.actual = el('input', { id: yid, type: 'text', inputmode: 'decimal', class: 'll-ans', 'data-k': 'actual', value: String(actual) });
      side.actual.addEventListener('change', () => { const v = decOf(side.actual.value); if (v != null) actual = v; refresh(); });
      side.yieldPanel.appendChild(el('label', { for: yid, class: 'll-field' }, [el('span', { 'data-k': 'actual-label', text: t('yield.actual') }), side.actual]));
      side.yield = el('p', { class: 'll-out', 'data-k': 'yield' }); side.yieldPanel.appendChild(side.yield);
      side.cardsPanel = ctx.panel(t('panel.cards'));
      side.cards = el('div', { class: 'll-cards', 'data-k': 'cards' }); side.cardsPanel.appendChild(side.cards);
      rebuild();
    }
    function rebuild() {
      const e = eq();
      side.amts.replaceChildren();
      side.amtIn = e.reactants.map((f, i) => {
        const id = 'm-' + Math.random().toString(36).slice(2, 7);
        const input = el('input', { id, type: 'text', inputmode: 'decimal', class: 'll-ans', 'data-k': 'amt-' + i, value: fmt(amt[i], 3) });
        const commit = () => { const v = decOf(input.value); if (v != null && !lockAll) { amt[i] = unit === 'molecules' ? Math.round(v) : v; } input.value = fmt(amt[i], 3); refresh(); };
        input.addEventListener('change', commit);
        input.addEventListener('keydown', ev => { if (ev.key === 'Enter') commit(); });
        side.amts.appendChild(el('label', { for: id, class: 'll-field' }, [el('span', { text: pf(f) + ' (' + t('unit.' + unit + '.short') + ')' }), input]));
        return input;
      });
      side.cards.replaceChildren(...R.terms(e).map(f => {
        const c = R.parseFormula(f), parts = Object.keys(c).map(x => (c[x] > 1 ? c[x] + ' × ' : '') + R.ELEMENTS[x].w);
        return el('div', { class: 'll-card', 'data-card': f }, [el('b', { text: pf(f) + ' · ' + W.sub(f) }), el('span', { text: parts.join(' + ') + ' = ' + fmt(R.massOf(f), 3) + ' g/mol' })]);
      }));
    }
    function setReaction(id) { rid = id; const n = eq().reactants.length; amt = Array.from({ length: n }, (_, i) => (amt[i] != null ? amt[i] : 10)); rebuild(); refresh(); }
    function refresh() {
      if (!side.res) return;
      const e = eq(), res = result(), nL = e.reactants.length, u = t(unit === 'molecules' ? 'unit.molecules.short' : 'unit.moles.short');
      side.quick.set(rid); side.select.value = rid; side.unit.set(unit);
      side.select.disabled = lockAll; side.amtIn.forEach(i => { i.disabled = lockAll; });
      side.recipeBtns = side.select.parentElement.parentElement.querySelectorAll('.seg button'); side.recipeBtns.forEach(b => { b.disabled = lockAll; });
      side.unitNote.textContent = t('unit.' + unit + '.note');
      const lim = res.r.limiting.map(i => pf(e.reactants[i])).join(' ' + t('say.and') + ' ');
      const rows = [];
      rows.push(['limiting', hide.limiting ? t('scale.hidden') : t('scale.limiting', { what: lim || '-' })]);
      e.products.forEach((f, j) => rows.push(['product-' + j, hide.products ? t('scale.hidden') : t('scale.made', { what: pf(f), n: fmt(res.products[j], 3), u, g: fmt(res.pmass[j], 2), mu: massUnit() })]));
      e.reactants.forEach((f, i) => rows.push(['left-' + i, hide.excess ? t('scale.hidden') : t('scale.left', { what: pf(f), n: fmt(res.leftovers[i], 3), u, g: fmt(res.lmass[i], 2), mu: massUnit() })]));
      const tin = res.inMass.reduce((a, b) => a + b, 0), tout = res.pmass.reduce((a, b) => a + b, 0) + res.lmass.reduce((a, b) => a + b, 0);
      rows.push(['mass', hide.products || hide.excess ? t('scale.hidden') : t('scale.mass', { a: fmt(tin, 2), b: fmt(tout, 2), mu: massUnit() })]);
      side.res.replaceChildren(...rows.map(([k, s]) => el('p', { 'data-r': k, text: s })));
      // the yield: the first product
      const theo = res.pmass[0];
      side.yieldPanel.hidden = unit === 'molecules';
      side.yieldPanel.querySelector('[data-k="actual-label"]').textContent = t('yield.actual', { what: pf(e.products[0]) });
      side.yield.textContent = hide.yield ? t('scale.hidden') : t('yield.out', { theo: fmt(theo, 2), what: pf(e.products[0]), a: fmt(actual, 2), p: fmt(R.percentYield(actual, theo), 1) }) + (actual > theo + 1e-9 ? ' ' + t('yield.over') : '');
      stg && stg.canvas.setAttribute('aria-label', t('bench.scale') + ' ' + rows.map(r => r[1]).join(' '));
    }
    build_();
    stg = ctx.stage({ draw, label: t('bench.scale') });
    refresh();
    return {
      stop() { stg.stop(); },
      set(o) { if (o.q) question = o.q; if (o.reaction) rid = o.reaction; if (o.unit) unit = o.unit; if (o.amounts) amt = o.amounts.slice(); if (o.actual != null) actual = o.actual; Object.assign(hide, o.hide || {}); lockAll = !!o.lock; if (o.lockYield) side.actual.disabled = true; rebuild(); refresh(); },
      ask: f => ask.ask(f), answers: () => ask.answers(),
      result,
      debug: () => { const r = result(); return { q: question, rid, unit, amt: amt.slice(), actual, lock: lockAll, hide: Object.assign({}, hide), limiting: r.r.limiting, products: r.products, leftovers: r.leftovers, pmass: r.pmass, lmass: r.lmass, inMass: r.inMass, geo }; },
    };
  }

  // ================================================================================================ challenges
  /** A seed for a question drawn when the challenge opens. */
  const seedNow = () => 1 + Math.floor(Math.random() * 2147483646);
  const near = (v, want, tol) => v != null && Math.abs(v - want) <= Math.max(tol || 0.01 * Math.abs(want), 0.05);

  /** Asks for the After (each product and each leftover) on a bench; -> the check. */
  function askAfter(ctx, i, bikes) {
    const s = i.now(), t = ctx.t, W = words(t);
    const pn = j => (bikes ? W.buildName(i.debug().buildId, 2) : pf(i.debug().rid && R.benchRecipe(i.debug().rid).products[j]));
    const rn = k => (bikes ? W.partName(R.PARTS[s.shown[k]], 2) : pf(R.benchRecipe(i.debug().rid).reactants[k]));
    i.ask(s.products.map((_, j) => ({ label: t('ask.made', { what: pn(j) }), key: 'p' + j })).concat(s.leftovers.map((_, k) => ({ label: t('ask.left', { what: rn(k) }), key: 'l' + k }))));
  }
  function checkAfter(ctx, i) {
    const s = i.now(), a = i.answers().map(numOf), t = ctx.t, np = s.products.length;
    if (a.some(x => x == null)) return { ok: false, text: t('check.fillAll') };
    for (let j = 0; j < np; j++) if (a[j] !== s.products[j]) return { ok: false, text: t(a[j] > s.products[j] ? 'check.tooMany' : 'check.tooFew') };
    for (let k = 0; k < s.leftovers.length; k++) if (a[np + k] !== s.leftovers[k]) return { ok: false, text: t('check.leftovers') };
    return null;
  }

  function afterLevel(id, screen, pick) {
    // pick(rand) -> { reaction, have } or { build, parts }; asks for the After with it hidden
    const L = { id, screen, q: null };
    L.goal = t => { L.q = pick(R.rng(seedNow())); return t('goal.' + id, L.q.words || {}); };
    L.setup = (ctx, i) => { i.set(Object.assign({ lock: { recipe: true, have: true }, hide: { after: true, result: true, bars: true, audit: true } }, L.q.set)); askAfter(ctx, i, screen === 'bike-shop'); };
    L.check = (ctx, i) => checkAfter(ctx, i) || { ok: true, text: ctx.t('ok.after') + ' ' + ctx.t('ok.' + id) };
    return L;
  }
  const pickOf = (rand, list) => list[Math.floor(rand() * list.length)];
  const LEVELS = [
    // 1. Count the builds: parts given, how many bikes and what is left?
    (function () {
      const L = afterLevel('bikeCount', 'bike-shop', rand => {
        const parts = [2 + Math.floor(rand() * 4), 4 + Math.floor(rand() * 6), 2 + Math.floor(rand() * 5), 2 + Math.floor(rand() * 5)];
        return { set: { build: 'bike', parts }, words: { f: parts[0], w: parts[1], s: parts[2], h: parts[3] } };
      });
      return L;
    })(),
    // 2. Seats run out first, for a trike
    { id: 'seatsFirst', screen: 'bike-shop',
      setup: (ctx, i) => i.set({ build: 'trike', parts: [5, 5, 5, 5], lock: { recipe: true }, hide: { result: true } }),
      check: (ctx, i) => {
        const s = i.now(), seat = s.shown.indexOf(2);
        if (!s.extent) return { ok: false, text: ctx.t('check.buildOne') };
        if (s.limiting.length !== 1 || s.limiting[0] !== seat) return { ok: false, text: ctx.t('check.seatsFirst') };
        return { ok: true, text: ctx.t('ok.seatsFirst', { n: s.extent }) };
      } },
    // 3. Your own build that uses 8 wheels and 4 frames with nothing over
    { id: 'design', screen: 'bike-shop',
      setup: (ctx, i) => i.set({ build: 'own', own: [0, 0, 0, 0], parts: [4, 8, 0, 0], lock: { have: true } }),
      check: (ctx, i) => {
        const s = i.now();
        if (!s.valid) return { ok: false, text: ctx.t('check.twoKinds') };
        if (!s.extent) return { ok: false, text: ctx.t('check.noneMade') };
        if (s.leftovers.some(l => l)) return { ok: false, text: ctx.t('check.design') };
        return { ok: true, text: ctx.t('ok.design', { n: s.extent }) };
      } },
    // 4. Making water: products and leftovers
    afterLevel('waterCount', 'reactions', rand => {
      const have = [2 + Math.floor(rand() * 7), 1 + Math.floor(rand() * 6)];
      if (have[0] === 2 * have[1]) have[0] = Math.min(8, have[0] + 1);
      return { set: { reaction: 'water', have }, words: { h: have[0], o: have[1] } };
    }),
    // 5. The one there is more of runs out first
    { id: 'notSmallest', screen: 'reactions',
      setup: (ctx, i) => i.set({ reaction: 'ammonia', have: [1, 1], lock: { recipe: true } }),
      check: (ctx, i) => {
        const s = i.now();
        if (!s.extent) return { ok: false, text: ctx.t('check.noneMade') };
        if (!(s.have[1] > s.have[0])) return { ok: false, text: ctx.t('check.moreH2') };
        if (s.limiting.length !== 1 || s.limiting[0] !== 1) return { ok: false, text: ctx.t('check.h2First') };
        return { ok: true, text: ctx.t('ok.notSmallest', { n: s.have[0], h: s.have[1] }) };
      } },
    // 6. Nothing made, though there is some of each
    (function () {
      const L = { id: 'nothing', screen: 'reactions', q: null };
      L.goal = t => { L.q = pickOf(R.rng(seedNow()), ['water', 'methane', 'ammonia', 'co', 'burnethane', 'ph3']); const e = R.benchRecipe(L.q); return t('goal.nothing', { eq: words(t).eqText(e, e.answer) }); };
      L.setup = (ctx, i) => i.set({ reaction: L.q, have: R.benchRecipe(L.q).reactants.map(() => 0), lock: { recipe: true } });
      L.check = (ctx, i) => {
        const s = i.now();
        if (s.have.some(h => !h)) return { ok: false, text: ctx.t('check.someOfEach') };
        if (s.extent) return { ok: false, text: ctx.t('check.somethingMade') };
        return { ok: true, text: ctx.t('ok.nothing') };
      };
      return L;
    })(),
    // 7. Work backward from the After to the Before
    (function () {
      const L = { id: 'backward', screen: 'reactions', q: null };
      L.goal = t => {
        const rand = R.rng(seedNow());
        for (;;) {
          const id = pickOf(rand, ['methane', 'water', 'ammonia', 'co', 'ethene', 'no2', 'hcl']), e = R.benchRecipe(id), nL = e.reactants.length;
          const runs = 1 + Math.floor(rand() * 3), extra = Math.floor(rand() * 4), who = Math.floor(rand() * nL);
          const left = e.reactants.map((_, k) => (k === who ? extra : 0));
          const prods = e.products.map((_, j) => e.answer[nL + j] * runs);
          const have = R.startsFrom(e, e.answer, prods, left);
          if (!have || have.some(h => h > 8)) continue;
          L.q = { id, prods, left, have };
          const W = words(t);
          const after = e.products.map((f, j) => prods[j] + ' ' + pf(f)).concat(left.map((l, k) => t('goal.leftOf', { n: l, what: pf(e.reactants[k]) })));
          return t('goal.backward', { eq: W.eqText(e, e.answer), after: after.join(', ') });
        }
      };
      L.setup = (ctx, i) => i.set({ q: L.q, reaction: L.q.id, have: L.q.have.map(() => 0), lock: { recipe: true }, hide: { after: true, result: true, audit: true } });
      L.check = (ctx, i) => {
        const s = i.now();
        const same = s.products.every((p, j) => p === L.q.prods[j]) && s.leftovers.every((l, k) => l === L.q.left[k]);
        if (!same) return { ok: false, text: ctx.t('check.backward') };
        return { ok: true, text: ctx.t('ok.backward', { have: s.have.map((h, k) => h + ' ' + pf(R.benchRecipe(L.q.id).reactants[k])).join(', ') }) };
      };
      return L;
    })(),
    // 8. Two products
    afterLevel('twoProducts', 'reactions', rand => {
      const id = pickOf(rand, R.BENCH.two), e = R.benchRecipe(id);
      const have = R.amounts({ eq: e, coeffs: e.answer, max: 8, seed: Math.floor(rand() * 1e9) + 1, made: true });
      return { set: { reaction: id, have }, words: { eq: e.reactants.map((f, k) => have[k] + ' ' + pf(f)).join(' + ') } };
    }),
    // 9. Numbers hidden: count the molecules
    afterLevel('countPictures', 'reactions', rand => {
      const id = pickOf(rand, R.BENCH.one.slice(0, 10)), e = R.benchRecipe(id);
      const have = R.amounts({ eq: e, coeffs: e.answer, max: 7, seed: Math.floor(rand() * 1e9) + 1, made: true });
      return { set: { reaction: id, have, hideNum: true, hideMol: false } };
    }),
    // 10. Molecules hidden: the numbers only
    afterLevel('numbersOnly', 'reactions', rand => {
      const id = pickOf(rand, R.BENCH.one.concat(R.BENCH.two)), e = R.benchRecipe(id);
      const have = R.amounts({ eq: e, coeffs: e.answer, max: 8, seed: Math.floor(rand() * 1e9) + 1, made: true });
      return { set: { reaction: id, have, hideMol: true, hideNum: false } };
    }),
    // 11. Three reactants
    afterLevel('threeReactants', 'reactions', rand => {
      const id = pickOf(rand, ['acidrain', 'nitricacid', 'caves']), e = R.benchRecipe(id);
      const have = R.amounts({ eq: e, coeffs: e.answer, max: 8, seed: Math.floor(rand() * 1e9) + 1, made: true });
      return { set: { reaction: id, have } };
    }),
    // 12. Count the atoms after the reaction (Watch it)
    (function () {
      const L = { id: 'countAtoms', screen: 'watch-it', q: null };
      L.goal = t => {
        const rand = R.rng(seedNow());
        const id = pickOf(rand, ['methane', 'water', 'ammonia', 'ethene', 'co']), e = R.benchRecipe(id);
        const have = R.amounts({ eq: e, coeffs: e.answer, max: 6, seed: Math.floor(rand() * 1e9) + 1, made: true });
        const els = R.elementsOf(e), el = els[Math.floor(rand() * els.length)];
        const n = e.reactants.reduce((a, f, i) => a + ((R.parseFormula(f)[el] || 0) * have[i]), 0);
        L.q = { id, have, el, n };
        return t('goal.countAtoms', { start: e.reactants.map((f, i) => have[i] + ' ' + pf(f)).join(' + '), el: t('el.' + el) });
      };
      L.setup = (ctx, i) => { i.set({ q: L.q, reaction: L.q.id, have: L.q.have, lock: true, hideCounter: true }); i.ask([{ label: ctx.t('ask.atoms', { el: ctx.t('el.' + L.q.el) }), key: 'atoms' }]); };
      L.check = (ctx, i) => {
        const a = numOf(i.answers()[0] || '');
        if (a == null) return { ok: false, text: ctx.t('check.fillAll') };
        if (a !== L.q.n) return { ok: false, text: ctx.t('check.atoms') };
        return { ok: true, text: ctx.t('ok.countAtoms', { n: L.q.n, el: ctx.t('el.' + L.q.el) }) };
      };
      return L;
    })(),
    // 13. Where it turns (Run out)
    (function () {
      const L = { id: 'turn', screen: 'run-out', q: null };
      L.goal = t => { const n = 2 + Math.floor(R.rng(seedNow())() * 5); L.q = { n }; return t('goal.turn', { n }); };
      L.setup = (ctx, i) => i.set({ q: L.q, reaction: 'water', hold: 1, holdN: L.q.n, vary: 0, hideTurn: true, lock: true });
      L.check = (ctx, i) => {
        const d = i.debug();
        if (d.vary !== 2 * L.q.n) return { ok: false, text: ctx.t(d.vary < 2 * L.q.n ? 'check.turnLow' : 'check.turnHigh') };
        return { ok: true, text: ctx.t('ok.turn', { h: d.vary, n: L.q.n }) };
      };
      return L;
    })(),
    // 14. Grams to grams (Scale up): 16 g CH4 and 48 g O2
    { id: 'grams', screen: 'scale-up',
      setup: (ctx, i) => { i.set({ reaction: 'methane', unit: 'grams', amounts: [16, 48], lock: true, hide: { limiting: true, products: true, excess: true, yield: true } });
        i.ask([{ label: ctx.t('ask.limiting'), key: 'lim', choices: [{ id: '0', text: pf('CH4') }, { id: '1', text: pf('O2') }] }, { label: ctx.t('ask.gramsOf', { what: pf('H2O') }), key: 'g' }]); },
      check: (ctx, i) => {
        const [lim, g] = i.answers(), r = i.result(), v = decOf(g || '');
        if (!lim || v == null) return { ok: false, text: ctx.t('check.fillAll') };
        if (+lim !== r.r.limiting[0]) return { ok: false, text: ctx.t('check.limiting') };
        if (!near(v, r.pmass[1], 0.3)) return { ok: false, text: ctx.t('check.grams') };
        return { ok: true, text: ctx.t('ok.grams', { g: fmt(r.pmass[1], 1) }) };
      } },
    // 15. Percent yield (Scale up)
    (function () {
      const L = { id: 'yield', screen: 'scale-up', q: null };
      L.goal = t => {
        const rand = R.rng(seedNow());
        const h = 4 + Math.floor(rand() * 7), o = 16 + 8 * Math.floor(rand() * 6);
        const r = R.reactGrams(R.recipe('water'), [2, 1, 2], [h, o]), theo = r.productGrams[0];
        const pct = 60 + Math.floor(rand() * 35);
        L.q = { h, o, actual: Math.round(theo * pct) / 100, theo };
        return t('goal.yield', { h, o, a: fmt(L.q.actual, 2) });
      };
      L.setup = (ctx, i) => { i.set({ q: L.q, reaction: 'water', unit: 'grams', amounts: [L.q.h, L.q.o], actual: L.q.actual, lock: true, lockYield: true, hide: { products: true, yield: true } }); i.ask([{ label: ctx.t('ask.percent'), key: 'pct' }]); };
      L.check = (ctx, i) => {
        const v = decOf(i.answers()[0] || ''), want = R.percentYield(L.q.actual, L.q.theo);
        if (v == null) return { ok: false, text: ctx.t('check.fillAll') };
        if (!near(v, want, 1)) return { ok: false, text: ctx.t('check.percent') };
        return { ok: true, text: ctx.t('ok.yield', { theo: fmt(L.q.theo, 2), p: fmt(want, 1) }) };
      };
      return L;
    })(),
    // 16. Excess left in grams (Scale up): 10.0 g H2 + 64.0 g O2
    { id: 'excess', screen: 'scale-up',
      setup: (ctx, i) => { i.set({ reaction: 'water', unit: 'grams', amounts: [10, 64], lock: true, hide: { excess: true, yield: true } }); i.ask([{ label: ctx.t('ask.excess', { what: pf('H2') }), key: 'x' }]); },
      check: (ctx, i) => {
        const v = decOf(i.answers()[0] || ''), r = i.result();
        if (v == null) return { ok: false, text: ctx.t('check.fillAll') };
        if (!near(v, r.lmass[0], 0.1)) return { ok: false, text: ctx.t('check.excess') };
        return { ok: true, text: ctx.t('ok.excess', { g: fmt(r.lmass[0], 2) }) };
      } },
    // 17. Molecules or moles: the same numbers, a leftover that vanishes
    { id: 'molesOrMolecules', screen: 'scale-up',
      setup: (ctx, i) => { i.set({ reaction: 'water', unit: 'molecules', amounts: [5, 3], lock: true, hide: { excess: true, products: true } }); i.ask([{ label: ctx.t('ask.leftMolecules'), key: 'a' }, { label: ctx.t('ask.leftMoles'), key: 'b' }]); },
      check: (ctx, i) => {
        const [a, b] = i.answers().map(decOf);
        if (a == null || b == null) return { ok: false, text: ctx.t('check.fillAll') };
        if (a !== 1) return { ok: false, text: ctx.t('check.molecules') };
        if (b !== 0) return { ok: false, text: ctx.t('check.moles') };
        return { ok: true, text: ctx.t('ok.molesOrMolecules') };
      } },
  ];
  LEVELS.forEach(L => { if (!L.hint) L.hint = t => t('hint.' + L.id); });

  Lab.app({
    id: 'leftover-lab',
    title: (() => { const l = (typeof BRB !== 'undefined' && BRB.user && BRB.user.lang) || 'en'; return (I18N[l] || I18N[l.split('-')[0]] || {}).title || I18N.en.title; })(),
    strings: I18N,
    about: ABOUT,
    hero,
    screens: [
      { id: 'bike-shop', icon: '🚲', mount: mountBench('bike-shop') },
      { id: 'reactions', icon: '⚗️', mount: mountBench('reactions') },
      { id: 'watch-it', icon: '🎬', mount: mountWatch },
      { id: 'run-out', icon: '📉', mount: mountRunOut },
      { id: 'scale-up', icon: '⚖️', mount: mountScale },
    ],
    levels: LEVELS,
  });
})();
