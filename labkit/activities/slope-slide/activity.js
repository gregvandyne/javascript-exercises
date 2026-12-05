// Slope Slide (labkit/activities/slope-slide): lines on a coordinate grid.
// Screens: Slope (two points, the rise and run triangle, the slope worked out, and a sled that slides down the line),
// Slope and intercept (set m and b, y = mx + b, keep lines to compare, a point tool) and Point and slope (a point and
// a slope, y - y1 = m(x - x1)); eight challenges: graph a line from its equation, write the equation of a line, place
// points on a line. Everything the pointer does, the side panel does too, and the grid takes keys.
// The math is labkit/models/line.js (Line here); the shell is labkit/core/lab.js (Lab).
/* global Lab, Line, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const L = Line, N = 10;   // the grid: -N..N on both axes
  const MINUS = '−';
  const KEPT = ['#7B4FC9', '#E9813A', '#3C7FC9', '#C0392B'];
  const MAIN = '#1F9D63', TARGET = '#D9503F';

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
  function mount(mode) {
    return function (ctx) {
      const t = ctx.t, el = ctx.el;
      // state: the points (whole numbers), the slope as rise and run, kept lines, the point tool, marks
      let P = [-3, -1], Q = [3, 2];                  // Slope
      let rise = 1, run = 2, b = 1;                   // Slope and intercept: m = rise/run
      let A = [-2, 1];                                // Point and slope: the point
      let kept = [], tool = [5, -6], marks = [], target = null, hideMine = false, lock = false, canMark = false;
      const show = { triangle: true, numbers: true, tool: mode !== 'slope', line: true };
      let drag = null, sled = null, focus = 0;
      const geo = { w: 1, h: 1, cx: 0, cy: 0, s: 20, top: 0 };

      const m = () => L.frac(rise, run);
      /** The line this screen is showing now (Line's { m, b } or { vertical, x }). */
      function current() {
        if (mode === 'slope') return L.lineThrough(P, Q);
        if (mode === 'intercept') return { m: m(), b: L.frac(b) };
        const mm = m();
        return { m: mm, b: L.frac(A[1] * mm.d - mm.n * A[0], mm.d) };
      }
      const handles = () => (mode === 'slope' ? [P, Q] : mode === 'intercept' ? [[0, b], [run, b + rise]] : [A, [A[0] + run, A[1] + rise]]);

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

      // ---------------------------------------------------------------------------------------------- the pointer
      function down(x, y) {
        drag = null;
        if (!lock && !hideMine) {
          const hs = handles();
          for (let i = hs.length - 1; i >= 0; i--) if (Math.hypot(X(hs[i][0]) - x, Y(hs[i][1]) - y) < Math.max(18, geo.s * 0.8)) { drag = { kind: 'h', i }; focus = i; return; }
        }
        if (show.tool && Math.hypot(X(tool[0]) - x, Y(tool[1]) - y) < Math.max(18, geo.s * 0.8)) { drag = { kind: 'tool' }; return; }
        if (canMark) drag = { kind: 'mark', x, y };
      }
      function move(x, y, e, dragging) {
        if (!drag || !dragging) return;
        const p = [clampN(gx(x)), clampN(gy(y))];
        if (drag.kind === 'tool') { tool = p; side.toolOut.textContent = t('tool.at', { x: neg(tool[0]), y: neg(tool[1]) }); return; }
        if (drag.kind !== 'h') return;
        moveHandle(drag.i, p);
      }
      function moveHandle(i, p) {
        if (mode === 'slope') {
          const other = i === 0 ? Q : P;
          if (p[0] === other[0] && p[1] === other[1]) return;
          if (i === 0) P = p; else Q = p;
        } else if (mode === 'intercept') {
          if (i === 0) { b = p[1]; } else if (p[0] !== 0) setRiseRun(p[1] - b, p[0]);
        } else {
          if (i === 0) { A = p; } else if (p[0] !== A[0]) setRiseRun(p[1] - A[1], p[0] - A[0]);
        }
        changed();
      }
      function up(x, y) {
        const d = drag; drag = null;
        if (!d) return;
        if (d.kind === 'mark' && Math.hypot(x - d.x, y - d.y) < 8) {
          const p = [clampN(gx(x)), clampN(gy(y))], k = marks.findIndex(q => q[0] === p[0] && q[1] === p[1]);
          if (k >= 0) marks.splice(k, 1); else if (marks.length < 8) marks.push(p);
          const Ln = target || current();
          ctx.announce(t(k >= 0 ? 'say.unmarked' : hideMine && !target ? 'say.mark' : (Ln && L.onLine(Ln, p) ? 'say.markOn' : 'say.markOff'), { x: neg(p[0]), y: neg(p[1]) }));
          ctx.sfx('click'); refresh();
          return;
        }
        if (d.kind === 'tool') { const Ln = current(); ctx.announce(t(Ln && !hideMine && L.onLine(Ln, tool) ? 'say.toolOn' : 'say.toolAt', { x: neg(tool[0]), y: neg(tool[1]) })); return; }
        if (d.kind === 'h') ctx.announce(t('say.now', { eq: sayLine(current()) }));
      }
      function key(e) {
        const hs = handles();
        if (e.key === 'Tab') return;
        if (e.key === '1' || e.key === '2') { focus = +e.key - 1; ctx.announce(t('say.handle' + focus + '.' + mode)); return; }
        const mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
        if (!mv || lock || hideMine) return;
        e.preventDefault();
        const h0 = hs[focus];
        moveHandle(focus, [clampN(h0[0] + (mode === 'intercept' && focus === 0 ? 0 : mv[0])), clampN(h0[1] + mv[1])]);
        ctx.announce(sayLine(current()));
      }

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
      function draw(c, w, h, dt) {
        if (w !== geo.w || h !== geo.h) layout(w, h);
        const Pc = colors();
        c.fillStyle = Pc.bg; c.fillRect(0, 0, w, h);
        // the grid
        const s = geo.s;
        Lab.draw.rr(c, X(-N) - 6, Y(N) - 6, 2 * N * s + 12, 2 * N * s + 12, 10); c.fillStyle = Pc.card; c.fill();
        c.lineWidth = 1; c.strokeStyle = Pc.line;
        for (let k = -N; k <= N; k++) {
          c.beginPath(); c.moveTo(X(k), Y(N)); c.lineTo(X(k), Y(-N)); c.stroke();
          c.beginPath(); c.moveTo(X(-N), Y(k)); c.lineTo(X(N), Y(k)); c.stroke();
        }
        c.lineWidth = 2; c.strokeStyle = Pc.text;
        c.beginPath(); c.moveTo(X(-N), Y(0)); c.lineTo(X(N), Y(0)); c.moveTo(X(0), Y(N)); c.lineTo(X(0), Y(-N)); c.stroke();
        Lab.draw.text(c, 'x', X(N) - 4, Y(0) - 10, { size: 13, weight: 800, align: 'right', color: Pc.text, });
        Lab.draw.text(c, 'y', X(0) + 8, Y(N) + 8, { size: 13, weight: 800, color: Pc.text });
        if (show.numbers) {
          const step = s < 16 ? 5 : s < 24 ? 2 : 1;
          for (let k = -N; k <= N; k++) {
            if (k === 0 || k % step) continue;
            Lab.draw.text(c, neg(k), X(k), Y(0) + 11, { size: 10, weight: 700, align: 'center', color: Pc.muted });
            Lab.draw.text(c, neg(k), X(0) - 5, Y(k), { size: 10, weight: 700, align: 'right', color: Pc.muted });
          }
        }
        // kept lines, a challenge's target, then this screen's line
        kept.forEach((Ln, i) => drawLine(c, Ln, KEPT[i % KEPT.length], 3, [10, 6]));
        if (target) { drawLine(c, target, TARGET, 4); if (target.dots) target.dots.forEach(p => dot(c, p, TARGET, 5)); }
        const Ln = current();
        if (!hideMine) {
          drawLine(c, Ln, MAIN, 4);
          if (show.triangle && Ln && !Ln.vertical) drawTriangle(c, Pc);
          const hs = handles();
          hs.forEach((p, i) => {
            const isPoint = mode === 'slope' || i === 0;
            dot(c, p, isPoint ? Pc.text : Pc.card, isPoint ? 8 : 9, isPoint ? (focus === i && document.activeElement === ctx.stageEl.canvas ? '#FFD23F' : null) : MAIN);
            if (isPoint) {
              // the label sits away from the other handle (and the rise and run labels), inside the grid
              const o = hs[1 - i], sx = o[0] > p[0] || (o[0] === p[0] && p[0] < 0) ? -1 : 1, sy = o[1] > p[1] ? 1 : -1;
              const lx = Math.max(X(-N) + 34, Math.min(X(N) - 34, X(p[0]) + sx * 38)), ly = Math.max(Y(N) + 10, Math.min(Y(-N) - 10, Y(p[1]) + sy * 16));
              Lab.draw.pill(c, lx, ly, `(${neg(p[0])}, ${neg(p[1])})`, Pc.text, { size: 11 });
            }
            else if (focus === i && document.activeElement === ctx.stageEl.canvas) dot(c, p, 'transparent', 13, '#FFD23F');
          });
        }
        // marks: green on the line, grey off it
        const ref = target || (hideMine ? null : Ln);
        marks.forEach(p => dot(c, p, ref && L.onLine(ref, p) ? '#1F9D63' : '#8C8C86', 7, '#fff'));
        if (show.tool) {
          const on = ref && L.onLine(ref, tool);
          c.save(); c.strokeStyle = on ? '#1F9D63' : '#7B4FC9'; c.lineWidth = 2;
          c.beginPath(); c.arc(X(tool[0]), Y(tool[1]), 11, 0, Math.PI * 2); c.stroke();
          c.beginPath(); c.moveTo(X(tool[0]) - 16, Y(tool[1])); c.lineTo(X(tool[0]) + 16, Y(tool[1])); c.moveTo(X(tool[0]), Y(tool[1]) - 16); c.lineTo(X(tool[0]), Y(tool[1]) + 16); c.stroke(); c.restore();
          Lab.draw.pill(c, X(tool[0]), Y(tool[1]) + (tool[1] < -N + 2 ? -28 : 28), `(${neg(tool[0])}, ${neg(tool[1])})` + (on ? ' ✓' : ''), on ? '#1F9D63' : '#7B4FC9', { size: 12 });
        }
        if (sled && Ln) drawSled(c, Ln, dt);
      }
      function drawTriangle(c) {
        // run along, then rise up or down, from the first handle to the second
        const [p, q] = handles(), r = mode === 'slope' ? [q[0] - p[0], q[1] - p[1]] : [run, rise];
        const corner = [p[0] + r[0], p[1]];
        c.save(); c.lineWidth = 3; c.setLineDash([6, 4]);
        c.strokeStyle = '#3C7FC9'; c.beginPath(); c.moveTo(X(p[0]), Y(p[1])); c.lineTo(X(corner[0]), Y(corner[1])); c.stroke();
        c.strokeStyle = '#E9813A'; c.beginPath(); c.moveTo(X(corner[0]), Y(corner[1])); c.lineTo(X(corner[0]), Y(corner[1] + r[1])); c.stroke();
        c.restore();
        if (r[0]) Lab.draw.pill(c, (X(p[0]) + X(corner[0])) / 2, Y(p[1]) + (r[1] > 0 ? 16 : -16), t('tri.run', { n: neg(r[0]) }), '#3C7FC9', { size: 11 });
        if (r[1]) Lab.draw.pill(c, X(corner[0]) + (r[0] > 0 ? 34 : -34), (Y(corner[1]) + Y(corner[1] + r[1])) / 2, t('tri.rise', { n: neg(r[1]) }), '#E9813A', { size: 11 });
      }
      /** The sled: it starts at the high end of the line and slides down, faster on a steeper line. */
      function drawSled(c, Ln, dt) {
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
        if (Ln.vertical) { sled = { y: N, v: 0 }; ctx.announce(t('say.slideVertical')); return; }
        const mv = L.fracValue(Ln.m), bv = L.fracValue(Ln.b);
        if (mv === 0) { sled = { x: 0, t: 0 }; ctx.toast(t('toast.flat')); return; }
        // the high end, inside the grid
        let x = mv > 0 ? N : -N; let y = mv * x + bv;
        if (y > N) x = (N - bv) / mv; else if (y < -N) x = (-N - bv) / mv;
        sled = { x: x - (mv > 0 ? 0.01 : -0.01), v: 0 };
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
      function build() {
        side.eq = ctx.panel(t('panel.eq'));
        side.eqBox = el('div', { class: 'ss-eq', role: 'img' }); side.eq.appendChild(side.eqBox);
        side.work = el('div', { class: 'ss-work' }); side.eq.appendChild(side.work);
        if (mode === 'point') { side.alt = el('p', { class: 'meta', style: 'margin:0' }); side.eq.appendChild(side.alt); }
        const p = side.set = ctx.panel(t('panel.set.' + mode));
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
          else { add('x₁', A[0], -N, N, v => { A = [v, A[1]]; changed(); }); add('y₁', A[1], -N, N, v => { A = [A[0], v]; changed(); }); }
        }
        const acts = el('div', { class: 'row' }); p.appendChild(acts);
        if (mode === 'slope') ctx.button(acts, t('ctl.slide'), slide, 'btn-go').setAttribute('data-k', 'slide');
        else {
          ctx.button(acts, t('ctl.keep'), keep).setAttribute('data-k', 'keep');
          ctx.button(acts, t('ctl.clearKept'), () => { kept = []; refresh(); }).setAttribute('data-k', 'clear');
        }
        side.keptBox = el('ul', { class: 'ss-kept' }); p.appendChild(side.keptBox);
        const sh = ctx.panel(t('panel.show'));
        ctx.check(sh, t('ctl.triangle'), show.triangle, v => { show.triangle = v; });
        ctx.check(sh, t('ctl.numbers'), show.numbers, v => { show.numbers = v; });
        ctx.check(sh, t('ctl.tool'), show.tool, v => { show.tool = v; refresh(); });
        side.toolOut = el('p', { class: 'meta', style: 'margin:0' }); sh.appendChild(side.toolOut);
        ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('side.keys.' + mode) }));
      }
      function refresh() {
        if (!side.eqBox) return;
        const Ln = current();
        if (hideMine) { side.eqBox.replaceChildren(el('span', { text: t('eq.yours') })); side.eqBox.setAttribute('aria-label', t('eq.yours')); }
        else {
          side.eqBox.replaceChildren(...(mode === 'point' ? pointSlope(el, A, m()) : slopeIntercept(el, Ln)));
          side.eqBox.setAttribute('aria-label', mode === 'point' ? sayPS(A, m()) : sayLine(Ln));
        }
        // the slope worked out
        if (mode === 'slope') {
          const r = Q[1] - P[1], u = Q[0] - P[0];
          const steps = [t('work.formula'), neg(`(${Q[1]} − ${P[1]}) ÷ (${Q[0]} − ${P[0]}) = ${r} ÷ ${u}`)];
          if (u === 0) steps.push(t('work.vertical'));
          else steps.push(t('work.slope', { m: neg(L.fracText(L.frac(r, u))) }) + ' · ' + t('dir.' + L.direction(Ln)));
          side.work.replaceChildren(...steps.map(s => el('div', { text: s })));
        } else if (!hideMine) {
          side.work.replaceChildren(el('div', { text: t('work.m', { rise: neg(rise), run, m: neg(L.fracText(m())) }) + ' · ' + t('dir.' + L.direction(Ln)) }),
            el('div', { text: mode === 'intercept' ? t('work.b', { b: neg(b) }) : t('work.point', { x: neg(A[0]), y: neg(A[1]) }) }));
        } else side.work.replaceChildren();
        if (side.alt) side.alt.textContent = hideMine ? '' : t('eq.same', { eq: sayLine(Ln) });
        const vals = mode === 'slope' ? [P[0], P[1], Q[0], Q[1]] : mode === 'intercept' ? [rise, run, b] : [rise, run, A[0], A[1]];
        side.boxes.forEach((i, k) => { if (document.activeElement !== i) i.value = vals[k]; i.disabled = lock; });
        side.keptBox.replaceChildren(...kept.map((K, i) => el('li', {}, [el('span', { class: 'ss-swatch', style: 'background:' + KEPT[i % KEPT.length] }), el('span', { text: sayLine(K) })])));
        side.toolOut.textContent = show.tool ? t('tool.at', { x: neg(tool[0]), y: neg(tool[1]) }) : '';
      }
      build();
      ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('grid.' + mode) });
      refresh();

      return {
        stop() { ctx.stageEl.stop(); },
        line: () => current(),
        points: () => ({ P, Q, A, rise, run, b }),
        marks: () => marks.slice(),
        kept: () => kept.slice(),
        /** Sets the screen up for a challenge. */
        set(o) {
          if (o.P) P = o.P; if (o.Q) Q = o.Q; if (o.A) A = o.A; if (o.b != null) b = o.b;
          if (o.rise != null) setRiseRun(o.rise, o.run);
          if (o.target) target = o.target;
          if (o.kept) kept = o.kept.slice();
          hideMine = !!o.hideMine; lock = !!o.lock; canMark = !!o.marks;
          if (o.tool === false) show.tool = false;
          // a hidden line hides its equation and its settings too
          side.eq.hidden = side.set.hidden = hideMine;
          refresh();
        },
        /** Number boxes in the side panel for a challenge's answers: [{ label }] -> answers() gives their text. */
        ask(fields) {
          const p = el('section', { class: 'panel' }, [el('h3', { text: t('ask.title') })]);
          const ins = fields.map(f => { const id = 'a-' + Math.random().toString(36).slice(2, 7); const i = el('input', { id, type: 'text', inputmode: 'text', autocomplete: 'off', class: 'ss-num', style: 'width:7em' }); p.appendChild(el('label', { for: id, class: 'ss-field' }, [el('span', { text: f }), i])); return i; });
          p.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('ask.help') }));
          ctx.side.insertBefore(p, ctx.side.children[1] || null);
          this.answers = () => ins.map(i => i.value);
        },
        answers: () => [],
        debug: () => ({ mode, line: current() && { ...current(), text: L.equationText(current()) }, P, Q, A, rise, run, b, kept: kept.map(K => L.equationText(K)), tool, marks: marks.slice(), sled: !!sled,
          geo: { cx: geo.cx, cy: geo.cy, s: geo.s }, handles: handles() }),
      };
    };
  }

  // ------------------------------------------------------------------------------------------------ challenges
  const same = (Ln, mN, mD, bN, bD) => Ln && !Ln.vertical && L.fracEq(Ln.m, L.frac(mN, mD)) && L.fracEq(Ln.b, L.frac(bN, bD || 1));
  const slopeIs = (Ln, n, d) => Ln && !Ln.vertical && L.fracEq(Ln.m, L.frac(n, d));
  const mText = Ln => (!Ln ? '' : Ln.vertical ? '∞' : neg(L.fracText(Ln.m)));
  const LEVELS = [
    { id: 'slope2', screen: 'slope', setup: (ctx, i) => i.set({ P: [-2, -3], Q: [3, -1] }),
      check: (ctx, i) => { const Ln = i.line(); return slopeIs(Ln, 2, 1) ? { ok: true, text: ctx.t('ok.slope2') } : { ok: false, text: ctx.t(Ln && Ln.vertical ? 'check.vertical' : 'check.slopeIs', { m: mText(Ln) }) }; } },
    { id: 'negHalf', screen: 'slope', setup: (ctx, i) => i.set({ P: [-4, 1], Q: [2, 4] }),
      check: (ctx, i) => { const Ln = i.line(); if (slopeIs(Ln, -1, 2)) return { ok: true, text: ctx.t('ok.negHalf') }; return { ok: false, text: ctx.t(Ln && !Ln.vertical && Ln.m.n > 0 ? 'check.goesUp' : 'check.slopeIs', { m: mText(Ln) }) }; } },
    { id: 'graph1', screen: 'intercept', setup: (ctx, i) => i.set({ rise: 1, run: 1, b: 0, tool: false }),
      check: (ctx, i) => { const Ln = i.line(); if (same(Ln, 2, 1, -3)) return { ok: true, text: ctx.t('ok.graph1') }; return { ok: false, text: !L.fracEq(Ln.b, L.frac(-3)) ? ctx.t('check.b', { b: '−3' }) : ctx.t('check.m', { m: '2' }) }; } },
    { id: 'graph2', screen: 'intercept', setup: (ctx, i) => i.set({ rise: 1, run: 1, b: 0, tool: false }),
      check: (ctx, i) => { const Ln = i.line(); if (same(Ln, -2, 3, 1)) return { ok: true, text: ctx.t('ok.graph2') }; return { ok: false, text: !L.fracEq(Ln.b, L.frac(1)) ? ctx.t('check.b', { b: '1' }) : ctx.t('check.m', { m: '−2/3' }) }; } },
    { id: 'write', screen: 'intercept',
      setup: (ctx, i) => { i.set({ target: Object.assign(L.lineThrough([-2, -1], [2, 5]), { dots: [[-2, -1], [2, 5]] }), hideMine: true, tool: true }); i.ask([ctx.t('ask.m'), ctx.t('ask.b')]); },
      check: (ctx, i) => {
        const [ms, bs] = i.answers(), mm = L.parseFrac(ms), bb = L.parseFrac(bs);
        if (!mm || !bb) return { ok: false, text: ctx.t('check.answer') };
        if (L.fracEq(mm, L.frac(3, 2)) && L.fracEq(bb, L.frac(2))) return { ok: true, text: ctx.t('ok.write') };
        return { ok: false, text: !L.fracEq(mm, L.frac(3, 2)) ? ctx.t('check.writeM') : ctx.t('check.writeB') };
      } },
    { id: 'pointSlope', screen: 'point', setup: (ctx, i) => i.set({ A: [-1, -2], rise: 1, run: 1 }),
      check: (ctx, i) => { const Ln = i.line(); if (slopeIs(Ln, 3, 1) && L.onLine(Ln, [2, 1])) return { ok: true, text: ctx.t('ok.pointSlope') }; return { ok: false, text: !L.onLine(Ln, [2, 1]) ? ctx.t('check.through') : ctx.t('check.m', { m: '3' }) }; } },
    { id: 'place', screen: 'intercept', setup: (ctx, i) => i.set({ rise: -1, run: 1, b: 4, lock: true, hideMine: true, marks: true, tool: false }),
      check: (ctx, i) => {
        const Ln = i.line(), ms = i.marks(), on = ms.filter(p => L.onLine(Ln, p)), off = ms.length - on.length;
        if (off) return { ok: false, text: ctx.t('check.off', { n: off }) };
        return on.length >= 3 ? { ok: true, text: ctx.t('ok.place') } : { ok: false, text: ctx.t('check.more', { n: 3 - on.length }) };
      } },
    { id: 'parallel', screen: 'intercept', setup: (ctx, i) => i.set({ kept: [{ m: L.frac(2), b: L.frac(1) }], rise: 1, run: 1, b: 0, tool: false }),
      check: (ctx, i) => { const Ln = i.line(); if (same(Ln, 2, 1, -3)) return { ok: true, text: ctx.t('ok.parallel') }; return { ok: false, text: !slopeIs(Ln, 2, 1) ? ctx.t('check.parallel') : ctx.t('check.b', { b: '−3' }) }; } },
  ];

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
    ],
    levels: LEVELS,
  });
})();
