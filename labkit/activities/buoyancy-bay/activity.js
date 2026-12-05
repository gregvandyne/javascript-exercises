// Buoyancy Bay (labkit/activities/buoyancy-bay): the forces on things in a liquid, at the harbor's test basin.
// Screens: Pairs (two crates with the same mass, volume or density; floor scales outside and on the basin's bottom; a
// hanging spring scale; weight, buoyant and contact arrows; stacking; the part under), Open water (one crate or two, any
// material, mass and volume or density and volume, any liquid, the net force and the crate speeding up or slowing,
// a density line, icebergs), Overflow (the liquid pushed aside runs into a cup on a scale: its weight is the buoyant
// force; gravity on other worlds; the dunk graph), Shapes (nine shapes of one material, their volume, the part under, a
// tipping view), Dive (a bottle you fill to float, sink or hover; a small submarine with ballast tanks and a target
// depth), Cargo (an aluminum boat with a crate, three sizes, load lines, a crane, flooding, the most it carries),
// Pressure (a probe and gauge, pressure arrows on a crate's faces adding up to the buoyant force) and Sky (air is a
// fluid too: helium, a balloon of air and a hot air balloon). Nineteen challenges. Everything the pointer does, the side
// panel or the keys do too.
// The physics is labkit/models/fluids.js (Fluids here); the shell is labkit/core/lab.js (Lab).
/* global Lab, Fluids, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const F = Fluids;
  const LIT = F.L, KGL = 1000;
  const MINUS = '−';
  const COL = { weight: '#D9503F', buoyant: '#2F7BC4', contact: '#7B4FC9', pull: '#1F9D63', net: '#B07A00', push: '#7B4FC9' };
  const LIQ_COLOR = { petrol: '#E9D98A', oil: '#D9B23C', fresh: '#5FB8F0', sea: '#2E86C1', honey: '#E3A33A', mercury: '#A9B2BC', own: '#7FA6C9', mystery: '#A08BD0', fluidA: '#B98BD0', fluidB: '#8FD0B9' };
  const MAT_COLOR = { foam: '#F1EEE6', cork: '#C89B6A', pine: '#E3C08A', oak: '#A87442', ice: '#D6F0FA', wax: '#F2E6C2', rubber: '#4A4A4A',
    brick: '#B5523B', aluminum: '#C3CAD2', iron: '#6E737A', silver: '#D9DDE2', lead: '#5D6670', gold: '#E6B422', platinum: '#CFD3D6', own: '#9A9A9A',
    pvc: '#E8EEF2', concrete: '#A7A39A', pyrite: '#C9B037', steel: '#8A9099', copper: '#C8743A', tantalum: '#8C8F9A',
    mysR: '#7E57C2', mysS: '#26A69A', mysV: '#AB47BC', mysW: '#9CCC65', mysX: '#5C6BC0', mysY: '#EC407A' };
  const WOOD = { pine: 1, oak: 1, cork: 1 };
  const LIQUIDS = ['petrol', 'oil', 'fresh', 'sea', 'honey', 'mercury', 'own'];
  const LIQUIDS_MYSTERY = LIQUIDS.concat(['fluidA', 'fluidB']);
  const MATS_OPEN = ['foam', 'cork', 'pine', 'oak', 'ice', 'wax', 'pvc', 'rubber', 'brick', 'aluminum', 'iron', 'own', 'mysR', 'mysS'];
  const MATS_SHAPES = ['foam', 'pine', 'oak', 'ice', 'wax', 'pvc', 'rubber', 'brick', 'aluminum', 'iron'];
  const MATS_CARGO = ['pine', 'pvc', 'brick', 'aluminum', 'pyrite', 'steel', 'silver', 'lead', 'gold', 'tantalum', 'platinum', 'own', 'mysX', 'mysY'];
  const FILL_IDS = ['petrol', 'oil', 'water', 'sand', 'concrete', 'copper', 'own', 'mysV', 'mysW'];
  const WORLDS = ['moon', 'mars', 'earth', 'jupiter', 'mystery', 'own'];

  // ------------------------------------------------------------------------------------------------ small helpers
  let palAt = 0, pal = null;
  function colors() {
    const now = performance.now();
    if (pal && now - palAt < 500) return pal;
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    const bg = v('--bg') || '#F4F1E6', n = parseInt(bg.slice(1), 16);
    const lum = ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255;
    pal = { card: v('--card'), card2: v('--card-2'), line: v('--line'), text: v('--text'), muted: v('--muted'), bg, dark: lum < 0.5 };
    palAt = now;
    return pal;
  }
  const fix = (x, d) => (Math.round(x * 10 ** d) / 10 ** d).toFixed(d).replace('-', MINUS).replace(/^−0(\.0+)?$/, '0$1');
  const fN = x => (Math.abs(x) < 0.005 ? '0' : fix(x, Math.abs(x) >= 100 ? 0 : Math.abs(x) < 1 ? 2 : 1));   // newtons
  const fL = v => fix(v / LIT, v / LIT >= 100 ? 1 : 2);           // m³ -> liters
  const fD = rho => fix(rho / KGL, 2);                            // kg/m³ -> kg/L
  /** A density in words, or "?" for a lettered mystery material or liquid (finding it is the point). */
  const dOf = (id, rho) => (F.isMystery(id) ? '?' : fD(rho));
  const fKg = m => fix(m, m >= 100 ? 0 : m >= 10 ? 1 : 2);
  const pct = x => Math.round(x * 100);
  const readNum = s => { const v = parseFloat(String(s || '').replace(',', '.').replace(MINUS, '-')); return Number.isFinite(v) ? v : null; };
  const randFor = () => F.rng(Math.floor(Math.random() * 4294967296));
  /** A density's shade (once a Pairs crate is changed): light yellow for low, deep blue for high (0.1 to 3 kg/L). */
  function densityShade(rho) {
    const t = Math.max(0, Math.min(1, Math.log(rho / 100) / Math.log(30)));
    const a = [255, 226, 122], b = [30, 79, 168];
    return '#' + a.map((x, i) => Math.round(x + (b[i] - x) * t).toString(16).padStart(2, '0')).join('');
  }

  /** Answer boxes for a challenge (the side panel's top): a text box, or a choice. answers() gives each one's text or id. */
  function asker(ctx) {
    let get = [], segs = [];
    return {
      ask(fields) {
        const t = ctx.t, el = ctx.el;
        const pnl = el('section', { class: 'panel bb-ask' }, [el('h3', { text: t('ask.title') })]);
        get = fields.map(o => {
          if (o.choices) {
            let v = '';
            const wrap = el('div', { class: 'bb-field', role: 'group', 'aria-label': o.label }, [el('span', { text: o.label })]);
            pnl.appendChild(wrap);
            ctx.seg(wrap, { label: o.label, value: null, items: o.choices, change: id => { v = id; if (o.change) o.change(id); } });
            segs.push(wrap);
            return () => v;
          }
          const id = 'a-' + Math.random().toString(36).slice(2, 7);
          const i = el('input', { id, type: 'text', inputmode: 'decimal', autocomplete: 'off', class: 'bb-ans', 'data-ask': o.key || '' });
          pnl.appendChild(el('label', { for: id, class: 'bb-field' }, [el('span', { text: o.label }), i]));
          return () => i.value.trim();
        });
        ctx.side.insertBefore(pnl, ctx.side.children[1] || null);
      },
      answers: () => get.map(g => g()),
      /** A choice can be locked once it has been tested (a prediction stays a prediction). */
      lock(on) { segs.forEach(w => w.querySelectorAll('button').forEach(b => { b.disabled = on; })); },
    };
  }
  /** A panel of on/off boxes: keys -> show[key]. */
  function showBoxes(ctx, into, show, keys, then) {
    const out = {};
    keys.forEach(k => { out[k] = ctx.check(into, ctx.t('show.' + k), show[k], v => { show[k] = v; then && then(); }); out[k].dataset.k = 'show-' + k; });
    return out;
  }
  /** A labelled seg in a panel. */
  function segIn(ctx, into, label, ids, value, change, word) {
    const wrap = ctx.el('div', { class: 'bb-field', role: 'group', 'aria-label': label }, [ctx.el('span', { text: label })]);
    into.appendChild(wrap);
    const s = ctx.seg(wrap, { label, value, items: ids.map(id => ({ id, text: ctx.t((word || '') + id) })), change });
    wrap.querySelectorAll('button').forEach((b, i) => { b.dataset.v = ids[i]; });
    s.wrap = wrap;
    s.enable = on => wrap.querySelectorAll('button').forEach(b => { b.disabled = !on; });
    return s;
  }
  /** A slider that knows its row (to hide it). */
  function slide(ctx, into, o) {
    const s = ctx.slider(into, o);
    s.row = s.input.closest('.slider');
    s.input.dataset.k = o.k || '';
    return s;
  }
  const show = (node, on) => { if (node) node.hidden = !on; };

  // ------------------------------------------------------------------------------------------------ arrows
  /**
   * Force arrows on a body at (cx, cy) (screen px): each { kind, value (N, up +), from: 'centre' | 'bottom' | 'top' }.
   * The length is value × scale px (cut short past 40 % of the stage, drawn dashed there).
   */
  function arrows(c, D, list, geo, opt) {
    const max = opt.max || 220, lo = opt.top == null ? 0 : opt.top, hi = opt.bottom == null ? 1e9 : opt.bottom;
    list.forEach(a => {
      if (!a.value || Math.abs(a.value) < 1e-6) return;
      const up = a.value > 0, x = geo.cx + (a.dx || 0), y0 = a.from === 'bottom' ? geo.bottom : a.from === 'top' ? geo.top : geo.cy;
      // (never past the stage's edge: a long arrow is cut short there, its end dashed)
      const room = Math.max(14, up ? y0 - lo - 26 : hi - y0 - 26);
      const len0 = Math.abs(a.value) * opt.scale, len = Math.min(max, room, Math.max(10, len0));
      const y1 = y0 + (up ? -len : len);
      D.arrow(c, x, y0, x, y1, COL[a.kind], 5);
      if (len0 > len + 0.5) { c.save(); c.setLineDash([3, 4]); c.strokeStyle = COL[a.kind]; c.lineWidth = 2; c.beginPath(); c.moveTo(x - 8, y1 + (up ? 10 : -10)); c.lineTo(x + 8, y1 + (up ? 10 : -10)); c.stroke(); c.restore(); }
      if (opt.labels !== false) {
        const label = opt.t('arrow.' + a.kind) + (opt.values && !a.hideValue ? ' ' + fN(Math.abs(a.value)) + ' N' : '');
        D.pill(c, x + (a.labelDx || 0), y1 + (up ? -12 : 12), label, COL[a.kind], { size: 11 });
      }
    });
  }

  // ------------------------------------------------------------------------------------------------ the hero
  function hero(c, w, h, time) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#3C7FC9'); g.addColorStop(0.55, '#7FC3EE'); g.addColorStop(1, '#1F5E91');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const sea = h * 0.58;
    // the bay
    const sg = c.createLinearGradient(0, sea, 0, h);
    sg.addColorStop(0, '#2E86C1'); sg.addColorStop(1, '#123E66');
    c.fillStyle = sg; c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) c.lineTo(x, sea + Math.sin(x / 40 + time * 1.4) * 3);
    c.lineTo(w, h); c.closePath(); c.fill();
    const cx = w > 560 ? w * 0.7 : w * 0.5, bob = Math.sin(time * 1.6) * 4;
    // a buoy (red and white), half under
    const bx = cx - Math.min(150, w * 0.2), by = sea + bob;
    c.save(); c.beginPath(); c.rect(0, 0, w, by); c.clip();
    Lab.draw.sphere(c, bx, by, 26, '#E8503A', { shadow: false }); c.restore();
    c.save(); c.globalAlpha = 0.55; c.beginPath(); c.rect(0, by, w, h); c.clip(); Lab.draw.sphere(c, bx, by, 26, '#E8503A', { shadow: false }); c.restore();
    c.fillStyle = '#fff'; c.fillRect(bx - 3, by - 58, 6, 34);
    // a cargo boat, a crate on it
    const kx = cx + Math.min(60, w * 0.08), ky = sea + Math.sin(time * 1.6 + 1) * 3;
    c.fillStyle = '#C3CAD2'; c.beginPath(); c.moveTo(kx - 80, ky - 26); c.lineTo(kx + 90, ky - 26); c.lineTo(kx + 70, ky + 14); c.lineTo(kx - 64, ky + 14); c.closePath(); c.fill();
    c.strokeStyle = '#141414'; c.lineWidth = 2; c.stroke();
    Lab.draw.rr(c, kx - 30, ky - 62, 44, 36, 4); c.fillStyle = '#A87442'; c.fill(); c.stroke();
    // a load line on the hull
    c.strokeStyle = '#FFD23F'; c.lineWidth = 3; c.beginPath(); c.moveTo(kx + 20, ky - 6); c.lineTo(kx + 50, ky - 6); c.stroke();
    // bubbles
    for (let i = 0; i < 6; i++) { const yy = h - ((time * 30 + i * 37) % (h - sea)); c.beginPath(); c.arc(cx + 120 + Math.sin(i + time) * 6, yy, 3 + (i % 3), 0, Math.PI * 2); c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 1.5; c.stroke(); }
    const shade = c.createLinearGradient(0, h * 0.5, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.3)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
  }

  // ================================================================================================ the test basin
  // Pairs, Open water, Overflow and Shapes share one basin on the quay: the quay to the left (a floor scale on it), the
  // glass basin (a floor scale on its bottom), a rail above with a hanging spring scale, and on Overflow a spout and a
  // cup on its own scale to the right. Bodies move up and down by the model's step(); a body resting on another is
  // carried by it (their push on each other counted), and one dropped near the hook hangs from it.
  function basin(ctx, cfg) {
    const t = ctx.t, D = ctx.draw;
    const tank = { x0: 0.65, x1: 1.45, floor: 0.02, top: 0.56, deep: 0.3 };
    tank.area = (tank.x1 - tank.x0) * tank.deep;
    const W = {
      tank, g: F.GRAVITY.earth, liquid: 'fresh', rho: F.FLUIDS.fresh, ownRho: 1500, liquidL: cfg.liquidL || 100,
      overflow: !!cfg.overflow, spout: 0.44, cupV: 0,
      scales: cfg.scales ? [{ id: 'out', x: 0.38, w: 0.16, h: 0.03, reading: 0 }, { id: 'in', x: 1.05, w: 0.16, h: 0.03, reading: 0 }] : [],
      hook: cfg.hook ? { x: 1.05, drop: 0.12, rail: 0.95, reading: 0 } : null,
      bodies: [], lv: 0.44, time: 0,
      show: Object.assign({ weight: true, buoyant: true, contact: true, pull: true, net: false, values: true, percent: true, marks: true, level: true }, cfg.show || {}),
      hide: {},                 // what a challenge hides: { buoyant, percent, guess }
      guess: null,              // Open water's Balanced: the student's own buoyant arrow (N)
      zoom: 1, sel: 0, tested: {},
    };
    if (W.overflow) { W.liquidL = (W.spout - tank.floor) * tank.area / LIT; W.cup = { x: 1.66, w: 0.22, h: 0.3, reading: 0 }; }
    const worldW = W.overflow ? 1.84 : 1.5, below = 0.16, worldH = (cfg.hook ? 0.98 : 0.6) + below;
    let geo = null, drag = null, onChange = cfg.onChange || (() => {});

    // ---------------------------------------------------------------------------------- bodies
    /** A body: a crate (a cube of volume V) or a shape (kind, w, h), of a material (rho kg/m³). */
    function body(id, o) {
      const b = { id, label: o.label || id, mat: o.mat || 'pine', rho: o.rho || F.MATERIALS[o.mat || 'pine'], x: o.x || 0.13, y: 0, v: 0, held: false, hung: false, shaded: false, seen: {}, f: null };
      setShape(b, o);
      W.bodies.push(b);
      return b;
    }
    function setShape(b, o) {
      if (o.rho != null) b.rho = o.rho;
      if (o.mat) b.mat = o.mat;
      const kind = o.kind || (b.shp && b.shp.kind) || 'box';
      if (o.V != null || !b.shp || o.kind || o.w || o.h) {
        if (o.w || o.h || (o.kind && o.kind !== 'box') || (b.shp && b.shp.kind !== 'box' && o.V == null)) {
          const w = o.w || b.shp.w, h = o.h || b.shp.h;
          b.shp = F.shape(kind, w, h);
        } else b.shp = F.crate(o.V != null ? o.V : b.shp.V);
      }
      b.m = b.rho * b.shp.solid;
      let hw = 0; for (let i = 0; i <= 40; i++) hw = Math.max(hw, b.shp.r(b.shp.h * i / 40));
      b.hw = b.shp.kind === 'log' || b.shp.kind === 'box' ? b.shp.w / 2 : hw;
    }
    const isIn = b => b.x > tank.x0 && b.x < tank.x1;
    const where = b => (b.hung ? 'hook' : isIn(b) ? 'basin' : 'quay');
    const ownB = b => (isIn(b) && W.lv > b.y ? W.rho * b.shp.under(W.lv - b.y) * W.g : 0);
    const vUnder = b => (isIn(b) && W.lv > b.y ? b.shp.under(W.lv - b.y) : 0);
    const hookEnd = () => W.hook.rail - 0.14 - W.hook.drop;
    const hookBottom = b => hookEnd() - 0.02 - b.shp.h;

    function level() {
      if (W.overflow) return W.spout;
      let lv = W.lv || tank.floor + W.liquidL * LIT / tank.area;
      for (let i = 0; i < 6; i++) {
        let v = W.liquidL * LIT;
        W.bodies.forEach(b => { if (isIn(b) && lv > b.y) v += b.shp.under(lv - b.y); });
        lv = tank.floor + v / tank.area;
      }
      return lv;
    }
    function supportOf(b) {
      const inside = isIn(b);
      let best = { y: inside ? tank.floor : 0, kind: inside ? 'floor' : 'ground', ref: null };
      const take = (y, kind, ref) => { if (y > best.y + 1e-9) best = { y, kind, ref }; };
      W.scales.forEach(s => { if ((s.id === 'in') === inside && Math.abs(b.x - s.x) <= s.w / 2) take((inside ? tank.floor + (s.lift || 0) : 0) + s.h, 'scale', s); });
      W.bodies.forEach(o => {
        if (o === b || o.held || isIn(o) !== inside) return;
        if (Math.abs(b.x - o.x) < (b.hw + o.hw) * 0.8 && o.y + o.shp.h <= b.y + 0.004) take(o.y + o.shp.h, 'body', o);
      });
      if (b.hung && W.hook) take(hookBottom(b), 'hook', W.hook);
      return best;
    }

    function stepWorld(dt) {
      W.lv = level();
      W.scales.forEach(s => { s.reading = 0; });
      if (W.hook) W.hook.reading = 0;
      const free = W.bodies.filter(b => !b.held);
      free.forEach(b => { b.sup = supportOf(b); b.carrier = null; });
      free.forEach(b => {
        const s = b.sup;
        if (s.kind === 'body' && b.y - s.y < 0.003 && b.m * W.g - ownB(b) > 0) b.carrier = s.ref;
      });
      const rootOf = b => { let r = b, k = 0; while (r.carrier && k++ < 5) r = r.carrier; return r; };
      const groups = new Map();
      free.forEach(b => { const r = rootOf(b); if (!groups.has(r)) groups.set(r, []); if (r !== b) groups.get(r).push(b); });
      groups.forEach((top, root) => {
        const all = [root].concat(top), m = all.reduce((s, b) => s + b.m, 0), offs = top.map(c => c.y - root.y);
        const comp = { m, y: root.y, v: root.v, h: root.shp.h, area: 4 * root.hw * root.hw,
          under: d => root.shp.under(d) + top.reduce((s, c, i) => s + c.shp.under(d - offs[i]), 0) };
        const inside = isIn(root);
        const r = F.step(comp, dt, { rho: W.rho, g: W.g, surface: W.lv, floor: root.sup.y, air: !inside });
        root.y = comp.y; root.v = comp.v;
        top.forEach((c, i) => { c.y = root.y + offs[i]; c.v = root.v; });
        const a = r.net / m;
        all.forEach(b => { b.f = { weight: b.m * W.g, buoyant: ownB(b), contact: 0, load: 0, pull: 0, net: b.m * a, speed: r.speed }; });
        top.slice().sort((p, q) => q.y - p.y).forEach(c => {
          const push = c.f.net + c.f.weight + c.f.load - c.f.buoyant;
          c.f.contact = push; c.carrier.f.load += push;
        });
        const sup = root.sup;
        if (sup.kind === 'hook') { root.f.pull = r.contact; W.hook.reading += r.contact; }
        else root.f.contact = r.contact;
        if (sup.kind === 'scale') { sup.ref.reading += r.contact; if (r.speed < 1e-3 && !top.length) root.seen[sup.ref.id] = r.contact; }
        if (sup.kind === 'body' && sup.ref.hung && W.hook) W.hook.reading += r.contact;
      });
      // nothing passes through another: a body pushed up from below rides up
      const order = free.slice().sort((p, q) => p.y - q.y);
      order.forEach(b => order.forEach(o => {
        if (o === b || o.y < b.y || isIn(o) !== isIn(b)) return;
        if (Math.abs(b.x - o.x) < (b.hw + o.hw) * 0.8 && b.y + b.shp.h > o.y + 1e-4 && o.y >= b.y) { o.y = b.y + b.shp.h; o.v = Math.max(o.v, b.v); }
      }));
      W.bodies.filter(b => b.held).forEach(b => { b.f = { weight: b.m * W.g, buoyant: ownB(b), contact: 0, load: 0, pull: 0, net: 0, speed: 0 }; });
      if (W.overflow) { W.cupV = W.bodies.reduce((s, b) => s + vUnder(b), 0); W.cup.reading = W.rho * W.cupV * W.g; }
      // Overflow's Equal weights: a material counts once its crate rests in the liquid with the cup filled
      W.bodies.forEach(b => { if (W.overflow && isIn(b) && b.f && b.f.speed < 1e-3 && !b.held && vUnder(b) > 0 && b.mat !== 'own') W.tested[b.mat] = true; });
      W.moving = W.bodies.some(b => b.held || (b.f && b.f.speed > 2e-3));
    }
    function settle() { for (let i = 0; i < 400; i++) stepWorld(0.05); }

    // ---------------------------------------------------------------------------------- placing
    const spots = { quay: [0.38, 0.13], basin: [1.05, 0.83, 1.27] };
    function freeSpot(list, b) {
      return list.find(x => !W.bodies.some(o => o !== b && Math.abs(o.x - x) < Math.max(0.1, o.hw + b.hw)) && !(b.hw > 0.1 && list === spots.quay && x < 0.2)) || list[0];
    }
    /** Put a body on the quay, into the basin (dropped in from just above the surface) or on the hook. */
    function put(b, to) {
      b.held = false; b.v = 0;
      if (to === 'hook' && W.hook) return hang(b);
      b.hung = false;
      if (to === 'basin') { b.x = W.overflow ? 1.05 : freeSpot(spots.basin, b); b.y = Math.max(W.lv + 0.01, tank.floor); }
      else { b.x = freeSpot(spots.quay, b); b.y = 0.3; }
      clampX(b); unOverlap(b);
      changed();
    }
    function hang(b) {
      W.bodies.forEach(o => { if (o !== b && o.hung) { o.hung = false; } });
      b.hung = true; b.held = false; b.x = W.hook.x; b.y = Math.max(hookBottom(b), 0); b.v = 0;
      changed();
    }
    /** Past the basin's left wall (or beyond its right one) a body goes into the basin; else it stays on the quay. */
    function clampX(b) {
      if (b.x >= tank.x0) b.x = Math.max(tank.x0 + b.hw + 0.005, Math.min(tank.x1 - b.hw - 0.005, b.x));
      else b.x = Math.max(b.hw + 0.01, Math.min(tank.x0 - 0.025 - b.hw, b.x));
    }
    function unOverlap(b) {
      W.bodies.forEach(o => {
        if (o === b || isIn(o) !== isIn(b) || o.held) return;
        if (Math.abs(b.x - o.x) < (b.hw + o.hw) * 0.8 && b.y < o.y + o.shp.h && b.y + b.shp.h > o.y) b.y = o.y + o.shp.h + 0.001;
      });
    }
    function changed() { W.lv = level(); onChange(); if (ctx.reduce) settle(); }

    // ---------------------------------------------------------------------------------- the layout
    function layout(w, h) {
      let top = 6;
      const goalEl = ctx.side.parentElement && ctx.side.parentElement.querySelector('.stage .goal');
      if (goalEl && stageRef.cv) { const gr = goalEl.getBoundingClientRect(), sr = stageRef.cv.getBoundingClientRect(); top = Math.max(6, gr.bottom - sr.top + 4); }
      const S = Math.max(40, Math.min((w - 12) / worldW, (h - top - 8) / worldH));
      const ox = (w - worldW * S) / 2, oy = h - 6 - below * S;
      return { w, h, S, ox, oy, top, X: x => ox + x * S, Y: y => oy - y * S, wx: px => (px - ox) / S, wy: py => (oy - py) / S };
    }
    const stageRef = { cv: null };

    // ---------------------------------------------------------------------------------- drawing
    function liquidColor() { return LIQ_COLOR[W.liquid] || LIQ_COLOR.own; }
    function bodyColor(b) { return b.shaded ? densityShade(b.rho) : MAT_COLOR[b.mat] || MAT_COLOR.own; }
    function bodyPath(c, b) {
      const { X, Y, S } = geo, s = b.shp, cx = X(b.x), y0 = Y(b.y);
      c.beginPath();
      if (s.kind === 'box') { D.rr(c, cx - s.w / 2 * S, y0 - s.h * S, s.w * S, s.h * S, Math.min(6, s.w * S * 0.1)); return; }
      if (s.kind === 'log') { const r = s.h / 2 * S; D.rr(c, cx - s.w / 2 * S, y0 - s.h * S, s.w * S, s.h * S, Math.min(r, s.w * S / 2)); return; }
      const n = 36;
      for (let i = 0; i <= n; i++) { const z = s.h * i / n; c.lineTo(cx + s.r(z) * S, y0 - z * S); }
      for (let i = n; i >= 0; i--) { const z = s.h * i / n; c.lineTo(cx - s.r(z) * S, y0 - z * S); }
      c.closePath();
    }
    function drawBody(c, b, P, alpha) {
      const { X, Y, S } = geo, s = b.shp, cx = X(b.x), y0 = Y(b.y), col = bodyColor(b);
      c.save(); c.globalAlpha = alpha == null ? 1 : alpha;
      bodyPath(c, b);
      const g = c.createLinearGradient(cx - b.hw * S, 0, cx + b.hw * S, 0);
      g.addColorStop(0, D.shade(col, 0.25)); g.addColorStop(1, D.shade(col, -0.25));
      c.fillStyle = g; c.fill();
      if (WOOD[b.mat] && !b.shaded && s.kind === 'box') {
        c.save(); c.clip(); c.strokeStyle = 'rgba(80,45,10,0.28)'; c.lineWidth = 1.5;
        for (let k = 1; k < 4; k++) { const yy = y0 - s.h * S * k / 4; c.beginPath(); c.moveTo(cx - s.w * S / 2, yy); c.lineTo(cx + s.w * S / 2, yy); c.stroke(); }
        c.restore();
      }
      if (s.kind === 'bowl') { c.fillStyle = 'rgba(0,0,0,0.25)'; c.beginPath(); c.ellipse(cx, y0 - s.h * S, s.w / 2 * S * 0.9, Math.max(2, s.w * S * 0.08), 0, 0, Math.PI * 2); c.fill(); }
      if (s.kind === 'duck') {
        // a beak and an eye on the head (the volume leaves the beak out)
        const hz = s.h * 0.8, hr = s.r(hz) * S;
        c.fillStyle = '#F08A24'; c.beginPath(); c.moveTo(cx + hr * 0.8, y0 - hz * S); c.lineTo(cx + hr * 1.8, y0 - hz * S + 3); c.lineTo(cx + hr * 0.8, y0 - hz * S + hr * 0.5); c.closePath(); c.fill();
        c.fillStyle = '#141414'; c.beginPath(); c.arc(cx + hr * 0.35, y0 - hz * S - hr * 0.25, Math.max(1.5, hr * 0.12), 0, Math.PI * 2); c.fill();
      }
      c.restore();
    }
    function bodyOutline(c, b, P) {
      bodyPath(c, b);
      c.lineWidth = b === selected() && focusOn ? 3 : 2; c.strokeStyle = b === selected() && focusOn ? '#FFD23F' : P.dark ? '#E8E4D6' : '#141414'; c.stroke();
    }
    function bodyLabel(c, b) {
      const { X, Y, S } = geo, cx = X(b.x), cy = Y(b.y + b.shp.h / 2);
      const big = Math.max(11, Math.min(22, b.hw * S * 0.7));
      const light = b.rho > 3000 || (b.shaded && b.rho > 900), ink = light ? '#fff' : '#141414';
      const halo = (s, y, size, weight) => { c.save(); c.font = weight + ' ' + size + 'px ' + Lab.FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3; c.strokeStyle = light ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.75)'; c.strokeText(s, cx, y); c.fillStyle = ink; c.fillText(s, cx, y); c.restore(); };
      const tall = b.shp.h * S > 34;
      if (cfg.letters !== false) halo(b.label, cy - (tall ? 7 : 0), big, 800);
      if (tall) halo(fKg(b.m) + ' kg', cy + 9, 11, 700);
    }
    function drawBack(c, w, h, P) {
      const { Y, X, S } = geo, gy = Y(0);
      const g = c.createLinearGradient(0, 0, 0, gy);
      g.addColorStop(0, P.dark ? '#16243A' : '#BFE3F7'); g.addColorStop(1, P.dark ? '#22384F' : '#EAF6FC');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      // the bay beyond the quay
      c.fillStyle = P.dark ? '#163049' : '#8FCBEA'; c.fillRect(0, gy - 0.16 * S, w, 0.16 * S);
      c.fillStyle = P.dark ? '#2A5577' : '#6FB4DD'; c.fillRect(0, gy - 0.16 * S, w, 3);
      // the quay's stones
      c.fillStyle = P.dark ? '#3A3833' : '#CDBF9F'; c.fillRect(0, gy, w, h - gy);
      c.strokeStyle = P.dark ? '#4A473F' : '#B8A985'; c.lineWidth = 1;
      for (let x = (X(0) % 46) - 46; x < w; x += 46) { c.beginPath(); c.moveTo(x, gy); c.lineTo(x, h); c.stroke(); }
    }
    function drawTank(c, P, liquid) {
      const { X, Y, S } = geo, x0 = X(tank.x0), x1 = X(tank.x1), yT = Y(tank.top), yF = Y(tank.floor), y0 = Y(0);
      if (!liquid) {
        c.fillStyle = P.dark ? 'rgba(160,200,230,0.10)' : 'rgba(210,235,250,0.55)'; c.fillRect(x0, yT, x1 - x0, yF - yT);
        c.fillStyle = P.dark ? '#555048' : '#8C8576'; c.fillRect(x0 - 4, yF, x1 - x0 + 8, y0 - yF);
        return;
      }
      // the liquid, darker deeper down
      const yl = Y(W.lv), col = liquidColor();
      const g = c.createLinearGradient(0, yl, 0, yF);
      g.addColorStop(0, D.shade(col, 0.15)); g.addColorStop(1, D.shade(col, -0.35));
      c.save(); c.globalAlpha = W.liquid === 'mercury' ? 0.82 : 0.55; c.fillStyle = g;
      c.beginPath(); c.moveTo(x0, yF);
      const wave = ctx.reduce ? 0 : 1.5;
      for (let x = x0; x <= x1; x += 6) c.lineTo(x, yl + Math.sin(x / 18 + W.time * 2) * wave);
      c.lineTo(x1, yF); c.closePath(); c.fill(); c.restore();
      c.strokeStyle = D.shade(col, -0.3); c.lineWidth = 2; c.beginPath(); c.moveTo(x0, yl); c.lineTo(x1, yl); c.stroke();
      // the glass
      c.strokeStyle = P.dark ? 'rgba(220,235,245,0.7)' : 'rgba(60,90,110,0.75)'; c.lineWidth = 4;
      c.beginPath(); c.moveTo(x0, yT); c.lineTo(x0, yF); c.lineTo(x1, yF); c.lineTo(x1, yT); c.stroke();
      // depth marks on the left wall, every 5 cm (labelled every 10 cm, height above the bottom)
      if (W.show.marks) {
        c.strokeStyle = P.dark ? '#E8E4D6' : '#141414'; c.lineWidth = 1.2;
        for (let k = 1; tank.floor + k * 0.05 < tank.top; k++) {
          const yy = Y(tank.floor + k * 0.05), long = k % 2 === 0;
          c.beginPath(); c.moveTo(x0 + 2, yy); c.lineTo(x0 + (long ? 14 : 8), yy); c.stroke();
          if (long && S > 160) D.text(c, k * 5 + ' cm', x0 + 17, yy, { size: 10, weight: 700, color: P.dark ? '#E8E4D6' : '#30302C' });
        }
      }
      if (W.show.level && !W.overflow) D.pill(c, x1 - 36, yl - 12, t('basin.level', { v: fix(liquidVolume() / LIT, 1) }), null, { size: 11 });
      if (W.overflow) {
        // the spout and the cup on its scale
        const ys = Y(W.spout), cup = W.cup, cx0 = X(cup.x - cup.w / 2), cx1 = X(cup.x + cup.w / 2), cyB = Y(0.04), cyT = Y(0.04 + cup.h);
        c.fillStyle = P.dark ? '#7F8A94' : '#6E7A86'; c.fillRect(x1, ys - 4, X(cup.x) - x1, 8);
        c.fillRect(X(cup.x) - 4, ys - 4, 8, 14);
        const fillH = Math.min(cup.h, W.cupV / (Math.PI * (cup.w / 2) ** 2)) * S;
        c.save(); c.globalAlpha = 0.65; c.fillStyle = liquidColor(); c.fillRect(cx0, cyB - fillH, cx1 - cx0, fillH); c.restore();
        if (W.cupV > 0 && !ctx.reduce) { c.strokeStyle = liquidColor(); c.lineWidth = 3; c.beginPath(); c.moveTo(X(cup.x), ys + 10); c.lineTo(X(cup.x), cyB - fillH); c.stroke(); }
        c.strokeStyle = P.dark ? 'rgba(220,235,245,0.8)' : 'rgba(60,90,110,0.85)'; c.lineWidth = 3;
        c.beginPath(); c.moveTo(cx0, cyT); c.lineTo(cx0, cyB); c.lineTo(cx1, cyB); c.lineTo(cx1, cyT); c.stroke();
        drawScale(c, P, { x: cup.x, w: cup.w + 0.02, h: 0.04, reading: cup.reading }, 0);
        D.pill(c, X(cup.x), cyT - 14, t('basin.cup', { v: fL(W.cupV) }), null, { size: 11 });
      }
    }
    function drawScale(c, P, s, base) {
      const { X, Y, S } = geo, x = X(s.x - s.w / 2), y = Y(base + s.h), w = s.w * S, h = Math.max(8, s.h * S);
      // a raised basin scale stands on a post
      if (s.lift) { c.fillStyle = P.dark ? '#7F8A94' : '#56606A'; c.fillRect(x + w / 2 - 4, y + h, 8, Y(tank.floor) - y - h); c.fillRect(x + w / 2 - 16, Y(tank.floor) - 4, 32, 4); }
      D.rr(c, x, y, w, h, 4); c.fillStyle = P.dark ? '#5A6470' : '#3C4650'; c.fill();
      const txt = fN(s.reading) + ' N';
      c.save(); c.font = '800 12px ' + Lab.FONT; const tw = c.measureText(txt).width + 10; c.restore();
      D.rr(c, x + w / 2 - tw / 2, y + h + 2, tw, 16, 4); c.fillStyle = '#10261B'; c.fill();
      D.text(c, txt, x + w / 2, y + h + 10, { size: 12, weight: 800, align: 'center', color: '#7CF2A8' });
      if (scaleSel(s)) { c.strokeStyle = '#FFD23F'; c.lineWidth = 3; D.rr(c, x - 3, y - 3, w + 6, h + 22, 6); c.stroke(); }
    }
    function drawHook(c, P) {
      const { X, Y, S } = geo, H = W.hook, x = X(H.x), yr = Y(H.rail);
      c.fillStyle = P.dark ? '#7F8A94' : '#56606A'; c.fillRect(X(0.06), yr - 6, X(1.42) - X(0.06), 6);
      // the spring scale: its case and window, the spring inside stretched by the pull
      const caseH = 0.12 * S, cw = Math.max(26, 0.06 * S);
      D.rr(c, x - cw / 2, yr, cw, caseH, 6); c.fillStyle = P.dark ? '#D9D3C0' : '#F6F1E1'; c.fill(); c.lineWidth = 2; c.strokeStyle = P.dark ? '#E8E4D6' : '#141414'; c.stroke();
      const stretch = Math.min(0.8, H.reading / 100);
      c.strokeStyle = '#1F9D63'; c.lineWidth = 2; c.beginPath();
      for (let i = 0; i <= 10; i++) c.lineTo(x + (i % 2 ? 5 : -5), yr + 6 + (caseH * 0.35 + caseH * 0.35 * stretch) * i / 10);
      c.stroke();
      D.pill(c, x, yr + caseH * 0.88, fN(H.reading) + ' N', '#1F9D63', { size: 11 });
      const ye = Y(hookEnd());
      c.strokeStyle = P.dark ? '#E8E4D6' : '#141414'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, yr + caseH); c.lineTo(x, ye); c.stroke();
      c.beginPath(); c.arc(x + 4, ye, 5, Math.PI, Math.PI * 0.2, true); c.stroke();
      const hb = W.bodies.find(b => b.hung);
      if (hb) {
        const bt = Y(hb.y + hb.shp.h), slack = bt > ye + 0.02 * S + 2;
        c.save(); if (slack) c.setLineDash([4, 4]);
        c.beginPath(); c.moveTo(x + 4, ye + 4);
        if (slack) c.quadraticCurveTo(x + 18, (ye + bt) / 2, X(hb.x), bt); else c.lineTo(X(hb.x), bt);
        c.stroke(); c.restore();
      }
      if (hookSel()) { c.strokeStyle = '#FFD23F'; c.lineWidth = 3; D.rr(c, x - cw / 2 - 4, yr - 4, cw + 8, ye - yr + 12, 6); c.stroke(); }
    }
    function liquidVolume() { return W.liquidL * LIT + W.bodies.reduce((s, b) => s + vUnder(b), 0); }

    function draw(c, w, h, dt) {
      if (w < 120 || h < 120) return;
      W.time += dt;
      geo = layout(w, h);
      if (!frozen) { stepWorld(dt); if (ctx.reduce && W.moving && !drag) settle(); }
      const P = colors();
      drawBack(c, w, h, P);
      drawTank(c, P, false);
      if (cfg.scales) W.scales.forEach(s => drawScale(c, P, s, s.id === 'in' ? tank.floor + (s.lift || 0) : 0));
      W.bodies.forEach(b => drawBody(c, b, P));
      drawTank(c, P, true);
      W.bodies.forEach(b => bodyOutline(c, b, P));
      if (W.hook) drawHook(c, P);
      if (cfg.extraDraw) cfg.extraDraw(c, geo, P);
      // the forces and the part under
      const scale = 2.2 * W.zoom * (geo.S / 400);
      W.bodies.forEach(b => {
        if (!b.f) return;
        const X = geo.X, Y = geo.Y, gb = { cx: X(b.x), cy: Y(b.y + b.shp.h / 2), top: Y(b.y + b.shp.h), bottom: Y(b.y) };
        const list = [];
        const sh = W.show, hw = b.hw * geo.S;
        if (sh.weight) list.push({ kind: 'weight', value: -b.f.weight, dx: -Math.min(14, hw * 0.45) });
        if (sh.buoyant && W.guess == null) list.push({ kind: 'buoyant', value: b.f.buoyant, dx: Math.min(14, hw * 0.45), hideValue: W.hide.buoyant, labelDx: 0 });
        if (W.guess != null && b === W.bodies[0]) list.push({ kind: 'buoyant', value: W.guess, dx: Math.min(14, hw * 0.45), hideValue: false });
        if (sh.contact && b.f.contact > 1e-3) list.push({ kind: 'contact', value: b.f.contact, from: 'bottom' });
        if (sh.contact && b.f.load > 1e-3) list.push({ kind: 'push', value: -b.f.load, from: 'top', dx: hw * 0.5 });
        if (sh.pull && b.f.pull > 1e-3) list.push({ kind: 'pull', value: b.f.pull, from: 'top' });
        if (sh.net && Math.abs(b.f.net) > 0.05) list.push({ kind: 'net', value: b.f.net, dx: hw + 16 });
        arrows(c, D, list, gb, { scale, t, values: sh.values, max: geo.h * 0.4, top: geo.top, bottom: geo.h });
        if (sh.percent && !W.hide.percent && isIn(b)) {
          const p = pct(vUnder(b) / b.shp.V);
          D.pill(c, gb.cx, gb.top - 12 - (sh.pull && b.hung ? 0 : 0), t('basin.under', { p }), null, { size: 11, bg: 'rgba(255,253,242,0.85)' });
        }
      });
      W.bodies.forEach(b => bodyLabel(c, b));
      if (drag && drag.b) D.pill(c, geo.X(drag.b.x), geo.Y(drag.b.y) + 14, t('basin.drop'), '#141414', { size: 11 });
      tick();
    }
    let frozen = false;
    let lastRefresh = 0;
    function tick() { const now = performance.now(); if (now - lastRefresh > 220) { lastRefresh = now; onChange(true); } }

    // ---------------------------------------------------------------------------------- the pointer
    function hitBody(x, y) {
      const wx = geo.wx(x), wy = geo.wy(y);
      return W.bodies.slice().sort((p, q) => q.y - p.y).find(b => Math.abs(wx - b.x) <= Math.max(b.hw, 0.025) && wy >= b.y - 0.01 && wy <= b.y + b.shp.h + 0.01);
    }
    function down(x, y) {
      if (!geo || W.lockBodies) return;
      const wx = geo.wx(x), wy = geo.wy(y);
      const b = hitBody(x, y);
      if (b && !b.locked) { drag = { b, ox: wx - b.x, oy: wy - b.y }; b.held = true; b.hung = false; selectBody(b); return; }
      if (W.hook && !W.lockHook && Math.abs(wx - W.hook.x) < 0.06 && wy <= W.hook.rail + 0.03 && wy >= hookEnd() - 0.05) { drag = { hook: true, oy: wy - hookEnd() }; sel = itemsList().indexOf('hook'); return; }
      const s = W.scales.find(s => Math.abs(wx - s.x) <= s.w / 2 && wy >= -0.02 && wy <= (s.id === 'in' ? tank.floor + (s.lift || 0) : 0) + s.h + 0.05);
      if (s) { drag = { scale: s, ox: wx - s.x }; sel = itemsList().indexOf('scale-' + s.id); }
    }
    function move(x, y) {
      if (!drag || !geo) return;
      const wx = geo.wx(x), wy = geo.wy(y);
      if (drag.b) { const b = drag.b; b.x = Math.max(b.hw, Math.min(worldW - b.hw, wx - drag.ox)); b.y = Math.max(0, Math.min(0.95, wy - drag.oy)); b.v = 0; }
      else if (drag.hook) { setHook(wx, W.hook.rail - 0.14 - (wy - drag.oy)); }
      else if (drag.scale) moveScale(drag.scale, wx - drag.ox);
    }
    function up() {
      if (!drag) return;
      if (drag.b) release(drag.b);
      drag = null; changed();
    }
    function release(b) {
      b.held = false; b.v = 0;
      if (W.hook && Math.abs(b.x - W.hook.x) < 0.08 && Math.abs(b.y + b.shp.h - hookEnd()) < 0.08) return hang(b);
      clampX(b); unOverlap(b);
      ctx.sfx('click');
      ctx.announce(describeBody(b));
    }
    function setHook(x, drop) {
      const H = W.hook, hb = W.bodies.find(b => b.hung);
      H.drop = Math.max(0, Math.min(0.8, drop));
      let nx = Math.max(0.1, Math.min(1.4, x));
      // a hanging crate below the basin's rim stays on its side of the wall
      if (hb && hookBottom(hb) < tank.top + 0.005) {
        const inside = isIn(hb);
        nx = inside ? Math.max(tank.x0 + hb.hw + 0.005, Math.min(tank.x1 - hb.hw - 0.005, nx)) : Math.min(tank.x0 - 0.025 - hb.hw, nx);
      }
      H.x = nx;
      if (hb) hb.x = nx;
    }
    function moveScale(s, x) { s.x = s.id === 'in' ? Math.max(tank.x0 + s.w / 2 + 0.01, Math.min(tank.x1 - s.w / 2 - 0.01, x)) : Math.max(s.w / 2 + 0.01, Math.min(tank.x0 - 0.03 - s.w / 2, x)); }

    // ---------------------------------------------------------------------------------- the keys
    let sel = 0, focusOn = false;
    function itemsList() { return W.bodies.map(b => b.id).concat(W.scales.map(s => 'scale-' + s.id), W.hook ? ['hook'] : []); }
    const selected = () => W.bodies.find(b => b.id === itemsList()[sel]);
    const scaleSel = s => focusOn && itemsList()[sel] === 'scale-' + s.id;
    const hookSel = () => focusOn && itemsList()[sel] === 'hook';
    function selectBody(b) { sel = itemsList().indexOf(b.id); }
    function key(e) {
      const k = e.key, items = itemsList(), it = items[sel] || items[0];
      focusOn = true;
      const step = e.shiftKey ? 0.05 : 0.01;
      if (k === 'n' || k === 'N') { e.preventDefault(); sel = (sel + 1) % items.length; ctx.announce(nameOf(items[sel])); return; }
      const idx = W.bodies.findIndex(b => b.label.toLowerCase() === k.toLowerCase() || String(W.bodies.indexOf(b) + 1) === k);
      if (idx >= 0 && !/^arrow/i.test(k)) { e.preventDefault(); sel = idx; ctx.announce(nameOf(items[sel])); return; }
      const b = W.bodies.find(x => x.id === it);
      if (/^Arrow/.test(k)) {
        e.preventDefault();
        const dx = k === 'ArrowLeft' ? -step : k === 'ArrowRight' ? step : 0, dy = k === 'ArrowUp' ? step : k === 'ArrowDown' ? -step : 0;
        if (b && !b.locked && !W.lockBodies) { if (!b.held) { b.held = true; b.hung = false; } b.x = Math.max(b.hw, Math.min(worldW - b.hw, b.x + dx)); b.y = Math.max(0, Math.min(0.95, b.y + dy)); ctx.announce(t('key.holding', { name: b.label, x: Math.round(b.x * 100), y: Math.round(b.y * 100) })); }
        else if (it === 'hook' && W.hook && !W.lockHook) { setHook(W.hook.x + dx, W.hook.drop - dy); changed(); ctx.announce(t('key.hook', { n: fN(W.hook.reading) })); }
        else if (/^scale-/.test(it)) { const s = W.scales.find(s => 'scale-' + s.id === it); moveScale(s, s.x + dx); changed(); }
        return;
      }
      if ((k === ' ' || k === 'Enter') && b && b.held) { e.preventDefault(); release(b); changed(); return; }
      if ((k === 'h' || k === 'H') && b && W.hook && !b.locked && !W.lockBodies) { e.preventDefault(); if (b.hung) put(b, isIn(b) ? 'basin' : 'quay'); else hang(b); ctx.announce(describeBody(b)); }
    }
    function nameOf(it) {
      if (it === 'hook') return t('key.hookName', { n: fN(W.hook.reading) });
      if (/^scale-/.test(it)) { const s = W.scales.find(s => 'scale-' + s.id === it); return t('scale.' + s.id) + ': ' + fN(s.reading) + ' N'; }
      const b = W.bodies.find(x => x.id === it); return describeBody(b);
    }

    // ---------------------------------------------------------------------------------- in words
    /** out (on the quay), above (over the liquid), moving, hanging (from the spring scale), resting (on the bottom, a
     *  scale or a crate), floats, or hovers (all of it under, touching nothing). */
    function stateOf(b) {
      if (!isIn(b)) return 'out';
      const vu = vUnder(b);
      if (vu <= 1e-9) return 'above';
      if (b.held || (b.f && b.f.speed > 2e-3)) return 'moving';
      if (b.f && b.f.pull > 1e-3) return 'hanging';
      if (b.f && b.f.contact > 1e-3) return 'resting';
      return vu >= b.shp.V * 0.999 ? 'hovers' : 'floats';
    }
    function describeBody(b) {
      if (!b) return '';
      const f = b.f || { weight: b.m * W.g, buoyant: ownB(b), contact: 0, pull: 0 };
      const parts = [t('desc.body', { name: b.label, what: matName(b), m: fKg(b.m), v: fL(b.shp.V) })];
      const st = stateOf(b);
      parts.push(t('desc.' + st, { p: W.hide.percent ? '?' : pct(vUnder(b) / b.shp.V) }));
      parts.push(t('desc.forces', { w: fN(f.weight), b: W.hide.buoyant ? '?' : fN(f.buoyant) }));
      if (f.contact > 1e-3) parts.push(t('desc.contact', { c: fN(f.contact) }));
      if (f.pull > 1e-3) parts.push(t('desc.pull', { c: fN(f.pull) }));
      return parts.join('; ') + '.';
    }
    function matName(b) { return b.shaded ? t('mat.shaded', { d: fD(b.rho) }) : b.mat === 'own' ? t('mat.ownD', { d: fD(b.rho) }) : t('mat.' + b.mat); }
    function describe() {
      const out = [t('desc.liquid', { name: t('liq.' + W.liquid), d: dOf(W.liquid, W.rho) })];
      W.bodies.forEach(b => out.push(describeBody(b)));
      W.scales.forEach(s => out.push(t('scale.' + s.id) + ': ' + fN(s.reading) + ' N.'));
      if (W.hook) out.push(t('desc.spring', { n: fN(W.hook.reading) }));
      if (W.overflow) out.push(t('desc.cup', { v: fL(W.cupV), n: fN(W.cup.reading) }));
      return out.join(' ');
    }

    function setLiquid(id, rho) {
      W.liquid = id;
      W.rho = id === 'own' ? (rho || W.ownRho) : id === 'mystery' ? rho : F.FLUIDS[id];
      if (id === 'own' && rho) W.ownRho = rho;
      changed();
    }

    function start() {
      const st = ctx.stage({ draw, down, move, up, key, label: t('bench.' + cfg.id) });
      stageRef.cv = st.canvas;
      st.canvas.addEventListener('blur', () => { focusOn = false; });
      return st;
    }
    return { W, body, setShape, put, hang, changed, settle, start, describe, describeBody, setLiquid, isIn, where, vUnder, ownB, stateOf, hookBottom, setHook, matName,
      freeze(on) { frozen = on; }, geo: () => geo, setOnChange(fn) { onChange = fn; } };
  }

  // ------------------------------------------------------------------------------------------------ panels shared by the basin screens
  /** The liquid choice (and your own by a slider): a panel. */
  function liquidPanel(ctx, B, opt) {
    const t = ctx.t, W = B.W;
    const p = ctx.panel(t('panel.liquid'));
    const ids = (opt && opt.ids) || LIQUIDS;
    const seg = segIn(ctx, p, t('panel.liquid'), ids, W.liquid, id => { B.setLiquid(id); own.row.hidden = id !== 'own'; }, 'liq.');
    seg.wrap.dataset.k = 'liquid';
    const own = slide(ctx, p, { label: t('ctl.ownLiquid'), min: 0.5, max: 15, step: 0.01, value: W.ownRho / KGL, format: v => fix(v, 2) + ' kg/L', k: 'own-liquid',
      change: v => { B.setLiquid('own', v * KGL); seg.set('own'); } });
    own.row.hidden = W.liquid !== 'own';
    const note = ctx.el('p', { class: 'meta', style: 'margin:0' }); p.appendChild(note);
    return { seg, own, note, panel: p, update() { note.textContent = t('liq.is', { name: t('liq.' + W.liquid), d: dOf(W.liquid, W.rho) }); seg.set(W.liquid); } };
  }
  /** The basin readouts: scales, spring scale, liquid level. */
  function readoutsPanel(ctx, B) {
    const t = ctx.t, W = B.W, el = ctx.el;
    const p = ctx.panel(t('panel.readouts'));
    const lines = el('div', { class: 'bb-lines' }); p.appendChild(lines);
    return { panel: p, update(extra) {
      const rows = [];
      W.bodies.forEach(b => rows.push([b.label, bodyLine(t, B, b)]));
      W.scales.forEach(s => rows.push([t('scale.' + s.id), fN(s.reading) + ' N']));
      if (W.hook) rows.push([t('scale.spring'), fN(W.hook.reading) + ' N']);
      if (!W.overflow) rows.push([t('read.level'), fix((W.liquidL * LIT + W.bodies.reduce((s, b) => s + B.vUnder(b), 0)) / LIT, 1) + ' L']);
      (extra || []).forEach(r => rows.push(r));
      lines.replaceChildren(...rows.map(r => el('p', { class: 'bb-line' }, [el('b', { text: r[0] + ': ' }), r[1]])));
    } };
  }
  function bodyLine(t, B, b) {
    const W = B.W, bits = [B.matName(b), fKg(b.m) + ' kg', fL(b.shp.V) + ' L', dOf(b.mat, b.rho) + ' kg/L'];
    if (B.isIn(b) && !W.hide.percent) bits.push(t('read.under', { p: pct(B.vUnder(b) / b.shp.V) }));
    return bits.join(' · ');
  }
  /** Lower or raise the spring scale's hook (the keys and a drag do it too). */
  /** Raise the basin's scale on its post (0-30 cm). */
  function scaleSlider(ctx, B, into) {
    const s = B.W.scales.find(x => x.id === 'in');
    return slide(ctx, into, { label: ctx.t('ctl.scaleHeight'), min: 0, max: 0.3, step: 0.01, value: s.lift || 0, format: v => fix(v * 100, 0) + ' cm', k: 'scale-height', change: v => { s.lift = v; B.W.bodies.forEach(b => { b.v = 0; if (B.isIn(b) && !b.held && !b.hung && Math.abs(b.x - s.x) <= s.w / 2 && b.y < B.W.tank.floor + v + s.h) b.y = Math.max(b.y, B.W.tank.floor + v + s.h + 0.001); }); B.changed(); } });
  }
  function hookSlider(ctx, B, into) {
    const W = B.W;
    return slide(ctx, into, { label: ctx.t('ctl.lower'), min: 0, max: 0.8, step: 0.005, value: W.hook.drop, format: v => fix(v * 100, 1) + ' cm', k: 'lower', change: v => { B.setHook(W.hook.x, v); B.changed(); } });
  }
  /** Describe the scene in words: a button, its words shown and spoken. */
  function describeRow(ctx, into, fn) {
    const r = ctx.el('div', { class: 'row' }); into.appendChild(r);
    const said = ctx.el('p', { class: 'meta bb-said', style: 'margin:0' });
    const b = ctx.button(r, ctx.t('ctl.describe'), () => { const s = fn(); said.textContent = s; ctx.announce(s); ctx.say(s); });
    b.dataset.k = 'describe';
    into.appendChild(said);
  }
  function keysNote(ctx, key) { ctx.side.appendChild(ctx.el('p', { class: 'meta', style: 'margin:0', text: ctx.t(key || 'side.keys') })); }

  // ================================================================================================ Pairs
  function mountPairs(ctx) {
    const t = ctx.t, el = ctx.el;
    const B = basin(ctx, { id: 'pairs', scales: true, hook: true, show: { net: false } });
    const W = B.W;
    W.mode = 'mass';
    const A = B.body('A', { mat: 'pine', V: 10 * LIT }), Bb = B.body('B', { mat: 'brick', V: 2.5 * LIT });
    B.put(A, 'quay'); B.put(Bb, 'quay');
    const shared = { mass: 5, volume: 4, density: 0.5 };
    const side = {};
    const ask = asker(ctx);
    function setMode(m) {
      W.mode = m;
      if (m === 'mass') { B.setShape(A, { mat: 'pine', rho: F.MATERIALS.pine, V: 10 * LIT }); B.setShape(Bb, { mat: 'brick', rho: F.MATERIALS.brick, V: 2.5 * LIT }); shared.mass = 5; }
      if (m === 'volume') { B.setShape(A, { mat: 'pine', rho: F.MATERIALS.pine, V: 4 * LIT }); B.setShape(Bb, { mat: 'brick', rho: F.MATERIALS.brick, V: 4 * LIT }); shared.volume = 4; }
      if (m === 'density') { B.setShape(A, { mat: 'pine', rho: F.MATERIALS.pine, V: 2 * LIT }); B.setShape(Bb, { mat: 'pine', rho: F.MATERIALS.pine, V: 6 * LIT }); shared.density = 0.5; }
      A.shaded = Bb.shaded = false;
      buildSlider(); B.changed();
    }
    function setShared(v) {
      if (W.mode === 'mass') { shared.mass = v; [A, Bb].forEach(b => B.setShape(b, { rho: v / b.shp.V })); }
      if (W.mode === 'volume') { shared.volume = v; [A, Bb].forEach(b => { const m = b.m; B.setShape(b, { V: v * LIT }); B.setShape(b, { rho: m / b.shp.V }); }); }
      if (W.mode === 'density') { shared.density = v; [A, Bb].forEach(b => B.setShape(b, { rho: v * KGL })); }
      A.shaded = Bb.shaded = true;
      B.changed();
    }
    function buildSlider() {
      side.sliderBox.replaceChildren();
      const o = W.mode === 'mass' ? { label: t('ctl.sharedMass'), min: 0.5, max: 10, step: 0.1, value: shared.mass, format: v => fix(v, 1) + ' kg' }
        : W.mode === 'volume' ? { label: t('ctl.sharedVolume'), min: 1, max: 10, step: 0.1, value: shared.volume, format: v => fix(v, 1) + ' L' }
          : { label: t('ctl.sharedDensity'), min: 0.1, max: 3, step: 0.05, value: shared.density, format: v => fix(v, 2) + ' kg/L' };
      side.shared = slide(ctx, side.sliderBox, Object.assign(o, { k: 'shared', change: setShared }));
    }
    // the side panel
    const pc = ctx.panel(t('panel.pairs'));
    side.mode = segIn(ctx, pc, t('ctl.compare'), ['mass', 'volume', 'density'], 'mass', setMode, 'same.');
    side.mode.wrap.dataset.k = 'mode';
    side.sliderBox = el('div'); pc.appendChild(side.sliderBox); buildSlider();
    pc.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('pairs.shade') }));
    side.where = {};
    [A, Bb].forEach(b => { side.where[b.id] = segIn(ctx, pc, t('ctl.where', { name: b.label }), ['quay', 'basin', 'hook'], B.where(b), v => { if (side.gate && v === 'basin' && !side.gate()) { side.where[b.id].set(B.where(b)); ctx.toast(t('pairs.predictFirst')); return; } B.put(b, v); }, 'where.'); side.where[b.id].wrap.dataset.k = 'where-' + b.id; });
    const sr = el('div', { class: 'row' }); pc.appendChild(sr);
    ctx.button(sr, t('ctl.stack'), () => { Bb.held = false; Bb.hung = false; Bb.x = A.x; Bb.y = A.y + A.shp.h + 0.02; B.changed(); ctx.announce(B.describeBody(Bb)); }).dataset.k = 'stack';
    side.lower = hookSlider(ctx, B, pc);
    side.scaleH = scaleSlider(ctx, B, pc);
    const lp = liquidPanel(ctx, B);
    const rp = readoutsPanel(ctx, B);
    const ps = ctx.panel(t('panel.show'));
    const boxes = showBoxes(ctx, ps, W.show, ['weight', 'buoyant', 'contact', 'pull', 'values', 'percent', 'marks', 'level']);
    side.zoom = slide(ctx, ps, { label: t('ctl.zoom'), min: 0.25, max: 4, step: 0.25, value: 1, format: v => '×' + fix(v, 2), k: 'zoom', change: v => { W.zoom = v; } });
    describeRow(ctx, ps, B.describe);
    keysNote(ctx);
    function refresh() {
      lp.update(); rp.update();
      side.mode.set(W.mode);
      [A, Bb].forEach(b => side.where[b.id].set(B.where(b)));
      side.lower.set(W.hook.drop);
      if (side.after) side.after();
      ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.pairs') + ' ' + B.describe());
    }
    B.setOnChange(refresh);
    ctx.stageEl = B.start();
    refresh();
    return {
      stop() { ctx.stageEl.stop(); }, B, W, ask: ask.ask, answers: ask.answers, lockAsk: ask.lock, side, boxes, setMode, setShared, A, Bb,
      settle: B.settle,
      debug: () => debugOf(B, { mode: W.mode, shared: Object.assign({}, shared) }),
    };
  }
  /** What the tests read of a basin screen. */
  function debugOf(B, extra) {
    const W = B.W, g = B.geo();
    return Object.assign({
      liquid: W.liquid, rho: W.rho, g: W.g, lv: W.lv, cupV: W.cupV, show: Object.assign({}, W.show), hide: Object.assign({}, W.hide), zoom: W.zoom,
      scales: W.scales.map(s => ({ id: s.id, x: s.x, reading: s.reading })), hook: W.hook && { x: W.hook.x, drop: W.hook.drop, reading: W.hook.reading },
      cup: W.cup && { reading: W.cup.reading }, tested: Object.keys(W.tested),
      bodies: W.bodies.map(b => ({ id: b.id, mat: b.mat, rho: b.rho, m: b.m, V: b.shp.V, kind: b.shp.kind, w: b.shp.w, h: b.shp.h, x: b.x, y: b.y, hung: b.hung, held: b.held, where: B.where(b), shaded: b.shaded,
        under: B.vUnder(b), state: B.stateOf(b), seen: Object.assign({}, b.seen), f: b.f && Object.assign({}, b.f),
        px: g && { x: g.X(b.x), y: g.Y(b.y + b.shp.h / 2) } })),
      geo: g && { S: g.S, hook: W.hook && { x: g.X(W.hook.x), y: g.Y(W.hook.rail - 0.14 - W.hook.drop) }, tank: [g.X(W.tank.x0), g.X(W.tank.x1)], floorY: g.Y(W.tank.floor), lvY: g.Y(W.lv), w: g.w, h: g.h },
      described: B.describe(),
    }, extra || {});
  }

  // ================================================================================================ Open water
  function mountOpen(ctx) {
    const t = ctx.t, el = ctx.el;
    const B = basin(ctx, { id: 'open', scales: true, hook: true, show: { net: true } });
    const W = B.W;
    const A = B.body('A', { mat: 'pine', V: 4 * LIT });
    let Bb = null, cur = A, two = false, how = 'mv';
    B.put(A, 'quay');
    const side = {};
    const ask = asker(ctx);
    function bodies() { return W.bodies; }
    function setCount(n) {
      two = n === 2;
      if (two && !Bb) { Bb = B.body('B', { mat: 'brick', V: 2 * LIT }); B.put(Bb, 'quay'); }
      if (!two && Bb) { W.bodies.splice(W.bodies.indexOf(Bb), 1); Bb = null; cur = A; }
      side.pick.wrap.hidden = !two; side.whereB.wrap.hidden = !two;
      B.changed(); syncControls();
    }
    function setMat(id) {
      if (id === 'own') { cur.mat = 'own'; B.changed(); syncControls(); return; }
      const V = cur.shp.V; B.setShape(cur, { mat: id, rho: F.MATERIALS[id], V }); B.changed(); syncControls();
    }
    function setMass(m) { if (cur.mat === 'own') B.setShape(cur, { rho: m / cur.shp.V }); else B.setShape(cur, { V: Math.max(0.1, Math.min(10, m / cur.rho * 1000)) * LIT }); B.changed(); syncControls(true); }
    function setVol(v) { B.setShape(cur, { V: v * LIT }); if (cur.mat === 'own' && how === 'mv') B.setShape(cur, { rho: cur.m / cur.shp.V }); B.changed(); syncControls(true); }
    function setDens(d) { B.setShape(cur, { mat: 'own', rho: d * KGL }); B.changed(); syncControls(true); }
    function syncControls(keepSliders) {
      side.mat.set(cur.mat);
      side.howSeg.set(how);
      side.mass.row.hidden = how !== 'mv'; side.dens.row.hidden = how !== 'dv';
      if (!keepSliders) { side.mass.set(Math.min(30, cur.m)); side.vol.set(cur.shp.V / LIT); side.dens.set(cur.rho / KGL); }
      else { side.mass.set(Math.min(30, cur.m)); side.vol.set(cur.shp.V / LIT); side.dens.set(cur.rho / KGL); }
    }
    // the side panel
    const pc = ctx.panel(t('panel.crates'));
    side.count = segIn(ctx, pc, t('ctl.count'), ['1', '2'], '1', v => setCount(+v), 'count.');
    side.count.wrap.dataset.k = 'count';
    side.pick = segIn(ctx, pc, t('ctl.editing'), ['A', 'B'], 'A', v => { cur = v === 'B' && Bb ? Bb : A; syncControls(); }, 'crate.');
    side.pick.wrap.hidden = true; side.pick.wrap.dataset.k = 'pick';
    side.mat = segIn(ctx, pc, t('ctl.material'), MATS_OPEN, 'pine', setMat, 'mat.');
    side.mat.wrap.dataset.k = 'material';
    side.howSeg = segIn(ctx, pc, t('ctl.set'), ['mv', 'dv'], 'mv', v => { how = v; syncControls(); }, 'how.');
    side.howSeg.wrap.dataset.k = 'how';
    side.mass = slide(ctx, pc, { label: t('ctl.mass'), min: 0.05, max: 30, step: 0.05, value: A.m, format: v => fix(v, 2) + ' kg', k: 'mass', change: setMass });
    side.dens = slide(ctx, pc, { label: t('ctl.density'), min: 0.05, max: 10, step: 0.01, value: A.rho / KGL, format: v => fix(v, 2) + ' kg/L', k: 'density', change: setDens });
    side.vol = slide(ctx, pc, { label: t('ctl.volume'), min: 0.1, max: 10, step: 0.1, value: 4, format: v => fix(v, 1) + ' L', k: 'volume', change: setVol });
    pc.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('open.ownNote') }));
    side.whereA = segIn(ctx, pc, t('ctl.where', { name: 'A' }), ['quay', 'basin', 'hook'], 'quay', v => B.put(A, v), 'where.');
    side.whereA.wrap.dataset.k = 'where-A';
    side.whereB = segIn(ctx, pc, t('ctl.where', { name: 'B' }), ['quay', 'basin', 'hook'], 'quay', v => Bb && B.put(Bb, v), 'where.');
    side.whereB.wrap.hidden = true; side.whereB.wrap.dataset.k = 'where-B';
    side.lower = hookSlider(ctx, B, pc);
    side.scaleH = scaleSlider(ctx, B, pc);
    const ir = el('div', { class: 'row' }); pc.appendChild(ir);
    const ice = liq => { B.setShape(cur, { mat: 'ice', rho: F.MATERIALS.ice, V: 8 * LIT }); B.setLiquid(liq); B.put(cur, 'basin'); syncControls(); };
    ctx.button(ir, t('ctl.iceFresh'), () => ice('fresh')).dataset.k = 'ice-fresh';
    ctx.button(ir, t('ctl.iceSea'), () => ice('sea')).dataset.k = 'ice-sea';
    const lp = liquidPanel(ctx, B, { ids: LIQUIDS_MYSTERY });
    const ps = ctx.panel(t('panel.show'));
    showBoxes(ctx, ps, W.show, ['weight', 'buoyant', 'contact', 'pull', 'net', 'values', 'percent', 'marks', 'level']);
    side.zoom = slide(ctx, ps, { label: t('ctl.zoom'), min: 0.25, max: 4, step: 0.25, value: 1, format: v => '×' + fix(v, 2), k: 'zoom', change: v => { W.zoom = v; } });
    const rp = readoutsPanel(ctx, B);
    // the density line: each crate and the liquid on one line (kg/L, a log scale from 0.03 to 30)
    const pl = ctx.panel(t('panel.line'));
    side.line = el('div', { class: 'bb-dline', role: 'img' }); pl.appendChild(side.line);
    pl.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('line.note') }));
    describeRow(ctx, ps, B.describe);
    keysNote(ctx);
    const pos = rho => `${Math.max(0, Math.min(100, (Math.log10(rho / KGL) + 1.5) / 3 * 100))}%`;
    function refresh() {
      lp.update();
      rp.update(W.bodies.map(b => [t('read.speed', { name: b.label }), fix(b.f ? b.f.speed * 100 : 0, 1) + ' cm/s · ' + t('read.net') + ' ' + fN(b.f ? b.f.net : 0) + ' N']));
      side.whereA.set(B.where(A)); if (Bb) side.whereB.set(B.where(Bb));
      side.lower.set(W.hook.drop);
      const marks = [0.1, 1, 10].map(v => el('span', { class: 'bb-tick', style: 'left:' + pos(v * KGL), text: String(v) }));
      // (a mystery material or liquid has no pin: its place on the line would give its density away)
      const pins = W.bodies.filter(b => !F.isMystery(b.mat)).map(b => el('span', { class: 'bb-pin', style: 'left:' + pos(b.rho) + ';background:' + MAT_COLOR[b.mat], text: b.label }));
      if (!F.isMystery(W.liquid)) pins.push(el('span', { class: 'bb-pin bb-pin-liq', style: 'left:' + pos(W.rho), text: '≈' }));
      side.line.replaceChildren(...marks, ...pins);
      side.line.setAttribute('aria-label', t('line.say', { list: W.bodies.map(b => b.label + ' ' + dOf(b.mat, b.rho)).join(', '), liq: dOf(W.liquid, W.rho) }));
      if (side.after) side.after();
      ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.open') + ' ' + B.describe());
    }
    B.setOnChange(refresh);
    ctx.stageEl = B.start();
    syncControls(); refresh();
    return {
      stop() { ctx.stageEl.stop(); }, B, W, side, ask: ask.ask, answers: ask.answers, lockAsk: ask.lock, settle: B.settle,
      setCount, setMat, setMass, setVol, setDens, setHow(v) { how = v; syncControls(); }, cur: () => cur, A,
      debug: () => debugOf(B, { two, how, editing: cur.id, line: side.line.getAttribute('aria-label') }),
    };
  }

  // ================================================================================================ Overflow
  function mountOverflow(ctx) {
    const t = ctx.t, el = ctx.el;
    let graphCv = null;
    const B = basin(ctx, { id: 'overflow', overflow: true, hook: true, show: { pull: true, percent: true } });
    const W = B.W;
    const A = B.body('A', { mat: 'aluminum', V: 1 * LIT });
    B.put(A, 'quay');
    W.world = 'earth'; W.earth = 9.8; W.ownG = 9.8; W.mystery = F.mysteryGravity(Math.floor(Math.random() * 1e9));
    W.points = [];
    const side = {};
    const ask = asker(ctx);
    function gOf(id) { return id === 'earth' ? W.earth : id === 'mystery' ? W.mystery : id === 'own' ? W.ownG : F.GRAVITY[id]; }
    function setWorld(id) { if (side.gate && !side.gate(id)) { side.world.set(W.world); ctx.toast(t('pairs.predictFirst')); return; } W.world = id; W.g = gOf(id); side.ownG.row.hidden = id !== 'own'; W.points = []; B.changed(); }
    function setMat(id) { if (id === 'own') { A.mat = 'own'; B.changed(); return; } B.setShape(A, { mat: id, rho: F.MATERIALS[id], V: A.shp.V }); B.changed(); sync(); }
    function sync() { side.mat.set(A.mat); side.mass.set(Math.min(30, A.m)); side.vol.set(A.shp.V / LIT); }
    const pc = ctx.panel(t('panel.crate'));
    side.mat = segIn(ctx, pc, t('ctl.material'), MATS_OPEN, 'aluminum', setMat, 'mat.');
    side.mat.wrap.dataset.k = 'material';
    side.mass = slide(ctx, pc, { label: t('ctl.mass'), min: 0.05, max: 30, step: 0.05, value: A.m, format: v => fix(v, 2) + ' kg', k: 'mass',
      change: m => { if (A.mat === 'own') B.setShape(A, { rho: m / A.shp.V }); else B.setShape(A, { V: Math.max(0.1, Math.min(10, m / A.rho * 1000)) * LIT }); W.points = []; B.changed(); side.vol.set(A.shp.V / LIT); } });
    side.vol = slide(ctx, pc, { label: t('ctl.volume'), min: 0.1, max: 10, step: 0.1, value: 1, format: v => fix(v, 1) + ' L', k: 'volume',
      change: v => { const m = A.m; B.setShape(A, { V: v * LIT }); if (A.mat === 'own') B.setShape(A, { rho: m / A.shp.V }); W.points = []; B.changed(); side.mass.set(Math.min(30, A.m)); } });
    side.where = segIn(ctx, pc, t('ctl.where', { name: 'A' }), ['quay', 'basin', 'hook'], 'quay', v => B.put(A, v), 'where.');
    side.where.wrap.dataset.k = 'where-A';
    side.lower = slide(ctx, pc, { label: t('ctl.lower'), min: 0, max: 0.8, step: 0.005, value: W.hook.drop, format: v => fix(v * 100, 1) + ' cm', k: 'lower', change: v => { B.setHook(W.hook.x, v); B.changed(); } });
    const pg = ctx.panel(t('panel.gravity'));
    side.world = segIn(ctx, pg, t('panel.gravity'), WORLDS, 'earth', setWorld, 'world.');
    side.world.wrap.dataset.k = 'world';
    side.ownG = slide(ctx, pg, { label: t('ctl.ownG'), min: 0.1, max: 25, step: 0.1, value: 9.8, format: v => fix(v, 1) + ' m/s²', k: 'own-g', change: v => { W.ownG = v; if (W.world === 'own') { W.g = v; B.changed(); } } });
    side.ownG.row.hidden = true;
    side.earth = segIn(ctx, pg, t('ctl.earthG'), ['9.8', '10'], '9.8', v => { W.earth = +v; if (W.world === 'earth') { W.g = W.earth; W.points = []; B.changed(); } }, 'earth.');
    side.earth.wrap.dataset.k = 'earth';
    side.gNote = el('p', { class: 'meta', style: 'margin:0' }); pg.appendChild(side.gNote);
    const lp = liquidPanel(ctx, B, { ids: LIQUIDS_MYSTERY });
    const pr = ctx.panel(t('panel.pushed'));
    side.pushed = el('div', { class: 'bb-lines' }); pr.appendChild(side.pushed);
    const ps = ctx.panel(t('panel.show'));
    showBoxes(ctx, ps, W.show, ['weight', 'buoyant', 'contact', 'pull', 'values', 'percent', 'marks']);
    side.zoom = slide(ctx, ps, { label: t('ctl.zoom'), min: 0.25, max: 4, step: 0.25, value: 1, format: v => '×' + fix(v, 2), k: 'zoom', change: v => { W.zoom = v; } });
    // the dunk graph: buoyant force and apparent weight against how deep the crate's bottom is
    const pd = ctx.panel(t('panel.dunk'));
    graphCv = el('canvas', { class: 'bb-graph', width: 300, height: 170, role: 'img', 'aria-label': t('dunk.title') });
    pd.appendChild(graphCv);
    pd.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('dunk.how') }));
    const gr = el('div', { class: 'row' }); pd.appendChild(gr);
    ctx.button(gr, t('ctl.copyTable'), copyTable).dataset.k = 'copy';
    ctx.button(gr, t('ctl.clearGraph'), () => { W.points = []; drawGraph(); }).dataset.k = 'clear';
    side.table = el('textarea', { class: 'bb-table', readonly: true, rows: 4, 'aria-label': t('dunk.table') }); pd.appendChild(side.table);
    describeRow(ctx, ps, B.describe);
    keysNote(ctx);
    function record() {
      // a point each time the hanging crate rests at a new depth
      if (!A.hung || !B.isIn(A) || !A.f || A.f.speed > 1e-3) return;
      const depth = Math.max(0, W.lv - A.y);
      if (depth <= 0) return;
      const near = W.points.find(p => Math.abs(p.d - depth) < 0.004);
      const pt = { d: depth, b: A.f.buoyant, a: A.f.pull };
      if (near) Object.assign(near, pt); else { W.points.push(pt); W.points.sort((p, q) => p.d - q.d); }
    }
    function drawGraph() {
      const c = graphCv.getContext('2d'), w = graphCv.width, h = graphCv.height, P = colors();
      c.clearRect(0, 0, w, h); c.fillStyle = P.card; c.fillRect(0, 0, w, h);
      const pad = { l: 34, r: 8, t: 10, b: 26 };
      const maxD = Math.max(0.05, A.shp.h * 1.5, ...W.points.map(p => p.d)), maxF = Math.max(1, A.m * W.g * 1.05);
      const X = d => pad.l + d / maxD * (w - pad.l - pad.r), Y = f => h - pad.b - f / maxF * (h - pad.t - pad.b);
      c.strokeStyle = P.line; c.lineWidth = 1; c.beginPath(); c.moveTo(pad.l, pad.t); c.lineTo(pad.l, h - pad.b); c.lineTo(w - pad.r, h - pad.b); c.stroke();
      const txt = (s, x, y, al) => ctx.draw.text(c, s, x, y, { size: 10, weight: 700, color: P.muted, align: al || 'left' });
      txt(fN(maxF) + ' N', 2, pad.t + 4); txt('0', pad.l - 10, h - pad.b, 'left'); txt(fix(maxD * 100, 0) + ' cm', w - pad.r, h - 8, 'right'); txt(t('dunk.x'), pad.l + 4, h - 8);
      [['b', COL.buoyant], ['a', COL.pull]].forEach(([k, col]) => {
        c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 2.5; c.beginPath();
        W.points.forEach((p, i) => { const x = X(p.d), y = Y(p[k]); if (i) c.lineTo(x, y); else c.moveTo(x, y); }); c.stroke();
        W.points.forEach(p => { c.beginPath(); c.arc(X(p.d), Y(p[k]), 2.5, 0, Math.PI * 2); c.fill(); });
      });
      ctx.draw.text(c, t('arrow.buoyant'), w - 70, pad.t + 6, { size: 10, color: COL.buoyant });
      ctx.draw.text(c, t('dunk.apparent'), w - 70, pad.t + 20, { size: 10, color: COL.pull });
      side.table.value = t('dunk.head') + '\n' + W.points.map(p => [fix(p.d * 100, 1), fix(p.b, 2), fix(p.a, 2)].join('\t')).join('\n');
      graphCv.setAttribute('aria-label', t('dunk.say', { n: W.points.length }) + ' ' + W.points.slice(-4).map(p => t('dunk.point', { d: fix(p.d * 100, 1), b: fN(p.b), a: fN(p.a) })).join(' '));
    }
    function copyTable() {
      const s = side.table.value;
      try { if (navigator.clipboard) navigator.clipboard.writeText(s).catch(() => {}); } catch (e) { /* no clipboard in the frame */ }
      side.table.select(); try { document.execCommand('copy'); } catch (e) { /* selected for the student to copy */ }
      ctx.toast(t('dunk.copied'));
    }
    function refresh() {
      lp.update();
      side.where.set(B.where(A));
      side.lower.set(W.hook.drop);
      side.world.set(W.world);
      side.gNote.textContent = t('g.is', { g: fix(W.g, W.g < 10 && W.world !== 'earth' ? 2 : 1) });
      const fb = A.f ? A.f.buoyant : 0;
      side.pushed.replaceChildren(...[
        [t('read.pushedV'), fL(W.cupV) + ' L'],
        [t('read.pushedW'), fN(W.cup.reading) + ' N'],
        [t('arrow.buoyant'), (W.hide.buoyant ? '?' : fN(fb)) + ' N'],
        [t('read.weightAir'), fN(A.m * W.g) + ' N'],
        [t('read.apparent'), fN(A.hung ? W.hook.reading : Math.max(0, A.m * W.g - fb)) + ' N'],
        [t('read.tested'), Object.keys(W.tested).map(k => t('mat.' + k)).join(', ') || t('read.none')],
      ].map(r => el('p', { class: 'bb-line' }, [el('b', { text: r[0] + ': ' }), r[1]])));
      record(); drawGraph();
      if (side.after) side.after();
      ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.overflow') + ' ' + B.describe());
    }
    B.setOnChange(refresh);
    ctx.stageEl = B.start();
    sync(); refresh();
    return { stop() { ctx.stageEl.stop(); }, B, W, side, A, ask: ask.ask, answers: ask.answers, lockAsk: ask.lock, settle: B.settle, setWorld, setMat,
      debug: () => debugOf(B, { world: W.world, earth: W.earth, points: W.points.map(p => Object.assign({}, p)), table: side.table.value }) };
  }

  // ================================================================================================ Shapes
  function mountShapes(ctx) {
    const t = ctx.t, el = ctx.el;
    const tip = { on: false };
    const B = basin(ctx, { id: 'shapes', letters: true, liquidL: 80, show: { pull: false, contact: true },
      extraDraw: (c, g, P) => {
        if (!tip.on) return;
        B.W.bodies.forEach(b => {
          const s = F.stability(b.shp, b.rho, B.W.rho);
          if (!s || !B.isIn(b)) return;
          const x = g.X(b.x), yG = g.Y(b.y + s.G), yB = g.Y(b.y + s.B);
          c.fillStyle = '#D9503F'; c.beginPath(); c.arc(x - 6, yG, 5, 0, Math.PI * 2); c.fill();
          c.fillStyle = '#2F7BC4'; c.beginPath(); c.arc(x + 6, yB, 5, 0, Math.PI * 2); c.fill();
          ctx.draw.text(c, 'G', x - 18, yG, { size: 11, weight: 800, color: '#D9503F', align: 'center' });
          ctx.draw.text(c, 'B', x + 18, yB, { size: 11, weight: 800, color: '#2F7BC4', align: 'center' });
        });
      } });
    const W = B.W;
    W.rho = 1000; W.liquid = 'own'; W.ownRho = 1000;
    const A = B.body('A', { mat: 'pine', kind: 'box', w: 0.16, h: 0.16 }), Bb = B.body('B', { mat: 'pine', kind: 'ball', w: 0.16, h: 0.16 });
    B.put(A, 'basin'); B.put(Bb, 'basin');
    let cur = A;
    const side = {};
    const ask = asker(ctx);
    function setKind(k) { B.setShape(cur, { kind: k, w: cur.shp.w, h: k === 'ball' ? cur.shp.w : (cur.shp.kind === 'ball' ? side.h.get() / 100 : cur.shp.h) }); B.changed(); sync(); }
    function setMat(id) { [A, Bb].forEach(b => B.setShape(b, { mat: id, rho: F.MATERIALS[id] })); B.changed(); sync(); }
    function sync() {
      side.kind.set(cur.shp.kind); side.w.set(Math.round(cur.shp.w * 100)); side.h.set(Math.round(cur.shp.h * 100));
      side.h.input.disabled = cur.shp.kind === 'ball'; side.mat.set(A.mat);
    }
    const pc = ctx.panel(t('panel.shapes'));
    side.pick = segIn(ctx, pc, t('ctl.editing'), ['A', 'B'], 'A', v => { cur = v === 'B' ? Bb : A; sync(); }, 'obj.');
    side.pick.wrap.dataset.k = 'pick';
    side.kind = segIn(ctx, pc, t('ctl.shape'), F.SHAPES, 'box', setKind, 'shape.');
    side.kind.wrap.dataset.k = 'shape';
    side.h = slide(ctx, pc, { label: t('ctl.height'), min: 4, max: 25, step: 1, value: 16, format: v => v + ' cm', k: 'height', change: v => { B.setShape(cur, { kind: cur.shp.kind, w: cur.shp.w, h: v / 100 }); B.changed(); } });
    side.w = slide(ctx, pc, { label: t('ctl.width'), min: 4, max: 25, step: 1, value: 16, format: v => v + ' cm', k: 'width', change: v => { B.setShape(cur, { kind: cur.shp.kind, w: v / 100, h: cur.shp.kind === 'ball' ? v / 100 : cur.shp.h }); B.changed(); } });
    side.mat = segIn(ctx, pc, t('ctl.material'), MATS_SHAPES, 'pine', setMat, 'mat.');
    side.mat.wrap.dataset.k = 'material';
    const pl = ctx.panel(t('panel.liquid'));
    side.liq = slide(ctx, pl, { label: t('ctl.liqDensity'), min: 0.5, max: 3, step: 0.01, value: 1, format: v => fix(v, 2) + ' kg/L', k: 'liq-density', change: v => B.setLiquid('own', v * KGL) });
    const pr = ctx.panel(t('panel.readouts'));
    side.lines = el('div', { class: 'bb-lines' }); pr.appendChild(side.lines);
    const ps = ctx.panel(t('panel.show'));
    showBoxes(ctx, ps, W.show, ['weight', 'buoyant', 'contact', 'values', 'percent', 'marks']);
    side.zoom = slide(ctx, ps, { label: t('ctl.zoom'), min: 0.25, max: 4, step: 0.25, value: 1, format: v => '×' + fix(v, 2), k: 'zoom', change: v => { W.zoom = v; } });
    side.tip = ctx.check(ps, t('show.tipping'), false, v => { tip.on = v; refresh(); });
    side.tip.dataset.k = 'show-tipping';
    ps.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('shapes.upright') }));
    side.tipText = el('p', { class: 'meta bb-tip', style: 'margin:0' }); ps.appendChild(side.tipText);
    describeRow(ctx, ps, B.describe);
    keysNote(ctx, 'side.keysShapes');
    function refresh() {
      side.lines.replaceChildren(...[A, Bb].map(b => el('p', { class: 'bb-line' }, [el('b', { text: b.label + ': ' }), t('shape.' + b.shp.kind) + ' · ' + bodyLine(t, B, b)])));
      side.tipText.hidden = !tip.on;
      if (tip.on) side.tipText.textContent = [A, Bb].map(b => { const s = F.stability(b.shp, b.rho, W.rho); return b.label + ': ' + (s ? t('tip.' + s.verdict, { gm: fix(s.GM * 100, 1) }) : t('tip.sinks')); }).join(' ');
      if (side.after) side.after();
      ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.shapes') + ' ' + B.describe());
    }
    B.setOnChange(refresh);
    ctx.stageEl = B.start();
    sync(); refresh();
    return { stop() { ctx.stageEl.stop(); }, B, W, side, A, Bb, ask: ask.ask, answers: ask.answers, lockAsk: ask.lock, settle: B.settle, setMat,
      pick(id) { cur = id === 'B' ? Bb : A; side.pick.set(id); sync(); }, setKind,
      debug: () => debugOf(B, { tipping: tip.on, tipText: side.tipText.textContent }) };
  }

  // ================================================================================================ Dive
  // A bottle you fill (in a 1.2 m test well) or a small submarine with ballast tanks (in the 10 m bay), in fresh water.
  function mountDive(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    const rho = F.FLUIDS.fresh, g = F.GRAVITY.earth;
    const FILLS = { petrol: F.FLUIDS.petrol, oil: F.FLUIDS.oil, water: 1000, sand: 1600, concrete: F.MATERIALS.concrete, copper: F.MATERIALS.copper, mysV: F.MATERIALS.mysV, mysW: F.MATERIALS.mysW };
    const FILL_COLOR = { petrol: '#E9D98A', oil: '#D9B23C', water: '#5FB8F0', sand: '#D9B98A', concrete: '#A7A39A', copper: '#C8743A', own: '#9A9A9A', mysV: '#AB47BC', mysW: '#9CCC65' };
    const st = { ownFill: 2000, mode: 'bottle', fill: 'sand', fillL: 0, ballast: 8, band: 0, target: [3.5, 4.5], held: false, show: { weight: true, buoyant: true, net: true, values: true } };
    const well = { surface: 1.2, floor: 0 }, bay = { surface: 10, floor: 0 };
    const tube = F.shape('tube', 0.085, F.bottle(0, 0).V / (Math.PI / 4 * 0.085 * 0.085));
    const hull = F.shape('log', 0.629, 0.45);
    const bot = { m: 0, y: 1.2 - 0.1, v: 0, h: tube.h, under: tube.under, area: 0.085 * 0.085 };
    const sb = { m: 0, y: 10 - 0.3, v: 0, h: hull.h, under: hull.under, area: 0.629 * 0.45, damp: 2 };
    let f = null, geo = null, drag = null;
    function sys() { return st.mode === 'bottle' ? F.bottle(st.fill === 'own' ? st.ownFill : FILLS[st.fill] || 0, st.fillL) : F.sub(st.ballast, rho); }
    function cur() { return st.mode === 'bottle' ? bot : sb; }
    function env() { const w = st.mode === 'bottle' ? well : bay; return { rho, g, surface: w.surface, floor: w.floor }; }
    function stepIt(dt) {
      const b = cur(), s = sys(); b.m = s.m;
      if (st.held) { f = { weight: b.m * g, buoyant: rho * b.under(env().surface - b.y) * g, net: 0, speed: 0 }; return; }
      f = F.step(b, dt, env());
      if (st.mode === 'sub') {
        const depth = bay.surface - (sb.y + sb.h / 2);
        st.band = depth >= st.target[0] && depth <= st.target[1] ? st.band + dt : 0;
      }
    }
    // the side panel
    const ask = asker(ctx), side = {};
    const pm = ctx.panel(t('panel.dive'));
    side.mode = segIn(ctx, pm, t('ctl.object'), ['bottle', 'sub'], 'bottle', v => { st.mode = v; st.band = 0; panes(); refresh(); }, 'dive.');
    side.mode.wrap.dataset.k = 'dive';
    side.bottle = el('div', { class: 'bb-pane' }); pm.appendChild(side.bottle);
    side.fill = segIn(ctx, side.bottle, t('ctl.fill'), FILL_IDS, st.fill, v => { st.fill = v; side.ownFill.row.hidden = v !== 'own'; refresh(); }, 'fill.');
    side.fill.wrap.dataset.k = 'fill';
    side.ownFill = slide(ctx, side.bottle, { label: t('ctl.fillDensity'), min: 0.05, max: 20, step: 0.05, value: st.ownFill / KGL, format: v => fix(v, 2) + ' kg/L', k: 'fill-density', change: v => { st.ownFill = v * KGL; refresh(); } });
    side.ownFill.row.hidden = true;
    side.amount = slide(ctx, side.bottle, { label: t('ctl.amount'), min: 0, max: 1000, step: 5, value: 0, format: v => v + ' mL', k: 'amount', change: v => { st.fillL = v / 1000; refresh(); } });
    const br = el('div', { class: 'row' }); side.bottle.appendChild(br);
    ctx.button(br, t('ctl.pushUnder'), () => { bot.y = 0.5; bot.v = 0; refresh(); }).dataset.k = 'push-under';
    ctx.button(br, t('ctl.toSurface'), () => { bot.y = well.surface - bot.h * 0.5; bot.v = 0; refresh(); }).dataset.k = 'to-surface';
    side.sub = el('div', { class: 'bb-pane' }); pm.appendChild(side.sub);
    const sr = el('div', { class: 'row' }); side.sub.appendChild(sr);
    ctx.button(sr, t('ctl.pumpIn'), () => setBallast(st.ballast + 0.5)).dataset.k = 'pump-in';
    ctx.button(sr, t('ctl.blowOut'), () => setBallast(st.ballast - 0.5)).dataset.k = 'blow-out';
    side.tanks = el('p', { class: 'bb-line' }); side.sub.appendChild(side.tanks);
    side.sub.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('sub.how') }));
    const pr = ctx.panel(t('panel.readouts'));
    side.lines = el('div', { class: 'bb-lines' }); pr.appendChild(side.lines);
    const ps = ctx.panel(t('panel.show'));
    showBoxes(ctx, ps, st.show, ['weight', 'buoyant', 'net', 'values']);
    describeRow(ctx, ps, describe);
    keysNote(ctx, 'side.keysDive');
    function setBallast(v) { st.ballast = Math.max(0, Math.min(F.SUB.tankL, Math.round(v * 2) / 2)); refresh(); }
    function panes() { side.bottle.hidden = st.mode !== 'bottle'; side.sub.hidden = st.mode !== 'sub'; side.mode.set(st.mode); }
    function fateNow() { return F.fate(sys().density, rho); }
    function describe() {
      const s = sys(), b = cur(), e = env();
      const depth = e.surface - (b.y + b.h);
      const where = b.y <= e.floor + 1e-3 ? t('dive.atBottom') : depth < 0 ? t('dive.atSurface') : t('dive.under', { d: fix(depth, 2) });
      return t(st.mode === 'bottle' ? 'dive.bottleSay' : 'dive.subSay', { m: fKg(s.m), v: fL(s.V), d: fD(s.density), fate: t('fate.' + fateNow()), where, w: fN(f ? f.weight : s.m * g), b: fN(f ? f.buoyant : 0) });
    }
    function refresh() {
      const s = sys();
      side.tanks.textContent = t('sub.tanks', { l: fix(st.ballast, 1), of: F.SUB.tankL });
      const rows = [[t('read.system'), fKg(s.m) + ' kg · ' + fL(s.V) + ' L · ' + fD(s.density) + ' kg/L'], [t('read.liquidD'), fD(rho) + ' kg/L'], [t('read.fate'), t('fate.' + fateNow())]];
      if (st.mode === 'bottle') rows.splice(1, 0, [t('read.fillD'), t('fill.' + st.fill) + ' · ' + dOf(st.fill, st.fill === 'own' ? st.ownFill : FILLS[st.fill]) + ' kg/L · ' + fix(st.fillL * 1000, 0) + ' mL'], [t('read.air'), fix((1 - st.fillL) * 1000, 0) + ' mL']);
      if (st.mode === 'sub') rows.push([t('read.depth'), fix(Math.max(0, bay.surface - (sb.y + sb.h / 2)), 2) + ' m'], [t('read.band'), fix(st.band, 1) + ' s']);
      rows.push([t('read.speedOne'), fix(f ? f.speed * 100 : 0, 1) + ' cm/s']);
      side.lines.replaceChildren(...rows.map(r => el('p', { class: 'bb-line' }, [el('b', { text: r[0] + ': ' }), r[1]])));
      if (side.after) side.after();
      ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.dive') + ' ' + describe());
    }
    function layout(w, h) {
      let top = 6;
      const goalEl = ctx.side.parentElement && ctx.side.parentElement.querySelector('.stage .goal');
      if (goalEl && ctx.stageEl) { const gr = goalEl.getBoundingClientRect(), sr = ctx.stageEl.canvas.getBoundingClientRect(); top = Math.max(6, gr.bottom - sr.top + 4); }
      const e = env(), deep = e.surface + (st.mode === 'bottle' ? 0.25 : 1.5);
      const S = (h - top - 30) / deep;
      return { S, top, X: x => w / 2 + x * S, Y: y => h - 24 - y * S, w, h };
    }
    function draw(c, w, h, dt) {
      if (w < 120 || h < 120) return;
      stepIt(dt);
      geo = layout(w, h);
      const P = colors(), e = env(), Y = geo.Y, S = geo.S;
      const sky = c.createLinearGradient(0, 0, 0, Y(e.surface)); sky.addColorStop(0, P.dark ? '#16243A' : '#BFE3F7'); sky.addColorStop(1, P.dark ? '#22384F' : '#EAF6FC');
      c.fillStyle = sky; c.fillRect(0, 0, w, h);
      const wg = c.createLinearGradient(0, Y(e.surface), 0, Y(0)); wg.addColorStop(0, '#5FB8F0'); wg.addColorStop(1, '#174A78');
      c.fillStyle = wg; c.fillRect(0, Y(e.surface), w, Y(0) - Y(e.surface));
      c.fillStyle = P.dark ? '#3A3833' : '#CDBF9F'; c.fillRect(0, Y(0), w, h - Y(0));
      // the depth gauge on the left: every 10 cm (well) or every metre (bay)
      const stepM = st.mode === 'bottle' ? 0.1 : 1;
      c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 1;
      for (let d = 0; d <= e.surface + 1e-9; d += stepM) { const y = Y(e.surface - d); c.beginPath(); c.moveTo(0, y); c.lineTo(16, y); c.stroke(); D.text(c, fix(d, st.mode === 'bottle' ? 1 : 0) + ' m', 20, y, { size: 11, color: '#fff' }); }
      if (st.mode === 'sub') {
        // the target band
        const y1 = Y(e.surface - st.target[0]), y2 = Y(e.surface - st.target[1]);
        c.fillStyle = 'rgba(255,210,63,0.28)'; c.fillRect(0, y1, w, y2 - y1);
        c.strokeStyle = '#FFD23F'; c.setLineDash([6, 6]); c.lineWidth = 2; [y1, y2].forEach(y => { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }); c.setLineDash([]);
        D.pill(c, w - 70, (y1 + y2) / 2, t('sub.target'), '#B07A00', { size: 11 });
      }
      const b = cur(), s = sys(), cx = w / 2;
      const bw = Math.max(st.mode === 'bottle' ? 26 : 70, (st.mode === 'bottle' ? 0.085 : 0.629) * S), bh = Math.max(st.mode === 'bottle' ? 60 : 44, b.h * S);
      const yb = Y(b.y), yt = yb - bh;
      if (st.mode === 'bottle') {
        D.rr(c, cx - bw / 2, yt, bw, bh, 8); c.fillStyle = 'rgba(230,245,255,0.55)'; c.fill(); c.strokeStyle = '#141414'; c.lineWidth = 2; c.stroke();
        c.fillStyle = '#3C7FC9'; c.fillRect(cx - bw * 0.18, yt - 10, bw * 0.36, 12);
        const fh = bh * st.fillL; c.fillStyle = FILL_COLOR[st.fill] || '#6E737A';
        c.fillRect(cx - bw / 2 + 3, yb - fh - 2, bw - 6, fh);
      } else {
        D.rr(c, cx - bw / 2, yt, bw, bh, bh / 2); c.fillStyle = '#E8B422'; c.fill(); c.strokeStyle = '#141414'; c.lineWidth = 2; c.stroke();
        c.fillStyle = '#E8B422'; c.fillRect(cx - 10, yt - 14, 26, 16); c.strokeRect(cx - 10, yt - 14, 26, 16);
        // the ballast tanks, filled to the water in them
        const tw = bw * 0.6, th = bh * 0.3, tx = cx - tw / 2, ty = yb - th - 4;
        c.fillStyle = 'rgba(255,255,255,0.8)'; c.fillRect(tx, ty, tw, th);
        c.fillStyle = '#2E86C1'; c.fillRect(tx, ty + th * (1 - st.ballast / F.SUB.tankL), tw, th * st.ballast / F.SUB.tankL);
        c.strokeRect(tx, ty, tw, th);
        c.fillStyle = '#9CC8F5'; c.beginPath(); c.arc(cx + bw * 0.3, yt + bh * 0.35, bh * 0.12, 0, Math.PI * 2); c.fill(); c.stroke();
      }
      // the surface over everything under it (a thin bright line)
      c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, Y(e.surface)); c.lineTo(w, Y(e.surface)); c.stroke();
      if (f) {
        const list = [];
        if (st.show.weight) list.push({ kind: 'weight', value: -f.weight, dx: -14 });
        if (st.show.buoyant) list.push({ kind: 'buoyant', value: f.buoyant, dx: 14 });
        if (st.show.net && Math.abs(f.net) > 0.01) list.push({ kind: 'net', value: f.net, dx: bw / 2 + 22 });
        const scale = st.mode === 'bottle' ? 6 : 0.12;
        arrows(c, D, list, { cx, cy: (yb + yt) / 2, top: yt, bottom: yb }, { scale, t, values: st.show.values, max: h * 0.3 });
      }
      D.pill(c, cx, Math.max(14, yt - 24), t('fate.' + fateNow()) + ' · ' + fD(s.density) + ' kg/L', null, { size: 12 });
      if (performance.now() - (draw.at || 0) > 220) { draw.at = performance.now(); refresh(); }
    }
    function down(x, y) {
      if (!geo) return;
      const b = cur(), yb = geo.Y(b.y), bh = Math.max(st.mode === 'bottle' ? 60 : 44, b.h * geo.S);
      if (Math.abs(x - geo.w / 2) < 60 && y <= yb + 6 && y >= yb - bh - 16) { drag = { oy: (geo.Y(0) - y) / geo.S - b.y }; st.held = true; }
    }
    function move(x, y) { if (!drag) return; const b = cur(), e = env(); b.y = Math.max(0, Math.min(e.surface + 0.1 * (st.mode === 'bottle' ? 1 : 5), (geo.Y(0) - y) / geo.S - drag.oy)); b.v = 0; }
    function up() { if (!drag) return; drag = null; st.held = false; ctx.announce(describe()); }
    function key(e) {
      const k = e.key, b = cur(), stp = st.mode === 'bottle' ? (e.shiftKey ? 0.1 : 0.02) : (e.shiftKey ? 1 : 0.2);
      if (st.mode === 'sub' && (k === 'ArrowDown' || k === 'ArrowUp') && !e.altKey) { e.preventDefault(); setBallast(st.ballast + (k === 'ArrowDown' ? 0.5 : -0.5)); ctx.announce(side.tanks.textContent); return; }
      if (st.mode === 'bottle' && (k === 'ArrowDown' || k === 'ArrowUp')) { e.preventDefault(); st.held = true; b.y = Math.max(0, Math.min(well.surface, b.y + (k === 'ArrowUp' ? stp : -stp))); b.v = 0; ctx.announce(describe()); return; }
      if ((k === ' ' || k === 'Enter') && st.held) { e.preventDefault(); st.held = false; ctx.announce(describe()); }
    }
    panes();
    ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.dive') });
    refresh();
    return { stop() { ctx.stageEl.stop(); }, st, side, ask: ask.ask, answers: ask.answers, lockAsk: ask.lock,
      setMode(v) { st.mode = v; panes(); refresh(); }, setFill(k, l) { st.fill = k; st.fillL = l; side.fill.set(k); side.amount.set(Math.round(l * 1000)); refresh(); }, setBallast,
      place(depthOfTop) { const b = cur(), e = env(); b.y = e.surface - depthOfTop - b.h; b.v = 0; },
      bottle: () => ({ y: bot.y, h: bot.h }), sub: () => ({ y: sb.y, h: sb.h }), fate: fateNow, sys,
      debug: () => ({ mode: st.mode, fill: st.fill, fillL: st.fillL, ballast: st.ballast, band: st.band, fate: fateNow(), sys: sys(), y: cur().y, h: cur().h, f: f && Object.assign({}, f), held: st.held, described: describe() }) };
  }

  // ================================================================================================ Cargo
  function mountCargo(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    const st = { boatL: 10, size: 'medium', mat: 'pine', V: 1, ownRho: 3000, liquid: 'fresh', rho: F.FLUIDS.fresh, ownLiq: 1500, crane: 0, flooded: false,
      show: { weight: true, buoyant: true, contact: true, values: true, lines: true }, zoom: 1, hideMax: false };
    const CRANE_KG = 1, g = F.GRAVITY.earth, surface = 0.3;
    const boat = { m: 0, y: surface - 0.05, v: 0, h: 0.15, under: () => 0, area: 0.06 };
    let f = null, geo = null;
    const B = () => (st.size === 'own' ? F.boatOf(st.boatL) : F.BOATS[st.size]);
    const cargoRho = () => (st.mat === 'own' ? st.ownRho : F.MATERIALS[st.mat]);
    const cargoM = () => cargoRho() * st.V * LIT + st.crane * CRANE_KG;
    const cargoV = () => st.V * LIT + st.crane * CRANE_KG / F.MATERIALS.iron;
    function rebuild() {
      const b = B(), shell = b.m / F.MATERIALS.aluminum;
      boat.m = b.m + cargoM(); boat.h = b.H; boat.area = b.L * b.W;
      boat.under = d => (st.flooded ? (shell + cargoV()) * Math.max(0, Math.min(1, d / b.H)) : b.L * b.W * Math.max(0, Math.min(d, b.H)));
    }
    function stepIt(dt) {
      rebuild();
      f = F.step(boat, dt, { rho: st.rho, g, surface, floor: 0.01 });
      if (!st.flooded && surface - boat.y >= B().H - 1e-4) { st.flooded = true; ctx.announce(t('cargo.flooded')); }
    }
    function settle() { for (let i = 0; i < 300; i++) stepIt(0.05); }
    function rest() { return F.boatRest(B(), cargoM(), cargoV(), st.rho); }
    function stateWord() { if (st.flooded) return rest().sinks || boat.y <= 0.011 ? 'sunk' : 'floodedAfloat'; return 'afloat'; }
    function changed() { rebuild(); if (ctx.reduce) settle(); refresh(); }
    function drain(lift) {
      st.flooded = false;
      if (lift) st.crane = 0;
      rebuild();
      boat.y = surface - Math.min(B().H * 0.98, (boat.m / (st.rho * B().L * B().W))); boat.v = 0;
      changed();
    }
    const ask = asker(ctx), side = {};
    const pb = ctx.panel(t('panel.boat'));
    side.size = segIn(ctx, pb, t('ctl.boatSize'), ['small', 'medium', 'large', 'own'], st.size, v => { st.size = v; if (v !== 'own') { st.boatL = Math.round(F.boatVolume(F.BOATS[v]) / LIT); side.boatL.set(st.boatL); } drain(false); }, 'size.');
    side.size.wrap.dataset.k = 'size';
    side.boatL = slide(ctx, pb, { label: t('ctl.boatVolume'), min: 5, max: 30, step: 1, value: st.boatL, format: v => v + ' L', k: 'boat-volume', change: v => { st.boatL = v; st.size = 'own'; side.size.set('own'); drain(false); } });
    const dr = el('div', { class: 'row' }); pb.appendChild(dr);
    ctx.button(dr, t('ctl.pump'), () => drain(false)).dataset.k = 'pump';
    ctx.button(dr, t('ctl.lift'), () => drain(true)).dataset.k = 'lift';
    const cr = el('div', { class: 'row' }); pb.appendChild(cr);
    ctx.button(cr, t('ctl.craneAdd'), () => { st.crane = Math.min(12, st.crane + 1); changed(); }).dataset.k = 'crane-add';
    ctx.button(cr, t('ctl.craneTake'), () => { st.crane = Math.max(0, st.crane - 1); changed(); }).dataset.k = 'crane-take';
    side.max = el('p', { class: 'bb-line bb-max', hidden: true }); pb.appendChild(side.max);
    const pc = ctx.panel(t('panel.cargo'));
    side.mat = segIn(ctx, pc, t('ctl.material'), MATS_CARGO, st.mat, v => { st.mat = v; side.own.row.hidden = v !== 'own'; changed(); }, 'mat.');
    side.mat.wrap.dataset.k = 'material';
    side.vol = slide(ctx, pc, { label: t('ctl.volume'), min: 0.05, max: 3, step: 0.01, value: st.V, format: v => fix(v, 2) + ' L', k: 'volume', change: v => { st.V = v; changed(); } });
    side.own = slide(ctx, pc, { label: t('ctl.density'), min: 0.1, max: 25, step: 0.05, value: st.ownRho / KGL, format: v => fix(v, 2) + ' kg/L', k: 'density', change: v => { st.ownRho = v * KGL; changed(); } });
    side.own.row.hidden = true;
    side.cm = el('p', { class: 'bb-line' }); pc.appendChild(side.cm);
    const pl = ctx.panel(t('panel.liquid'));
    side.liq = segIn(ctx, pl, t('panel.liquid'), LIQUIDS_MYSTERY, 'fresh', v => { st.liquid = v; st.rho = v === 'own' ? st.ownLiq : F.FLUIDS[v]; side.ownLiq.row.hidden = v !== 'own'; changed(); }, 'liq.');
    side.liq.wrap.dataset.k = 'liquid';
    side.ownLiq = slide(ctx, pl, { label: t('ctl.ownLiquid'), min: 0.5, max: 15, step: 0.01, value: 1.5, format: v => fix(v, 2) + ' kg/L', k: 'own-liquid', change: v => { st.ownLiq = v * KGL; st.liquid = 'own'; st.rho = st.ownLiq; side.liq.set('own'); changed(); } });
    side.ownLiq.row.hidden = true;
    const pr = ctx.panel(t('panel.readouts'));
    side.lines = el('div', { class: 'bb-lines' }); pr.appendChild(side.lines);
    const ps = ctx.panel(t('panel.show'));
    showBoxes(ctx, ps, st.show, ['weight', 'buoyant', 'contact', 'values', 'lines']);
    side.zoom = slide(ctx, ps, { label: t('ctl.zoom'), min: 0.25, max: 4, step: 0.25, value: 1, format: v => '×' + fix(v, 2), k: 'zoom', change: v => { st.zoom = v; } });
    describeRow(ctx, ps, describe);
    keysNote(ctx, 'side.keysCargo');
    function maxKnown() { const s = ctx.store.get('lab.stars', {}) || {}; return !!s.maxcargo && !st.hideMax; }
    function describe() {
      const r = rest();
      return t('cargo.say', { size: t('size.' + st.size), cargo: fKg(cargoM()), liq: t('liq.' + st.liquid), state: t('cargo.' + stateWord()), fb: fix(r.freeboard * 100, 1), w: fN(boat.m * g), b: fN(f ? f.buoyant : 0) });
    }
    function refresh() {
      const b = B(), r = rest();
      side.cm.textContent = t('cargo.crate', { m: fKg(cargoRho() * st.V * LIT), v: fix(st.V, 2), d: dOf(st.mat, cargoRho()), n: st.crane });
      const rows = [[t('read.boat'), fKg(b.m) + ' kg · ' + fix(F.boatVolume(b) / LIT, 0) + ' L'], [t('read.cargo'), fKg(cargoM()) + ' kg'],
        [t('read.state'), t('cargo.' + stateWord())], [t('read.draft'), fix(Math.min(b.H, Math.max(0, surface - boat.y)) * 100, 1) + ' cm · ' + t('read.freeboard', { n: fix(r.freeboard * 100, 1) })]];
      side.lines.replaceChildren(...rows.map(x => el('p', { class: 'bb-line' }, [el('b', { text: x[0] + ': ' }), x[1]])));
      side.max.hidden = !maxKnown();
      if (maxKnown()) side.max.textContent = t('cargo.max', { kg: fix(F.maxLoad(b, st.rho), 2), liq: t('liq.' + st.liquid) });
      if (side.after) side.after();
      ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.cargo') + ' ' + describe());
    }
    function layout(w, h) {
      let top = 6;
      const goalEl = ctx.side.parentElement && ctx.side.parentElement.querySelector('.stage .goal');
      if (goalEl && ctx.stageEl) { const gr = goalEl.getBoundingClientRect(), sr = ctx.stageEl.canvas.getBoundingClientRect(); top = Math.max(6, gr.bottom - sr.top + 4); }
      const worldW = 1.0, worldH = 0.62, S = Math.min((w - 20) / worldW, (h - top - 10) / worldH);
      const ox = (w - worldW * S) / 2, oy = h - 8;
      return { S, X: x => ox + x * S, Y: y => oy - y * S, w, h };
    }
    function draw(c, w, h, dt) {
      if (w < 120 || h < 120) return;
      stepIt(dt);
      if (ctx.reduce && f && f.speed > 1e-3) settle();
      geo = layout(w, h);
      const P = colors(), X = geo.X, Y = geo.Y, S = geo.S, b = B();
      c.fillStyle = P.dark ? '#16243A' : '#DCEFFA'; c.fillRect(0, 0, w, h);
      // the crane on the right
      c.fillStyle = '#E8B422'; c.fillRect(X(0.9), Y(0.6), 10, Y(0) - Y(0.6)); c.fillRect(X(0.55), Y(0.6), X(0.92) - X(0.55), 8);
      c.strokeStyle = '#141414'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(X(0.58), Y(0.6) + 8); c.lineTo(X(0.58), Y(0.5)); c.stroke();
      // the basin and its liquid
      const x0 = X(0.05), x1 = X(0.95);
      const col = LIQ_COLOR[st.liquid] || LIQ_COLOR.own;
      const bx = X(0.42), by = Y(boat.y), bL = b.L * S, bH = b.H * S;
      // the boat: an open hull, its cargo in it
      c.fillStyle = '#C3CAD2'; c.strokeStyle = '#141414'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(bx - bL / 2, by - bH); c.lineTo(bx - bL / 2, by); c.lineTo(bx + bL / 2, by); c.lineTo(bx + bL / 2, by - bH); c.lineTo(bx + bL / 2 - 4, by - bH); c.lineTo(bx + bL / 2 - 4, by - 4); c.lineTo(bx - bL / 2 + 4, by - 4); c.lineTo(bx - bL / 2 + 4, by - bH); c.closePath(); c.fill(); c.stroke();
      const side3 = Math.cbrt(st.V * LIT) * S, cc = st.mat === 'own' ? MAT_COLOR.own : MAT_COLOR[st.mat];
      D.rr(c, bx - side3 / 2, by - 4 - side3, side3, side3, 3); c.fillStyle = cc; c.fill(); c.stroke();
      const cs = Math.cbrt(CRANE_KG / F.MATERIALS.iron) * S;
      for (let i = 0; i < st.crane; i++) { const cx = bx + side3 / 2 + 4 + (i % 4) * (cs + 2), cy = by - 4 - cs * (1 + Math.floor(i / 4)); D.rr(c, cx, cy, cs, cs, 2); c.fillStyle = '#6E737A'; c.fill(); c.stroke(); }
      // load lines on the hull: F (fresh) above S (sea)
      if (st.show.lines) {
        const ll = F.loadLines(b);
        [['F', ll.fresh], ['S', ll.sea]].forEach(([k, d], i) => { const yy = by - d * S; c.strokeStyle = '#B07A00'; c.lineWidth = 2; c.beginPath(); c.moveTo(bx - bL / 2 + 6, yy); c.lineTo(bx - bL / 2 + 26, yy); c.stroke(); D.text(c, k, bx - bL / 2 + 30 + i * 0, yy, { size: 10, weight: 800, color: '#B07A00' }); });
      }
      if (st.flooded) { c.save(); c.globalAlpha = 0.5; c.fillStyle = col; c.fillRect(bx - bL / 2 + 4, by - bH, bL - 8, bH - 4); c.restore(); }
      // the liquid over everything under the surface
      const yl = Y(surface);
      c.save(); c.globalAlpha = st.liquid === 'mercury' ? 0.75 : 0.5; c.fillStyle = col; c.fillRect(x0, yl, x1 - x0, Y(0) - yl); c.restore();
      c.strokeStyle = P.dark ? 'rgba(220,235,245,0.7)' : 'rgba(60,90,110,0.75)'; c.lineWidth = 4; c.beginPath(); c.moveTo(x0, Y(0.5)); c.lineTo(x0, Y(0)); c.lineTo(x1, Y(0)); c.lineTo(x1, Y(0.5)); c.stroke();
      c.strokeStyle = D.shade(col, -0.3); c.lineWidth = 2; c.beginPath(); c.moveTo(x0, yl); c.lineTo(x1, yl); c.stroke();
      if (maxKnown()) D.pill(c, X(0.78), Y(0.55), t('cargo.sinksAt', { kg: fix(F.maxLoad(b, st.rho), 2) }), '#B07A00', { size: 11 });
      if (f) {
        const sc = 1.6 * st.zoom * (S / 400), list = [], cargoW = cargoM() * g;
        if (st.show.weight) list.push({ kind: 'weight', value: -b.m * g, dx: -bL / 2 + 16 });
        if (st.show.buoyant) list.push({ kind: 'buoyant', value: f.buoyant, dx: bL / 2 - 16 });
        if (st.show.contact && !st.flooded) list.push({ kind: 'push', value: -cargoW, from: 'top', dx: 0 });
        arrows(c, D, list, { cx: bx, cy: by - bH / 2, top: by - 4 - side3, bottom: by }, { scale: sc, t, values: st.show.values, max: h * 0.35 });
        // the crate's own: its weight, the boat floor's push up
        const cl = [];
        if (st.show.weight) cl.push({ kind: 'weight', value: -cargoRho() * st.V * LIT * g, dx: -side3 / 2 - 8, labels: false });
        if (st.show.contact && !st.flooded) cl.push({ kind: 'contact', value: cargoRho() * st.V * LIT * g, from: 'bottom', dx: side3 / 2 + 8 });
        arrows(c, D, cl, { cx: bx, cy: by - 4 - side3 / 2, top: by - 4 - side3, bottom: by - 4 }, { scale: sc, t, values: st.show.values, max: h * 0.35 });
      }
      D.pill(c, bx, Math.max(16, by - bH - side3 - 16), t('cargo.' + stateWord()), st.flooded ? '#BE3329' : '#1F9D63', { size: 12 });
      if (performance.now() - (draw.at || 0) > 220) { draw.at = performance.now(); refresh(); }
    }
    function key(e) {
      const k = e.key;
      if (k === '+' || k === '=') { e.preventDefault(); st.crane = Math.min(12, st.crane + 1); changed(); ctx.announce(describe()); }
      else if (k === '-') { e.preventDefault(); st.crane = Math.max(0, st.crane - 1); changed(); ctx.announce(describe()); }
      else if (k === 'p' || k === 'P') { e.preventDefault(); drain(false); ctx.announce(describe()); }
      else if (k === 'l' || k === 'L') { e.preventDefault(); drain(true); ctx.announce(describe()); }
      else if (k === 'ArrowUp' || k === 'ArrowDown') { e.preventDefault(); st.V = Math.max(0.05, Math.min(3, Math.round((st.V + (k === 'ArrowUp' ? 0.01 : -0.01)) * 100) / 100)); side.vol.set(st.V); changed(); ctx.announce(side.cm.textContent); }
    }
    rebuild(); boat.y = surface - Math.min(B().H * 0.98, boat.m / (st.rho * B().L * B().W));
    ctx.stageEl = ctx.stage({ draw, key, label: t('bench.cargo') });
    refresh();
    return { stop() { ctx.stageEl.stop(); }, st, side, ask: ask.ask, answers: ask.answers, lockAsk: ask.lock, settle, rest, stateWord,
      set(o) { Object.assign(st, o); if (o.liquid) st.rho = F.FLUIDS[o.liquid]; side.size.set(st.size); if (st.size !== 'own') { st.boatL = Math.round(F.boatVolume(F.BOATS[st.size]) / LIT); side.boatL.set(st.boatL); } side.mat.set(st.mat); side.vol.set(st.V); side.liq.set(st.liquid); drain(false); },
      debug: () => ({ size: st.size, mat: st.mat, V: st.V, liquid: st.liquid, rho: st.rho, crane: st.crane, flooded: st.flooded, state: stateWord(), cargoM: cargoM(), rest: rest(), y: boat.y, f: f && Object.assign({}, f), max: side.max.hidden ? '' : side.max.textContent, described: describe() }) };
  }

  // ================================================================================================ Pressure
  function mountPressure(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    const st = { liquid: 'fresh', rho: F.FLUIDS.fresh, probe: 1, dir: 'down', crateTop: 1.5, side: 1, formula: false, seen: {}, g: F.GRAVITY.earth };
    const DEEP = 5;
    let geo = null, drag = null;
    const ask = asker(ctx), side = {};
    const pp = ctx.panel(t('panel.probe'));
    side.probe = slide(ctx, pp, { label: t('ctl.probe'), min: 0, max: DEEP, step: 0.05, value: st.probe, format: v => fix(v, 2) + ' m', k: 'probe', change: v => { st.probe = v; refresh(); } });
    side.dir = segIn(ctx, pp, t('ctl.point'), ['down', 'side', 'up'], 'down', v => { st.dir = v; refresh(); }, 'dir.');
    side.dir.wrap.dataset.k = 'dir';
    side.gauge = el('p', { class: 'bb-gauge' }); pp.appendChild(side.gauge);
    const pc = ctx.panel(t('panel.pcrate'));
    side.crate = slide(ctx, pc, { label: t('ctl.crateDepth'), min: 0, max: DEEP - 1, step: 0.05, value: st.crateTop, format: v => fix(v, 2) + ' m', k: 'crate-depth', change: v => { st.crateTop = v; refresh(); } });
    side.faces = el('div', { class: 'bb-lines' }); pc.appendChild(side.faces);
    const pl = ctx.panel(t('panel.liquid'));
    side.liq = segIn(ctx, pl, t('panel.liquid'), LIQUIDS.slice(0, 6), 'fresh', v => { st.liquid = v; st.rho = F.FLUIDS[v]; refresh(); }, 'liq.');
    side.liq.wrap.dataset.k = 'liquid';
    const pf = ctx.panel(t('panel.formula'));
    side.formulaBox = ctx.check(pf, t('show.formula'), false, v => { st.formula = v; refresh(); });
    side.formulaBox.dataset.k = 'show-formula';
    side.formula = el('div', { class: 'bb-lines bb-formula', hidden: true }); pf.appendChild(side.formula);
    describeRow(ctx, pf, describe);
    keysNote(ctx, 'side.keysPressure');
    function P(d) { return F.pressure(st.rho, d, st.g); }
    function describe() { const p = P(st.probe); return t('pr.say', { d: fix(st.probe, 2), liq: t('liq.' + st.liquid), add: fix(p.gauge / 1000, 1), abs: fix(p.absolute / 1000, 1) }); }
    function refresh() {
      const p = P(st.probe);
      if (Math.abs(st.probe - Math.round(st.probe)) < 0.026) st.seen[Math.round(st.probe)] = true;
      side.gauge.textContent = t('pr.gauge', { abs: fix(p.absolute / 1000, 1), add: fix(p.gauge / 1000, 1), dir: t('dir.' + st.dir) });
      const ff = F.faceForces(st.rho, st.g, st.crateTop, st.side, st.side);
      side.faces.replaceChildren(...[[t('pr.top'), fix(ff.down / 1000, 1) + ' kN ' + t('pr.downward')], [t('pr.bottom'), fix(ff.up / 1000, 1) + ' kN ' + t('pr.upward')], [t('pr.sides'), fix(ff.side / 1000, 1) + ' kN ' + t('pr.each')], [t('pr.diff'), fix(ff.net / 1000, 2) + ' kN'], [t('pr.rvg'), fix(F.buoyant(st.rho, st.side ** 3, st.g) / 1000, 2) + ' kN']]
        .map(r => el('p', { class: 'bb-line' }, [el('b', { text: r[0] + ': ' }), r[1]])));
      side.formula.hidden = !st.formula;
      if (st.formula) side.formula.replaceChildren(...[
        t('fx.p', { r: fix(st.rho, 0), g: fix(st.g, 1), h: fix(st.probe, 2), p: fix(p.gauge, 0), k: fix(p.gauge / 1000, 2) }),
        t('fx.abs', { k: fix(p.gauge / 1000, 2), a: fix(p.absolute / 1000, 2) }),
        t('fx.faces', { pb: fix(ff.Pbottom / 1000, 2), pt: fix(ff.Ptop / 1000, 2), A: fix(st.side * st.side, 2), n: fix(ff.net / 1000, 2) }),
        t('fx.archimedes', { r: fix(st.rho, 0), g: fix(st.g, 1), v: fix(st.side ** 3, 2), n: fix(F.buoyant(st.rho, st.side ** 3, st.g) / 1000, 2) }),
      ].map(s => el('p', { class: 'bb-line', text: s })));
      side.probe.set(st.probe);
      if (side.after) side.after();
      ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.pressure') + ' ' + describe());
    }
    function layout(w, h) {
      let top = 6;
      const goalEl = ctx.side.parentElement && ctx.side.parentElement.querySelector('.stage .goal');
      if (goalEl && ctx.stageEl) { const gr = goalEl.getBoundingClientRect(), sr = ctx.stageEl.canvas.getBoundingClientRect(); top = Math.max(6, gr.bottom - sr.top + 4); }
      const S = (h - top - 34) / (DEEP + 0.6);
      return { S, top, Y: d => top + 0.6 * S + d * S, w, h };
    }
    function draw(c, w, h) {
      if (w < 120 || h < 120) return;
      geo = layout(w, h);
      const Pc = colors(), Y = geo.Y, S = geo.S, col = LIQ_COLOR[st.liquid];
      c.fillStyle = Pc.dark ? '#16243A' : '#DCEFFA'; c.fillRect(0, 0, w, h);
      const lg = c.createLinearGradient(0, Y(0), 0, Y(DEEP)); lg.addColorStop(0, D.shade(col, 0.2)); lg.addColorStop(1, D.shade(col, -0.5));
      c.fillStyle = lg; c.fillRect(0, Y(0), w, Y(DEEP) - Y(0));
      c.fillStyle = Pc.dark ? '#3A3833' : '#CDBF9F'; c.fillRect(0, Y(DEEP), w, h - Y(DEEP));
      for (let d = 0; d <= DEEP; d++) { c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1; c.beginPath(); c.moveTo(0, Y(d)); c.lineTo(14, Y(d)); c.stroke(); D.text(c, d + ' m', 18, Y(d), { size: 11, color: '#fff' }); }
      // the probe on its cable, arrows of equal size all round its tip
      const px = w * 0.25, py = Y(st.probe), pr = F.pressure(st.rho, st.probe, st.g);
      const gy = geo.top + 2;
      c.strokeStyle = '#141414'; c.lineWidth = 2; c.beginPath(); c.moveTo(px, gy + 24); c.lineTo(px, py - 12); c.stroke();
      D.rr(c, px - 40, gy, 80, 24, 6); c.fillStyle = '#10261B'; c.fill();
      D.text(c, fix(pr.absolute / 1000, 1) + ' kPa', px, gy + 12, { size: 12, weight: 800, color: '#7CF2A8', align: 'center' });
      const rot = st.dir === 'down' ? 0 : st.dir === 'side' ? -Math.PI / 2 : Math.PI;
      c.save(); c.translate(px, py); c.rotate(rot); D.rr(c, -7, -14, 14, 20, 4); c.fillStyle = '#E8B422'; c.fill(); c.stroke(); c.restore();
      const al = 8 + Math.min(40, pr.gauge / 1000 * 0.8);
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r0 = 12 + al; D.arrow(c, px + Math.cos(a) * r0, py + Math.sin(a) * r0, px + Math.cos(a) * 12, py + Math.sin(a) * 12, '#2F7BC4', 3); }
      // the crate (1 m on a side) with an arrow on each face, longer where it is deeper
      const cx = w * 0.62, s = st.side * S, yt = Y(st.crateTop), yb = yt + s;
      D.rr(c, cx - s / 2, yt, s, s, 6); c.fillStyle = '#A87442'; c.fill(); c.strokeStyle = '#141414'; c.lineWidth = 2; c.stroke();
      const ff = F.faceForces(st.rho, st.g, st.crateTop, st.side, st.side), k = 70 / Math.max(1, F.faceForces(st.rho, st.g, DEEP - 1, 1, 1).up);
      const L = n => Math.max(6, n * k);
      D.arrow(c, cx, yt - L(ff.down) - 4, cx, yt - 2, '#7B4FC9', 4, fix(ff.down / 1000, 1) + ' kN');
      D.arrow(c, cx, yb + L(ff.up) + 4, cx, yb + 2, '#2F7BC4', 4);
      D.pill(c, cx, Math.min(h - 12, yb + L(ff.up) + 14), fix(ff.up / 1000, 1) + ' kN', '#2F7BC4', { size: 11 });
      D.arrow(c, cx - s / 2 - L(ff.side) - 4, yt + s / 2, cx - s / 2 - 2, yt + s / 2, '#6E737A', 3);
      D.arrow(c, cx + s / 2 + L(ff.side) + 4, yt + s / 2, cx + s / 2 + 2, yt + s / 2, '#6E737A', 3);
      D.pill(c, cx, yt + s / 2, t('pr.net', { n: fix(ff.net / 1000, 1) }), '#2F7BC4', { size: 11 });
    }
    function down(x, y) {
      if (!geo) return;
      if (Math.abs(x - geo.w * 0.25) < 40 && Math.abs(y - geo.Y(st.probe)) < 40) drag = 'probe';
      else if (Math.abs(x - geo.w * 0.62) < st.side * geo.S / 2 + 10 && y > geo.Y(st.crateTop) - 10 && y < geo.Y(st.crateTop + st.side) + 10) drag = 'crate';
    }
    function move(x, y) {
      if (!drag) return;
      const d = (y - geo.top - 0.6 * geo.S) / geo.S;
      if (drag === 'probe') st.probe = Math.round(Math.max(0, Math.min(DEEP, d)) * 20) / 20;
      else { st.crateTop = Math.round(Math.max(0, Math.min(DEEP - 1, d - 0.5)) * 20) / 20; side.crate.set(st.crateTop); }
      refresh();
    }
    function up() { if (drag) { drag = null; ctx.announce(describe()); } }
    function key(e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); st.probe = Math.round(Math.max(0, Math.min(DEEP, st.probe + (e.key === 'ArrowDown' ? 1 : -1) * (e.shiftKey ? 0.5 : 0.05))) * 20) / 20; refresh(); ctx.announce(describe()); }
    }
    ctx.stageEl = ctx.stage({ draw, down, move, up, key, label: t('bench.pressure') });
    refresh();
    return { stop() { ctx.stageEl.stop(); }, st, side, ask: ask.ask, answers: ask.answers, lockAsk: ask.lock,
      debug: () => ({ probe: st.probe, dir: st.dir, liquid: st.liquid, rho: st.rho, crateTop: st.crateTop, seen: Object.keys(st.seen).map(Number), gauge: side.gauge.textContent, formula: st.formula ? side.formula.textContent : '', faces: F.faceForces(st.rho, st.g, st.crateTop, st.side, st.side), described: describe() }) };
  }

  // ================================================================================================ Sky
  function mountSky(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    const st = { kind: 'helium', temp: 20, load: 0, alt: 0, v: 0, show: { values: true } };
    const ask = asker(ctx), side = {};
    const LOADS = { helium: { max: 0.03, step: 0.001, unit: 1000, u: 'g' }, party: { max: 0.03, step: 0.001, unit: 1000, u: 'g' }, hot: { max: 600, step: 10, unit: 1, u: 'kg' } };
    const pb = ctx.panel(t('panel.balloon'));
    side.kind = segIn(ctx, pb, t('ctl.balloon'), ['helium', 'party', 'hot'], st.kind, v => { st.kind = v; st.load = 0; st.alt = 0; st.v = 0; buildLoad(); refresh(); }, 'balloon.');
    side.kind.wrap.dataset.k = 'balloon';
    side.temp = slide(ctx, pb, { label: t('ctl.heat'), min: 20, max: 120, step: 1, value: 20, format: v => v + ' °C', k: 'heat', change: v => { st.temp = v; refresh(); } });
    side.loadBox = el('div'); pb.appendChild(side.loadBox);
    const pr = ctx.panel(t('panel.readouts'));
    side.lines = el('div', { class: 'bb-lines' }); pr.appendChild(side.lines);
    pr.appendChild(el('p', { class: 'meta', style: 'margin:0', text: t('sky.note') }));
    const ps = ctx.panel(t('panel.show'));
    showBoxes(ctx, ps, st.show, ['values']);
    describeRow(ctx, ps, describe);
    keysNote(ctx, 'side.keysSky');
    function buildLoad() {
      side.loadBox.replaceChildren();
      const L0 = LOADS[st.kind];
      side.load = slide(ctx, side.loadBox, { label: t('ctl.load'), min: 0, max: L0.max * L0.unit, step: L0.step * L0.unit, value: st.load * L0.unit, format: v => v + ' ' + L0.u, k: 'load', change: v => { st.load = v / L0.unit; refresh(); } });
      side.temp.row.hidden = st.kind !== 'hot';
    }
    function now() { return F.balloon(st.kind, st.temp, st.load); }
    function describe() { const r = now(); return t('sky.say', { what: t('balloon.' + st.kind), lift: fN(r.lift), w: fN(r.weight), verdict: t('sky.' + r.verdict), alt: fix(st.alt, 0) }); }
    function refresh() {
      const r = now(), b = F.BALLOONS[st.kind];
      const rows = [[t('read.airD'), fix(F.FLUIDS.air, 3) + ' kg/m³'], [t('read.gasD'), fix(r.gasDensity, 3) + ' kg/m³'], [t('read.bVol'), b.V >= 1 ? fix(b.V, 0) + ' m³' : fix(b.V * 1000, 0) + ' L'],
        [t('read.lift'), fN(r.lift) + ' N'], [t('read.bWeight'), fN(r.weight) + ' N'], [t('read.net'), fN(r.net) + ' N'], [t('read.verdict'), t('sky.' + r.verdict)], [t('read.alt'), fix(st.alt, 0) + ' m']];
      side.lines.replaceChildren(...rows.map(x => el('p', { class: 'bb-line' }, [el('b', { text: x[0] + ': ' }), x[1]])));
      if (side.after) side.after();
      ctx.stageEl && ctx.stageEl.canvas.setAttribute('aria-label', t('bench.sky') + ' ' + describe());
    }
    function draw(c, w, h, dt) {
      if (w < 120 || h < 120) return;
      const r = now(), P = colors();
      // a simple rise or fall at a steady speed set by the net force (air drag), stopping at the ground or 300 m
      const vt = Math.max(-4, Math.min(4, Math.sign(r.net) * Math.sqrt(Math.abs(r.net) / (0.5 * F.FLUIDS.air * (st.kind === 'hot' ? 200 : 0.05)))));
      st.v += (vt - st.v) * Math.min(1, dt * 2);
      st.alt = Math.max(0, Math.min(300, st.alt + st.v * dt * (st.kind === 'hot' ? 1 : 8)));
      if (st.alt <= 0 && st.v < 0) st.v = 0;
      const sky = c.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, P.dark ? '#0F1B2E' : '#7FC3EE'); sky.addColorStop(1, P.dark ? '#22384F' : '#E3F3FC');
      c.fillStyle = sky; c.fillRect(0, 0, w, h);
      const ground = h - 40;
      c.fillStyle = '#2E86C1'; c.fillRect(0, ground, w, 14); c.fillStyle = P.dark ? '#3A3833' : '#CDBF9F'; c.fillRect(0, ground + 14, w, h);
      let top = 10;
      const goalEl = ctx.side.parentElement && ctx.side.parentElement.querySelector('.stage .goal');
      if (goalEl && ctx.stageEl) { const gr = goalEl.getBoundingClientRect(), sr = ctx.stageEl.canvas.getBoundingClientRect(); top = Math.max(10, gr.bottom - sr.top + 4); }
      const span = ground - top - 120, by = ground - 10 - (st.alt / 300) * span, bx = w / 2;
      const R = st.kind === 'hot' ? Math.min(70, h * 0.16) : 28;
      // the envelope
      const col = st.kind === 'hot' ? '#E8503A' : st.kind === 'helium' ? '#7B4FC9' : '#5FB8F0';
      const cy = by - (st.kind === 'hot' ? 40 : 60) - R;
      c.strokeStyle = '#141414'; c.lineWidth = 1.5;
      if (st.kind === 'hot') {
        D.sphere(c, bx, cy, R, col, { shadow: false });
        c.strokeStyle = '#FFD23F'; c.lineWidth = 4; c.beginPath(); c.arc(bx, cy, R * 0.98, Math.PI * 0.15, Math.PI * 0.85); c.stroke();
        c.strokeStyle = '#141414'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(bx - R * 0.5, cy + R * 0.85); c.lineTo(bx - 14, by - 22); c.moveTo(bx + R * 0.5, cy + R * 0.85); c.lineTo(bx + 14, by - 22); c.stroke();
        D.rr(c, bx - 16, by - 22, 32, 22, 4); c.fillStyle = '#A87442'; c.fill(); c.stroke();
        if (st.temp > 20) { c.fillStyle = 'rgba(255,170,40,' + Math.min(0.9, (st.temp - 20) / 100) + ')'; c.beginPath(); c.ellipse(bx, cy + R * 0.95, 6, 12, 0, 0, Math.PI * 2); c.fill(); }
      } else {
        D.sphere(c, bx, cy, R, col, { shadow: false });
        c.beginPath(); c.moveTo(bx, cy + R); c.quadraticCurveTo(bx + 10, cy + R + 30, bx, by - 6); c.stroke();
        if (st.load > 0) { D.rr(c, bx - 7, by - 8, 14, 10, 2); c.fillStyle = '#6E737A'; c.fill(); c.stroke(); }
      }
      // the air's push up and the weight down
      const scale = 50 / Math.max(r.lift, r.weight);
      arrows(c, D, [{ kind: 'buoyant', value: r.lift, dx: R + 18 }, { kind: 'weight', value: -r.weight, dx: -R - 18 }].concat(Math.abs(r.net) > 1e-6 ? [{ kind: 'net', value: r.net, dx: R + 60 }] : []),
        { cx: bx, cy, top: cy - R, bottom: cy + R }, { scale, t, values: st.show.values, max: 80 });
      D.pill(c, bx, Math.max(16, cy - R - 16), t('sky.' + r.verdict) + ' · ' + fix(st.alt, 0) + ' m', null, { size: 12 });
      if (performance.now() - (draw.at || 0) > 250) { draw.at = performance.now(); refresh(); }
    }
    function key(e) {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        if (st.kind === 'hot') { st.temp = Math.max(20, Math.min(120, st.temp + (e.key === 'ArrowUp' ? 1 : -1))); side.temp.set(st.temp); }
        refresh(); ctx.announce(describe());
      }
    }
    buildLoad();
    ctx.stageEl = ctx.stage({ draw, key, label: t('bench.sky') });
    refresh();
    return { stop() { ctx.stageEl.stop(); }, st, side, ask: ask.ask, answers: ask.answers, lockAsk: ask.lock,
      set(o) { Object.assign(st, o); side.kind.set(st.kind); buildLoad(); side.temp.set(st.temp); refresh(); },
      debug: () => Object.assign({ kind: st.kind, temp: st.temp, load: st.load, alt: st.alt, described: describe() }, { r: now() }) };
  }

  // ================================================================================================ challenges
  const ok = (ctx, key, vars) => ({ ok: true, text: ctx.t('ok.' + key, vars) });
  const no = (ctx, key, vars) => ({ ok: false, text: ctx.t('check.' + key, vars) });
  const near = (a, b, tol) => a != null && Math.abs(a - b) <= tol;
  const PAIRS = [['pine', 'brick'], ['oak', 'aluminum'], ['cork', 'iron'], ['ice', 'rubber'], ['wax', 'brick'], ['foam', 'oak']];
  const floatsIn = (rho, liq) => rho < liq;

  const LEVELS = [
    // 1. Pairs: which one floats? Same mass, two materials; predict, then put both in.
    { id: 'which', screen: 'pairs', q: null,
      goal(t) { const r = randFor(); this.q = PAIRS[Math.floor(r() * PAIRS.length)]; return t('goal.which', { a: t('mat.' + this.q[0]), b: t('mat.' + this.q[1]) }); },
      setup(ctx, i) {
        const [ma, mb] = this.q;
        const m = 3;
        i.B.setShape(i.A, { mat: ma, rho: F.MATERIALS[ma], V: m / F.MATERIALS[ma] }); i.B.setShape(i.Bb, { mat: mb, rho: F.MATERIALS[mb], V: m / F.MATERIALS[mb] });
        i.side.mode.enable(false); i.side.shared.input.disabled = true; i.B.put(i.A, 'quay'); i.B.put(i.Bb, 'quay');
        let picked = '';
        i.ask([{ label: ctx.t('ask.which'), choices: ['A', 'B', 'both', 'neither'].map(id => ({ id, text: ctx.t('pick.' + id) })), change: v => { picked = v; } }]);
        i.side.gate = () => !!picked;
        // a prediction first: a crate taken into the basin before one is chosen goes back to the quay
        i.side.after = () => {
          const inside = [i.A, i.Bb].filter(b => !b.held && i.B.where(b) !== 'quay');
          if (inside.length && !picked) { inside.forEach(b => i.B.put(b, 'quay')); ctx.toast(ctx.t('pairs.predictFirst')); return; }
          if (inside.length) i.lockAsk(true);
        };
      },
      check(ctx, i) {
        const [a] = i.answers(); if (!a) return no(ctx, 'pickFirst');
        if (!(i.B.where(i.A) === 'basin' && i.B.where(i.Bb) === 'basin')) return no(ctx, 'bothIn');
        const fa = floatsIn(i.A.rho, i.W.rho), fb = floatsIn(i.Bb.rho, i.W.rho);
        const truth = fa && fb ? 'both' : fa ? 'A' : fb ? 'B' : 'neither';
        return a === truth ? ok(ctx, 'which') : no(ctx, 'which');
      },
      hint: t => t('hint.which') },
    // 2. Pairs: same density, same fate
    { id: 'samedensity', screen: 'pairs',
      setup(ctx, i) {
        i.setMode('density'); i.side.mode.enable(false);
        i.ask([{ label: ctx.t('ask.decides'), choices: [{ id: 'density', text: ctx.t('pick.density') }, { id: 'mass', text: ctx.t('pick.mass') }, { id: 'size', text: ctx.t('pick.size') }] }]);
      },
      check(ctx, i) {
        if (!(i.A.rho > i.W.rho && i.Bb.rho > i.W.rho)) return no(ctx, 'denser');
        if (!(i.B.where(i.A) === 'basin' && i.B.where(i.Bb) === 'basin')) return no(ctx, 'bothIn');
        const [a] = i.answers(); if (!a) return no(ctx, 'pickFirst');
        return a === 'density' ? ok(ctx, 'samedensity') : no(ctx, 'decides');
      },
      hint: t => t('hint.samedensity') },
    // 3. Pairs: weigh the brick in air and in the water, type the buoyant force
    { id: 'weigh', screen: 'pairs',
      setup(ctx, i) {
        i.setMode('volume'); i.setShared(1); i.side.shared.set(1); i.A.shaded = i.Bb.shaded = false;
        i.B.setShape(i.A, { mat: 'pine', rho: F.MATERIALS.pine }); i.B.setShape(i.Bb, { mat: 'brick', rho: F.MATERIALS.brick }); i.B.changed();
        i.side.mode.enable(false); i.side.shared.input.disabled = true;
        i.W.hide.buoyant = true; i.W.show.buoyant = false; i.boxes.buoyant.checked = false; i.boxes.buoyant.disabled = true;
        i.ask([{ label: ctx.t('ask.buoyantN'), key: 'b' }]);
      },
      check(ctx, i) {
        const s = i.Bb.seen;
        if (s.out == null || s.in == null) return no(ctx, 'bothScales');
        const v = readNum(i.answers()[0]); if (v == null) return no(ctx, 'typeNumber');
        return near(v, 9.8, 0.2) ? ok(ctx, 'weigh') : no(ctx, 'weigh');
      },
      hint: t => t('hint.weigh') },
    // 4. Pairs: lower the pine crate on the spring scale until it reads 0; what part is under?
    { id: 'spring', screen: 'pairs',
      setup(ctx, i) {
        i.setMode('volume'); i.setShared(4); i.A.shaded = i.Bb.shaded = false;
        i.B.setShape(i.A, { mat: 'pine', rho: F.MATERIALS.pine }); i.B.setShape(i.Bb, { mat: 'brick', rho: F.MATERIALS.brick });
        i.side.mode.enable(false); i.side.shared.input.disabled = true;
        i.B.hang(i.A); i.B.setHook(1.05, 0.05); i.B.changed();
        i.W.hide.percent = true; i.W.show.percent = false; i.boxes.percent.checked = false; i.boxes.percent.disabled = true;
        i.ask([{ label: ctx.t('ask.part'), choices: [['quarter', 'pick.quarter'], ['half', 'pick.half'], ['three', 'pick.three'], ['all', 'pick.all']].map(([id, k]) => ({ id, text: ctx.t(k) })) }]);
      },
      check(ctx, i) {
        const A = i.A;
        if (!A.hung || !i.B.isIn(A)) return no(ctx, 'onHook');
        if (!(i.W.hook.reading <= 0.05) || !(i.B.vUnder(A) > 0)) return no(ctx, 'notZero', { n: fN(i.W.hook.reading) });
        const [a] = i.answers(); if (!a) return no(ctx, 'pickFirst');
        return a === 'half' ? ok(ctx, 'spring') : no(ctx, 'part');
      },
      hint: t => t('hint.spring') },
    // 5. Open water: three quarters under in fresh water
    { id: 'threequarter', screen: 'open',
      setup(ctx, i) { i.setHow('dv'); i.B.put(i.A, 'basin'); },
      check(ctx, i) {
        if (i.W.liquid !== 'fresh') return no(ctx, 'fresh');
        if (i.B.where(i.A) !== 'basin') return no(ctx, 'inBasin');
        return near(i.A.rho, 750, 5) ? ok(ctx, 'threequarter') : no(ctx, i.A.rho > 750 ? 'tooDeep' : 'tooHigh');
      },
      hint: t => t('hint.threequarter') },
    // 6. Open water: a material that sinks in water and floats in honey
    { id: 'honey', screen: 'open',
      check(ctx, i) {
        const A = i.A;
        if (A.mat === 'own') return no(ctx, 'listed');
        if (!(A.rho > F.FLUIDS.fresh)) return no(ctx, 'sinkWater');
        if (!(A.rho < F.FLUIDS.honey)) return no(ctx, 'floatHoney');
        if (i.W.liquid !== 'honey' || i.B.where(A) !== 'basin') return no(ctx, 'testHoney');
        return ok(ctx, 'honey', { m: ctx.t('mat.' + A.mat) });
      },
      hint: t => t('hint.honey') },
    // 7. Open water: draw the buoyant arrow for a floating crate
    { id: 'balance', screen: 'open',
      setup(ctx, i) {
        i.setMat('oak'); i.setVol(4); i.B.put(i.A, 'basin'); i.side.mat.enable(false); i.side.vol.input.disabled = true; i.side.mass.input.disabled = true;
        i.W.guess = 0; i.W.hide.buoyant = true;
        const p = ctx.panel(ctx.t('panel.guess'));
        ctx.side.insertBefore(p, ctx.side.children[1]);
        i.guess = slide(ctx, p, { label: ctx.t('ctl.guess'), min: 0, max: 60, step: 0.5, value: 0, format: v => fix(v, 1) + ' N', k: 'guess', change: v => { i.W.guess = v; } });
      },
      check(ctx, i) {
        if (i.B.where(i.A) !== 'basin') return no(ctx, 'inBasin');
        const w = i.A.m * i.W.g;
        if (near(i.W.guess, w, 0.6)) return ok(ctx, 'balance', { n: fN(w) });
        return no(ctx, i.W.guess < w ? 'guessShort' : 'guessLong');
      },
      hint: t => t('hint.balance') },
    // 8. Open water: the mystery liquid's density from a crate you know
    { id: 'mystery', screen: 'open', q: null,
      goal(t) { this.q = F.mysteryLiquid(Math.floor(Math.random() * 1e9)); return t('goal.mystery'); },
      setup(ctx, i) {
        i.B.setLiquid('mystery', this.q); i.liquidLock = true;
        const lw = ctx.side.querySelector('[data-k="liquid"]'); if (lw) lw.querySelectorAll('button').forEach(b => { b.disabled = true; });
        i.B.put(i.A, 'basin');
        i.ask([{ label: ctx.t('ask.density'), key: 'd' }]);
      },
      check(ctx, i) {
        const v = readNum(i.answers()[0]); if (v == null) return no(ctx, 'typeNumber');
        return near(v, this.q / KGL, 0.03) ? ok(ctx, 'mystery', { d: fD(this.q) }) : no(ctx, 'mystery');
      },
      hint: t => t('hint.mystery') },
    // 9. Overflow: the cup's weight equals the buoyant force, for three materials
    { id: 'equal', screen: 'overflow',
      check(ctx, i) { const n = Object.keys(i.W.tested).length; return n >= 3 ? ok(ctx, 'equal') : no(ctx, 'equal', { n }); },
      hint: t => t('hint.equal') },
    // 10. Overflow: does it still float on the Moon?
    { id: 'moon', screen: 'overflow',
      setup(ctx, i) {
        i.setMat('oak'); i.B.put(i.A, 'basin');
        let picked = '';
        i.ask([{ label: ctx.t('ask.moon'), choices: ['same', 'higher', 'lower', 'sinks'].map(id => ({ id, text: ctx.t('moon.' + id) })), change: v => { picked = v; } }]);
        i.side.gate = id => id === 'earth' || !!picked;
        i.side.after = () => { if (i.W.world !== 'earth') i.lockAsk(true); };
      },
      check(ctx, i) {
        const [a] = i.answers(); if (!a) return no(ctx, 'pickFirst');
        if (i.W.world !== 'moon' || i.B.where(i.A) !== 'basin') return no(ctx, 'testMoon');
        return a === 'same' ? ok(ctx, 'moon') : no(ctx, 'moon');
      },
      hint: t => t('hint.moon') },
    // 11. Overflow: read the dunk graph: where is it fully under?
    { id: 'dunk', screen: 'overflow', q: null,
      goal(t) { const r = randFor(); this.q = [0.08, 0.1, 0.12, 0.15][Math.floor(r() * 4)]; return t('goal.dunk'); },
      setup(ctx, i) {
        i.B.setShape(i.A, { mat: 'aluminum', rho: F.MATERIALS.aluminum, V: this.q ** 3 }); i.B.hang(i.A); i.B.setHook(1.05, 0); i.W.points = []; i.B.changed();
        i.side.mat.enable(false); i.side.mass.input.disabled = true; i.side.vol.input.disabled = true; i.W.hide.percent = true; i.W.show.percent = false; i.W.show.marks = false;
        i.ask([{ label: ctx.t('ask.fullDepth'), key: 'd' }]);
      },
      check(ctx, i) {
        if (!i.W.points.some(p => p.d > this.q + 0.01)) return no(ctx, 'graphMore');
        const v = readNum(i.answers()[0]); if (v == null) return no(ctx, 'typeNumber');
        return near(v, this.q * 100, 0.6) ? ok(ctx, 'dunk', { d: fix(this.q * 100, 0) }) : no(ctx, 'dunk');
      },
      hint: t => t('hint.dunk') },
    // 12. Shapes: a ball and a box of the same volume, both fully under: compare
    { id: 'sameshape', screen: 'shapes',
      setup(ctx, i) {
        i.setMat('aluminum'); i.side.mat.enable(false);
        i.ask([{ label: ctx.t('ask.pushes'), choices: [{ id: 'ball', text: ctx.t('pick.ballMore') }, { id: 'box', text: ctx.t('pick.boxMore') }, { id: 'equal', text: ctx.t('pick.equal') }] }]);
      },
      check(ctx, i) {
        const k = [i.A.shp.kind, i.Bb.shp.kind].sort().join();
        if (k !== 'ball,box') return no(ctx, 'ballBox');
        if (!near(i.A.shp.V / i.Bb.shp.V, 1, 0.04)) return no(ctx, 'sameVolume', { a: fL(i.A.shp.V), b: fL(i.Bb.shp.V) });
        if (![i.A, i.Bb].every(b => i.B.where(b) === 'basin' && i.B.vUnder(b) >= b.shp.V * 0.999)) return no(ctx, 'fullyUnder');
        const [a] = i.answers(); if (!a) return no(ctx, 'pickFirst');
        return a === 'equal' ? ok(ctx, 'sameshape') : no(ctx, 'pushes');
      },
      hint: t => t('hint.sameshape') },
    // 13. Shapes: which shape of pine has the biggest part under?
    { id: 'afloat', screen: 'shapes',
      setup(ctx, i) {
        i.setMat('pine');
        i.ask([{ label: ctx.t('ask.afloat'), choices: [{ id: 'box', text: ctx.t('shape.box') }, { id: 'ball', text: ctx.t('shape.ball') }, { id: 'cone', text: ctx.t('shape.cone') }, { id: 'same', text: ctx.t('pick.samePart') }] }]);
      },
      check(ctx, i) {
        if (i.A.shp.kind === i.Bb.shp.kind) return no(ctx, 'twoShapes');
        if (![i.A, i.Bb].every(b => i.B.where(b) === 'basin' && b.rho < i.W.rho)) return no(ctx, 'bothFloat');
        const [a] = i.answers(); if (!a) return no(ctx, 'pickFirst');
        return a === 'same' ? ok(ctx, 'afloat') : no(ctx, 'afloat');
      },
      hint: t => t('hint.afloat') },
    // 14. Dive: make the bottle hover mid-well
    { id: 'hover', screen: 'dive',
      setup(ctx, i) { i.setMode('bottle'); i.side.mode.enable(false); },
      check(ctx, i) {
        const fate = i.fate();
        if (fate !== 'hovers') return no(ctx, fate === 'floats' ? 'hoverFloats' : 'hoverSinks');
        const b = i.bottle();
        if (i.st.held || !(b.y > 0.1 && b.y + b.h < 1.2 - 0.1)) return no(ctx, 'midWell');
        return ok(ctx, 'hover');
      },
      hint: t => t('hint.hover') },
    // 15. Dive: hold the submarine in the 3.5-4.5 m band for 5 seconds
    { id: 'hold', screen: 'dive',
      setup(ctx, i) { i.setMode('sub'); i.side.mode.enable(false); },
      check(ctx, i) { return i.st.band >= 5 ? ok(ctx, 'hold') : no(ctx, 'hold', { s: fix(i.st.band, 1) }); },
      hint: t => t('hint.hold') },
    // 16. Cargo: the heaviest silver crate the medium boat carries in fresh water; then sea water (typed)
    { id: 'maxcargo', screen: 'cargo',
      setup(ctx, i) {
        i.st.hideMax = true; i.set({ size: 'medium', mat: 'silver', V: 0.3, liquid: 'fresh', crane: 0 });
        i.side.size.enable(false); i.side.mat.enable(false); i.side.liq.enable(false); i.side.boatL.input.disabled = true;
        i.ask([{ label: ctx.t('ask.seaMax'), key: 'kg' }]);
      },
      check(ctx, i) {
        const st = i.st, b = F.BOATS.medium, rho = F.MATERIALS.silver;
        if (st.crane) return no(ctx, 'noCrane');
        const r = F.boatRest(b, rho * st.V * LIT, st.V * LIT, F.FLUIDS.fresh);
        if (r.floods) return no(ctx, 'tooMuch');
        const next = F.boatRest(b, rho * (st.V + 0.01) * LIT, (st.V + 0.01) * LIT, F.FLUIDS.fresh);
        if (!next.floods) return no(ctx, 'moreSilver');
        const v = readNum(i.answers()[0]); if (v == null) return no(ctx, 'typeSea');
        return near(v, F.maxLoad(b, F.FLUIDS.sea), 0.1) ? ok(ctx, 'maxcargo', { kg: fix(F.maxLoad(b, F.FLUIDS.sea), 2) }) : no(ctx, 'seaMax');
      },
      hint: t => t('hint.maxcargo') },
    // 17. Cargo: carry a 2 L platinum crate
    { id: 'platinum', screen: 'cargo',
      setup(ctx, i) { i.st.hideMax = true; i.set({ size: 'small', mat: 'platinum', V: 2, liquid: 'fresh', crane: 0 }); i.side.mat.enable(false); i.side.vol.input.disabled = true; },
      check(ctx, i) {
        const st = i.st;
        if (st.mat !== 'platinum' || Math.abs(st.V - 2) > 0.005) return no(ctx, 'platinum2');
        if (i.rest().floods) return no(ctx, 'platinum');
        if (st.flooded) return no(ctx, 'pumpIt');
        return ok(ctx, 'platinum');
      },
      hint: t => t('hint.platinum') },
    // 18. Pressure: read the gauge at 1 m and at 2 m: how much more at 2 m?
    { id: 'pressure', screen: 'pressure',
      setup(ctx, i) { i.st.probe = 0.5; i.st.seen = {}; i.side.liq.enable(false); i.side.probe.set(0.5); i.ask([{ label: ctx.t('ask.more'), key: 'kpa' }]); },
      check(ctx, i) {
        if (!i.st.seen[1] || !i.st.seen[2]) return no(ctx, 'bothDepths');
        const v = readNum(i.answers()[0]); if (v == null) return no(ctx, 'typeNumber');
        return near(v, 9.8, 0.2) ? ok(ctx, 'pressure') : no(ctx, 'pressure');
      },
      hint: t => t('hint.pressure') },
    // 19. Sky: heat the hot air balloon until it lifts its load
    { id: 'liftoff', screen: 'sky',
      setup(ctx, i) { i.set({ kind: 'hot', temp: 20, load: 200 }); i.side.kind.enable(false); i.side.load.input.disabled = true; },
      check(ctx, i) {
        if (i.st.kind !== 'hot' || i.st.load < 200) return no(ctx, 'liftLoad');
        return F.balloon('hot', i.st.temp, i.st.load).verdict === 'rises' ? ok(ctx, 'liftoff', { t: i.st.temp }) : no(ctx, 'liftoff');
      },
      hint: t => t('hint.liftoff') },
  ];

  Lab.app({
    id: 'buoyancy-bay',
    title: (() => { const l = (typeof BRB !== 'undefined' && BRB.user && BRB.user.lang) || 'en'; return (I18N[l] || I18N[l.split('-')[0]] || {}).title || I18N.en.title; })(),
    strings: I18N,
    about: ABOUT,
    hero,
    screens: [
      { id: 'pairs', icon: '⚖️', mount: mountPairs },
      { id: 'open', icon: '🌊', mount: mountOpen },
      { id: 'overflow', icon: '🥛', mount: mountOverflow },
      { id: 'shapes', icon: '🦆', mount: mountShapes },
      { id: 'dive', icon: '🤿', mount: mountDive },
      { id: 'cargo', icon: '🚢', mount: mountCargo },
      { id: 'pressure', icon: '🧭', mount: mountPressure },
      { id: 'sky', icon: '🎈', mount: mountSky },
    ],
    levels: LEVELS,
  });
})();
