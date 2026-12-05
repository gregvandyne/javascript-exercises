// Atom Forge (labkit/activities/atom-forge): build atoms from protons, neutrons and electrons.
// Screens: Atom (three buckets, the nucleus and electron shells or a cloud, the element, net charge, mass number, stable
// or unstable, neutral atom or ion, and the periodic table) and Symbol (the same, with the symbol card: the mass number,
// atomic number and charge around the element's symbol); eight challenges. Everything the pointer does, the side panel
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
  const chargeSup = q => A.chargeText(q).replace('-', MINUS);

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

  // ------------------------------------------------------------------------------------------------ a screen
  function mount(mode) {
    return function (ctx) {
      const t = ctx.t, el = ctx.el, D = ctx.draw;
      const symbolScreen = mode === 'symbol';
      // the bench: the counts, and the order the nucleons came in (so the nucleus doesn't reshuffle)
      let p = 0, n = 0, e = 0, order = [];
      let model = 'shells';
      const show = { element: true, charge: true, mass: true, stable: true };
      const hidden = { element: false, charge: false, mass: false, table: false };
      let locked = false;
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
        const card = symbolScreen ? { x: w - cardW - 12, y: 14, w: cardW, h: cardW * 1.05 } : null;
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
        geo = layout(w, h);
        const P = colors();
        c.fillStyle = P.card; c.fillRect(0, 0, w, h);
        const d = A.describe(p, n, e);
        // the electrons: shells (rings) or a cloud
        if (model === 'shells') {
          c.save(); c.strokeStyle = P.line; c.lineWidth = 2; c.setLineDash([6, 6]);
          for (let s = 0; s < A.SHELLS.length; s++) { c.beginPath(); c.arc(geo.cx, geo.cy, geo.shellR(s), 0, Math.PI * 2); c.stroke(); }
          c.restore();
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
        // stable or unstable, under the atom
        if (show.stable && (p || n)) {
          const ok = d.stable;
          D.pill(c, geo.cx, Math.min(geo.cy + geo.R + 4, geo.buckets[0].y - geo.buckets[0].h / 2 - 20), t(ok ? 'stable' : 'unstable'), ok ? '#1F9D63' : '#C0392B');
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
        D.text(c, left ? t('bucket.left', { n: left }) : t('bucket.empty'), b.x, b.y + b.h / 2 - 12, { color: P.muted, size: 12, align: 'center' });
      }
      function drawCard(c, k, d, P) {
        D.rr(c, k.x, k.y, k.w, k.h, 14);
        c.fillStyle = P.card2; c.fill(); c.lineWidth = 3; c.strokeStyle = P.text; c.stroke();
        D.text(c, t('symbol.title'), k.x + k.w / 2, k.y + 16, { color: P.muted, size: 12, weight: 700, align: 'center' });
        if (!p) { D.text(c, '?', k.x + k.w / 2, k.y + k.h / 2 + 8, { color: P.muted, size: 40, weight: 800, align: 'center' }); return; }
        const big = Math.round(k.w * 0.34), small = Math.round(k.w * 0.13);
        const sym = hidden.element ? '?' : d.sym;
        D.text(c, sym, k.x + k.w / 2, k.y + k.h * 0.6, { color: P.text, size: big, weight: 800, align: 'center' });
        if (!hidden.mass) D.text(c, String(d.mass), k.x + k.w * 0.2, k.y + k.h * 0.3, { color: '#7B4FC9', size: small, weight: 800, align: 'center' });
        D.text(c, String(d.z), k.x + k.w * 0.2, k.y + k.h * 0.84, { color: COLOR.p, size: small, weight: 800, align: 'center' });
        if (!hidden.charge) D.text(c, chargeSup(d.charge) || '0', k.x + k.w * 0.82, k.y + k.h * 0.3, { color: COLOR.e, size: small, weight: 800, align: 'center' });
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
          row.append(dot, name, minus, out, plus); pp.appendChild(row);
          side.counts[k] = { out, minus, plus };
        });
        const er = el('div', { class: 'row' }); pp.appendChild(er);
        side.empty = ctx.button(er, t('ctl.empty'), empty); side.empty.setAttribute('data-k', 'empty');

        const pa = ctx.panel(t('panel.atom'));
        side.element = el('p', { class: 'af-out af-element' });
        side.chargeRow = el('div', { class: 'af-charge' });
        side.chargeText = el('p', { class: 'af-out' });
        side.meter = el('div', { class: 'af-meter', role: 'img' }, [el('span', { class: 'af-mid' })]);
        side.marker = el('span', { class: 'af-mark' }); side.meter.appendChild(side.marker);
        side.chargeRow.append(side.chargeText, side.meter);
        side.mass = el('p', { class: 'af-out' });
        side.kind = el('p', { class: 'meta', style: 'margin:0' });
        side.shells = el('p', { class: 'meta', style: 'margin:0' });
        pa.append(side.element, side.chargeRow, side.mass, side.kind, side.shells);

        const pm = ctx.panel(t('panel.model'));
        side.model = ctx.seg(pm, { label: t('panel.model'), value: model, items: [{ id: 'shells', text: t('model.shells') }, { id: 'cloud', text: t('model.cloud') }], change: v => { model = v; refresh(); } });

        const ps = ctx.panel(t('panel.show'));
        side.toggles = {};
        ['element', 'charge', 'mass', 'stable'].forEach(k => { side.toggles[k] = ctx.check(ps, t('show.' + k), show[k], v => { show[k] = v; refresh(); }); });

        side.tablePanel = ctx.panel(t('panel.table'));
        side.table = el('div', { class: 'af-table', role: 'list' });
        side.cells = [];
        for (let z = 1; z <= 20; z++) {
          const [r, col] = A.PLACE[z];
          const cell = el('div', { class: 'af-cell', role: 'listitem', 'data-z': String(z), style: `grid-row:${r};grid-column:${col}`, 'aria-label': t('table.here', { name: nameOf(z), z }) }, [
            el('small', { text: String(z) }), el('b', { text: A.ELEMENTS[z].sym }),
          ]);
          side.table.appendChild(cell); side.cells[z] = cell;
        }
        side.tablePanel.appendChild(side.table);
        ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('side.keys') }));
      }
      function refresh() {
        if (!side.counts) return;
        const d = A.describe(p, n, e);
        side.counts.p.out.textContent = p; side.counts.n.out.textContent = n; side.counts.e.out.textContent = e;
        KINDS.forEach(k => { const have = k === 'p' ? p : k === 'n' ? n : e; side.counts[k].minus.disabled = locked || !have; side.counts[k].plus.disabled = locked || have >= A.MAX[k]; });
        side.empty.disabled = locked;
        const hide = (on, txt) => (on ? txt : t('out.hidden'));
        side.element.hidden = !show.element;
        side.element.textContent = !p ? t('out.noElement') : hidden.element ? t('out.element', { name: '?', sym: '?' }) : t('out.element', { name: nameOf(p), sym: d.sym });
        side.chargeRow.hidden = !show.charge;
        side.chargeText.textContent = t('out.charge', { q: hide(!hidden.charge, signed(d.charge)) });
        const q = hidden.charge ? 0 : Math.max(-10, Math.min(10, d.charge));
        side.marker.style.left = `${50 + q * 5}%`; side.marker.hidden = hidden.charge;
        side.meter.setAttribute('aria-label', t('out.charge', { q: hide(!hidden.charge, signed(d.charge)) }));
        side.mass.hidden = !show.mass;
        side.mass.textContent = t('out.mass', { a: hide(!hidden.mass, d.mass) });
        side.kind.textContent = d.kind && !hidden.charge ? t('out.' + d.kind) : '';
        side.shells.textContent = e ? t('out.shells', { s: d.shells.join(', ') }) : '';
        side.tablePanel.hidden = hidden.table;
        side.cells.forEach((c, z) => { if (c) c.classList.toggle('on', z === p && !hidden.element); });
        ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.' + mode) + ' ' + t('out.count', { p, n, e }));
      }

      build();
      ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.' + mode) });
      refresh();

      return {
        stop() { ctx.stageEl.stop(); },
        atom: () => ({ p, n, e }),
        /** Sets the bench up for a challenge: the particles, what is hidden, and whether it can change. */
        set(o) {
          if (o.atom) setAtom(o.atom);
          Object.assign(hidden, o.hide || {});
          locked = !!o.lock;
          refresh();
        },
        /** Answer boxes in the side panel for a challenge: [label] -> answers() gives their text. */
        ask(fields) {
          const pnl = el('section', { class: 'panel' }, [el('h3', { text: t('ask.title') })]);
          const ins = fields.map(f => { const id = 'a-' + Math.random().toString(36).slice(2, 7); const i = el('input', { id, type: 'text', autocomplete: 'off', class: 'af-ans' }); pnl.appendChild(el('label', { for: id, class: 'af-field' }, [el('span', { text: f }), i])); return i; });
          ctx.side.insertBefore(pnl, ctx.side.children[1] || null);
          this.answers = () => ins.map(i => i.value.trim());
        },
        answers: () => [],
        debug: () => ({ mode, p, n, e, order: order.slice(), d: A.describe(p, n, e), model, show: { ...show }, hidden: { ...hidden }, locked, carrying: carry && carry.k,
          geo: geo && { cx: geo.cx, cy: geo.cy, R: geo.R, pr: geo.pr, buckets: geo.buckets.map(b => ({ k: b.k, x: b.x, y: b.y })), card: geo.card },
          electrons: geo ? electronSpots().map(s => [Math.round(s.x), Math.round(s.y)]) : [], nucleons: geo ? nucleons().map(s => [s.k, Math.round(s.x), Math.round(s.y)]) : [] }),
      };
    };
  }

  // ------------------------------------------------------------------------------------------------ challenges
  /** Checks a built atom against a target { p, n, e } (n or e may be a list of allowed values, or null for any). */
  function want(ctx, i, tg) {
    const { p, n, e } = i.atom();
    const ok = (v, w) => w == null || (Array.isArray(w) ? w.includes(v) : v === w);
    if (p !== tg.p) return { ok: false, text: ctx.t('check.protons', { n: tg.p }) };
    if (!ok(n, tg.n)) return Array.isArray(tg.n) ? { ok: false, text: ctx.t('check.unstable') } : { ok: false, text: ctx.t('check.neutrons', { n: tg.n, a: tg.p + tg.n }) };
    if (!ok(e, tg.e)) return tg.e === tg.p ? { ok: false, text: ctx.t('check.neutral') } : { ok: false, text: ctx.t('check.electrons', { n: tg.e }) };
    if (tg.stable && !Atoms.isStable(p, n)) return { ok: false, text: ctx.t('check.unstable') };
    return { ok: true, text: ctx.t('ok.' + tg.id) };
  }
  const num = s => (/^\d+$/.test(s) ? +s : null);
  const LEVELS = [
    { id: 'hydrogen', screen: 'atom', check: (ctx, i) => want(ctx, i, { id: 'hydrogen', p: 1, n: 0, e: 1 }) },
    { id: 'helium', screen: 'atom', check: (ctx, i) => want(ctx, i, { id: 'helium', p: 2, n: 2, e: 2, stable: true }) },
    { id: 'count', screen: 'atom',
      setup: (ctx, i) => { i.set({ atom: { p: 3, n: 4, e: 3 }, lock: true, hide: { element: false } }); i.ask([ctx.t('ask.p'), ctx.t('ask.n'), ctx.t('ask.e')]); },
      check: (ctx, i) => {
        const [a, b, c] = i.answers().map(num);
        if (a == null || b == null || c == null) return { ok: false, text: ctx.t('check.answer') };
        if (a !== 3) return { ok: false, text: ctx.t('check.countP') };
        if (b !== 4) return { ok: false, text: ctx.t('check.countN') };
        if (c !== 3) return { ok: false, text: ctx.t('check.countE') };
        return { ok: true, text: ctx.t('ok.count') };
      } },
    { id: 'which', screen: 'atom',
      setup: (ctx, i) => { i.set({ atom: { p: 11, n: 12, e: 11 }, lock: true, hide: { element: true, table: false } }); i.ask([ctx.t('ask.element')]); },
      check: (ctx, i) => {
        const a = (i.answers()[0] || '').toLowerCase();
        if (!a) return { ok: false, text: ctx.t('check.whichEmpty') };
        return a === 'na' || a === ctx.t('el.11').toLowerCase() || a === 'sodium' ? { ok: true, text: ctx.t('ok.which') } : { ok: false, text: ctx.t('check.which') };
      } },
    { id: 'carbon13', screen: 'symbol', check: (ctx, i) => want(ctx, i, { id: 'carbon13', p: 6, n: 7, e: 6 }) },
    { id: 'fluoride', screen: 'symbol', check: (ctx, i) => want(ctx, i, { id: 'fluoride', p: 9, n: 10, e: 10 }) },
    { id: 'magnesium', screen: 'symbol', check: (ctx, i) => want(ctx, i, { id: 'magnesium', p: 12, n: 12, e: 10 }) },
    { id: 'stable', screen: 'atom', check: (ctx, i) => want(ctx, i, { id: 'stable', p: 5, n: [5, 6], e: 5, stable: true }) },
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
