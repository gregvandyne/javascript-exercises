// Atom Forge (labkit/activities/atom-forge): build atoms from protons, neutrons and electrons.
// Screens: Atom (three buckets, the nucleus and electron shells or a cloud, the element, net charge, mass number, stable
// or unstable, neutral atom or ion, the outer shell, the isotopes found in nature, the math behind the readouts, a few words
// to know, and the periodic table) and Symbol (the same, with the symbol card: the mass number, atomic number and charge
// around the element's symbol, the charge written 2+ or +2). Sixteen challenges: eight fixed ones (build, count, name),
// then eight drawn at random each time they open (name the element, atom or ion, mass and charge, predict a change, fill in or write
// the symbol, build from a symbol, a mixed one). A challenge hides whatever it asks for. Everything the pointer does, the side panel
// does too, and the bench takes keys (P, N, E add one; Shift takes one away; 0 empties it).
// The chemistry is labkit/models/atoms.js (Atoms here); the shell is labkit/core/lab.js (Lab).
/* global Lab, Atoms, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const A = Atoms;
  const KINDS = ['p', 'n', 'e'];
  const COLOR = { p: '#D9503F', n: '#8C8C86', e: '#3C7FC9' };
  const MINUS = '−';

  // ------------------------------------------------------------------------------------------------ colors
  let palAt = 0, pal = null;
  function colors() {
    const now = performance.now();
    if (pal && now - palAt < 500) return pal;
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    pal = { card: v('--card'), card2: v('--card-2'), line: v('--line'), text: v('--text'), muted: v('--muted'), bg: v('--bg'), ok: v('--ok'), bad: v('--bad') };
    palAt = now;
    return pal;
  }
  const signed = q => (q > 0 ? '+' + q : q < 0 ? MINUS + Math.abs(q) : '0');

  // ------------------------------------------------------------------------------------------------ the nucleus
  /** Where each nucleon sits: a tight spiral (the sunflower's), protons and neutrons mixed the way they were added. */
  function nucleonSpots(list, r) {
    const golden = Math.PI * (3 - Math.sqrt(5));
    return list.map((k, i) => {
      const d = r * 0.95 * Math.sqrt(i), a = i * golden;
      return { k, x: Math.cos(a) * d, y: Math.sin(a) * d };
    });
  }
  /** The nucleus' radius for this many nucleons. */
  const nucleusR = (count, r) => (count ? r * 0.95 * Math.sqrt(Math.max(0, count - 1)) + r : 0);

  // ------------------------------------------------------------------------------------------------ the hero
  function hero(c, w, h, time) {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#2B3A67'); g.addColorStop(0.55, '#3C7FC9'); g.addColorStop(1, '#7B4FC9');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    // carbon-12 to the right of the title: its two shells, six electrons going round
    const cx = w > 560 ? w * 0.72 : w * 0.5, cy = h * 0.47, R = Math.min(w * 0.3, h * 0.44), pr = Math.max(5, R * 0.07);
    c.save(); c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 2; c.setLineDash([6, 6]);
    for (let s = 0; s < 2; s++) { c.beginPath(); c.arc(cx, cy, R * (0.55 + 0.4 * s), 0, Math.PI * 2); c.stroke(); }
    c.restore();
    const list = ['p', 'n', 'p', 'n', 'p', 'n', 'p', 'n', 'p', 'n', 'p', 'n'];
    nucleonSpots(list, pr).forEach(s => Lab.draw.sphere(c, cx + s.x, cy + s.y, pr, COLOR[s.k], { shadow: false }));
    [[0, 2], [1, 4]].forEach(([shell, count]) => { for (let i = 0; i < count; i++) {
      const r = R * (0.55 + 0.4 * shell), a = time * (shell ? 0.5 : 0.8) + (i / count) * Math.PI * 2 + shell;
      Lab.draw.sphere(c, cx + Math.cos(a) * r, cy + Math.sin(a) * r, pr * 0.8, '#9CC8F5', { shadow: false });
    } });
    const shade = c.createLinearGradient(0, h * 0.5, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.35)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
  }

  // ------------------------------------------------------------------------------------------------ symbols in text
  const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻' };
  const SUB = { 0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉' };
  const sup = s => String(s).split('').map(c => SUP[c] || c).join('');
  const sub = s => String(s).split('').map(c => SUB[c] || c).join('');
  /** How the player writes a charge on a symbol: 'last' (2+) or 'first' (+2), kept per player (the Show panel's choice). */
  function prefStyle() {
    try {
      const v = typeof BRB !== 'undefined' && BRB.storage ? BRB.storage.get('af.charge') : JSON.parse(localStorage.getItem('af.charge'));
      return v === 'first' ? 'first' : 'last';
    } catch (e) { return 'last'; }
  }
  /** An atom's symbol as text: ²⁴₁₂Mg²⁺ (the charge written the player's way). */
  const symText = (a, style) => sup(a.p + a.n) + sub(a.p) + A.ELEMENTS[a.p].sym + sup(A.chargeText(a.p - a.e, style || prefStyle()));
  /** A charge in words for a goal: "2+" (or "+2"), or "0" for a neutral atom. */
  const qWord = (q, style) => (q ? A.chargeText(q, style || prefStyle()).replace('-', MINUS) : '0');

  // ------------------------------------------------------------------------------------------------ a screen
  function mount(mode) {
    return function (ctx) {
      const t = ctx.t, el = ctx.el, D = ctx.draw;
      const symbolScreen = mode === 'symbol';
      // the bench: the counts, and the order the nucleons came in (so the nucleus doesn't reshuffle)
      let p = 0, n = 0, e = 0, order = [];
      let model = 'shells';
      let style = prefStyle();
      const show = { element: true, kind: true, charge: true, mass: true, stable: true, dots: true, math: false };
      // what a challenge hides (it asks for it): the element, the charge, the mass number, the atomic number on the card,
      // the particle counts, the periodic table
      const hidden = { element: false, charge: false, mass: false, z: false, counts: false, table: false };
      let locked = false, question = null, pickInput = null;
      let carry = null;           // { k, x, y, from: 'bucket' | 'atom' }
      let geo = null, time = 0, shake = 0;
      const side = {};

      const nameOf = z => (z ? t('el.' + z) : '');
      const nameKey = k => t(k + '.one').toLowerCase();

      // ---------------------------------------------------------------------------------- changing the atom
      function add(k, quiet) {
        if (locked) return false;
        const have = k === 'p' ? p : k === 'n' ? n : e;
        if (have >= A.MAX[k]) { if (!quiet) ctx.toast(t('full')); return false; }
        if (k === 'p') { p++; order.push('p'); } else if (k === 'n') { n++; order.push('n'); } else e++;
        ctx.sfx('click'); changed(k);
        return true;
      }
      function remove(k) {
        if (locked) return false;
        if (k === 'p' && p) { p--; order.splice(order.lastIndexOf('p'), 1); }
        else if (k === 'n' && n) { n--; order.splice(order.lastIndexOf('n'), 1); }
        else if (k === 'e' && e) e--;
        else return false;
        ctx.sfx('click'); changed(k);
        return true;
      }
      function setAtom(o) {
        p = o.p; n = o.n; e = o.e;
        order = [];
        for (let i = 0; i < Math.max(p, n); i++) { if (i < p) order.push('p'); if (i < n) order.push('n'); }
        lastZ = p;
        refresh();
      }
      function empty() { if (locked) return; p = n = e = 0; order = []; ctx.sfx('click'); refresh(); }
      let lastZ = 0;
      function changed(k) {
        const d = A.describe(p, n, e);
        if ((k === 'p' || k === 'n') && !d.stable && p) shake = 0.6;
        refresh();
        if (k === 'p' && p && p !== lastZ && !hidden.element) ctx.announce(t('say.made', { name: nameOf(p) }));
        lastZ = p;
      }

      // ---------------------------------------------------------------------------------- the layout
      function layout(w, h) {
        const bucketH = Math.min(120, Math.max(86, h * 0.17));
        const cardW = symbolScreen ? Math.min(170, w * 0.3) : 0;
        const areaW = w - cardW - (symbolScreen ? 24 : 0), areaH = h - bucketH - 16;
        const R = Math.max(60, Math.min(areaW * 0.46, areaH * 0.47));
        const pr = Math.max(6, Math.min(13, R * 0.05));
        const cx = symbolScreen ? areaW / 2 + 8 : w / 2, cy = 12 + areaH / 2;
        const inner = nucleusR(A.MAX.p + A.MAX.n, pr) * 0.62 + pr * 2;
        const shellR = i => inner + (R - inner) * (i + 1) / A.SHELLS.length;
        const bw = Math.min(170, (w - 40) / 3);
        const buckets = KINDS.map((k, i) => ({ k, x: w / 2 + (i - 1) * (bw + 12), y: h - bucketH / 2 - 6, w: bw, h: bucketH - 14 }));
        // (in a challenge on a narrow screen the goal card covers the stage's top right: the symbol card goes under it)
        let cardY = 14;
        if (symbolScreen && goalEl && ctx.stageEl) {
          const gr = goalEl.getBoundingClientRect(), sr = ctx.stageEl.canvas.getBoundingClientRect();
          if (gr.right - sr.left > w - cardW - 12) cardY = Math.max(14, gr.bottom - sr.top + 8);
        }
        const card = symbolScreen ? { x: w - cardW - 12, y: cardY, w: cardW, h: cardW * 1.05 } : null;
        return { w, h, cx, cy, R, pr, shellR, buckets, card };
      }
      /** Each electron's place: on its shell, spread evenly and turning slowly; or, as a cloud, round the nucleus. */
      function electronSpots() {
        const out = [];
        const sh = A.shells(e);
        sh.forEach((count, s) => {
          const r = geo.shellR(s), spin = (ctx.reduce ? 0 : time) * (0.5 / (s + 1));
          for (let i = 0; i < count; i++) {
            const a = spin + (i / count) * Math.PI * 2 + s * 0.4;
            out.push({ s, x: geo.cx + Math.cos(a) * r, y: geo.cy + Math.sin(a) * r });
          }
        });
        return out;
      }
      function nucleons() {
        const shakeX = shake > 0 && !ctx.reduce ? Math.sin(time * 60) * 2.5 * shake : 0;
        return nucleonSpots(order, geo.pr).map(s => ({ k: s.k, x: geo.cx + s.x + shakeX, y: geo.cy + s.y }));
      }

      // ---------------------------------------------------------------------------------- drawing
      function draw(c, w, h, dt) {
        time += dt; shake = Math.max(0, shake - dt);
        if (w < 120 || h < 160) return;   // (a stage still being laid out: nothing fits yet)
        geo = layout(w, h);
        const P = colors();
        c.fillStyle = P.card; c.fillRect(0, 0, w, h);
        const d = A.describe(p, n, e);
        // the electrons: shells (rings, the outer one lit) or a cloud
        if (model === 'shells') {
          c.save(); c.strokeStyle = P.line; c.lineWidth = 2; c.setLineDash([6, 6]);
          for (let s = 0; s < A.SHELLS.length; s++) { c.beginPath(); c.arc(geo.cx, geo.cy, geo.shellR(s), 0, Math.PI * 2); c.stroke(); }
          c.restore();
          if (e && !hidden.counts) {
            c.save(); c.strokeStyle = COLOR.e; c.globalAlpha = 0.55; c.lineWidth = 4;
            c.beginPath(); c.arc(geo.cx, geo.cy, geo.shellR(d.shells.length - 1), 0, Math.PI * 2); c.stroke(); c.restore();
          }
          electronSpots().forEach(s => D.sphere(c, s.x, s.y, geo.pr * 0.75, COLOR.e));
        } else if (e) {
          const reach = geo.shellR(Math.max(0, d.shells.length - 1));
          const g = c.createRadialGradient(geo.cx, geo.cy, 0, geo.cx, geo.cy, reach * 1.1);
          const a = Math.min(0.55, 0.12 + e * 0.03);
          g.addColorStop(0, `rgba(60,127,201,${a})`); g.addColorStop(0.7, `rgba(60,127,201,${a * 0.5})`); g.addColorStop(1, 'rgba(60,127,201,0)');
          c.fillStyle = g; c.beginPath(); c.arc(geo.cx, geo.cy, reach * 1.1, 0, Math.PI * 2); c.fill();
        }
        if (model === 'cloud') {
          c.save(); c.strokeStyle = P.line; c.lineWidth = 2; c.setLineDash([4, 8]);
          c.beginPath(); c.arc(geo.cx, geo.cy, geo.R, 0, Math.PI * 2); c.stroke(); c.restore();
        }
        // the nucleus
        nucleons().forEach(s => D.sphere(c, s.x, s.y, geo.pr, COLOR[s.k]));
        if (!p && !n) D.text(c, t('nucleus.none'), geo.cx, geo.cy, { color: P.muted, size: 14, align: 'center' });
        // the element's name and stable or unstable, under the atom
        const name = show.element && !hidden.element && p ? nameOf(p) : '';
        const stab = show.stable && (p || n) ? t(d.stable ? 'stable' : 'unstable') : '';
        // neutral atom or ion, at the atom (never while a challenge hides the charge)
        const kind = show.kind && !hidden.charge && p && d.kind ? t('kind.' + d.kind) : '';
        if (name || stab || kind) {
          const y = Math.min(geo.cy + geo.R + 4, geo.buckets[0].y - geo.buckets[0].h / 2 - 20);
          D.pill(c, geo.cx, y, [name, kind, stab].filter(Boolean).join(' · '), !stab ? '#2B3A67' : d.stable ? '#1F9D63' : '#C0392B');
        }
        // the symbol card
        if (geo.card) drawCard(c, geo.card, d, P);
        // the buckets
        geo.buckets.forEach(b => drawBucket(c, b, P));
        // what is being carried
        if (carry) D.sphere(c, carry.x, carry.y, carry.k === 'e' ? geo.pr * 0.75 : geo.pr, COLOR[carry.k], { ring: P.text });
      }
      function drawBucket(c, b, P) {
        const have = b.k === 'p' ? p : b.k === 'n' ? n : e, left = A.MAX[b.k] - have;
        D.rr(c, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, 16);
        c.fillStyle = P.card2; c.fill(); c.lineWidth = 2; c.strokeStyle = P.line; c.stroke();
        // a pile of what is left, in two rows above the bucket's name (sized to the bucket: a phone's are small)
        const room = b.h - 44, r = Math.max(3, Math.min(b.k === 'e' ? geo.pr * 0.75 : geo.pr, room / 3.6, b.w / 12)), shown = Math.min(left, 9);
        for (let i = 0; i < shown; i++) {
          const col = i % 5, row = Math.floor(i / 5);
          D.sphere(c, b.x - 4 * r + col * r * 2, b.y - b.h / 2 + 6 + r + row * r * 1.7, r, COLOR[b.k], { shadow: false });
        }
        D.text(c, t(b.k + '.many'), b.x, b.y + b.h / 2 - 30, { color: P.text, size: 15, weight: 800, align: 'center' });
        // (the number left would give the count away when a challenge hides it)
        const label = hidden.counts ? t('bucket.some') : left ? t('bucket.left', { n: left }) : t('bucket.empty');
        D.text(c, label, b.x, b.y + b.h / 2 - 12, { color: P.muted, size: 12, align: 'center' });
      }
      function drawCard(c, k, d, P) {
        D.rr(c, k.x, k.y, k.w, k.h, 14);
        c.fillStyle = P.card2; c.fill(); c.lineWidth = 3; c.strokeStyle = P.text; c.stroke();
        D.text(c, t('symbol.title'), k.x + k.w / 2, k.y + 16, { color: P.muted, size: 12, weight: 700, align: 'center' });
        if (!p) { D.text(c, '?', k.x + k.w / 2, k.y + k.h / 2 + 8, { color: P.muted, size: 40, weight: 800, align: 'center' }); return; }
        const big = Math.round(k.w * 0.34), small = Math.round(k.w * 0.13);
        const q = (on, v) => (on ? '?' : v);
        D.text(c, q(hidden.element, d.sym), k.x + k.w / 2, k.y + k.h * 0.6, { color: hidden.element ? P.muted : P.text, size: big, weight: 800, align: 'center' });
        D.text(c, q(hidden.mass, String(d.mass)), k.x + k.w * 0.2, k.y + k.h * 0.3, { color: hidden.mass ? P.muted : '#7B4FC9', size: small, weight: 800, align: 'center' });
        D.text(c, q(hidden.z, String(d.z)), k.x + k.w * 0.2, k.y + k.h * 0.84, { color: hidden.z ? P.muted : COLOR.p, size: small, weight: 800, align: 'center' });
        D.text(c, q(hidden.charge, A.chargeText(d.charge, style).replace('-', MINUS) || '0'), k.x + k.w * 0.82, k.y + k.h * 0.3, { color: hidden.charge ? P.muted : COLOR.e, size: small, weight: 800, align: 'center' });
      }

      // ---------------------------------------------------------------------------------- the pointer
      const near = (x, y, a, b, r) => Math.hypot(x - a, y - b) <= r;
      function bucketAt(x, y) { return geo && geo.buckets.find(b => Math.abs(x - b.x) <= b.w / 2 && Math.abs(y - b.y) <= b.h / 2); }
      function down(x, y) {
        if (!geo || locked) return;
        const b = bucketAt(x, y);
        if (b) {
          const have = b.k === 'p' ? p : b.k === 'n' ? n : e;
          if (have >= A.MAX[b.k]) { ctx.toast(t('full')); return; }
          carry = { k: b.k, x, y, from: 'bucket' }; return;
        }
        // an electron (the outermost goes: electrons leave from the outside in)
        const es = model === 'shells' ? electronSpots() : [];
        if (es.some(s => near(x, y, s.x, s.y, geo.pr * 1.6)) || (model === 'cloud' && e && !near(x, y, geo.cx, geo.cy, nucleusR(p + n, geo.pr) + 4) && near(x, y, geo.cx, geo.cy, geo.R))) {
          e--; carry = { k: 'e', x, y, from: 'atom' }; refresh(); return;
        }
        // a nucleon: the one under the pointer's kind, the last of that kind added
        const ns = nucleons();
        let best = null, bd = 1e9;
        ns.forEach(s => { const dd = Math.hypot(x - s.x, y - s.y); if (dd < bd) { bd = dd; best = s; } });
        if (best && bd <= geo.pr * 1.4) {
          if (best.k === 'p') { p--; order.splice(order.lastIndexOf('p'), 1); } else { n--; order.splice(order.lastIndexOf('n'), 1); }
          carry = { k: best.k, x, y, from: 'atom' }; refresh();
        }
      }
      function move(x, y) { if (carry) { carry.x = x; carry.y = y; } }
      function up(x, y) {
        if (!carry) return;
        const k = carry.k, inside = near(x, y, geo.cx, geo.cy, geo.R * 1.05) && !bucketAt(x, y);
        carry = null;
        if (inside) add(k);           // into the atom (or back into it)
        else { ctx.sfx('click'); changed(k); }   // out of the atom: back in its bucket
      }
      function key(ev) {
        const k = ev.key.toLowerCase();
        if (KINDS.includes(k)) { ev.preventDefault(); if (ev.shiftKey) remove(k); else add(k); }
        else if (ev.key === '0') { ev.preventDefault(); empty(); }
      }

      // ---------------------------------------------------------------------------------- in words
      /** The whole atom in words, for the bench's label and Describe the atom (never what a challenge hides). */
      function describe() {
        if (!p && !n && !e) return t('desc.empty');
        const d = A.describe(p, n, e), out = [];
        if (p && !hidden.element) out.push(t('desc.element', { name: nameOf(p) }));
        out.push(hidden.counts ? t('desc.countsHidden') : t('out.count', { p, n, e }));
        if (e && !hidden.counts) out.push(t('out.shells', { s: d.shells.join(', ') }), t(d.outer === 1 ? 'out.outer1' : 'out.outer', { n: d.outer }));
        if ((p || n) && show.stable) out.push(t(d.stable ? 'desc.stable' : 'desc.unstable'));
        if (!hidden.mass) out.push(t('out.mass', { a: d.mass }));
        if (!hidden.charge) out.push(t('out.charge', { q: signed(d.charge) }), d.kind ? t('out.' + d.kind) : '');
        return out.filter(Boolean).map(s => s.replace(/[.:]?$/, '')).join('. ') + '.';
      }

      // ---------------------------------------------------------------------------------- the side panel
      function build() {
        const pp = ctx.panel(t('panel.particles'));
        side.counts = {};
        KINDS.forEach(k => {
          const row = el('div', { class: 'af-prow' });
          const dot = el('span', { class: 'af-dot', style: 'background:' + COLOR[k] });
          const name = el('span', { class: 'af-pname', text: t(k + '.many') });
          const out = el('b', { class: 'af-pn' });
          const minus = el('button', { type: 'button', class: 'btn btn-icon', 'aria-label': t('ctl.remove', { what: nameKey(k) }), 'data-k': 'minus-' + k, text: MINUS, onclick: () => remove(k) });
          const plus = el('button', { type: 'button', class: 'btn btn-icon', 'aria-label': t('ctl.add', { what: nameKey(k) }), 'data-k': 'plus-' + k, text: '+', onclick: () => add(k) });
          // the count drawn as dots too (one dot a particle), on a line of its own under the row
          const dots = el('span', { class: 'af-pdots', 'aria-hidden': 'true', 'data-dots': k });
          row.append(dot, name, minus, out, plus, dots); pp.appendChild(row);
          side.counts[k] = { out, minus, plus, dots };
        });
        const er = el('div', { class: 'row' }); pp.appendChild(er);
        side.empty = ctx.button(er, t('ctl.empty'), empty); side.empty.setAttribute('data-k', 'empty');
        side.describe = ctx.button(er, t('ctl.describe'), () => { const s = describe(); ctx.announce(s); ctx.say(s); side.said.textContent = s; });
        side.describe.setAttribute('data-k', 'describe');
        side.said = el('p', { class: 'meta af-said', style: 'margin:0' }); pp.appendChild(side.said);

        const pa = ctx.panel(t('panel.atom'));
        side.element = el('p', { class: 'af-out af-element' });
        side.chargeRow = el('div', { class: 'af-charge' });
        side.chargeText = el('p', { class: 'af-out' });
        side.meter = el('div', { class: 'af-meter', role: 'img' }, [el('span', { class: 'af-mid' })]);
        side.marker = el('span', { class: 'af-mark' }); side.meter.appendChild(side.marker);
        side.chargeMath = el('p', { class: 'meta af-math', style: 'margin:0' });
        side.chargeRow.append(side.chargeText, side.meter, side.chargeMath);
        side.mass = el('p', { class: 'af-out' });
        // the mass number on a balance: the nucleus on one pan, that many mass units on the other
        side.scale = el('div', { class: 'af-scale', role: 'img', 'data-k': 'scale' });
        side.massMath = el('p', { class: 'meta af-math', style: 'margin:0' });
        side.amu = el('p', { class: 'meta af-math', style: 'margin:0' });
        side.kind = el('p', { class: 'meta', style: 'margin:0' });
        side.shells = el('p', { class: 'meta', style: 'margin:0' });
        side.outer = el('p', { class: 'meta af-outer', style: 'margin:0' });
        side.iso = el('p', { class: 'meta af-iso', style: 'margin:0' });
        pa.append(side.element, side.chargeRow, side.mass, side.scale, side.massMath, side.amu, side.kind, side.shells, side.outer, side.iso);

        const pm = ctx.panel(t('panel.model'));
        side.model = ctx.seg(pm, { label: t('panel.model'), value: model, items: [{ id: 'shells', text: t('model.shells') }, { id: 'cloud', text: t('model.cloud') }], change: v => { model = v; refresh(); } });

        const ps = ctx.panel(t('panel.show'));
        side.toggles = {};
        ['element', 'kind', 'charge', 'mass', 'stable', 'dots', 'math'].forEach(k => { side.toggles[k] = ctx.check(ps, t('show.' + k), show[k], v => { show[k] = v; refresh(); }); });
        ps.appendChild(el('p', { class: 'meta', style: 'margin:4px 0 0', text: t('show.notation') }));
        side.notation = ctx.seg(ps, { label: t('show.notation'), value: style, items: [{ id: 'last', text: '2+' }, { id: 'first', text: '+2' }], change: v => { style = v; ctx.store.set('af.charge', v); refresh(); } });

        side.tablePanel = ctx.panel(t('panel.table'));
        side.table = el('div', { class: 'af-table', role: 'group', 'aria-label': t('panel.table') });
        side.cells = [];
        for (let z = 1; z <= 20; z++) {
          const [r, col] = A.PLACE[z];
          const cell = el('button', { type: 'button', tabindex: '-1', class: 'af-cell', 'data-z': String(z), style: `grid-row:${r};grid-column:${col}`, 'aria-label': t('table.here', { name: nameOf(z), z }), onclick: () => pickCell(z) }, [
            el('small', { text: String(z) }), el('b', { text: A.ELEMENTS[z].sym }),
          ]);
          side.table.appendChild(cell); side.cells[z] = cell;
        }
        side.tablePanel.append(side.table);
        side.pickNote = el('p', { class: 'meta', style: 'margin:4px 0 0', hidden: true, text: t('table.pick') });
        side.tablePanel.append(side.pickNote);

        const pw = ctx.panel(t('panel.words'));
        WORDS.forEach(w => {
          const text = t('word.' + w) + ': ' + t('word.' + w + '.d');
          pw.appendChild(el('button', { type: 'button', class: 'af-word', 'data-word': w, 'aria-label': t('word.read', { what: text }), onclick: () => { ctx.say(text); ctx.announce(text); } }, [el('b', { text: t('word.' + w) }), ' ' + t('word.' + w + '.d')]));
        });
        // the keyboard shortcuts, listed
        const pk = ctx.panel(t('panel.keys'));
        pk.appendChild(el('dl', { class: 'af-keys' }, KEYS.flatMap(k => [el('dt', {}, t('key.' + k).split(' ').map(x => (x === '+' || x === '/' ? ' ' + x + ' ' : el('kbd', { text: x })))), el('dd', { text: t('key.' + k + '.d') })])));
      }
      /** A tap on the periodic table: while a challenge asks for an element, it writes that element's symbol. */
      function pickCell(z) {
        if (!pickInput) return;
        pickInput.value = A.ELEMENTS[z].sym;
        pickInput.dispatchEvent(new Event('input', { bubbles: true }));
        side.cells.forEach((c, i) => { if (c) c.classList.toggle('picked', i === z); });
        ctx.sfx('click');
      }
      /** The balance: the nucleus' protons and neutrons as dots on the left pan, a weight marked with the mass number on
       *  the right, the beam level (electrons add almost nothing). */
      function drawScale(d) {
        const key = p + ',' + n;
        if (side.scale.dataset.at === key) return;
        side.scale.dataset.at = key;
        side.scale.setAttribute('aria-label', t('scale.say', { p, n, a: d.mass }));
        const dots = [], per = 6, r = 4.2;
        order.forEach((k, i) => { const row = Math.floor(i / per), col = i % per; dots.push(`<circle cx="${34 + col * 9 + (row % 2) * 4}" cy="${58 - row * 7.5}" r="${r}" fill="${COLOR[k]}"/>`); });
        const top = 58 - Math.floor((order.length - 1) / per) * 7.5 - r - 4;
        side.scale.innerHTML = `<svg viewBox="0 0 200 104" width="100%" height="104" aria-hidden="true" focusable="false">
          <path d="M100 30 L88 96 L112 96 Z" fill="var(--line)"/><rect x="70" y="94" width="60" height="6" rx="3" fill="var(--line)"/>
          <rect x="20" y="27" width="160" height="5" rx="2.5" fill="var(--muted)"/><circle cx="100" cy="29" r="5" fill="var(--text)"/>
          <path d="M28 32 L22 64 M72 32 L78 64 M128 32 L122 64 M172 32 L178 64" stroke="var(--muted)" stroke-width="1.5"/>
          <path d="M16 64 H84 Q80 74 50 74 Q20 74 16 64 Z" fill="var(--card-2)" stroke="var(--muted)" stroke-width="2"/>
          <path d="M116 64 H184 Q180 74 150 74 Q120 74 116 64 Z" fill="var(--card-2)" stroke="var(--muted)" stroke-width="2"/>
          ${dots.join('')}
          <path d="M134 62 L138 ${Math.max(36, top)} H162 L166 62 Z" fill="#7B4FC9"/>
          <text x="150" y="${Math.max(36, top) + (62 - Math.max(36, top)) / 2 + 6}" text-anchor="middle" font-size="16" font-weight="800" fill="#fff">${d.mass}</text>
        </svg>`;
      }
      function refresh() {
        if (!side.counts) return;
        const d = A.describe(p, n, e);
        KINDS.forEach(k => {
          const have = k === 'p' ? p : k === 'n' ? n : e;
          side.counts[k].out.textContent = hidden.counts ? '?' : have;
          side.counts[k].minus.disabled = locked || !have; side.counts[k].plus.disabled = locked || have >= A.MAX[k];
          const dd = side.counts[k].dots;
          dd.hidden = !show.dots || hidden.counts || !have;
          if (!dd.hidden && dd.childElementCount !== have) dd.replaceChildren(...Array.from({ length: have }, () => el('i', { style: 'background:' + COLOR[k] })));
        });
        side.empty.disabled = locked;
        const hid = t('out.hidden');
        side.element.hidden = !show.element;
        side.element.textContent = !p ? t('out.noElement') : hidden.element ? t('out.element', { name: '?', sym: '?' }) : t('out.element', { name: nameOf(p), sym: d.sym });
        side.chargeRow.hidden = !show.charge;
        side.chargeText.textContent = t('out.charge', { q: hidden.charge ? hid : signed(d.charge) });
        const q = hidden.charge ? 0 : Math.max(-10, Math.min(10, d.charge));
        side.marker.style.left = `${50 + q * 5}%`; side.marker.hidden = hidden.charge;
        side.meter.setAttribute('aria-label', t('out.charge', { q: hidden.charge ? hid : signed(d.charge) }));
        const math = show.math && !hidden.counts;
        side.chargeMath.hidden = !(math && !hidden.charge && (p || e));
        side.chargeMath.textContent = t('out.chargeMath', { p, e, q: signed(d.charge) }).replace(/-/g, MINUS);
        side.mass.hidden = !show.mass;
        side.mass.textContent = t('out.mass', { a: hidden.mass ? hid : d.mass });
        side.massMath.hidden = !(show.mass && math && !hidden.mass && (p || n));
        side.scale.hidden = !show.mass || hidden.mass || hidden.counts || !(p || n);
        if (!side.scale.hidden) drawScale(d);
        side.massMath.textContent = t('out.massMath', { p, n, a: d.mass });
        side.amu.hidden = !(show.mass && show.math && !hidden.mass && !hidden.element && p);
        side.amu.textContent = p ? t('out.amu', { a: d.mass, name: nameOf(p), w: A.ELEMENTS[p].weight }) : '';
        side.kind.textContent = d.kind && !hidden.charge ? t('out.' + d.kind) : '';
        side.shells.textContent = e && !hidden.counts ? t('out.shells', { s: d.shells.join(', ') }) + (e > 18 ? ' ' + t('out.shellNote') : '') : '';
        side.outer.textContent = e && !hidden.counts ? t(d.outer === 1 ? 'out.outer1' : 'out.outer', { n: d.outer }) : '';
        // the element's isotopes found in nature, this one marked
        side.iso.replaceChildren();
        side.iso.hidden = !(p && !hidden.element && !hidden.mass);
        if (!side.iso.hidden) {
          side.iso.append(t('out.isotopes', { name: nameOf(p) }) + ' ');
          A.ELEMENTS[p].stable.forEach((m, i) => side.iso.append(i ? ', ' : '', el('span', { class: 'af-chip' + (m === d.mass ? ' on' : ''), 'aria-current': m === d.mass ? 'true' : null, text: nameOf(p) + '-' + m })));
        }
        side.tablePanel.hidden = hidden.table;
        side.cells.forEach((c, z) => { if (c) c.classList.toggle('on', z === p && !hidden.element); });
        ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.' + mode) + ' ' + describe());
      }

      build();
      const goalEl = ctx.side.parentElement && ctx.side.parentElement.querySelector('.stage .goal');
      ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.' + mode) });
      refresh();

      return {
        stop() { ctx.stageEl.stop(); },
        atom: () => ({ p, n, e }),
        /** Sets the bench up for a challenge: the particles, what is hidden, whether it can change, and the question. */
        set(o) {
          if (o.atom) setAtom(o.atom);
          Object.assign(hidden, o.hide || {});
          locked = !!o.lock;
          if (o.q) question = o.q;
          refresh();
        },
        /** Answer boxes in the side panel for a challenge. A field is a label (a text box), { label, element: true } (a
         * text box the periodic table writes into) or { label, choices: [{ id, text }] } (one choice). answers() gives
         * each one's text or the chosen id ('' while none is). */
        ask(fields) {
          const pnl = el('section', { class: 'panel' }, [el('h3', { text: t('ask.title') })]);
          const get = fields.map(f => {
            const o = typeof f === 'string' ? { label: f } : f;
            if (o.choices) {
              let v = '';
              const wrap = el('div', { class: 'af-field', role: 'group', 'aria-label': o.label }, [el('span', { text: o.label })]);
              pnl.appendChild(wrap);
              ctx.seg(wrap, { label: o.label, value: null, items: o.choices, change: id => { v = id; } });
              return () => v;
            }
            const id = 'a-' + Math.random().toString(36).slice(2, 7);
            const i = el('input', { id, type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', class: 'af-ans', 'data-ask': o.key || '' });
            pnl.appendChild(el('label', { for: id, class: 'af-field' }, [el('span', { text: o.label }), i]));
            if (o.element) {
              pickInput = i;
              side.table.classList.add('pick'); side.pickNote.hidden = false;
              side.cells.forEach(c => { if (c) c.setAttribute('tabindex', '0'); });
            }
            return () => i.value.trim();
          });
          ctx.side.insertBefore(pnl, ctx.side.children[1] || null);
          this.answers = () => get.map(g => g());
        },
        answers: () => [],
        debug: () => ({ mode, p, n, e, order: order.slice(), d: A.describe(p, n, e), model, style, show: { ...show }, hidden: { ...hidden }, locked, carrying: carry && carry.k, q: question,
          described: describe(),
          geo: geo && { cx: geo.cx, cy: geo.cy, R: geo.R, pr: geo.pr, buckets: geo.buckets.map(b => ({ k: b.k, x: b.x, y: b.y })), card: geo.card },
          electrons: geo ? electronSpots().map(s => [Math.round(s.x), Math.round(s.y)]) : [], nucleons: geo ? nucleons().map(s => [s.k, Math.round(s.x), Math.round(s.y)]) : [] }),
      };
    };
  }
  const KEYS = ['add', 'take', 'empty', 'move', 'press', 'table'];
  const WORDS = ['proton', 'neutron', 'electron', 'nucleus', 'atom', 'ion', 'isotope', 'shell'];

  // ------------------------------------------------------------------------------------------------ challenges
  /** Checks a built atom against a target { p, n, e } (n or e may be a list of allowed values, or null for any). */
  function want(ctx, i, tg) {
    const { p, n, e } = i.atom();
    const ok = (v, w) => w == null || (Array.isArray(w) ? w.includes(v) : v === w);
    if (p !== tg.p) return { ok: false, text: ctx.t('check.protons', { n: tg.p }) };
    if (!ok(n, tg.n)) return Array.isArray(tg.n) ? { ok: false, text: ctx.t('check.unstable') } : { ok: false, text: ctx.t('check.neutrons', { n: tg.n, a: tg.p + tg.n }) };
    if (!ok(e, tg.e)) return tg.e === tg.p ? { ok: false, text: ctx.t('check.neutral') } : { ok: false, text: ctx.t('check.electrons', { n: tg.e }) };
    if (tg.stable && !Atoms.isStable(p, n)) return { ok: false, text: ctx.t('check.unstable') };
    return { ok: true, text: tg.okText || ctx.t('ok.' + tg.id) };
  }
  const num = s => (/^\d+$/.test(s) ? +s : null);
  // the build challenges hide what they ask for: the element, the charge and the mass number (the counts are yours)
  const BUILD_HIDE = { hide: { element: true, charge: true, mass: true } };
  const builds = (ctx, i) => i.set(BUILD_HIDE);

  // ---------------------------------------------------------------------- questions drawn at random, new each time
  // A question challenge draws its atom when it opens (from a seed: Atoms.rng), and its check is fixed for that question
  // (the instance's debug() shows it as q). Each one is harder than the last: more elements, then ions, then all mixed.
  const randFor = () => Atoms.rng(Math.floor(Math.random() * 4294967296));
  const names = t => { const o = {}; for (let z = 1; z <= 20; z++) o[z] = t('el.' + z); return o; };
  const PARTS = ['a', 'z', 'sym', 'q'];
  const CHANGES = [['p', 1], ['p', -1], ['n', 1], ['n', -1], ['e', 1], ['e', -1]];

  /** Makes one question of a kind. */
  function makeQ(kind, rand, o) {
    if (kind === 'element') return { kind, atom: A.randomAtom(rand, { zMax: o.zMax || 12, maxQ: o.maxQ == null ? 1 : o.maxQ }) };
    if (kind === 'masscharge') return { kind, atom: A.randomAtom(rand, { zMax: 20, maxQ: 2 }) };
    // neutral atom or ion: as likely neutral as either ion (maxQ 1 draws −1, 0 or +1 evenly)
    if (kind === 'ion') return { kind, atom: A.randomAtom(rand, { zMax: 18, maxQ: 1 }) };
    if (kind === 'fill') {
      const pool = PARTS.slice(), blanks = [];
      const k = o.all ? 4 : 1 + Math.floor(rand() * 2);
      while (blanks.length < k) blanks.push(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
      return { kind, atom: A.randomAtom(rand, { zMax: 20, maxQ: 2 }), blanks: PARTS.filter(x => blanks.includes(x)), all: !!o.all };
    }
    if (kind === 'build') return { kind, atom: A.randomAtom(rand, { zMin: 2, zMax: 20, maxQ: 2 }) };
    // predict: a neutral atom, then one particle more or fewer
    const atom = A.randomAtom(rand, { zMin: 2, zMax: 17, maxQ: 0 });
    const ch = CHANGES[Math.floor(rand() * CHANGES.length)];
    return { kind: 'predict', atom, k: ch[0], d: ch[1] };
  }
  const changeWords = (t, q) => t('change.' + (q.d > 0 ? 'add' : 'take'), { what: t(q.k + '.one').toLowerCase() });
  function goalOf(q, t) {
    if (q.kind === 'element') return t('goal.q.element');
    if (q.kind === 'masscharge') return t('goal.q.masscharge');
    if (q.kind === 'ion') return t('goal.q.ion');
    if (q.kind === 'fill') return t(q.all ? 'goal.q.write' : 'goal.q.fill');
    if (q.kind === 'build') return t('goal.q.build', { sym: symText(q.atom), a: q.atom.p + q.atom.n, z: q.atom.p, q: qWord(q.atom.p - q.atom.e) });
    return t('goal.q.predict', { change: changeWords(t, q), name: t('el.' + q.atom.p), a: q.atom.p + q.atom.n });
  }
  function setupOf(q, ctx, i) {
    const t = ctx.t;
    if (q.kind === 'element') {
      i.set({ atom: q.atom, lock: true, q, hide: { element: true } });
      i.ask([{ label: t('ask.element'), element: true, key: 'element' }]);
    } else if (q.kind === 'ion') {
      i.set({ atom: q.atom, lock: true, q, hide: { element: true, charge: true } });
      i.ask([{ label: t('ask.element'), element: true, key: 'element' },
        { label: t('ask.kind'), choices: [{ id: 'atom', text: t('kind.atom') }, { id: 'positive', text: t('kind.positive') }, { id: 'negative', text: t('kind.negative') }] }]);
    } else if (q.kind === 'masscharge') {
      i.set({ atom: q.atom, lock: true, q, hide: { mass: true, charge: true } });
      i.ask([{ label: t('ask.mass'), key: 'a' }, { label: t('ask.charge'), key: 'q' }]);
    } else if (q.kind === 'fill') {
      const b = x => q.blanks.includes(x);
      i.set({ atom: q.atom, lock: true, q, hide: { mass: b('a'), z: b('z'), element: b('sym'), charge: b('q') } });
      i.ask(q.blanks.map(x => (x === 'sym' ? { label: t('ask.sym'), element: true, key: x } : { label: t('ask.' + x), key: x })));
    } else if (q.kind === 'build') {
      i.set({ atom: { p: 0, n: 0, e: 0 }, q, hide: { element: true, mass: true, charge: true } });
    } else {
      i.set({ atom: q.atom, lock: true, q });
      const three = [{ id: 'up', text: t('pred.up') }, { id: 'same', text: t('pred.same') }, { id: 'down', text: t('pred.down') }];
      i.ask([
        { label: t('ask.predEl'), choices: [{ id: 'same', text: t('pred.stays') }, { id: 'changes', text: t('pred.changes') }] },
        { label: t('ask.predQ'), choices: three },
        { label: t('ask.predA'), choices: three },
      ]);
    }
  }
  const WAY = { 1: 'up', 0: 'same', '-1': 'down' };
  function checkOf(q, ctx, i) {
    const t = ctx.t, a = q.atom, A0 = a.p + a.n, Q0 = a.p - a.e;
    if (q.kind === 'element' || q.kind === 'ion') {
      const [s, kind] = i.answers();
      if (!s) return { ok: false, text: t('check.whichEmpty') };
      if (q.kind === 'ion' && !kind) return { ok: false, text: t('check.pickKind') };
      const z = A.parseElement(s, names(t));
      if (z === a.p && q.kind === 'ion') {
        const right = Q0 > 0 ? 'positive' : Q0 < 0 ? 'negative' : 'atom';
        return kind === right ? { ok: true, text: t('ok.q.ion', { name: t('el.' + a.p), p: a.p, e: a.e, kind: t('kind.' + right).toLowerCase() }) } : { ok: false, text: t('check.ionKind') };
      }
      if (z === a.p) return { ok: true, text: t('ok.q.element', { name: t('el.' + a.p), p: a.p }) };
      if (z && z === a.e) return { ok: false, text: t('check.byElectrons') };
      if (z && (z === a.n || z === A0)) return { ok: false, text: t('check.byNeutrons') };
      return { ok: false, text: t('check.which') };
    }
    if (q.kind === 'masscharge') {
      const [m, c] = i.answers();
      const mv = num(m), cv = A.parseCharge(c);
      if (mv == null || cv == null) return { ok: false, text: t('check.answerAll') };
      if (mv !== A0) return { ok: false, text: t('check.mass') };
      if (cv !== Q0) return { ok: false, text: t('check.charge') };
      return { ok: true, text: t('ok.q.masscharge', { p: a.p, n: a.n, e: a.e, a: A0, q: signed(Q0) }) };
    }
    if (q.kind === 'fill') {
      const ans = i.answers(), got = {};
      q.blanks.forEach((x, k) => { got[x] = ans[k]; });
      const val = { a: num(got.a), z: num(got.z), sym: got.sym ? A.parseElement(got.sym, names(t)) || -1 : null, q: got.q != null ? A.parseCharge(got.q) : null };
      if (q.blanks.some(x => !got[x] || val[x] == null)) return { ok: false, text: t('check.answerAll') };
      for (const x of q.blanks) {
        const right = x === 'a' ? A0 : x === 'z' ? a.p : x === 'sym' ? a.p : Q0;
        if (val[x] !== right) return { ok: false, text: t({ a: 'check.mass', z: 'check.z', sym: 'check.sym', q: 'check.charge' }[x]) };
      }
      return { ok: true, text: t('ok.q.fill', { sym: symText(a) }) };
    }
    if (q.kind === 'build') return want(ctx, i, { p: a.p, n: a.n, e: a.e, okText: t('ok.q.build', { sym: symText(a), p: a.p, n: a.n, e: a.e }) });
    // predict
    const [pe, pq, pa] = i.answers();
    if (!pe || !pq || !pa) return { ok: false, text: t('check.pickAll') };
    const r = A.change(a, q.k, q.d);
    if (pe !== r.element) return { ok: false, text: t('check.predEl') };
    if (pq !== WAY[r.charge]) return { ok: false, text: t('check.predQ') };
    if (pa !== WAY[r.mass]) return { ok: false, text: t('check.predA') };
    const b = r.atom;
    return { ok: true, text: t('ok.q.predict', { change: changeWords(t, q), from: symText(a), to: b.p >= 1 && b.p <= 20 ? symText(b) : '?' }) };
  }
  const hintOf = (q, t) => t('hint.q.' + q.kind);

  /** A question challenge: its question is drawn when the goal is first shown (each time it opens). */
  function questionLevel(id, screen, idx, pick) {
    const L = { id, screen, q: null };
    L.goal = t => { const rand = randFor(idx); const kind = typeof pick === 'function' ? pick(rand) : pick.kind; L.q = makeQ(kind, rand, pick.o || { zMax: 20, maxQ: 2 }); return goalOf(L.q, t); };
    L.setup = (ctx, i) => setupOf(L.q, ctx, i);
    L.check = (ctx, i) => checkOf(L.q, ctx, i);
    L.hint = (t) => hintOf(L.q, t);
    return L;
  }
  const MIXED = ['element', 'ion', 'masscharge', 'fill', 'build', 'predict'];

  const LEVELS = [
    { id: 'hydrogen', screen: 'atom', setup: builds, check: (ctx, i) => want(ctx, i, { id: 'hydrogen', p: 1, n: 0, e: 1 }) },
    { id: 'helium', screen: 'atom', setup: builds, check: (ctx, i) => want(ctx, i, { id: 'helium', p: 2, n: 2, e: 2, stable: true }) },
    { id: 'count', screen: 'atom',
      // the counts are what it asks: hidden everywhere (the panel, the buckets, the shells line, the bench's label)
      setup: (ctx, i) => { i.set({ atom: { p: 3, n: 4, e: 3 }, lock: true, hide: { counts: true } }); i.ask([ctx.t('ask.p'), ctx.t('ask.n'), ctx.t('ask.e')]); },
      check: (ctx, i) => {
        const [a, b, c] = i.answers().map(num);
        if (a == null || b == null || c == null) return { ok: false, text: ctx.t('check.answer') };
        if (a !== 3) return { ok: false, text: ctx.t('check.countP') };
        if (b !== 4) return { ok: false, text: ctx.t('check.countN') };
        if (c !== 3) return { ok: false, text: ctx.t('check.countE') };
        return { ok: true, text: ctx.t('ok.count') };
      } },
    { id: 'which', screen: 'atom',
      setup: (ctx, i) => { i.set({ atom: { p: 11, n: 12, e: 11 }, lock: true, hide: { element: true, table: false } }); i.ask([{ label: ctx.t('ask.element'), element: true }]); },
      check: (ctx, i) => {
        const a = (i.answers()[0] || '').toLowerCase();
        if (!a) return { ok: false, text: ctx.t('check.whichEmpty') };
        return a === 'na' || a === ctx.t('el.11').toLowerCase() || a === 'sodium' ? { ok: true, text: ctx.t('ok.which') } : { ok: false, text: ctx.t('check.which') };
      } },
    { id: 'carbon13', screen: 'symbol', setup: builds, check: (ctx, i) => want(ctx, i, { id: 'carbon13', p: 6, n: 7, e: 6 }) },
    { id: 'fluoride', screen: 'symbol', goal: t => t('goal.fluoride', { sym: symText({ p: 9, n: 10, e: 10 }) }), setup: builds, check: (ctx, i) => want(ctx, i, { id: 'fluoride', p: 9, n: 10, e: 10 }) },
    { id: 'magnesium', screen: 'symbol', goal: t => t('goal.magnesium', { sym: symText({ p: 12, n: 12, e: 10 }), q: qWord(2) }), hint: t => t('hint.magnesium', { q: qWord(2) }), setup: builds, check: (ctx, i) => want(ctx, i, { id: 'magnesium', p: 12, n: 12, e: 10 }) },
    { id: 'stable', screen: 'atom', setup: builds, check: (ctx, i) => want(ctx, i, { id: 'stable', p: 5, n: [5, 6], e: 5, stable: true }) },
    questionLevel('qelement', 'atom', 9, { kind: 'element', o: { zMax: 20, maxQ: 2 } }),
    questionLevel('qion', 'atom', 10, { kind: 'ion' }),
    questionLevel('qmass', 'atom', 11, { kind: 'masscharge' }),
    questionLevel('qpredict', 'atom', 12, { kind: 'predict' }),
    questionLevel('qfill', 'symbol', 13, { kind: 'fill' }),
    questionLevel('qwrite', 'symbol', 14, { kind: 'fill', o: { all: true } }),
    questionLevel('qbuild', 'symbol', 15, { kind: 'build' }),
    questionLevel('qmixed', 'symbol', 16, rand => MIXED[Math.floor(rand() * MIXED.length)]),
  ];

  Lab.app({
    id: 'atom-forge',
    title: (() => { const l = (typeof BRB !== 'undefined' && BRB.user && BRB.user.lang) || 'en'; return (I18N[l] || I18N[l.split('-')[0]] || {}).title || I18N.en.title; })(),
    strings: I18N,
    about: ABOUT,
    hero,
    screens: [
      { id: 'atom', icon: '⚛️', mount: mount('atom') },
      { id: 'symbol', icon: '🔣', mount: mount('symbol') },
    ],
    levels: LEVELS,
  });
})();
