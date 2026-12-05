// Molecule Workshop (labkit/activities/molecule-workshop): build molecules from atoms on a workbench.
// Screens: One molecule (kits, a box for each molecule), Many molecules (boxes that want 2 or 3: coefficients) and Free
// build (every atom, a log of the molecules found); a 3D view of any finished molecule with its shape and bond angle;
// nine challenges. Everything the pointer does, the side panel does too (keyboard and screen readers).
// The chemistry is labkit/models/molecules.js (Molecules here); the shell is labkit/core/lab.js (Lab).
/* global Lab, Molecules, I18N, ABOUT */
(function () {
  'use strict';
  const M = Molecules, E = M.ELEMENTS;
  // subscript digits (U+2080..) for formulas: H2O -> H₂O
  const sub = f => String(f).replace(/\d/g, d => String.fromCharCode(0x2080 + +d));
  const ALL = M.SYMBOLS.slice();
  // Free build's atom sets: every atom, or a smaller set to explore one corner of chemistry
  const SETS = {
    all: ALL,
    fuels: ['C', 'H', 'O'],
    life: ['C', 'H', 'N', 'O', 'S', 'P'],
    halogens: ['C', 'H', 'F', 'Cl', 'Br', 'I'],
    beyond: ['H', 'B', 'Si', 'N', 'O', 'F', 'Cl', 'P', 'S', 'Se', 'As'],
  };
  const byKey = Object.fromEntries(M.LIBRARY.map(m => [m.key, m]));

  // The collections: the atoms and the order boxes (key, how many). Each collection has the atoms its boxes need and a
  // spare or two, so one slip doesn't end it. Its atoms come in two or three atom kits (trays of jars) stepped with the
  // arrows and dots under the bench: given here (trays) for the first collections, else split by box (splitTrays).
  const KITS = {
    one: [
      { atoms: { H: 5, O: 3, C: 1, N: 2 }, boxes: [['water', 1], ['oxygen', 1], ['hydrogen', 1], ['co2', 1], ['nitrogen', 1]],
        trays: [{ H: 3, O: 1 }, { H: 2, O: 2 }, { C: 1, O: 2, N: 2 }] },
      { atoms: { H: 5, N: 3, Cl: 1 }, boxes: [['ammonia', 1], ['nitrogen', 1], ['hcl', 1]] },
      { atoms: { C: 2, H: 7, O: 2, S: 1 }, boxes: [['methane', 1], ['co2', 1], ['h2s', 1]] },
      { atoms: { C: 2, H: 4, N: 1, O: 1, F: 2 }, boxes: [['hcn', 1], ['formaldehyde', 1], ['fluorine', 1]] },
      { atoms: { C: 3, H: 11, O: 3 }, boxes: [['ethene', 1], ['methanol', 1], ['peroxide', 1]] },
      { atoms: { C: 3, H: 11, O: 1, Cl: 1, Br: 1 }, boxes: [['ethanol', 1], ['chloromethane', 1], ['hbr', 1]] },
      { atoms: { C: 4, H: 4, N: 1, O: 2 }, boxes: [['ethyne', 1], ['hcn', 1], ['co2', 1]] },
      { atoms: { C: 2, H: 10, O: 2, N: 1, S: 1 }, boxes: [['acetic', 1], ['ammonia', 1], ['h2s', 1]] },
      { atoms: { C: 6, H: 8, Cl: 1 }, boxes: [['benzene', 1], ['hcl', 1]] },
    ],
    many: [
      { atoms: { H: 15, O: 8, C: 2, N: 2 }, boxes: [['co2', 2], ['oxygen', 2], ['hydrogen', 4], ['ammonia', 2]],
        trays: [{ H: 9, O: 4 }, { C: 2, O: 4 }, { N: 2, H: 6 }] },
      { atoms: { H: 11, O: 2 }, boxes: [['water', 2], ['hydrogen', 3]] },
      { atoms: { N: 2, H: 10, F: 3 }, boxes: [['ammonia', 2], ['hf', 3]] },
      { atoms: { C: 4, H: 9, O: 4 }, boxes: [['co2', 2], ['methane', 2]] },
      { atoms: { H: 4, Cl: 7 }, boxes: [['hcl', 3], ['chlorine', 2]] },
      { atoms: { C: 2, H: 9, O: 8 }, boxes: [['methanol', 2], ['oxygen', 3]] },
      { atoms: { N: 4, H: 9, O: 1 }, boxes: [['nitrogen', 1], ['ammonia', 2], ['water', 1]] },
      { atoms: { C: 4, H: 13 }, boxes: [['ethene', 2], ['hydrogen', 2]] },
      { atoms: { C: 3, O: 9, H: 7 }, boxes: [['co2', 3], ['water', 3]] },
    ],
  };

  /** A collection's atoms in atom kits: each box's molecules in one kit (box i in kit i mod n, n = 2 or 3), the spares
   *  in the first kit. The same split for the same collection, every time. */
  function splitTrays(atoms, boxes) {
    const n = Math.max(1, Math.min(3, boxes.length)), T = Array.from({ length: n }, () => ({})), left = { ...atoms };
    boxes.forEach(([key, need], i) => {
      for (const [e, k] of Object.entries(M.countsOf(byKey[key].formula))) {
        const take = Math.min(left[e] || 0, k * need);
        if (take > 0) { T[i % n][e] = (T[i % n][e] || 0) + take; left[e] -= take; }
      }
    });
    for (const e in left) if (left[e] > 0) T[0][e] = (T[0][e] || 0) + left[e];
    // each kit's jars in the collection's own order
    const order = Object.keys(atoms);
    return T.map(k => Object.fromEntries(order.filter(e => k[e] > 0).map(e => [e, k[e]]))).filter(k => Object.keys(k).length);
  }

  // ------------------------------------------------------------------------------------------------ colors
  let palAt = 0, pal = null;
  function colors() {
    const now = performance.now();
    if (pal && now - palAt < 500) return pal;
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    pal = { card: v('--card'), card2: v('--card-2'), line: v('--line'), text: v('--text'), muted: v('--muted'), bg: v('--bg'), ok: v('--ok'), okBg: v('--ok-bg'), spark: '#FFD23F', mint: '#66C792', leaf: '#1F9D63' };
    palAt = now;
    return pal;
  }
  const light = hex => { const n = parseInt(hex.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 150; };

  // ------------------------------------------------------------------------------------------------ 3D drawing
  /** Draws a molecule's 3D shape P ({ id: [x, y, z] }) turned by yaw and pitch, centred at (cx, cy), unit = px per Å-ish. */
  function render3d(c, build, P, cx, cy, unit, yaw, pitch, opt) {
    opt = opt || {};
    const cy_ = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const Q = {};
    for (const id in P) {
      const [x, y, z] = P[id];
      const x1 = x * cy_ + z * sy, z1 = -x * sy + z * cy_;
      const y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      const f = 1 / (1 + z2 * 0.06);
      Q[id] = [cx + x1 * unit * f, cy + y2 * unit * f, z2, f];
    }
    const el = id => build.atoms.find(a => a.id === +id).el;
    const items = [];
    for (const b of build.bonds) {
      if (!(b.a in Q) || !(b.b in Q)) continue;
      const A = Q[b.a], B = Q[b.b], mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2, (A[2] + B[2]) / 2];
      items.push({ z: (A[2] + mid[2]) / 2 + 0.01, bond: [A, mid, el(b.a), b.order, A, B] });
      items.push({ z: (B[2] + mid[2]) / 2 + 0.01, bond: [B, mid, el(b.b), b.order, A, B] });
    }
    for (const id in Q) items.push({ z: Q[id][2], atom: id });
    items.sort((p, q) => q.z - p.z);
    for (const it of items) {
      if (it.bond) {
        const [S0, T, e, order, A, B] = it.bond;
        const dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
        // start at the ball's edge (as far as it shows on the screen), not its middle
        const rr = unit * 0.42 * E[e].r * S0[3] * 0.8, sl = Math.hypot(T[0] - S0[0], T[1] - S0[1]) || 1, cut = Math.min(0.9, rr / sl);
        const S = [S0[0] + (T[0] - S0[0]) * cut, S0[1] + (T[1] - S0[1]) * cut, S0[2], S0[3]];
        const w = Math.max(3, unit * 0.16 * S[3]) / (order > 1 ? 1.4 : 1);
        for (let k = 0; k < order; k++) {
          const off = (k - (order - 1) / 2) * w * 1.35;
          Lab.draw.rod(c, S[0] + nx * off, S[1] + ny * off, T[0] + nx * off, T[1] + ny * off, w, E[e].color === '#F4F1E6' ? '#D9D4C3' : E[e].color);
        }
      } else {
        const id = it.atom, e = el(id), q = Q[id], r = unit * 0.42 * E[e].r * q[3];
        Lab.draw.sphere(c, q[0], q[1], r, E[e].color, { shadow: false });
        if (opt.labels) Lab.draw.text(c, e, q[0], q[1] + 1, { size: Math.max(10, r * 0.8), weight: 800, align: 'center', color: light(E[e].color) ? '#141414' : '#FFFDF2' });
      }
    }
  }
  function span(P) { let m = 0.5; for (const id in P) m = Math.max(m, Math.hypot(...P[id])); return m; }

  const shapes = {};
  function shapeOf(key) { return shapes[key] || (shapes[key] = (() => { const b = M.buildOf(key); return { b, P: M.shape3d(b) }; })()); }

  // ------------------------------------------------------------------------------------------------ the hero
  const HERO = [['water', 0.12, 0.3, 1.0], ['co2', 0.36, 0.22, 0.85], ['methane', 0.6, 0.3, 1.0], ['benzene', 0.86, 0.3, 0.85], ['ammonia', 0.93, 0.74, 0.7], ['ethanol', 0.73, 0.7, 0.7]];
  function hero(c, w, h, time) {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#2E9E6B'); g.addColorStop(0.55, '#3FA9A0'); g.addColorStop(1, '#3C7FC9');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // soft lights
    for (let i = 0; i < 9; i++) {
      const x = ((i * 0.137 + 0.05) % 1) * w + Math.sin(time * 0.3 + i) * 12, y = ((i * 0.291 + 0.1) % 1) * h, r = 30 + (i % 4) * 22;
      const rg = c.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(255,255,255,0.16)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = rg; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    }
    // the lab bench line
    c.fillStyle = 'rgba(20,20,20,0.12)'; c.fillRect(0, h * 0.86, w, h * 0.14);
    const unit = Math.min(w / 14, h / 5.5);
    HERO.forEach(([key, fx, fy, s], i) => {
      const { b, P } = shapeOf(key);
      const bob = Math.sin(time * 0.8 + i * 1.3) * 6;
      render3d(c, b, P, fx * w, fy * h + bob, unit * s, time * 0.35 + i, 0.5 + Math.sin(time * 0.2 + i) * 0.25);
    });
    const shade = c.createLinearGradient(0, h * 0.45, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.35)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
  }

  // ------------------------------------------------------------------------------------------------ the bench
  function mountBench(mode) {
    return function (ctx) {
      const t = ctx.t;
      const molName = m => t('mol.' + m.key);
      const elName = e => t('el.' + e);
      let build = M.newBuild();
      let jars = {}, trays = [jars], tray = 0, boxes = [], kit = 0, sel = null, drag = null, tap = null, flash = {}, cutting = false;
      const found = new Set((ctx.store.get('mw.found', []) || []).filter(k => byKey[k]));
      let announced = new Set(), cued = new Set();
      let lewisOn = !!ctx.store.get('mw.lewis', false);
      let atomSet = mode === 'free' && !ctx.level ? (SETS[ctx.store.get('mw.set', 'all')] ? ctx.store.get('mw.set', 'all') : 'all') : 'all';
      let quiz = null, locked = false, qyaw = 0.6, qpitch = 0.35;
      const dialogs = new Set();   // open dialogs (3D, name patterns), removed when the screen stops
      const L = () => geo.L;
      const geo = { w: 1, h: 1, base: 20, L: 44, top: 12, jarTop: 0, jars: [], boxes: [] };

      /** Kit i: the fixed kits first, then a fresh one made for each number after them (endless, the same for a number). */
      function setKit(i) {
        build = M.newBuild(); sel = null; announced = new Set(); cued = new Set();
        if (mode === 'free') { trays = [Object.fromEntries(SETS[atomSet].map(e => [e, Infinity]))]; boxes = []; }
        else {
          const list = KITS[mode]; kit = Math.max(0, i | 0);
          const k = kit < list.length ? list[kit] : (() => { const g = M.makeKit(mode, kit); return { atoms: g.atoms, boxes: g.boxes }; })();
          trays = k.trays ? k.trays.map(x => ({ ...x })) : splitTrays(k.atoms, k.boxes);
          boxes = k.boxes.map(([key, need]) => ({ key, need, have: 0 }));
        }
        tray = 0; jars = trays[0];
        if (geo.w > 1) layout(geo.w, geo.h);
        refresh();
      }
      function setAtoms(atoms) { build = M.newBuild(); sel = null; announced = new Set(); cued = new Set(); jars = { ...atoms }; trays = [jars]; tray = 0; boxes = []; if (geo.w > 1) layout(geo.w, geo.h); refresh(); }
      /** Shows atom kit i of the collection (the bench's arrows and dots, the side panel's ‹ ›). Atoms on the bench stay. */
      function setTray(i) {
        tray = Math.max(0, Math.min(trays.length - 1, i | 0)); jars = trays[tray];
        if (geo.w > 1) layout(geo.w, geo.h);
        refresh();
        ctx.announce(t('tray.now', { n: tray + 1, of: trays.length, list: Object.entries(jars).map(([e, n]) => n + ' ' + elName(e).toLowerCase()).join(', ') }));
      }
      const total = e => trays.reduce((n, k) => n + (k[e] === Infinity ? Infinity : k[e] || 0), 0);
      /** Takes one atom of e: from the kit on show first, then the others. Returns the kit it came from, or -1. */
      function takeAny(e) {
        const order = [tray, ...trays.map((_, i) => i).filter(i => i !== tray)];
        for (const i of order) if (trays[i][e] > 0) { if (trays[i][e] !== Infinity) trays[i][e]--; return i; }
        return -1;
      }
      /** Puts an atom back in the kit it came from (or the one on show, or any kit with that element). */
      function giveBack(a) {
        const has = i => trays[i] && a.el in trays[i];
        const i = a.tray != null && has(a.tray) ? a.tray : has(tray) ? tray : trays.findIndex((k, j) => has(j));
        const k = trays[i < 0 ? tray : i];
        if (k[a.el] !== Infinity) k[a.el] = (k[a.el] || 0) + 1;
      }
      const kitDone = () => boxes.length > 0 && boxes.every(b => b.have >= b.need);

      // geometry
      function layout(w, h) {
        geo.w = w; geo.h = h;
        geo.base = Math.max(14, Math.min(24, Math.min(w, h) / 18));
        geo.L = geo.base * 2.25;
        const top = goalBottom();
        const els = Object.keys(jars), n = els.length;
        // one row, or two when one would make the jars too narrow (every atom on a phone)
        const rows = n > 7 && (w - 16) / n - 6 < 46 ? 2 : 1, per = Math.ceil(n / rows);
        const jh = rows > 1 ? Math.max(58, Math.min(78, h * 0.12)) : Math.max(74, Math.min(96, h * 0.17));
        const jw = Math.min(104, (w - 16) / Math.max(1, per) - 6);
        // a collection's atom kits: a row with arrows and dots over the jars
        const stepH = trays.length > 1 ? 34 : 0, jarsY = n ? h - rows * (jh + 6) - 2 : h;
        geo.jarTop = jarsY - stepH;
        geo.step = stepH ? { y: jarsY - stepH / 2 - 1 } : null;
        geo.jars = els.map((e, i) => {
          const r = Math.floor(i / per), inRow = r < rows - 1 ? per : n - per * (rows - 1), k = i - r * per;
          const x0 = (w - (jw + 6) * inRow + 6) / 2;
          return { e, x: x0 + k * (jw + 6), y: jarsY + r * (jh + 6), w: jw, h: jh };
        });
        // the boxes: one row, or two when one row would make them too narrow to read (five boxes on a phone)
        const nb = boxes.length, brows = nb > 3 && (w - 16) / nb - 8 < 100 ? 2 : 1, bper = Math.ceil(nb / brows);
        const bw = nb ? Math.min(220, (w - 16) / bper - 8) : 0, bh = boxes.some(b => b.have > 0) ? 76 : 62;
        geo.boxes = boxes.map((b, i) => {
          const r = Math.floor(i / bper), inRow = r < brows - 1 ? bper : nb - bper * (brows - 1), k = i - r * bper;
          const bx0 = (w - (bw + 8) * inRow + 8) / 2;
          return { b, x: bx0 + k * (bw + 8), y: top + r * (bh + 6), w: bw, h: bh };
        });
        geo.top = top + (nb ? brows * (bh + 6) + 4 : 0);
      }
      const R = e => geo.base * E[e].r;
      const atom = id => build.atoms.find(a => a.id === id);
      const pieceOf = id => M.pieces(build).find(p => p.includes(id)) || [id];
      const neighbours = id => build.bonds.filter(b => b.a === id || b.b === id).map(b => (b.a === id ? b.b : b.a));
      const inRect = (x, y, r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

      function clampPiece(ids) {
        let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
        for (const id of ids) { const a = atom(id), r = R(a.el); minx = Math.min(minx, a.x - r); maxx = Math.max(maxx, a.x + r); miny = Math.min(miny, a.y - r); maxy = Math.max(maxy, a.y + r); }
        let dx = 0, dy = 0;
        if (minx < 6) dx = 6 - minx; else if (maxx > geo.w - 6) dx = geo.w - 6 - maxx;
        if (miny < geo.top) dy = geo.top - miny; else if (maxy > geo.jarTop - 6) dy = geo.jarTop - 6 - maxy;
        for (const id of ids) { const a = atom(id); a.x += dx; a.y += dy; }
      }

      /** The best free direction around atom b (radians): away from its bonds and from other atoms, near `pref`. */
      function bestAngle(b, skip, pref) {
        const A = atom(b), near = neighbours(b).filter(n => !skip.includes(n)).map(n => Math.atan2(atom(n).y - A.y, atom(n).x - A.x));
        const sep = idealSep(b);
        let best = 0, score = -Infinity;
        for (let k = 0; k < 72; k++) {
          const ang = (k / 72) * Math.PI * 2, px = A.x + Math.cos(ang) * L(), py = A.y + Math.sin(ang) * L();
          // as near the ideal angle from the closest bond as can be (water bent, carbon's four bonds square on paper)
          const gaps = near.map(n => Math.abs(Math.atan2(Math.sin(ang - n), Math.cos(ang - n))));
          let s = near.length ? -Math.abs(Math.min(...gaps) - sep) * 2 - (Math.min(...gaps) < sep * 0.8 ? 3 : 0) : 0;
          if (pref != null) s -= 0.6 * Math.abs(Math.atan2(Math.sin(ang - pref), Math.cos(ang - pref)));
          for (const o of build.atoms) if (o.id !== b && !skip.includes(o.id)) { const d = Math.hypot(o.x - px, o.y - py); if (d < L() * 1.5) s -= (L() * 1.5 - d) / L() * 3; }
          if (px < 20 || px > geo.w - 20 || py < geo.top + 10 || py > geo.jarTop - 10) s -= 2;
          if (s > score) { score = s; best = ang; }
        }
        return best;
      }

      /** The angle a new bond on atom b best makes with its others, on paper: oxygen and sulfur bent (105°), nitrogen
       *  and phosphorus 120°, carbon 90° (its four bonds in a cross), 120° beside a double bond, straight beside a triple
       *  or two doubles. */
      function idealSep(b) {
        const e = atom(b).el, orders = build.bonds.filter(x => x.a === b || x.b === b).map(x => x.order);
        // sulfur or phosphorus with more neighbours than its plain valence: spread them round evenly
        if (E[e].more && orders.length >= 2) return (Math.max(60, 360 / (orders.length + 1)) * Math.PI) / 180;
        if (E[e].valence === 3 && e === 'B') return (120 * Math.PI) / 180;
        const deg = E[e].valence === 2 ? (orders.some(o => o === 2) ? 180 : 105) : E[e].valence === 3 ? (orders.some(o => o > 1) ? 180 : 120)
          : orders.some(o => o === 3) || orders.filter(o => o === 2).length > 1 ? 180 : orders.some(o => o === 2) ? 120 : 90;
        return (deg * Math.PI) / 180;
      }
      /** Joins atom a (and its piece) to atom b: the piece turns and moves so a sits one bond away from b. */
      function attach(a, b) {
        const ids = pieceOf(a), A = atom(a), B = atom(b);
        const ang = bestAngle(b, ids, Math.atan2(A.y - B.y, A.x - B.x));
        const tx = B.x + Math.cos(ang) * L(), ty = B.y + Math.sin(ang) * L();
        if (ids.length > 1) {
          let cx = 0, cy = 0; for (const id of ids) { cx += atom(id).x; cy += atom(id).y; } cx /= ids.length; cy /= ids.length;
          const rot = ang - Math.atan2(cy - A.y, cx - A.x), co = Math.cos(rot), si = Math.sin(rot);
          for (const id of ids) { const p = atom(id); const dx = p.x - A.x, dy = p.y - A.y; p.x = A.x + dx * co - dy * si; p.y = A.y + dx * si + dy * co; }
        }
        const dx = tx - A.x, dy = ty - A.y;
        for (const id of ids) { atom(id).x += dx; atom(id).y += dy; }
        return M.bond(build, a, b);
      }

      /** After a drop: the closest pair of atoms (one dropped, one on the bench) with a bond open each, if close; failing
       *  that, a closer pair where one is finished but may share more (sulfur in SO2 taking a third oxygen). */
      function snapPair(ids) {
        let best = null, more = null;
        for (const a of ids) for (const o of build.atoms) {
          if (ids.includes(o.id) || !M.canBond(build, a, o.id)) continue;
          const d = Math.hypot(atom(a).x - o.x, atom(a).y - o.y), open = M.freeBonds(build, a) > 0 && M.freeBonds(build, o.id) > 0;
          if (open && d < L() * 1.7 && (!best || d < best.d)) best = { a, b: o.id, d };
          if (!open && d < L() * 1.2 && (!more || d < more.d)) more = { a, b: o.id, d };
        }
        return best || more;
      }
      function trySnap(ids) {
        const best = snapPair(ids);
        if (best) { attach(best.a, best.b); ctx.sfx('click'); return true; }
        return false;
      }

      function freeSpot() {
        const cx = geo.w / 2, cy = (geo.top + geo.jarTop) / 2;
        for (let r = 0; r < 12; r++) for (let k = 0; k < Math.max(1, r * 6); k++) {
          const ang = (k / Math.max(1, r * 6)) * Math.PI * 2, x = cx + Math.cos(ang) * r * L() * 1.2, y = cy + Math.sin(ang) * r * L() * 0.9;
          if (x < 30 || x > geo.w - 30 || y < geo.top + 20 || y > geo.jarTop - 20) continue;
          if (build.atoms.every(o => Math.hypot(o.x - x, o.y - y) > L() * 1.6)) return [x, y];
        }
        return [cx + (Math.random() - 0.5) * 40, cy];
      }

      /** Adds an atom from its jar: bonded to the selected atom where both have a bond free, else in a free spot. */
      function addFromJar(e, only) {
        // the side panel's buttons take from the kit on show first, then from the collection's other kits; a tap on a jar
        // takes from that kit (only)
        const from = only == null ? takeAny(e) : trays[only][e] > 0 ? (trays[only][e] !== Infinity && trays[only][e]--, only) : -1;
        if (from < 0) return;
        const [x, y] = freeSpot();
        const a = M.addAtom(build, e, x, y);
        a.tray = from;
        if (sel && atom(sel) && M.canBond(build, sel, a.id)) {
          attach(a.id, sel);
          clampPiece(pieceOf(a.id));
          if (M.freeBonds(build, sel) < 1 && M.freeBonds(build, a.id) > 0) sel = a.id;
        } else sel = a.id;
        ctx.sfx('click');
        refresh();
      }
      function toJar(ids) {
        for (const id of ids) { const a = atom(id); if (!a) continue; giveBack(a); M.removeAtom(build, id); }
        if (sel && !atom(sel)) sel = null;
        refresh();
      }
      function apart(ids) {
        let cx = 0, cy = 0; for (const id of ids) { cx += atom(id).x; cy += atom(id).y; } cx /= ids.length; cy /= ids.length;
        for (const id of ids) for (const n of neighbours(id)) M.unbond(build, id, n);
        for (const id of ids) { const a = atom(id), ang = Math.atan2(a.y - cy, a.x - cx); a.x += Math.cos(ang) * L() * 0.6; a.y += Math.sin(ang) * L() * 0.6; clampPiece([id]); }
        refresh();
      }
      function intoBox(ids, box) {
        const mol = M.identify(build, ids);
        if (!box) box = boxes.find(b => mol && b.key === mol.key && b.have < b.need);
        if (!box) return false;
        // the box's own atoms with bonds still open (O-O with a single bond for O2): say what is missing, not "wrong box"
        const open = ids.reduce((n, id) => n + M.freeBonds(build, id), 0);
        if (!mol && open > 0) {
          const same = M.formulaOf(build, ids) === byKey[box.key].formula;
          const msg = same ? t('box.almost', { name: molName(byKey[box.key]) }) : t('unfinished', { n: open });
          ctx.toast(msg); ctx.announce(msg); ctx.sfx('hit'); return false;
        }
        if (!mol || mol.key !== box.key) { ctx.toast(t('box.wrong', { name: molName(byKey[box.key]) + ' (' + sub(byKey[box.key].shown) + ')' })); ctx.sfx('hit'); return false; }
        if (box.have >= box.need) { ctx.toast(t('box.full')); return false; }
        for (const id of ids) M.removeAtom(build, id);
        box.have++; flash[box.key] = performance.now();
        if (sel && !atom(sel)) sel = null;
        ctx.announce(t('box.in', { name: molName(mol) })); ctx.sfx('coin');
        if (boxes.every(b => b.have >= b.need)) {
          ctx.toast(t('kit.done')); ctx.say(t('kit.done')); ctx.sfx('win');
          try { if (!ctx.reduce && typeof BRB !== 'undefined' && BRB.fx) BRB.fx.confetti(); } catch (e) { /* fine */ }
        }
        refresh();
        return true;
      }
      function cycle(a, b) {
        const before = M.bondBetween(build, a, b).order, after = M.cycleBond(build, a, b);
        if (after === before) ctx.toast(t('bond.noRoom'));
        else ctx.announce(t('bond.now', { kind: t('bond.order.' + after) }));
        ctx.sfx('click');
        refresh();
      }
      /** Cuts the bond between a and b (all of it: a double bond goes too); the two pieces move a little apart. */
      function cut(a, b) {
        if (!M.bondBetween(build, a, b)) return;
        M.unbond(build, a, b);
        const pa = pieceOf(a), pb = pieceOf(b);
        if (!pa.includes(b)) {
          const A = atom(a), B = atom(b), dx = B.x - A.x, dy = B.y - A.y, l = Math.hypot(dx, dy) || 1, push = L() * 0.35;
          for (const id of pa) { atom(id).x -= dx / l * push; atom(id).y -= dy / l * push; }
          for (const id of pb) { atom(id).x += dx / l * push; atom(id).y += dy / l * push; }
          clampPiece(pa); clampPiece(pb);
        }
        ctx.announce(t('bond.cut', { a: elName(atom(a).el), b: elName(atom(b).el) })); ctx.sfx('hit');
        refresh();
      }
      function setCutting(on) {
        cutting = !!on;
        if (cutBtn) { cutBtn.setAttribute('aria-pressed', String(cutting)); cutBtn.classList.toggle('btn-ghost', !cutting); cutBtn.classList.toggle('btn-warn', cutting); cutBtn.textContent = cutting ? t('cut.on') : t('cut.off'); }
        ctx.announce(t(cutting ? 'cut.onSay' : 'cut.offSay'));
      }
      /** Takes one molecule back out of its box: it comes back onto the bench, built as it was, laid flat the way its
       *  3D shape is seen best (the view where its atoms are furthest apart: a ring face on). */
      function takeOut(box) {
        if (!box || box.have < 1) return;
        placeMol(box.key);
        box.have--; sel = null;
        ctx.announce(t('box.out', { name: molName(byKey[box.key]) })); ctx.sfx('click');
        refresh();
      }
      /** Puts a LIBRARY molecule on the bench, built, laid flat the way it is seen best. -> its atom ids */
      function placeMol(key) {
        const src = M.buildOf(key), S = M.shape3d(src), ids0 = src.atoms.map(a => a.id);
        let best = null;
        for (let i = 0; i < 12; i++) for (let k = 0; k < 12; k++) {
          const yaw = (i / 12) * Math.PI, pitch = (k / 12) * Math.PI, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
          const xy = ids0.map(id => { const [x, y, z] = S[id], x1 = x * cy + z * sy, z1 = -x * sy + z * cy; return [x1, y * cp - z1 * sp]; });
          let m = Infinity;
          for (let a = 0; a < xy.length; a++) for (let b = a + 1; b < xy.length; b++) m = Math.min(m, Math.hypot(xy[a][0] - xy[b][0], xy[a][1] - xy[b][1]));
          if (!best || m > best.m + 1e-6) best = { m, xy };
        }
        const [x0, y0] = freeSpot(), f = L() / 1.3, map = {};
        let mx = 0, my = 0; for (const [x, y] of best.xy) { mx += x; my += y; } mx /= ids0.length; my /= ids0.length;
        src.atoms.forEach((a, n) => { map[a.id] = M.addAtom(build, a.el, x0 + (best.xy[n][0] - mx) * f, y0 + (best.xy[n][1] - my) * f).id; });
        for (const sb of src.bonds) { const nb = M.bond(build, map[sb.a], map[sb.b]); if (nb) nb.order = sb.order; }
        clampPiece(Object.values(map));
        return Object.values(map);
      }

      // ---------------------------------------------------------------------------------------------- the pointer
      const hitAtom = (x, y) => { for (let i = build.atoms.length - 1; i >= 0; i--) { const a = build.atoms[i]; if (Math.hypot(a.x - x, a.y - y) <= R(a.el) + 4) return a.id; } return null; };
      function hitBond(x, y) {
        for (const b of build.bonds) {
          const A = atom(b.a), B = atom(b.b), dx = B.x - A.x, dy = B.y - A.y, l2 = dx * dx + dy * dy || 1;
          const u = Math.max(0, Math.min(1, ((x - A.x) * dx + (y - A.y) * dy) / l2));
          if (Math.hypot(A.x + u * dx - x, A.y + u * dy - y) < Math.max(12, geo.base * 0.7) && u > 0.15 && u < 0.85) return b;
        }
        return null;
      }
      function down(x, y) {
        tap = { x, y, moved: false };
        if (quiz && quiz.kind !== 'lewis') { drag = { turn: true, lx: x, ly: y }; return; }
        const btnHit = geo.btns.find(r => inRect(x, y, r));
        if (btnHit) { tap.btn = btnHit; return; }
        if (locked) return;
        const jar = geo.jars.find(j => inRect(x, y, j));
        if (jar) {
          if (!(jars[jar.e] > 0)) { ctx.toast(t('jar.none')); return; }
          jars[jar.e]--;
          const a = M.addAtom(build, jar.e, x, y);
          a.tray = tray;
          drag = { ids: [a.id], fromJar: true, lx: x, ly: y };
          sel = a.id;
          return;
        }
        const id = hitAtom(x, y);
        if (id == null) { const r = geo.boxes.find(q => inRect(x, y, q)); if (r) { tap.box = r.b; return; } }
        if (id != null) {
          drag = { ids: pieceOf(id), lx: x, ly: y, ox: x, oy: y, from: pieceOf(id).map(i => [i, atom(i).x, atom(i).y]) }; sel = id;
          // hold it still for its wheel (the Manipulatives' hold to edit)
          const r = ctx.stageEl.canvas.getBoundingClientRect();
          hold = Lab.wheel.startHold(r.left + x, r.top + y, () => {
            hold = null; if (!drag || !atom(id)) return;
            for (const [i, ax, ay] of drag.from) { const a = atom(i); if (a) { a.x = ax; a.y = ay; } }
            drag = null; tap = { held: true };
            openWheel(id, r.left + atom(id).x, r.top + atom(id).y, false);
          });
          return;
        }
        const b = hitBond(x, y);
        tap.bond = b;
      }
      function move(x, y, e, dragging) {
        hover = { x, y };
        if (!drag || !dragging) return;
        if (drag.turn) { qyaw += (x - drag.lx) * 0.01; qpitch = Math.max(-1.4, Math.min(1.4, qpitch + (y - drag.ly) * 0.01)); drag.lx = x; drag.ly = y; return; }
        if (hold && Math.hypot(x - drag.ox, y - drag.oy) > Lab.wheel.SLOP) { hold.cancel(); hold = null; }
        if (Math.hypot(x - tap.x, y - tap.y) > 6) tap.moved = true;
        for (const id of drag.ids) { const a = atom(id); a.x += x - drag.lx; a.y += y - drag.ly; }
        drag.lx = x; drag.ly = y;
      }
      function up(x, y) {
        if (hold) { hold.cancel(); hold = null; }
        if (tap && tap.held) { tap = null; return; }
        if (drag && drag.turn) { drag = null; tap = null; return; }
        if (tap && tap.btn && !drag) { const b = tap.btn; tap = null; if (inRect(x, y, b)) b.fn(); return; }
        const d = drag; drag = null;
        if (!d) {
          if (tap && !tap.moved && tap.bond) (cutting ? cut : cycle)(tap.bond.a, tap.bond.b);
          else if (tap && !tap.moved && tap.box) { if (tap.box.have > 0) takeOut(tap.box); else ctx.toast(t('box.wants', { name: molName(byKey[tap.box.key]) + ' (' + sub(byKey[tap.box.key].shown) + ')' })); }
          else if (tap && !tap.moved) { sel = null; refresh(); }
          tap = null; return;
        }
        if (d.fromJar && !tap.moved) {
          // a tap on a jar: the atom goes on the bench (bonded to the selected atom when it can)
          const a = atom(d.ids[0]); giveBack(a); M.removeAtom(build, a.id); sel = prevSel; addFromJar(a.el, tray); tap = null; return;
        }
        tap = null;
        if (y > geo.jarTop - 4) { toJar(d.ids); return; }
        const box = geo.boxes.find(r => inRect(x, y, r));
        if (box) { if (!intoBox(d.ids, box.b)) { clampPiece(d.ids); refresh(); } return; }
        clampPiece(d.ids);
        trySnap(d.ids);
        clampPiece(pieceOf(d.ids[0]));
        refresh();
      }
      let hover = null, prevSel = null, hold = null;
      geo.btns = [];   // buttons drawn on the bench (Take apart, Next kit): { x, y, w, h, fn }

      // ---------------------------------------------------------------------------------------------- hold to edit
      /** A molecule's wheel, in ring order from the top: See in 3D (a finished one), Copy, Turn, Flip, Take apart, Put
       *  in box (one an open box wants), Delete (its atoms back in their jars, with Undo). Turn and Flip keep it open. */
      function wheelItems(ids) {
        const f = M.finished(build).find(x => x.ids.length === ids.length && x.ids.every(i => ids.includes(i)));
        const box = f && f.mol && boxes.find(b => b.key === f.mol.key && b.have < b.need);
        return [
          f ? { k: 'view3d', icon: 'cube', label: t('side.view3d') } : null,
          { k: 'copy', label: t('wheel.copy') },
          ids.length > 1 ? { k: 'rotate', label: t('wheel.turn') } : null,
          ids.length > 1 ? { k: 'flip', label: t('wheel.flip') } : null,
          ids.length > 1 ? { k: 'apart', label: t('side.apart') } : null,
          box ? { k: 'box', label: t('side.intoBox') } : null,
          { k: 'delete', label: t('wheel.delete'), bad: true },
        ].filter(Boolean);
      }
      function nameOf(ids) {
        const f = M.finished(build).find(x => x.ids.length === ids.length && x.ids.every(i => ids.includes(i)));
        return f && f.mol ? molName(f.mol) : ids.length === 1 ? elName(atom(ids[0]).el) : sub(M.formulaOf(build, ids));
      }
      function openWheel(id, x, y, keyboard) {
        if (!atom(id)) return;
        const ids = pieceOf(id);
        sel = id; refresh();
        Lab.wheel.open({ x, y, keyboard, items: wheelItems(ids), label: t('wheel.menu', { name: nameOf(ids) }), focusBack: () => ctx.stageEl.canvas,
          onPick: k => wheelPick(k, id) });
      }
      const centre = ids => { let cx = 0, cy = 0; for (const i of ids) { cx += atom(i).x; cy += atom(i).y; } return [cx / ids.length, cy / ids.length]; };
      function wheelPick(k, id) {
        if (!atom(id)) return Lab.wheel.close();
        const ids = pieceOf(id), name = nameOf(ids);
        if (k === 'rotate' || k === 'flip') {
          const [cx, cy] = centre(ids), a = Math.PI / 6, co = Math.cos(a), si = Math.sin(a);
          for (const i of ids) {
            const p = atom(i), dx = p.x - cx, dy = p.y - cy;
            if (k === 'rotate') { p.x = cx + dx * co - dy * si; p.y = cy + dx * si + dy * co; } else p.x = cx - dx;
          }
          clampPiece(ids); ctx.sfx('click'); ctx.announce(t(k === 'rotate' ? 'wheel.turned' : 'wheel.flipped', { name }));
          return;   // stays open: turn again, flip back
        }
        Lab.wheel.close(k !== 'delete' && k !== 'apart');
        if (k === 'view3d') { const f = M.finished(build).find(x => x.ids.includes(id)); return view3d(ids, f && f.mol); }
        if (k === 'apart') return apart(ids);
        if (k === 'box') return intoBox(ids);
        if (k === 'copy') return copyPiece(ids, name);
        if (k === 'delete') {
          const snap = JSON.stringify({ build, tray, trays: trays.map(k => Object.fromEntries(Object.entries(k).map(([e, v]) => [e, v === Infinity ? -1 : v]))) });
          toJar(ids);
          Lab.wheel.undo(t('wheel.deleted', { name }), t('wheel.undo'), () => {
            const o = JSON.parse(snap); build = o.build; trays = o.trays.map(k => Object.fromEntries(Object.entries(k).map(([e, v]) => [e, v < 0 ? Infinity : v]))); tray = o.tray; jars = trays[tray];
            sel = null; ctx.announce(t('wheel.back', { name })); refresh();
          });
          ctx.announce(t('wheel.deleted', { name }));
        }
      }
      /** A copy next to it, from atoms still in the jars (all of them, or none: the toast says which are missing). */
      function copyPiece(ids, name) {
        const need = {}; for (const i of ids) need[atom(i).el] = (need[atom(i).el] || 0) + 1;
        const short = Object.keys(need).filter(e => !(total(e) >= need[e]));
        if (short.length) { const msg = t('wheel.noCopy', { els: short.map(elName).join(', ') }); ctx.toast(msg); ctx.announce(msg); ctx.sfx('hit'); return; }
        const [cx, cy] = centre(ids), [fx, fy] = freeSpot(), map = {};
        for (const i of ids) { const a = atom(i), from = takeAny(a.el), b = M.addAtom(build, a.el, fx + a.x - cx, fy + a.y - cy); b.tray = from; map[i] = b.id; }
        for (const b of build.bonds.slice()) if (map[b.a] && map[b.b]) { const nb = M.bond(build, map[b.a], map[b.b]); if (nb) nb.order = b.order; }
        clampPiece(Object.values(map));
        sel = map[ids[0]]; ctx.sfx('click'); ctx.announce(t('wheel.copied', { name }));
        refresh();
      }
      function key(e) {
        if (quiz && quiz.kind !== 'lewis') {
          const turn = { ArrowLeft: [-0.2, 0], ArrowRight: [0.2, 0], ArrowUp: [0, -0.2], ArrowDown: [0, 0.2] }[e.key];
          if (turn) { e.preventDefault(); qyaw += turn[0]; qpitch = Math.max(-1.4, Math.min(1.4, qpitch + turn[1])); }
          return;
        }
        if (locked || !sel || !atom(sel)) return;
        if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey) || (e.key === 'Enter' && !e.altKey && !e.ctrlKey && !e.metaKey)) {
          e.preventDefault(); const r = ctx.stageEl.canvas.getBoundingClientRect(), a = atom(sel);
          openWheel(sel, r.left + a.x, r.top + a.y, true); return;
        }
        const ids = pieceOf(sel), step = e.shiftKey ? 30 : 10;
        const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
        if (mv) { e.preventDefault(); for (const id of ids) { atom(id).x += mv[0]; atom(id).y += mv[1]; } clampPiece(ids); }
        else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); toJar([sel]); }
      }

      // ---------------------------------------------------------------------------------------------- drawing
      function draw(c, w, h, dt, time) {
        if (w !== geo.w || h !== geo.h || geo.jars.length !== Object.keys(jars).length || geo.boxes.length !== boxes.length || geo.boxes.some((r, i) => r.b !== boxes[i]) || (geo.boxes.length && geo.boxes[0].h !== (boxes.some(b => b.have > 0) ? 76 : 62))) { layout(w, h); for (const p of M.pieces(build)) clampPiece(p); }
        const P = colors();
        geo.btns = [];
        if (quiz && quiz.kind !== 'lewis') return drawQuiz(c, w, h, time, P);
        if (quiz && quiz.kind === 'lewis' && !build.atoms.length) { placeMol(quiz.key); refresh(); }
        // the bench: a soft board with a dotted grid
        c.fillStyle = P.bg; c.fillRect(0, 0, w, h);
        c.fillStyle = P.line;
        for (let y = 14; y < geo.jarTop; y += 24) for (let x = 14; x < w; x += 24) { c.beginPath(); c.arc(x, y, 1.2, 0, Math.PI * 2); c.fill(); }
        // the boxes (a box an open molecule on the bench fits glows, and a soft arrow points the molecule to it)
        const done = M.finished(build), fits = matches(done);
        for (const r of geo.boxes) drawBox(c, r, time, fits.some(f => f.box === r.b));
        for (const f of fits) {
          const r = geo.boxes.find(q => q.b === f.box), [mx, my] = centre(f.ids);
          if (!r || drag) continue;
          const tx = r.x + r.w / 2, ty = r.y + r.h + 4, k = Math.hypot(tx - mx, ty - my) || 1, gap = geo.base * 2.2;
          if (k < gap * 2) continue;
          c.save(); c.globalAlpha = ctx.reduce ? 0.55 : 0.4 + 0.25 * Math.sin(time * 4);
          Lab.draw.arrow(c, mx + (tx - mx) / k * gap, my + (ty - my) / k * gap, tx, ty, P.leaf, 4);
          c.restore();
        }
        for (const f of done) for (const id of f.ids) {
          const a = atom(id), g = c.createRadialGradient(a.x, a.y, 0, a.x, a.y, R(a.el) * 2);
          g.addColorStop(0, f.mol ? 'rgba(102,199,146,0.45)' : 'rgba(255,210,63,0.4)'); g.addColorStop(1, 'rgba(102,199,146,0)');
          c.fillStyle = g; c.beginPath(); c.arc(a.x, a.y, R(a.el) * 2, 0, Math.PI * 2); c.fill();
        }
        for (const b of build.bonds) {
          const A = atom(b.a), B = atom(b.b), dx = B.x - A.x, dy = B.y - A.y, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
          const wd = geo.base * 0.32 / (b.order > 1 ? 1.25 : 1);
          for (let k = 0; k < b.order; k++) {
            const off = (k - (b.order - 1) / 2) * wd * 1.5;
            Lab.draw.rod(c, A.x + nx * off, A.y + ny * off, B.x + nx * off, B.y + ny * off, wd, '#9A968A');
          }
        }
        // cutting: the bond under the pointer turns red
        if (cutting && hover && !drag) {
          const hb = hitBond(hover.x, hover.y);
          if (hb) { const A = atom(hb.a), B = atom(hb.b); c.save(); c.strokeStyle = '#E0483E'; c.lineWidth = geo.base * 0.5; c.lineCap = 'round'; c.globalAlpha = 0.7; c.beginPath(); c.moveTo(A.x, A.y); c.lineTo(B.x, B.y); c.stroke(); c.restore(); Lab.draw.text(c, '✂', (A.x + B.x) / 2, (A.y + B.y) / 2 - geo.base * 0.9, { size: 20, align: 'center', color: '#E0483E' }); }
        }
        if (cutting) Lab.draw.pill(c, w / 2, geo.top + 14, t('cut.hint'), '#E0483E', { size: 13 });
        // open bonds: little stubs where a bond could go; with Lewis dots on, the outer electrons instead (a dot pair for
        // each lone pair, one dot for each open bond)
        for (const a of build.atoms) {
          const free = M.freeBonds(build, a.id), near = neighbours(a.id).map(n => Math.atan2(atom(n).y - a.y, atom(n).x - a.x));
          if (lewisOn) {
            const { pairs, single } = M.lewis(build, a.id);
            if (!pairs && !single) continue;
            const angs = stubAngles(near, pairs + single), d = R(a.el) + geo.base * 0.32, s = geo.base * 0.2;
            c.save(); c.fillStyle = P.text;
            angs.forEach((g, k) => {
              const x = a.x + Math.cos(g) * d, y = a.y + Math.sin(g) * d, px = -Math.sin(g) * s, py = Math.cos(g) * s;
              const dots = k < pairs ? [[x + px, y + py], [x - px, y - py]] : [[x, y]];
              for (const [u, v] of dots) { c.beginPath(); c.arc(u, v, Math.max(2.2, geo.base * 0.13), 0, Math.PI * 2); c.fill(); }
            });
            c.restore();
            continue;
          }
          if (free < 1) continue;
          const angs = stubAngles(near, free);
          c.save(); c.strokeStyle = 'rgba(120,116,104,0.55)'; c.lineWidth = 3; c.lineCap = 'round'; c.setLineDash([3, 5]);
          for (const g of angs) { c.beginPath(); c.moveTo(a.x + Math.cos(g) * R(a.el), a.y + Math.sin(g) * R(a.el)); c.lineTo(a.x + Math.cos(g) * (R(a.el) + geo.base * 0.6), a.y + Math.sin(g) * (R(a.el) + geo.base * 0.6)); c.stroke(); }
          c.restore();
        }
        // where a dragged atom would bond
        if (drag && tap && tap.moved) {
          const best = snapPair(drag.ids);
          if (best) { const A = atom(best.a), O = atom(best.b); c.save(); c.strokeStyle = P.spark; c.lineWidth = 4; c.setLineDash([6, 6]); c.beginPath(); c.moveTo(A.x, A.y); c.lineTo(O.x, O.y); c.stroke(); c.restore(); }
        }
        // the atoms
        for (const a of build.atoms) {
          const r = R(a.el), isSel = a.id === sel;
          Lab.draw.sphere(c, a.x, a.y, r, E[a.el].color, { ring: isSel ? P.spark : null });
          Lab.draw.text(c, a.el, a.x, a.y + 1, { size: Math.round(r * 0.85), weight: 800, align: 'center', color: light(E[a.el].color) ? '#141414' : '#FFFDF2' });
        }
        // names over the finished molecules
        for (const f of done) {
          let top = Infinity, cx = 0;
          for (const id of f.ids) { const a = atom(id); top = Math.min(top, a.y - R(a.el)); cx += a.x; }
          cx /= f.ids.length;
          const label = f.mol ? molName(f.mol) + '  ' + sub(f.mol.shown) : sub(f.formula);
          if (!quiz) Lab.draw.pill(c, Math.max(60, Math.min(w - 60, cx)), Math.max(geo.top + 12, top - 16), label, f.mol ? P.leaf : '#C99A00', { size: 14 });
        }
        // a Take apart button under the selected molecule (the wheel and the side panel do it too)
        if (sel && atom(sel) && !locked && !drag) {
          const ids = pieceOf(sel);
          if (ids.length > 1) {
            let bottom = -Infinity, cx = 0;
            for (const id of ids) { const a = atom(id); bottom = Math.max(bottom, a.y + R(a.el)); cx += a.x; }
            cx = Math.max(70, Math.min(w - 70, cx / ids.length));
            const y = Math.min(geo.jarTop - 18, bottom + 20), text = '✂ ' + t('side.apart');
            const bw = Lab.draw.pill(c, cx, y, text, P.muted, { size: 13 });
            geo.btns.push({ k: 'apart', x: cx - bw / 2, y: y - 14, w: bw, h: 28, fn: () => apart(ids) });
          }
        }
        // the collection's atom kits: ‹ dots › over the jars (a dot is a kit; tap one to show it)
        if (geo.step) {
          const y = geo.step.y, n = trays.length, gap = 26, x0 = w / 2 - ((n - 1) * gap) / 2;
          for (let i = 0; i < n; i++) {
            const x = x0 + i * gap, on = i === tray;
            c.beginPath(); c.arc(x, y, on ? 7 : 5, 0, Math.PI * 2); c.fillStyle = on ? P.leaf : P.line; c.fill();
            geo.btns.push({ k: 'dot' + i, x: x - 12, y: y - 14, w: 24, h: 28, fn: () => setTray(i) });
          }
          const lab = t('tray.short', { n: tray + 1, of: n });
          Lab.draw.text(c, lab, x0 - 50, y + 1, { size: 13, weight: 700, align: 'right', color: P.muted });
          [[-1, '‹', x0 - 30], [1, '›', x0 + (n - 1) * gap + 30]].forEach(([dir, ch, x]) => {
            const can = tray + dir >= 0 && tray + dir < n;
            c.save(); c.globalAlpha = can ? 1 : 0.35;
            Lab.draw.rr(c, x - 14, y - 14, 28, 28, 10); c.fillStyle = P.card; c.fill(); c.lineWidth = 2; c.strokeStyle = P.line; c.stroke();
            Lab.draw.text(c, ch, x, y + 1, { size: 20, weight: 800, align: 'center', color: P.text });
            c.restore();
            if (can) geo.btns.push({ k: dir < 0 ? 'trayPrev' : 'trayNext', x: x - 16, y: y - 16, w: 32, h: 32, fn: () => setTray(tray + dir) });
          });
        }
        // every box full: a Next collection button in the middle of the bench
        if (kitDone() && !ctx.level) {
          const y = (geo.top + geo.jarTop) / 2, text = t('kit.nextBig');
          const bw = Lab.draw.pill(c, w / 2, y, text, P.leaf, { size: 18, bg: P.okBg || '#E6F6EC' });
          geo.btns.push({ k: 'next', x: w / 2 - bw / 2, y: y - 18, w: bw, h: 36, fn: () => setKit(kit + 1) });
        }
        // the jars
        for (const j of geo.jars) drawJar(c, j, P);
        if (!build.atoms.length && !ctx.level && !kitDone()) Lab.draw.text(c, t('bench.drag'), w / 2, (geo.top + geo.jarTop) / 2, { align: 'center', color: P.muted, size: 17 });
      }
      function stubAngles(near, free) {
        const out = [];
        const taken = near.slice();
        for (let k = 0; k < free; k++) {
          let best = -Math.PI / 2, sc = -1;
          for (let s = 0; s < 24; s++) {
            const g = (s / 24) * Math.PI * 2 - Math.PI / 2;
            const m = taken.length ? Math.min(...taken.map(n => Math.abs(Math.atan2(Math.sin(g - n), Math.cos(g - n))))) : Math.PI - Math.abs(g + Math.PI / 2) * 0.01;
            if (m > sc) { sc = m; best = g; }
          }
          out.push(best); taken.push(best);
        }
        return out;
      }
      function drawJar(c, j, P) {
        const n = jars[j.e], empty = !(n > 0);
        c.save();
        c.globalAlpha = empty ? 0.45 : 1;
        Lab.draw.rr(c, j.x, j.y + 8, j.w, j.h - 8, 16);
        const g = c.createLinearGradient(j.x, 0, j.x + j.w, 0);
        g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.5, 'rgba(255,255,255,0.15)'); g.addColorStop(1, 'rgba(255,255,255,0.45)');
        c.fillStyle = P.card; c.fill(); c.fillStyle = g; c.fill();
        c.lineWidth = 2; c.strokeStyle = P.line; c.stroke();
        // the lid
        Lab.draw.rr(c, j.x + j.w * 0.18, j.y, j.w * 0.64, 12, 5); c.fillStyle = E[j.e].edge; c.fill();
        // a few atoms inside
        const r = Math.min(j.w / 7, geo.base * E[j.e].r * 0.7), show = n === Infinity ? 3 : Math.min(3, n);
        for (let k = 0; k < show; k++) Lab.draw.sphere(c, j.x + j.w / 2 + (k - (show - 1) / 2) * r * 1.5, j.y + j.h * 0.52 - (k % 2) * r * 0.3, r, E[j.e].color, { shadow: false });
        if (j.w >= 64) {
          Lab.draw.text(c, j.e, j.x + 10, j.y + j.h - 14, { size: 15, weight: 800, color: P.text });
          Lab.draw.text(c, n === Infinity ? '∞' : '×' + n, j.x + j.w - 10, j.y + j.h - 14, { size: 14, weight: 700, align: 'right', color: P.muted });
        } else {
          // a narrow jar (a phone, ten elements): the symbol in the middle, its count under it (none for ∞)
          Lab.draw.text(c, j.e, j.x + j.w / 2, j.y + j.h - (n === Infinity ? 14 : 22), { size: 14, weight: 800, align: 'center', color: P.text });
          if (n !== Infinity) Lab.draw.text(c, '×' + n, j.x + j.w / 2, j.y + j.h - 9, { size: 11, weight: 700, align: 'center', color: P.muted });
        }
        c.restore();
      }
      function drawBox(c, r, time, fit) {
        const b = r.b, m = byKey[b.key], P = colors(), full = b.have >= b.need;
        const f = flash[b.key] && performance.now() - flash[b.key] < 600 ? 1 - (performance.now() - flash[b.key]) / 600 : 0;
        if (fit) {
          c.save(); c.shadowColor = P.mint; c.shadowBlur = ctx.reduce ? 14 : 10 + 8 * Math.sin(time * 4);
          Lab.draw.rr(c, r.x, r.y, r.w, r.h, 14); c.fillStyle = P.card; c.fill(); c.restore();
        }
        Lab.draw.rr(c, r.x, r.y, r.w, r.h, 14);
        c.fillStyle = full ? P.okBg : P.card; c.fill();
        c.lineWidth = 2 + f * 3 + (fit ? 2 : 0); c.setLineDash(full || fit ? [] : [7, 5]); c.strokeStyle = full ? P.ok : fit ? P.leaf : P.muted; c.stroke(); c.setLineDash([]);
        const roomy = r.w >= 170, tx = roomy ? r.x + 60 : r.x + 10;
        if (roomy) { const { b: mb, P: mp } = shapeOf(b.key); render3d(c, mb, mp, r.x + 30, r.y + r.h / 2, Math.min(16, 44 / (span(mp) + 0.8)), time * 0.6, 0.4); }
        c.save(); Lab.draw.rr(c, r.x, r.y, r.w, r.h, 14); c.clip();
        Lab.draw.text(c, (b.need > 1 ? b.need : '') + sub(m.shown), tx, r.y + 22, { size: roomy ? 16 : 15, weight: 800, color: P.text });
        Lab.draw.text(c, molName(m), tx, r.y + 44, { size: roomy ? 13 : 12, weight: 600, color: P.muted });
        Lab.draw.text(c, full ? '✓' : b.have + '/' + b.need, r.x + r.w - 10, r.y + 22, { size: 15, weight: 800, align: 'right', color: full ? P.ok : P.muted });
        // under the name, on a line of its own (the box grows to hold it while any box has something in it)
        if (b.have > 0) Lab.draw.text(c, t(roomy ? 'box.tapOut' : 'box.tapOutShort'), tx, r.y + 64, { size: 11, weight: 700, color: full ? P.ok : P.muted });
        c.restore();
      }

      /** The finished molecules on the bench that an open box wants: [{ ids, mol, box }] (no more than a box still needs). */
      function matches(done) {
        const left = new Map(boxes.map(b => [b, b.need - b.have])), out = [];
        for (const f of done) {
          if (!f.mol) continue;
          const box = boxes.find(b => b.key === f.mol.key && left.get(b) > 0);
          if (box) { left.set(box, left.get(box) - 1); out.push({ ids: f.ids, mol: f.mol, box }); }
        }
        return out;
      }

      // ---------------------------------------------------------------------------------------------- questions
      /** A question's picture: a molecule in 3D to turn (write its formula), a formula (pick its name), molecules with a
       *  number in front (count the atoms), or cards to sort (atom or molecule). */
      function drawQuiz(c, w, h, time, P) {
        c.fillStyle = P.bg; c.fillRect(0, 0, w, h);
        const top = goalBottom(), mid = (top + h) / 2, room = Math.min(w, h - top);
        if (quiz.kind === 'formula') {
          const { b, P: Q } = shapeOf(quiz.key);
          const g = c.createRadialGradient(w / 2, mid, 10, w / 2, mid, room * 0.5);
          g.addColorStop(0, '#2A3A34'); g.addColorStop(1, 'rgba(18,22,20,0.92)');
          Lab.draw.rr(c, 12, top, w - 24, h - top - 12, 18); c.fillStyle = g; c.fill();
          const spin = ctx.reduce || (drag && drag.turn) ? 0 : time * 0.4;
          render3d(c, b, Q, w / 2, mid, Math.min(w - 40, h - top - 40) / (2 * span(Q) + 2.2), qyaw + spin, qpitch, { labels: true });
          Lab.draw.text(c, t('quiz.turn'), w / 2, h - 28, { align: 'center', size: 13, color: '#E8E4D6' });
        } else if (quiz.kind === 'name') {
          Lab.draw.text(c, sub(byKey[quiz.key].shown), w / 2, mid, { align: 'center', size: Math.min(72, room / 4), weight: 800, color: P.text });
        } else if (quiz.kind === 'count') {
          const m = byKey[quiz.key], { b, P: Q } = shapeOf(quiz.key), n = quiz.coef, cell = Math.min((w - 40) / n, (h - top) * 0.45);
          Lab.draw.text(c, quiz.coef + sub(m.shown), w / 2, top + 44, { align: 'center', size: Math.min(56, room / 6), weight: 800, color: P.text });
          for (let k = 0; k < n; k++) render3d(c, b, Q, w / 2 + (k - (n - 1) / 2) * cell, mid + 30, cell / (2 * span(Q) + 2.4), 0.6 + (ctx.reduce ? 0 : time * 0.4) + k, 0.35, { labels: true });
        } else if (quiz.kind === 'sort') {
          const n = quiz.cards.length, cols = w > h ? 3 : 2, rows = Math.ceil(n / cols), cw = (w - 24) / cols - 10, chh = (h - top - 12) / rows - 10;
          quiz.cards.forEach((card, i) => {
            const x = 12 + (i % cols) * (cw + 10) + 5, y = top + Math.floor(i / cols) * (chh + 10), cx = x + cw / 2, cy = y + chh * 0.45;
            Lab.draw.rr(c, x, y, cw, chh, 14); c.fillStyle = P.card; c.fill(); c.lineWidth = 2; c.strokeStyle = P.line; c.stroke();
            const r = Math.min(cw, chh) * 0.3;
            if (card.atom) {
              Lab.draw.sphere(c, cx, cy, r * 0.7, E[card.atom].color);
              Lab.draw.text(c, card.atom, cx, cy + 1, { size: Math.round(r * 0.6), weight: 800, align: 'center', color: light(E[card.atom].color) ? '#141414' : '#FFFDF2' });
            } else { const { b, P: Q } = shapeOf(card.key); render3d(c, b, Q, cx, cy, (r * 1.6) / (span(Q) + 1), 0.6 + (ctx.reduce ? 0 : time * 0.3) + i, 0.35, { labels: true }); }
            Lab.draw.text(c, String.fromCharCode(65 + i) + ' · ' + sub(card.shown), cx, y + chh - 16, { align: 'center', size: 15, weight: 800, color: P.text });
          });
        }
      }
      /** A molecule in words, for a screen reader: each atom other than hydrogen, its outer electrons and what it is
       *  bonded to (so a question about its picture can be answered without seeing it). */
      function describe(key) {
        const b = M.buildOf(key), name = id => elName(b.atoms.find(a => a.id === id).el).toLowerCase();
        return b.atoms.filter(a => a.el !== 'H' || b.atoms.length === 2).map((a, i) => t('quiz.atomLine', {
          n: i + 1, el: elName(a.el), outer: E[a.el].outer,
          list: b.bonds.filter(x => x.a === a.id || x.b === a.id).map(x => t('bond.order.' + x.order) + ' ' + t('quiz.to') + ' ' + name(x.a === a.id ? x.b : x.a)).join(', '),
        }));
      }

      // ---------------------------------------------------------------------------------------------- the side panel
      const side = {};
      let cutBtn = null, lewisBox = null;
      if (mode !== 'free') {
        side.kit = ctx.panel(t('side.kit'));
        side.boxes = ctx.panel(t('side.boxes'));
      }
      if (mode === 'free' && !ctx.level) {
        side.found = ctx.panel(' ');
        side.set = ctx.panel(t('side.set'));
        ctx.seg(side.set, { label: t('side.set'), value: atomSet, items: Object.keys(SETS).map(k => ({ id: k, text: t('set.' + k) })),
          change: k => { atomSet = k; ctx.store.set('mw.set', k); setKit(0); ctx.announce(t('set.now', { name: t('set.' + k), list: SETS[k].join(', ') })); } });
      }
      side.add = ctx.panel(t('side.add'));
      side.sel = ctx.panel(t('side.selected'));
      side.bench = ctx.panel(t('side.bench'));
      const tools = ctx.panel(null);
      cutBtn = ctx.button(tools, t('cut.off'), () => setCutting(!cutting), 'btn-ghost');
      cutBtn.setAttribute('aria-pressed', 'false'); cutBtn.setAttribute('data-k', 'cut');
      ctx.button(tools, t('side.clear'), () => { toJar(build.atoms.map(a => a.id)); }, 'btn-ghost').setAttribute('data-k', 'clear');
      lewisBox = ctx.check(tools, t('side.lewis'), lewisOn, v => { lewisOn = v; ctx.store.set('mw.lewis', v); ctx.announce(t(v ? 'lewis.onSay' : 'lewis.offSay')); refresh(); });
      lewisBox.setAttribute('data-k', 'lewis');
      tools.appendChild(ctx.el('p', { class: 'meta', style: 'margin:0', text: t('side.keys') }));
      side.tools = tools;

      const keep = (box, kids) => {
        const focus = document.activeElement && box.contains(document.activeElement) ? document.activeElement.getAttribute('data-k') : null;
        const h = box.querySelector('h3');
        box.replaceChildren(...(h ? [h] : []), ...kids.filter(Boolean));
        if (focus) { const f = box.querySelector('[data-k="' + focus + '"]'); if (f && !f.disabled) f.focus(); }
      };
      const btn = (text, k, fn, cls, dis) => ctx.el('button', { type: 'button', class: 'btn ' + (cls || ''), 'data-k': k, disabled: !!dis, onclick: fn, text });
      const famName = f => t('fam.' + f);

      function refresh() {
        const done = M.finished(build);
        // say what was just finished, and when it fits an open box, say so (once)
        const now = new Set(done.map(f => f.ids.slice().sort((a, b) => a - b).join(',')));
        const fits = matches(done);
        for (const f of done) {
          const k = f.ids.slice().sort((a, b) => a - b).join(',');
          if (announced.has(k)) continue;
          let msg = f.mol ? t('made', { name: molName(f.mol) }) : t('made.unknown', { formula: sub(f.formula) });
          if (fits.some(x => x.ids === f.ids) && !cued.has(f.mol.key)) { msg += ' ' + t('box.fits', { name: molName(f.mol) }); cued.add(f.mol.key); }
          if (!quiz) ctx.announce(msg);
          if (f.mol && !quiz) { ctx.say(msg); ctx.sfx('powerup'); if (!found.has(f.mol.key)) { found.add(f.mol.key); ctx.store.set('mw.found', [...found]); } }
        }
        announced = now;
        const hideBench = !!quiz;
        for (const k of ['add', 'sel', 'bench']) if (side[k]) side[k].hidden = hideBench;
        if (side.tools) { side.tools.hidden = !!quiz && quiz.kind !== 'lewis'; cutBtn.hidden = locked; side.tools.querySelector('[data-k="clear"]').hidden = locked; }
        if (lewisBox) lewisBox.checked = lewisOn;

        if (side.kit) {
          const fixed = KITS[mode].length, full = kitDone();
          keep(side.kit, [
            ctx.level ? ctx.el('b', { text: t('kit.n', { n: kit + 1 }) }) : ctx.el('div', { class: 'row' }, [
              btn('‹', 'kp', () => setKit(kit - 1), 'btn-icon', kit === 0), ctx.el('b', { text: kit < fixed ? t('kit.of', { n: kit + 1, of: fixed }) : t('kit.new', { n: kit + 1 }) }), btn('›', 'kn', () => setKit(kit + 1), 'btn-icon' + (full ? ' btn-go' : '')),
            ]),
            ctx.level ? null : ctx.el('div', { class: 'row' }, [
              full ? btn(t('kit.next'), 'kx', () => setKit(kit + 1), 'btn-go') : null,
              btn(t('kit.reset'), 'kr', () => setKit(kit)),
              btn(t('kit.shuffle'), 'ks', () => setKit(fixed + 1 + Math.floor(Math.random() * 9000))),
            ]),
            ctx.level ? null : ctx.el('p', { class: 'meta', style: 'margin:0', text: t('kit.endless', { n: fixed }) }),
          ]);
          keep(side.boxes, boxes.map((b, i) => {
            const m = byKey[b.key], match = fits.find(f => f.box === b);
            return ctx.el('div', { class: 'row', style: 'justify-content:space-between' }, [
              ctx.el('span', { text: (b.need > 1 ? b.need : '') + sub(m.shown) + ' · ' + molName(m) + ' · ' + t('box.count', { have: b.have, need: b.need }) + (match ? ' · ' + t('box.fitsShort') : '') }),
              ctx.el('div', { class: 'row' }, [
                b.have < b.need ? btn(t('side.intoBox'), 'bx' + i, () => match && intoBox(match.ids, b), 'btn-go', !match) : ctx.el('b', { text: '✓' }),
                b.have > 0 ? btn(t('side.takeOut'), 'bo' + i, () => takeOut(b)) : null,
              ]),
            ]);
          }));
        }
        if (side.found) {
          const list = M.LIBRARY.filter(m => found.has(m.key));
          side.found.querySelector('h3').textContent = t('side.found', { n: list.length, of: M.LIBRARY.length });
          const groups = M.FAMILIES.map(f => [f, list.filter(m => m.family === f).sort((a, b) => a.carbons - b.carbons || a.name.localeCompare(b.name))]).filter(([, l]) => l.length);
          keep(side.found, [
            list.length ? ctx.el('details', {}, [ctx.el('summary', { text: t('side.foundList') }), ...groups.map(([f, l]) => ctx.el('div', {}, [
              ctx.el('p', { class: 'meta', style: 'margin:8px 0 4px;font-weight:800', text: famName(f) + ' · ' + l.length }),
              ctx.el('ul', { class: 'chips' }, l.map(m => ctx.el('li', { class: 'chip', text: molName(m) + ' ' + sub(m.shown) }))),
            ]))]) : null,
            btn(t('names.open'), 'names', () => namesView()),
          ]);
        }
        // every element in the collection (the kit on show first), its count across the kits
        const els = [...new Set(trays.flatMap(k => Object.keys(k)))].sort((a, b) => (a in jars ? 0 : 1) - (b in jars ? 0 : 1));
        keep(side.add, [
          trays.length > 1 ? ctx.el('div', { class: 'row' }, [
            btn('‹', 'tp', () => setTray(tray - 1), 'btn-icon', tray === 0),
            ctx.el('b', { text: t('tray.of', { n: tray + 1, of: trays.length }) }),
            btn('›', 'tn', () => setTray(tray + 1), 'btn-icon', tray === trays.length - 1),
          ]) : null,
          ctx.el('p', { class: 'meta', style: 'margin:0', text: t(trays.length > 1 ? 'side.addHelpKits' : 'side.addHelp') }),
          ctx.el('div', { class: 'row' }, els.map(e => { const n = total(e); return btn(e + (n === Infinity ? '' : ' ×' + n), 'add' + e, () => addFromJar(e), '', !(n > 0)); })),
        ]);
        // the selected atom
        const a = sel && atom(sel);
        if (!a) keep(side.sel, [ctx.el('p', { class: 'meta', style: 'margin:0', text: t('side.none') })]);
        else {
          const used = M.bondsUsed(build, a.id), lp = M.lewis(build, a.id);
          keep(side.sel, [
            ctx.el('p', { style: 'margin:0;font-weight:700', text: t('side.atom', { name: elName(a.el), v: used + M.freeBonds(build, a.id), used }) }),
            E[a.el].more ? ctx.el('p', { class: 'meta', style: 'margin:0', text: t('side.more', { name: elName(a.el), list: [E[a.el].valence, ...E[a.el].more].join(', ') }) }) : null,
            ctx.el('p', { class: 'meta', style: 'margin:0', text: t('side.lone', { n: lp.pairs, outer: E[a.el].outer }) }),
            ...build.bonds.filter(b => b.a === a.id || b.b === a.id).map(b => {
              const o = atom(b.a === a.id ? b.b : b.a);
              return ctx.el('div', { class: 'row' }, [ctx.el('span', { text: t('side.bondTo', { el: o.el, kind: t('bond.order.' + b.order) }) }), btn(t('side.cycle'), 'cy' + o.id, () => cycle(a.id, o.id)), btn(t('side.cut'), 'ct' + o.id, () => cut(a.id, o.id))]);
            }),
            ctx.el('div', { class: 'row' }, [
              pieceOf(a.id).length > 1 ? btn(t('side.nextAtom'), 'nextAtom', () => { const ids = pieceOf(a.id).sort((p, q) => p - q); sel = ids[(ids.indexOf(a.id) + 1) % ids.length]; ctx.announce(t('side.atom', { name: elName(atom(sel).el), v: M.bondsUsed(build, sel) + M.freeBonds(build, sel), used: M.bondsUsed(build, sel) })); refresh(); }) : null,
              btn(t('side.remove'), 'rm', () => toJar([a.id])),
            ]),
          ]);
        }
        // the pieces
        const ps = M.pieces(build);
        keep(side.bench, ps.length ? ps.map((ids, i) => {
          const f = done.find(x => x.ids.length === ids.length && x.ids.every(id => ids.includes(id)));
          const open = ids.reduce((n, id) => n + M.freeBonds(build, id), 0);
          const name = f ? (f.mol ? molName(f.mol) + ' ' + sub(f.mol.shown) + ' · ' + famName(f.mol.family) : sub(f.formula)) : sub(M.formulaOf(build, ids)) + ' · ' + t('unfinished', { n: open });
          const fit = fits.find(x => x.ids === (f && f.ids)), box = fit && fit.box;
          return ctx.el('div', { style: 'display:grid;gap:6px;padding:8px 0;border-top:1px solid var(--line)' }, [
            ctx.el('b', { text: name + (box ? ' · ' + t('box.fitsShort') : '') }),
            ctx.el('div', { class: 'row' }, [
              btn(t('side.select'), 'ps' + i, () => { sel = ids[0]; refresh(); ctx.stageEl.canvas.focus(); }),
              f ? btn(t('side.view3d'), 'p3' + i, () => view3d(ids, f.mol)) : null,
              ids.length > 1 ? btn(t('side.apart'), 'pa' + i, () => apart(ids)) : null,
              box ? btn(t('side.intoBox'), 'pb' + i, () => intoBox(ids, box), 'btn-go') : null,
            ]),
          ]);
        }) : [ctx.el('p', { class: 'meta', style: 'margin:0', text: t('side.empty') })]);
      }

      // ---------------------------------------------------------------------------------------------- name patterns
      /** The molecules found, by family, with each family's name pattern, the stems (methane's = 1 carbon ...) and the next
       *  straight chain still to find in each family. */
      function namesView() {
        const close = () => { wrap.remove(); dialogs.delete(wrap); const b = side.found && side.found.querySelector('[data-k="names"]'); if (b) b.focus(); };
        const secs = M.FAMILIES.map(f => {
          const all = M.LIBRARY.filter(m => m.family === f), got = all.filter(m => found.has(m.key)).sort((a, b) => a.carbons - b.carbons || a.name.localeCompare(b.name));
          const next = all.filter(m => m.straight && !found.has(m.key)).sort((a, b) => a.carbons - b.carbons)[0];
          return ctx.el('section', { style: 'text-align:start;border-top:1px solid var(--line);padding-top:8px' }, [
            ctx.el('h3', { style: 'margin:0', text: t('names.fam', { name: famName(f), n: got.length, of: all.length }) }),
            ctx.el('p', { class: 'meta', style: 'margin:2px 0 4px', text: t('fam.' + f + '.d') }),
            got.length ? ctx.el('ul', { style: 'margin:0;padding-inline-start:20px' }, got.map(m => ctx.el('li', { text: molName(m) + ' · ' + sub(m.shown) + (m.straight ? ' · ' + t('names.carbons', { n: m.carbons }) : '') }))) : null,
            next ? ctx.el('p', { style: 'margin:4px 0 0', text: t('names.next', { formula: sub(next.shown), n: next.carbons }) }) : null,
          ]);
        });
        const wrap = ctx.el('div', { class: 'done', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'nph', onkeydown: e => { if (e.key === 'Escape') close(); } }, [
          ctx.el('div', { class: 'done-card', style: 'max-width:640px;max-height:86vh;overflow:auto;display:grid;gap:8px' }, [
            ctx.el('h2', { id: 'nph', text: t('names.title') }),
            ctx.el('p', { style: 'margin:0', text: t('names.lead') }),
            ctx.el('p', { class: 'meta', style: 'margin:0', 'data-k': 'stems', text: M.ALKANES.map((w, i) => t('names.stem', { name: w, n: i + 1 })).join(' · ') }),
            ...secs,
            ctx.el('div', { class: 'row', style: 'justify-content:center' }, [btn(t('v3.close'), 'npc', close, 'btn-go')]),
          ]),
        ]);
        document.querySelector('.lab-body').appendChild(wrap); dialogs.add(wrap);
        wrap.querySelector('[data-k="npc"]').focus();
        ctx.announce(t('names.title'));
      }

      // ---------------------------------------------------------------------------------------------- a question's answer
      /** Sets a question up: the stage shows its picture, the side panel its answer box. q: { kind: 'formula' | 'name' |
       *  'count' | 'sort' | 'lewis', key, coef, el, choices, cards }. */
      /** Where the bench starts: under a challenge's goal card (taller on a phone), or at the top. */
      function goalBottom() {
        if (!ctx.level) return 12;
        const g = ctx.stageEl && ctx.stageEl.canvas.parentElement.querySelector('.goal');
        return g ? Math.max(86, g.offsetTop + g.offsetHeight + 8) : 86;
      }
      function setQuiz(q) {
        quiz = Object.assign({ typed: '', pick: null, sorts: {} }, q);
        build = M.newBuild(); sel = null; jars = {}; trays = [jars]; tray = 0; boxes = []; locked = false; announced = new Set();
        if (quiz.kind === 'lewis') { locked = true; lewisOn = true; }
        if (geo.w > 1) layout(geo.w, geo.h);
        const pnl = side.quiz || (side.quiz = ctx.panel(t('quiz.answer')));
        ctx.side.insertBefore(pnl, ctx.side.children[1] || null);   // right under the goal
        const kids = [];
        if (quiz.kind === 'formula' || quiz.kind === 'lewis' || quiz.kind === 'count') {
          const id = 'qa-' + Math.random().toString(36).slice(2, 7);
          const label = t(quiz.kind === 'formula' ? 'quiz.formulaLabel' : quiz.kind === 'count' ? 'quiz.countLabel' : 'quiz.lewisLabel', { el: elName(quiz.el || 'H').toLowerCase(), what: quiz.coef + sub((byKey[quiz.key] || {}).shown || ''), name: molName(byKey[quiz.key]) });
          const input = ctx.el('input', { id, type: 'text', autocomplete: 'off', spellcheck: 'false', 'data-k': 'answer', inputmode: quiz.kind === 'formula' ? 'text' : 'numeric', style: 'font-size:22px;font-weight:800;padding:6px 10px;border-radius:12px;border:2px solid var(--line);width:100%;box-sizing:border-box' });
          const shown = ctx.el('p', { class: 'meta', style: 'margin:0', 'aria-hidden': 'true' });
          const sync = () => { quiz.typed = input.value.trim(); shown.textContent = quiz.kind === 'formula' && quiz.typed ? t('quiz.reads', { f: sub(quiz.typed) }) : ''; };
          input.addEventListener('input', sync);
          kids.push(ctx.el('label', { for: id, style: 'display:grid;gap:6px;font-weight:700' }, [ctx.el('span', { text: label }), input]), shown);
          if (quiz.kind === 'formula') {
            const type = s2 => { input.value = s2 === '⌫' ? input.value.slice(0, -1) : input.value + s2; sync(); input.focus(); };
            const els = [...new Set(['C', 'H', 'O', 'N', ...Object.keys(M.countsOf(byKey[quiz.key].formula))])];
            kids.push(ctx.el('div', { class: 'row', role: 'group', 'aria-label': t('quiz.keypad') }, [...els, '2', '3', '4', '5', '6', '7', '8', '9', '1', '0', '⌫'].map(k =>
              ctx.el('button', { type: 'button', class: 'btn', 'data-k': 'key' + k, 'aria-label': k === '⌫' ? t('quiz.back') : k, style: 'min-width:44px;padding:0 8px', text: k, onclick: () => type(k) }))));
          }
        } else if (quiz.kind === 'name') {
          const list = ctx.el('div', { role: 'group', 'aria-label': t('quiz.pickName', { f: sub(byKey[quiz.key].shown) }), style: 'display:grid;gap:6px' });
          for (const k of quiz.choices) {
            const b = btn(molName(byKey[k]), 'pick-' + k, () => { quiz.pick = k; list.querySelectorAll('button').forEach(x => { const on = x === b; x.setAttribute('aria-pressed', String(on)); x.classList.toggle('btn-go', on); }); });
            b.setAttribute('aria-pressed', 'false'); list.appendChild(b);
          }
          kids.push(ctx.el('p', { style: 'margin:0;font-weight:700', text: t('quiz.pickName', { f: sub(byKey[quiz.key].shown) }) }), list);
        } else if (quiz.kind === 'sort') {
          quiz.cards.forEach((card, i) => {
            const row = ctx.el('div', { style: 'display:grid;gap:4px' }, [ctx.el('b', { text: String.fromCharCode(65 + i) + ' · ' + sub(card.shown) + ' · ' + card.words })]);
            ctx.seg(row, { label: String.fromCharCode(65 + i) + ' ' + sub(card.shown), value: null, items: ['atom', 'element', 'compound'].map(k => ({ id: k, text: t('sort.' + k) })), change: k => { quiz.sorts[i] = k; } });
            kids.push(row);
          });
        }
        if (quiz.kind !== 'name' && quiz.kind !== 'sort' && quiz.kind !== 'count') {
          kids.push(ctx.el('details', {}, [ctx.el('summary', { text: t('quiz.words') }), ctx.el('ul', { style: 'margin:6px 0 0;padding-inline-start:20px' }, describe(quiz.key).map(x => ctx.el('li', { text: x })))]));
        }
        keep(pnl, kids);
        refresh();
      }

      // ---------------------------------------------------------------------------------------------- 3D
      function view3d(ids, mol) {
        const b = mol ? M.buildOf(mol.key) : build, P = mol ? M.shape3d(b) : M.shape3d(build, ids);
        const atomsIn = mol ? b.atoms : b.atoms.filter(a => ids.includes(a.id));
        const centre = atomsIn.filter(a => a.el !== 'H').sort((p, q) => neighboursIn(b, q.id).length - neighboursIn(b, p.id).length)[0] || atomsIn[0];
        const nb = neighboursIn(b, centre.id), lone = M.lonePairs(b, centre.id), tot = nb.length + lone;
        const shape = nb.length <= 1 ? 'single' : tot === 2 ? 'linear' : tot === 3 ? (lone ? 'bent' : 'trigonal')
          : tot === 4 ? (lone === 0 ? 'tetrahedral' : lone === 1 ? 'pyramid' : 'bent')
          : tot === 5 ? ['bipyramid', 'seesaw', 'tshape', 'linear'][lone] || 'linear'
          : ['octahedral', 'squarePyramid', 'squarePlanar'][lone] || 'squarePlanar';
        const angle = nb.length >= 2 ? Math.round(M.angleAt(P, centre.id, nb[0], nb[1]) * 10) / 10 : null;
        const name = mol ? molName(mol) : sub(M.formulaOf(build, ids));
        let yaw = 0.6, pitch = 0.35, spin = !ctx.reduce, labels = true, live = true, last = null;
        const cv = ctx.el('canvas', { 'aria-hidden': 'true', style: 'width:100%;height:min(52vh,420px);display:block;touch-action:none;border-radius:16px;background:radial-gradient(circle at 50% 40%, #2A3A34, #121614)' });
        const close = () => { live = false; wrap.remove(); dialogs.delete(wrap); ctx.stageEl.canvas.focus(); };
        const facts = [t('v3.shape', { el: elName(centre.el), shape: t('shape.' + shape) }), angle != null ? t('v3.angle', { deg: angle }) : null, t('v3.lone', { el: elName(centre.el), n: lone })].filter(Boolean);
        const spinBox = ctx.el('div', { class: 'row', style: 'justify-content:center' });
        const ck1 = ctx.check(spinBox, t('v3.spin'), spin, v => { spin = v; });
        ctx.check(spinBox, t('v3.labels'), labels, v => { labels = v; });
        if (ctx.reduce) ck1.checked = false;
        const wrap = ctx.el('div', { class: 'done', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'v3h', onkeydown: e => { if (e.key === 'Escape') close(); } }, [
          ctx.el('div', { class: 'done-card', style: 'max-width:640px' }, [
            ctx.el('h2', { id: 'v3h', text: t('v3.title', { name }) }),
            ctx.el('p', { class: 'meta', style: 'margin:0', text: (mol ? sub(mol.shown) + ' · ' : '') + t('v3.drag') }),
            cv,
            ctx.el('ul', { style: 'text-align:start;margin:0;padding-inline-start:20px;display:grid;gap:4px' }, facts.map(x => ctx.el('li', { text: x }))),
            spinBox,
            ctx.el('div', { class: 'row', style: 'justify-content:center' }, [btn(t('v3.close'), 'v3c', close, 'btn-go')]),
          ]),
        ]);
        document.querySelector('.lab-body').appendChild(wrap); dialogs.add(wrap);
        wrap.querySelector('[data-k="v3c"]').focus();
        ctx.announce(t('v3.title', { name }) + '. ' + facts.join('. '));
        cv.addEventListener('pointerdown', e => { last = [e.clientX, e.clientY]; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } });
        cv.addEventListener('pointermove', e => { if (!last) return; yaw += (e.clientX - last[0]) * 0.01; pitch = Math.max(-1.4, Math.min(1.4, pitch + (e.clientY - last[1]) * 0.01)); last = [e.clientX, e.clientY]; });
        const stop = () => { last = null; };
        cv.addEventListener('pointerup', stop); cv.addEventListener('pointercancel', stop);
        const c = cv.getContext('2d');
        let then = 0;
        (function frame(now) {
          if (!live || !wrap.isConnected) return;
          const r = cv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
          if (cv.width !== Math.round(r.width * d) || cv.height !== Math.round(r.height * d)) { cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); }
          c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, r.width, r.height);
          if (spin && !last && then) yaw += Math.min(0.05, (now - then) / 1000) * 0.6;
          then = now;
          render3d(c, b, P, r.width / 2, r.height / 2, Math.min(r.width, r.height) / (2 * span(P) + 2.2), yaw, pitch, { labels });
          requestAnimationFrame(frame);
        })(0);
      }
      const neighboursIn = (b, id) => b.bonds.filter(x => x.a === id || x.b === id).map(x => (x.a === id ? x.b : x.a));

      // ---------------------------------------------------------------------------------------------- go
      ctx.stageEl = ctx.stage({ draw, down: (x, y, e) => { prevSel = sel; if (e && e.button === 2) return; down(x, y); }, move, up, key, label: t('bench.label'),
        context: (x, y) => { if (locked || quiz) return; const id = hitAtom(x, y); if (id == null) return; if (hold) { hold.cancel(); hold = null; } drag = null; tap = null; const r = ctx.stageEl.canvas.getBoundingClientRect(); openWheel(id, r.left + x, r.top + y, false); } });
      if (mode === 'free') setKit(0); else setKit(ctx.level ? 0 : ctx.store.get('mw.kit.' + mode, 0) || 0);
      const saveKit = setInterval(() => { if (mode !== 'free' && !ctx.level) ctx.store.set('mw.kit.' + mode, kit); }, 4000);
      return {
        stop() { clearInterval(saveKit); if (hold) hold.cancel(); Lab.wheel.close(false); Lab.wheel.hideUndo(); for (const d of dialogs) d.remove(); dialogs.clear(); ctx.stageEl.stop(); },
        setAtoms,
        setKit,
        setQuiz,
        /** For a challenge's check (pure reads): the kit's boxes, and the question with what was typed or picked. */
        kitState: () => ({ kit, boxes: boxes.map(b => ({ key: b.key, have: b.have, need: b.need })) }),
        quizState: () => (quiz ? { kind: quiz.kind, key: quiz.key, coef: quiz.coef, el: quiz.el, typed: quiz.typed, pick: quiz.pick, sorts: { ...quiz.sorts }, cards: quiz.cards, choices: quiz.choices } : null),
        mols: () => M.finished(build),
        loose: () => build.atoms.length - M.finished(build).reduce((n, f) => n + f.ids.length, 0),
        inJars: () => trays.reduce((s, k) => s + Object.values(k).reduce((n, v) => n + (v === Infinity ? 0 : v), 0), 0),
        setTray,
        // for the tests: fill a box without building (to take things back out), and the bench as the pointer sees it
        debugFill: i => { boxes[i].have = boxes[i].need; refresh(); },
        debugPlace: key => { for (const [e, n] of Object.entries(M.countsOf(byKey[key].formula))) for (let k = 0; k < n; k++) takeAny(e); placeMol(key); refresh(); },
        debug: () => ({ atoms: build.atoms.map(a => ({ id: a.id, el: a.el, x: a.x, y: a.y })), bonds: build.bonds.map(b => ({ ...b })), jars: geo.jars.map(j => ({ e: j.e, x: j.x, y: j.y, w: j.w, h: j.h, n: jars[j.e] === Infinity ? -1 : jars[j.e] })), boxes: geo.boxes.map(r => ({ key: r.b.key, have: r.b.have, need: r.b.need, x: r.x, y: r.y, w: r.w, h: r.h })), made: M.finished(build).map(f => (f.mol ? f.mol.key : f.formula)), sel, kit, cutting, lewis: lewisOn, set: atomSet, quiz: quiz && { kind: quiz.kind, key: quiz.key, coef: quiz.coef, el: quiz.el, choices: quiz.choices, cards: quiz.cards }, btns: geo.btns.map(b => ({ k: b.k, x: b.x, y: b.y, w: b.w, h: b.h })), tray, trays: trays.map(k => Object.fromEntries(Object.entries(k).map(([e, v]) => [e, v === Infinity ? -1 : v]))), fits: matches(M.finished(build)).map(f => f.mol.key) }),
      };
    };
  }

  // ------------------------------------------------------------------------------------------------ challenges
  const has = (inst, key, n) => inst.mols().filter(f => f.mol && f.mol.key === key).length >= (n || 1);
  function need(t, inst, key, n) {
    if (has(inst, key, n)) return { ok: true };
    if (inst.loose()) return { ok: false, text: t('check.notFinished') };
    if (inst.mols().some(f => !f.mol)) return { ok: false, text: t('check.unknown') };
    return { ok: false, text: t('check.needs', { what: (n > 1 ? n : '') + sub(byKey[key].shown) }) };
  }
  const level = (id, atoms, check) => ({ id, screen: 'free', setup: (ctx, inst) => inst.setAtoms(atoms), check: (ctx, inst) => check(ctx.t, inst) });
  const LEVELS = [
    level('water', { H: 3, O: 2 }, (t, i) => need(t, i, 'water')),
    level('ammonia', { N: 2, H: 4 }, (t, i) => need(t, i, 'ammonia')),
    level('co2', { C: 1, O: 2 }, (t, i) => need(t, i, 'co2')),
    level('twoWater', { H: 5, O: 3 }, (t, i) => need(t, i, 'water', 2)),
    level('threeH2', { H: 6 }, (t, i) => (i.inJars() ? { ok: false, text: t('check.left') } : need(t, i, 'hydrogen', 3))),
    level('ethyne', { C: 2, H: 3 }, (t, i) => need(t, i, 'ethyne')),
    level('isomers', { C: 4, H: 12, O: 2 }, (t, i) => {
      if (has(i, 'ethanol') && has(i, 'ether')) return { ok: true };
      if (has(i, 'ethanol', 2) || has(i, 'ether', 2)) return { ok: false, text: t('check.same') };
      return need(t, i, has(i, 'ethanol') ? 'ether' : 'ethanol');
    }),
    level('burn', { C: 1, H: 4, O: 4 }, (t, i) => {
      if (i.inJars()) return { ok: false, text: t('check.left') };
      if (i.loose()) return { ok: false, text: t('check.notFinished') };
      const ms = i.mols();
      if (ms.some(f => !f.mol)) return { ok: false, text: t('check.unknown') };
      return { ok: true, text: t('check.burnOk', { list: ms.map(f => sub(f.mol.shown)).join(' + ') }) };
    }),
    level('ring', { C: 3, H: 7 }, (t, i) => need(t, i, 'cyclopropane')),
    // a picture to a formula: write it (a keypad or the keyboard)
    { id: 'formula', screen: 'free', setup: (ctx, i) => i.setQuiz({ kind: 'formula', key: pick(FORMULA_POOL) }), check: (ctx, i) => checkFormula(ctx.t, i.quizState()) },
    // a formula to a name, among names that follow the same pattern
    { id: 'name', screen: 'free', setup: (ctx, i) => i.setQuiz(nameQuestion()), check: (ctx, i) => {
      const q = i.quizState(), t = ctx.t;
      if (!q.pick) return { ok: false, text: t('check.pick') };
      if (q.pick === q.key) return { ok: true, text: t('check.nameOk', { name: t('mol.' + q.key), f: sub(byKey[q.key].shown) }) };
      return { ok: false, text: t('check.nameWrong', { name: t('mol.' + q.pick), f: sub(byKey[q.pick].shown) }) };
    } },
    // coefficient times subscript
    { id: 'count', screen: 'free', setup: (ctx, i) => { const [key, el] = pick(COUNT_POOL); i.setQuiz({ kind: 'count', key, el, coef: 2 + Math.floor(Math.random() * 3) }); }, check: (ctx, i) => {
      const q = i.quizState(), t = ctx.t, per = M.countsOf(byKey[q.key].formula)[q.el], want = q.coef * per;
      if (!/^\d+$/.test(q.typed || '')) return { ok: false, text: t('check.number') };
      const n = +q.typed;
      if (n === want) return { ok: true, text: t('check.countOk', { n: want, coef: q.coef, per }) };
      if (n === per) return { ok: false, text: t('check.coef', { coef: q.coef }) };
      return { ok: false, text: t('check.countAgain', { el: t('el.' + q.el).toLowerCase() }) };
    } },
    // atom, molecule of an element, or molecule of a compound
    { id: 'sort', screen: 'free', setup: (ctx, i) => i.setQuiz({ kind: 'sort', cards: shuffled(SORT_CARDS).map(c => ({ ...c, words: ctx.t(c.words) })) }), check: (ctx, i) => {
      const q = i.quizState(), t = ctx.t;
      const answered = q.cards.filter((c, k) => q.sorts[k]).length;
      if (answered < q.cards.length) return { ok: false, text: t('check.sortAll', { n: q.cards.length - answered }) };
      const wrong = q.cards.filter((c, k) => q.sorts[k] !== c.is).length;
      return wrong ? { ok: false, text: t('check.sortWrong', { n: wrong }) } : { ok: true, text: t('check.sortOk') };
    } },
    // the name pattern: methane, ethane, propane ... the next one
    level('pattern', { C: 5, H: 12 }, (t, i) => {
      if (has(i, 'butane')) return { ok: true, text: t('check.patternOk') };
      if (has(i, 'isobutane')) return { ok: false, text: t('check.branch') };
      return need(t, i, 'butane');
    }),
    // fill every box of a kit, then one with coefficients (the collection, scored)
    { id: 'fillOne', screen: 'one', setup: (ctx, i) => i.setKit(2), check: (ctx, i) => kitCheck(ctx.t, i) },
    { id: 'fillMany', screen: 'many', setup: (ctx, i) => i.setKit(1), check: (ctx, i) => kitCheck(ctx.t, i) },
    // Lewis dots: count the lone pairs
    { id: 'lonePairs', screen: 'free', setup: (ctx, i) => { const [key, el] = pick(LEWIS_POOL); i.setQuiz({ kind: 'lewis', key, el }); }, check: (ctx, i) => {
      const q = i.quizState(), t = ctx.t, b = M.buildOf(q.key), a = b.atoms.find(x => x.el === q.el), want = M.lonePairs(b, a.id);
      if (!/^\d+$/.test(q.typed || '')) return { ok: false, text: t('check.number') };
      return +q.typed === want ? { ok: true, text: t('check.loneOk', { n: want, el: t('el.' + q.el) }) } : { ok: false, text: t('check.loneWrong', { el: t('el.' + q.el), outer: M.ELEMENTS[q.el].outer }) };
    } },
    // high school: sulfur and phosphorus share more than two or three pairs
    level('so2', { S: 1, O: 2 }, (t, i) => need(t, i, 'so2')),
    level('pcl5', { P: 1, Cl: 5 }, (t, i) => need(t, i, 'pcl5')),
    level('sulfuric', { S: 1, O: 4, H: 2 }, (t, i) => need(t, i, 'sulfuric')),
  ];
  function kitCheck(t, i) {
    const k = i.kitState(), left = k.boxes.filter(b => b.have < b.need).length;
    return left ? { ok: false, text: t('check.kitLeft', { n: left }) } : { ok: true, text: t('check.kitOk') };
  }
  function checkFormula(t, q) {
    if (!q.typed) return { ok: false, text: t('check.formulaEmpty') };
    const got = M.readFormula(q.typed), want = M.countsOf(byKey[q.key].formula);
    if (!got) return { ok: false, text: t('check.formulaRead') };
    if (M.sameCounts(got, want)) return { ok: true, text: t('check.formulaOk', { f: sub(byKey[q.key].shown), name: t('mol.' + q.key) }) };
    const miss = Object.keys(want).find(e => !got[e]);
    if (miss) return { ok: false, text: t('check.formulaMissing', { el: t('el.' + miss) }) };
    const extra = Object.keys(got).find(e => !want[e]);
    if (extra) return { ok: false, text: t('check.formulaExtra', { el: t('el.' + extra) }) };
    const off = Object.keys(want).find(e => got[e] !== want[e]);
    return { ok: false, text: t('check.formulaCount', { el: t('el.' + off).toLowerCase() }) };
  }
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const shuffled = list => { const a = list.slice(); for (let k = a.length - 1; k > 0; k--) { const j = Math.floor(Math.random() * (k + 1)); [a[k], a[j]] = [a[j], a[k]]; } return a; };
  const FORMULA_POOL = ['water', 'ammonia', 'methane', 'co2', 'ethanol', 'propane', 'acetic', 'ethene', 'hcn', 'methanol', 'glycine', 'ether', 'acetone', 'urea', 'so2', 'formaldehyde', 'butane', 'peroxide'];
  const COUNT_POOL = [['water', 'H'], ['ammonia', 'H'], ['methane', 'H'], ['ethane', 'H'], ['methanol', 'H'], ['hydrogen', 'H'], ['co2', 'O'], ['oxygen', 'O'], ['propane', 'C'], ['ethanol', 'H'], ['glucose', 'O']];
  const LEWIS_POOL = [['water', 'O'], ['ammonia', 'N'], ['hf', 'F'], ['hcl', 'Cl'], ['methanol', 'O'], ['h2s', 'S'], ['formaldehyde', 'O'], ['methane', 'C'], ['phosphine', 'P'], ['co2', 'O']];
  const SORT_CARDS = [
    { atom: 'O', shown: 'O', is: 'atom', words: 'sort.w.O' }, { key: 'nitrogen', shown: 'N2', is: 'element', words: 'sort.w.N2' },
    { key: 'water', shown: 'H2O', is: 'compound', words: 'sort.w.H2O' }, { atom: 'Cl', shown: 'Cl', is: 'atom', words: 'sort.w.Cl' },
    { key: 'oxygen', shown: 'O2', is: 'element', words: 'sort.w.O2' }, { key: 'methane', shown: 'CH4', is: 'compound', words: 'sort.w.CH4' },
  ];
  /** Which name goes with a formula: four straight chains of one family (or one stem in another family), one right. */
  function nameQuestion() {
    const fam = pick(['alkane', 'alkene', 'alkyne', 'alcohol', 'acid', 'aldehyde']);
    const chain = M.LIBRARY.filter(m => m.family === fam && m.straight && m.carbons <= 6);
    const target = pick(chain), others = shuffled(chain.filter(m => m !== target && m.formula !== target.formula)).slice(0, 2);
    const other = shuffled(M.LIBRARY.filter(m => m.straight && m.carbons === target.carbons && m.family !== fam && m.formula !== target.formula && ['alkane', 'alkene', 'alkyne', 'alcohol', 'acid', 'aldehyde'].includes(m.family)))[0];
    const choices = shuffled([target, ...others, other].filter(Boolean)).map(m => m.key);
    return { kind: 'name', key: target.key, choices };
  }

  Lab.app({
    id: 'molecule-workshop',
    title: (() => { const l = (typeof BRB !== 'undefined' && BRB.user && BRB.user.lang) || 'en'; return (I18N[l] || I18N[l.split('-')[0]] || {}).title || I18N.en.title; })(),
    strings: I18N,
    about: ABOUT,
    hero,
    screens: [
      { id: 'one', icon: '🧪', mount: mountBench('one') },
      { id: 'many', icon: '⚗️', mount: mountBench('many') },
      { id: 'free', icon: '🔬', mount: mountBench('free') },
    ],
    levels: LEVELS,
  });
})();
