// Density Dock (labkit/activities/density-dock): mass, volume and density on Oomba's harbor pier. Floating and sinking
// here is a density test in water (no forces: those are Buoyancy Bay's).
// Screens: Pier (one or two crates of sixteen materials or your own, mass and volume sliders that keep a real material's
// density, the test tank with its water level in liters, the dock scale, a ruler, cut a crate in half, a density line
// with names to match and water's mark found, not given; units), Matched sets (four crates with the same mass, volume or
// density, a slider for the shared amount), Graph (every crate a point on a mass-volume graph, each material a line
// through zero whose steepness is its density, water's line), Layers (pour six liquids that settle by density, drop
// things in to see where each stops, salt the water to float an egg), Zoom in (the particles inside two crates) and
// Customs (lettered unknown crates and odd shapes to weigh, measure with a ruler, the tank or the overflow cup, log and
// name from the density table; fixed sets, a random set and a set code a class shares). Sixteen challenges.
// Everything the pointer does, the side panel and the keys do too. The science is labkit/models/density.js (Density
// here); the shell is labkit/core/lab.js (Lab).
/* global Lab, Density, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const M = Density;
  const T = M.TANK;
  const SOLID = Object.fromEntries(M.SOLIDS.map(s => [s.id, s]));
  const MENU = M.SOLIDS.filter(s => s.menu).map(s => s.id);
  const TABLE = M.SOLIDS.map(s => s.id).concat('water').sort((a, b) => M.RHO[a] - M.RHO[b]);
  const REFS = M.SOLIDS.filter(s => !s.menu).map(s => s.id);
  const OWN = { color: '#8E6BD1', pattern: 'checks' };
  /** The density line's ranges (kg/L). */
  const RANGES = { low: 3, mid: 5, high: 22 };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const params = (typeof BRB !== 'undefined' && BRB.params) || {};

  // ------------------------------------------------------------------------------------------------ colors
  let palAt = 0, pal = null;
  function colors() {
    const now = performance.now();
    if (pal && now - palAt < 500) return pal;
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    const card = v('--card') || '#FFFDF2';
    const n = parseInt((card.match(/^#([0-9a-f]{6})$/i) || [0, 'FFFDF2'])[1], 16);
    const dark = ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) < 128;
    pal = { card, card2: v('--card-2'), line: v('--line'), text: v('--text'), muted: v('--muted'), dark,
      sky: dark ? ['#1B2538', '#22324A'] : ['#CFEAF7', '#EAF6FB'], sea: dark ? '#123A52' : '#5FA8D3', wood: dark ? '#6B4A2E' : '#B9824F', wood2: dark ? '#4F3622' : '#8F5F36', water: 'rgba(95,184,240,0.42)', waterLine: '#2E86C1' };
    palAt = now;
    return pal;
  }

  // ------------------------------------------------------------------------------------------------ units
  /** The player's units (kept per player): mass kg or g, volume L, dm³, mL or cm³, density kg/L, g/cm³ or kg/m³. */
  const U = { m: 'kg', V: 'L', rho: 'kgL' };
  function loadUnits() { const s = Lab.store.get('dd.units', null); if (s && typeof s === 'object') Object.assign(U, s); }
  const UNIT_WORD = { kg: 'kg', g: 'g', L: 'L', dm3: 'dm³', mL: 'mL', cm3: 'cm³', kgL: 'kg/L', gcm3: 'g/cm³', kgm3: 'kg/m³' };
  const fmtM = kg => (U.m === 'g' ? Math.round(kg * 1000) + ' g' : kg.toFixed(2) + ' kg');
  const fmtV = L => (U.V === 'mL' || U.V === 'cm3' ? Math.round(L * 1000) + ' ' + UNIT_WORD[U.V] : L.toFixed(2) + ' ' + UNIT_WORD[U.V]);
  const fmtD = r => (U.rho === 'kgm3' ? Math.round(r * 1000) + ' kg/m³' : (r < 0.1 ? r.toFixed(3) : r.toFixed(2)) + ' ' + UNIT_WORD[U.rho]);

  // ------------------------------------------------------------------------------------------------ drawing
  /** A crate's or a shape's face with its material's look: wood grain, cork dots, foam bubbles, ice, brick, metal. */
  function fillLook(c, x, y, w, h, look, P) {
    const g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, Lab.draw.shade(look.color, 0.25)); g.addColorStop(1, Lab.draw.shade(look.color, -0.18));
    c.fillStyle = g; c.fill();
    c.save(); c.clip();
    const ink = 'rgba(0,0,0,0.18)';
    c.strokeStyle = ink; c.fillStyle = ink; c.lineWidth = 1.5;
    const p = look.pattern;
    if (p === 'grain') { for (let i = 1; i < 5; i++) { c.beginPath(); const yy = y + (h * i) / 5; c.moveTo(x, yy); c.bezierCurveTo(x + w * 0.3, yy - 4, x + w * 0.6, yy + 4, x + w, yy - 2); c.stroke(); } }
    else if (p === 'dots') { for (let i = 0; i < 18; i++) { c.beginPath(); c.arc(x + ((i * 37) % 97) / 97 * w, y + ((i * 53) % 89) / 89 * h, 1.6, 0, 7); c.fill(); } }
    else if (p === 'bubbles') { c.strokeStyle = 'rgba(0,0,0,0.12)'; for (let i = 0; i < 12; i++) { c.beginPath(); c.arc(x + ((i * 41) % 97) / 97 * w, y + ((i * 29) % 89) / 89 * h, Math.max(2, w * 0.06), 0, 7); c.stroke(); } }
    else if (p === 'ice' || p === 'glass') { c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + w * 0.15, y + h * 0.75); c.lineTo(x + w * 0.45, y + h * 0.2); c.stroke(); }
    else if (p === 'brick') { for (let r = 0; r < 4; r++) { const yy = y + (h * r) / 4; c.beginPath(); c.moveTo(x, yy); c.lineTo(x + w, yy); c.stroke(); for (let k = 0; k < 3; k++) { const xx = x + w * ((k + (r % 2 ? 0.5 : 0)) / 3); c.beginPath(); c.moveTo(xx, yy); c.lineTo(xx, yy + h / 4); c.stroke(); } } }
    else if (p === 'metal') { const s = c.createLinearGradient(x, y, x + w, y); s.addColorStop(0, 'rgba(255,255,255,0)'); s.addColorStop(0.45, 'rgba(255,255,255,0.45)'); s.addColorStop(0.6, 'rgba(255,255,255,0)'); c.fillStyle = s; c.fillRect(x, y, w, h); }
    else if (p === 'stripes') { for (let i = -h; i < w; i += 9) { c.beginPath(); c.moveTo(x + i, y + h); c.lineTo(x + i + h, y); c.stroke(); } }
    else if (p === 'checks') { for (let i = 0; i < w; i += 8) for (let j = 0; j < h; j += 8) if (((i + j) / 8) % 2 === 0) c.fillRect(x + i, y + j, 4, 4); }
    else if (p === 'rings') { c.strokeStyle = 'rgba(0,0,0,0.22)'; for (let i = 1; i < 4; i++) { c.beginPath(); c.arc(x + w / 2, y + h / 2, (Math.min(w, h) * i) / 8, 0, 7); c.stroke(); } }
    c.restore();
  }
  /** An odd shape's outline inside its box. */
  function shapePath(c, shape, x, y, w, h) {
    c.beginPath();
    if (shape === 'anchor') {
      const cx = x + w / 2;
      c.moveTo(cx - w * 0.08, y + h * 0.12); c.lineTo(cx + w * 0.08, y + h * 0.12); c.lineTo(cx + w * 0.08, y + h * 0.7);
      c.quadraticCurveTo(cx + w * 0.38, y + h * 0.66, cx + w * 0.42, y + h * 0.42); c.lineTo(cx + w * 0.5, y + h * 0.5);
      c.quadraticCurveTo(cx + w * 0.4, y + h, cx, y + h); c.quadraticCurveTo(cx - w * 0.4, y + h, cx - w * 0.5, y + h * 0.5);
      c.lineTo(cx - w * 0.42, y + h * 0.42); c.quadraticCurveTo(cx - w * 0.38, y + h * 0.66, cx - w * 0.08, y + h * 0.7); c.closePath();
    } else if (shape === 'fish') {
      c.moveTo(x, y + h * 0.5); c.quadraticCurveTo(x + w * 0.35, y + h * 0.1, x + w * 0.72, y + h * 0.45);
      c.lineTo(x + w, y + h * 0.2); c.lineTo(x + w * 0.92, y + h * 0.55); c.lineTo(x + w, y + h * 0.85); c.lineTo(x + w * 0.72, y + h * 0.6);
      c.quadraticCurveTo(x + w * 0.35, y + h * 0.95, x, y + h * 0.5); c.closePath();
    } else {
      const pts = [[0.1, 0.35], [0.35, 0.08], [0.7, 0.12], [0.95, 0.4], [0.88, 0.85], [0.5, 1], [0.12, 0.88]];
      c.moveTo(x + pts[0][0] * w, y + pts[0][1] * h);
      for (let i = 1; i <= pts.length; i++) { const a = pts[i % pts.length], b = pts[(i + 1) % pts.length]; c.quadraticCurveTo(x + a[0] * w, y + a[1] * h, x + (a[0] + b[0]) / 2 * w, y + (a[1] + b[1]) / 2 * h); }
      c.closePath();
    }
  }

  // ------------------------------------------------------------------------------------------------ the hero
  function hero(c, w, h, time) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#2B5F8A'); g.addColorStop(0.55, '#5FA8D3'); g.addColorStop(1, '#1F6E99');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const sea = h * 0.62;
    c.fillStyle = '#1C5C82'; c.fillRect(0, sea, w, h - sea);
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 2;
    for (let r = 0; r < 3; r++) { c.beginPath(); for (let x = 0; x <= w; x += 8) c.lineTo(x, sea + 14 + r * 22 + Math.sin(x / 30 + time * 1.4 + r) * 3); c.stroke(); }
    // the pier and the test tank: a light crate floating, a dense one on the floor
    const cx = w > 560 ? w * 0.7 : w * 0.5, k = Math.min(w / 24, h / 8.5);
    c.fillStyle = '#8F5F36'; c.fillRect(cx - 9 * k, sea - 0.6 * k, 18 * k, 0.9 * k);
    for (let i = 0; i < 5; i++) c.fillRect(cx - 8 * k + i * 4 * k, sea, 0.6 * k, 3 * k);
    const tx = cx - 3 * k, tw = 6 * k, th = 5 * k, floor = sea - 0.6 * k;
    c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(tx, floor - th, tw, th);
    const lvl = floor - th * 0.55 + (Lab.reduce ? 0 : Math.sin(time * 1.2) * 1.5);
    const bob = Lab.reduce ? 0 : Math.sin(time * 1.6) * 2;
    const draw1 = (x, y, s, look) => { Lab.draw.rr(c, x, y, s, s, 4); fillLook(c, x, y, s, s, look); c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1.5; c.stroke(); };
    draw1(tx + 0.6 * k, lvl - 0.8 * k + bob, 1.8 * k, { color: '#E8C27A', pattern: 'grain' });
    draw1(tx + 3.4 * k, floor - 1.6 * k, 1.6 * k, { color: '#C9CED6', pattern: 'metal' });
    c.fillStyle = 'rgba(95,184,240,0.5)'; c.fillRect(tx, lvl, tw, floor - lvl);
    c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 3; c.strokeRect(tx, floor - th, tw, th);
    const shade = c.createLinearGradient(0, h * 0.5, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.35)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
  }

  // ------------------------------------------------------------------------------------------------ answers
  /** Answer boxes for a challenge, in a panel under the goal. A field: { key, label, num: true } (a box; its value is
   *  taken when it is left or Enter is pressed, never while still typing), { key, label, choices: [{ id, text }] } or
   *  { key, label, select: [{ id, text }] }. -> get(key): the number (or null), the chosen id or ''. */
  function asker(ctx) {
    const vals = {};
    let pnl = null;
    function ask(fields) {
      pnl = ctx.el('section', { class: 'panel dd-ask' }, [ctx.el('h3', { text: ctx.t('ask.title') })]);
      fields.forEach(f => {
        vals[f.key] = f.num ? null : '';
        if (f.choices) {
          const wrap = ctx.el('div', { class: 'dd-field', role: 'group', 'aria-label': f.label, 'data-ask': f.key }, [ctx.el('span', { text: f.label })]);
          pnl.appendChild(wrap);
          ctx.seg(wrap, { label: f.label, value: null, items: f.choices, change: id => { vals[f.key] = id; } });
        } else if (f.select) {
          const id = 'q-' + Math.random().toString(36).slice(2, 7);
          const s = ctx.el('select', { id, class: 'dd-select', 'data-ask': f.key }, [ctx.el('option', { value: '', text: ctx.t('ask.pick') }), ...f.select.map(o => ctx.el('option', { value: o.id, text: o.text }))]);
          s.addEventListener('change', () => { vals[f.key] = s.value; });
          pnl.appendChild(ctx.el('label', { for: id, class: 'dd-field' }, [ctx.el('span', { text: f.label }), s]));
        } else {
          const id = 'q-' + Math.random().toString(36).slice(2, 7);
          const i = ctx.el('input', { id, type: 'text', inputmode: 'decimal', autocomplete: 'off', spellcheck: 'false', class: 'dd-ans', 'data-ask': f.key });
          const take = () => { vals[f.key] = M.parseNum(i.value); };
          i.addEventListener('change', take);
          i.addEventListener('keydown', e => { if (e.key === 'Enter') take(); });
          pnl.appendChild(ctx.el('label', { for: id, class: 'dd-field' }, [ctx.el('span', { text: f.label }), i]));
        }
      });
      ctx.side.insertBefore(pnl, ctx.side.children[1] || null);
    }
    return { ask, get: k => vals[k], all: () => ({ ...vals }) };
  }

  /** The units panel: mass, volume and density, kept per player; and the equal units said in words. */
  function unitsPanel(ctx, onChange) {
    const t = ctx.t;
    const pu = ctx.panel(t('panel.units'));
    const segs = [
      ['m', [['kg', 'kg'], ['g', 'g']]],
      ['V', [['L', 'L'], ['dm3', 'dm³'], ['mL', 'mL'], ['cm3', 'cm³']]],
      ['rho', [['kgL', 'kg/L'], ['gcm3', 'g/cm³'], ['kgm3', 'kg/m³']]],
    ];
    segs.forEach(([k, items]) => {
      pu.appendChild(ctx.el('p', { class: 'meta', style: 'margin:0', text: t('units.' + k) }));
      const s = ctx.seg(pu, { label: t('units.' + k), value: U[k], items: items.map(([id, text]) => ({ id, text })), change: v => { U[k] = v; Lab.store.set('dd.units', { ...U }); onChange(); } });
      s.kind = k;
    });
    pu.appendChild(ctx.el('p', { class: 'meta', style: 'margin:0', text: t('units.same') }));
    return pu;
  }

  // ------------------------------------------------------------------------------------------------ the bench
  /**
   * The pier's bench, shared by Pier, Matched sets and Customs: crates on the dock's shelves, the test tank with its
   * water level, the dock scale, a ruler, the overflow spout and cup (Customs) and the density line (opt.line).
   * A crate: { id, mat (a material id, 'own', or null: unknown), m (kg), V (L), dims ({ l, w, h } cm, or null for a cube),
   * shape ('box' or an odd shape), look ({ color, pattern }), where ('dock' | 'tank' | 'scale'), slot, x (its middle in
   * the tank, dm from the left wall), hy (its bottom, dm off the floor, for one that stays where it is put), under }.
   * opt: { slots, line, labels ('mass' | 'letter'), cup, changed() }.
   */
  function bench(ctx, opt) {
    const t = ctx.t, D = ctx.draw;
    let crates = [], sel = 0, carry = null, geo = null, time = 0;
    let W = T.water, spilled = 0, spout = false, ruler = false, range = 'low', rangePinned = false;
    let found = !!Lab.store.get('dd.water', false);
    const hide = { mass: false, volume: false, density: false, water: false, names: false };
    const measured = { weighed: {}, sunk: {}, ruled: {} };
    const shown = {};          // eased bottoms (dm) of the crates in the tank, and the water level
    let shownLevel = null;
    const rho = c => M.density(c.m, c.V);
    const foot = c => { if (c.dims) return { l: c.dims.l / 10, w: c.dims.w / 10, h: c.dims.h / 10 }; const s = M.cubeSide(c.V) / 10; return { l: s, w: s, h: s }; };
    const lookOf = c => c.look || (c.mat === 'own' ? OWN : SOLID[c.mat] || M.OBJECTS.find(o => o.id === c.mat) || OWN);
    const nameOf = c => (c.mat && c.mat !== 'own' && !hide.names ? t('mat.' + c.mat) : c.mat === 'own' ? t('mat.own') : '');

    // ---------------------------------------------------------------------------------- where everything is
    function solve() {
      const inTank = crates.filter(c => c.where === 'tank');
      const sub = inTank.reduce((s, c) => s + M.pushedAside(c), 0);
      const level = W + sub, lh = level / T.area, pos = {};
      inTank.forEach(c => {
        const s = M.floats(rho(c), M.WATER), f = foot(c);
        let y;
        if (c.under && s === 'floats') y = Math.max(0, lh - f.h - 0.04);
        else if (s === 'sinks') y = 0;
        else if (s === 'floats') y = lh - c.m / (f.l * f.w);
        else y = clamp(c.hy == null ? (lh - f.h) / 2 : c.hy, 0, Math.max(0, lh - f.h));
        pos[c.id] = { y, state: c.under && s === 'floats' ? 'under' : s, sub: M.pushedAside(c), full: M.pushedAside(c) >= c.V - 1e-9 && y + f.h <= lh + 1e-9 };
      });
      return { level, lh, sub, pos };
    }
    /** The overflow spout pours what rises above it into the cup (Customs). */
    function settle() {
      if (!spout) return;
      const r = M.pour(W, solve().sub, T.spout);
      W = r.water; spilled += r.spilled;
    }
    /** Crates in the tank side by side, not on top of each other (squeezed together when they can't all fit). */
    function spread() {
      const inTank = crates.filter(c => c.where === 'tank').sort((a, b) => a.x - b.x);
      const total = inTank.reduce((s, c) => s + foot(c).l, 0);
      if (total > T.w) { let at = 0; const squeeze = T.w / total; inTank.forEach(c => { const l = foot(c).l * squeeze; c.x = at + l / 2; at += l; }); return; }
      let edge = 0;
      inTank.forEach(c => { const l = foot(c).l; c.x = Math.max(c.x, edge + l / 2); edge = c.x + l / 2; });
      edge = T.w;
      for (let i = inTank.length - 1; i >= 0; i--) { const c = inTank[i], l = foot(c).l; c.x = Math.min(c.x, edge - l / 2); edge = c.x - l / 2; }
    }
    function freeSlot() { for (let s = 0; s < opt.slots; s++) if (!crates.some(c => c.slot === s)) return s; return 0; }

    /** Puts a crate somewhere: 'tank' (at x, dm), 'scale' or 'dock'. Says what happened. */
    function place(id, where, x, hy) {
      const c = crates.find(k => k.id === id);
      if (!c) return;
      const before = solve().level;
      if (where === 'scale') crates.forEach(k => { if (k !== c && k.where === 'scale') k.where = 'dock'; });
      if (where === 'tank') {
        const f = foot(c);
        c.x = x == null ? (c.where === 'tank' ? c.x : T.w / 2) : clamp(x, f.l / 2, T.w - f.l / 2);
        if (hy != null) c.hy = hy;
        if (c.where !== 'tank') { c.where = 'tank'; spread(); }
        else spread();
      } else { c.where = where; c.under = false; }
      sel = crates.indexOf(c);
      settle();
      const s = solve(), after = s.level;
      ctx.sfx('click');
      let msg;
      if (where === 'tank') {
        const st = s.pos[c.id].state;
        msg = t('say.tank.' + st, { id: c.id }) + ' ' + (Math.abs(after - before) > 1e-6 ? t('say.rose', { from: fmtV(before), to: fmtV(after) }) : t('say.level', { v: fmtV(after) }));
        if (spout && spilled) msg += ' ' + t('say.cup', { v: fmtV(spilled) });
      } else if (where === 'scale') msg = t('say.scale', { id: c.id, m: fmtM(c.m) });
      else msg = t('say.dock', { id: c.id }) + (Math.abs(after - before) > 1e-6 ? ' ' + t('say.fell', { v: fmtV(after) }) : '');
      ctx.announce(msg);
      changed();
    }
    function changed() {
      const s = solve();
      crates.forEach(c => {
        if (c.where === 'scale') measured.weighed[c.id] = true;
        if (c.where === 'tank' && s.pos[c.id].full) measured.sunk[c.id] = true;
        if (ruler && c.shape === 'box' && crates[sel] === c) measured.ruled[c.id] = true;
      });
      // water's density, found: your own crate staying where it is put in the tank
      if (!found && crates.some(c => c.mat === 'own' && c.where === 'tank' && s.pos[c.id].state === 'hangs')) {
        found = true; Lab.store.set('dd.water', true); if (!hide.water) ctx.toast(t('found.water'));
      }
      if (!rangePinned) { const top = Math.max(0, ...crates.map(rho)); range = top > 5 ? 'high' : top > 3 ? 'mid' : 'low'; }
      if (opt.changed) opt.changed();
      if (ctx.stageEl) ctx.stageEl.canvas.setAttribute('aria-label', t('bench.label') + ' ' + describe());
    }

    // ---------------------------------------------------------------------------------- layout
    let goalEl = null, goalAt = 0, goalPad = 0;
    function topPad() {
      const now = performance.now();
      if (now - goalAt > 400) {
        goalAt = now; goalEl = goalEl || (ctx.side.parentElement && ctx.side.parentElement.querySelector('.stage .goal'));
        goalPad = goalEl && ctx.stageEl ? Math.max(0, goalEl.getBoundingClientRect().bottom - ctx.stageEl.canvas.getBoundingClientRect().top) : 0;
      }
      return goalPad + 8;
    }
    function layout(w, h) {
      const top = topPad(), lineH = opt.line ? 60 : 0;
      const slotW = 2.5, cupW = opt.cup ? 2 : 0, rig = T.w + 0.4 + 0.4 + cupW + 2.8;
      const sceneTop = top + lineH, avail = h - sceneTop - 4;
      // wide: the dock's two shelves, then the tank, the cup and the scale in one row; tall (a phone): the tank and the scale
      // on the upper deck and the dock's crates on a lower one, whichever gives the bigger crates
      const cols = Math.ceil(opt.slots / 2), acrossWide = 0.3 + cols * slotW + 0.5 + rig + 0.4;
      const kWide = Math.min((w - 12) / acrossWide, avail / 8.3, 80);
      const rows = opt.slots <= 4 ? 1 : 2, perRow = Math.ceil(opt.slots / rows), acrossTall = Math.max(0.6 + rig, perRow * slotW + 0.6);
      const kTall = Math.min((w - 12) / acrossTall, avail / (7.1 + 2.8 * rows + 0.8), 80);
      const tall = kTall > kWide * 1.15;
      const k = Math.max(6, tall ? kTall : kWide), across = tall ? acrossTall : acrossWide;
      const x0 = (w - across * k) / 2;
      const deck = tall ? sceneTop + 7.1 * k : sceneTop + avail - 0.75 * k;
      const rigX = tall ? x0 + ((across - rig) / 2) * k : x0 + (0.3 + cols * slotW + 0.5) * k;
      const tank = { x: rigX + 0.2 * k, floor: deck - 0.3 * k, w: T.w * k, h: T.h * k };
      tank.top = tank.floor - tank.h;
      const cup = opt.cup ? { x: tank.x + tank.w + 0.6 * k, w: 1.5 * k, h: 1.7 * k, floor: deck } : null;
      const scale = { x: tank.x + tank.w + 0.6 * k + cupW * k, w: 2.6 * k, top: deck - 0.8 * k };
      const slots = [], planks = [{ x: 0, y: deck, w }];
      if (tall) {
        const sx = x0 + ((across - perRow * slotW) / 2) * k;
        for (let r = 0; r < rows; r++) planks.push({ x: 0, y: deck + 2.8 * k * (r + 1), w, dock: r === rows - 1 });
        for (let s = 0; s < opt.slots; s++) slots.push({ cx: sx + ((s % perRow) + 0.5) * slotW * k, floor: deck + 2.8 * k * (Math.floor(s / perRow) + 1), row: Math.floor(s / perRow) });
      } else {
        for (let s = 0; s < opt.slots; s++) slots.push({ cx: x0 + (0.3 + (Math.floor(s / 2) + 0.5) * slotW) * k, floor: s % 2 ? deck - 3 * k : deck, row: s % 2 });
      }
      const sea = planks[planks.length - 1].y + 0.3 * k;
      return { w, h, k, x0, top, lineH, lineY: top, deck, tank, cup, scale, slots, sceneTop, across, tall, planks, sea, cols };
    }
    /** A crate's rectangle on the stage (px). */
    function rect(c) {
      const f = foot(c), k = geo.k, w = f.l * k, h = f.h * k;
      if (carry && carry.id === c.id) return { x: carry.x - w / 2, y: carry.y - h / 2, w, h };
      if (c.where === 'tank') { const y = shown[c.id] != null ? shown[c.id] : 0; return { x: geo.tank.x + c.x * k - w / 2, y: geo.tank.floor - (y + f.h) * k, w, h }; }
      if (c.where === 'scale') return { x: geo.scale.x + geo.scale.w / 2 - w / 2, y: geo.scale.top - h, w, h };
      const s = geo.slots[c.slot] || geo.slots[0];
      return { x: s.cx - w / 2, y: s.floor - h, w, h };
    }

    // ---------------------------------------------------------------------------------- drawing
    function draw(c, w, h, dt) {
      time += dt;
      if (w < 120 || h < 120) return;
      geo = layout(w, h);
      const P = colors(), k = geo.k, s = solve();
      // ease the crates in the tank and the water toward where they settle
      const ease = ctx.reduce ? 1 : Math.min(1, dt * 5);
      crates.forEach(cr => { if (cr.where === 'tank') { const y = s.pos[cr.id].y; shown[cr.id] = shown[cr.id] == null ? (ctx.reduce ? y : s.lh + 0.4) : shown[cr.id] + (y - shown[cr.id]) * ease; } else delete shown[cr.id]; });
      shownLevel = shownLevel == null ? s.lh : shownLevel + (s.lh - shownLevel) * ease;
      // sky, sea and the pier
      const sky = c.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, P.sky[0]); sky.addColorStop(1, P.sky[1]);
      c.fillStyle = sky; c.fillRect(0, 0, w, h);
      c.fillStyle = P.sea; c.fillRect(0, geo.sea, w, h);
      c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1.5;
      c.beginPath(); for (let x = 0; x <= w; x += 8) c.lineTo(x, geo.sea + 0.25 * k + Math.sin(x / 26 + (ctx.reduce ? 0 : time * 1.3)) * 2); c.stroke();
      geo.planks.forEach(pl => {
        c.fillStyle = P.wood2; for (let x = geo.x0; x < w; x += 4 * k) c.fillRect(x, pl.y + 0.3 * k, 0.35 * k, h);
        c.fillStyle = P.wood; c.fillRect(pl.x, pl.y, pl.w, 0.3 * k);
      });
      if (opt.line) drawLine(c, P);
      // the shelf for the dock's upper row (wide), and the dock's name
      const lab = { size: Math.max(10, Math.min(12, k * 0.32)) };
      if (!geo.tall) {
        const sx = geo.x0 + 0.1 * k, sw = (geo.cols * 2.5 + 0.4) * k, sy = geo.deck - 3 * k;
        c.fillStyle = P.wood; c.fillRect(sx, sy, sw, 0.22 * k);
        c.fillStyle = P.wood2; c.fillRect(sx + 0.1 * k, sy, 0.18 * k, 3 * k); c.fillRect(sx + sw - 0.28 * k, sy, 0.18 * k, 3 * k);
        D.pill(c, sx + sw / 2, geo.deck + 0.3 * k + 11, t('bench.dock'), null, lab);
      } else D.pill(c, w / 2, geo.sea + 11, t('bench.dock'), null, lab);
      // the dock scale
      drawScale(c, P);
      // the tank's back, the crates in it, then the water over them and the front glass and marks
      const tk = geo.tank;
      c.fillStyle = P.dark ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.55)'; c.fillRect(tk.x, tk.top, tk.w, tk.h);
      crates.forEach((cr, i) => { if (cr.where === 'tank' && !(carry && carry.id === cr.id)) drawCrate(c, cr, i, P); });
      const wl = tk.floor - shownLevel * k;
      c.fillStyle = P.water; c.fillRect(tk.x, wl, tk.w, tk.floor - wl);
      c.strokeStyle = P.waterLine; c.lineWidth = 2; c.beginPath(); c.moveTo(tk.x, wl); c.lineTo(tk.x + tk.w, wl); c.stroke();
      c.strokeStyle = P.dark ? '#9FB7C9' : '#3C5A70'; c.lineWidth = 0.2 * k; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(tk.x - 0.1 * k, tk.top); c.lineTo(tk.x - 0.1 * k, tk.floor + 0.1 * k); c.lineTo(tk.x + tk.w + 0.1 * k, tk.floor + 0.1 * k); c.lineTo(tk.x + tk.w + 0.1 * k, tk.top); c.stroke();
      drawMarks(c, P, s);
      if (geo.cup) drawCup(c, P);
      // the crates on the dock and the shelf, then the one being carried
      crates.forEach((cr, i) => { if (cr.where === 'dock' && !(carry && carry.id === cr.id)) drawCrate(c, cr, i, P); });
      crates.forEach((cr, i) => { if (cr.where === 'scale' && !(carry && carry.id === cr.id)) drawCrate(c, cr, i, P); });
      if (carry) { const i = crates.findIndex(cr => cr.id === carry.id); if (i >= 0) drawCrate(c, crates[i], i, P); }
    }
    function drawCrate(c, cr, i, P) {
      const r = rect(cr), look = lookOf(cr);
      if (cr.shape && cr.shape !== 'box') shapePath(c, cr.shape, r.x, r.y, r.w, r.h);
      else D.rr(c, r.x, r.y, r.w, r.h, Math.min(5, r.w * 0.12));
      fillLook(c, r.x, r.y, r.w, r.h, look, P);
      c.lineWidth = 2; c.strokeStyle = 'rgba(0,0,0,0.55)'; c.stroke();
      if (cr.shape === 'box' || !cr.shape) { c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(r.x + 3, r.y + 4); c.lineTo(r.x + r.w - 3, r.y + 4); c.stroke(); }
      if (i === sel) { c.save(); c.setLineDash([5, 4]); c.strokeStyle = P.text; c.lineWidth = 2; c.strokeRect(r.x - 4, r.y - 4, r.w + 8, r.h + 8); c.restore(); }
      // its letter, and (on the pier) its mass
      const lab = opt.labels === 'mass' && !hide.mass ? cr.id + ' · ' + fmtM(cr.m) : cr.id;
      D.pill(c, r.x + r.w / 2, r.y - 12, lab, look.color === '#F2F2EC' ? '#999' : look.color, { size: Math.max(10, Math.min(13, geo.k * 0.3)) });
      if (ruler && i === sel && !carry) drawRuler(c, cr, r, P);
    }
    function drawRuler(c, cr, r, P) {
      const sz = Math.max(10, Math.min(12, geo.k * 0.28));
      if (cr.shape && cr.shape !== 'box') { D.pill(c, r.x + r.w / 2, r.y + r.h + 14, t('ruler.odd'), '#C99A00', { size: sz }); return; }
      const f = foot(cr), y = r.y + r.h + 6;
      c.fillStyle = '#FFD23F'; c.fillRect(r.x, y, r.w, 8); c.fillRect(r.x - 14, r.y, 8, r.h);
      c.fillStyle = '#141414';
      const cm = geo.k / 10;
      for (let i = 0; i <= f.l * 10 + 1e-6; i++) if (cm >= 3 || i % 5 === 0) c.fillRect(r.x + i * cm, y, 1, i % 5 ? 3 : 6);
      D.pill(c, r.x + r.w / 2, y + 18, t('ruler.cm', { n: (f.l * 10).toFixed(1).replace(/\.0$/, '') }), '#C99A00', { size: sz });
      D.pill(c, r.x - 10, r.y - 26 + 0, t('ruler.cm', { n: (f.h * 10).toFixed(1).replace(/\.0$/, '') }) + ' ↕', '#C99A00', { size: sz });
      D.pill(c, r.x + r.w + 4 + 30, r.y + r.h / 2, t('ruler.deep', { n: (f.w * 10).toFixed(1).replace(/\.0$/, '') }), '#C99A00', { size: sz });
    }
    function drawScale(c, P) {
      const s = geo.scale, k = geo.k;
      c.fillStyle = P.dark ? '#3A3A36' : '#5B584F';
      D.rr(c, s.x, s.top, s.w, geo.deck - s.top, 6); c.fill();
      c.fillStyle = P.dark ? '#77756B' : '#B8B3A1'; c.fillRect(s.x - 0.1 * k, s.top - 0.12 * k, s.w + 0.2 * k, 0.16 * k);
      const on = crates.find(cr => cr.where === 'scale' && !(carry && carry.id === cr.id));
      const sw = s.w * 0.86, sh = Math.min(0.5 * k, 26);
      D.rr(c, s.x + (s.w - sw) / 2, s.top + 0.18 * k, sw, sh, 4); c.fillStyle = '#0E2A1E'; c.fill();
      D.text(c, on ? fmtM(on.m) : fmtM(0), s.x + s.w / 2, s.top + 0.18 * k + sh / 2, { size: Math.max(10, Math.min(16, sh * 0.62)), color: '#7CFFB2', align: 'center', weight: 800 });
      D.pill(c, s.x + s.w / 2, geo.deck + 0.3 * k + 11, t('bench.scale'), null, { size: Math.max(10, Math.min(12, k * 0.32)) });
    }
    function drawMarks(c, P, s) {
      const tk = geo.tank, k = geo.k, size = Math.max(9, Math.min(12, k * 0.28));
      for (let L = 0; L <= T.h * T.area; L += 5) {
        const y = tk.floor - (L / T.area) * k, big = L % 10 === 0;
        c.fillStyle = P.text; c.fillRect(tk.x + 2, y - 0.5, big ? 12 : 6, 1);
        if (big && k * 10 / T.area > 9) D.text(c, String(L), tk.x + 16, y, { size: size - 1, color: P.muted });
      }
      D.text(c, UNIT_WORD[U.V === 'dm3' ? 'dm3' : 'L'], tk.x + 4, tk.top + 10, { size: size - 1, color: P.muted });
      const y = tk.floor - shownLevel * k;
      c.save(); c.font = '700 ' + size + 'px ' + Lab.FONT; const pw = c.measureText(fmtV(s.level)).width + 16; c.restore();
      D.pill(c, tk.x + tk.w - pw / 2 - 4, y - 14, fmtV(s.level), P.waterLine, { size });
      if (spout) {
        const sy = tk.floor - (T.spout / T.area) * k;
        c.fillStyle = '#3C5A70'; c.fillRect(tk.x + tk.w, sy - 0.12 * k, 0.6 * k, 0.24 * k);
      }
    }
    function drawCup(c, P) {
      const cp = geo.cup, k = geo.k, top = cp.floor - cp.h;
      const fillH = Math.min(cp.h - 4, (spilled / 12) * cp.h);
      c.fillStyle = P.water; c.fillRect(cp.x + 2, cp.floor - fillH, cp.w - 4, fillH);
      if (spout) { c.strokeStyle = P.waterLine; c.lineWidth = 2; c.setLineDash([3, 4]); c.beginPath(); const sy = geo.tank.floor - (T.spout / T.area) * k; c.moveTo(cp.x + cp.w * 0.3, sy); c.lineTo(cp.x + cp.w * 0.3, top); c.stroke(); c.setLineDash([]); }
      c.strokeStyle = P.text; c.lineWidth = 2; c.beginPath(); c.moveTo(cp.x, top); c.lineTo(cp.x, cp.floor); c.lineTo(cp.x + cp.w, cp.floor); c.lineTo(cp.x + cp.w, top); c.stroke();
      D.pill(c, cp.x + cp.w / 2, top - 12, fmtV(spilled), P.waterLine, { size: Math.max(10, Math.min(12, k * 0.3)) });
      D.pill(c, cp.x + cp.w / 2, geo.deck + 0.3 * k + 11, t('bench.cup'), null, { size: Math.max(10, Math.min(12, k * 0.32)) });
    }
    function drawLine(c, P) {
      const x1 = 26, x2 = geo.w - 26, y = geo.lineY + 26, R = RANGES[range];
      const X = r => x1 + (Math.min(r, R) / R) * (x2 - x1);
      c.fillStyle = P.card; c.globalAlpha = 0.85; D.rr(c, 8, geo.lineY - 2, geo.w - 16, geo.lineH - 4, 10); c.fill(); c.globalAlpha = 1;
      c.strokeStyle = P.text; c.lineWidth = 2; c.beginPath(); c.moveTo(x1, y); c.lineTo(x2, y); c.stroke();
      const step = R === 22 ? 2 : 0.5, sz = 11;
      for (let v = 0; v <= R + 1e-9; v += step) { c.fillRect(X(v) - 0.5, y - 4, 1, 8); if (R !== 22 || v % 4 === 0) D.text(c, String(+M.toUnit('rho', v, U.rho).toFixed(2)) + (v ? '' : ' ' + UNIT_WORD[U.rho]), X(v) - (v ? 0 : 3), y + 23, { size: sz - 2, color: v ? P.muted : P.text, align: v ? 'center' : 'left' }); }
      // names to match, and water's mark once it is found
      REFS.filter(id => (R === 22 ? M.RHO[id] > 2 : M.RHO[id] <= R)).forEach(id => {
        c.fillStyle = P.muted; c.fillRect(X(M.RHO[id]) - 0.5, y - 9, 1, 9);
        D.text(c, t('mat.' + id), X(M.RHO[id]), y - 15, { size: sz - 1, color: P.muted, align: 'center' });
      });
      if (found && !hide.water) { const wx = X(1); c.fillStyle = P.waterLine; c.beginPath(); c.moveTo(wx, y - 6); c.lineTo(wx + 5, y); c.lineTo(wx, y + 6); c.lineTo(wx - 5, y); c.fill(); if (R !== 22) D.text(c, t('line.water'), wx, y - 15, { size: sz - 1, color: P.waterLine, align: 'center' }); }
      // each crate's marker; crates close together share one label ("B D")
      if (!hide.density) {
        const ms = crates.map(cr => ({ x: X(rho(cr)), cr })).sort((a, b) => a.x - b.x), groups = [];
        ms.forEach(m => { const g = groups[groups.length - 1]; if (g && m.x - g[g.length - 1].x < 16) g.push(m); else groups.push([m]); });
        groups.forEach(g => {
          g.forEach(m => {
            c.fillStyle = lookOf(m.cr).color; c.strokeStyle = P.text; c.lineWidth = 1.5;
            c.beginPath(); c.moveTo(m.x, y + 1); c.lineTo(m.x - 7, y + 13); c.lineTo(m.x + 7, y + 13); c.closePath(); c.fill(); c.stroke();
          });
          const last = g[g.length - 1];
          D.text(c, g.map(m => m.cr.id).join(' ') + (rho(last.cr) > R ? ' →' : ''), last.x + 9, y + 11, { size: sz, color: P.text });
        });
      }
    }

    // ---------------------------------------------------------------------------------- the pointer and keys
    let downAt = null;
    function hit(x, y) {
      for (let i = crates.length - 1; i >= 0; i--) { const r = rect(crates[i]), pad = Math.max(0, (22 - Math.min(r.w, r.h)) / 2); if (x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad) return crates[i]; }
      return null;
    }
    function down(x, y) {
      if (!geo || opt.locked) return;
      const c = hit(x, y);
      if (!c) return;
      sel = crates.indexOf(c); downAt = { x, y, id: c.id };
      if (opt.fixed) { changed(); return; }
      carry = { id: c.id, x, y };
    }
    function move(x, y) { if (carry) { carry.x = x; carry.y = y; } }
    function up(x, y) {
      if (!carry) { if (downAt) { downAt = null; changed(); } return; }
      const c = crates.find(k => k.id === carry.id), moved = downAt && Math.hypot(x - downAt.x, y - downAt.y) > 6;
      const r = rect(c);
      carry = null; downAt = null;
      if (!moved) { changed(); return; }
      const tk = geo.tank, sc = geo.scale, k = geo.k;
      if (x >= tk.x - 0.4 * k && x <= tk.x + tk.w + 0.4 * k && y >= tk.top - 2.5 * k && y <= tk.floor + 0.3 * k) place(c.id, 'tank', (x - tk.x) / k, (tk.floor - (r.y + r.h)) / k);
      else if (x >= sc.x - 0.4 * k && x <= sc.x + sc.w + 0.4 * k && y >= sc.top - 3.5 * k && y <= geo.deck + 0.3 * k) place(c.id, 'scale');
      else place(c.id, 'dock');
    }
    function key(e) {
      const c = crates[sel];
      if (/^[1-9]$/.test(e.key) && crates[+e.key - 1]) { e.preventDefault(); select(+e.key - 1); return; }
      if (opt.key && opt.key(e)) return;
      if (!c || opt.locked) return;
      const k = e.key.toLowerCase();
      if (opt.fixed) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); place(c.id, c.where === 'dock' ? 'tank' : c.where === 'tank' ? 'scale' : 'dock'); }
      else if (k === 't') { e.preventDefault(); place(c.id, 'tank'); }
      else if (k === 's') { e.preventDefault(); place(c.id, 'scale'); }
      else if (k === 'd') { e.preventDefault(); place(c.id, 'dock'); }
      else if (k === 'h') { e.preventDefault(); holdUnder(!c.under); }
      else if (k === 'r') { e.preventDefault(); setRuler(!ruler); }
      else if (c.where === 'tank' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); c.x += e.key === 'ArrowLeft' ? -0.25 : 0.25; place(c.id, 'tank', c.x); }
      else if (c.where === 'tank' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault(); const s = solve(); c.hy = clamp(s.pos[c.id].y + (e.key === 'ArrowUp' ? 0.2 : -0.2), 0, 99); place(c.id, 'tank', c.x, c.hy);
      }
    }
    function select(i) {
      sel = clamp(i, 0, crates.length - 1);
      const c = crates[sel];
      if (c) ctx.announce(t('say.picked', { id: c.id }) + ' ' + crateWords(c, solve()));
      changed();
    }
    function holdUnder(on) {
      const c = crates[sel]; if (!c) return;
      c.under = !!on; settle();
      if (c.where === 'tank') ctx.announce(t(on ? 'say.under' : 'say.letGo', { id: c.id, v: fmtV(solve().level) }));
      changed();
    }
    function setRuler(on) { ruler = !!on; changed(); }

    // ---------------------------------------------------------------------------------- in words
    function stateWord(c, s) {
      if (c.where === 'scale') return t('where.scale');
      if (c.where === 'dock') return t('where.dock');
      return t('state.' + s.pos[c.id].state);
    }
    function crateWords(c, s) {
      const bits = [nameOf(c)];
      if (!hide.mass) bits.push(fmtM(c.m));
      if (!hide.volume) bits.push(fmtV(c.V));
      if (!hide.density) bits.push(fmtD(rho(c)));
      bits.push(stateWord(c, s));
      return t('crate', { id: c.id }) + ': ' + bits.filter(Boolean).join(', ') + '.';
    }
    function describe() {
      const s = solve(), out = crates.map(c => crateWords(c, s));
      out.push(t('say.level', { v: fmtV(s.level) }));
      const on = crates.find(c => c.where === 'scale');
      out.push(on ? t('say.scale', { id: on.id, m: fmtM(on.m) }) : t('say.scaleEmpty'));
      if (spout) out.push(t('say.cup', { v: fmtV(spilled) }));
      return out.join(' ');
    }

    // ---------------------------------------------------------------------------------- side controls
    /** The place buttons, Hold it under, the ruler and Describe, for the chosen crate. */
    function controls(into) {
      const row = ctx.el('div', { class: 'row' }); into.appendChild(row);
      [['tank', 'ctl.tank'], ['scale', 'ctl.scale'], ['dock', 'ctl.dock']].forEach(([w, k]) => {
        const b = ctx.button(row, t(k), () => { const c = crates[sel]; if (c) place(c.id, w); });
        b.setAttribute('data-k', 'to-' + w);
      });
      const under = ctx.check(into, t('ctl.under'), false, v => holdUnder(v)); under.dataset.k = 'under';
      const rl = ctx.check(into, t('ctl.ruler'), ruler, v => setRuler(v)); rl.dataset.k = 'ruler';
      const say = ctx.button(into, t('ctl.describe'), () => { const s = describe(); ctx.announce(s); ctx.say(s); said.textContent = s; });
      say.setAttribute('data-k', 'describe');
      const said = ctx.el('p', { class: 'meta dd-said', style: 'margin:0' }); into.appendChild(said);
      return { under, ruler: rl };
    }

    function start() { ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.label') }); changed(); }

    return {
      start, draw, place, select, holdUnder, setRuler, changed, describe, solve, rho, foot, controls, crateWords, freeSlot, spread, settle,
      get crates() { return crates; }, set crates(v) { crates = v; sel = clamp(sel, 0, Math.max(0, v.length - 1)); },
      get sel() { return sel; }, set sel(v) { sel = v; },
      get ruler() { return ruler; },
      get found() { return found; },
      get range() { return range; }, setRange(v) { range = v; rangePinned = true; },
      hide, measured,
      /** The tank as a plain one with 50 L of water, or full to the overflow spout. */
      setSpout(on) { spout = !!on; spilled = 0; W = spout ? T.spout - solve().sub : T.water; changed(); },
      fillToSpout() { W = T.spout - solve().sub; spilled = 0; changed(); },
      emptyCup() { spilled = 0; changed(); },
      get spout() { return spout; }, get spilled() { return spilled; },
      debug() {
        const s = solve();
        return { level: s.level, W, spilled, spout, ruler, found, range, sel, hide: { ...hide },
          scale: (crates.find(c => c.where === 'scale') || {}).id || null,
          crates: crates.map(c => ({ id: c.id, mat: c.mat, m: c.m, V: c.V, rho: rho(c), where: c.where, under: !!c.under, shape: c.shape, state: s.pos[c.id] ? s.pos[c.id].state : null, full: s.pos[c.id] ? s.pos[c.id].full : false,
            rect: geo ? (r => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) }))(rect(c)) : null, look: lookOf(c) })),
          geo: geo && { k: geo.k, tank: geo.tank, scale: geo.scale, cup: geo.cup, slots: geo.slots, deck: geo.deck, lineY: geo.lineY, top: geo.top, w: geo.w, h: geo.h } };
      },
    };
  }
  /** A crate of a material (or 'own', with its mass) for the bench. */
  function crate(id, mat, V, o) {
    o = o || {};
    const m = mat === 'own' ? o.m : M.RHO[mat] * V;
    return { id, mat, m, V, dims: o.dims || null, shape: o.shape || 'box', look: o.look || null, where: 'dock', slot: o.slot || 0, x: T.w / 2, hy: null, under: false };
  }

  // ------------------------------------------------------------------------------------------------ Pier
  function pier(ctx) {
    const t = ctx.t, el = ctx.el;
    loadUnits();
    const B = bench(ctx, { slots: 4, line: true, labels: 'mass', changed: () => refresh(), key: e => {
      if (e.key.toLowerCase() === 'x') { e.preventDefault(); cutIt(); return true; }
      return false;
    } });
    const A = asker(ctx);
    const lock = { mat: false, size: false, count: false };
    let count = 1;
    const side = {};
    B.crates = [crate('A', 'pine', 4, { slot: 0 })];
    const spare = crate('B', 'aluminum', 2, { slot: 1 });
    const cur = () => B.crates[B.sel];

    function setCount(n) {
      if (lock.count) return;
      count = n;
      const a = B.crates.find(c => c.id === 'A') || crate('A', 'pine', 4, { slot: 0 });
      const b = B.crates.find(c => c.id === 'B') || spare;
      B.crates = n === 2 ? [a, b] : [a];
      B.crates.forEach((c, i) => { c.slot = i; });
      B.sel = 0; B.settle(); rebuildChooser(); B.changed();
    }
    function setMat(mat) {
      const c = cur(); if (!c || lock.mat) return;
      c.mat = mat;
      if (mat !== 'own') { const r = M.linked({ m: c.m, V: c.V, rho: M.RHO[mat] }, { V: c.V }); c.m = r.m; c.V = r.V; }
      c.dims = null; B.settle(); B.changed();
    }
    function setSize(k, v) {
      const c = cur(); if (!c || lock.size) return;
      const r = M.linked({ m: c.m, V: c.V, rho: c.mat === 'own' ? null : M.RHO[c.mat] }, { [k]: v });
      c.m = r.m; c.V = r.V; c.dims = null;
      if (c.where === 'tank') B.spread();
      B.settle(); B.changed();
    }
    function cutIt() {
      const c = cur(); if (!c || lock.size) return;
      if (B.crates.length >= 4) { ctx.toast(t('cut.full')); return; }
      if (c.V / 2 < 0.25) { ctx.toast(t('cut.small')); return; }
      const f = B.foot(c);
      const [a, b] = M.cut({ m: c.m, V: c.V, dims: { l: f.l * 10, w: f.w * 10, h: f.h * 10 } });
      c.m = a.m; c.V = a.V; c.dims = a.dims;
      let n = 2; while (B.crates.some(k => k.id === c.id.replace(/\d+$/, '') + n)) n++;
      const piece = { ...c, dims: { ...b.dims }, id: c.id.replace(/\d+$/, '') + n, slot: B.freeSlot(), under: false };
      if (c.where === 'scale') piece.where = 'dock';
      if (piece.where === 'tank') piece.x = c.x + 0.5;
      B.crates = B.crates.concat(piece);
      if (c.where === 'tank') B.spread();
      B.settle();
      ctx.sfx('click');
      ctx.announce(t('say.cut', { id: c.id, other: piece.id, m: fmtM(b.m), V: fmtV(b.V), d: fmtD(M.density(b.m, b.V)) }));
      rebuildChooser(); B.changed();
    }

    // the side panel
    function build() {
      const pc = ctx.panel(t('panel.crates'));
      side.count = ctx.seg(pc, { label: t('panel.crates'), value: 1, items: [{ id: 1, text: t('count.one') }, { id: 2, text: t('count.two') }], change: v => setCount(v) });
      side.chooserBox = el('div', { class: 'dd-chooser' }); pc.appendChild(side.chooserBox);
      const id = 'mat-' + Math.random().toString(36).slice(2, 7);
      side.mat = el('select', { id, class: 'dd-select', 'data-k': 'material' }, MENU.map(m => el('option', { value: m, text: t('mat.' + m) })).concat(el('option', { value: 'own', text: t('mat.own') })));
      side.mat.addEventListener('change', () => setMat(side.mat.value));
      pc.appendChild(el('label', { for: id, class: 'dd-field' }, [el('span', { text: t('ctl.material') }), side.mat]));
      side.mass = ctx.slider(pc, { label: t('ctl.mass'), min: M.RANGE.m[0], max: M.RANGE.m[1], step: 0.05, value: cur().m, format: () => (cur() ? fmtM(cur().m) : ''), change: v => { setSize('m', v); } });
      side.mass.input.dataset.k = 'mass';
      side.vol = ctx.slider(pc, { label: t('ctl.volume'), min: M.RANGE.V[0], max: M.RANGE.V[1], step: 0.05, value: cur().V, format: () => (cur() ? fmtV(cur().V) : ''), change: v => { setSize('V', v); } });
      side.vol.input.dataset.k = 'volume';
      side.rule = el('p', { class: 'meta', style: 'margin:0' }); pc.appendChild(side.rule);
      side.cut = ctx.button(pc, t('ctl.cut'), cutIt); side.cut.setAttribute('data-k', 'cut');
      const pp = ctx.panel(t('panel.place'));
      side.ctl = B.controls(pp);
      const pr = ctx.panel(t('panel.readouts'));
      side.read = el('div', { class: 'dd-read' }); pr.appendChild(side.read);
      side.level = el('p', { class: 'dd-out' }); side.scale = el('p', { class: 'dd-out' }); side.water = el('p', { class: 'meta', style: 'margin:0' });
      pr.append(side.level, side.scale, side.water);
      const pl = ctx.panel(t('panel.line'));
      side.range = ctx.seg(pl, { label: t('panel.line'), value: 'low', items: ['low', 'mid', 'high'].map(id => ({ id, text: t('line.' + id) })), change: v => { B.setRange(v); refresh(); } });
      pl.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('line.note') }));
      unitsPanel(ctx, () => { B.changed(); });
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.pier') }));
      rebuildChooser();
    }
    function rebuildChooser() {
      side.chooserBox.replaceChildren();
      if (B.crates.length < 2) return;
      side.chooser = ctx.seg(side.chooserBox, { label: t('ctl.which'), value: cur().id, items: B.crates.map(c => ({ id: c.id, text: t('crate', { id: c.id }) })), change: id => B.select(B.crates.findIndex(c => c.id === id)) });
    }
    function refresh() {
      if (!side.read) return;
      const c = cur(), s = B.solve();
      if (side.chooser) side.chooser.set(c.id);
      side.count.set(count);
      side.mat.value = c.mat; side.mat.disabled = lock.mat;
      side.mass.set(c.m); side.vol.set(c.V);
      side.mass.input.disabled = lock.size; side.vol.input.disabled = lock.size; side.cut.disabled = lock.size;
      side.mass.input.parentElement.hidden = B.hide.mass; side.vol.input.parentElement.hidden = B.hide.volume;
      side.rule.textContent = t(c.mat === 'own' ? 'rule.own' : 'rule.real');
      side.ctl.under.checked = !!c.under; side.ctl.ruler.checked = B.ruler;
      side.read.replaceChildren(...B.crates.map(k => el('p', { class: 'dd-out', 'data-crate': k.id, text: B.crateWords(k, s) })));
      side.level.textContent = t('out.level', { v: fmtV(s.level) });
      const on = B.crates.find(k => k.where === 'scale');
      side.scale.textContent = on ? t('say.scale', { id: on.id, m: fmtM(on.m) }) : t('say.scaleEmpty');
      side.water.textContent = B.found && !B.hide.water ? t('found.on') : t('found.not');
      side.range.set(B.range);
    }

    build();
    B.start();
    return {
      stop() { ctx.stageEl.stop(); },
      bench: B,
      /** Sets the pier up for a challenge: crates [{ mat, V, m }], lock { mat, size, count }, hide { mass, volume, density, water }. */
      set(o) {
        if (o.crates) { count = o.crates.length; B.crates = o.crates.map((k, i) => crate(String.fromCharCode(65 + i), k.mat, k.V, { m: k.m, slot: i })); rebuildChooser(); }
        Object.assign(lock, o.lock || {}); Object.assign(B.hide, o.hide || {});
        B.changed();
      },
      ask: A.ask, answers: A.get,
      state: () => { const s = B.solve(); return { crates: B.crates.map(c => ({ id: c.id, mat: c.mat, m: c.m, V: c.V, rho: B.rho(c), where: c.where, state: s.pos[c.id] ? s.pos[c.id].state : null })), level: s.level, measured: B.measured, found: B.found }; },
      debug: () => Object.assign(B.debug(), { screen: 'the-pier', count, lock: { ...lock }, answers: A.all(), units: { ...U } }),
    };
  }

  // ------------------------------------------------------------------------------------------------ Matched sets
  /** The three sets: four crates sharing a mass, a volume or a density (their other values fixed by the densities). */
  const SETS = {
    mass: { rho: [2.0, 0.5, 4.0, 1.0], min: 1, max: 5, step: 0.1, value: 4 },
    volume: { rho: [2.5, 1.5, 0.4, 3.5], min: 1, max: 6, step: 0.1, value: 4 },
    density: { V: [8, 1, 4, 2], min: 0.2, max: 3, step: 0.05, value: 0.5 },
  };
  const LETTER_LOOK = ['stripes', 'dots', 'rings', 'checks'];
  function sets(ctx) {
    const t = ctx.t, el = ctx.el;
    loadUnits();
    const B = bench(ctx, { slots: 4, line: true, labels: 'mass', changed: () => refresh() });
    const A = asker(ctx);
    let which = 'mass', amount = SETS.mass.value;
    const side = {};
    function make() {
      const S = SETS[which], ids = ['A', 'B', 'C', 'D'];
      const old = B.crates;
      const list = ids.map((id, i) => {
        const r = which === 'density' ? amount : S.rho[i];
        const V = which === 'mass' ? amount / r : which === 'volume' ? amount : S.V[i];
        const prev = old.find(c => c.id === id);
        return { id, mat: null, m: r * V, V, dims: null, shape: 'box', where: prev && prevSet === which ? prev.where : 'dock', slot: i, x: prev ? prev.x : T.w / 2, hy: prev ? prev.hy : null, under: prev && prevSet === which ? prev.under : false, look: null };
      });
      // darker as the value grows: denser is darker (in the same-density set, heavier is darker); each lettered and patterned
      const val = c => (which === 'density' ? c.m : c.m / c.V);
      const order = list.slice().sort((a, b) => val(a) - val(b));
      list.forEach(c => { const rank = order.indexOf(c); c.look = { color: Lab.draw.shade('#2E9C8F', 0.55 - rank * 0.33).replace(/rgb\((\d+),(\d+),(\d+)\)/, (m, r, g, b) => '#' + [r, g, b].map(x => (+x).toString(16).padStart(2, '0')).join('')), pattern: LETTER_LOOK[c.slot] }; c.rank = rank; });
      prevSet = which;
      B.crates = list; B.spread(); B.settle(); B.changed();
    }
    let prevSet = which;
    function build() {
      const ps = ctx.panel(t('panel.set'));
      side.set = ctx.seg(ps, { label: t('panel.set'), value: which, items: ['mass', 'volume', 'density'].map(id => ({ id, text: t('set.' + id) })), change: v => setWhich(v) });
      side.amountBox = el('div'); ps.appendChild(side.amountBox);
      side.note = el('p', { class: 'meta', style: 'margin:0' }); ps.appendChild(side.note);
      const pc = ctx.panel(t('panel.place'));
      side.chooser = ctx.seg(pc, { label: t('ctl.which'), value: 'A', items: ['A', 'B', 'C', 'D'].map(id => ({ id, text: id })), change: id => B.select(B.crates.findIndex(c => c.id === id)) });
      B.controls(pc);
      const all = el('div', { class: 'row' }); pc.appendChild(all);
      ctx.button(all, t('ctl.allIn'), () => { B.crates.forEach((c, i) => { c.where = 'tank'; c.x = (i + 0.5) * T.w / 4; }); B.spread(); B.settle(); ctx.announce(t('say.allIn', { v: fmtV(B.solve().level) })); B.changed(); }).setAttribute('data-k', 'all-in');
      ctx.button(all, t('ctl.allOut'), () => { B.crates.forEach(c => { c.where = 'dock'; c.under = false; }); B.changed(); }).setAttribute('data-k', 'all-out');
      const pr = ctx.panel(t('panel.readouts'));
      side.read = el('div', { class: 'dd-read' }); pr.appendChild(side.read);
      side.level = el('p', { class: 'dd-out' }); pr.appendChild(side.level);
      pr.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('sets.dark') }));
      unitsPanel(ctx, () => { slider(); B.changed(); });
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.bench') }));
      slider();
    }
    function slider() {
      const S = SETS[which];
      side.amountBox.replaceChildren();
      const fmt = which === 'mass' ? fmtM : which === 'volume' ? fmtV : fmtD;
      side.amount = ctx.slider(side.amountBox, { label: t('amount.' + which), min: S.min, max: S.max, step: S.step, value: amount, format: v => fmt(v), change: v => { amount = v; make(); } });
      side.amount.input.dataset.k = 'amount';
      side.note.textContent = t('set.' + which + '.d');
    }
    function setWhich(v) { which = v; amount = SETS[v].value; B.crates.forEach(c => { c.where = 'dock'; }); make(); slider(); }
    function refresh() {
      if (!side.read) return;
      const s = B.solve();
      side.chooser.set(B.crates[B.sel] && B.crates[B.sel].id);
      side.read.replaceChildren(...B.crates.map(c => el('p', { class: 'dd-out', 'data-crate': c.id, text: B.crateWords(c, s) })));
      side.level.textContent = t('out.level', { v: fmtV(s.level) });
    }
    build();
    make();
    B.start();
    return {
      stop() { ctx.stageEl.stop(); }, bench: B,
      set(o) { if (o.which) { side.set.set(o.which); setWhich(o.which); } },
      ask: A.ask, answers: A.get,
      state: () => ({ which, amount, crates: B.crates.map(c => ({ id: c.id, m: c.m, V: c.V, rho: B.rho(c), where: c.where })) }),
      debug: () => Object.assign(B.debug(), { screen: 'matched-sets', which, amount, ranks: B.crates.map(c => c.rank), answers: A.all() }),
    };
  }

  // ------------------------------------------------------------------------------------------------ Graph
  function graph(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    loadUnits();
    const A = asker(ctx);
    let points = [{ mat: 'pine', V: 4 }, { mat: 'pine', V: 8 }, { mat: 'aluminum', V: 2 }];
    let mat = 'oak', V = 5, lines = true, water = false, mystery = null, geo = null;
    const side = {};
    const massOf = p => M.RHO[p.mat] * p.V;
    let goalEl = null;
    function topPad() { goalEl = goalEl || (ctx.side.parentElement && ctx.side.parentElement.querySelector('.stage .goal')); return goalEl && ctx.stageEl ? Math.max(0, goalEl.getBoundingClientRect().bottom - ctx.stageEl.canvas.getBoundingClientRect().top) + 8 : 12; }
    function layout(w, h) {
      const top = topPad() + 18, left = 58, right = 16, bottom = 46;
      const maxM = M.niceMax(Math.max(10, ...points.map(p => massOf(p) * 1.1)));
      return { w, h, x0: left, y0: h - bottom, x1: w - right, y1: top, maxV: 10, maxM };
    }
    const X = v => geo.x0 + (v / geo.maxV) * (geo.x1 - geo.x0);
    const Y = m => geo.y0 - (m / geo.maxM) * (geo.y0 - geo.y1);
    const label = id => (mystery ? mystery.letter[id] : t('mat.' + id));
    function draw(c, w, h) {
      if (w < 120 || h < 120) return;
      geo = layout(w, h);
      const P = colors();
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      // floats and sinks, either side of water's line
      if (water) {
        c.save(); c.beginPath(); c.rect(geo.x0, geo.y1, geo.x1 - geo.x0, geo.y0 - geo.y1); c.clip();
        c.fillStyle = 'rgba(95,184,240,0.10)'; c.beginPath(); c.moveTo(X(0), Y(0)); c.lineTo(X(geo.maxV), Y(geo.maxV)); c.lineTo(X(geo.maxV), Y(0)); c.fill();
        c.fillStyle = 'rgba(217,80,63,0.07)'; c.beginPath(); c.moveTo(X(0), Y(0)); c.lineTo(X(geo.maxV), Y(geo.maxV)); c.lineTo(X(geo.maxV), geo.y1 - 1000); c.lineTo(X(0), geo.y1 - 1000); c.fill();
        c.restore();
        D.text(c, t('graph.sinks'), X(1.2), Y(Math.min(geo.maxM * 0.8, 9)), { size: 12, color: '#C0392B' });
        D.text(c, t('graph.floats'), X(8.2), Y(Math.min(geo.maxM * 0.12, 4)), { size: 12, color: '#2E86C1' });
      }
      // the grid and axes
      c.strokeStyle = P.line; c.lineWidth = 1;
      for (let v = 0; v <= 10; v++) { c.beginPath(); c.moveTo(X(v), geo.y0); c.lineTo(X(v), geo.y1); c.stroke(); D.text(c, String(+M.toUnit('V', v, U.V).toFixed(2)), X(v), geo.y0 + 12, { size: 11, color: P.muted, align: 'center' }); }
      for (let i = 0; i <= 5; i++) { const m = (geo.maxM * i) / 5; c.beginPath(); c.moveTo(geo.x0, Y(m)); c.lineTo(geo.x1, Y(m)); c.stroke(); D.text(c, String(+M.toUnit('m', m, U.m).toFixed(1)), geo.x0 - 6, Y(m), { size: 11, color: P.muted, align: 'right' }); }
      c.strokeStyle = P.text; c.lineWidth = 2; c.beginPath(); c.moveTo(geo.x0, geo.y1); c.lineTo(geo.x0, geo.y0); c.lineTo(geo.x1, geo.y0); c.stroke();
      D.text(c, t('graph.x', { u: UNIT_WORD[U.V] }), (geo.x0 + geo.x1) / 2, h - 12, { size: 12, color: P.text, align: 'center' });
      D.text(c, t('graph.y', { u: UNIT_WORD[U.m] }), 8, geo.y1 - 12, { size: 12, color: P.text });
      // each material's line through zero, and water's
      c.save(); c.beginPath(); c.rect(geo.x0, geo.y1 - 2, geo.x1 - geo.x0 + 2, geo.y0 - geo.y1 + 2); c.clip();
      const mats = [...new Set(points.map(p => p.mat))];
      if (lines) mats.forEach(id => { const r = M.RHO[id]; c.strokeStyle = lookOf(id).color; c.lineWidth = 3; c.beginPath(); c.moveTo(X(0), Y(0)); c.lineTo(X(geo.maxV), Y(r * geo.maxV)); c.stroke(); });
      if (water) { c.strokeStyle = '#2E86C1'; c.setLineDash([8, 6]); c.lineWidth = 2.5; c.beginPath(); c.moveTo(X(0), Y(0)); c.lineTo(X(geo.maxV), Y(geo.maxV)); c.stroke(); c.setLineDash([]); }
      c.restore();
      if (lines) mats.forEach(id => { const r = M.RHO[id], v = Math.min(geo.maxV, (geo.maxM * 0.94) / r); D.pill(c, Math.min(X(v), geo.x1 - 60), Math.max(Y(r * v), geo.y1 + 10), label(id) + (mystery ? '' : ' · ' + fmtD(r)), lookOf(id).color, { size: 11 }); });
      if (water) D.pill(c, Math.min(X(geo.maxV * 0.92), geo.x1 - 50), Y(Math.min(geo.maxV * 0.92, geo.maxM * 0.95)), t('graph.water'), '#2E86C1', { size: 11 });
      points.forEach((p, i) => { Lab.draw.sphere(c, X(p.V), Y(massOf(p)), 7, lookOf(p.mat).color, { shadow: false }); D.text(c, String(i + 1), X(p.V) + 9, Y(massOf(p)) - 9, { size: 11, color: P.text }); });
    }
    const lookOf = id => SOLID[id] || OWN;
    function key(e) {
      if (mystery) return;
      if (e.key === 'Enter' || e.key.toLowerCase() === 'a') { e.preventDefault(); add(); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); V = clamp(V + (e.key === 'ArrowLeft' ? -0.5 : 0.5), 0.5, 10); side.vol.set(V); ctx.announce(fmtV(V)); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); points.pop(); refresh(); }
    }
    function add() {
      if (points.length >= 12) { ctx.toast(t('graph.full')); return; }
      points.push({ mat, V });
      ctx.sfx('click');
      ctx.announce(t('say.point', { n: points.length, name: t('mat.' + mat), V: fmtV(V), m: fmtM(M.RHO[mat] * V) }));
      refresh();
    }
    function tableText() {
      return [[t('table.n'), t('table.material'), t('table.volume', { u: UNIT_WORD[U.V] }), t('table.mass', { u: UNIT_WORD[U.m] }), t('table.density', { u: UNIT_WORD[U.rho] })].join('\t')]
        .concat(points.map((p, i) => [i + 1, label(p.mat), +M.toUnit('V', p.V, U.V).toFixed(2), +M.toUnit('m', massOf(p), U.m).toFixed(2), mystery ? '?' : +M.toUnit('rho', M.RHO[p.mat], U.rho).toFixed(2)].join('\t'))).join('\n');
    }
    function build() {
      const pa = ctx.panel(t('panel.addPoint'));
      const id = 'gm-' + Math.random().toString(36).slice(2, 7);
      side.mat = el('select', { id, class: 'dd-select', 'data-k': 'material' }, MENU.map(m => el('option', { value: m, text: t('mat.' + m) })));
      side.mat.value = mat; side.mat.addEventListener('change', () => { mat = side.mat.value; });
      pa.appendChild(el('label', { for: id, class: 'dd-field' }, [el('span', { text: t('ctl.material') }), side.mat]));
      side.vol = ctx.slider(pa, { label: t('ctl.volume'), min: 0.5, max: 10, step: 0.5, value: V, format: v => fmtV(v), change: v => { V = v; } });
      side.vol.input.dataset.k = 'volume';
      const row = el('div', { class: 'row' }); pa.appendChild(row);
      side.add = ctx.button(row, t('ctl.addPoint'), add, 'btn-go'); side.add.setAttribute('data-k', 'add');
      side.clear = ctx.button(row, t('ctl.clear'), () => { points = []; refresh(); }); side.clear.setAttribute('data-k', 'clear');
      const ps = ctx.panel(t('panel.show'));
      side.lines = ctx.check(ps, t('show.lines'), lines, v => { lines = v; refresh(); }); side.lines.dataset.k = 'lines';
      side.water = ctx.check(ps, t('show.waterLine'), water, v => { water = v; refresh(); }); side.water.dataset.k = 'water';
      ps.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('graph.steeper') }));
      side.steep = el('p', { class: 'dd-out' }); ps.appendChild(side.steep);
      const pt = ctx.panel(t('panel.points'));
      side.table = el('table', { class: 'dd-table' }); pt.appendChild(side.table);
      side.copy = ctx.button(pt, t('ctl.copy'), () => copyText(ctx, tableText())); side.copy.setAttribute('data-k', 'copy');
      unitsPanel(ctx, refresh);
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.graph') }));
    }
    function refresh() {
      if (!side.table) return;
      const rows = tableText().split('\n').map(r => r.split('\t'));
      side.table.replaceChildren(el('thead', {}, [el('tr', {}, rows[0].map(x => el('th', { text: x })))]), el('tbody', {}, rows.slice(1).map(r => el('tr', {}, r.map(x => el('td', { text: String(x) }))))));
      const mats = [...new Set(points.map(p => p.mat))].sort((a, b) => M.RHO[b] - M.RHO[a]);
      side.steep.textContent = mats.length ? t('graph.steepest', { name: label(mats[0]) }) : '';
      side.steep.hidden = !!mystery;
      side.add.disabled = !!mystery; side.clear.disabled = !!mystery; side.mat.disabled = !!mystery; side.vol.input.disabled = !!mystery;
      if (ctx.stageEl) ctx.stageEl.canvas.setAttribute('aria-label', t('graph.label') + ' ' + points.map((p, i) => t('say.point', { n: i + 1, name: label(p.mat), V: fmtV(p.V), m: fmtM(massOf(p)) })).join(' ') + (water ? ' ' + t('graph.waterSaid') : ''));
    }
    build();
    ctx.stageEl = ctx.stage({ draw, key, label: t('graph.label') });
    refresh();
    return {
      stop() { ctx.stageEl.stop(); },
      /** A challenge's lines: materials ids, each lettered, its name hidden; points at the volumes given. */
      set(o) { if (o.mystery) { mystery = o.mystery; points = o.points; } refresh(); },
      ask: A.ask, answers: A.get,
      debug: () => ({ screen: 'graph', points: points.map(p => ({ mat: p.mat, V: p.V, m: massOf(p) })), lines, water, mystery, maxM: geo && geo.maxM, table: tableText(), answers: A.all(),
        geo: geo && { x0: geo.x0, y0: geo.y0, x1: geo.x1, y1: geo.y1, w: geo.w, h: geo.h } }),
    };
  }
  /** Copies text (the page may not be allowed the clipboard: then it says so). */
  function copyText(ctx, text) {
    const done = ok => ctx.toast(ctx.t(ok ? 'copied' : 'copyNo'));
    try {
      const ta = ctx.el('textarea', { style: 'position:fixed;left:-9999px;top:0', 'aria-hidden': 'true' }); ta.value = text; document.body.appendChild(ta); ta.select();
      const ok = document.execCommand && document.execCommand('copy'); ta.remove();
      if (ok) return done(true);
    } catch (e) { /* try the clipboard */ }
    try { navigator.clipboard.writeText(text).then(() => done(true), () => done(false)); } catch (e) { done(false); }
  }

  // ------------------------------------------------------------------------------------------------ Layers
  const LIQ = Object.fromEntries(M.LIQUIDS.map(l => [l.id, l]));
  const OBJ = Object.fromEntries(M.OBJECTS.map(o => [o.id, o]));
  const DROPS = ['cork', 'wax', 'ice', 'egg', 'rubber', 'bead', 'coin'];
  const CAP = 700, POUR = 100;
  function layersScreen(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    const A = asker(ctx);
    let pours = [], salt = 0, dropped = [], pick = 'ice', geo = null, time = 0;
    const shownL = {}, shownO = {};
    const side = {};
    const rhoOf = id => (id === 'water' ? M.saltWater(salt) : LIQ[id].rho);
    const stack = () => M.layers(pours.map(id => ({ id, rho: rhoOf(id), mL: POUR })));
    const total = () => pours.length * POUR;
    function pour(id) {
      if (total() + POUR > CAP) { ctx.toast(t('layers.full')); return; }
      pours.push(id); ctx.sfx('click');
      shownL[id] = shownL[id] == null ? total() : shownL[id];
      const ls = stack(), i = ls.findIndex(l => l.id === id);
      ctx.announce(t('say.pour', { name: t('liq.' + id), where: i === ls.length - 1 ? t('say.onTop') : t('say.below', { name: t('liq.' + ls[i + 1].id) }) }));
      refresh();
    }
    function empty() { pours = []; dropped = []; ctx.sfx('click'); refresh(); }
    function drop(id) {
      if (dropped.includes(id)) return;
      dropped.push(id); ctx.sfx('click');
      ctx.announce(whereWords(id));
      refresh();
    }
    function whereWords(id) {
      const ls = stack(), r = M.restsAt(OBJ[id].rho, ls), name = t('obj.' + id);
      if (r.at === 'floor') return t('rest.floor', { name });
      const l = t('liq.' + ls[r.layer].id);
      if (r.at === 'top') return t('rest.top', { name, l });
      if (r.at === 'in') return t('rest.in', { name, l });
      return t('rest.on', { name, l, above: ls[r.layer + 1] ? t('liq.' + ls[r.layer + 1].id) : '' }) ;
    }
    let goalEl = null;
    function topPad() { goalEl = goalEl || (ctx.side.parentElement && ctx.side.parentElement.querySelector('.stage .goal')); return goalEl && ctx.stageEl ? Math.max(0, goalEl.getBoundingClientRect().bottom - ctx.stageEl.canvas.getBoundingClientRect().top) + 8 : 10; }
    function layout(w, h) {
      const top = topPad() + 16, bottom = 24;
      const ch = h - top - bottom, cw = clamp(Math.min(w * 0.32, ch * 0.5), 70, 200);
      return { w, h, cx: w * 0.42, x: w * 0.42 - cw / 2, cw, top, floor: h - bottom, ch, mL: ch / (CAP + 40) };
    }
    function draw(c, w, h, dt) {
      time += dt;
      if (w < 120 || h < 120) return;
      geo = layout(w, h);
      const P = colors(), ls = stack(), ease = ctx.reduce ? 1 : Math.min(1, dt * 3);
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      // the bench
      c.fillStyle = P.wood; c.fillRect(0, geo.floor, w, h - geo.floor);
      // the layers, settling into their places
      ls.forEach(l => { shownL[l.id] = shownL[l.id] == null ? l.bottom : shownL[l.id] + (l.bottom - shownL[l.id]) * ease; });
      Object.keys(shownL).forEach(id => { if (!ls.some(l => l.id === id)) delete shownL[id]; });
      const Y = mL => geo.floor - mL * geo.mL;
      ls.slice().sort((a, b) => shownL[a.id] - shownL[b.id]).forEach(l => {
        const y0 = Y(shownL[l.id]), y1 = Y(shownL[l.id] + l.mL);
        c.fillStyle = LIQ[l.id].color; c.globalAlpha = l.id === 'alcohol' ? 0.6 : 0.9; c.fillRect(geo.x, y1, geo.cw, y0 - y1); c.globalAlpha = 1;
        c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(geo.x, y1); c.lineTo(geo.x + geo.cw, y1); c.stroke();
        const lab = t('liq.' + l.id) + ' · ' + fmtD(l.id === 'water' ? rhoOf('water') : l.rho);
        D.text(c, lab, geo.x + geo.cw + 12, (y0 + y1) / 2, { size: 12, color: P.text });
      });
      // the marks every 100 mL
      c.fillStyle = P.text;
      for (let v = 0; v <= CAP; v += 50) { c.fillRect(geo.x, Y(v) - 0.5, v % 100 ? 6 : 12, 1); if (v % 100 === 0 && v) D.text(c, String(v), geo.x - 6, Y(v), { size: 10, color: P.muted, align: 'right' }); }
      D.text(c, 'mL', geo.x - 6, Y(CAP) - 14, { size: 10, color: P.muted, align: 'right' });
      // the things dropped in
      dropped.forEach((id, i) => {
        const r = M.restsAt(OBJ[id].rho, ls), s = 14, target = r.y * geo.mL + (r.at === 'top' ? -s * 0.4 : r.at === 'in' ? -s / 2 : 0);
        shownO[id] = shownO[id] == null ? (ctx.reduce ? target : Math.max(target, (CAP + 20) * geo.mL)) : shownO[id] + (target - shownO[id]) * ease;
        const x = geo.x + geo.cw * (0.15 + ((i * 0.23) % 0.72)), y = geo.floor - shownO[id] - s;
        if (id === 'egg') { c.beginPath(); c.ellipse(x + s / 2, y + s / 2, s * 0.42, s * 0.55, 0, 0, 7); c.fillStyle = OBJ[id].color; c.fill(); c.strokeStyle = '#7A6A50'; c.lineWidth = 1.5; c.stroke(); }
        else if (id === 'coin') { c.beginPath(); c.ellipse(x + s / 2, y + s - 3, s * 0.5, 3, 0, 0, 7); c.fillStyle = OBJ[id].color; c.fill(); c.strokeStyle = '#7A4A20'; c.stroke(); }
        else { Lab.draw.rr(c, x, y, s, s, id === 'bead' || id === 'cork' ? 7 : 3); c.fillStyle = OBJ[id].color; c.fill(); c.strokeStyle = 'rgba(0,0,0,0.5)'; c.lineWidth = 1.5; c.stroke(); }
        // its name left of the glass's scale numbers (which end 6 px left of the glass), a line across to it
        c.save(); c.font = '700 10px ' + Lab.FONT; const pw = c.measureText(t('obj.' + id)).width + 16; c.restore();
        D.pill(c, geo.x - 38 - pw / 2, y + s / 2, t('obj.' + id), OBJ[id].color, { size: 10 });
        c.strokeStyle = P.muted; c.lineWidth = 1; c.beginPath(); c.moveTo(geo.x - 38, y + s / 2); c.lineTo(x, y + s / 2); c.stroke();
      });
      Object.keys(shownO).forEach(id => { if (!dropped.includes(id)) delete shownO[id]; });
      // the glass
      c.strokeStyle = P.dark ? '#9FB7C9' : '#3C5A70'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(geo.x, geo.top); c.lineTo(geo.x, geo.floor); c.lineTo(geo.x + geo.cw, geo.floor); c.lineTo(geo.x + geo.cw, geo.top); c.stroke();
      if (!pours.length) D.text(c, t('layers.emptyCol'), geo.x + geo.cw + 12, geo.floor - 20, { size: 13, color: P.muted });
    }
    function key(e) {
      const i = +e.key;
      if (i >= 1 && i <= 6) { e.preventDefault(); pour(M.LIQUIDS[i - 1].id); }
      else if (e.key === '0') { e.preventDefault(); empty(); }
      else if (e.key === 'Enter') { e.preventDefault(); drop(pick); }
      else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); dropped = []; refresh(); }
    }
    function build() {
      const pp = ctx.panel(t('panel.pour'));
      const grid = el('div', { class: 'dd-grid3' }); pp.appendChild(grid);
      M.LIQUIDS.forEach(l => { const b = ctx.button(grid, t('liq.' + l.id), () => pour(l.id)); b.setAttribute('data-k', 'pour-' + l.id); b.prepend(el('span', { class: 'dd-dot', style: 'background:' + l.color })); });
      ctx.button(pp, t('ctl.emptyCol'), empty).setAttribute('data-k', 'empty');
      const pd = ctx.panel(t('panel.drop'));
      const id = 'ob-' + Math.random().toString(36).slice(2, 7);
      side.pick = el('select', { id, class: 'dd-select', 'data-k': 'object' }, DROPS.map(o => el('option', { value: o, text: t('obj.' + o) })));
      side.pick.value = pick; side.pick.addEventListener('change', () => { pick = side.pick.value; });
      pd.appendChild(el('label', { for: id, class: 'dd-field' }, [el('span', { text: t('ctl.object') }), side.pick]));
      const row = el('div', { class: 'row' }); pd.appendChild(row);
      ctx.button(row, t('ctl.drop'), () => drop(pick), 'btn-go').setAttribute('data-k', 'drop');
      ctx.button(row, t('ctl.takeOut'), () => { dropped = []; refresh(); }).setAttribute('data-k', 'take-out');
      side.where = el('div', { class: 'dd-read' }); pd.appendChild(side.where);
      const pz = ctx.panel(t('panel.salt'));
      side.salt = ctx.slider(pz, { label: t('ctl.salt'), min: 0, max: 360, step: 5, value: 0, format: v => t('salt.g', { g: v }), change: v => { salt = v; refresh(); } });
      side.salt.input.dataset.k = 'salt';
      side.saltOut = el('p', { class: 'dd-out' }); pz.appendChild(side.saltOut);
      const pl = ctx.panel(t('panel.liquids'));
      side.list = el('div', { class: 'dd-read' }); pl.appendChild(side.list);
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.layers') }));
    }
    function refresh() {
      if (!side.list) return;
      side.where.replaceChildren(...dropped.map(id => el('p', { class: 'meta', 'data-obj': id, style: 'margin:0', text: whereWords(id) })));
      side.saltOut.textContent = t('salt.water', { d: fmtD(M.saltWater(salt)) });
      side.list.replaceChildren(...M.LIQUIDS.map(l => el('p', { class: 'meta', style: 'margin:0', text: t('liq.' + l.id) + ': ' + fmtD(rhoOf(l.id)) })));
      const ls = stack();
      if (ctx.stageEl) ctx.stageEl.canvas.setAttribute('aria-label', t('layers.label') + ' ' + (ls.length ? t('layers.order', { list: ls.slice().reverse().map(l => t('liq.' + l.id)).join(', ') }) : t('layers.emptyCol')) + ' ' + dropped.map(whereWords).join(' '));
    }
    loadUnits();
    build();
    ctx.stageEl = ctx.stage({ draw, key, label: t('layers.label') });
    refresh();
    return {
      stop() { ctx.stageEl.stop(); },
      set(o) { if (o.pours) pours = o.pours.slice(); if (o.dropped) dropped = o.dropped.slice(); if (o.salt != null) { salt = o.salt; side.salt.set(salt); } if (o.pick) { pick = o.pick; side.pick.value = pick; } refresh(); },
      ask: A.ask, answers: A.get,
      state: () => { const ls = stack(); return { layers: ls.map(l => ({ id: l.id, rho: l.rho })), salt, water: M.saltWater(salt), dropped: dropped.map(id => { const r = M.restsAt(OBJ[id].rho, ls); return { id, at: r.at, layer: r.layer >= 0 ? ls[r.layer].id : null, above: r.layer >= 0 && ls[r.layer + 1] ? ls[r.layer + 1].id : null }; }) }; },
      debug() { return Object.assign(this.state(), { screen: 'layers', pours: pours.slice(), geo: geo && { x: geo.x, cw: geo.cw, top: geo.top, floor: geo.floor, w: geo.w, h: geo.h } }); },
    };
  }

  // ------------------------------------------------------------------------------------------------ Zoom in
  function zoom(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    loadUnits();
    const A = asker(ctx);
    const box = [{ id: 'X', mat: 'cork', V: 4 }, { id: 'Y', mat: 'iron', V: 4 }];
    let same = false, hidden = false, geo = null, time = 0;
    const side = {};
    let goalEl = null;
    function topPad() { goalEl = goalEl || (ctx.side.parentElement && ctx.side.parentElement.querySelector('.stage .goal')); return goalEl && ctx.stageEl ? Math.max(0, goalEl.getBoundingClientRect().bottom - ctx.stageEl.canvas.getBoundingClientRect().top) + 8 : 10; }
    /** The particles in a crate, in picture units (a 10 L crate is 260 across): a grid at the material's spacing, the same
     *  spacing for any size, so a bigger crate of one material has more of them, packed the same. */
    const PU = 260;
    function particles(b) {
      const size = PU * Math.cbrt(b.V / 10), sp = M.spacing(M.RHO[b.mat], 16), pts = [];
      for (let y = sp / 2; y < size; y += sp) for (let x = sp / 2; x < size; x += sp) pts.push([x, y]);
      return { sp, pts };
    }
    function layout(w, h) {
      const top = topPad() + 30, bottom = 46, half = w / 2;
      const max = Math.max(60, Math.min(half - 30, h - top - bottom));
      // the size of a crate in the picture follows its volume (a 10 L crate fills the box)
      return { w, h, top, bottom, half, max, sizes: box.map(b => max * Math.cbrt(b.V / 10)) };
    }
    function draw(c, w, h, dt) {
      time += dt;
      if (w < 120 || h < 120) return;
      geo = layout(w, h);
      const P = colors();
      c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      box.forEach((b, i) => {
        const s = geo.sizes[i], x = geo.half * i + (geo.half - s) / 2, y = geo.top + (geo.max - s);
        const look = hidden ? { color: '#9A9A92' } : SOLID[b.mat];
        Lab.draw.rr(c, x, y, s, s, 8); c.fillStyle = P.dark ? '#26261F' : '#FFFFFF'; c.fill();
        c.save(); c.clip();
        const pp = particles(b), f = geo.max / PU, r = clamp(pp.sp * f * 0.3, 1.5, 7);
        pp.pts.forEach(([px, py], k) => {
          const j = ctx.reduce ? 0 : Math.sin(time * 9 + k * 1.7) * Math.min(1.5, pp.sp * 0.06);
          c.beginPath(); c.arc(x + px * f + j, y + py * f - j, r, 0, 7); c.fillStyle = look.color; c.fill(); c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1; c.stroke();
        });
        c.restore();
        c.strokeStyle = P.text; c.lineWidth = 2; Lab.draw.rr(c, x, y, s, s, 8); c.stroke();
        D.pill(c, geo.half * i + geo.half / 2, y - 16, t('crate', { id: b.id }) + (hidden ? '' : ' · ' + t('mat.' + b.mat)), look.color, { size: 12 });
        D.text(c, t('zoom.count', { n: pp.pts.length, V: fmtV(b.V) }), geo.half * i + geo.half / 2, h - 24, { size: 12, color: P.muted, align: 'center' });
      });
      D.text(c, t('zoom.note'), w / 2, h - 8, { size: 11, color: P.muted, align: 'center' });
    }
    function words() {
      return box.map((b, i) => t('zoom.say', { id: b.id, name: hidden ? '' : t('mat.' + b.mat), n: particles(b).pts.length, V: fmtV(b.V), sp: hidden ? '' : t(M.RHO[b.mat] >= 2 ? 'zoom.tight' : M.RHO[b.mat] >= 0.8 ? 'zoom.mid' : 'zoom.loose') })).join(' ');
    }
    function key(e) {
      const i = e.key.toLowerCase() === 'y' ? 1 : e.key.toLowerCase() === 'x' ? 0 : -1;
      if (i >= 0) { e.preventDefault(); side.which = i; ctx.announce(words()); }
      else if (!hidden && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); const b = box[side.which || 0]; b.V = clamp(b.V + (e.key === 'ArrowUp' ? 0.5 : -0.5), 0.5, 10); side.vols[side.which || 0].set(b.V); refresh(); }
    }
    function build() {
      side.mats = []; side.vols = [];
      box.forEach((b, i) => {
        const p = ctx.panel(t('crate', { id: b.id }));
        const id = 'zm-' + i + Math.random().toString(36).slice(2, 6);
        const s = el('select', { id, class: 'dd-select', 'data-k': 'material-' + b.id }, MENU.map(m => el('option', { value: m, text: t('mat.' + m) })));
        s.value = b.mat; s.addEventListener('change', () => { b.mat = s.value; if (same) box.forEach(o => { o.mat = s.value; }); refresh(); });
        p.appendChild(el('label', { for: id, class: 'dd-field' }, [el('span', { text: t('ctl.material') }), s]));
        side.mats.push(s);
        const v = ctx.slider(p, { label: t('ctl.volume'), min: 0.5, max: 10, step: 0.5, value: b.V, format: x => fmtV(x), change: x => { b.V = x; refresh(); } });
        v.input.dataset.k = 'volume-' + b.id; side.vols.push(v);
      });
      const ps = ctx.panel(t('panel.show'));
      side.same = ctx.check(ps, t('zoom.same'), same, v => { same = v; if (v) { box[1].mat = box[0].mat; } refresh(); }); side.same.dataset.k = 'same';
      side.out = el('p', { class: 'meta dd-said', style: 'margin:0' }); ps.appendChild(side.out);
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.zoom') }));
    }
    function refresh() {
      if (!side.mats) return;
      box.forEach((b, i) => { side.mats[i].value = b.mat; side.mats[i].disabled = hidden || (same && i === 1); side.vols[i].input.disabled = hidden; });
      side.out.textContent = words();
      if (ctx.stageEl) ctx.stageEl.canvas.setAttribute('aria-label', t('zoom.label') + ' ' + words());
    }
    build();
    ctx.stageEl = ctx.stage({ draw, key, label: t('zoom.label') });
    refresh();
    return {
      stop() { ctx.stageEl.stop(); },
      set(o) { if (o.box) o.box.forEach((b, i) => Object.assign(box[i], b)); if (o.hidden != null) hidden = o.hidden; refresh(); },
      ask: A.ask, answers: A.get,
      debug: () => ({ screen: 'zoom-in', box: box.map(b => ({ ...b, n: particles(b).pts.length, sp: particles(b).sp })), same, hidden, said: words(), answers: A.all(), geo: geo && { w: geo.w, h: geo.h, max: geo.max, top: geo.top, sizes: geo.sizes } }),
    };
  }

  // ------------------------------------------------------------------------------------------------ Customs
  /** The fixed mystery sets (a class can share these, or a set code for a random one). */
  const FIXED = {
    one: [{ mat: 'aluminum', dims: { l: 20, w: 10, h: 10 } }, { mat: 'oak', dims: { l: 20, w: 20, h: 10 } }, { mat: 'copper', dims: { l: 10, w: 10, h: 10 } }],
    two: [{ mat: 'pine', dims: { l: 20, w: 15, h: 10 } }, { mat: 'brick', dims: { l: 15, w: 10, h: 10 } }, { mat: 'lead', dims: { l: 10, w: 10, h: 5 } }, { mat: 'plastic', dims: { l: 16, w: 10, h: 10 } }],
    three: [{ mat: 'glass', V: 1.2, shape: 'lump' }, { mat: 'iron', V: 0.8, shape: 'anchor' }, { mat: 'silver', V: 0.6, shape: 'fish' }, { mat: 'wax', V: 2.0, shape: 'lump' }],
  };
  const CODE_MAX = 999999;
  function customs(ctx) {
    const t = ctx.t, el = ctx.el;
    loadUnits();
    const B = bench(ctx, { slots: 6, line: false, labels: 'letter', cup: true, changed: () => refresh() });
    B.hide.names = true;
    const A = asker(ctx);
    // a teacher's set for the whole class: the lesson link's mode=set-<code> (a lesson link carries only the six lesson
    // keys, server/services/play-params.js; the shell reads mode only when it is guided or own)
    const given = /^set-(\d{1,6})$/.exec(String(params.mode || ''));
    const classCode = !!given && +given[1] > 0;
    let which = 'one', code = classCode ? +given[1] : 1 + Math.floor(Math.random() * CODE_MAX);
    let rows = [], checked = null;
    const side = {};
    function unknowns(list) {
      B.crates = list.map((u, i) => {
        const V = u.dims ? M.boxVolume(u.dims.l, u.dims.w, u.dims.h) : u.V;
        return { id: String.fromCharCode(65 + i), mat: u.mat, m: M.RHO[u.mat] * V, V, dims: u.dims || null, shape: u.shape || 'box', look: { color: '#B9A27E', pattern: u.shape && u.shape !== 'box' ? 'plain' : 'grain' }, where: 'dock', slot: i, x: T.w / 2, hy: null, under: false };
      });
      rows = B.crates.map(c => ({ id: c.id, m: '', V: '', d: '', mat: '' }));
      checked = null; B.sel = 0; B.settle(); buildLog(); B.changed();
    }
    function setWhich(v) {
      which = v;
      unknowns(v === 'random' ? M.mysterySet(code, 5, 2) : FIXED[v]);
      side.codeOut.textContent = v === 'random' ? t(classCode ? 'code.class' : 'code.this', { n: code }) : '';
    }
    function build() {
      const ps = ctx.panel(t('panel.mystery'));
      side.mystery = ps;
      side.set = ctx.seg(ps, { label: t('panel.mystery'), value: which, items: ['one', 'two', 'three', 'random'].map(id => ({ id, text: t('mset.' + id) })), change: v => setWhich(v) });
      const row = el('div', { class: 'row' }); ps.appendChild(row);
      ctx.button(row, t('ctl.newRandom'), () => { code = 1 + Math.floor(Math.random() * CODE_MAX); side.set.set('random'); setWhich('random'); }).setAttribute('data-k', 'new-random');
      const id = 'cd-' + Math.random().toString(36).slice(2, 7);
      side.code = el('input', { id, type: 'text', inputmode: 'numeric', class: 'dd-ans', 'data-k': 'code', autocomplete: 'off' });
      const use = () => { const n = Math.floor(M.parseNum(side.code.value) || 0); if (n > 0 && n <= CODE_MAX) { code = n; side.set.set('random'); setWhich('random'); } else ctx.toast(t('code.bad')); };
      side.code.addEventListener('keydown', e => { if (e.key === 'Enter') use(); });
      ps.appendChild(el('label', { for: id, class: 'dd-field' }, [el('span', { text: t('code.label') }), el('span', { class: 'row' }, [side.code])]));
      ctx.button(ps, t('code.use'), use).setAttribute('data-k', 'use-code');
      side.codeOut = el('p', { class: 'dd-out' }); ps.appendChild(side.codeOut);
      const pt = ctx.panel(t('panel.tools'));
      side.tools = pt;
      side.chooserBox = el('div'); pt.appendChild(side.chooserBox);
      side.tool = ctx.seg(pt, { label: t('panel.tools'), value: 'level', items: [{ id: 'level', text: t('tool.level') }, { id: 'cup', text: t('tool.cup') }], change: v => B.setSpout(v === 'cup') });
      const tr = el('div', { class: 'row' }); pt.appendChild(tr);
      side.fill = ctx.button(tr, t('ctl.fill'), () => B.fillToSpout()); side.fill.setAttribute('data-k', 'fill');
      side.emptyCup = ctx.button(tr, t('ctl.emptyCup'), () => B.emptyCup()); side.emptyCup.setAttribute('data-k', 'empty-cup');
      side.ctl = B.controls(pt);
      side.read = el('div', { class: 'dd-read' }); pt.appendChild(side.read);
      const pl = ctx.panel(t('panel.log'));
      side.logPanel = pl;
      side.log = el('div', { class: 'dd-log' }); pl.appendChild(side.log);
      const lr = el('div', { class: 'row' }); pl.appendChild(lr);
      ctx.button(lr, t('ctl.checkLog'), checkLog).setAttribute('data-k', 'check-log');
      ctx.button(lr, t('ctl.copy'), () => copyText(ctx, logText())).setAttribute('data-k', 'copy');
      side.logOut = el('p', { class: 'meta', style: 'margin:0' }); pl.appendChild(side.logOut);
      const pd = ctx.panel(t('panel.table'));
      side.showTable = ctx.check(pd, t('show.table'), true, v => { side.table.hidden = !v; }); side.showTable.dataset.k = 'show-table';
      side.table = el('table', { class: 'dd-table' }); pd.appendChild(side.table);
      unitsPanel(ctx, () => { buildLog(); B.changed(); });
      ctx.side.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('keys.bench') }));
    }
    function buildLog() {
      if (!side.log) return;
      const head = el('div', { class: 'dd-logrow dd-loghead' }, [el('b', { text: '' }), el('b', { text: UNIT_WORD[U.m] }), el('b', { text: UNIT_WORD[U.V] }), el('b', { text: UNIT_WORD[U.rho] }), el('b', { text: '' })]);
      side.log.replaceChildren(head);
      rows.forEach(r => {
        const mk = (k, lab) => { const i = el('input', { type: 'text', inputmode: 'decimal', class: 'dd-cell', 'aria-label': t('log.' + k, { id: r.id, u: UNIT_WORD[{ m: U.m, V: U.V, d: U.rho }[k]] }), 'data-log': r.id + '-' + k, value: r[k] }); i.addEventListener('change', () => { r[k] = i.value; }); return i; };
        const mi = mk('m'), vi = mk('V'), di = mk('d');
        const calc = el('button', { type: 'button', class: 'btn btn-icon dd-calc', 'aria-label': t('log.calc', { id: r.id }), 'data-log': r.id + '-calc', text: '÷', onclick: () => {
          r.m = mi.value; r.V = vi.value;
          const m = M.parseNum(mi.value), V = M.parseNum(vi.value);
          if (m == null || V == null || !V) { ctx.toast(t('log.need')); return; }
          const d = M.toUnit('rho', M.fromUnit('m', m, U.m) / M.fromUnit('V', V, U.V), U.rho);
          r.d = String(+d.toFixed(U.rho === 'kgm3' ? 0 : 2)); di.value = r.d; ctx.announce(t('log.calcSaid', { id: r.id, d: r.d + ' ' + UNIT_WORD[U.rho] }));
        } });
        const sid = 'lg-' + r.id + Math.random().toString(36).slice(2, 6);
        const s = el('select', { id: sid, class: 'dd-select', 'data-log': r.id + '-mat', 'aria-label': t('log.mat', { id: r.id }) }, [el('option', { value: '', text: t('ask.pick') }), ...TABLE.filter(x => x !== 'water').map(x => el('option', { value: x, text: t('mat.' + x) }))]);
        s.value = r.mat; s.addEventListener('change', () => { r.mat = s.value; });
        side.log.append(el('div', { class: 'dd-logrow' }, [el('b', { text: r.id }), mi, vi, di, calc]), el('div', { class: 'dd-logmat' }, [el('label', { for: sid, text: t('log.is', { id: r.id }) }), s, el('span', { class: 'dd-mark', 'data-mark': r.id })]));
      });
      side.table.replaceChildren(el('tbody', {}, TABLE.map(id => el('tr', {}, [el('td', { text: t('mat.' + id) }), el('td', { text: fmtD(M.RHO[id]) })]))));
    }
    function checkLog() {
      checked = rows.map(r => { const c = B.crates.find(k => k.id === r.id); return { id: r.id, ok: !!r.mat && r.mat === c.mat, empty: !r.mat }; });
      side.log.querySelectorAll('[data-mark]').forEach(m => { const k = checked.find(x => x.id === m.dataset.mark); m.textContent = k.empty ? '' : k.ok ? '✓ ' + t('log.right') : '✗ ' + t('log.wrong'); m.className = 'dd-mark ' + (k.empty ? '' : k.ok ? 'ok' : 'no'); });
      const n = checked.filter(x => x.ok).length;
      side.logOut.textContent = t('log.score', { n, of: rows.length });
      ctx.announce(side.logOut.textContent);
    }
    function logText() {
      return [[t('table.crate'), t('table.mass', { u: UNIT_WORD[U.m] }), t('table.volume', { u: UNIT_WORD[U.V] }), t('table.density', { u: UNIT_WORD[U.rho] }), t('table.material')].join('\t')]
        .concat(rows.map(r => [r.id, r.m, r.V, r.d, r.mat ? t('mat.' + r.mat) : ''].join('\t'))).join('\n');
    }
    let chooser = null;
    function refresh() {
      if (!side.read) return;
      const s = B.solve(), c = B.crates[B.sel];
      if (!chooser || chooser.n !== B.crates.length) { side.chooserBox.replaceChildren(); chooser = ctx.seg(side.chooserBox, { label: t('ctl.which'), value: c && c.id, items: B.crates.map(k => ({ id: k.id, text: k.id })), change: id => B.select(B.crates.findIndex(k => k.id === id)) }); chooser.n = B.crates.length; }
      chooser.set(c && c.id);
      side.ctl.under.checked = !!(c && c.under); side.ctl.ruler.checked = B.ruler;
      side.tool.set(B.spout ? 'cup' : 'level');
      side.fill.disabled = !B.spout; side.emptyCup.disabled = !B.spout;
      const on = B.crates.find(k => k.where === 'scale');
      const f = c && B.foot(c);
      side.read.replaceChildren(
        el('p', { class: 'dd-out', text: t('out.level', { v: fmtV(s.level) }) }),
        el('p', { class: 'dd-out', text: on ? t('say.scale', { id: on.id, m: fmtM(on.m) }) : t('say.scaleEmpty') }),
        el('p', { class: 'dd-out', hidden: !B.spout, text: t('out.cup', { v: fmtV(B.spilled) }) }),
        el('p', { class: 'meta', 'data-k': 'ruler-out', style: 'margin:0', hidden: !B.ruler || !c, text: c ? (c.shape === 'box' ? t('out.ruler', { id: c.id, l: +(f.l * 10).toFixed(1), w: +(f.w * 10).toFixed(1), h: +(f.h * 10).toFixed(1) }) : t('ruler.oddSaid', { id: c.id })) : '' }),
        ...B.crates.map(k => el('p', { class: 'meta', style: 'margin:0', 'data-crate': k.id, text: t('crate', { id: k.id }) + ': ' + (k.where === 'tank' ? t('state.' + s.pos[k.id].state) : t('where.' + k.where)) })),
      );
    }
    build();
    B.hide.mass = true; B.hide.volume = true; B.hide.density = true;
    setWhich(classCode ? 'random' : 'one');
    if (classCode) side.set.set('random');
    B.start();
    return {
      stop() { ctx.stageEl.stop(); }, bench: B,
      /** A challenge's unknowns: [{ mat, V, dims, shape }]; tool 'cup' starts full to the spout. */
      set(o) {
        // a challenge's own unknowns: no set to change, and the tools and the log first
        if (o.unknowns) { unknowns(o.unknowns); which = 'challenge'; side.mystery.hidden = true; ctx.side.insertBefore(side.logPanel, ctx.side.children[1] || null); ctx.side.insertBefore(side.tools, side.logPanel); } if (o.tool) { side.tool.set(o.tool); B.setSpout(o.tool === 'cup'); } },
      ask: A.ask, answers: A.get,
      rows: () => rows.map(r => ({ ...r })),
      state: () => ({ crates: B.crates.map(c => ({ id: c.id, mat: c.mat, V: c.V, m: c.m })), rows: rows.map(r => ({ ...r })), spilled: B.spilled }),
      debug: () => Object.assign(B.debug(), { screen: 'customs', which, code, classCode, rows: rows.map(r => ({ ...r })), checked, answers: A.all(), log: logText() }),
    };
  }

  // ------------------------------------------------------------------------------------------------ challenges
  const num = (i, k) => i.answers(k);
  const randSeed = () => 1 + Math.floor(Math.random() * 999999);
  const pickOf = (rand, list) => list[Math.floor(rand() * list.length)];
  const KGL = 'kg/L';
  const FLOATSINK = ['ice', 'brick', 'rubber', 'wax', 'oak', 'plastic'];
  const ORDER = ['first', 'second', 'third', 'fourth'];

  const LEVELS = [
    // 1. Weigh and measure: the brick crate's density, from the scale and the water (or the ruler)
    { id: 'weigh', screen: 'the-pier',
      setup: (ctx, i) => { i.set({ crates: [{ mat: 'brick', V: 3 }], lock: { mat: true, size: true, count: true }, hide: { mass: true, volume: true, density: true } }); i.ask([{ key: 'd', label: ctx.t('ask.density', { u: KGL }), num: true }]); },
      check: (ctx, i) => {
        const s = i.state(), d = num(i, 'd');
        if (!s.measured.weighed.A) return { ok: false, text: ctx.t('check.weigh') };
        if (!s.measured.sunk.A && !s.measured.ruled.A) return { ok: false, text: ctx.t('check.measureV') };
        if (d == null) return { ok: false, text: ctx.t('check.typeD') };
        return M.near(d, 2, 0.03) ? { ok: true, text: ctx.t('ok.weigh') } : { ok: false, text: ctx.t('check.divide') };
      } },
    // 2. Same stuff, new size: a pine crate twice as big; its density?
    { id: 'twice', screen: 'the-pier',
      setup: (ctx, i) => { i.set({ crates: [{ mat: 'pine', V: 3 }], lock: { mat: true, count: true } }); i.ask([{ key: 'way', label: ctx.t('ask.twice'), choices: [{ id: 'up', text: ctx.t('way.up') }, { id: 'same', text: ctx.t('way.same') }, { id: 'down', text: ctx.t('way.down') }] }]); },
      check: (ctx, i) => {
        const c = i.state().crates[0], w = i.answers('way');
        if (Math.abs(c.V - 6) > 0.06) return { ok: false, text: ctx.t('check.twiceV') };
        if (!w) return { ok: false, text: ctx.t('check.pickAll') };
        return w === 'same' ? { ok: true, text: ctx.t('ok.twice') } : { ok: false, text: ctx.t('check.twiceD') };
      } },
    // 3. Float or sink? Predict six, then test them
    { id: 'floatsink', screen: 'the-pier',
      setup: (ctx, i) => { i.set({ crates: [{ mat: 'ice', V: 3 }], hide: { density: true } }); i.ask(FLOATSINK.map(m => ({ key: m, label: ctx.t('mat.' + m), choices: [{ id: 'floats', text: ctx.t('pred.floats') }, { id: 'sinks', text: ctx.t('pred.sinks') }] }))); },
      check: (ctx, i) => {
        if (FLOATSINK.some(m => !i.answers(m))) return { ok: false, text: ctx.t('check.pickAll') };
        const wrong = FLOATSINK.find(m => i.answers(m) !== M.floats(M.RHO[m]));
        return wrong ? { ok: false, text: ctx.t('check.floatsink', { name: ctx.t('mat.' + wrong) }) } : { ok: true, text: ctx.t('ok.floatsink') };
      } },
    // 4. Same mass, different size: order the four by volume
    { id: 'samemass', screen: 'matched-sets',
      setup: (ctx, i) => { i.set({ which: 'mass' }); const opts = ['A', 'B', 'C', 'D'].map(id => ({ id, text: id })); i.ask(ORDER.map(k => ({ key: k, label: ctx.t('ask.order.' + k), select: opts }))); },
      check: (ctx, i) => {
        const got = ORDER.map(k => i.answers(k));
        if (got.some(x => !x)) return { ok: false, text: ctx.t('check.pickAll') };
        const want = i.state().crates.slice().sort((a, b) => b.V - a.V).map(c => c.id);
        return got.join() === want.join() ? { ok: true, text: ctx.t('ok.samemass', { list: want.join(', ') }) } : { ok: false, text: ctx.t('check.order') };
      } },
    // 5. Odd one out: the same volume; which floats, and why?
    { id: 'oddone', screen: 'matched-sets',
      setup: (ctx, i) => { i.set({ which: 'volume' }); i.ask([{ key: 'which', label: ctx.t('ask.which'), choices: ['A', 'B', 'C', 'D'].map(id => ({ id, text: id })) }, { key: 'why', label: ctx.t('ask.why'), choices: [{ id: 'less', text: ctx.t('why.less') }, { id: 'bigger', text: ctx.t('why.bigger') }, { id: 'shape', text: ctx.t('why.shape') }] }]); },
      check: (ctx, i) => {
        const w = i.answers('which'), y = i.answers('why');
        if (!w || !y) return { ok: false, text: ctx.t('check.pickAll') };
        const floater = i.state().crates.find(c => c.rho < 1);
        if (w !== floater.id) return { ok: false, text: ctx.t('check.oddWhich') };
        return y === 'less' ? { ok: true, text: ctx.t('ok.oddone', { id: floater.id }) } : { ok: false, text: ctx.t('check.oddWhy') };
      } },
    // 6. Cut in half: predict each half's mass, volume and density
    { id: 'halves', screen: 'the-pier',
      setup: (ctx, i) => { i.set({ crates: [{ mat: 'oak', V: 4 }], lock: { mat: true, count: true } }); i.ask([{ key: 'm', label: ctx.t('ask.halfM'), num: true }, { key: 'V', label: ctx.t('ask.halfV'), num: true }, { key: 'd', label: ctx.t('ask.halfD'), num: true }]); },
      check: (ctx, i) => {
        const m = num(i, 'm'), V = num(i, 'V'), d = num(i, 'd');
        if (m == null || V == null || d == null) return { ok: false, text: ctx.t('check.answerAll') };
        if (!M.near(m, 1.5)) return { ok: false, text: ctx.t('check.halfM') };
        if (!M.near(V, 2)) return { ok: false, text: ctx.t('check.halfV') };
        return M.near(d, 0.75) ? { ok: true, text: ctx.t('ok.halves') } : { ok: false, text: ctx.t('check.halfD') };
      } },
    // 7. Match the mark: your own crate as dense as titanium
    { id: 'titanium', screen: 'the-pier',
      setup: (ctx, i) => { i.set({ crates: [{ mat: 'own', V: 4, m: 2 }], lock: { mat: true, count: true } }); },
      check: (ctx, i) => {
        const c = i.state().crates[0];
        return M.near(c.rho, M.RHO.titanium, 0.02) ? { ok: true, text: ctx.t('ok.titanium', { m: c.m.toFixed(2), V: c.V.toFixed(2) }) } : { ok: false, text: ctx.t(c.rho < M.RHO.titanium ? 'check.tiUp' : 'check.tiDown') };
      } },
    // 8. Find water's density: your own crate that stays where it is put under water
    { id: 'water', screen: 'the-pier',
      setup: (ctx, i) => { i.set({ crates: [{ mat: 'own', V: 4, m: 2 }], lock: { mat: true, count: true }, hide: { water: true } }); i.ask([{ key: 'd', label: ctx.t('ask.density', { u: KGL }), num: true }]); },
      check: (ctx, i) => {
        const c = i.state().crates[0], d = num(i, 'd');
        if (c.where !== 'tank') return { ok: false, text: ctx.t('check.inTank') };
        if (c.state !== 'hangs') return { ok: false, text: ctx.t(c.state === 'floats' ? 'check.hangUp' : 'check.hangDown') };
        if (d == null) return { ok: false, text: ctx.t('check.typeD') };
        return M.near(d, 1, 0.02) ? { ok: true, text: ctx.t('ok.water') } : { ok: false, text: ctx.t('check.waterD') };
      } },
    // 9. Read the line: which line is copper's, and its density from the slope (a new graph each time)
    (() => {
      const L = { id: 'readline', screen: 'graph' };
      L.goal = t => {
        const rand = M.rng(randSeed()), others = ['pine', 'oak', 'brick', 'aluminum', 'glass'];
        const a = others.splice(Math.floor(rand() * others.length), 1)[0], b = others.splice(Math.floor(rand() * others.length), 1)[0];
        const mats = [a, b, 'copper'].sort(() => rand() - 0.5), letters = ['P', 'Q', 'R'], letter = {};
        mats.forEach((m, k) => { letter[m] = letters[k]; });
        L.q = { mats, letter, points: mats.flatMap(m => [{ mat: m, V: 1 + Math.floor(rand() * 3) }, { mat: m, V: 4 + Math.floor(rand() * 3) }]) };
        return t('goal.readline');
      };
      L.setup = (ctx, i) => { i.set({ mystery: { letter: L.q.letter }, points: L.q.points }); i.ask([{ key: 'which', label: ctx.t('ask.copper'), choices: ['P', 'Q', 'R'].map(id => ({ id, text: id })) }, { key: 'd', label: ctx.t('ask.slope', { u: KGL }), num: true }]); };
      L.check = (ctx, i) => {
        const w = i.answers('which'), d = num(i, 'd');
        if (!w || d == null) return { ok: false, text: ctx.t('check.answerAll') };
        if (w !== L.q.letter.copper) return { ok: false, text: ctx.t('check.copper') };
        return M.near(d, M.RHO.copper, 0.03) ? { ok: true, text: ctx.t('ok.readline', { id: w }) } : { ok: false, text: ctx.t('check.slope') };
      };
      return L;
    })(),
    // 10. Unit swap: a density in kg/L written in g/cm³ and kg/m³ (a new material each time)
    (() => {
      const L = { id: 'units', screen: 'the-pier' };
      L.goal = t => { const rand = M.rng(randSeed()); L.q = pickOf(rand, ['aluminum', 'oak', 'brick', 'glass', 'iron', 'copper', 'ice', 'plastic']); return t('goal.units', { name: t('mat.' + L.q), d: M.RHO[L.q].toFixed(2) }); };
      L.setup = (ctx, i) => { i.set({ crates: [{ mat: L.q, V: 2 }], hide: { density: true } }); i.ask([{ key: 'g', label: ctx.t('ask.gcm3'), num: true }, { key: 'k', label: ctx.t('ask.kgm3'), num: true }]); };
      L.check = (ctx, i) => {
        const g = num(i, 'g'), k = num(i, 'k'), r = M.RHO[L.q];
        if (g == null || k == null) return { ok: false, text: ctx.t('check.answerAll') };
        if (!M.near(g, r, 0.005)) return { ok: false, text: ctx.t('check.gcm3') };
        return M.near(k, r * 1000, 0.005) ? { ok: true, text: ctx.t('ok.units', { g: r.toFixed(2), k: Math.round(r * 1000) }) } : { ok: false, text: ctx.t('check.kgm3') };
      };
      return L;
    })(),
    // 11. Rock volume: no straight sides, so the overflow cup (a new rock each time)
    (() => {
      const L = { id: 'rock', screen: 'customs' };
      L.goal = t => { const rand = M.rng(randSeed()); L.V = Math.round((1.2 + rand() * 2.2) * 20) / 20; return t('goal.rock'); };
      L.setup = (ctx, i) => { i.set({ unknowns: [{ mat: 'rock', V: L.V, shape: 'lump' }], tool: 'cup' }); i.ask([{ key: 'v', label: ctx.t('ask.rockV'), num: true }]); };
      L.check = (ctx, i) => {
        const v = num(i, 'v');
        if (v == null) return { ok: false, text: ctx.t('check.typeV') };
        if (M.near(v, L.V, 0.02) && v < 20) return { ok: false, text: ctx.t('check.inmL') };
        return M.near(v, L.V * 1000, 0.02) ? { ok: true, text: ctx.t('ok.rock', { v: Math.round(L.V * 1000) }) } : { ok: false, text: ctx.t('check.rockV') };
      };
      return L;
    })(),
    // 12. Layer it: an ice cube that stops between the oil and the water
    { id: 'layerit', screen: 'layers',
      setup: (ctx, i) => { i.set({ pick: 'ice' }); },
      check: (ctx, i) => {
        const s = i.state(), ice = s.dropped.find(d => d.id === 'ice');
        if (!s.layers.some(l => l.id === 'oil') || !s.layers.some(l => l.id === 'water')) return { ok: false, text: ctx.t('check.layerPour') };
        if (!ice) return { ok: false, text: ctx.t('check.layerDrop') };
        return ice.layer === 'water' && ice.above === 'oil' ? { ok: true, text: ctx.t('ok.layerit') } : { ok: false, text: ctx.t('check.layerWhere') };
      } },
    // 13. Float the egg: salt the water just enough
    { id: 'egg', screen: 'layers',
      setup: (ctx, i) => { i.set({ pours: ['water'], dropped: ['egg'], pick: 'egg', salt: 0 }); },
      check: (ctx, i) => {
        const s = i.state(), egg = s.dropped.find(d => d.id === 'egg');
        if (!egg || !s.layers.some(l => l.id === 'water')) return { ok: false, text: ctx.t('check.eggSetup') };
        if (egg.at !== 'top') return { ok: false, text: ctx.t('check.eggSinks') };
        return s.salt <= 120 ? { ok: true, text: ctx.t('ok.egg', { g: s.salt }) } : { ok: false, text: ctx.t('check.eggMuch') };
      } },
    // 14. Packed tight: which crate's particles are closer together? (new crates each time)
    (() => {
      const L = { id: 'packed', screen: 'zoom-in' };
      L.goal = t => { const rand = M.rng(randSeed()), pool = ['cork', 'pine', 'ice', 'brick', 'aluminum', 'iron', 'lead', 'gold']; const a = pool.splice(Math.floor(rand() * pool.length), 1)[0]; let b; do { b = pickOf(rand, pool); } while (Math.abs(M.RHO[a] - M.RHO[b]) < 0.4 * Math.min(M.RHO[a], M.RHO[b])); L.q = [a, b]; return t('goal.packed'); };
      L.setup = (ctx, i) => { i.set({ box: [{ mat: L.q[0], V: 4 }, { mat: L.q[1], V: 4 }], hidden: true }); i.ask([{ key: 'which', label: ctx.t('ask.tighter'), choices: [{ id: 'X', text: 'X' }, { id: 'Y', text: 'Y' }] }]); };
      L.check = (ctx, i) => {
        const w = i.answers('which'); if (!w) return { ok: false, text: ctx.t('check.pickAll') };
        const right = M.RHO[L.q[0]] > M.RHO[L.q[1]] ? 'X' : 'Y';
        return w === right ? { ok: true, text: ctx.t('ok.packed', { id: right }) } : { ok: false, text: ctx.t('check.packed') };
      };
      return L;
    })(),
    // 15 and 16. Customs cases: name the unknowns with the log and the table (new ones each time)
    ...[['case1', 3, 0], ['case2', 2, 2]].map(([id, n, shapes]) => {
      const L = { id, screen: 'customs' };
      L.goal = t => { L.set = M.mysterySet(randSeed(), n, shapes); return t('goal.' + id); };
      L.setup = (ctx, i) => { i.set({ unknowns: L.set, tool: shapes ? 'cup' : 'level' }); };
      L.check = (ctx, i) => {
        const rows = i.rows();
        if (rows.some(r => !r.mat)) return { ok: false, text: ctx.t('check.nameAll') };
        const wrong = rows.find((r, k) => r.mat !== L.set[k].mat);
        return wrong ? { ok: false, text: ctx.t('check.case', { id: wrong.id }) } : { ok: true, text: ctx.t('ok.case', { list: rows.map(r => r.id + ' ' + ctx.t('mat.' + r.mat)).join(', ') }) };
      };
      return L;
    }),
  ];

  Lab.app({
    id: 'density-dock',
    title: (() => { const l = (typeof BRB !== 'undefined' && BRB.user && BRB.user.lang) || 'en'; return (I18N[l] || I18N[l.split('-')[0]] || {}).title || I18N.en.title; })(),
    strings: I18N,
    about: ABOUT,
    hero,
    screens: [
      { id: 'the-pier', icon: '⚓', mount: pier },
      { id: 'matched-sets', icon: '📦', mount: sets },
      { id: 'graph', icon: '📈', mount: graph },
      { id: 'layers', icon: '🧃', mount: layersScreen },
      { id: 'zoom-in', icon: '🔬', mount: zoom },
      { id: 'customs', icon: '🕵️', mount: customs },
    ],
    levels: LEVELS,
  });
})();
