// Reaction Kitchen (labkit/activities/reaction-kitchen): balance chemical equations as kitchen recipes.
// Screens (the grades 7-8 depth of docs/plans/lab-parity/reaction-kitchen.md; the ions and algebra screens come with
// the grades 9-12 step):
// - First dishes: three starter recipes with dials 0-4 in front of every substance, trays of molecules (balls colored
//   by element and lettered), a helper (a balance for each element, bars, or the atom ledger), the mass of each side,
//   balanced or not in words, the arrow lit when it is, and the subscript trap (change a small number: a different
//   substance, named).
// - Recipe book: combining, breaking apart, burning and everyday recipes (more than ten of each kind), dials 0-12,
//   balanced and simplest told apart, Make it simplest, states, the strategy coach, and your own equation typed in.
// - Watch it: a balanced recipe reacts molecule by molecule; an atom counter that never changes, the mass before and
//   after, and the signs you would see.
// - Picture it: symbols to pictures (fill the trays from a shelf) and pictures to symbols (write what the trays show).
// Thirteen challenges. The chemistry is labkit/models/reactions.js (Reactions here); the shell is labkit/core/lab.js.
// Everything the pointer does, the side panel does too; each stage takes keys (its side panel says which).
/* global Lab, Reactions, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const R = Reactions;
  const PARAMS = (typeof BRB !== 'undefined' && BRB.params) || {};
  const ARROW = '→';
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
  const SPARK = '#FFD23F';
  const inkOn = hex => { const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.55 ? '#141414' : '#FFFFFF'; };
  const fmt = (x, d = 2) => (Math.round(x * Math.pow(10, d)) / Math.pow(10, d)).toFixed(d);

  // ------------------------------------------------------------------------------------------------ molecules
  const shapes = {}, sizes = {};
  const shape = f => shapes[f] || (shapes[f] = R.shapeOf(f));
  const size = f => sizes[f] || (sizes[f] = R.sizeOf(f));
  /** One atom: a lit ball in its element's color, an edge, and its letters when it is big enough to read. */
  function atom(c, el, x, y, r) {
    const E = R.ELEMENTS[el];
    if (!(r > 0.5)) return;
    Lab.draw.sphere(c, x, y, r, E.color, { shadow: false });
    c.save(); c.lineWidth = Math.max(1, r * 0.09); c.strokeStyle = E.edge; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke(); c.restore();
    if (r >= 6.5) Lab.draw.text(c, el, x, y + 0.5, { size: Math.max(8, Math.round(r * (el.length > 1 ? 0.82 : 1.02))), weight: 800, align: 'center', color: inkOn(E.color) });
  }
  /** A molecule centred at (x, y), s pixels to a unit. */
  function molecule(c, f, x, y, s, alpha) {
    if (alpha != null && alpha < 1) { c.save(); c.globalAlpha = alpha; }
    shape(f).forEach(a => atom(c, a.el, x + a.x * s, y + a.y * s, a.r * s));
    if (alpha != null && alpha < 1) c.restore();
  }

  /**
   * Molecules in a tray, grouped by substance: groups [{ f, n }]. fit() gives the largest scale that fits (so both trays
   * can share one), place() the centres at a scale, and each group's label point. rect: { x, y, w, h } (the label row
   * is inside it, at the bottom).
   */
  const LABEL = 20;
  function weights(groups) { return groups.map(g => Math.max(1, g.n) * (size(g.f).w + 0.8) + 1.2); }
  function fit(rect, groups) {
    const ws = weights(groups), sum = ws.reduce((a, b) => a + b, 0) || 1, gh = rect.h - LABEL;
    let s = Infinity;
    groups.forEach((g, i) => {
      if (!g.n) return;
      const gw = rect.w * ws[i] / sum, z = size(g.f);
      let best = 0;
      for (let cols = 1; cols <= g.n; cols++) {
        const rows = Math.ceil(g.n / cols);
        best = Math.max(best, Math.min(gw / (cols * (z.w + 0.6)), gh / (rows * (z.h + 0.6))));
      }
      s = Math.min(s, best);
    });
    return s;
  }
  function place(rect, groups, s) {
    const ws = weights(groups), sum = ws.reduce((a, b) => a + b, 0) || 1, gh = rect.h - LABEL;
    let x = rect.x;
    return groups.map((g, i) => {
      const gw = rect.w * ws[i] / sum, z = size(g.f), cw = (z.w + 0.6) * s, ch = (z.h + 0.6) * s;
      const cols = Math.max(1, Math.min(g.n, Math.floor(gw / cw) || 1)), rows = Math.ceil(g.n / cols);
      const at = [];
      for (let k = 0; k < g.n; k++) {
        const r = Math.floor(k / cols), col = k % cols, inRow = r === rows - 1 ? g.n - cols * (rows - 1) : cols;
        at.push({ x: x + gw / 2 + (col - (inRow - 1) / 2) * cw, y: rect.y + gh / 2 + (r - (rows - 1) / 2) * ch });
      }
      const out = { f: g.f, n: g.n, at, label: { x: x + gw / 2, y: rect.y + rect.h - LABEL / 2 }, box: { x, y: rect.y, w: gw, h: rect.h } };
      x += gw;
      return out;
    });
  }

  // ------------------------------------------------------------------------------------------------ words
  function makeWords(t) {
    const name = f => { const k = 'sub.' + f; const s = t(k); return s === k ? pf(f) : s; };
    const elName = el => t('el.' + el);
    /** An equation in symbols: '2 H₂ + O₂ → 2 H₂O' (a 1 is not written; a 0 is). */
    function eqText(eq, coeffs, states) {
      const ts = R.terms(eq), nL = eq.reactants.length;
      const one = i => (coeffs && coeffs[i] !== 1 ? coeffs[i] + ' ' : '') + pf(ts[i]) + (states && states[i] ? '(' + states[i] + ')' : '');
      return ts.slice(0, nL).map((_, i) => one(i)).join(' + ') + ' ' + ARROW + ' ' + ts.slice(nL).map((_, i) => one(i + nL)).join(' + ');
    }
    /** 'carbon 1 and 1, hydrogen 4 and 2' */
    const rowsText = rows => rows.map(r => t('say.row', { el: elName(r.el), l: r.left, r: r.right })).join(', ');
    const molWord = (n, f) => t(n === 1 ? 'say.mol1' : 'say.mols', { n, name: name(f), f: pf(f) });
    return { name, elName, eqText, rowsText, molWord };
  }

  /** The strategy coach's next step in words (the Guided hint, and What next? on the free screens). */
  function coachText(t, W, eq, coeffs) {
    const h = R.strategyHint(eq, coeffs);
    if (!h) {
      const g = R.gcd(coeffs);
      return g > 1 ? t('coach.divide', { g }) : t('coach.done');
    }
    if (h.why === 'zero') return t('coach.zero', { name: W.name(R.terms(eq)[h.term]), f: pf(R.terms(eq)[h.term]) });
    const free = R.terms(eq).find(f => R.isElement(f) && (R.parseFormula(f) || {})[h.el]);
    return t('coach.' + h.why, { el: W.elName(h.el), l: h.left, r: h.right, f: free ? pf(free) : '', more: h.left > h.right ? t('coach.moreLeft') : t('coach.moreRight') });
  }

  /**
   * Answer boxes in the side panel for a challenge. A field is { label, key } (a text box: its answer counts once it is
   * finished, on Enter or on leaving the box, never while it is being typed) or { label, key, choices: [{ id, text }] }.
   * -> answers(): each one's text or chosen id ('' while none is).
   */
  function asker(ctx) {
    let get = [];
    return {
      ask(fields) {
        const el = ctx.el, pnl = el('section', { class: 'panel rk-ask' }, [el('h3', { text: ctx.t('ask.title') })]);
        get = fields.map(o => {
          if (o.choices) {
            let v = '';
            const wrap = el('div', { class: 'rk-field', role: 'group', 'aria-label': o.label, 'data-ask': o.key || '' }, [el('span', { text: o.label })]);
            pnl.appendChild(wrap);
            ctx.seg(wrap, { label: o.label, value: null, items: o.choices, change: id => { v = id; } });
            return () => v;
          }
          const id = 'a-' + Math.random().toString(36).slice(2, 7);
          let v = '';
          const i = el('input', { id, type: 'text', inputmode: o.numeric ? 'decimal' : null, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', class: 'rk-ans' + (o.wide ? ' wide' : ''), 'data-ask': o.key || '' });
          i.addEventListener('change', () => { v = i.value.trim(); if (o.onCommit) o.onCommit(v); });
          i.addEventListener('keydown', e => { if (e.key === 'Enter') { v = i.value.trim(); if (o.onCommit) o.onCommit(v); } });
          pnl.appendChild(el('label', { for: id, class: 'rk-field' }, [el('span', { text: o.label }), i]));
          return () => v;
        });
        ctx.side.insertBefore(pnl, ctx.side.children[1] || null);
      },
      answers: () => get.map(g => g()),
    };
  }
  const numOf = s => (/^\d+$/.test(s) ? +s : null);
  const decOf = s => { const v = parseFloat(String(s).replace(',', '.').replace(/[^\d.]/g, '')); return /\d/.test(s) && Number.isFinite(v) ? v : null; };

  // ------------------------------------------------------------------------------------------------ the hero
  function hero(c, w, h, time) {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#5B1F1A'); g.addColorStop(0.5, '#B8462F'); g.addColorStop(1, '#E39B3A');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // a pot on the right, and above it 2 H2 + O2 becoming 2 H2O
    const cx = w > 560 ? w * 0.74 : w * 0.5, base = h * 0.78, pw = Math.min(w * 0.32, 220);
    c.save(); c.fillStyle = 'rgba(20,20,20,0.55)';
    Lab.draw.rr(c, cx - pw / 2, base - pw * 0.34, pw, pw * 0.34, 18); c.fill();
    c.fillRect(cx - pw * 0.62, base - pw * 0.3, pw * 1.24, 10);
    c.restore();
    const s = Math.max(9, Math.min(18, pw / 11)), bob = k => Math.sin(time * 1.6 + k) * s * 0.25;
    const y = base - pw * 0.6;
    molecule(c, 'H2', cx - pw * 0.42, y + bob(0), s);
    molecule(c, 'H2', cx - pw * 0.42, y + s * 2.6 + bob(1), s);
    molecule(c, 'O2', cx - pw * 0.08, y + s * 1.3 + bob(2), s);
    c.save(); c.fillStyle = 'rgba(255,255,255,0.85)'; c.font = `800 ${Math.round(s * 2)}px ${Lab.FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(ARROW, cx + pw * 0.16, y + s * 1.3); c.restore();
    molecule(c, 'H2O', cx + pw * 0.42, y + bob(3), s);
    molecule(c, 'H2O', cx + pw * 0.42, y + s * 2.6 + bob(4), s);
    const shade = c.createLinearGradient(0, h * 0.5, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.35)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
  }

  // ------------------------------------------------------------------------------------------------ the recipes on each screen
  const FIRST = ['ammonia', 'splitwater', 'methane'];
  const BOOK_KINDS = ['combine', 'split', 'burn', 'everyday'];
  const bookList = kind => R.RECIPES.filter(r => r.grade <= 8 && (kind === 'everyday' ? !!r.everyday : r.kind === kind && !r.everyday));
  const WATCH = ['ammonia', 'splitwater', 'methane', 'propane', 'rust', 'bubbles', 'photosynthesis', 'salt'];
  const PICTURE = ['water', 'ammonia', 'splitwater', 'methane', 'co', 'hcl', 'peroxide', 'mgo', 'splitco2'];
  const SIGNS = ['gas', 'color', 'solid', 'temp', 'light'];

  // ================================================================================================ First dishes and Recipe book
  function mountBench(mode) {
    return function (ctx) {
      const t = ctx.t, el = ctx.el, D = ctx.draw, W = makeWords(t);
      const book = mode === 'recipe-book';
      const MAX = book ? 12 : 4;
      const stageBox = ctx.side.parentElement.querySelector('.stage');
      const goalEl = stageBox.querySelector('.goal');
      let eq = null, coeffs = [], states = [], recipeId = '', kind = 'combine', own = false;
      let start = 1, helper = 'none', hideMol = false, showMass = true, showStates = false, sel = 0;
      let trap = null, time = 0, wasBalanced = false, geo = null;
      const lock = { dials: false, recipe: false, helper: false, hide: false, simplify: false };
      const hide = { status: false, mass: false };
      const side = {};
      const A = asker(ctx);

      // ---------------------------------------------------------------------------------- the recipe and the dials
      function useRecipe(id, keep) {
        const r = R.recipe(id);
        if (!r) return;
        recipeId = id; own = false;
        setEq({ reactants: r.reactants, products: r.products }, keep, r.states);
      }
      function setEq(e, keep, st) {
        eq = { reactants: e.reactants.slice(), products: e.products.slice() };
        const n = R.terms(eq).length;
        coeffs = keep && keep.length === n ? keep.slice() : new Array(n).fill(start);
        states = st ? st.slice() : new Array(n).fill('');
        sel = Math.min(sel, n - 1); trap = null;
        buildBar(); refresh();
      }
      function setCoef(i, v, quiet) {
        if (lock.dials || i < 0 || i >= coeffs.length) return false;
        v = Math.max(0, Math.min(MAX, Math.round(v)));
        if (v === coeffs[i]) { syncBar(); return false; }
        coeffs[i] = v; sel = i;
        if (!quiet) ctx.sfx('click');
        refresh();
        return true;
      }

      // ---------------------------------------------------------------------------------- the equation bar (on the stage)
      const bar = el('div', { class: 'rk-eq', role: 'group', 'aria-label': t('bar.label') });
      stageBox.appendChild(bar);
      let inputs = [];
      function buildBar() {
        bar.replaceChildren(); inputs = [];
        const ts = R.terms(eq), nL = eq.reactants.length;
        ts.forEach((f, i) => {
          if (i === nL) bar.appendChild(el('span', { class: 'rk-arrow', 'data-k': 'arrow', 'aria-hidden': 'true', text: ARROW }));
          else if (i) bar.appendChild(el('span', { class: 'rk-op', 'aria-hidden': 'true', text: '+' }));
          const what = W.name(f) + ' (' + pf(f) + ')';
          const inp = el('input', { type: 'text', inputmode: 'numeric', class: 'rk-n', 'data-k': 'coef-' + i, 'aria-label': t('bar.number', { what }), autocomplete: 'off' });
          inp.addEventListener('focus', () => { sel = i; syncBar(); });
          inp.addEventListener('change', () => { const v = numOf(inp.value.trim()); if (v == null) syncBar(); else setCoef(i, v); });
          inp.addEventListener('keydown', e => {
            if (e.key === 'ArrowUp') { e.preventDefault(); setCoef(i, coeffs[i] + 1); } else if (e.key === 'ArrowDown') { e.preventDefault(); setCoef(i, coeffs[i] - 1); } else if (e.key === 'Enter') inp.dispatchEvent(new Event('change'));
          });
          const minus = el('button', { type: 'button', 'data-k': 'minus-' + i, 'aria-label': t('bar.less', { what }), text: '−', onclick: () => setCoef(i, coeffs[i] - 1) });
          const plus = el('button', { type: 'button', 'data-k': 'plus-' + i, 'aria-label': t('bar.more', { what }), text: '+', onclick: () => setCoef(i, coeffs[i] + 1) });
          const label = el('span', { class: 'rk-f' }, [pf(f), el('span', { class: 'rk-state', 'data-k': 'state-' + i, text: '' })]);
          bar.appendChild(el('span', { class: 'rk-term', 'data-term': String(i) }, [label, el('span', { class: 'rk-spin' }, [minus, inp, plus])]));
          inputs.push({ inp, minus, plus, term: bar.lastChild, st: label.lastChild });
        });
        syncBar();
      }
      function syncBar() {
        const ok = R.isBalanced(eq, coeffs) && !hide.status;
        inputs.forEach((x, i) => {
          x.inp.value = String(coeffs[i]);
          x.inp.readOnly = lock.dials; x.minus.disabled = lock.dials || coeffs[i] <= 0; x.plus.disabled = lock.dials || coeffs[i] >= MAX;
          x.term.classList.toggle('sel', i === sel);
          x.st.textContent = showStates && states[i] ? '(' + states[i] + ')' : '';
        });
        const arrow = bar.querySelector('.rk-arrow');
        if (arrow) arrow.classList.toggle('on', ok);
      }

      // ---------------------------------------------------------------------------------- drawing
      function layout(w, h) {
        const top = goalEl ? goalEl.offsetTop + goalEl.offsetHeight + 8 : 10;
        const bot = h - bar.offsetHeight - 16;
        const avail = Math.max(60, bot - top);
        const helperOn = helper !== 'none';
        const trayH = helperOn ? avail * 0.56 : avail;
        const aw = Math.min(64, w * 0.12), trayW = (w - 24 - aw) / 2;
        const massH = showMass && !hide.mass ? 24 : 0;
        const left = { x: 12, y: top, w: trayW, h: trayH }, right = { x: 12 + trayW + aw, y: top, w: trayW, h: trayH };
        const inner = r => ({ x: r.x + 8, y: r.y + 26, w: r.w - 16, h: r.h - 30 - massH });
        return { w, h, top, bot, left, right, li: inner(left), ri: inner(right), arrow: { x: 12 + trayW + aw / 2, y: top + trayH / 2 }, massH,
          help: helperOn ? { x: 12, y: top + trayH + 8, w: w - 24, h: Math.max(40, bot - top - trayH - 8) } : null };
      }
      function draw(c, w, h, dt) {
        time += dt;
        if (w < 120 || h < 120 || !eq) return;
        const P = colors();
        c.fillStyle = P.card; c.fillRect(0, 0, w, h);
        geo = layout(w, h);
        const nL = eq.reactants.length, ts = R.terms(eq);
        const gl = eq.reactants.map((f, i) => ({ f, n: coeffs[i] })), gr = eq.products.map((f, i) => ({ f, n: coeffs[i + nL] }));
        const ok = R.isBalanced(eq, coeffs);
        // the two trays
        [[geo.left, 'tray.left', 'left'], [geo.right, 'tray.right', 'right']].forEach(([r, k, sideName]) => {
          D.rr(c, r.x, r.y, r.w, r.h, 16); c.fillStyle = P.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = P.line; c.stroke();
          D.text(c, t(k), r.x + r.w / 2, r.y + 14, { size: 13, weight: 800, align: 'center', color: P.muted });
          if (geo.massH) {
            const m = R.sideMass(eq, coeffs, sideName);
            D.pill(c, r.x + r.w / 2, r.y + r.h - 14, t('mass.pill', { m: fmt(m) }), '#7B4FC9', { size: 12 });
          }
        });
        const s = Math.max(1.5, Math.min(26, fit(geo.li, gl), fit(geo.ri, gr)));
        geo.s = s; geo.groups = [];
        [[geo.li, gl], [geo.ri, gr]].forEach(([rect, groups]) => {
          place(rect, groups, s).forEach((g, k) => {
            geo.groups.push(g);
            if (hideMol) {
              if (k === 0) D.text(c, t('tray.hidden'), rect.x + rect.w / 2, rect.y + 4, { size: 11, color: P.muted, align: 'center' });
              D.text(c, (g.n !== 1 ? g.n + ' ' : '') + pf(g.f), g.label.x, rect.y + (rect.h - LABEL) / 2, { size: Math.min(26, Math.max(14, g.box.w / 5)), weight: 800, align: 'center', color: P.text });
            } else if (!g.n) {
              c.save(); c.setLineDash([5, 5]); c.strokeStyle = P.line; c.lineWidth = 2; D.rr(c, g.label.x - 22, rect.y + (rect.h - LABEL) / 2 - 18, 44, 36, 10); c.stroke(); c.restore();
            } else g.at.forEach(p => molecule(c, g.f, p.x, p.y, s));
            D.text(c, g.n ? (g.n + ' × ' + pf(g.f)) : t('tray.none', { f: pf(g.f) }), g.label.x, g.label.y, { size: 12, weight: 700, align: 'center', color: g.n ? P.text : P.muted });
          });
        });
        // the arrow: lit when it is balanced, with a check, a smile and the word
        const a = geo.arrow, lit = ok && !hide.status;
        if (lit && !ctx.reduce) { c.save(); c.shadowColor = SPARK; c.shadowBlur = 14 + Math.sin(time * 4) * 4; D.arrow(c, a.x - 22, a.y, a.x + 22, a.y, SPARK, 8); c.restore(); }
        else D.arrow(c, a.x - 22, a.y, a.x + 22, a.y, lit ? SPARK : P.muted, lit ? 8 : 5);
        if (lit) D.pill(c, a.x, a.y - 34, '✓ ' + t('status.word') + ' 🙂', '#C99A00', { size: 13, bg: SPARK, ink: '#141414' });
        // the helper
        if (geo.help) ({ scales: drawScales, bars: drawBars, ledger: drawLedger })[helper](c, geo.help, P);
        // the subscript trap
        if (trap) drawTrap(c, w, h, P);
      }
      function drawScales(c, r, P) {
        const rows = R.count(eq, coeffs), n = rows.length, cw = Math.min(190, r.w / n), x0 = r.x + (r.w - cw * n) / 2;
        rows.forEach((row, i) => {
          const cx = x0 + cw * i + cw / 2, level = row.left === row.right, lit = level && row.left > 0;
          if (lit) { D.rr(c, cx - cw / 2 + 4, r.y, cw - 8, r.h, 12); c.fillStyle = 'rgba(255,210,63,0.35)'; c.fill(); }
          const py = r.y + Math.max(26, r.h * 0.3), bl = cw * 0.78, base = r.y + r.h - 22;
          const ang = Math.max(-0.32, Math.min(0.32, (row.left - row.right) * 0.06));
          const lx = cx - Math.cos(ang) * bl / 2, ly = py + Math.sin(ang) * bl / 2, rx = cx + Math.cos(ang) * bl / 2, ry = py - Math.sin(ang) * bl / 2;
          c.save(); c.strokeStyle = P.muted; c.lineWidth = 4; c.lineCap = 'round';
          c.beginPath(); c.moveTo(cx, py); c.lineTo(cx, base); c.moveTo(cx - 16, base); c.lineTo(cx + 16, base); c.stroke();
          c.strokeStyle = lit ? '#C99A00' : P.text; c.beginPath(); c.moveTo(lx, ly); c.lineTo(rx, ry); c.stroke();
          c.fillStyle = P.text; c.beginPath(); c.moveTo(cx, py - 2); c.lineTo(cx - 7, py + 10); c.lineTo(cx + 7, py + 10); c.closePath(); c.fill();
          c.restore();
          const panW = bl * 0.42, ballR = Math.max(3, Math.min(8, panW / 9, r.h / 14));
          [[lx, ly, row.left], [rx, ry, row.right]].forEach(([px, pyy, cnt]) => {
            const panY = pyy + 12;
            c.save(); c.strokeStyle = P.muted; c.lineWidth = 1.5; c.beginPath(); c.moveTo(px, pyy); c.lineTo(px - panW / 2, panY); c.moveTo(px, pyy); c.lineTo(px + panW / 2, panY); c.stroke();
            c.strokeStyle = P.text; c.lineWidth = 3; c.beginPath(); c.moveTo(px - panW / 2, panY); c.lineTo(px + panW / 2, panY); c.stroke(); c.restore();
            const shown = Math.min(cnt, 15), perRow = Math.max(1, Math.floor(panW / (ballR * 2)));
            for (let k = 0; k < shown; k++) {
              const rr = Math.floor(k / perRow), cc = k % perRow, inRow = Math.min(perRow, shown - rr * perRow);
              atom(c, row.el, px + (cc - (inRow - 1) / 2) * ballR * 2, panY - ballR - rr * ballR * 1.8, ballR);
            }
          });
          D.text(c, `${row.el}  ${row.left} | ${row.right}${lit ? '  ✓' : ''}`, cx, r.y + r.h - 8, { size: 12, weight: 800, align: 'center', color: lit ? '#8A6A00' : P.text });
        });
      }
      function drawBars(c, r, P) {
        const rows = R.count(eq, coeffs), n = rows.length, cw = Math.min(140, r.w / n), x0 = r.x + (r.w - cw * n) / 2;
        const top = Math.max(1, ...rows.map(x => Math.max(x.left, x.right)));
        const H = r.h - 44, base = r.y + r.h - 22;
        D.text(c, t('bars.key'), r.x + r.w / 2, r.y + 8, { size: 11, color: P.muted, align: 'center' });
        rows.forEach((row, i) => {
          const cx = x0 + cw * i + cw / 2, bw = Math.min(28, cw * 0.28), E = R.ELEMENTS[row.el], eq0 = row.left === row.right && row.left > 0;
          [[cx - bw * 0.65, row.left, 1], [cx + bw * 0.65, row.right, 0.6]].forEach(([bx, v, alpha]) => {
            const bh = H * v / top;
            c.save(); c.globalAlpha = alpha; c.fillStyle = E.color; D.rr(c, bx - bw / 2, base - bh, bw, Math.max(0.1, bh), 4); c.fill(); c.restore();
            c.save(); c.strokeStyle = E.edge; c.lineWidth = 1.5; D.rr(c, bx - bw / 2, base - bh, bw, Math.max(0.1, bh), 4); c.stroke(); c.restore();
            D.text(c, String(v), bx, base - bh - 8, { size: 12, weight: 800, align: 'center', color: P.text });
          });
          D.text(c, row.el + (eq0 ? ' ✓' : ''), cx, base + 12, { size: 13, weight: 800, align: 'center', color: eq0 ? P.ok : P.text });
        });
        c.save(); c.strokeStyle = P.line; c.lineWidth = 2; c.beginPath(); c.moveTo(r.x, base); c.lineTo(r.x + r.w, base); c.stroke(); c.restore();
      }
      function drawLedger(c, r, P) {
        const rows = R.count(eq, coeffs), n = rows.length + 1, rh = Math.min(28, r.h / n);
        const cols = [0.16, 0.24, 0.24, 0.22, 0.14], heads = [t('ledger.el'), t('ledger.left'), t('ledger.right'), t('ledger.diff'), ''];
        const tw = Math.min(r.w, 520), x0 = r.x + (r.w - tw) / 2, fs = Math.max(10, Math.min(14, rh * 0.5));
        const cell = (k, row, text, color) => { let x = x0; for (let j = 0; j < k; j++) x += cols[j] * tw; D.text(c, text, x + cols[k] * tw / 2, r.y + row * rh + rh / 2, { size: fs, weight: row ? 700 : 800, align: 'center', color: color || P.text }); };
        heads.forEach((hd, k) => cell(k, 0, hd, P.muted));
        rows.forEach((row, i) => {
          if (i % 2 === 0) { c.fillStyle = P.card2; c.fillRect(x0, r.y + (i + 1) * rh, tw, rh); }
          const ok = row.diff === 0 && row.left > 0;
          cell(0, i + 1, row.el); cell(1, i + 1, String(row.left)); cell(2, i + 1, String(row.right));
          cell(3, i + 1, row.diff > 0 ? '+' + row.diff : String(row.diff).replace('-', '−')); cell(4, i + 1, ok ? '✓' : '✗', ok ? P.ok : P.bad);
        });
      }
      function drawTrap(c, w, h, P) {
        const cw = Math.min(360, w - 24), ch = Math.min(190, h * 0.5), x = (w - cw) / 2, y = Math.max(geo.top, (h - ch) / 2 - 20);
        D.rr(c, x, y, cw, ch, 18); c.fillStyle = P.card; c.fill(); c.lineWidth = 3; c.strokeStyle = '#D9503F'; c.stroke();
        const s = Math.min(14, (cw * 0.3) / Math.max(size(trap.from).w, size(trap.to).w), (ch * 0.4) / Math.max(size(trap.from).h, size(trap.to).h));
        molecule(c, trap.from, x + cw * 0.25, y + ch * 0.36, s);
        D.arrow(c, x + cw * 0.43, y + ch * 0.36, x + cw * 0.57, y + ch * 0.36, '#D9503F', 5);
        molecule(c, trap.to, x + cw * 0.75, y + ch * 0.36, s);
        D.text(c, pf(trap.from), x + cw * 0.25, y + ch * 0.7, { size: 15, weight: 800, align: 'center', color: P.text });
        D.text(c, pf(trap.to), x + cw * 0.75, y + ch * 0.7, { size: 15, weight: 800, align: 'center', color: '#D9503F' });
        D.text(c, trap.real ? W.name(trap.to) : t('trap.notReal'), x + cw * 0.75, y + ch * 0.84, { size: 12, align: 'center', color: P.muted });
        D.text(c, W.name(trap.from), x + cw * 0.25, y + ch * 0.84, { size: 12, align: 'center', color: P.muted });
      }

      // ---------------------------------------------------------------------------------- in words
      function describe() {
        const nL = eq.reactants.length, ts = R.terms(eq), rows = R.count(eq, coeffs);
        const sideWords = (from, to) => ts.slice(from, to).map((f, k) => W.molWord(coeffs[from + k], f)).join(', ');
        const out = [W.eqText(eq, coeffs)];
        out.push(t('say.left', { mols: sideWords(0, nL), atoms: rows.map(r => t('say.atoms', { n: r.left, el: W.elName(r.el) })).join(', ') }));
        out.push(t('say.right', { mols: sideWords(nL, ts.length), atoms: rows.map(r => t('say.atoms', { n: r.right, el: W.elName(r.el) })).join(', ') }));
        if (!hide.status) out.push(statusText());
        if (showMass && !hide.mass) out.push(t('mass.text', { l: fmt(R.sideMass(eq, coeffs, 'left')), r: fmt(R.sideMass(eq, coeffs, 'right')) }));
        return out.join(' ');
      }
      function statusText() {
        if (coeffs.some(k => !k)) return t('status.zero');
        if (!R.isBalanced(eq, coeffs)) return t('status.no', { rows: W.rowsText(R.count(eq, coeffs).filter(r => r.diff)) });
        return t('status.yes') + (book ? ' ' + (R.isSimplest(coeffs) ? t('status.simplest') : t('status.notSimplest', { g: R.gcd(coeffs) })) : '');
      }
      function ledgerText() {
        return [t('ledger.el') + '\t' + t('ledger.left') + '\t' + t('ledger.right') + '\t' + t('ledger.diff')]
          .concat(R.count(eq, coeffs).map(r => `${r.el}\t${r.left}\t${r.right}\t${r.diff}`)).join('\n');
      }

      // ---------------------------------------------------------------------------------- the side panel
      function build() {
        const pr = ctx.panel(t('panel.recipe'));
        side.recipePanel = pr;
        if (!book) {
          side.recipes = ctx.seg(pr, { label: t('panel.recipe'), value: FIRST[0], items: FIRST.map(id => ({ id, text: t('first.' + id) })), change: id => { if (!lock.recipe) useRecipe(id); } });
        } else {
          side.kinds = el('select', { id: 'rk-kind', class: 'rk-select', 'data-k': 'kind' });
          BOOK_KINDS.forEach(k => side.kinds.appendChild(el('option', { value: k, text: t('kind.' + k) + ' (' + bookList(k).length + ')' })));
          side.kinds.addEventListener('change', () => { if (lock.recipe) return; kind = side.kinds.value; fillSelect(); useRecipe(side.select.value); });
          pr.append(el('label', { for: 'rk-kind', class: 'rk-field' }, [el('span', { text: t('book.kind') }), side.kinds]));
          const sid = 'rk-sel';
          side.select = el('select', { id: sid, class: 'rk-select', 'data-k': 'recipe' });
          side.select.addEventListener('change', () => { if (lock.recipe) return; if (side.select.value === '__own') { side.own.hidden = false; side.ownIn.focus(); } else { side.own.hidden = true; useRecipe(side.select.value); } });
          pr.append(el('label', { for: sid, class: 'rk-field' }, [el('span', { text: t('book.pick') }), side.select]));
          side.ownIn = el('input', { type: 'text', id: 'rk-own', class: 'rk-ans wide', 'data-k': 'own', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'CH4 + O2 -> CO2 + H2O' });
          side.ownMsg = el('p', { class: 'meta', 'data-k': 'own-msg', style: 'margin:0' });
          const use = el('button', { type: 'button', class: 'btn', 'data-k': 'own-use', text: t('own.use'), onclick: useOwn });
          side.ownIn.addEventListener('keydown', e => { if (e.key === 'Enter') useOwn(); });
          side.own = el('div', { class: 'rk-own', hidden: true }, [el('label', { for: 'rk-own', class: 'rk-field' }, [el('span', { text: t('own.label') }), side.ownIn]), el('div', { class: 'row' }, [use]), side.ownMsg]);
          pr.append(side.own);
          fillSelect();
        }

        const pd = ctx.panel(t('panel.dials'));
        side.dials = pd;
        side.startNote = el('p', { class: 'meta', style: 'margin:0', text: t('dials.start') });
        pd.append(side.startNote);
        side.start = ctx.seg(pd, { label: t('dials.start'), value: String(start), items: [{ id: '0', text: '0' }, { id: '1', text: '1' }], change: v => { if (lock.dials) return; start = +v; coeffs = coeffs.map(() => start); refresh(); } });
        side.startSeg = pd.lastChild;
        const row = el('div', { class: 'row' }); pd.appendChild(row);
        if (book) {
          side.simplify = ctx.button(row, t('dials.simplify'), () => { if (lock.dials || lock.simplify) return; const s = R.simplify(coeffs); if (s.some((k, i) => k !== coeffs[i])) { coeffs = s; ctx.sfx('click'); refresh(); } else ctx.toast(t('dials.already')); });
          side.simplify.setAttribute('data-k', 'simplify');
          side.solve = ctx.button(row, t('dials.solve'), () => { if (lock.dials) return; const s = R.solve(eq); if (!s) { ctx.toast(t('own.noAnswer')); return; } if (s.some(k => k > MAX)) { ctx.toast(t('own.tooBig')); return; } coeffs = s; ctx.sfx('click'); refresh(); });
          side.solve.setAttribute('data-k', 'solve');
        }
        pd.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t(book ? 'keys.book' : 'keys.first') }));

        const ps = ctx.panel(t('panel.status'));
        side.status = el('p', { class: 'rk-out', 'data-k': 'status' });
        side.mass = el('p', { class: 'meta', 'data-k': 'mass', style: 'margin:0' });
        side.legend = el('p', { class: 'meta', 'data-k': 'legend', style: 'margin:0' });
        side.coachOut = el('p', { class: 'meta', 'data-k': 'coach-out', style: 'margin:0' });
        side.said = el('p', { class: 'meta', style: 'margin:0' });
        const r2 = el('div', { class: 'row' });
        side.coach = ctx.button(r2, t('coach.button'), () => { const s = coachText(t, W, eq, coeffs); side.coachOut.textContent = s; ctx.announce(s); ctx.say(s); });
        side.coach.setAttribute('data-k', 'coach');
        side.describe = ctx.button(r2, t('ctl.describe'), () => { const s = describe(); side.said.textContent = s; ctx.announce(s); ctx.say(s); });
        side.describe.setAttribute('data-k', 'describe');
        ps.append(side.status, side.mass, r2, side.coachOut, side.said, side.legend);

        const ph = ctx.panel(t('panel.helper'));
        side.helperPanel = ph;
        side.helper = ctx.seg(ph, { label: t('panel.helper'), value: helper, items: ['none', 'scales', 'bars', 'ledger'].map(k => ({ id: k, text: t('helper.' + k) })), change: v => { if (lock.helper) { side.helper.set(helper); return; } helper = v; refresh(); } });
        side.helperSeg = ph.lastChild;
        side.hideMol = ctx.check(ph, t('show.hideMol'), hideMol, v => { if (lock.hide) { side.hideMol.checked = hideMol; return; } hideMol = v; refresh(); });
        side.hideMol.dataset.k = 'hide-mol';
        side.massBox = ctx.check(ph, t('show.mass'), showMass, v => { showMass = v; refresh(); });
        side.massBox.dataset.k = 'show-mass';
        if (book) { side.states = ctx.check(ph, t('show.states'), showStates, v => { showStates = v; refresh(); }); side.states.dataset.k = 'show-states'; }
        const r3 = el('div', { class: 'row' }); ph.appendChild(r3);
        side.copy = ctx.button(r3, t('ledger.copy'), copyLedger); side.copy.setAttribute('data-k', 'copy-ledger');
        side.readLedger = ctx.button(r3, t('ledger.read'), () => { const s = R.count(eq, coeffs).map(r => t('ledger.say', { el: W.elName(r.el), l: r.left, r: r.right, d: Math.abs(r.diff) })).join(' '); ctx.announce(s); ctx.say(s); side.said.textContent = s; });
        side.readLedger.setAttribute('data-k', 'read-ledger');
        side.ledgerRow = r3;

        if (!book) {
          const pt = ctx.panel(t('panel.trap'));
          side.trapPanel = pt;
          pt.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('trap.lead') }));
          side.trapSel = el('select', { id: 'rk-trap', class: 'rk-select', 'data-k': 'trap-pick' });
          pt.append(el('label', { for: 'rk-trap', class: 'rk-field' }, [el('span', { text: t('trap.pick') }), side.trapSel]));
          const r4 = el('div', { class: 'row' }); pt.appendChild(r4);
          side.trapBtn = ctx.button(r4, t('trap.button'), () => springTrap(+side.trapSel.value));
          side.trapBtn.setAttribute('data-k', 'trap');
          side.trapOut = el('p', { class: 'meta', 'data-k': 'trap-out', style: 'margin:0' });
          pt.appendChild(side.trapOut);
        }
      }
      function fillSelect() {
        side.select.replaceChildren();
        bookList(kind).forEach(r => side.select.appendChild(el('option', { value: r.id, text: t('recipe.' + r.id) + ': ' + W.eqText(r) })));
        side.select.appendChild(el('option', { value: '__own', text: t('own.option') }));
        side.own.hidden = true;
      }
      function useOwn() {
        if (lock.recipe) return;
        const p = R.parseEquation(side.ownIn.value);
        if (p.error) { side.ownMsg.textContent = t('own.' + p.error, { bad: p.bad || '' }); ctx.announce(side.ownMsg.textContent); return; }
        if (R.terms(p).length > 6) { side.ownMsg.textContent = t('own.tooMany'); return; }
        const s = R.solve(p);
        recipeId = ''; own = true;
        setEq(p, p.coeffs.map(k => Math.min(MAX, k)), p.states);
        side.ownMsg.textContent = s ? (s.some(k => k > MAX) ? t('own.tooBig') : t('own.ok')) : t('own.noAnswer');
        ctx.announce(side.ownMsg.textContent);
      }
      function fillTrap() {
        if (!side.trapSel) return;
        side.trapSel.replaceChildren();
        R.terms(eq).forEach((f, i) => side.trapSel.appendChild(el('option', { value: String(i), text: W.name(f) + ' (' + pf(f) + ')' })));
      }
      function springTrap(i) {
        const f = R.terms(eq)[i];
        if (!f) return;
        const ch = R.changeSubscript(f);
        trap = { from: f, to: ch.formula, real: ch.real, until: time + 7 };
        const s = ch.real ? t('trap.real', { f: pf(f), name: W.name(f), g: pf(ch.formula), other: W.name(ch.formula) }) : t('trap.fake', { f: pf(f), name: W.name(f), g: pf(ch.formula) });
        side.trapOut.textContent = s; ctx.announce(s); ctx.say(s); ctx.sfx('hit');
        setTimeout(() => { if (trap && time >= trap.until - 0.1) trap = null; }, 7200);
      }
      function copyLedger() {
        const text = ledgerText();
        const done = () => ctx.toast(t('ledger.copied'));
        const fallback = () => {
          const ta = el('textarea', { style: 'position:fixed;left:-9999px;top:0' }); ta.value = text; document.body.appendChild(ta); ta.select();
          try { document.execCommand('copy'); } catch (e) { /* not allowed */ }
          ta.remove(); done();
        };
        try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback); else fallback(); } catch (e) { fallback(); }
      }
      function refresh() {
        if (!side.status || !eq) return;
        syncBar();
        const ok = R.isBalanced(eq, coeffs);
        side.status.textContent = hide.status ? t('status.hidden') : statusText();
        side.status.className = 'rk-out ' + (hide.status ? '' : ok ? 'ok' : 'no');
        side.mass.hidden = !showMass || hide.mass;
        side.mass.textContent = t('mass.text', { l: fmt(R.sideMass(eq, coeffs, 'left')), r: fmt(R.sideMass(eq, coeffs, 'right')) });
        side.legend.textContent = t('legend', { list: R.elementsOf(eq).map(e => t('legend.one', { el: e, name: W.elName(e), color: t('color.' + R.ELEMENTS[e].word) })).join(', ') });
        side.ledgerRow.hidden = helper !== 'ledger';
        side.startNote.hidden = side.startSeg.hidden = lock.dials;
        if (side.simplify) { side.simplify.hidden = lock.dials || lock.simplify; side.solve.hidden = !!ctx.level || lock.dials; }
        side.recipePanel.hidden = lock.recipe;
        side.coach.hidden = !!ctx.level;
        side.helperSeg.querySelectorAll('button').forEach(b => { b.disabled = lock.helper; });
        side.hideMol.disabled = lock.hide;
        if (side.trapPanel) side.trapPanel.hidden = !!ctx.level;
        fillTrapOnce();
        if (ok && !wasBalanced && !ctx.level) { ctx.sfx('win'); ctx.announce(t('status.yes')); }
        wasBalanced = ok;
        stageEl && stageEl.canvas.setAttribute('aria-label', t('bench.' + mode) + ' ' + describe());
      }
      let trapFor = null;
      function fillTrapOnce() { if (trapFor !== eq) { trapFor = eq; fillTrap(); } }

      // ---------------------------------------------------------------------------------- the stage's keys and pointer
      let typed = '', typedAt = 0;
      function key(e) {
        const n = coeffs.length;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); sel = (sel + (e.key === 'ArrowRight' ? 1 : n - 1)) % n; syncBar(); ctx.announce(t('say.selected', { what: W.name(R.terms(eq)[sel]), n: coeffs[sel] })); }
        else if (e.key === 'ArrowUp' || e.key === '+' || e.key === '=') { e.preventDefault(); setCoef(sel, coeffs[sel] + 1); ctx.announce(String(coeffs[sel])); }
        else if (e.key === 'ArrowDown' || e.key === '-') { e.preventDefault(); setCoef(sel, coeffs[sel] - 1); ctx.announce(String(coeffs[sel])); }
        else if (/^\d$/.test(e.key)) {
          e.preventDefault();
          const now = performance.now();
          typed = now - typedAt < 700 && typed === '1' ? typed + e.key : e.key; typedAt = now;
          setCoef(sel, +typed); ctx.announce(String(coeffs[sel]));
        } else if (e.key.toLowerCase() === 'm') { e.preventDefault(); if (!lock.hide) { hideMol = !hideMol; side.hideMol.checked = hideMol; refresh(); } }
        else if (e.key.toLowerCase() === 'h') { e.preventDefault(); if (!lock.helper) { const hs = ['none', 'scales', 'bars', 'ledger']; helper = hs[(hs.indexOf(helper) + 1) % 4]; side.helper.set(helper); refresh(); ctx.announce(t('helper.' + helper)); } }
        else if (e.key.toLowerCase() === 'd') { e.preventDefault(); const s = describe(); ctx.announce(s); ctx.say(s); }
      }
      function down(x, y) {
        if (trap) { trap = null; return; }
        if (!geo) return;
        // a tap on a substance's molecules picks its dial
        const k = geo.groups.findIndex(g => x >= g.box.x && x <= g.box.x + g.box.w && y >= g.box.y && y <= g.box.y + g.box.h);
        if (k >= 0) { sel = k; syncBar(); }
      }

      build();
      let stageEl = null;
      if (!book) useRecipe(FIRST[0]); else useRecipe(side.select.value);
      stageEl = ctx.stage({ draw, key, down, label: t('bench.' + mode) });
      refresh();

      return {
        stop() { stageEl.stop(); bar.remove(); },
        state: () => ({ eq, coeffs: coeffs.slice() }),
        /** A challenge's bench: o = { recipe | eq, coeffs, helper, hideMol, lock: { dials, recipe, helper, hide, simplify }, hide: { status, mass } }. */
        set(o) {
          Object.assign(lock, o.lock || {}); Object.assign(hide, o.hide || {});
          if (o.helper) { helper = o.helper; side.helper.set(helper); }
          if (o.hideMol != null) { hideMol = o.hideMol; side.hideMol.checked = hideMol; }
          if (o.start != null) start = o.start;
          if (o.showStates != null) { showStates = o.showStates; if (side.states) side.states.checked = showStates; }
          if (o.recipe) { recipeId = o.recipe; const r = R.recipe(o.recipe); eq = null; setEq({ reactants: r.reactants, products: r.products }, o.coeffs, r.states); }
          else if (o.eq) { recipeId = o.eq.id || ''; setEq(o.eq, o.coeffs, o.eq.states); }
          refresh();
        },
        ask: A.ask, answers: A.answers,
        debug: () => ({ mode, eq, coeffs: coeffs.slice(), recipeId, own, kind, start, helper, hideMol, showMass, showStates, sel, lock: { ...lock }, hide: { ...hide },
          balanced: R.isBalanced(eq, coeffs), simplest: R.isSimplest(coeffs), rows: R.count(eq, coeffs), trap: trap && { ...trap },
          massL: R.sideMass(eq, coeffs, 'left'), massR: R.sideMass(eq, coeffs, 'right'), described: describe(), ledger: ledgerText(),
          geo: geo && { s: geo.s, top: geo.top, bot: geo.bot, left: geo.left, right: geo.right, help: geo.help, groups: geo.groups.map(g => ({ f: g.f, n: g.n, box: g.box })) },
          bar: (() => { const r = bar.getBoundingClientRect(), s = stageBox.getBoundingClientRect(); return { top: r.top - s.top, bottom: r.bottom - s.top, left: r.left - s.left, right: r.right - s.left, h: s.height, w: s.width }; })() }),
      };
    };
  }

  // ================================================================================================ Watch it
  function mountWatch(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw, W = makeWords(t);
    const stageBox = ctx.side.parentElement.querySelector('.stage');
    const goalEl = stageBox.querySelector('.goal');
    let recipeId = WATCH[0], r = null, script = null, done = 0, playing = false, wait = 0, time = 0, geo = null;
    let atoms = [];              // { el, from, to, x, y } (x, y: where it is drawn now)
    const broken = new Set(), made = new Set();
    const hide = { after: false };
    const side = {};
    const A = asker(ctx);
    const key2 = (term, copy) => term + ':' + copy;

    function use(id) {
      recipeId = id; r = R.recipe(id);
      script = R.steps(r, r.answer);
      atoms = script.atoms.map(a => ({ ...a, x: null, y: null }));
      rewind();
    }
    function rewind() { done = 0; playing = false; broken.clear(); made.clear(); atoms.forEach(a => { a.x = null; }); refresh(); }
    function step() {
      if (!script || done >= script.steps.length) { playing = false; refresh(); return false; }
      const s = script.steps[done++];
      (s.kind === 'break' ? broken : made).add(key2(s.term, s.copy));
      ctx.sfx('click');
      if (done >= script.steps.length) { playing = false; ctx.announce(t('watch.finished')); }
      refresh();
      return true;
    }
    const finished = () => !!script && done >= script.steps.length;

    // ---------------------------------------------------------------------------------- where things go
    function layout(w, h) {
      const top = goalEl ? goalEl.offsetTop + goalEl.offsetHeight + 8 : 10, bot = h - 34;
      const wide = w >= 560;
      let zones;
      if (wide) { const zw = (w - 32) / 3; zones = [0, 1, 2].map(i => ({ x: 8 + i * (zw + 8), y: top, w: zw, h: bot - top })); }
      else { const zh = (bot - top - 16) / 3; zones = [0, 1, 2].map(i => ({ x: 8, y: top + i * (zh + 8), w: w - 16, h: zh })); }
      const nL = r.reactants.length, ts = R.terms(r);
      const inner = z => ({ x: z.x + 6, y: z.y + 24, w: z.w - 12, h: z.h - 28 });
      const gl = r.reactants.map((f, i) => ({ f, n: r.answer[i] })), gr = r.products.map((f, i) => ({ f, n: r.answer[i + nL] }));
      const s = Math.max(1.5, Math.min(22, fit(inner(zones[0]), gl), fit(inner(zones[2]), gr)));
      const pl = place(inner(zones[0]), gl, s), pr = place(inner(zones[2]), gr, s);
      const molAt = (term, copy) => (term < nL ? pl[term] : pr[term - nL]).at[copy];
      // the loose atoms: a grid in the middle zone
      const mz = inner(zones[1]), n = atoms.length, cols = Math.max(1, Math.ceil(Math.sqrt(n * mz.w / Math.max(1, mz.h)))), rows = Math.ceil(n / cols);
      const cw = mz.w / cols, ch = mz.h / rows;
      const looseR = Math.max(3, Math.min(s * 0.9, cw * 0.4, ch * 0.4));
      return { w, h, top, bot, zones, s, pl, pr, molAt, loose: i => ({ x: mz.x + cw * (i % cols + 0.5), y: mz.y + ch * (Math.floor(i / cols) + 0.5) }), looseR, ts, nL };
    }
    function target(a, i) {
      const f = geo.ts[a.from.term];
      if (!broken.has(key2(a.from.term, a.from.copy))) { const m = geo.molAt(a.from.term, a.from.copy), p = shape(f)[a.from.at]; return { x: m.x + p.x * geo.s, y: m.y + p.y * geo.s, r: p.r * geo.s }; }
      if (!made.has(key2(a.to.term, a.to.copy))) { const l = geo.loose(i); return { x: l.x, y: l.y, r: Math.min(geo.looseR, R.ELEMENTS[a.el].r * geo.s) }; }
      const g = geo.ts[a.to.term], m = geo.molAt(a.to.term, a.to.copy), p = shape(g)[a.to.at];
      return { x: m.x + p.x * geo.s, y: m.y + p.y * geo.s, r: p.r * geo.s };
    }
    function draw(c, w, h, dt) {
      time += dt;
      if (w < 120 || h < 120 || !r) return;
      if (playing) { wait -= dt; if (wait <= 0) { step(); wait = ctx.reduce ? 0.7 : 0.55; } }
      const P = colors();
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      geo = layout(w, h);
      ['watch.zone0', 'watch.zone1', 'watch.zone2'].forEach((k, i) => {
        const z = geo.zones[i];
        D.rr(c, z.x, z.y, z.w, z.h, 14); c.fillStyle = P.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = P.line; c.stroke();
        D.text(c, t(k), z.x + z.w / 2, z.y + 12, { size: 12, weight: 800, align: 'center', color: P.muted });
      });
      // the places the new molecules will take, faint until they form
      geo.pr.forEach((g, k) => g.at.forEach((m, copy) => { if (!made.has(key2(k + geo.nL, copy))) molecule(c, g.f, m.x, m.y, geo.s, 0.14); }));
      const k = ctx.reduce ? 1 : Math.min(1, dt * 7);
      atoms.forEach((a, i) => {
        const tg = target(a, i);
        if (a.x == null) { a.x = tg.x; a.y = tg.y; a.r = tg.r; }
        a.x += (tg.x - a.x) * k; a.y += (tg.y - a.y) * k; a.r += (tg.r - a.r) * k;
        atom(c, a.el, a.x, a.y, Math.max(2, a.r));
      });
      // the signs, once it has all reacted
      if (finished()) drawSigns(c, geo.zones[2], P);
      // the counter, always the same
      const totals = R.count(r, r.answer).map(x => `${x.el} ${x.left}`).join(' · ');
      D.pill(c, w / 2, h - 16, t('watch.counterPill', { list: totals }), '#1F9D63', { size: 12 });
    }
    function drawSigns(c, z, P) {
      const sg = r.signs;
      if (sg.includes('warm') || sg.includes('light')) {
        const g = c.createRadialGradient(z.x + z.w / 2, z.y + z.h / 2, 4, z.x + z.w / 2, z.y + z.h / 2, Math.max(z.w, z.h) * 0.7);
        const a = sg.includes('light') ? 0.28 : 0.18, pulse = ctx.reduce ? 1 : 0.8 + 0.2 * Math.sin(time * 3);
        g.addColorStop(0, `rgba(255,170,60,${a * pulse})`); g.addColorStop(1, 'rgba(255,170,60,0)');
        c.fillStyle = g; c.fillRect(z.x, z.y, z.w, z.h);
      }
      if (sg.includes('gas')) {
        for (let i = 0; i < 9; i++) {
          const bx = z.x + z.w * (0.1 + 0.8 * ((i * 0.37) % 1)), rise = ctx.reduce ? (i * 0.11) % 1 : ((time * 0.25 + i * 0.13) % 1);
          c.save(); c.strokeStyle = P.muted; c.globalAlpha = 0.6 * (1 - rise); c.lineWidth = 1.5;
          c.beginPath(); c.arc(bx, z.y + z.h - 10 - rise * (z.h - 30), 3 + (i % 3), 0, Math.PI * 2); c.stroke(); c.restore();
        }
      }
      if (sg.includes('color')) { c.save(); c.fillStyle = 'rgba(200,116,58,0.16)'; Lab.draw.rr(c, z.x, z.y, z.w, z.h, 14); c.fill(); c.restore(); }
      if (sg.includes('solid')) { c.save(); c.fillStyle = P.muted; for (let i = 0; i < 18; i++) { c.beginPath(); c.arc(z.x + 8 + ((i * 53) % (z.w - 16)), z.y + z.h - 6 - (i % 3) * 3, 2, 0, Math.PI * 2); c.fill(); } c.restore(); }
    }

    // ---------------------------------------------------------------------------------- the counter and the words
    function counts() {
      // per element: in the starting molecules, loose, in the new molecules
      const out = {};
      atoms.forEach(a => {
        const o = out[a.el] || (out[a.el] = { el: a.el, start: 0, loose: 0, made: 0 });
        if (!broken.has(key2(a.from.term, a.from.copy))) o.start++; else if (!made.has(key2(a.to.term, a.to.copy))) o.loose++; else o.made++;
      });
      return R.elementsOf(r).map(e => out[e]);
    }
    function describe() {
      const out = [t('recipe.' + recipeId) + ': ' + W.eqText(r, r.answer) + '.'];
      out.push(t('watch.progress', { n: done, of: script.steps.length }));
      out.push(counts().map(o => t('watch.countSay', { el: W.elName(o.el), s: o.start, l: o.loose, m: o.made, all: o.start + o.loose + o.made })).join(' '));
      if (finished()) out.push(t('watch.signsSay', { list: r.signs.map(s => t('sign.' + signKey(s))).join(', ') || t('sign.none') }));
      return out.join(' ');
    }
    const signKey = s => (s === 'warm' ? 'warm' : s === 'cold' ? 'cold' : s);
    function build() {
      const pr = ctx.panel(t('panel.recipe'));
      side.recipePanel = pr;
      side.select = el('select', { id: 'rk-wsel', class: 'rk-select', 'data-k': 'recipe' });
      WATCH.forEach(id => side.select.appendChild(el('option', { value: id, text: t('recipe.' + id) })));
      side.select.addEventListener('change', () => use(side.select.value));
      pr.append(el('label', { for: 'rk-wsel', class: 'rk-field' }, [el('span', { text: t('book.pick') }), side.select]));
      side.eq = el('p', { class: 'rk-out', 'data-k': 'equation' }); pr.appendChild(side.eq);

      const pc = ctx.panel(t('panel.react'));
      const row = el('div', { class: 'row' }); pc.appendChild(row);
      side.play = el('button', { type: 'button', class: 'btn btn-go', 'data-k': 'play', onclick: () => { if (finished()) rewind(); playing = !playing; wait = 0; refresh(); } });
      row.appendChild(side.play);
      side.step = ctx.button(row, t('watch.step'), () => { playing = false; step(); }); side.step.setAttribute('data-k', 'step');
      side.rewind = ctx.button(row, t('watch.rewind'), rewind); side.rewind.setAttribute('data-k', 'rewind');
      side.progress = el('p', { class: 'meta', 'data-k': 'progress', style: 'margin:0' }); pc.appendChild(side.progress);
      pc.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.watch') }));

      const pa = ctx.panel(t('panel.counter'));
      side.table = el('table', { class: 'rk-table', 'data-k': 'counter' });
      pa.appendChild(side.table);
      side.mass = el('p', { class: 'rk-out', 'data-k': 'mass' }); pa.appendChild(side.mass);
      const r2 = el('div', { class: 'row' }); pa.appendChild(r2);
      side.describe = ctx.button(r2, t('ctl.describe'), () => { const s = describe(); side.said.textContent = s; ctx.announce(s); ctx.say(s); });
      side.describe.setAttribute('data-k', 'describe');
      side.said = el('p', { class: 'meta', style: 'margin:0' }); pa.appendChild(side.said);

      const ps = ctx.panel(t('panel.signs'));
      side.signs = el('div', { class: 'rk-signs', 'data-k': 'signs' });
      ps.append(side.signs);
      side.signNote = el('p', { class: 'meta', style: 'margin:0' }); ps.appendChild(side.signNote);
    }
    function refresh() {
      if (!side.table || !r) return;
      side.select.value = recipeId;
      side.eq.textContent = W.eqText(r, r.answer, r.states);
      side.play.textContent = playing ? t('watch.pause') : finished() ? t('watch.again') : t('watch.play');
      side.play.setAttribute('aria-pressed', String(playing));
      side.step.disabled = finished();
      side.progress.textContent = t('watch.progress', { n: done, of: script.steps.length });
      const head = el('tr', {}, [t('ledger.el'), t('watch.inStart'), t('watch.inLoose'), t('watch.inMade'), t('watch.total')].map(s => el('th', { text: s })));
      side.table.replaceChildren(head, ...counts().map(o => el('tr', {}, [W.elName(o.el) + ' (' + o.el + ')', o.start, o.loose, o.made, o.start + o.loose + o.made].map(v => el('td', { text: String(v) })))));
      const before = R.sideMass(r, r.answer, 'left'), after = R.sideMass(r, r.answer, 'right');
      side.mass.textContent = hide.after ? t('watch.massHidden', { b: fmt(before) }) : t('watch.mass', { b: fmt(before), a: fmt(after) });
      side.signs.replaceChildren(...SIGNS.map(s => {
        const on = finished() && (s === 'temp' ? r.signs.includes('warm') || r.signs.includes('cold') : r.signs.includes(s));
        const label = s === 'temp' ? (r.signs.includes('cold') ? t('sign.cold') : t('sign.warm')) : t('sign.' + s);
        return el('span', { class: 'rk-sign' + (on ? ' on' : ''), 'data-sign': s, 'aria-label': label + ': ' + t(on ? 'sign.yes' : 'sign.no') }, [el('span', { 'aria-hidden': 'true', text: SIGN_ICON[s] + ' ' }), label]);
      }));
      side.signNote.textContent = finished() ? (r.signs.length ? t('sign.seen', { list: r.signs.map(s => t('sign.' + signKey(s))).join(', ') }) : t('sign.none')) : t('sign.wait');
      side.recipePanel.querySelector('select').disabled = !!lockRecipe;
      stageEl && stageEl.canvas.setAttribute('aria-label', t('bench.watch') + ' ' + describe());
    }
    const SIGN_ICON = { gas: '🫧', color: '🎨', solid: '🧂', temp: '🌡️', light: '💡' };
    let lockRecipe = false;
    function key(e) {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); side.play.click(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); playing = false; step(); }
      else if (e.key === 'Home' || e.key === 'Backspace') { e.preventDefault(); rewind(); }
      else if (e.key.toLowerCase() === 'd') { e.preventDefault(); const s = describe(); ctx.announce(s); ctx.say(s); }
    }

    build();
    let stageEl = null;
    use(recipeId);
    stageEl = ctx.stage({ draw, key, label: t('bench.watch') });
    refresh();
    return {
      stop() { stageEl.stop(); },
      state: () => ({ recipeId, done, finished: finished() }),
      set(o) { if (o.recipe) use(o.recipe); if (o.lockRecipe) lockRecipe = true; Object.assign(hide, o.hide || {}); refresh(); },
      ask: A.ask, answers: A.answers,
      debug: () => ({ recipeId, done, steps: script.steps.length, playing, finished: finished(), counts: counts(), hide: { ...hide }, lockRecipe,
        before: R.sideMass(r, r.answer, 'left'), after: R.sideMass(r, r.answer, 'right'), signs: r.signs.slice(), described: describe(),
        atoms: atoms.map(a => [a.el, Math.round(a.x || 0), Math.round(a.y || 0)]), zones: geo && geo.zones }),
    };
  }

  // ================================================================================================ Picture it
  function mountPicture(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw, W = makeWords(t);
    const stageBox = ctx.side.parentElement.querySelector('.stage');
    const goalEl = stageBox.querySelector('.goal');
    let mode = 'pictures', pick = 0, r = null, shelf = [], trays = { left: {}, right: {} }, typed = '', sel = 0;
    let carry = null, geo = null;
    const lock = { mode: false, recipe: false };
    const side = {};
    const A = asker(ctx);

    function use(i) {
      pick = (i + PICTURE.length) % PICTURE.length;
      setRecipe(R.recipe(PICTURE[pick]));
    }
    function setRecipe(rec) {
      r = rec;
      // the shelf: the recipe's substances and one or two that look alike (a subscript changed)
      const own = R.terms(r);
      const decoys = [];
      own.forEach(f => { const c = R.changeSubscript(f); if (c.real && !own.includes(c.formula) && !decoys.includes(c.formula)) decoys.push(c.formula); });
      shelf = own.concat(decoys.slice(0, 2));
      sel = 0; typed = ''; carry = null;
      fillTrays();
      if (side.typed) side.typed.value = '';
      refresh();
    }
    function fillTrays() {
      trays = { left: {}, right: {} };
      if (mode === 'symbols') {
        const nL = r.reactants.length;
        R.terms(r).forEach((f, i) => { (i < nL ? trays.left : trays.right)[f] = r.answer[i]; });
      }
    }
    function addTo(sideName, f, d) {
      if (mode !== 'pictures') return false;
      const now = trays[sideName][f] || 0, v = Math.max(0, Math.min(12, now + d));
      if (v === now) return false;
      trays[sideName][f] = v; ctx.sfx('click'); refresh();
      return true;
    }

    // ---------------------------------------------------------------------------------- matching
    /** Do the trays show the equation? -> { ok, text } */
    function trayMatch() {
      const nL = r.reactants.length, ts = R.terms(r);
      for (const sideName of ['left', 'right']) for (const f in trays[sideName]) if (trays[sideName][f] && !ts.includes(f)) return { ok: false, text: t('match.extra', { f: pf(f) }) };
      for (let i = 0; i < ts.length; i++) {
        const sideName = i < nL ? 'left' : 'right', other = i < nL ? 'right' : 'left', have = trays[sideName][ts[i]] || 0;
        if (trays[other][ts[i]]) return { ok: false, text: t('match.wrongSide', { f: pf(ts[i]) }) };
        if (have !== r.answer[i]) return { ok: false, text: t(sideName === 'left' ? 'match.needLeft' : 'match.needRight', { n: r.answer[i], f: pf(ts[i]), m: have }) };
      }
      return { ok: true, text: t('match.ok') };
    }
    /** Does the typed equation describe the trays? -> { ok, text } */
    function typedMatch() {
      if (!typed) return { ok: false, text: t('match.type') };
      const p = R.parseEquation(typed);
      if (p.error) return { ok: false, text: t('own.' + p.error, { bad: p.bad || '' }) };
      const nP = p.reactants.length, want = { left: trays.left, right: trays.right };
      const got = { left: {}, right: {} };
      R.terms(p).forEach((f, i) => { const s = i < nP ? 'left' : 'right'; got[s][f] = (got[s][f] || 0) + p.coeffs[i]; });
      for (const s of ['left', 'right']) for (const f in got[s]) {
        const o = s === 'left' ? 'right' : 'left';
        if (!want[s][f] && want[o][f]) return { ok: false, text: t('match.wrongSide', { f: pf(f) }) };
        if (!want[s][f]) return { ok: false, text: t('match.notThere', { f: pf(f) }) };
        if (got[s][f] !== want[s][f]) return { ok: false, text: t('match.count', { f: pf(f) }) };
      }
      for (const s of ['left', 'right']) for (const f in want[s]) if (want[s][f] && !got[s][f]) return { ok: false, text: t('match.missing', { f: pf(f) }) };
      return { ok: true, text: t('match.okTyped') };
    }
    const match = () => (mode === 'pictures' ? trayMatch() : typedMatch());

    // ---------------------------------------------------------------------------------- drawing
    function layout(w, h) {
      const top = goalEl ? goalEl.offsetTop + goalEl.offsetHeight + 8 : 10;
      const eqH = 34, shelfH = mode === 'pictures' ? Math.min(110, Math.max(76, h * 0.2)) : 0;
      const trayTop = top + eqH, trayBot = h - shelfH - 12;
      const aw = Math.min(54, w * 0.1), trayW = (w - 24 - aw) / 2, trayH = Math.max(60, trayBot - trayTop);
      const left = { x: 12, y: trayTop, w: trayW, h: trayH }, right = { x: 12 + trayW + aw, y: trayTop, w: trayW, h: trayH };
      const n = shelf.length, cw = Math.min(130, (w - 24) / n);
      const cards = shelf.map((f, i) => ({ f, x: 12 + (w - 24 - cw * n) / 2 + cw * i, y: h - shelfH - 4, w: cw - 8, h: shelfH }));
      const inner = r0 => ({ x: r0.x + 8, y: r0.y + 24, w: r0.w - 16, h: r0.h - 28 });
      return { top, left, right, li: inner(left), ri: inner(right), cards, arrow: { x: 12 + trayW + aw / 2, y: trayTop + trayH / 2 }, eqY: top + eqH / 2 };
    }
    const groupsOf = sideName => Object.keys(trays[sideName]).filter(f => trays[sideName][f]).map(f => ({ f, n: trays[sideName][f] }));
    function draw(c, w, h) {
      if (w < 120 || h < 120 || !r) return;
      const P = colors();
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      geo = layout(w, h);
      // the equation (symbols to pictures) or the question (pictures to symbols)
      D.text(c, mode === 'pictures' ? W.eqText(r, r.answer) : t('pic.what'), w / 2, geo.eqY, { size: mode === 'pictures' ? 20 : 15, weight: 800, align: 'center', color: P.text });
      [[geo.left, 'tray.left'], [geo.right, 'tray.right']].forEach(([b, k]) => {
        D.rr(c, b.x, b.y, b.w, b.h, 16); c.fillStyle = P.card2; c.fill(); c.lineWidth = 2;
        c.strokeStyle = carry && hoverTray && hoverTray.b === b ? '#1F9D63' : P.line; c.stroke();
        D.text(c, t(k), b.x + b.w / 2, b.y + 14, { size: 13, weight: 800, align: 'center', color: P.muted });
      });
      D.arrow(c, geo.arrow.x - 16, geo.arrow.y, geo.arrow.x + 16, geo.arrow.y, P.muted, 5);
      const gl = groupsOf('left'), gr = groupsOf('right');
      const s = Math.max(1.5, Math.min(22, fit(geo.li, gl.length ? gl : [{ f: 'H2', n: 0 }]), fit(geo.ri, gr.length ? gr : [{ f: 'H2', n: 0 }])));
      geo.s = s; geo.mols = [];
      [['left', geo.li, gl], ['right', geo.ri, gr]].forEach(([sideName, rect, groups]) => {
        if (!groups.length) D.text(c, t(mode === 'pictures' ? 'pic.empty' : 'tray.emptyShort'), rect.x + rect.w / 2, rect.y + rect.h / 2, { size: 13, color: P.muted, align: 'center' });
        place(rect, groups, s).forEach(g => {
          g.at.forEach(p => { molecule(c, g.f, p.x, p.y, s); geo.mols.push({ side: sideName, f: g.f, x: p.x, y: p.y, rr: Math.max(size(g.f).w, size(g.f).h) * s / 2 }); });
          // the count shows only when building (it would give the answer away when reading the trays)
          if (mode === 'pictures') D.text(c, g.n + ' × ' + pf(g.f), g.label.x, g.label.y, { size: 12, weight: 700, align: 'center', color: P.text });
        });
      });
      // the shelf
      if (mode === 'pictures') geo.cards.forEach((k, i) => {
        D.rr(c, k.x, k.y, k.w, k.h, 12); c.fillStyle = P.card2; c.fill(); c.lineWidth = i === sel ? 3 : 2; c.strokeStyle = i === sel ? '#C99A00' : P.line; c.stroke();
        const z = size(k.f), ss = Math.min(12, (k.w - 12) / z.w, (k.h - 30) / z.h);
        molecule(c, k.f, k.x + k.w / 2, k.y + (k.h - 18) / 2, ss);
        D.text(c, pf(k.f), k.x + k.w / 2, k.y + k.h - 10, { size: 13, weight: 800, align: 'center', color: P.text });
      });
      if (carry) molecule(c, carry.f, carry.x, carry.y, s, 0.85);
    }

    // ---------------------------------------------------------------------------------- pointer and keys
    let hoverTray = null;
    const inRect = (x, y, b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    const trayAt = (x, y) => (inRect(x, y, geo.left) ? { side: 'left', b: geo.left } : inRect(x, y, geo.right) ? { side: 'right', b: geo.right } : null);
    function down(x, y) {
      if (!geo || mode !== 'pictures') return;
      const k = geo.cards.findIndex(b => inRect(x, y, b));
      if (k >= 0) { sel = k; carry = { f: geo.cards[k].f, x, y, from: null }; return; }
      const m = geo.mols.find(q => Math.hypot(x - q.x, y - q.y) <= Math.max(10, q.rr));
      if (m) { trays[m.side][m.f]--; carry = { f: m.f, x, y, from: m.side }; refresh(); }
    }
    function move(x, y) { if (carry) { carry.x = x; carry.y = y; hoverTray = trayAt(x, y); } }
    function up(x, y) {
      if (!carry) return;
      const c0 = carry; carry = null; hoverTray = null;
      const tr = trayAt(x, y);
      if (tr) addTo(tr.side, c0.f, 1);
      else { ctx.sfx('click'); refresh(); }
    }
    function key(e) {
      if (mode !== 'pictures') { if (e.key.toLowerCase() === 'd') { e.preventDefault(); const s = describe(); ctx.announce(s); ctx.say(s); } return; }
      const n = shelf.length, k = e.key.toLowerCase();
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); sel = (sel + (e.key === 'ArrowRight' ? 1 : n - 1)) % n; ctx.announce(W.name(shelf[sel]) + ' (' + pf(shelf[sel]) + ')'); }
      else if (k === 's' || k === 'm') { e.preventDefault(); const sideName = k === 's' ? 'left' : 'right'; addTo(sideName, shelf[sel], e.shiftKey ? -1 : 1); ctx.announce(t('pic.trayNow', { tray: t(sideName === 'left' ? 'tray.left' : 'tray.right'), list: trayWords(sideName) })); }
      else if (k === 'd') { e.preventDefault(); const s = describe(); ctx.announce(s); ctx.say(s); }
    }

    // ---------------------------------------------------------------------------------- words and the side panel
    const trayWords = sideName => { const g = groupsOf(sideName); return g.length ? g.map(x => W.molWord(x.n, x.f)).join(', ') : t('tray.emptyShort'); };
    function atomWords(sideName) {
      const tot = {};
      groupsOf(sideName).forEach(g => { const c = R.parseFormula(g.f); for (const e in c) tot[e] = (tot[e] || 0) + c[e] * g.n; });
      return Object.keys(tot).map(e => t('say.atoms', { n: tot[e], el: W.elName(e) })).join(', ');
    }
    function describe() {
      const out = [mode === 'pictures' ? t('pic.goalSay', { eq: W.eqText(r, r.answer) }) : t('pic.what')];
      // pictures to symbols: the trays in words name each molecule by its atoms, never by its formula or its count
      if (mode === 'pictures') out.push(t('say.leftTray', { list: trayWords('left') }), t('say.rightTray', { list: trayWords('right') }));
      else out.push(t('say.leftTray', { list: shapeWords('left') }), t('say.rightTray', { list: shapeWords('right') }));
      return out.join(' ');
    }
    function shapeWords(sideName) {
      // each molecule in turn, by its atoms (what a sighted student reads from the lettered balls)
      const parts = [];
      groupsOf(sideName).forEach(g => { for (let k = 0; k < g.n; k++) parts.push(t('say.molAtoms', { list: R.atomsOf(g.f).join(' ') })); });
      return parts.join('; ');
    }
    /** Coefficient times subscript, for each substance, side by side. */
    function countBreakdown() {
      const rowsFor = groups => groups.map(g => { const c = R.parseFormula(g.f); return g.n + ' × ' + pf(g.f) + ': ' + Object.keys(c).map(e => `${e} ${g.n} × ${c[e]} = ${g.n * c[e]}`).join(', '); });
      let gl, gr;
      if (mode === 'pictures') { gl = groupsOf('left'); gr = groupsOf('right'); }
      else {
        const p = typed ? R.parseEquation(typed) : null;
        if (!p || p.error) return null;
        const nP = p.reactants.length;
        gl = p.reactants.map((f, i) => ({ f, n: p.coeffs[i] })); gr = p.products.map((f, i) => ({ f, n: p.coeffs[i + nP] }));
      }
      const tot = groups => { const o = {}; groups.forEach(g => { const c = R.parseFormula(g.f); for (const e in c) o[e] = (o[e] || 0) + c[e] * g.n; }); return Object.keys(o).map(e => `${e} ${o[e]}`).join(', ') || '0'; };
      return { left: rowsFor(gl), right: rowsFor(gr), lt: tot(gl), rt: tot(gr) };
    }
    function build() {
      const pm = ctx.panel(t('panel.pictureMode'));
      side.modePanel = pm;
      side.mode = ctx.seg(pm, { label: t('panel.pictureMode'), value: mode, items: [{ id: 'pictures', text: t('pic.toPictures') }, { id: 'symbols', text: t('pic.toSymbols') }], change: v => { if (lock.mode) return; mode = v; setRecipe(r); } });
      const row = el('div', { class: 'row' }); pm.appendChild(row);
      side.next = ctx.button(row, t('pic.next'), () => { if (!lock.recipe) use(pick + 1); }); side.next.setAttribute('data-k', 'next');

      const pb = ctx.panel(t('panel.shelf'));
      side.shelfPanel = pb;
      side.shelf = el('div', { class: 'rk-shelf', 'data-k': 'shelf' });
      pb.append(side.shelf, el('p', { class: 'meta', style: 'margin:0', text: t('keys.picture') }));

      const pw = ctx.panel(t('panel.write'));
      side.writePanel = pw;
      side.typed = el('input', { type: 'text', id: 'rk-typed', class: 'rk-ans wide', 'data-k': 'typed', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: '2 H2 + O2 -> 2 H2O' });
      const commit = () => { typed = side.typed.value.trim(); refresh(); };
      side.typed.addEventListener('change', commit);
      side.typed.addEventListener('keydown', e => { if (e.key === 'Enter') commit(); });
      pw.append(el('label', { for: 'rk-typed', class: 'rk-field' }, [el('span', { text: t('pic.typeLabel') }), side.typed]));

      const pc = ctx.panel(t('panel.count'));
      side.count = el('div', { class: 'rk-count', 'data-k': 'count' });
      pc.appendChild(side.count);
      const r2 = el('div', { class: 'row' }); pc.appendChild(r2);
      side.check = ctx.button(r2, t('pic.check'), () => { const m = match(); side.checkOut.textContent = m.text; side.checkOut.className = 'rk-out ' + (m.ok ? 'ok' : 'no'); ctx.announce(m.text); ctx.say(m.text); ctx.sfx(m.ok ? 'win' : 'hit'); });
      side.check.setAttribute('data-k', 'match');
      side.describe = ctx.button(r2, t('ctl.describe'), () => { const s = describe(); side.said.textContent = s; ctx.announce(s); ctx.say(s); });
      side.describe.setAttribute('data-k', 'describe');
      side.checkOut = el('p', { class: 'rk-out', 'data-k': 'match-out' });
      side.said = el('p', { class: 'meta', style: 'margin:0' });
      pc.append(side.checkOut, side.said);
    }
    function refresh() {
      if (!side.shelf || !r) return;
      side.mode.set(mode);
      side.modePanel.hidden = lock.mode && lock.recipe;
      side.next.hidden = lock.recipe;
      side.shelfPanel.hidden = mode !== 'pictures';
      side.writePanel.hidden = mode !== 'symbols';
      side.check.hidden = !!ctx.level;
      // the shelf's rows: a substance, how many in each tray, buttons to add and take away
      side.shelf.replaceChildren(...shelf.map(f => {
        const what = W.name(f) + ' (' + pf(f) + ')';
        const cell = sideName => el('span', { class: 'rk-spin' }, [
          el('button', { type: 'button', 'data-k': `take-${sideName}-${f}`, 'aria-label': t('pic.take', { what, tray: t('tray.' + sideName) }), text: '−', disabled: !trays[sideName][f], onclick: () => addTo(sideName, f, -1) }),
          el('b', { class: 'rk-n', text: String(trays[sideName][f] || 0) }),
          el('button', { type: 'button', 'data-k': `add-${sideName}-${f}`, 'aria-label': t('pic.add', { what, tray: t('tray.' + sideName) }), text: '+', onclick: () => addTo(sideName, f, 1) }),
        ]);
        return el('div', { class: 'rk-shelfrow' }, [el('b', { class: 'rk-f', text: pf(f) }), cell('left'), cell('right')]);
      }));
      side.shelf.prepend(el('div', { class: 'rk-shelfrow head' }, [el('span'), el('span', { text: t('tray.leftShort') }), el('span', { text: t('tray.rightShort') })]));
      const b = countBreakdown();
      side.count.replaceChildren();
      if (!b) side.count.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t(mode === 'pictures' ? 'count.none' : 'count.type') }));
      else side.count.append(
        el('div', {}, [el('b', { text: t('tray.leftShort') }), ...b.left.map(s => el('p', { class: 'meta', style: 'margin:0', text: s })), el('p', { style: 'margin:0', text: t('count.total', { list: b.lt }) })]),
        el('div', {}, [el('b', { text: t('tray.rightShort') }), ...b.right.map(s => el('p', { class: 'meta', style: 'margin:0', text: s })), el('p', { style: 'margin:0', text: t('count.total', { list: b.rt }) })]));
      stageEl && stageEl.canvas.setAttribute('aria-label', t('bench.picture') + ' ' + describe());
    }

    build();
    let stageEl = null;
    use(0);
    stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.picture') });
    refresh();
    return {
      stop() { stageEl.stop(); },
      match, state: () => ({ mode, trays: JSON.parse(JSON.stringify(trays)), typed }),
      set(o) {
        Object.assign(lock, o.lock || {});
        if (o.mode) mode = o.mode;
        if (o.recipe) setRecipe(R.recipe(o.recipe)); else setRecipe(r);
      },
      ask: A.ask, answers: A.answers,
      debug: () => ({ mode, recipe: r.id, answer: r.answer.slice(), eq: { reactants: r.reactants, products: r.products }, shelf: shelf.slice(), trays: JSON.parse(JSON.stringify(trays)), typed, sel, lock: { ...lock },
        match: match(), described: describe(), count: countBreakdown(),
        geo: geo && { left: geo.left, right: geo.right, cards: geo.cards.map(k => ({ f: k.f, x: k.x, y: k.y, w: k.w, h: k.h })), mols: geo.mols.map(m => ({ side: m.side, f: m.f, x: Math.round(m.x), y: Math.round(m.y) })) } }),
    };
  }

  // ================================================================================================ challenges
  const seedFor = idx => (Number.isFinite(+PARAMS.seed) && PARAMS.seed !== '' ? (+PARAMS.seed * 31 + idx) >>> 0 : Math.floor(Math.random() * 4294967296));
  /** A balanced and simplest equation on the bench, or what is still off. */
  function balanceCheck(ctx, i, okKey) {
    const t = ctx.t, W = makeWords(t), { eq, coeffs } = i.state();
    if (coeffs.some(k => !k)) return { ok: false, text: t('check.zero') };
    if (!R.isBalanced(eq, coeffs)) {
      const row = R.count(eq, coeffs).find(r => r.diff);
      return { ok: false, text: t('check.off', { el: W.elName(row.el), l: row.left, r: row.right }) };
    }
    if (!R.isSimplest(coeffs)) return { ok: false, text: t('check.simplest', { g: R.gcd(coeffs) }) };
    return { ok: true, text: t(okKey || 'ok.balanced', { eq: W.eqText(eq, coeffs) }) };
  }
  const coachHint = (t, ctx, i) => coachText(t, makeWords(t), i.state().eq, i.state().coeffs);
  const VIEW = { lock: { recipe: true }, hide: { status: true } };

  /** A challenge with a recipe drawn when it opens (a new one each time; the same for a class when a lesson gives ?seed=). */
  function drawnLevel(id, idx, o) {
    const L = { id, screen: 'recipe-book', q: null };
    L.goal = t => { L.q = R.generate({ ...o, seed: seedFor(idx) }); return t('goal.' + id, { eq: makeWords(t).eqText(L.q) }); };
    L.setup = (ctx, i) => i.set({ ...VIEW, eq: { reactants: L.q.reactants, products: L.q.products, id: L.q.id, states: L.q.states }, start: 1 });
    L.check = (ctx, i) => balanceCheck(ctx, i);
    L.hint = coachHint;
    return L;
  }

  const KINDQ = ['combine', 'split', 'burn'];
  const LEVELS = [
    { id: 'firstBalance', screen: 'first-dishes',
      setup: (ctx, i) => i.set({ ...VIEW, recipe: 'splitwater', helper: 'scales', start: 1 }),
      check: (ctx, i) => balanceCheck(ctx, i), hint: coachHint },
    { id: 'noHelpers', screen: 'first-dishes',
      setup: (ctx, i) => i.set({ lock: { recipe: true, helper: true, hide: true }, hide: { status: true }, recipe: 'ammonia', helper: 'none', hideMol: true, start: 1 }),
      check: (ctx, i) => balanceCheck(ctx, i), hint: coachHint },
    { id: 'countAtoms', screen: 'first-dishes',
      setup: (ctx, i) => {
        i.set({ lock: { recipe: true, dials: true, helper: true, hide: true }, hide: { status: true, mass: true }, recipe: 'propane', coeffs: [1, 5, 3, 4], helper: 'none', hideMol: true });
        i.ask([{ label: ctx.t('ask.c'), key: 'C' }, { label: ctx.t('ask.h'), key: 'H' }, { label: ctx.t('ask.o'), key: 'O' }]);
      },
      check: (ctx, i) => {
        const t = ctx.t, a = i.answers().map(numOf);
        if (a.some(v => v == null)) return { ok: false, text: t('check.answerAll') };
        const want = [['C', 3], ['H', 8], ['O', 10]];
        for (let k = 0; k < 3; k++) if (a[k] !== want[k][1]) return { ok: false, text: t('check.countEl', { el: t('el.' + want[k][0]) }) };
        return { ok: true, text: t('ok.countAtoms') };
      } },
    { id: 'subOrCoef', screen: 'first-dishes',
      setup: (ctx, i) => {
        const t = ctx.t;
        i.set({ lock: { recipe: true, dials: true }, hide: { status: true }, recipe: 'water', coeffs: [2, 1, 2] });
        i.ask([
          { label: t('ask.sc1'), key: 'sc1', choices: [{ id: 'coef', text: '2 H₂O' }, { id: 'sub', text: 'H₄O₂' }] },
          { label: t('ask.sc2'), key: 'sc2', choices: [{ id: 'more', text: t('ask.sc2a') }, { id: 'other', text: t('ask.sc2b') }] },
          { label: t('ask.sc3'), key: 'sc3', choices: [{ id: 'big', text: t('ask.sc3a') }, { id: 'small', text: t('ask.sc3b') }] },
          { label: t('ask.sc4'), key: 'sc4', choices: [{ id: 'three', text: t('ask.sc4a') }, { id: 'one', text: t('ask.sc4b') }] },
        ]);
      },
      check: (ctx, i) => {
        const t = ctx.t, a = i.answers();
        if (a.some(x => !x)) return { ok: false, text: t('check.pickAll') };
        const right = ['coef', 'other', 'big', 'three'];
        const k = a.findIndex((x, j) => x !== right[j]);
        return k < 0 ? { ok: true, text: t('ok.subOrCoef') } : { ok: false, text: t('check.sc' + (k + 1)) };
      } },
    drawnLevel('threeTerms', 5, { terms: 3, maxCoeff: 4, kinds: ['combine', 'split'] }),
    drawnLevel('fourTerms', 6, { terms: 4, maxCoeff: 7, minCoeff: 3 }),
    { id: 'simplest', screen: 'recipe-book',
      setup: (ctx, i) => i.set({ lock: { recipe: true, simplify: true }, hide: { status: true }, recipe: 'water', coeffs: [4, 2, 4] }),
      check: (ctx, i) => balanceCheck(ctx, i, 'ok.simplest'), hint: t => t('hint.simplest') },
    { id: 'burnIt', screen: 'recipe-book',
      setup: (ctx, i) => i.set({ ...VIEW, recipe: 'ethanol', start: 1 }),
      check: (ctx, i) => balanceCheck(ctx, i), hint: coachHint },
    { id: 'bubbles', screen: 'recipe-book',
      setup: (ctx, i) => {
        const t = ctx.t;
        i.set({ ...VIEW, recipe: 'bubbles', start: 0, showStates: true });
        i.ask([{ label: t('ask.gas'), key: 'gas', choices: ['CO2', 'O2', 'H2', 'H2O'].map(f => ({ id: f, text: pf(f) })) }]);
      },
      check: (ctx, i) => {
        const b = balanceCheck(ctx, i);
        if (!b.ok) return b;
        const g = i.answers()[0];
        if (!g) return { ok: false, text: ctx.t('check.gasPick') };
        return g === 'CO2' ? { ok: true, text: ctx.t('ok.bubbles') } : { ok: false, text: ctx.t('check.gas') };
      }, hint: (t, ctx, i) => coachHint(t, ctx, i) + ' ' + t('hint.bubbles') },
    { id: 'whichKind', screen: 'recipe-book', q: null,
      goal(t) {
        const rand = R.rng(seedFor(10)), pickOf = k => { const pool = R.RECIPES.filter(r => r.kind === k && r.grade <= 8 && !r.everyday); return pool[Math.floor(rand() * pool.length)]; };
        const qs = KINDQ.map(pickOf);
        for (let k = qs.length - 1; k > 0; k--) { const j = Math.floor(rand() * (k + 1)); [qs[k], qs[j]] = [qs[j], qs[k]]; }
        this.q = qs;
        return t('goal.whichKind');
      },
      setup(ctx, i) {
        const t = ctx.t, W = makeWords(t), q = this.q;
        i.set({ lock: { recipe: true, dials: true }, hide: { status: true }, eq: { reactants: q[0].reactants, products: q[0].products, id: q[0].id }, coeffs: q[0].answer });
        i.ask(q.map((r, k) => ({ label: W.eqText(r, r.answer), key: 'kind' + k, choices: KINDQ.map(id => ({ id, text: t('kind.' + id) })) })));
      },
      check(ctx, i) {
        const a = i.answers();
        if (a.some(x => !x)) return { ok: false, text: ctx.t('check.pickAll') };
        const k = a.findIndex((x, j) => x !== this.q[j].kind);
        return k < 0 ? { ok: true, text: ctx.t('ok.whichKind') } : { ok: false, text: ctx.t('check.kind.' + this.q[k].kind) };
      },
      hint: t => t('hint.whichKind') },
    { id: 'weighProof', screen: 'watch-it',
      setup: (ctx, i) => { i.set({ recipe: 'methane', lockRecipe: true, hide: { after: true } }); i.ask([{ label: ctx.t('ask.mass'), key: 'mass', numeric: true }]); },
      check: (ctx, i) => {
        const v = decOf(i.answers()[0] || '');
        if (v == null) return { ok: false, text: ctx.t('check.massType') };
        const want = R.sideMass(R.recipe('methane'), [1, 2, 1, 2], 'right');
        if (Math.abs(v - want) > 0.06) return { ok: false, text: ctx.t('check.mass') };
        if (!i.state().finished) return { ok: false, text: ctx.t('check.react') };
        return { ok: true, text: ctx.t('ok.weighProof', { m: fmt(want) }) };
      } },
    { id: 'fillTrays', screen: 'picture-it',
      setup: (ctx, i) => i.set({ mode: 'pictures', recipe: 'burnethane', lock: { mode: true, recipe: true } }),
      check: (ctx, i) => i.match() },
    { id: 'readTrays', screen: 'picture-it',
      setup: (ctx, i) => i.set({ mode: 'symbols', recipe: 'no2', lock: { mode: true, recipe: true } }),
      check: (ctx, i) => i.match() },
  ];

  Lab.app({
    id: 'reaction-kitchen',
    title: (() => { const l = (typeof BRB !== 'undefined' && BRB.user && BRB.user.lang) || 'en'; return (I18N[l] || I18N[l.split('-')[0]] || {}).title || I18N.en.title; })(),
    strings: I18N,
    about: ABOUT,
    hero,
    screens: [
      { id: 'first-dishes', icon: '🥣', mount: mountBench('first-dishes') },
      { id: 'recipe-book', icon: '📖', mount: mountBench('recipe-book') },
      { id: 'watch-it', icon: '🔥', mount: mountWatch },
      { id: 'picture-it', icon: '🖼️', mount: mountPicture },
    ],
    levels: LEVELS,
  });
})();
