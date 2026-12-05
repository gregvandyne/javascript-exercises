// Slope Slide (labkit/activities/slope-slide): lines on a coordinate grid.
// Screens: Slope (two points, the rise and run triangle, the slope worked out, a second similar triangle, and a sled
// that slides down the line), Slope and intercept (set m and b, y = mx + b, typed into the equation or by handle),
// Point and slope (a point and a slope, y - y1 = m(x - x1)) and Rate of change (a story: the unit rate is the slope, the
// start value the intercept, a table and whether it is proportional). Every screen keeps lines to compare, has two
// point checkers, the reference lines y = x and y = -x, and can hide its equation.
// Nineteen challenges, easiest first. Each draws a fresh setup every time it is played (seeded: a test pins it with
// window.__brbTest.slopePin; a challenge already passed draws harder numbers), and its Check is the same for the same setup.
// Everything the pointer does, the keys and the side panel do too: 1 and 2 pick the handles, 3 and 4 the point
// checkers, the arrow keys move them; in a challenge that places points a cursor moves and Enter places one.
// The math is labkit/models/line.js (Line here); the shell is labkit/core/lab.js (Lab).
/* global Lab, Line, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const L = Line, N = 10;   // the grid: -N..N on both axes
  const MINUS = '−';
  const KEPT = ['#7B4FC9', '#E9813A', '#3C7FC9', '#C0392B'];
  const MAIN = '#1F9D63', TARGET = '#D9503F', PERP = '#0E8C8C', BIG = '#B5479B';

  // ------------------------------------------------------------------------------------------------ colors
  let palAt = 0, pal = null;
  function colors() {
    const now = performance.now();
    if (pal && now - palAt < 500) return pal;
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    pal = { card: v('--card'), card2: v('--card-2'), line: v('--line'), text: v('--text'), muted: v('--muted'), bg: v('--bg'), ok: v('--ok') };
    palAt = now;
    return pal;
  }
  const neg = s => String(s).replace(/-/g, MINUS);
  const ft = f => neg(L.fracText(f));
  const pt = p => `(${neg(p[0])}, ${neg(p[1])})`;

  // ------------------------------------------------------------------------------------------------ the equation
  /** A number or fraction as DOM: 3, −2, or a stacked ½. sign: false leaves the minus off (the caller writes it). */
  function num(el, f, sign) {
    const n = sign === false ? Math.abs(f.n) : f.n;
    if (f.d === 1) return el('span', { text: neg(n) });
    return el('span', { class: 'ss-frac-wrap' }, [n < 0 ? el('span', { text: MINUS }) : null, el('span', { class: 'ss-frac' }, [el('span', { text: String(Math.abs(n)) }), el('span', { text: String(f.d) })])]);
  }
  /** "mx" as DOM: x, −x, 2x, ½x. */
  function mx(el, m, v) {
    if (m.n === m.d) return [el('i', { text: v })];
    if (m.n === -m.d) return [el('span', { text: MINUS }), el('i', { text: v })];
    return [num(el, m), el('i', { text: v })];
  }
  /** " + b" or " − b" as DOM ([] for 0). */
  function plus(el, b) {
    if (b.n === 0) return [];
    return [el('span', { class: 'ss-op', text: b.n < 0 ? MINUS : '+' }), num(el, b, false)];
  }
  /** y = mx + b (or x = c, y = c) as DOM. */
  function slopeIntercept(el, Ln) {
    if (!Ln) return [el('span', { text: '…' })];
    if (Ln.vertical) return [el('i', { text: 'x' }), el('span', { class: 'ss-op', text: '=' }), el('span', { text: neg(Ln.x) })];
    const parts = [el('i', { text: 'y' }), el('span', { class: 'ss-op', text: '=' })];
    if (Ln.m.n === 0) return parts.concat(num(el, Ln.b));
    return parts.concat(mx(el, Ln.m, 'x'), plus(el, Ln.b));
  }
  /** y − y1 = m(x − x1) as DOM. */
  function pointSlope(el, p, m) {
    const side = (v, c) => (c === 0 ? [el('i', { text: v })] : [el('i', { text: v }), el('span', { class: 'ss-op', text: c > 0 ? MINUS : '+' }), el('span', { text: String(Math.abs(c)) })]);
    const left = side('y', p[1]);
    if (m.n === 0) return left.concat([el('span', { class: 'ss-op', text: '=' }), el('span', { text: '0' })]);
    const right = p[0] === 0 ? side('x', 0) : [el('span', { text: '(' }), ...side('x', p[0]), el('span', { text: ')' })];
    const coef = m.n === m.d ? [] : m.n === -m.d ? [el('span', { text: MINUS })] : [num(el, m)];
    return left.concat([el('span', { class: 'ss-op', text: '=' })], coef, right);
  }
  /** The same, as words for a screen reader and the challenges' text: "y = 1/2x + 3". */
  const sayLine = Ln => neg(Ln ? L.equationText(Ln) : '');
  const sayPS = (p, m) => {
    const side = (v, c) => (c === 0 ? v : `${v} ${c > 0 ? '-' : '+'} ${Math.abs(c)}`);
    if (m.n === 0) return neg(`${side('y', p[1])} = 0`);
    const coef = m.n === m.d ? '' : m.n === -m.d ? '-' : L.fracText(m);
    return neg(`${side('y', p[1])} = ${coef}${p[0] === 0 ? 'x' : `(${side('x', p[0])})`}`);
  };
  const line = (m, b) => ({ m, b: L.frac(b) });

  // ------------------------------------------------------------------------------------------------ the hero
  function hero(c, w, h, time) {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#3C7FC9'); g.addColorStop(0.55, '#4FA3C9'); g.addColorStop(1, '#66C792');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,0.16)'; c.lineWidth = 1;
    const s = Math.max(18, Math.min(w, h) / 9);
    for (let x = (w / 2) % s; x < w; x += s) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
    for (let y = (h / 2) % s; y < h; y += s) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    const lines = [[0.5, 0.1, '#FFD23F'], [-1, 0.6, '#FFFDF2'], [2, 0.25, '#FF7A59']];
    lines.forEach(([m, fy, col], i) => {
      const y0 = h * fy + Math.sin(time * 0.4 + i) * 6;
      c.strokeStyle = col; c.lineWidth = 4; c.lineCap = 'round';
      const dx = w, dy = -m * w * 0.25;
      c.beginPath(); c.moveTo(0, y0 + h * 0.4 - dy / 2); c.lineTo(dx, y0 + h * 0.4 + dy / 2); c.stroke();
      const u = ((time * 0.12 * (1 + Math.abs(m) * 0.5) + i * 0.33) % 1), sx = u * w, sy = y0 + h * 0.4 - dy / 2 + dy * u;
      c.fillStyle = col; c.beginPath(); c.arc(sx, sy - 9, 8, 0, Math.PI * 2); c.fill();
    });
    const shade = c.createLinearGradient(0, h * 0.5, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.35)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
  }

  // ------------------------------------------------------------------------------------------------ a screen
  const STORIES = { shop: { rise: 2, run: 1, b: 0 }, walk: { rise: 3, run: 2, b: 0 }, fare: { rise: 2, run: 1, b: 3 } };
  function mount(mode) {
    return function (ctx) {
      const t = ctx.t, el = ctx.el;
      const kind = mode === 'rate' ? 'intercept' : mode;   // the rate screen moves like Slope and intercept
      // state: the points (whole numbers), the slope as rise and run, kept lines, the point checkers, marks
      let P = [-3, -1], Q = [3, 2];                  // Slope
      let rise = 1, run = 2, b = 1;                   // Slope and intercept, Rate of change: m = rise/run
      let A = [-2, 1];                                // Point and slope: the point
      let story = 'shop';
      if (mode === 'rate') ({ rise, run, b } = STORIES.shop);
      let kept = [], marks = [], target = null, hideMine = false, lock = false, canMark = false;
      let lockSlope = false, lockB = false, noDrag = false, tableXs = null, answersNow = [];
      const tools = [[5, -6], [-6, 5]];
      let cursor = [0, 0];
      const show = { triangle: true, numbers: true, tools: [kind !== 'slope', false], refs: false, eq: true, std: false, perp: false, table: mode === 'rate', edit: false, big: false, grid: true, lines: true };
      const big = { k: 2, at: null, hideRise: false };   // at: steps from the first point (null: start at the second point)
      let drag = null, sled = null, focus = 'h0';
      const geo = { w: 1, h: 1, cx: 0, cy: 0, s: 20, top: 0 };

      const m = () => L.frac(rise, run);
      /** The line this screen is showing now (Line's { m, b } or { vertical, x }). */
      function current() {
        if (mode === 'slope') return L.lineThrough(P, Q);
        if (kind === 'intercept') return { m: m(), b: L.frac(b) };
        return L.fromPointSlope(A, m());
      }
      const handles = () => (mode === 'slope' ? [P, Q] : kind === 'intercept' ? [[0, b], [run, b + rise]] : [A, [A[0] + run, A[1] + rise]]);
      const canDrag = i => !lock && !hideMine && !noDrag && !(i === 1 && lockSlope && mode !== 'slope') && !(i === 0 && lockB && kind === 'intercept');
      /** The line marks and point checkers are judged against: a challenge's red line, else this screen's own. */
      const refLine = () => (target && target.line) || (hideMine ? null : current());

      // geometry: square cells, the grid centred in the stage (under a challenge's goal card)
      function layout(w, h) {
        geo.w = w; geo.h = h; geo.top = ctx.level ? 88 : 8;
        const avail = Math.min(w - 16, h - geo.top - 16);
        geo.s = Math.max(10, Math.floor(avail / (2 * N + 1.4)));
        geo.cx = w / 2; geo.cy = geo.top + (h - geo.top) / 2;
      }
      const X = x => geo.cx + x * geo.s, Y = y => geo.cy - y * geo.s;
      const gx = px => Math.round((px - geo.cx) / geo.s), gy = py => Math.round((geo.cy - py) / geo.s);
      const clampN = v => Math.max(-N, Math.min(N, v));

      // ---------------------------------------------------------------------------------------------- changes
      function setRiseRun(r, u) {
        if (u === 0) { ctx.toast(t('toast.runZero')); return false; }
        if (u < 0) { r = -r; u = -u; }
        rise = r; run = u; return true;
      }
      function changed() { sled = null; refresh(); }
      function keep() {
        const Ln = current();
        if (!Ln) return;
        if (kept.length >= 4) kept.shift();
        kept.push(Ln); ctx.announce(t('say.kept', { eq: sayLine(Ln) })); ctx.sfx('click'); refresh();
      }
      const toolSay = j => { const ref = refLine(), on = ref && L.onLine(ref, tools[j]); return t(on ? 'say.toolOn' : 'say.toolAt', { n: j + 1, x: neg(tools[j][0]), y: neg(tools[j][1]) }); };
      function toggleMark(p) {
        const k = marks.findIndex(q => q[0] === p[0] && q[1] === p[1]);
        if (k >= 0) marks.splice(k, 1); else if (marks.length < 8) marks.push(p);
        const ref = target && target.line;
        ctx.announce(t(k >= 0 ? 'say.unmarked' : !ref ? 'say.mark' : L.onLine(ref, p) ? 'say.markOn' : 'say.markOff', { x: neg(p[0]), y: neg(p[1]) }));
        ctx.sfx('click'); refresh();
      }

      // ---------------------------------------------------------------------------------------------- the pointer
      function down(x, y) {
        drag = null;
        const hit = p => Math.hypot(X(p[0]) - x, Y(p[1]) - y) < Math.max(18, geo.s * 0.8);
        const hs = handles();
        for (let i = hs.length - 1; i >= 0; i--) if (canDrag(i) && hit(hs[i])) { drag = { kind: 'h', i }; focus = 'h' + i; return; }
        for (let j = 1; j >= 0; j--) if (show.tools[j] && hit(tools[j])) { drag = { kind: 'tool', j }; focus = 't' + j; return; }
        if (canMark) drag = { kind: 'mark', x, y };
      }
      function move(x, y, e, dragging) {
        if (!drag || !dragging) return;
        const p = [clampN(gx(x)), clampN(gy(y))];
        if (drag.kind === 'tool') { tools[drag.j] = p; showTools(); return; }
        if (drag.kind !== 'h') return;
        moveHandle(drag.i, p);
      }
      function moveHandle(i, p) {
        if (mode === 'slope') {
          const other = i === 0 ? Q : P;
          if (p[0] === other[0] && p[1] === other[1]) return;
          if (i === 0) P = p; else Q = p;
        } else if (kind === 'intercept') {
          if (i === 0) { b = p[1]; } else if (p[0] !== 0) setRiseRun(p[1] - b, p[0]);
        } else {
          if (i === 0) { A = p; } else if (p[0] !== A[0]) setRiseRun(p[1] - A[1], p[0] - A[0]);
        }
        changed();
      }
      function up(x, y) {
        const d = drag; drag = null;
        if (!d) return;
        if (d.kind === 'mark' && Math.hypot(x - d.x, y - d.y) < 8) { const p = [clampN(gx(x)), clampN(gy(y))]; cursor = p; toggleMark(p); return; }
        if (d.kind === 'tool') { ctx.announce(toolSay(d.j)); return; }
        if (d.kind === 'h') ctx.announce(t('say.now', { eq: sayLine(current()) }));
      }
      function key(e) {
        if (e.key === 'Tab') return;
        if (/^[1-4]$/.test(e.key)) {
          e.preventDefault();
          const k = +e.key;
          if (k <= 2) {
            if (canMark) { focus = 'c'; ctx.announce(cursorSay()); return; }
            focus = 'h' + (k - 1); ctx.announce(t(canDrag(k - 1) ? 'say.handle' + (k - 1) + '.' + kind : 'say.locked'));
            return;
          }
          const j = k - 3;
          if (!show.tools[j]) { show.tools[j] = true; if (side.toolCk) side.toolCk[j].checked = true; refresh(); }
          focus = 't' + j; ctx.announce(toolSay(j));
          return;
        }
        if (canMark && focus === 'c' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggleMark(cursor.slice()); return; }
        const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
        if (!mv) return;
        e.preventDefault();
        if (focus[0] === 't') {
          const j = +focus[1];
          tools[j] = [clampN(tools[j][0] + mv[0]), clampN(tools[j][1] + mv[1])];
          showTools(); ctx.announce(toolSay(j)); return;
        }
        if (focus === 'c') { cursor = [clampN(cursor[0] + mv[0]), clampN(cursor[1] + mv[1])]; ctx.announce(cursorSay()); return; }
        const i = +focus[1];
        if (!canDrag(i)) { ctx.announce(t('say.locked')); return; }
        const h0 = handles()[i];
        moveHandle(i, [clampN(h0[0] + (kind === 'intercept' && i === 0 ? 0 : mv[0])), clampN(h0[1] + mv[1])]);
        ctx.announce(sayLine(current()));
      }
      const cursorSay = () => t(marks.some(q => q[0] === cursor[0] && q[1] === cursor[1]) ? 'say.cursorMarked' : 'say.cursor', { x: neg(cursor[0]), y: neg(cursor[1]) });

      // ---------------------------------------------------------------------------------------------- drawing
      /** The line across the grid, clipped to it. */
      function drawLine(c, Ln, color, width, dash) {
        if (!Ln) return;
        c.save(); c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round';
        if (dash) c.setLineDash(dash);
        c.beginPath();
        if (Ln.vertical) { c.moveTo(X(Ln.x), Y(N)); c.lineTo(X(Ln.x), Y(-N)); }
        else {
          const mv = L.fracValue(Ln.m), bv = L.fracValue(Ln.b);
          // where it meets the grid's edges
          const pts = [];
          for (const x of [-N, N]) { const y = mv * x + bv; if (y >= -N - 1e-9 && y <= N + 1e-9) pts.push([x, y]); }
          if (mv !== 0) for (const y of [-N, N]) { const x = (y - bv) / mv; if (x > -N && x < N) pts.push([x, y]); }
          if (pts.length < 2) { c.restore(); return; }
          pts.sort((p, q) => p[0] - q[0]);
          c.moveTo(X(pts[0][0]), Y(pts[0][1])); c.lineTo(X(pts[pts.length - 1][0]), Y(pts[pts.length - 1][1]));
        }
        c.stroke(); c.restore();
      }
      function dot(c, p, color, r, ring) {
        c.beginPath(); c.arc(X(p[0]), Y(p[1]), r, 0, Math.PI * 2); c.fillStyle = color; c.fill();
        if (ring) { c.lineWidth = 3; c.strokeStyle = ring; c.stroke(); }
      }
      const focused = () => ctx.stageEl && document.activeElement === ctx.stageEl.canvas;
      function draw(c, w, h, dt) {
        if (w !== geo.w || h !== geo.h) layout(w, h);
        const Pc = colors();
        c.fillStyle = Pc.bg; c.fillRect(0, 0, w, h);
        // the grid
        const s = geo.s;
        Lab.draw.rr(c, X(-N) - 6, Y(N) - 6, 2 * N * s + 12, 2 * N * s + 12, 10); c.fillStyle = Pc.card; c.fill();
        c.lineWidth = 1; c.strokeStyle = Pc.line;
        // the grid lines (hidden: the axes alone, with small ticks to count by)
        for (let k = -N; k <= N; k++) {
          if (show.grid) {
            c.beginPath(); c.moveTo(X(k), Y(N)); c.lineTo(X(k), Y(-N)); c.stroke();
            c.beginPath(); c.moveTo(X(-N), Y(k)); c.lineTo(X(N), Y(k)); c.stroke();
          } else if (k) {
            c.beginPath(); c.moveTo(X(k), Y(0) - 4); c.lineTo(X(k), Y(0) + 4); c.moveTo(X(0) - 4, Y(k)); c.lineTo(X(0) + 4, Y(k)); c.stroke();
          }
        }
        c.lineWidth = 2; c.strokeStyle = Pc.text;
        c.beginPath(); c.moveTo(X(-N), Y(0)); c.lineTo(X(N), Y(0)); c.moveTo(X(0), Y(N)); c.lineTo(X(0), Y(-N)); c.stroke();
        Lab.draw.text(c, 'x', X(N) - 4, Y(0) - 10, { size: 13, weight: 800, align: 'right', color: Pc.text });
        Lab.draw.text(c, 'y', X(0) + 8, Y(N) + 8, { size: 13, weight: 800, color: Pc.text });
        if (show.numbers) {
          const step = s < 16 ? 5 : s < 24 ? 2 : 1;
          for (let k = -N; k <= N; k++) {
            if (k === 0 || k % step) continue;
            Lab.draw.text(c, neg(k), X(k), Y(0) + 11, { size: 10, weight: 700, align: 'center', color: Pc.muted });
            Lab.draw.text(c, neg(k), X(0) - 5, Y(k), { size: 10, weight: 700, align: 'right', color: Pc.muted });
          }
        }
        // the reference lines y = x and y = -x
        if (show.refs) {
          drawLine(c, line(L.frac(1), 0), Pc.muted, 2, [3, 5]); drawLine(c, line(L.frac(-1), 0), Pc.muted, 2, [3, 5]);
          Lab.draw.pill(c, X(N - 1.6), Y(N - 0.6), t('ref.yx'), Pc.muted, { size: 10 });
          Lab.draw.pill(c, X(N - 1.6), Y(-N + 0.6), t('ref.ynx'), Pc.muted, { size: 10 });
        }
        // kept lines, a challenge's target, then this screen's line
        // (with the lines hidden, the points stay: say where the line will go, then show it)
        if (show.lines) kept.forEach((Ln, i) => drawLine(c, Ln, KEPT[i % KEPT.length], 3, [10, 6]));
        if (target) { if (target.line) drawLine(c, target.line, TARGET, 4); (target.dots || []).forEach(p => dot(c, p, TARGET, 6)); }
        const Ln = current();
        if (!hideMine) {
          if (show.lines && show.perp && Ln && kind !== 'slope') drawLine(c, L.perpThrough(Ln, handles()[0]), PERP, 3, [8, 6]);
          if (show.lines) drawLine(c, Ln, MAIN, 4);
          if (show.lines && show.triangle && Ln && !Ln.vertical) {
            const [p, q] = handles();
            drawTri(c, p, mode === 'slope' ? [q[0] - p[0], q[1] - p[1]] : [run, rise], '#3C7FC9', '#E9813A', false);
          }
          const bt = bigTri();
          if (show.lines && bt && bt.S) drawTri(c, bt.S, [bt.run, bt.rise], BIG, BIG, big.hideRise);
          const hs = handles();
          hs.forEach((p, i) => {
            const isPoint = mode === 'slope' || i === 0;
            const ring = focus === 'h' + i && focused() ? '#FFD23F' : null;
            dot(c, p, isPoint ? Pc.text : Pc.card, isPoint ? 8 : 9, isPoint ? ring : MAIN);
            if (isPoint) {
              // the label sits away from the other handle (and the rise and run labels), inside the grid
              const o = hs[1 - i], sx = o[0] > p[0] || (o[0] === p[0] && p[0] < 0) ? -1 : 1, sy = o[1] > p[1] ? 1 : -1;
              const lx = Math.max(X(-N) + 34, Math.min(X(N) - 34, X(p[0]) + sx * 38)), ly = Math.max(Y(N) + 10, Math.min(Y(-N) - 10, Y(p[1]) + sy * 16));
              Lab.draw.pill(c, lx, ly, pt(p), Pc.text, { size: 11 });
            }
            else if (ring) dot(c, p, 'transparent', 13, ring);
          });
        }
        // marks: green on the line, grey off it; the keyboard's cursor
        const ref = refLine();
        marks.forEach(p => dot(c, p, ref && L.onLine(ref, p) ? '#1F9D63' : '#8C8C86', 7, '#fff'));
        if (canMark) {
          c.save(); c.strokeStyle = focused() && focus === 'c' ? '#FFD23F' : Pc.muted; c.lineWidth = 3; c.setLineDash([4, 3]);
          c.strokeRect(X(cursor[0]) - 11, Y(cursor[1]) - 11, 22, 22); c.restore();
        }
        tools.forEach((tp, j) => {
          if (!show.tools[j]) return;
          const on = ref && L.onLine(ref, tp), col = on ? '#1F9D63' : j ? '#C0392B' : '#7B4FC9';
          c.save(); c.strokeStyle = col; c.lineWidth = focus === 't' + j && focused() ? 4 : 2;
          c.beginPath(); c.arc(X(tp[0]), Y(tp[1]), 11, 0, Math.PI * 2); c.stroke();
          c.beginPath(); c.moveTo(X(tp[0]) - 16, Y(tp[1])); c.lineTo(X(tp[0]) + 16, Y(tp[1])); c.moveTo(X(tp[0]), Y(tp[1]) - 16); c.lineTo(X(tp[0]), Y(tp[1]) + 16); c.stroke(); c.restore();
          Lab.draw.pill(c, X(tp[0]), Y(tp[1]) + (tp[1] < -N + 2 ? -28 : 28), pt(tp) + (on ? ' ✓' : ''), col, { size: 12 });
        });
        if (sled && Ln && show.lines) drawSled(c, Ln, dt);
        if (!show.lines && !hideMine) Lab.draw.pill(c, X(N) - 52, Y(N) + 16, t('lines.hidden'), Pc.muted, { size: 11 });
      }
      /** A slope triangle: run along from p, then rise up or down. */
      function drawTri(c, p, r, runCol, riseCol, hideRise) {
        const corner = [p[0] + r[0], p[1]];
        c.save(); c.lineWidth = 3; c.setLineDash([6, 4]);
        c.strokeStyle = runCol; c.beginPath(); c.moveTo(X(p[0]), Y(p[1])); c.lineTo(X(corner[0]), Y(corner[1])); c.stroke();
        c.strokeStyle = riseCol; c.beginPath(); c.moveTo(X(corner[0]), Y(corner[1])); c.lineTo(X(corner[0]), Y(corner[1] + r[1])); c.stroke();
        c.restore();
        if (r[0]) Lab.draw.pill(c, (X(p[0]) + X(corner[0])) / 2, Y(p[1]) + (r[1] > 0 ? 16 : -16), t('tri.run', { n: neg(r[0]) }), runCol, { size: 11 });
        if (r[1]) Lab.draw.pill(c, X(corner[0]) + (r[0] > 0 ? 34 : -34), (Y(corner[1]) + Y(corner[1] + r[1])) / 2, hideRise ? t('tri.riseQ') : t('tri.rise', { n: neg(r[1]) }), riseCol, { size: 11 });
      }
      /** The second, similar triangle on the Slope screen: k times the line's smallest whole-number step, starting
       *  `at` steps from the first point, at first from the second point (the nearest start that fits on the grid). */
      function bigTri() {
        if (mode !== 'slope' || !show.big) return null;
        const Ln = current();
        if (!Ln || Ln.vertical || Ln.m.n === 0) return { none: true };
        const st = [Ln.m.d, Ln.m.n], k = big.k, at0 = big.at != null ? big.at : Math.round((Q[0] - P[0]) / st[0]);
        const fits = at => {
          const S = [P[0] + at * st[0], P[1] + at * st[1]], E = [S[0] + k * st[0], S[1] + k * st[1]];
          return [S, E].every(p => Math.abs(p[0]) <= N && Math.abs(p[1]) <= N) ? { S, E } : null;
        };
        for (let dd = 0; dd <= 2 * N; dd++) for (const at of [at0 + dd, at0 - dd]) { const f = fits(at); if (f) return Object.assign(f, { at, run: k * st[0], rise: k * st[1] }); }
        return { off: true };
      }
      /** The sled: it starts at the high end of the line and slides down, faster on a steeper line. */
      function drawSled(c, Ln, dt) {
        // reduced motion: no slide, the sled waits at the bottom end for two seconds
        if (sled.still) { drawSledAt(c, sled.still[0], sled.still[1], sled.still[2]); sled.t += dt; if (sled.t > 2) sled = null; return; }
        if (Ln.vertical) { sled.y -= dt * 9; if (sled.y < -N) sled = null; else drawSledAt(c, Ln.x, sled.y, -Math.PI / 2); return; }
        const mv = L.fracValue(Ln.m), bv = L.fracValue(Ln.b);
        if (mv === 0) { drawSledAt(c, sled.x, bv, 0); sled.t += dt; if (sled.t > 2) sled = null; return; }
        const speed = 9.8 * Math.abs(mv) / Math.sqrt(1 + mv * mv);   // a ramp's pull, no friction
        sled.v += speed * dt; sled.x += (mv > 0 ? -1 : 1) * sled.v * dt / Math.sqrt(1 + mv * mv);
        const y = mv * sled.x + bv;
        if (sled.x < -N || sled.x > N || y < -N || y > N) { sled = null; return; }
        drawSledAt(c, sled.x, y, Math.atan(mv));
      }
      function drawSledAt(c, x, y, ang) {
        c.save(); c.translate(X(x), Y(y)); c.rotate(-ang);
        Lab.draw.rr(c, -14, -14, 28, 10, 4); c.fillStyle = '#FF7A59'; c.fill();
        c.fillStyle = '#141414'; c.fillRect(-16, -4, 32, 3);
        c.beginPath(); c.arc(0, -22, 7, 0, Math.PI * 2); c.fillStyle = '#FFD23F'; c.fill();
        c.restore();
      }
      function slide() {
        const Ln = current();
        if (!Ln) return;
        if (Ln.vertical) { sled = ctx.reduce ? { still: [Ln.x, -N + 0.5, -Math.PI / 2], t: 0 } : { y: N, v: 0 }; ctx.announce(t('say.slideVertical')); return; }
        const mv = L.fracValue(Ln.m), bv = L.fracValue(Ln.b);
        if (mv === 0) { sled = { x: 0, t: 0 }; ctx.toast(t('toast.flat')); return; }
        // the high end, inside the grid
        let x = mv > 0 ? N : -N; const y = mv * x + bv;
        if (y > N) x = (N - bv) / mv; else if (y < -N) x = (-N - bv) / mv;
        sled = { x: x - (mv > 0 ? 0.01 : -0.01), v: 0 };
        if (ctx.reduce) {
          // the low end, inside the grid
          let lx = mv > 0 ? -N : N; const ly = mv * lx + bv;
          if (ly > N) lx = (N - bv) / mv; else if (ly < -N) lx = (-N - bv) / mv;
          sled = { still: [lx, mv * lx + bv, Math.atan(mv)], t: 0 };
        }
        ctx.announce(t(Math.abs(mv) >= 2 ? 'say.slideFast' : Math.abs(mv) <= 0.5 ? 'say.slideSlow' : 'say.slide'));
        ctx.sfx('click');
      }

      // ---------------------------------------------------------------------------------------------- the side panel
      const side = {};
      const numBox = (label, value, min, max, change) => {
        const id = 'n-' + Math.random().toString(36).slice(2, 7);
        const i = el('input', { id, type: 'number', min, max, step: 1, value, class: 'ss-num' });
        i.addEventListener('change', () => { const v = Math.round(+i.value); if (!Number.isFinite(v)) return; if (change(Math.max(min, Math.min(max, v))) === false) refresh(); });
        return { i, w: el('label', { for: id, class: 'ss-field' }, [el('span', { text: label }), i]) };
      };
      /** A number typed into the equation itself: m (a fraction), b, x1 or y1 (whole numbers). */
      function typed(k, input) {
        const f = L.parseFrac(input.value);
        const undo = msg => { ctx.toast(t(msg)); input.value = { m: ft(m()), b: neg(b), x1: neg(A[0]), y1: neg(A[1]) }[k]; refresh(); };
        if (k === 'm') {
          if (!f || Math.abs(f.n) > N || f.d > N) return undo('toast.badM');
          setRiseRun(f.n, f.d);
        } else {
          if (!f || f.d !== 1 || Math.abs(f.n) > N) return undo('toast.badB');
          if (k === 'b') b = f.n; else if (k === 'x1') A = [f.n, A[1]]; else A = [A[0], f.n];
        }
        changed(); ctx.announce(t('say.now', { eq: sayLine(current()) }));
      }
      function buildEdit() {
        side.ins = {};
        const inp = k => { const i = el('input', { type: 'text', inputmode: 'text', autocomplete: 'off', class: 'ss-num ss-in', 'aria-label': t('eq.in.' + k), 'data-eq': k }); i.addEventListener('change', () => typed(k, i)); side.ins[k] = i; return i; };
        const op = s => el('span', { class: 'ss-op', text: s }), v = s => el('i', { text: s });
        if (kind === 'intercept') side.edit.append(v('y'), op('='), inp('m'), v('x'), op('+'), inp('b'));
        else side.edit.append(v('y'), op(MINUS), inp('y1'), op('='), inp('m'), el('span', { text: '(' }), v('x'), op(MINUS), inp('x1'), el('span', { text: ')' }));
      }
      function build() {
        side.eq = ctx.panel(t('panel.eq'));
        if (kind !== 'slope') { side.edit = el('div', { class: 'ss-eq ss-edit', hidden: true }); side.eq.appendChild(side.edit); buildEdit(); }
        side.eqBox = el('div', { class: 'ss-eq', role: 'img' }); side.eq.appendChild(side.eqBox);
        side.work = el('div', { class: 'ss-work' }); side.eq.appendChild(side.work);
        side.alt = el('p', { class: 'meta', style: 'margin:0' }); side.eq.appendChild(side.alt);
        const p = side.set = ctx.panel(t('panel.set.' + mode));
        if (mode === 'rate') {
          ctx.seg(p, { label: t('panel.set.rate'), value: story, items: Object.keys(STORIES).map(id => ({ id, text: t('story.' + id) })), change: id => {
            story = id; ({ rise, run, b } = STORIES[id]); changed(); ctx.announce(t('story.' + id + '.d'));
          } });
          side.story = el('p', { class: 'meta', style: 'margin:0' }); p.appendChild(side.story);
        }
        const row = el('div', { class: 'ss-row' }); p.appendChild(row);
        side.boxes = [];
        const add = (...a) => { const n = numBox(...a); row.appendChild(n.w); side.boxes.push(n.i); };
        if (mode === 'slope') {
          add('x₁', P[0], -N, N, v => { if (v === Q[0] && P[1] === Q[1]) return false; P = [v, P[1]]; changed(); });
          add('y₁', P[1], -N, N, v => { if (v === Q[1] && P[0] === Q[0]) return false; P = [P[0], v]; changed(); });
          add('x₂', Q[0], -N, N, v => { if (v === P[0] && P[1] === Q[1]) return false; Q = [v, Q[1]]; changed(); });
          add('y₂', Q[1], -N, N, v => { if (v === P[1] && P[0] === Q[0]) return false; Q = [Q[0], v]; changed(); });
        } else {
          add(t('ctl.rise'), rise, -N, N, v => { setRiseRun(v, run); changed(); });
          add(t('ctl.run'), run, -N, N, v => { if (!setRiseRun(rise, v)) return false; changed(); });
          if (mode === 'intercept') add('b', b, -N, N, v => { b = v; changed(); });
          else if (mode === 'rate') add(t('ctl.start'), b, -N, N, v => { b = v; changed(); });
          else { add('x₁', A[0], -N, N, v => { A = [v, A[1]]; changed(); }); add('y₁', A[1], -N, N, v => { A = [A[0], v]; changed(); }); }
        }
        const acts = el('div', { class: 'row' }); p.appendChild(acts);
        if (mode === 'slope') ctx.button(acts, t('ctl.slide'), slide, 'btn-go').setAttribute('data-k', 'slide');
        ctx.button(acts, t('ctl.keep'), keep).setAttribute('data-k', 'keep');
        ctx.button(acts, t('ctl.clearKept'), () => { kept = []; refresh(); }).setAttribute('data-k', 'clear');
        side.keptBox = el('ul', { class: 'ss-kept' }); p.appendChild(side.keptBox);
        if (mode === 'slope') {
          // similar triangles: a second slope triangle on the same line, any size, slid along it
          const bp = side.bigP = ctx.panel(t('panel.big'));
          side.bigCk = ctx.check(bp, t('ctl.big'), show.big, v => { show.big = v; refresh(); });
          const br = el('div', { class: 'ss-row' }); bp.appendChild(br);
          const sz = numBox(t('ctl.size'), big.k, 1, 4, v => { big.k = v; refresh(); }); br.appendChild(sz.w); side.bigSize = sz.i;
          const slideBig = d => () => { const bt = bigTri(); if (!bt || !bt.S) return; big.at = bt.at + d; refresh(); const nb = bigTri(); if (nb && nb.S) ctx.announce(t('say.bigAt', { x: neg(nb.S[0]), y: neg(nb.S[1]) })); };
          side.bigBtns = [ctx.button(br, '◀ ' + t('ctl.back'), slideBig(-1)), ctx.button(br, t('ctl.on') + ' ▶', slideBig(1))];
          side.bigOut = el('p', { class: 'meta', style: 'margin:0' }); bp.appendChild(side.bigOut);
        }
        if (kind !== 'slope' || mode === 'rate') {
          side.tableP = ctx.panel(t('panel.table'));
          side.table = el('table', { class: 'ss-table' }); side.tableP.appendChild(side.table);
        }
        const sh = side.showP = ctx.panel(t('panel.show'));
        side.gridCk = ctx.check(sh, t('ctl.grid'), show.grid, v => { show.grid = v; ctx.announce(t(v ? 'say.gridOn' : 'say.gridOff')); refresh(); });
        side.gridCk.setAttribute('data-k', 'grid');
        side.hideLinesCk = ctx.check(sh, t('ctl.hideLines'), !show.lines, v => { show.lines = !v; ctx.announce(t(v ? 'say.linesOff' : 'say.linesOn')); refresh(); });
        side.hideLinesCk.setAttribute('data-k', 'hideLines');
        ctx.check(sh, t('ctl.hideEq'), !show.eq, v => { show.eq = !v; refresh(); });
        if (kind !== 'slope') ctx.check(sh, t('ctl.typeEq'), show.edit, v => { show.edit = v; refresh(); });
        ctx.check(sh, t('ctl.triangle'), show.triangle, v => { show.triangle = v; });
        ctx.check(sh, t('ctl.numbers'), show.numbers, v => { show.numbers = v; });
        ctx.check(sh, t('ctl.refs'), show.refs, v => { show.refs = v; refresh(); });
        if (kind !== 'slope') ctx.check(sh, t('ctl.perp'), show.perp, v => { show.perp = v; refresh(); });
        if (kind !== 'slope' && mode !== 'rate') side.tableCk = ctx.check(sh, t('ctl.table'), show.table, v => { show.table = v; refresh(); });
        ctx.check(sh, t('ctl.std'), show.std, v => { show.std = v; refresh(); });
        side.toolCk = [ctx.check(sh, t('ctl.tool'), show.tools[0], v => { show.tools[0] = v; refresh(); }), ctx.check(sh, t('ctl.tool2'), show.tools[1], v => { show.tools[1] = v; refresh(); })];
        side.toolOut = el('div', { class: 'meta ss-tools' }); sh.appendChild(side.toolOut);
        side.keys = el('p', { class: 'meta', style: 'margin:0', text: t('side.keys.' + kind) }); ctx.side.appendChild(side.keys);
      }
      /** The point checkers' readouts (each a text twin of its place on the grid). */
      function showTools() {
        const ref = refLine();
        side.toolOut.replaceChildren(...tools.map((tp, j) => (show.tools[j] ? el('div', { text: t(ref && L.onLine(ref, tp) ? 'tool.on' : 'tool.at', { n: j + 1, x: neg(tp[0]), y: neg(tp[1]) }) }) : null)).filter(Boolean));
      }
      function tableRows(Ln, xs, ratio) {
        const head = el('tr', {}, [el('th', { text: t('table.x') }), el('th', { text: t('table.y') }), ratio ? el('th', { text: t('table.ratio') }) : null]);
        const rows = xs.map(x => {
          const y = L.frac(Ln.m.n * x * Ln.b.d + Ln.b.n * Ln.m.d, Ln.m.d * Ln.b.d);
          return el('tr', {}, [el('td', { text: neg(x) }), el('td', { text: ft(y) }), ratio ? el('td', { text: x === 0 ? '—' : ft(L.frac(y.n, y.d * x)) }) : null]);
        });
        return [head, ...rows];
      }
      function refresh() {
        if (!side.eqBox) return;
        const Ln = current();
        const vis = !hideMine;
        // the equation (and, in a challenge that hides the line, nothing that gives it away)
        if (hideMine) { side.eqBox.replaceChildren(el('span', { text: t('eq.yours') })); side.eqBox.setAttribute('aria-label', t('eq.yours')); }
        else if (!show.eq) { side.eqBox.replaceChildren(el('span', { class: 'meta', text: t('eq.hidden') })); side.eqBox.setAttribute('aria-label', t('eq.hidden')); }
        else {
          side.eqBox.replaceChildren(...(mode === 'point' ? pointSlope(el, A, m()) : slopeIntercept(el, Ln)));
          side.eqBox.setAttribute('aria-label', mode === 'point' ? sayPS(A, m()) : sayLine(Ln));
        }
        if (side.edit) {
          side.edit.hidden = !show.edit || hideMine;
          const vals = { m: ft(m()), b: neg(b), x1: neg(A[0]), y1: neg(A[1]) }, off = { m: lock || lockSlope, b: lock || lockB, x1: lock, y1: lock };
          for (const k in side.ins) { const i = side.ins[k]; if (document.activeElement !== i) i.value = vals[k]; i.disabled = off[k]; }
        }
        // the slope worked out
        const steps = [];
        if (vis && show.eq) {
          if (mode === 'slope') {
            const r = Q[1] - P[1], u = Q[0] - P[0];
            steps.push(t('work.formula'), neg(`(${Q[1]} − ${P[1]}) ÷ (${Q[0]} − ${P[0]}) = ${r} ÷ ${u}`));
            if (u === 0) steps.push(t('work.vertical'));
            else steps.push(t('work.slope', { m: ft(L.frac(r, u)) }) + ' · ' + t('dir.' + L.direction(Ln)));
          } else {
            steps.push(t('work.m', { rise: neg(rise), run, m: ft(m()) }) + ' · ' + t('dir.' + L.direction(Ln)));
            steps.push(kind === 'intercept' ? t('work.b', { b: neg(b) }) : t('work.point', { x: neg(A[0]), y: neg(A[1]) }));
          }
          if (mode === 'rate') {
            steps.push(t('rate.unit', { m: ft(m()), x: t('story.' + story + '.x') }), t('rate.start', { b: neg(b) }));
            steps.push(rise === 0 ? t('rate.flat') : b === 0 ? t('rate.prop', { m: ft(m()) }) : t('rate.notProp', { b: neg(b) }));
          }
          if (show.std && Ln) steps.push(t('work.std', { eq: neg(L.standardText(Ln)) }));
          if (show.perp && Ln && kind !== 'slope') {
            const pm = Ln.vertical ? null : L.perpSlope(Ln.m);
            steps.push(pm ? t('work.perp', { p: ft(pm), m: ft(Ln.m) }) : t('work.perpFlat', { x: neg(handles()[0][0]) }));
          }
        }
        side.work.replaceChildren(...steps.map(s => el('div', { text: s })));
        side.alt.textContent = mode === 'point' && vis && show.eq ? t('eq.same', { eq: sayLine(Ln) }) : '';
        if (side.story) side.story.textContent = t('story.' + story + '.d');
        const vals = mode === 'slope' ? [P[0], P[1], Q[0], Q[1]] : kind === 'intercept' ? [rise, run, b] : [rise, run, A[0], A[1]];
        const boxOff = k => lock || noDrag || (mode !== 'slope' && k < 2 && lockSlope) || (kind === 'intercept' && k === 2 && lockB);
        side.boxes.forEach((i, k) => { if (document.activeElement !== i) i.value = vals[k]; i.disabled = boxOff(k); });
        side.keptBox.replaceChildren(...kept.map((K, i) => el('li', {}, [el('span', { class: 'ss-swatch', style: 'background:' + KEPT[i % KEPT.length] }), el('span', { text: sayLine(K) })])));
        // the second triangle
        if (side.bigP) {
          const bt = bigTri();
          side.bigSize.value = big.k; side.bigSize.disabled = lock; side.bigBtns.forEach(x => { x.disabled = lock || !show.big; });
          side.bigCk.checked = show.big; side.bigCk.disabled = lock;
          const r = Q[1] - P[1], u = Q[0] - P[0];
          side.bigOut.textContent = !bt || big.hideRise ? '' : bt.none ? t('work.bigNone') : bt.off ? t('work.bigOff')
            : t('work.big', { r2: neg(bt.rise), u2: bt.run, m: ft(L.frac(r, u)), r: neg(r), u: neg(u) });
        }
        // the table of values
        if (side.tableP) {
          side.tableP.hidden = !show.table || hideMine || !Ln;
          if (!side.tableP.hidden) side.table.replaceChildren(...tableRows(Ln, tableXs || (mode === 'rate' ? [0, 1, 2, 3, 4] : [-2, -1, 0, 1, 2]), mode === 'rate'));
        }
        showTools();
        if (side.marksOut) side.marksOut.textContent = marks.length ? t('marks.list', { list: marks.map(pt).join(', ') }) : t('marks.none');
        // the grid's words: what it is, how to use it, and the line on it now
        const lbl = [t(canMark ? 'grid.marks' : 'grid.' + kind)];
        if (!show.lines) lbl.push(t('lines.hiddenSay'));
        if (vis && show.eq && Ln) lbl.push(t('grid.now', { eq: mode === 'point' ? sayPS(A, m()) : sayLine(Ln) }));
        if (side.targetText) lbl.push(side.targetText);
        if (ctx.stageEl) ctx.stageEl.canvas.setAttribute('aria-label', lbl.join(' '));
      }
      /** A panel near the top of the side (under the goal), for a challenge. */
      const topPanel = (title, kids) => { const p = el('section', { class: 'panel' }, [el('h3', { text: title }), ...kids]); ctx.side.insertBefore(p, ctx.side.children[1] || null); return p; };
      build();
      ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('grid.' + kind) });
      refresh();

      const inst = {
        stop() { ctx.stageEl.stop(); },
        line: () => current(),
        points: () => ({ P, Q, A, rise, run, b }),
        marks: () => marks.slice(),
        kept: () => kept.slice(),
        /** Sets the screen up for a challenge. */
        set(o) {
          if (o.P) P = o.P.slice(); if (o.Q) Q = o.Q.slice(); if (o.A) A = o.A.slice(); if (o.b != null) b = o.b;
          if (o.rise != null) setRiseRun(o.rise, o.run);
          target = o.target || null;
          if (o.kept) kept = o.kept.slice();
          hideMine = !!o.hideMine; lock = !!o.lock; canMark = !!o.marks; lockSlope = !!o.lockSlope; lockB = !!o.lockB; noDrag = !!o.noDrag;
          if (o.tool === false) show.tools = [false, false];
          if (o.tool === true) show.tools[0] = true;
          side.toolCk.forEach((c, j) => { c.checked = show.tools[j]; });
          if (o.edit) show.edit = true;
          if (o.big) { Object.assign(big, o.big); show.big = true; }
          if (o.tableXs) { tableXs = o.tableXs.slice(); show.table = true; if (side.tableCk) side.tableCk.checked = true; }
          if (canMark) {
            focus = 'c'; side.keys.textContent = t('side.keys.marks');
            side.marksOut = el('p', { style: 'margin:0', 'aria-live': 'polite' });
            topPanel(t('ask.title'), [side.marksOut]);
          }
          // a hidden line hides its equation and its settings too; a typed slope leaves only the equation to type in
          side.eq.hidden = hideMine;
          side.set.hidden = hideMine || noDrag;
          // the red line's text twin: the points it goes through (or the red points), never only a picture
          if (target) {
            const list = target.line && !target.dots ? L.latticePoints(target.line, 8).slice(0, 3) : target.dots;
            side.targetText = t(target.line ? 'target.through' : 'target.dots', { list: list.map(pt).join(', ') });
            topPanel(t('panel.target'), [el('p', { style: 'margin:0', text: side.targetText })]);
          }
          refresh();
        },
        /** Text boxes for a challenge's answers: [label] -> answers() gives what was typed (taken when a box is left or
         *  Enter is pressed, so a half-typed answer is never judged). */
        ask(fields) {
          answersNow = fields.map(() => '');
          const ins = fields.map((f, k) => {
            const id = 'a-' + Math.random().toString(36).slice(2, 7);
            const i = el('input', { id, type: 'text', inputmode: 'text', autocomplete: 'off', class: 'ss-num', style: 'width:7em' });
            i.addEventListener('change', () => { answersNow[k] = i.value; });
            return el('label', { for: id, class: 'ss-field' }, [el('span', { text: f }), i]);
          });
          topPanel(t('ask.title'), [el('div', { class: 'ss-row' }, ins), el('p', { class: 'meta', style: 'margin:0', text: t('ask.help') })]);
        },
        /** A choice for a challenge's answer: ids (words choice.<id>) -> answers() gives [the id picked]. */
        choose(ids) {
          answersNow = [''];
          const p = topPanel(t('ask.choose'), []);
          ctx.seg(p, { label: t('ask.choose'), value: null, items: ids.map(id => ({ id, text: t('choice.' + id) })), change: id => { answersNow = [id]; } });
        },
        answers: () => answersNow.slice(),
        debug: () => ({ mode, line: current() && { ...current(), text: L.equationText(current()) }, P, Q, A, rise, run, b, kept: kept.map(K => L.equationText(K)), tools: tools.map(x => x.slice()), tool: tools[0].slice(),
          marks: marks.slice(), cursor: cursor.slice(), focus, sled: !!sled, show: JSON.parse(JSON.stringify(show)), big: bigTri(), spec: inst.spec || null, answers: answersNow.slice(),
          geo: { cx: geo.cx, cy: geo.cy, s: geo.s }, handles: handles() }),
      };
      return inst;
    };
  }

  // ------------------------------------------------------------------------------------------------ challenges
  // Each challenge draws its numbers from a seeded generator every time it is played: make(R, tier) -> its setup.
  // tier rises once the challenge is passed (1 star or 2: tier 1; 3 stars: tier 2), so a replay is harder.
  function mulberry(a) {
    return function () {
      a = (a + 0x6D2B79F5) >>> 0; let x = a;
      x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }
  // the pin: a test sets window.__brbTest.slopePin = { seed, tier } before opening a challenge (the page's params pass
  // only the platform's own keys); a seed or tier in the params is read too
  const params = () => (typeof window !== 'undefined' && window.__brbTest && window.__brbTest.slopePin) || (typeof BRB !== 'undefined' && BRB && BRB.params) || {};
  const ri = (R, a, b) => a + Math.floor(R() * (b - a + 1));
  const pick = (R, xs) => xs[Math.floor(R() * xs.length)];
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
  const sgn = R => (R() < 0.5 ? -1 : 1);
  /** A slope for a tier: whole numbers first, then fractions with small tops and bottoms. sign: 1, -1 or 0 (either). */
  function slopeFor(R, tier, sign) {
    const s = sign || sgn(R);
    if (tier <= 0) return L.frac(s * ri(R, 1, 3));
    const top = tier === 1 ? 3 : 4;
    let n, d;
    do { d = ri(R, 2, top); n = ri(R, 1, top); } while (gcd(n, d) !== 1);
    return L.frac(s * n, d);
  }
  let plays = 0;
  const drawn = {};
  /** A fresh setup for challenge d (kept in drawn[d.id] until the next play). */
  function fresh(d) {
    const prm = params(); plays++;
    let h = 2166136261;
    for (const ch of d.id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    const pinned = prm.seed != null && prm.seed !== '';
    const seed = pinned ? (Number(prm.seed) | 0) * 7919 + plays : Math.floor(Math.random() * 4294967296);
    let tier = 0;
    if (prm.tier != null && prm.tier !== '') tier = Math.max(0, Math.min(2, Number(prm.tier) | 0));
    else try { const st = (Lab.store.get('lab.stars', {}) || {})[d.id] || 0; tier = st >= 3 ? 2 : st >= 1 ? 1 : 0; } catch (e) { tier = 0; }
    return (drawn[d.id] = Object.assign(d.make(mulberry((seed ^ h) >>> 0), tier), { tier }));
  }
  const ok = (t, k, v) => ({ ok: true, text: t(k, v) });
  const no = (t, k, v) => ({ ok: false, text: t(k, v) });
  const slopeIs = (Ln, f) => !!Ln && !Ln.vertical && L.fracEq(Ln.m, f);
  const mText = Ln => (!Ln ? '' : Ln.vertical ? '∞' : ft(Ln.m));
  const rr = m => ({ rise: neg(m.n), run: m.d });
  const intOf = s => { const f = L.parseFrac(s); return f && f.d === 1 ? f.n : null; };
  const bOf = Ln => (Ln && !Ln.vertical ? Ln.b : null);
  /** Two whole-number points on a line, inside -8..8 and a step or more apart (not on the y-axis when avoid0). */
  function twoPoints(R, Ln, avoid0) {
    const ps = L.latticePoints(Ln, 8).filter(p => !avoid0 || p[0] !== 0);
    if (ps.length < 2) return null;
    const a = pick(R, ps), rest = ps.filter(p => p[0] !== a[0]);
    return [a, pick(R, rest)].sort((p, q) => p[0] - q[0]);
  }
  /** A point on the grid that isn't on Ln. */
  function offPoint(R, Ln) { let p; do p = [ri(R, -6, 6), ri(R, -6, 6)]; while (L.onLine(Ln, p)); return p; }
  const nz = (R, a, b) => { let v; do v = ri(R, a, b); while (v === 0); return v; };
  /** A start for the Slope and intercept screen that isn't already the answer. */
  const startFor = Ln => (L.sameLine(Ln, line(L.frac(1), 0)) ? { rise: 1, run: 1, b: 2 } : { rise: 1, run: 1, b: 0 });

  const DEFS = [
    { id: 'slope2', screen: 'slope',
      make(R, k) { const m = slopeFor(R, k, 1), P = [ri(R, -6, -2), ri(R, -6, -2)]; let Q; do Q = [ri(R, 1, 6), ri(R, -6, 6)]; while (L.fracEq(L.lineThrough(P, Q).m, m)); return { m, P, Q }; },
      goal: (t, s) => t('goal.slope2', { m: ft(s.m) }),
      hint: (t, s) => t('hint.slope2', { m: ft(s.m), ...rr(s.m) }),
      setup: (ctx, i, s) => i.set({ P: s.P, Q: s.Q }),
      check(ctx, i, s) { const Ln = i.line(); return slopeIs(Ln, s.m) ? ok(ctx.t, 'ok.slope2', { m: ft(s.m), ...rr(s.m) }) : no(ctx.t, Ln && Ln.vertical ? 'check.vertical' : 'check.slopeIs', { m: mText(Ln) }); } },
    { id: 'negHalf', screen: 'slope',
      make(R, k) { return { m: slopeFor(R, k === 0 ? 1 : k, -1), P: [-4, 1], Q: [ri(R, 1, 5), ri(R, 2, 8)] }; },
      goal: (t, s) => t('goal.negHalf', { m: ft(s.m) }),
      hint: (t, s) => t('hint.negHalf', { run: s.m.d, down: -s.m.n }),
      setup: (ctx, i, s) => i.set({ P: s.P, Q: s.Q }),
      check(ctx, i, s) { const Ln = i.line(); if (slopeIs(Ln, s.m)) return ok(ctx.t, 'ok.negHalf', { m: ft(s.m), run: s.m.d, down: -s.m.n }); return no(ctx.t, Ln && !Ln.vertical && Ln.m.n > 0 ? 'check.goesUp' : Ln && Ln.vertical ? 'check.vertical' : 'check.slopeIs', { m: mText(Ln) }); } },
    { id: 'lift', screen: 'intercept',
      make(R, k) { const m = slopeFor(R, k, 0), b0 = ri(R, -4, 4); let bT; do bT = ri(R, -5, 5); while (bT === b0); return { m, b0, b: bT }; },
      goal: (t, s) => t('goal.lift', { b: neg(s.b) }),
      hint: (t, s) => t('hint.lift', { b: neg(s.b) }),
      setup: (ctx, i, s) => i.set({ rise: s.m.n, run: s.m.d, b: s.b0, lockSlope: true, tool: false }),
      check(ctx, i, s) { const Ln = i.line(); return slopeIs(Ln, s.m) && L.fracEq(Ln.b, L.frac(s.b)) ? ok(ctx.t, 'ok.lift', { b: neg(s.b) }) : no(ctx.t, 'check.b', { b: neg(s.b) }); } },
    { id: 'graph1', screen: 'intercept',
      make(R, k) { const m = L.frac((k === 0 ? 1 : sgn(R)) * ri(R, 1, k === 2 ? 4 : 3)); return { line: line(m, nz(R, -5, 5)) }; },
      goal: (t, s) => t('goal.graph1', { eq: sayLine(s.line) }),
      hint: (t, s) => t('hint.graph1', { b: ft(s.line.b), m: ft(s.line.m), ...rr(s.line.m) }),
      setup: (ctx, i, s) => i.set({ ...startFor(s.line), tool: false }),
      check(ctx, i, s) { const Ln = i.line(), T = s.line; if (L.sameLine(Ln, T)) return ok(ctx.t, 'ok.graph1', { eq: sayLine(T), b: ft(T.b), m: ft(T.m) }); return no(ctx.t, !L.fracEq(Ln.b, T.b) ? 'check.b' : 'check.m', { b: ft(T.b), m: ft(T.m) }); } },
    { id: 'slopeTyped', screen: 'intercept',
      make(R, k) { const m = slopeFor(R, k, 0); return { line: line(m, ri(R, -4, 4)) }; },
      goal: t => t('goal.slopeTyped'),
      hint: t => t('hint.slopeTyped'),
      setup: (ctx, i, s) => i.set({ rise: L.fracEq(s.line.m, L.frac(1)) ? -1 : 1, run: 1, b: s.line.b.n, target: { line: s.line }, edit: true, noDrag: true, lockB: true, tool: false }),
      check(ctx, i, s) { const Ln = i.line(); return slopeIs(Ln, s.line.m) ? ok(ctx.t, 'ok.slopeTyped', { m: ft(s.line.m) }) : no(ctx.t, 'check.slopeIs', { m: mText(Ln) }); } },
    { id: 'graph2', screen: 'intercept',
      make(R, k) { return { line: line(slopeFor(R, Math.max(1, k), k === 0 ? 1 : 0), ri(R, -4, 4)) }; },
      goal: (t, s) => t('goal.graph2', { eq: sayLine(s.line) }),
      hint: (t, s) => t('hint.graph2', { b: ft(s.line.b), m: ft(s.line.m), ...rr(s.line.m) }),
      setup: (ctx, i, s) => i.set({ ...startFor(s.line), tool: false }),
      check(ctx, i, s) { const Ln = i.line(), T = s.line; if (L.sameLine(Ln, T)) return ok(ctx.t, 'ok.graph2', { eq: sayLine(T), b: ft(T.b), m: ft(T.m) }); return no(ctx.t, !L.fracEq(Ln.b, T.b) ? 'check.b' : 'check.m', { b: ft(T.b), m: ft(T.m) }); } },
    { id: 'write', screen: 'intercept',
      make(R, k) { let T, dots; do { T = line(slopeFor(R, k, k === 0 ? 1 : 0), ri(R, -4, 4)); dots = twoPoints(R, T, k > 0); } while (!dots); return { line: T, dots }; },
      goal: t => t('goal.write'),
      hint: t => t('hint.write'),
      setup(ctx, i, s) { i.set({ target: { line: s.line, dots: s.dots }, hideMine: true, tool: true }); i.ask([ctx.t('ask.m'), ctx.t('ask.b')]); },
      check(ctx, i, s) {
        const [ms, bs] = i.answers(), mm = L.parseFrac(ms), bb = L.parseFrac(bs);
        if (!mm || !bb) return no(ctx.t, 'check.answer');
        if (L.fracEq(mm, s.line.m) && L.fracEq(bb, s.line.b)) return ok(ctx.t, 'ok.write', { eq: sayLine(s.line) });
        return no(ctx.t, !L.fracEq(mm, s.line.m) ? 'check.writeM' : 'check.writeB');
      } },
    { id: 'place', screen: 'intercept',
      make(R, k) { let T; do T = line(slopeFor(R, k, 0), ri(R, -4, 4)); while (L.latticePoints(T, N).length < 3); return { line: T }; },
      goal: (t, s) => t('goal.place', { eq: sayLine(s.line) }),
      hint: (t, s) => t('hint.place', { eq2: sayLine(s.line).replace(/^y = /, ''), b: ft(s.line.b) }),
      setup: (ctx, i, s) => i.set({ rise: s.line.m.n, run: s.line.m.d, b: s.line.b.n, lock: true, hideMine: true, marks: true, tool: false }),
      check(ctx, i, s) {
        const ms = i.marks(), on = ms.filter(p => L.onLine(s.line, p)), off = ms.length - on.length;
        if (off) return no(ctx.t, 'check.off', { n: off });
        return on.length >= 3 ? ok(ctx.t, 'ok.place', { eq: sayLine(s.line) }) : no(ctx.t, 'check.more', { n: 3 - on.length });
      } },
    { id: 'similar', screen: 'slope',
      make(R, k) {
        const [r, u] = pick(R, k === 0 ? [[1, 2], [2, 1], [1, 3]] : [[1, 2], [2, 1], [1, 3], [3, 1], [2, 3], [3, 2]]);
        const s = k === 2 ? sgn(R) : 1, kk = k === 0 ? 2 : ri(R, 2, 3), P = [-8, s > 0 ? -8 : 8];
        return { run: r, rise: s * u, k: kk, P, Q: [P[0] + r, P[1] + s * u] };
      },
      goal: (t, s) => t('goal.similar', { rise: neg(s.rise), run: s.run, big: s.k * s.run }),
      hint: (t, s) => t('hint.similar', { k: s.k }),
      setup(ctx, i, s) { i.set({ P: s.P, Q: s.Q, lock: true, big: { k: s.k, at: 1, hideRise: true }, tool: false }); i.ask([ctx.t('ask.rise')]); },
      check(ctx, i, s) {
        const v = L.parseFrac(i.answers()[0] || '');
        if (!v) return no(ctx.t, 'check.answer');
        return L.fracEq(v, L.frac(s.k * s.rise)) ? ok(ctx.t, 'ok.similar', { r2: neg(s.k * s.rise), big: s.k * s.run, rise: neg(s.rise), run: s.run }) : no(ctx.t, 'check.rise', { m: ft(L.frac(s.rise, s.run)) });
      } },
    { id: 'setPoint', screen: 'point',
      make(R, k) { const m = slopeFor(R, k, 0), p = [nz(R, -5, 5), nz(R, -5, 5)], T = L.fromPointSlope(p, m); return { m, p, A0: offPoint(R, T) }; },
      goal: (t, s) => t('goal.setPoint', { eq: sayPS(s.p, s.m) }),
      hint: (t, s) => t('hint.setPoint', { x: neg(s.p[0]), y: neg(s.p[1]) }),
      setup: (ctx, i, s) => i.set({ A: s.A0, rise: s.m.n, run: s.m.d, lockSlope: true }),
      check(ctx, i, s) {
        const A = i.points().A, T = L.fromPointSlope(s.p, s.m);
        if (A[0] === s.p[0] && A[1] === s.p[1]) return ok(ctx.t, 'ok.setPoint', { eq: sayPS(s.p, s.m), x: neg(s.p[0]), y: neg(s.p[1]) });
        return L.onLine(T, A) ? no(ctx.t, 'check.samePoint', { x: neg(A[0]), y: neg(A[1]), px: neg(s.p[0]), py: neg(s.p[1]) }) : no(ctx.t, 'check.through', { x: neg(s.p[0]), y: neg(s.p[1]) });
      } },
    { id: 'pointSlope', screen: 'point',
      make(R, k) { const m = slopeFor(R, k, 0), p = [ri(R, -5, 5), ri(R, -5, 5)]; return { m, p, A0: offPoint(R, L.fromPointSlope(p, m)) }; },
      goal: (t, s) => t('goal.pointSlope', { x: neg(s.p[0]), y: neg(s.p[1]), m: ft(s.m) }),
      hint: (t, s) => t('hint.pointSlope', { x: neg(s.p[0]), y: neg(s.p[1]), ...rr(s.m) }),
      setup: (ctx, i, s) => i.set({ A: s.A0, rise: 1, run: 1 }),
      check(ctx, i, s) {
        const Ln = i.line(), T = L.fromPointSlope(s.p, s.m);
        if (L.sameLine(Ln, T)) return ok(ctx.t, 'ok.pointSlope', { ps: sayPS(s.p, s.m), eq: sayLine(T) });
        return !L.onLine(Ln, s.p) ? no(ctx.t, 'check.through', { x: neg(s.p[0]), y: neg(s.p[1]) }) : no(ctx.t, 'check.m', { m: ft(s.m) });
      } },
    { id: 'graphPS', screen: 'point',
      make(R, k) { const m = slopeFor(R, Math.max(1, k), 0), p = [nz(R, -5, 5), nz(R, -5, 5)]; return { m, p, A0: offPoint(R, L.fromPointSlope(p, m)) }; },
      goal: (t, s) => t('goal.graphPS', { eq: sayPS(s.p, s.m) }),
      hint: (t, s) => t('hint.graphPS', { x: neg(s.p[0]), y: neg(s.p[1]), m: ft(s.m) }),
      setup: (ctx, i, s) => i.set({ A: s.A0, rise: 1, run: 1 }),
      check(ctx, i, s) {
        const Ln = i.line(), T = L.fromPointSlope(s.p, s.m);
        if (L.sameLine(Ln, T)) return ok(ctx.t, 'ok.graphPS', { ps: sayPS(s.p, s.m), eq: sayLine(T) });
        return !L.onLine(Ln, s.p) ? no(ctx.t, 'check.through', { x: neg(s.p[0]), y: neg(s.p[1]) }) : no(ctx.t, 'check.m', { m: ft(s.m) });
      } },
    { id: 'writePS', screen: 'point',
      make(R, k) {
        let T, dots;
        do { const m = slopeFor(R, k, 0), p = [nz(R, -4, 4), nz(R, -4, 4)]; T = L.fromPointSlope(p, m); dots = twoPoints(R, T, true); } while (!dots);
        return { line: T, dots };
      },
      goal: t => t('goal.writePS'),
      hint: t => t('hint.writePS'),
      setup(ctx, i, s) { i.set({ target: { line: s.line, dots: s.dots }, hideMine: true, tool: true }); i.ask([ctx.t('ask.x1'), ctx.t('ask.y1'), ctx.t('ask.m')]); },
      check(ctx, i, s) {
        const [xs, ys, ms] = i.answers(), x = intOf(xs), y = intOf(ys), mm = L.parseFrac(ms);
        if (x == null || y == null || !mm) return no(ctx.t, 'check.answer');
        if (!L.fracEq(mm, s.line.m)) return no(ctx.t, 'check.writeM');
        if (!L.onLine(s.line, [x, y])) return no(ctx.t, 'check.notOn', { x: neg(x), y: neg(y) });
        return ok(ctx.t, 'ok.writePS', { ps: sayPS([x, y], mm) });
      } },
    { id: 'table', screen: 'rate',
      make(R, k) {
        let m, b0, xs;
        if (k === 0) { m = L.frac(ri(R, 1, 3)); b0 = 0; xs = [1, 2, 3]; }
        else if (k === 1) { m = pick(R, [L.frac(1), L.frac(2), L.frac(3), L.frac(1, 2)]); b0 = ri(R, 1, 4); xs = m.d === 2 ? [0, 2, 4] : [0, 1, 2]; }
        else { m = slopeFor(R, 1, 0); b0 = ri(R, -4, 4); xs = [-m.d, m.d, 2 * m.d]; }
        const T = line(m, b0);
        return { line: T, xs, ys: xs.map(x => L.yAt(T, x)) };
      },
      goal: (t, s) => t('goal.table', { xs: s.xs.map(neg).join(', '), ys: s.ys.map(neg).join(', ') }),
      hint: t => t('hint.table'),
      setup: (ctx, i, s) => i.set({ ...startFor(s.line), tableXs: s.xs, tool: false }),
      check(ctx, i, s) { const Ln = i.line(), T = s.line; if (L.sameLine(Ln, T)) return ok(ctx.t, 'ok.table', { eq: sayLine(T) }); return no(ctx.t, !L.fracEq(Ln.b, T.b) ? 'check.b' : 'check.m', { b: ft(T.b), m: ft(T.m) }); } },
    { id: 'proportional', screen: 'rate',
      make(R, k) {
        const prop = R() < 0.5, m = k === 0 ? L.frac(ri(R, 1, 3)) : slopeFor(R, k, k === 2 ? 0 : 1);
        return { prop, line: line(m, prop ? 0 : k === 2 ? sgn(R) : sgn(R) * ri(R, 2, 4)) };
      },
      goal: t => t('goal.proportional'),
      hint: t => t('hint.proportional'),
      setup(ctx, i, s) { i.set({ target: { line: s.line }, hideMine: true, tool: false }); i.choose(['yes', 'no']); },
      check(ctx, i, s) {
        const a = i.answers()[0];
        if (!a) return no(ctx.t, 'check.choose');
        if ((a === 'yes') !== L.isProportional(s.line)) return no(ctx.t, 'check.prop');
        return s.prop ? ok(ctx.t, 'ok.propYes', { eq: sayLine(s.line), m: ft(s.line.m) }) : ok(ctx.t, 'ok.propNo', { b: ft(s.line.b) });
      } },
    { id: 'compare', screen: 'rate',
      make(R, k) {
        const rate = () => (k === 0 ? L.frac(ri(R, 1, 4)) : pick(R, [L.frac(1), L.frac(2), L.frac(3), L.frac(1, 2), L.frac(3, 2), L.frac(5, 2), L.frac(2, 3)]));
        const a = rate(); let b2 = rate();
        if (k < 2) while (L.fracEq(a, b2)) b2 = rate();
        const xs = [1, 2, 3].map(x => x * b2.d);
        return { a, b: b2, xs, ys: xs.map(x => x * b2.n / b2.d), line: line(a, 0) };
      },
      goal: (t, s) => t('goal.compare', { xs: s.xs.join(', '), ys: s.ys.join(', ') }),
      hint: t => t('hint.compare'),
      setup(ctx, i, s) { i.set({ target: { line: s.line }, hideMine: true, tool: false }); i.choose(['a', 'b', 'same']); },
      check(ctx, i, s) {
        const a = i.answers()[0], va = L.fracValue(s.a), vb = L.fracValue(s.b);
        if (!a) return no(ctx.t, 'check.choose');
        const right = va > vb ? 'a' : va < vb ? 'b' : 'same';
        return a === right ? ok(ctx.t, 'ok.compare', { a: ft(s.a), b: ft(s.b) }) : no(ctx.t, 'check.compare');
      } },
    { id: 'linear', screen: 'intercept',
      make(R, k) {
        const lin = R() < 0.5, xs = k === 2 ? [-3, -1, 0, 2, 3] : [-2, -1, 0, 1, 2];
        let f;
        if (lin) { const m = sgn(R) * ri(R, 1, 2), b0 = ri(R, -3, 3); f = x => m * x + b0; }
        else f = pick(R, k === 0 ? [x => x * x - 3, x => 4 - x * x] : [x => x * x - 3, x => 4 - x * x, x => 2 * Math.abs(x) - 2, x => 3 - Math.abs(x)]);
        const dots = xs.map(x => [x, f(x)]);
        return { dots, linear: L.onOneLine(dots) };
      },
      goal: (t, s) => t('goal.linear', { xs: s.dots.map(p => neg(p[0])).join(', '), ys: s.dots.map(p => neg(p[1])).join(', ') }),
      hint: t => t('hint.linear'),
      setup(ctx, i, s) { i.set({ target: { dots: s.dots }, hideMine: true, tool: false }); i.choose(['linear', 'notLinear']); },
      check(ctx, i, s) {
        const a = i.answers()[0];
        if (!a) return no(ctx.t, 'check.choose');
        if ((a === 'linear') !== s.linear) return no(ctx.t, 'check.linear');
        return ok(ctx.t, s.linear ? 'ok.linear' : 'ok.notLinear');
      } },
    { id: 'parallel', screen: 'intercept',
      make(R, k) { const m = slopeFor(R, k, 0), b1 = ri(R, -4, 4); let bT; do bT = ri(R, -5, 5); while (bT === b1); return { purple: line(m, b1), line: line(m, bT) }; },
      goal: (t, s) => t('goal.parallel', { b: ft(s.line.b) }),
      hint: (t, s) => t('hint.parallel', { eq: sayLine(s.purple) }),
      setup: (ctx, i, s) => i.set({ kept: [s.purple], ...startFor(s.line), tool: false }),
      check(ctx, i, s) { const Ln = i.line(); if (L.sameLine(Ln, s.line)) return ok(ctx.t, 'ok.parallel', { eq: sayLine(s.line), eq2: sayLine(s.purple) }); return no(ctx.t, !slopeIs(Ln, s.line.m) ? 'check.parallel' : 'check.b', { b: ft(s.line.b) }); } },
    { id: 'perp', screen: 'intercept',
      make(R, k) {
        const m = k === 0 ? L.frac(sgn(R) * ri(R, 1, 3)) : slopeFor(R, k, 0), b1 = ri(R, -4, 4), bT = ri(R, -5, 5);
        return { m, purple: line(m, b1), line: line(L.perpSlope(m), bT) };
      },
      goal: (t, s) => t('goal.perp', { b: ft(s.line.b) }),
      hint: (t, s) => t('hint.perp', { m: ft(s.m) }),
      setup: (ctx, i, s) => i.set({ kept: [s.purple], ...startFor(s.line), tool: false }),
      check(ctx, i, s) {
        const Ln = i.line(), T = s.line;
        if (L.sameLine(Ln, T)) return ok(ctx.t, 'ok.perp', { eq: sayLine(T), p: ft(T.m), m: ft(s.m) });
        return no(ctx.t, !slopeIs(Ln, T.m) ? 'check.perp' : 'check.b', { b: ft(T.b) });
      } },
  ];
  const LEVELS = DEFS.map(d => ({
    id: d.id, screen: d.screen,
    goal: t => d.goal(t, fresh(d)),
    hint: (t, ctx, i) => d.hint(t, (i && i.spec) || drawn[d.id] || fresh(d)),
    setup: (ctx, i) => { i.spec = drawn[d.id] || fresh(d); d.setup(ctx, i, i.spec); },
    check: (ctx, i) => d.check(ctx, i, i.spec),
  }));

  Lab.app({
    id: 'slope-slide',
    title: (() => { const l = (typeof BRB !== 'undefined' && BRB.user && BRB.user.lang) || 'en'; return (I18N[l] || I18N[l.split('-')[0]] || {}).title || I18N.en.title; })(),
    strings: I18N,
    about: ABOUT,
    hero,
    screens: [
      { id: 'slope', icon: '📐', mount: mount('slope') },
      { id: 'intercept', icon: '📈', mount: mount('intercept') },
      { id: 'point', icon: '📍', mount: mount('point') },
      { id: 'rate', icon: '🚶', mount: mount('rate') },
    ],
    levels: LEVELS,
  });
})();
