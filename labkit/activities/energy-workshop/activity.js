// Energy Workshop (labkit/activities/energy-workshop; docs/plans/lab-parity/energy-workshop.md): heat and energy changes.
// Screens: Warm up (blocks of metal, stone and wood and pots of water and oil on two hot-and-cold plates; stack them,
// put a block in a pot, three thermometers, energy dots, heat arrows, °C or °F, same size or same mass), Chains (a
// source, a changer and a user; energy dots coloured by form, heat to the air, an efficiency meter and where the energy
// went), Stories (everyday scenes: put the energy form cards in order and hear the story) and Lab (one plate, one object
// of any material and mass, the joules added, a temperature graph with runs kept, m × c worked out, ice, a foam wrap,
// particles and a stopwatch). Fourteen challenges. Everything the pointer does, the side panel and the keys do too.
// The physics is labkit/models/energy.js (Energy here); the shell is labkit/core/lab.js (Lab).
/* global Lab, Energy, I18N, ABOUT, BRB */
(function () {
  'use strict';
  const E = Energy;
  const MINUS = '−';
  const IDS = ['metal', 'stone', 'wood', 'water', 'oil'];
  const FORM_COLOR = { motion: '#2F7FD8', light: '#E8B500', electrical: '#8E5BD9', heat: '#E4572E', sound: '#1F9D63', chemical: '#8A5A2B', elastic: '#D9539B' };
  const THERMS = [{ color: '#D9503F', word: 'red' }, { color: '#2F7FD8', word: 'blue' }, { color: '#1F9D63', word: 'green' }, { color: '#8E5BD9', word: 'purple' }];
  const SPEED = { normal: 4, fast: 16 };

  let palAt = 0, pal = null;
  function colors() {
    const now = performance.now();
    if (pal && now - palAt < 500) return pal;
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    pal = { card: v('--card'), card2: v('--card-2'), line: v('--line'), text: v('--text'), muted: v('--muted'), bg: v('--bg'), ok: v('--ok'), bad: v('--bad') };
    pal.dark = document.documentElement.getAttribute('data-theme') === 'dark' || (document.documentElement.getAttribute('data-theme') !== 'light' && typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches);
    palAt = now;
    return pal;
  }
  const num = (v, d = 0) => { const r = (+v).toFixed(d); return r.charAt(0) === '-' && +r !== 0 ? MINUS + r.slice(1) : r.replace(/^-/, ''); };
  const big = v => { const r = Math.round(v); const s = String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); return (r < 0 ? MINUS : '') + s; };
  const tempText = (T, units) => (units === 'F' ? num(E.toF(T)) + ' °F' : num(T) + ' °C');
  const hash = (a, b) => { let x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };

  // ------------------------------------------------------------------------------------------------ shared pieces
  /** Pause, Step and the speed for a screen: { paused(), set(v), fast() }. */
  function timeControls(ctx, onStep, o = {}) {
    const t = ctx.t, p = ctx.panel(t('panel.time')), row = ctx.el('div', { class: 'row' }); p.appendChild(row);
    let paused = !!o.paused, speed = 'normal';
    const play = ctx.button(row, t(paused ? 'ctl.play' : 'ctl.pause'), () => set(!paused));
    play.setAttribute('data-k', 'play'); play.setAttribute('aria-pressed', String(paused));
    const st = ctx.button(row, t('ctl.step'), () => { if (!paused) set(true); onStep(); ctx.announce(t('say.step')); });
    st.setAttribute('data-k', 'step');
    const sg = ctx.seg(p, { label: t('ctl.speed'), value: 'normal', items: [{ id: 'normal', text: t('speed.normal') }, { id: 'fast', text: t('speed.fast') }], change: id => { speed = id; ctx.announce(t('speed.' + id)); } });
    p.querySelector('.seg').setAttribute('data-k', 'speed');
    function set(v) { paused = v; play.textContent = t(paused ? 'ctl.play' : 'ctl.pause'); play.setAttribute('aria-pressed', String(paused)); ctx.announce(t(paused ? 'say.paused' : 'say.playing')); }
    return { paused: () => paused, set, fast: () => speed === 'fast', speed: () => speed, setSpeed: id => { speed = id; sg.set(id); }, panel: p };
  }
  /** A question with choices in the side panel (a challenge's prediction): { get(), lock(v), el } */
  function choices(ctx, label, items, onPick) {
    const p = ctx.panel(label);
    let value = null, locked = false;
    const g = ctx.el('div', { class: 'seg ew-pick', role: 'group', 'aria-label': label });
    const bs = items.map(it => {
      const b = ctx.el('button', { type: 'button', 'data-k': 'pick-' + it.id, 'aria-pressed': 'false', text: it.text, onclick: () => {
        if (locked) { ctx.toast(ctx.t('say.locked')); return; }
        value = it.id; bs.forEach(x => x.setAttribute('aria-pressed', String(x === b))); if (onPick) onPick(it.id);
      } });
      g.appendChild(b); return b;
    });
    p.appendChild(g);
    return { get: () => value, lock: v => { locked = v; bs.forEach(b => { b.disabled = v && b.getAttribute('aria-pressed') !== 'true'; }); }, el: p };
  }
  /** Draws an energy dot. */
  function dot(c, x, y, r, color, a = 1) {
    c.save(); c.globalAlpha = a; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = color; c.fill();
    c.lineWidth = 1.2; c.strokeStyle = 'rgba(255,255,255,0.85)'; c.stroke(); c.restore();
  }
  /** A select in the side panel. */
  function select(ctx, into, label, items, value, change, k) {
    const id = 'se-' + Math.random().toString(36).slice(2, 8);
    const s = ctx.el('select', { id, class: 'ew-select', 'data-k': k || null });
    items.forEach(it => { const o = ctx.el('option', { value: it.id, text: it.text }); if (it.id === value) o.selected = true; s.appendChild(o); });
    s.addEventListener('change', () => change(s.value));
    into.appendChild(ctx.el('label', { class: 'ew-field', for: id }, [ctx.el('span', { text: label }), s]));
    return s;
  }

  // ------------------------------------------------------------------------------------------------ the hero
  function hero(c, w, h, time) {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#F28C38'); g.addColorStop(0.55, '#E4572E'); g.addColorStop(1, '#7A3FA0');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const u = Math.min(w / 10, h / 4.5), x0 = w > 560 ? w * 0.52 : w * 0.18, base = h * 0.78;
    // the sun
    const sx = x0 + u * 4.2, sy = h * 0.22;
    c.save(); c.globalAlpha = 0.9; c.fillStyle = '#FFE27A'; c.beginPath(); c.arc(sx, sy, u * 0.55, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#FFE27A'; c.lineWidth = 3;
    for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 + time * 0.3; c.beginPath(); c.moveTo(sx + Math.cos(a) * u * 0.7, sy + Math.sin(a) * u * 0.7); c.lineTo(sx + Math.cos(a) * u * 0.95, sy + Math.sin(a) * u * 0.95); c.stroke(); }
    c.restore();
    // a plate with a pot of water on it, steaming
    c.fillStyle = '#2B2B2B'; Lab.draw.rr(c, x0, base, u * 2, u * 0.4, 8); c.fill();
    c.fillStyle = '#FF6A3D'; Lab.draw.rr(c, x0 + u * 0.2, base - 4, u * 1.6, 6, 3); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.35)'; Lab.draw.rr(c, x0 + u * 0.25, base - u * 1.25, u * 1.5, u * 1.2, 10); c.fill();
    c.fillStyle = '#4C9BE0'; Lab.draw.rr(c, x0 + u * 0.3, base - u * 0.85, u * 1.4, u * 0.78, 8); c.fill();
    for (let i = 0; i < 4; i++) {
      const k = (time * 0.5 + i / 4) % 1;
      c.fillStyle = 'rgba(255,255,255,' + (0.6 * (1 - k)) + ')';
      c.beginPath(); c.arc(x0 + u * (0.6 + 0.3 * i) + Math.sin(time * 2 + i) * 6, base - u * 1.3 - k * u * 1.4, u * 0.15 * (0.6 + k), 0, Math.PI * 2); c.fill();
    }
    // a glowing bulb
    const bx = x0 + u * 3.3, by = base - u * 1.4;
    const gl = c.createRadialGradient(bx, by, 2, bx, by, u * 1.2);
    gl.addColorStop(0, 'rgba(255,240,150,0.9)'); gl.addColorStop(1, 'rgba(255,240,150,0)');
    c.fillStyle = gl; c.beginPath(); c.arc(bx, by, u * 1.2, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#FFF4B8'; c.beginPath(); c.arc(bx, by, u * 0.4, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#9A9A9A'; c.fillRect(bx - u * 0.18, by + u * 0.35, u * 0.36, u * 0.35);
    // energy dots rising
    for (let i = 0; i < 14; i++) {
      const k = (time * 0.25 + i / 14) % 1, col = [FORM_COLOR.heat, FORM_COLOR.light, FORM_COLOR.electrical, FORM_COLOR.motion][i % 4];
      dot(c, x0 - u * 0.6 + hash(i, 1) * u * 5.5, base - k * h * 0.7, 5, col, 1 - k);
    }
    const shade = c.createLinearGradient(0, h * 0.5, 0, h);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.35)');
    c.fillStyle = shade; c.fillRect(0, 0, w, h);
  }

  // ------------------------------------------------------------------------------------------------ drawing objects
  /** A block of a material (or a pot of a liquid) with its bottom centre at (x, y). */
  function drawObj(c, o, r, P, opt = {}) {
    const M = E.MATERIALS[o.mat], T = E.tempOf(o);
    const { x, y, w, h } = r, L = x - w / 2, top = y - h;
    c.save();
    if (M.kind === 'pot' && !opt.mystery) {
      // a glass pot with the liquid in it
      c.fillStyle = 'rgba(255,255,255,0.35)'; c.strokeStyle = P.dark ? '#9AA4B0' : '#6E7B88'; c.lineWidth = 2.5;
      Lab.draw.rr(c, L, top, w, h, Math.min(10, w * 0.15)); c.fill();
      const lh = h * 0.78;
      const lg = c.createLinearGradient(0, y - lh, 0, y);
      lg.addColorStop(0, Lab.draw.shade(M.color, 0.25)); lg.addColorStop(1, Lab.draw.shade(M.color, -0.2));
      c.fillStyle = lg; Lab.draw.rr(c, L + 3, y - lh, w - 6, lh - 3, Math.min(8, w * 0.12)); c.fill();
      if (T > 40) { c.fillStyle = 'rgba(228,87,46,' + Math.min(0.45, (T - 40) / 160) + ')'; Lab.draw.rr(c, L + 3, y - lh, w - 6, lh - 3, 8); c.fill(); }
      Lab.draw.rr(c, L, top, w, h, Math.min(10, w * 0.15)); c.stroke();
      // a lip
      c.beginPath(); c.moveTo(L - 3, top + 2); c.lineTo(L + w + 3, top + 2); c.stroke();
    } else {
      const base = opt.mystery ? '#9C9C9C' : M.color;
      const g = c.createLinearGradient(L, top, L + w, y);
      g.addColorStop(0, Lab.draw.shade(base, 0.3)); g.addColorStop(1, Lab.draw.shade(base, -0.25));
      c.fillStyle = g; Lab.draw.rr(c, L, top, w, h, 6); c.fill();
      c.save(); Lab.draw.rr(c, L, top, w, h, 6); c.clip();
      if (o.mat === 'stone' && !opt.mystery) {
        c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1.5;
        for (let i = 1; i < 3; i++) { c.beginPath(); c.moveTo(L, top + h * i / 3); c.lineTo(L + w, top + h * i / 3); c.stroke(); }
        for (let i = 0; i < 3; i++) { const xx = L + w * (i % 2 ? 0.3 : 0.65); c.beginPath(); c.moveTo(xx, top + h * i / 3); c.lineTo(xx, top + h * (i + 1) / 3); c.stroke(); }
      } else if (o.mat === 'wood' && !opt.mystery) {
        c.strokeStyle = 'rgba(90,55,20,0.35)'; c.lineWidth = 1.5;
        for (let i = 1; i < 5; i++) { c.beginPath(); c.moveTo(L, top + h * i / 5); c.bezierCurveTo(L + w * 0.3, top + h * i / 5 - 4, L + w * 0.6, top + h * i / 5 + 4, L + w, top + h * i / 5); c.stroke(); }
      } else if (o.mat === 'metal' && !opt.mystery) {
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.beginPath(); c.moveTo(L, top); c.lineTo(L + w * 0.35, top); c.lineTo(L, top + h * 0.6); c.fill();
      } else if (o.mat === 'ice') {
        c.fillStyle = 'rgba(255,255,255,0.5)'; c.fillRect(L + w * 0.15, top + h * 0.15, w * 0.2, h * 0.5);
      }
      c.restore();
      if (T > 40) { c.fillStyle = 'rgba(228,87,46,' + Math.min(0.3, (T - 40) / 300) + ')'; Lab.draw.rr(c, L, top, w, h, 6); c.fill(); }
      if (T < 15) { c.fillStyle = 'rgba(80,160,255,' + Math.min(0.5, (15 - T) / 30) + ')'; Lab.draw.rr(c, L, top, w, h, 6); c.fill(); }
      c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 1.5; Lab.draw.rr(c, L, top, w, h, 6); c.stroke();
      if (opt.mystery) Lab.draw.text(c, '?', x, y - h / 2, { size: Math.max(14, h * 0.5), weight: 800, color: '#fff', align: 'center' });
    }
    c.restore();
  }
  /** The energy dots inside an object (one per Energy.DOT_J joules above 0 °C, at most 60 drawn). */
  function drawDots(c, o, r) {
    const n = Math.min(60, E.dotsOf(o));
    const M = E.MATERIALS[o.mat];
    const top = r.y - (M.kind === 'pot' ? r.h * 0.74 : r.h) + 5, hh = (M.kind === 'pot' ? r.h * 0.74 : r.h) - 10;
    const s = Math.max(2.4, Math.min(4.5, r.w / 18));
    for (let i = 0; i < n; i++) dot(c, r.x - r.w / 2 + 5 + hash(i, o.id.length + o.mat.charCodeAt(0)) * (r.w - 10), top + hash(o.mat.charCodeAt(1), i) * hh, s, FORM_COLOR.heat);
  }
  /** A thermometer standing at (x, y) (its bulb at the bottom), with its coloured tag. */
  function drawTherm(c, x, y, s, th, P) {
    c.save();
    c.fillStyle = P.dark ? '#EDEDED' : '#FFFFFF'; c.strokeStyle = '#555'; c.lineWidth = 1.5;
    Lab.draw.rr(c, x - s * 0.12, y - s * 1.3, s * 0.24, s * 1.2, s * 0.12); c.fill(); c.stroke();
    c.beginPath(); c.arc(x, y - s * 0.1, s * 0.2, 0, Math.PI * 2); c.fillStyle = '#D9503F'; c.fill(); c.stroke();
    c.fillStyle = '#D9503F'; c.fillRect(x - s * 0.05, y - s * 0.9, s * 0.1, s * 0.75);
    c.fillStyle = th.color; Lab.draw.rr(c, x - s * 0.22, y - s * 1.5, s * 0.44, s * 0.28, 5); c.fill();
    Lab.draw.text(c, th.name, x, y - s * 1.36, { size: Math.max(10, s * 0.22), weight: 800, color: '#fff', align: 'center' });
    c.restore();
  }

  // ================================================================================================ Warm up
  function mountWarm(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    let size = 'size', units = 'C', showDots = true, showArrows = true, linked = false, time = 0;
    const objs = {};
    IDS.forEach(id => { objs[id] = E.makeObj(id, id, E.massOf(id, size)); });
    const stacks = [[], []];
    const inPot = { water: null, oil: null };
    const plates = [{ s: 0 }, { s: 0 }];
    const therms = THERMS.map((x, i) => ({ on: null, color: x.color, name: 'ABCD'[i], word: t('color.' + x.word) }));
    const st = { raceTime: 0, boilRun: 0, steamWas: 0, power: null, lockMove: false };
    let geo = null, drag = null, sel = 0, airDots = [], steamPuffs = [];
    const side = {};
    const name = id => t('obj.' + id);

    // ---------------------------------------------------------------------------------- where things are
    function where(id) {
      for (let i = 0; i < 2; i++) { const k = stacks[i].indexOf(id); if (k >= 0) return { plate: i, level: k }; }
      for (const p in inPot) if (inPot[p] === id) return { pot: p };
      return { bench: true };
    }
    const isPot = id => E.MATERIALS[objs[id].mat].kind === 'pot';
    function detach(id) {
      const w = where(id);
      if (w.plate != null) stacks[w.plate].splice(w.level, 1);
      if (w.pot) inPot[w.pot] = null;
    }
    /** Moves id to dest ('bench', 'plate0', 'plate1', 'pot:water', 'pot:oil'). -> null, or the reason it can't */
    function move(id, dest, quiet) {
      if (st.lockMove) return 'locked';
      const here = where(id);
      if (dest === 'bench') { detach(id); return done(); }
      if (dest.startsWith('pot:')) {
        const p = dest.slice(4);
        if (isPot(id)) return no('why.potInPot');
        if (p === id) return no('why.same');
        if (inPot[p] && inPot[p] !== id) return no('why.potFull');
        detach(id); inPot[p] = id; return done();
      }
      const i = +dest.slice(5);
      const s = stacks[i];
      if (here.plate === i && s[s.length - 1] === id) return done();
      const top = s.filter(x => x !== id);
      const last = top[top.length - 1];
      if (last && isPot(last)) {
        if (isPot(id)) return no('why.onPot');
        if (inPot[last] && inPot[last] !== id) return no('why.potFull');
        detach(id); inPot[last] = id; return done();
      }
      if (isPot(id) && top.length) return no('why.potOnTop');
      if (top.length >= 3) return no('why.tall');
      detach(id); stacks[i].push(id); return done();
      function no(k) { if (!quiet) { ctx.toast(t(k)); ctx.announce(t(k)); } return k; }
      function done() { if (!quiet) { ctx.sfx('click'); ctx.announce(t('say.moved', { what: name(id), where: placeText(id) })); } wire(); return null; }
    }
    function placeText(id) {
      const w = where(id);
      if (w.plate != null) return w.level === 0 ? t('place.onPlate', { n: w.plate + 1 }) : t('place.onTop', { what: name(stacks[w.plate][w.level - 1]) });
      if (w.pot) return t('place.inPot', { what: name(w.pot) });
      return t('place.bench');
    }
    /** The heat links of the layout: what each plate heats, which objects touch. */
    let sys = null;
    function wire() {
      const touches = [], air = {};
      stacks.forEach(s => { for (let k = 1; k < s.length; k++) touches.push([s[k - 1], s[k]]); });
      for (const p in inPot) if (inPot[p]) { touches.push([p, inPot[p], E.K_TOUCH * 4]); air[inPot[p]] = 0; }   // a block in a pot has liquid all round it
      plates.forEach((p, i) => { p.on = stacks[i][0] || null; });
      sys = { objs, plates, touches, air, ledger: sys ? sys.ledger : { plates: 0, room: 0 } };
    }
    wire();

    function setSize(v) {
      size = v;
      IDS.forEach(id => { const o = objs[id], T = E.tempOf(o); o.m = E.massOf(id, size); E.setT(o, T); });
      if (side.size) side.size.set(v);
    }
    function setPlate(i, s) {
      s = Math.max(-1, Math.min(1, Math.round(s * 20) / 20));
      plates[i].s = s;
      if (linked && i === 0) plates[1].s = s;
      if (side.pl) { side.pl[0].set(Math.round(plates[0].s * 100)); side.pl[1].set(Math.round(plates[1].s * 100)); }
    }
    function setLinked(v) {
      linked = v;
      if (side.link) side.link.checked = v;
      if (v) setPlate(0, plates[0].s);
      if (side.pl) side.pl[1].input.disabled = v;
    }
    const plateWord = s => (s > 0 ? t('plate.heat', { n: Math.round(s * 100) }) : s < 0 ? t('plate.cool', { n: Math.round(-s * 100) }) : t('plate.off'));

    // ---------------------------------------------------------------------------------- time
    function tick(simDt) {
      let n = Math.ceil(simDt / 0.05);
      const dt = simDt / Math.max(1, n);
      for (; n > 0; n--) {
        const w = objs.water, before = w.steam;
        st.power = E.stepHeat(sys, dt);
        time += dt;
        if (plates[0].s > 0 && plates[1].s > 0 && sys.plates[0].on === 'metal' && sys.plates[1].on === 'stone') st.raceTime += dt;
        if (E.boiling(w) && w.steam > before + 1e-9) st.boilRun += dt; else st.boilRun = 0;
      }
    }

    // ---------------------------------------------------------------------------------- the layout
    function layout(w, h) {
      const goal = ctx.level ? document.querySelector('.stage .goal') : null;
      const top = goal ? goal.offsetTop + goal.offsetHeight + 8 : 8;
      const H = h - top;
      // a wide bench has one shelf of six places; a narrow one two shelves of three
      const cols = w < 600 ? 3 : 6;
      const u = cols === 3 ? Math.max(26, Math.min(66, w / 5.6, H / 8.4)) : Math.max(26, Math.min(78, w / 9.5, H / 7));
      const gap = u * 1.3 + 18;
      const shelves = cols === 3 ? [top + u * 1.45, top + u * 1.45 + gap] : [top + u * 1.55];
      const benchY = h - u * 0.55, slot = w / cols;
      const plateX = [w * 0.3, w * 0.7];
      const home = i => ({ x: (i % cols + 0.5) * slot, y: shelves[Math.floor(i / cols)] });
      return { w, h, u, top, shelves, shelfY: shelves[shelves.length - 1], home, benchY, slot, plateX, plateTop: benchY - u * 0.45, rack: home(5), short: cols === 3 };
    }
    function dims(id) {
      const o = objs[id], M = E.MATERIALS[o.mat], u = geo.u;
      if (M.kind === 'pot') { const v = o.m / M.rho / E.POT_V; return { w: u * 1.3, h: u * 1.05 * Math.max(0.9, Math.min(1.2, Math.cbrt(v))) }; }
      const k = Math.max(0.55, Math.min(1.6, Math.cbrt(o.m / M.rho / E.BLOCK_V)));
      return { w: u * 0.9 * k, h: u * 0.82 * k };
    }
    /** Every object's box: { x (centre), y (bottom), w, h }. */
    function boxes() {
      const B = {};
      IDS.forEach((id, i) => { const d = dims(id); const hm = geo.home(i); B[id] = { x: hm.x, y: hm.y, w: d.w, h: d.h }; });
      stacks.forEach((s, i) => {
        let y = geo.plateTop;
        s.forEach(id => { const d = dims(id); B[id] = { x: geo.plateX[i], y, w: d.w, h: d.h }; y -= d.h; });
      });
      for (const p in inPot) if (inPot[p]) { const b = B[p], d = dims(inPot[p]); const k = Math.min(1, (b.w * 0.6) / d.w); B[inPot[p]] = { x: b.x, y: b.y - 4, w: d.w * k, h: d.h * k }; }
      if (drag && drag.kind === 'obj') {
        const b = B[drag.id], dx = drag.x - b.x, dy = drag.y - (b.y - b.h / 2);
        B[drag.id] = { ...b, x: drag.x, y: drag.y + b.h / 2 };
        if (isPot(drag.id) && inPot[drag.id]) { const c = B[inPot[drag.id]]; B[inPot[drag.id]] = { ...c, x: c.x + dx, y: c.y + dy }; }
      }
      return B;
    }
    function thermAt(i, B) {
      const th = therms[i];
      if (drag && drag.kind === 'therm' && drag.i === i) return { x: drag.x, y: drag.y };
      if (th.on && B[th.on]) { const b = B[th.on]; return { x: b.x + b.w / 2 - 4 - i * 7, y: b.y - b.h * 0.3 }; }
      return { x: geo.rack.x + (i - 1.5) * geo.u * 0.3, y: geo.rack.y - 2 };
    }

    // ---------------------------------------------------------------------------------- drawing
    function draw(c, w, h, dt) {
      const P = colors();
      geo = layout(w, h);
      if (!pause.paused() && dt) tick(dt * SPEED[pause.speed()]);
      const B = boxes();
      // the wall and the bench
      const bg = c.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, P.dark ? '#22241F' : '#FFF6E6'); bg.addColorStop(1, P.dark ? '#191A16' : '#F3E7CF');
      c.fillStyle = bg; c.fillRect(0, 0, w, h);
      // the shelf
      geo.shelves.forEach(y => { c.fillStyle = P.dark ? '#5A4630' : '#B98A57'; D.rr(c, 6, y, w - 12, 8, 4); c.fill(); });
      const ls = { size: Math.max(11, Math.min(13, geo.u * 0.22)), color: P.muted, align: 'center' };
      IDS.forEach((id, i) => { if (where(id).bench && !(drag && drag.id === id)) { const hm = geo.home(i); D.text(c, geo.short ? t('short.' + id) : name(id), hm.x, hm.y + 18, ls); } });
      D.text(c, t('rack'), geo.rack.x, geo.rack.y + 18, ls);
      // the counter
      c.fillStyle = P.dark ? '#3A3A35' : '#D8CDB5'; c.fillRect(0, geo.benchY, w, h - geo.benchY);
      // the plates
      plates.forEach((p, i) => {
        const x = geo.plateX[i], pw = geo.u * 1.9, y = geo.plateTop;
        c.fillStyle = P.dark ? '#111' : '#2B2B2B'; D.rr(c, x - pw / 2, y, pw, geo.benchY - y + 4, 8); c.fill();
        const hot = p.s > 0 ? p.s : 0, cold = p.s < 0 ? -p.s : 0;
        c.fillStyle = hot ? 'rgba(255,' + Math.round(120 - hot * 60) + ',40,' + (0.4 + hot * 0.6) + ')' : cold ? 'rgba(90,170,255,' + (0.4 + cold * 0.6) + ')' : '#555';
        D.rr(c, x - pw / 2 + 8, y - 3, pw - 16, 7, 3); c.fill();
        D.text(c, t('plate.name', { n: i + 1 }) + ' · ' + plateWord(p.s), x, y + (geo.benchY - y) / 2 + 2, { size: Math.max(9, Math.min(12, geo.u * 0.2)), color: '#fff', align: 'center' });
      });
      // the air dots (heat leaving hot objects) and steam
      airDots = airDots.filter(d => (d.k += (dt || 0) * 0.6) < 1);
      if (st.power && !pause.paused()) for (const id in st.power.air) {
        const P0 = st.power.air[id];
        if (P0 > 12 && Math.random() < Math.min(0.5, P0 / 300) * (ctx.reduce ? 0.3 : 1)) { const b = B[id]; airDots.push({ x: b.x + (Math.random() - 0.5) * b.w, y: b.y - b.h, k: 0 }); }
      }
      if (showDots) airDots.forEach(d => dot(c, d.x + Math.sin(d.k * 6) * 4, d.y - d.k * geo.u * 1.5, 3, FORM_COLOR.heat, 1 - d.k));
      const boil = E.boiling(objs.water) && st.boilRun > 0;
      if (boil && Math.random() < 0.5) steamPuffs.push({ k: 0, dx: (Math.random() - 0.5) * 0.8 });
      steamPuffs = steamPuffs.filter(p => (p.k += (dt || 0) * (ctx.reduce ? 0.4 : 0.8)) < 1);
      steamPuffs.forEach(p => {
        const b = B.water;
        c.fillStyle = 'rgba(200,210,220,' + (0.7 * (1 - p.k)) + ')';
        c.beginPath(); c.arc(b.x + p.dx * b.w, b.y - b.h - p.k * geo.u * 1.4, geo.u * 0.12 * (0.6 + p.k), 0, Math.PI * 2); c.fill();
      });
      // the objects: the bench first, then the stacks bottom up, then the pots' blocks, the dragged one last
      const order = IDS.filter(id => where(id).bench).concat(stacks[0], stacks[1]);
      const inside = Object.values(inPot).filter(Boolean);
      const draw1 = id => { drawObj(c, objs[id], B[id], P); if (showDots) drawDots(c, objs[id], B[id]); };
      order.filter(id => !(drag && drag.id === id)).forEach(id => {
        if (isPot(id) && inPot[id] && !(drag && drag.id === inPot[id])) { drawObj(c, objs[id], B[id], P); draw1(inPot[id]); if (showDots) drawDots(c, objs[id], B[id]); }
        else if (inside.indexOf(id) < 0) draw1(id);
      });
      if (sel != null && !drag) { const b = B[IDS[sel]]; c.save(); c.strokeStyle = '#FFD23F'; c.lineWidth = 3; c.setLineDash([6, 4]); D.rr(c, b.x - b.w / 2 - 4, b.y - b.h - 4, b.w + 8, b.h + 8, 8); c.stroke(); c.restore(); }
      // heat arrows
      if (showArrows && st.power) {
        sys.touches.forEach(([a, b], i) => {
          const Pw = st.power.touch[i] || 0;
          if (Math.abs(Pw) < 1) return;
          const from = Pw > 0 ? a : b, to = Pw > 0 ? b : a, A = B[from], Bb = B[to];
          const ax = (A.x + Bb.x) / 2 + geo.u * 0.75, y1 = A.y - A.h / 2, y2 = Bb.y - Bb.h / 2, wd = Math.min(8, 2 + Math.log10(Math.abs(Pw) + 1) * 2);
          D.arrow(c, ax, y1 + (y2 - y1) * 0.15, ax, y1 + (y2 - y1) * 0.85, FORM_COLOR.heat, wd);
        });
        plates.forEach((p, i) => {
          const Pw = st.power.plate[i] || 0;
          if (!p.on || Math.abs(Pw) < 1) return;
          const b = B[p.on], x = b.x - geo.u * 0.75, wd = Math.min(8, 2 + Math.log10(Math.abs(Pw) + 1) * 2);
          if (Pw > 0) D.arrow(c, x, geo.plateTop + 6, x, b.y - b.h * 0.6, FORM_COLOR.heat, wd);
          else D.arrow(c, x, b.y - b.h * 0.6, x, geo.plateTop + 6, '#3C8FE0', wd);
        });
      }
      if (drag && drag.kind === 'obj') { const id = drag.id; drawObj(c, objs[id], B[id], P); if (inPot[id]) draw1(inPot[id]); if (showDots) drawDots(c, objs[id], B[id]); }
      // thermometers and their readings
      therms.forEach((th, i) => {
        const at = thermAt(i, B), s = geo.u * 0.62;
        drawTherm(c, at.x, at.y, s, th, P);
        if (th.on && !(drag && drag.kind === 'therm' && drag.i === i)) {
          const txt = tempText(E.tempOf(objs[th.on]), units), fs = Math.max(11, Math.min(14, geo.u * 0.22));
          c.save(); c.font = '700 ' + fs + 'px ' + Lab.FONT; const pw = c.measureText(txt).width + 16; c.restore();
          const px = Math.min(w - pw / 2 - 2, at.x + s * 0.28 + pw / 2);
          D.pill(c, px, at.y - s * 1.36, txt, th.color, { size: fs });
        }
      });
      // the clock
      D.text(c, t('clock', { s: num(time) }) + (pause.paused() ? ' · ' + t('say.paused') : ''), 10, h - 9, { size: 12, color: P.text });
    }

    // ---------------------------------------------------------------------------------- the pointer
    function hitObj(x, y) {
      const B = boxes();
      const order = IDS.filter(id => where(id).bench).concat(stacks[0], stacks[1]).concat(Object.values(inPot).filter(Boolean));
      for (let k = order.length - 1; k >= 0; k--) { const b = B[order[k]]; if (x >= b.x - b.w / 2 - 4 && x <= b.x + b.w / 2 + 4 && y >= b.y - b.h - 4 && y <= b.y + 4) return order[k]; }
      return null;
    }
    function hitTherm(x, y) {
      const B = boxes();
      for (let i = therms.length - 1; i >= 0; i--) { const a = thermAt(i, B), s = geo.u * 0.62; if (Math.abs(x - a.x) < Math.max(14, s * 0.35) && y < a.y + s * 0.3 && y > a.y - s * 1.6) return i; }
      return -1;
    }
    function down(x, y) {
      if (!geo) return;
      const ti = hitTherm(x, y);
      if (ti >= 0) { drag = { kind: 'therm', i: ti, x, y }; return; }
      let id = hitObj(x, y);
      if (!id) return;
      // the top of its pile comes off first
      const w = where(id);
      if (w.plate != null) id = stacks[w.plate][stacks[w.plate].length - 1] === id ? id : stacks[w.plate][stacks[w.plate].length - 1];
      if (st.lockMove) { ctx.toast(t('why.locked')); return; }
      drag = { kind: 'obj', id, x, y };
      sel = IDS.indexOf(id);
    }
    function moveP(x, y) { if (drag) { drag.x = x; drag.y = y; } }
    function up(x, y) {
      if (!drag) return;
      const d = drag; drag = null;
      if (d.kind === 'therm') {
        const id = hitObj(x, y);
        setTherm(d.i, id);
        return;
      }
      move(d.id, destAt(d.id, x, y));
    }
    function destAt(id, x, y) {
      for (let i = 0; i < 2; i++) if (Math.abs(x - geo.plateX[i]) < geo.u * 1.1 && y > geo.shelfY + geo.u * 0.3) return 'plate' + i;
      if (!isPot(id)) {
        const B = boxes();
        for (const p in inPot) { const b = B[p]; if (where(p).bench && Math.abs(x - b.x) < b.w * 0.7 && y > b.y - b.h - geo.u * 0.4 && y < b.y + 8) return 'pot:' + p; }
      }
      return 'bench';
    }
    function setTherm(i, id) {
      therms[i].on = id || null;
      if (side.th) side.th[i].value = id || '';
      ctx.announce(id ? t('say.therm', { n: therms[i].name, color: therms[i].word, what: name(id), T: tempText(E.tempOf(objs[id]), units) }) : t('say.thermBack', { n: therms[i].name }));
    }

    // ---------------------------------------------------------------------------------- keys
    function key(e) {
      const k = e.key;
      if (/^[1-5]$/.test(k)) { sel = +k - 1; ctx.announce(t('say.picked', { what: name(IDS[sel]), where: placeText(IDS[sel]), T: tempText(E.tempOf(objs[IDS[sel]]), units) })); e.preventDefault(); return; }
      const id = IDS[sel];
      const dest = { a: 'plate0', b: 'plate1', h: 'bench', w: 'pot:water', o: 'pot:oil' }[k.toLowerCase()];
      if (dest && !e.ctrlKey && !e.metaKey) { move(id, dest); e.preventDefault(); return; }
      if (k === 't' || k === 'T') { const i = therms.findIndex(x => !x.on || x.on === id); setTherm(i < 0 ? 0 : i, id); e.preventDefault(); return; }
      if (k === 'ArrowUp' || k === 'ArrowDown') { const i = e.shiftKey && !linked ? 1 : 0; setPlate(i, plates[i].s + (k === 'ArrowUp' ? 0.25 : -0.25)); ctx.announce(t('plate.name', { n: i + 1 }) + ': ' + plateWord(plates[i].s)); e.preventDefault(); return; }
      if (k === ' ') { pause.set(!pause.paused()); e.preventDefault(); return; }
      if (k === '.') { pause.set(true); tick(1); ctx.announce(t('say.step')); e.preventDefault(); return; }
      if (k === 'd' || k === 'D') { describe(); e.preventDefault(); }
    }
    function describe() {
      const parts = IDS.map(id => t('desc.obj', { what: name(id), where: placeText(id), T: tempText(E.tempOf(objs[id]), units) }));
      const p = plates.map((x, i) => t('plate.name', { n: i + 1 }) + ': ' + plateWord(x.s));
      let flow = '';
      if (st.power) {
        const big1 = sys.touches.map(([a, b], i) => ({ a, b, P: st.power.touch[i] || 0 })).filter(x => Math.abs(x.P) > 1);
        flow = big1.map(x => t('desc.flow', { from: name(x.P > 0 ? x.a : x.b), to: name(x.P > 0 ? x.b : x.a) })).join(' ');
      }
      const text = parts.join(' ') + ' ' + p.join('. ') + '. ' + flow;
      side.said.textContent = text; ctx.announce(text); ctx.say(text);
      return text;
    }

    // ---------------------------------------------------------------------------------- the side panel
    const plateP = ctx.panel(t('panel.plates'));
    side.pl = [0, 1].map(i => {
      const sl = ctx.slider(plateP, { label: t('plate.name', { n: i + 1 }), min: -100, max: 100, step: 5, value: 0, format: v => plateWord(v / 100), change: v => setPlate(i, v / 100) });
      sl.input.setAttribute('data-k', 'plate' + i);
      const row = el('div', { class: 'row ew-three' });
      [['heat', 1], ['off', 0], ['cool', -1]].forEach(([w0, v]) => { const b = ctx.button(row, t('ctl.' + w0), () => { if (i === 1 && linked) return; setPlate(i, v); ctx.announce(t('plate.name', { n: i + 1 }) + ': ' + plateWord(v)); }); b.setAttribute('data-k', 'plate' + i + '-' + w0); });
      plateP.appendChild(row);
      return sl;
    });
    side.link = ctx.check(plateP, t('ctl.link'), false, v => setLinked(v));
    side.link.setAttribute('data-k', 'link');

    const moveP2 = ctx.panel(t('panel.move'));
    let pickId = 'metal', pickDest = 'plate0';
    side.mvObj = select(ctx, moveP2, t('ctl.what'), IDS.map(id => ({ id, text: name(id) })), pickId, v => { pickId = v; sel = IDS.indexOf(v); }, 'move-what');
    side.mvTo = select(ctx, moveP2, t('ctl.where'), [{ id: 'plate0', text: t('dest.plate', { n: 1 }) }, { id: 'plate1', text: t('dest.plate', { n: 2 }) }, { id: 'pot:water', text: t('dest.water') }, { id: 'pot:oil', text: t('dest.oil') }, { id: 'bench', text: t('dest.bench') }], pickDest, v => { pickDest = v; }, 'move-to');
    const mvb = ctx.button(moveP2, t('ctl.move'), () => move(pickId, pickDest), 'btn-spark'); mvb.setAttribute('data-k', 'move');
    moveP2.appendChild(el('p', { class: 'readout-sm', text: t('keys.warm') }));

    const thP = ctx.panel(t('panel.therms'));
    side.th = therms.map((th, i) => select(ctx, thP, t('therm.name', { n: th.name, color: th.word }), [{ id: '', text: t('therm.rack') }].concat(IDS.map(id => ({ id, text: name(id) }))), '', v => setTherm(i, v || null), 'therm' + i));
    side.read = el('div', { class: 'ew-reads', 'aria-live': 'off' }); thP.appendChild(side.read);

    const showP = ctx.panel(t('panel.show'));
    ctx.check(showP, t('show.dots'), true, v => { showDots = v; }).setAttribute('data-k', 'dots');
    ctx.check(showP, t('show.arrows'), true, v => { showArrows = v; }).setAttribute('data-k', 'arrows');
    side.units = ctx.seg(showP, { label: t('ctl.units'), value: 'C', items: [{ id: 'C', text: '°C' }, { id: 'F', text: '°F' }], change: id => { units = id; } });
    side.size = ctx.seg(showP, { label: t('ctl.size'), value: 'size', items: [{ id: 'size', text: t('size.size') }, { id: 'mass', text: t('size.mass') }], change: id => setSize(id) });
    showP.querySelectorAll('.seg').forEach((x, k) => x.setAttribute('data-k', ['units', 'size'][k]));
    showP.appendChild(el('p', { class: 'readout-sm', text: t('note.size') }));

    const pause = timeControls(ctx, () => tick(1));
    const dp = ctx.panel(t('panel.describe'));
    const db = ctx.button(dp, t('ctl.describe'), () => describe()); db.setAttribute('data-k', 'describe');
    side.said = el('p', { class: 'ew-said' }); dp.appendChild(side.said);

    const stage = ctx.stage({ label: t('bench.warm'), draw, down, move: moveP, up, key });
    const readTimer = setInterval(() => {
      side.read.replaceChildren(...therms.map(th => el('p', { class: 'ew-read' }, [el('span', { class: 'ew-swatch', style: 'background:' + th.color }), th.on ? t('therm.reads', { n: th.name, color: th.word, what: name(th.on), T: tempText(E.tempOf(objs[th.on]), units) }) : t('therm.free', { n: th.name, color: th.word })])));
      stage.canvas.setAttribute('aria-label', t('bench.warm') + ' ' + IDS.map(id => t('desc.obj', { what: name(id), where: placeText(id), T: tempText(E.tempOf(objs[id]), units) })).join(' '));
    }, 400);

    return {
      stop() { stage.stop(); clearInterval(readTimer); },
      move: (id, dest) => move(id, dest, true),
      setPlate, setLinked, setSize, setTherm, pause, describe,
      setTemp(id, T) { E.setT(objs[id], T); },
      lock(v) { st.lockMove = v; },
      /** Runs the bench on for s seconds (as the clock counts them): the tests' fast-forward. */
      run(s) { tick(s); },
      tempOf: id => E.tempOf(objs[id]),
      where, objs, st, time: () => time, plates,
      debug: () => ({ size, units, linked, showDots, showArrows, time, paused: pause.paused(), speed: pause.speed(), stacks: stacks.map(s => s.slice()), inPot: { ...inPot },
        T: Object.fromEntries(IDS.map(id => [id, E.tempOf(objs[id])])), m: Object.fromEntries(IDS.map(id => [id, objs[id].m])), dots: Object.fromEntries(IDS.map(id => [id, E.dotsOf(objs[id])])),
        plates: plates.map(p => p.s), therms: therms.map(x => x.on), steam: objs.water.steam, boilRun: st.boilRun, raceTime: st.raceTime, total: E.totalEnergy(sys),
        power: st.power, airDots: airDots.length, steamPuffs: steamPuffs.length, geo: geo && { u: geo.u, plateX: geo.plateX, plateTop: geo.plateTop, shelfY: geo.shelfY, slot: geo.slot, top: geo.top, w: geo.w, h: geo.h }, boxes: geo ? boxes() : null,
        thermAt: geo ? therms.map((x, i) => thermAt(i, boxes())) : null, said: side.said.textContent }),
    };
  }

  // ================================================================================================ Chains
  const SRC = ['stream', 'sun', 'kettle', 'rider', 'wind', 'battery'], CHG = ['generator', 'panel', 'wire'], USR = ['bulb', 'cfl', 'led', 'heater', 'fan', 'speaker'];
  function mountChains(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    const ch = { source: 'stream', changer: 'generator', user: 'bulb', s: 0.6, clouds: 0.2, store: null };
    const stores = { rider: E.SOURCES.rider.store, battery: E.SOURCES.battery.store };
    const pot = E.makeObj('pot', 'water', 0.25);
    const potSys = { objs: { pot }, plates: [{ on: 'pot', s: 0 }], touches: [], air: {}, ledger: { plates: 0, room: 0 } };
    const st = { fanRun: 0, time: 0, spin: 0, wheel: 0, lastReason: null };
    let dots = [], geo = null, f = E.flow({ ...ch, store: null });
    const side = {};

    function current() { return E.flow({ ...ch, store: stores[ch.source] != null ? stores[ch.source] : null }); }
    function tick(dt) {
      let n = Math.ceil(dt / 0.05); const h = dt / Math.max(1, n);
      for (; n > 0; n--) {
        f = current();
        if (stores[ch.source] != null) stores[ch.source] = Math.max(0, stores[ch.source] - f.input * h);
        if (ch.user === 'heater') { potSys.plates[0].s = (f.outs.heat || 0) / E.PLATE_W; E.stepHeat(potSys, h); } else { potSys.plates[0].s = 0; E.stepHeat(potSys, h); }
        st.time += h;
        if (ch.user === 'fan' && ch.source === 'rider' && fanTurns(f)) st.fanRun += h; else st.fanRun = 0;
        st.spin += (f.outs.motion || 0) * h * 0.12;
        st.wheel += (f.stages[0].form === 'motion' ? f.stages[0].P : 0) * h * 0.05;
      }
      f = current();
    }
    const fanTurns = x => (x.outs.motion || 0) >= 7;

    function setPart(kind, id, quiet) {
      ch[kind] = id;
      if (side[kind]) side[kind].set(id);
      dots = [];
      refreshSide();
      f = current();
      const why = f.ok ? null : f.reason;
      if (quiet) return;
      if (why) { const msg = reasonText(); ctx.toast(msg); ctx.announce(msg); ctx.say(msg); }
      else ctx.announce(t('say.chain', { a: t('src.' + ch.source), b: t('chg.' + ch.changer), c: t('usr.' + ch.user) }));
    }
    function reasonText() {
      const S = E.SOURCES[ch.source];
      return t('why.' + f.reason, { changer: t('chg.' + ch.changer), source: t('src.' + ch.source), form: t('form.' + S.out) });
    }
    function setS(v) { ch.s = Math.max(0, Math.min(1, v)); if (side.s) side.s.set(Math.round(ch.s * 100)); }
    function setClouds(v) { ch.clouds = Math.max(0, Math.min(1, v)); if (side.clouds) side.clouds.set(Math.round(ch.clouds * 100)); }
    function snack() {
      if (ch.source === 'rider') { stores.rider = Math.min(E.SOURCES.rider.most, stores.rider + E.SOURCES.rider.snack); ctx.sfx('click'); ctx.announce(t('say.snack')); }
      else if (ch.source === 'battery') { stores.battery = E.SOURCES.battery.store; ctx.announce(t('say.battery')); }
    }

    // ---------------------------------------------------------------------------------- drawing
    function layout(w, h) {
      const goal = ctx.level ? document.querySelector('.stage .goal') : null;
      const top = goal ? goal.offsetTop + goal.offsetHeight + 8 : 8;
      const H = h - top;
      const u = Math.max(40, Math.min(150, w / 3.5, H / 3));
      const y = top + H * 0.45;
      return { w, h, u, top, y, xs: [w * 0.17, w * 0.5, w * 0.83], barY: h - Math.min(70, H * 0.2) };
    }
    function draw(c, w, h, dt) {
      const P = colors();
      geo = layout(w, h);
      if (!pause.paused() && dt) tick(dt * (pause.fast() ? 4 : 1));
      const bg = c.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, P.dark ? '#1C2430' : '#E4F1FB'); bg.addColorStop(1, P.dark ? '#191A16' : '#F6F1E3');
      c.fillStyle = bg; c.fillRect(0, 0, w, h);
      const { u, y, xs } = geo;
      // pipes between the parts
      c.strokeStyle = P.dark ? '#555' : '#B9B2A0'; c.lineWidth = Math.max(6, u * 0.1); c.lineCap = 'round';
      c.beginPath(); c.moveTo(xs[0] + u * 0.45, y); c.lineTo(xs[2] - u * 0.45, y); c.stroke();
      xs.forEach(x => { c.fillStyle = P.dark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.75)'; D.rr(c, x - u * 0.5, y - u * 0.55, u, u * 1.05, 18); c.fill(); c.strokeStyle = P.line; c.lineWidth = 2; c.stroke(); });
      drawSource(c, xs[0], y, u, P);
      drawChanger(c, xs[1], y, u, P);
      drawUser(c, xs[2], y, u, P);
      // names
      [['src.', ch.source], ['chg.', ch.changer], ['usr.', ch.user]].forEach(([pre, id], i) => D.text(c, t(pre + id), xs[i], y + u * 0.68, { size: Math.max(11, Math.min(15, u * 0.15)), color: P.text, align: 'center' }));
      // the energy dots
      if (!pause.paused() && dt) {
        const rate = f.input / 100 * (ctx.reduce ? 3 : 8);
        if (Math.random() < rate * dt) dots.push({ seg: 0, k: 0, form: E.SOURCES[ch.source].out, x: xs[0], y, up: false });
        const spd = dt * (pause.fast() ? 1.2 : 0.6);
        dots.forEach(d => {
          if (d.up) { d.k += spd; d.y -= dt * u * 0.8; d.x += Math.sin(d.k * 8) * 0.6; return; }
          d.k += spd;
          if (d.k >= 1) {
            d.k = 0;
            if (d.seg === 0) {
              // at the changer: some to the air as heat, the rest changed
              if (!f.ok || Math.random() < (f.waste[1] / Math.max(1e-9, f.stages[0].P))) { d.up = true; d.form = 'heat'; d.x = xs[1]; d.y = y - u * 0.3; }
              else { d.seg = 1; d.form = E.CHANGERS[ch.changer].out; }
            } else if (d.seg === 1) {
              // at the user: into the forms it gives out
              const outs = E.USERS[ch.user].out; let r = Math.random(), pick = 'heat';
              for (const k in outs) { if (r < outs[k]) { pick = k; break; } r -= outs[k]; }
              d.up = true; d.form = pick; d.x = xs[2]; d.y = y - u * 0.3; d.out = true;
            }
          }
          if (!d.up) { const x0 = xs[d.seg] + u * 0.4, x1 = xs[d.seg + 1] - u * 0.4; d.x = x0 + (x1 - x0) * d.k; d.y = y; }
        });
        dots = dots.filter(d => !(d.up && d.k > 1.2)).slice(-160);
      }
      if (showDots) dots.forEach(d => dot(c, d.x, d.y, Math.max(3.5, u * 0.05), FORM_COLOR[d.form], d.up ? Math.max(0, 1 - d.k / 1.2) : 1));
      // heat to the air at every step
      const wastes = [f.waste[0], f.waste[1], (f.outs.heat && ch.user !== 'heater') ? f.outs.heat : 0];
      wastes.forEach((Wt, i) => { if (Wt > 0.5) D.pill(c, xs[i], y - u * 0.95, t('air.heat', { W: num(Wt) }), FORM_COLOR.heat, { size: Math.max(10, Math.min(13, u * 0.13)) }); });
      if (!f.ok) D.pill(c, xs[1], y + u * 1.05, t('why.short.' + f.reason), '#BE3329', { size: Math.max(10, Math.min(13, u * 0.13)) });
      // the efficiency meter and where it went
      const sh = E.shares(f, ch.user), bw = Math.min(w - 24, 520), bx = (w - bw) / 2, by = geo.barY, bh = 16;
      c.fillStyle = P.card2; D.rr(c, bx, by, bw, bh, 8); c.fill();
      let x = bx;
      [['job', P.ok || '#14744A'], ['heat', FORM_COLOR.heat], ['other', '#9C9C9C']].forEach(([k, col]) => { const ww = bw * sh[k]; if (ww > 0.5) { c.fillStyle = col; c.fillRect(x, by, ww, bh); x += ww; } });
      c.strokeStyle = P.line; c.lineWidth = 1.5; D.rr(c, bx, by, bw, bh, 8); c.stroke();
      D.text(c, t('meter', { p: num(f.efficiency * 100) }), bx, by - 11, { size: 13, color: P.text });
      D.text(c, t('bar.key'), bx + bw, by + bh + 12, { size: 11, color: P.muted, align: 'right' });
      if (pause.paused()) D.pill(c, 60, geo.top + 14, t('say.paused'), '#141414', { size: 12 });
    }
    function drawSource(c, x, y, u, P) {
      const s = ch.source, r = u * 0.42;
      c.save();
      if (s === 'sun') {
        const k = 1 - 0.85 * ch.clouds;
        c.fillStyle = 'rgba(255,215,64,' + (0.35 + 0.65 * k * ch.s) + ')'; c.beginPath(); c.arc(x, y - r * 0.3, r * 0.6, 0, Math.PI * 2); c.fill();
        for (let i = 0; i < Math.round(ch.clouds * 4); i++) { c.fillStyle = 'rgba(200,205,215,0.92)'; c.beginPath(); c.ellipse(x - r * 0.5 + i * r * 0.35, y - r * 0.05 + (i % 2) * 6, r * 0.45, r * 0.22, 0, 0, Math.PI * 2); c.fill(); }
      } else if (s === 'stream' || s === 'wind' || s === 'kettle' || s === 'rider') {
        if (s === 'stream') { c.fillStyle = '#4C9BE0'; c.fillRect(x - r * 0.9, y - r * 0.9, r * 0.35, r * 0.9 * (0.2 + ch.s)); c.fillStyle = '#6E7B88'; c.fillRect(x - r, y - r, r * 0.6, 8); }
        if (s === 'wind') { c.strokeStyle = '#7FB4DC'; c.lineWidth = 3; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(x - r * 1.05, y - r * 0.6 + i * 10); c.lineTo(x - r * (1.05 - 0.6 * ch.s), y - r * 0.6 + i * 10); c.stroke(); } }
        if (s === 'kettle') {
          c.fillStyle = '#555'; D.rr(c, x - r * 0.6, y + r * 0.1, r * 0.8, r * 0.5, 8); c.fill();
          c.fillStyle = 'rgba(255,120,40,' + (0.3 + 0.7 * ch.s) + ')'; c.beginPath(); c.moveTo(x - r * 0.45, y + r * 0.6); c.lineTo(x - r * 0.2, y + r * (0.6 + 0.4 * ch.s)); c.lineTo(x + r * 0.05, y + r * 0.6); c.fill();
          c.strokeStyle = 'rgba(200,210,220,0.9)'; c.lineWidth = 4; c.beginPath(); c.moveTo(x + r * 0.2, y + r * 0.2); c.lineTo(x + r * 0.5, y); c.stroke();
        }
        if (s === 'rider') {
          c.strokeStyle = P.text; c.lineWidth = 3;
          c.beginPath(); c.arc(x - r * 0.4, y - r * 0.9, r * 0.18, 0, Math.PI * 2); c.stroke();
          c.beginPath(); c.moveTo(x - r * 0.4, y - r * 0.7); c.lineTo(x - r * 0.3, y - r * 0.2); c.lineTo(x - r * 0.1 + Math.cos(st.wheel) * r * 0.2, y + Math.sin(st.wheel) * r * 0.2); c.stroke();
          const lev = (stores.rider || 0) / E.SOURCES.rider.most;
          c.fillStyle = P.card2; c.fillRect(x - r, y + r * 0.95, r * 2, 8); c.fillStyle = lev > 0.15 ? FORM_COLOR.chemical : '#BE3329'; c.fillRect(x - r, y + r * 0.95, r * 2 * lev, 8);
        }
        // the wheel it turns
        c.translate(x + r * 0.15, y); c.rotate(st.wheel);
        c.strokeStyle = P.dark ? '#ccc' : '#444'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, r * 0.45, 0, Math.PI * 2); c.stroke();
        for (let i = 0; i < 6; i++) { c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(i * Math.PI / 3) * r * 0.45, Math.sin(i * Math.PI / 3) * r * 0.45); c.stroke(); }
      } else if (s === 'battery') {
        const lev = (stores.battery || 0) / E.SOURCES.battery.most;
        c.fillStyle = '#333'; D.rr(c, x - r * 0.35, y - r * 0.7, r * 0.7, r * 1.3, 6); c.fill();
        c.fillStyle = '#E8B500'; c.fillRect(x - r * 0.12, y - r * 0.82, r * 0.24, r * 0.14);
        c.fillStyle = lev > 0.15 ? '#66C792' : '#BE3329'; c.fillRect(x - r * 0.25, y + r * 0.5 - r * 1.1 * lev, r * 0.5, r * 1.1 * lev);
      }
      c.restore();
    }
    function drawChanger(c, x, y, u, P) {
      const r = u * 0.4;
      c.save();
      if (ch.changer === 'generator') {
        c.fillStyle = '#6E7B88'; D.rr(c, x - r * 0.6, y - r * 0.55, r * 1.2, r * 1.1, 10); c.fill();
        c.translate(x, y); c.rotate(f.ok ? st.wheel : 0); c.strokeStyle = '#E8B500'; c.lineWidth = 3;
        for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(i * Math.PI / 2) * r * 0.4, Math.sin(i * Math.PI / 2) * r * 0.4); c.stroke(); }
      } else if (ch.changer === 'panel') {
        c.fillStyle = '#23407A'; c.beginPath(); c.moveTo(x - r * 0.8, y + r * 0.4); c.lineTo(x - r * 0.4, y - r * 0.5); c.lineTo(x + r * 0.8, y - r * 0.5); c.lineTo(x + r * 0.4, y + r * 0.4); c.closePath(); c.fill();
        c.strokeStyle = '#8FB3F0'; c.lineWidth = 1; for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(x - r * 0.8 + i * r * 0.4, y + r * 0.4); c.lineTo(x - r * 0.4 + i * r * 0.4, y - r * 0.5); c.stroke(); }
      } else {
        c.strokeStyle = FORM_COLOR.electrical; c.lineWidth = 5; c.beginPath(); c.moveTo(x - r * 0.7, y); c.bezierCurveTo(x - r * 0.2, y - r * 0.6, x + r * 0.2, y + r * 0.6, x + r * 0.7, y); c.stroke();
      }
      c.restore();
    }
    function drawUser(c, x, y, u, P) {
      const r = u * 0.42, light = f.outs.light || 0, U = ch.user;
      c.save();
      if (U === 'bulb' || U === 'led' || U === 'cfl') {
        const k = Math.min(1, light / 30);
        if (k > 0.01) { const g = c.createRadialGradient(x, y - r * 0.2, 2, x, y - r * 0.2, r * 1.6); g.addColorStop(0, 'rgba(255,236,140,' + (0.9 * k) + ')'); g.addColorStop(1, 'rgba(255,236,140,0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y - r * 0.2, r * 1.6, 0, Math.PI * 2); c.fill(); }
        c.fillStyle = k > 0.01 ? '#FFF4B8' : (P.dark ? '#555' : '#EEE'); c.strokeStyle = '#888'; c.lineWidth = 2;
        if (U === 'bulb') { c.beginPath(); c.arc(x, y - r * 0.25, r * 0.5, 0, Math.PI * 2); c.fill(); c.stroke(); c.strokeStyle = k > 0.01 ? '#E4572E' : '#888'; c.beginPath(); c.moveTo(x - r * 0.15, y - r * 0.1); c.lineTo(x - r * 0.05, y - r * 0.4); c.lineTo(x + r * 0.05, y - r * 0.1); c.lineTo(x + r * 0.15, y - r * 0.4); c.stroke(); }
        else if (U === 'cfl') { c.lineWidth = 5; c.strokeStyle = k > 0.01 ? '#FFF4B8' : (P.dark ? '#777' : '#DDD'); for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse(x, y - r * 0.15 - i * r * 0.16, r * 0.3, r * 0.09, 0, 0, Math.PI * 2); c.stroke(); } }
        else { D.rr(c, x - r * 0.45, y - r * 0.75, r * 0.9, r * 0.7, r * 0.3); c.fill(); c.stroke(); for (let i = 0; i < 3; i++) { c.fillStyle = k > 0.01 ? '#FFD23F' : '#999'; c.beginPath(); c.arc(x - r * 0.25 + i * r * 0.25, y - r * 0.4, 3, 0, Math.PI * 2); c.fill(); } }
        c.fillStyle = '#9A9A9A'; c.fillRect(x - r * 0.22, y + r * 0.05, r * 0.44, r * 0.35);
      } else if (U === 'heater') {
        const T = E.tempOf(pot);
        c.fillStyle = '#2B2B2B'; D.rr(c, x - r * 0.7, y + r * 0.2, r * 1.4, r * 0.3, 6); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.4)'; c.strokeStyle = '#6E7B88'; c.lineWidth = 2; D.rr(c, x - r * 0.55, y - r * 0.7, r * 1.1, r * 0.9, 8); c.fill(); c.stroke();
        c.fillStyle = '#4C9BE0'; D.rr(c, x - r * 0.5, y - r * 0.45, r, r * 0.62, 6); c.fill();
        if (T > 40) { c.fillStyle = 'rgba(228,87,46,' + Math.min(0.5, (T - 40) / 140) + ')'; D.rr(c, x - r * 0.5, y - r * 0.45, r, r * 0.62, 6); c.fill(); }
        D.pill(c, x + r * 0.9, y - r * 0.8, num(T) + ' °C', null, { size: 12 });
      } else if (U === 'fan') {
        c.translate(x, y - r * 0.2); c.rotate(st.spin);
        c.fillStyle = '#5FB8F0'; for (let i = 0; i < 3; i++) { c.rotate(Math.PI * 2 / 3); c.beginPath(); c.ellipse(r * 0.3, 0, r * 0.32, r * 0.12, 0, 0, Math.PI * 2); c.fill(); }
        c.fillStyle = '#333'; c.beginPath(); c.arc(0, 0, r * 0.1, 0, Math.PI * 2); c.fill();
      } else if (U === 'speaker') {
        c.fillStyle = '#333'; D.rr(c, x - r * 0.5, y - r * 0.7, r * 0.8, r * 1.1, 8); c.fill();
        c.fillStyle = '#777'; c.beginPath(); c.arc(x - r * 0.1, y - r * 0.15, r * 0.28, 0, Math.PI * 2); c.fill();
        const k = Math.min(1, (f.outs.sound || 0) / 0.5);
        c.strokeStyle = 'rgba(31,157,99,' + k + ')'; c.lineWidth = 3;
        for (let i = 1; i <= 3; i++) { c.beginPath(); c.arc(x + r * 0.3, y - r * 0.15, r * 0.2 * i, -0.6, 0.6); c.stroke(); }
      }
      c.restore();
      if (U === 'fan' && !fanTurns(f)) D.pill(c, x, y + r * 1.4, t('fan.still'), null, { size: 11 });
    }

    function key(e) {
      const k = e.key.toLowerCase();
      const cyc = (list, cur, kind) => setPart(kind, list[(list.indexOf(cur) + (e.shiftKey ? list.length - 1 : 1)) % list.length]);
      if (k === 's') { cyc(SRC, ch.source, 'source'); e.preventDefault(); return; }
      if (k === 'c') { cyc(CHG, ch.changer, 'changer'); e.preventDefault(); return; }
      if (k === 'u') { cyc(USR, ch.user, 'user'); e.preventDefault(); return; }
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { setS(ch.s + 0.1); ctx.announce(t('ctl.strength') + ' ' + Math.round(ch.s * 100) + '%'); e.preventDefault(); return; }
      if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { setS(ch.s - 0.1); ctx.announce(t('ctl.strength') + ' ' + Math.round(ch.s * 100) + '%'); e.preventDefault(); return; }
      if (k === 'f') { snack(); e.preventDefault(); return; }
      if (k === ' ') { pause.set(!pause.paused()); e.preventDefault(); return; }
      if (k === '.') { pause.set(true); tick(0.5); e.preventDefault(); return; }
      if (k === 'd') { describe(); e.preventDefault(); }
    }
    function describe() {
      const sh = E.shares(f, ch.user);
      let text = t('desc.chain', { a: t('src.' + ch.source), b: t('chg.' + ch.changer), c: t('usr.' + ch.user) }) + ' ';
      if (!f.ok) text += reasonText();
      else {
        const forms = f.stages.map(x => t('form.' + x.form));
        text += t('desc.forms', { a: t('form.' + E.SOURCES[ch.source].inForm), b: forms[0], c: forms[1], d: Object.keys(f.outs).filter(k => f.outs[k] > 0).map(k => t('form.' + k)).join(', ') }) + ' ';
        text += t('desc.eff', { p: num(f.efficiency * 100), h: num(sh.heat * 100) });
      }
      side.said.textContent = text; ctx.announce(text); ctx.say(text);
      return text;
    }

    // ---------------------------------------------------------------------------------- the side panel
    const shelf = ctx.panel(t('panel.shelves'));
    shelf.appendChild(el('p', { class: 'ew-sub', text: t('shelf.source') }));
    side.source = ctx.seg(shelf, { label: t('shelf.source'), value: ch.source, items: SRC.map(id => ({ id, text: t('src.' + id) })), change: id => setPart('source', id) });
    shelf.appendChild(el('p', { class: 'ew-sub', text: t('shelf.changer') }));
    side.changer = ctx.seg(shelf, { label: t('shelf.changer'), value: ch.changer, items: CHG.map(id => ({ id, text: t('chg.' + id) })), change: id => setPart('changer', id) });
    shelf.appendChild(el('p', { class: 'ew-sub', text: t('shelf.user') }));
    side.user = ctx.seg(shelf, { label: t('shelf.user'), value: ch.user, items: USR.map(id => ({ id, text: t('usr.' + id) })), change: id => setPart('user', id) });
    shelf.querySelectorAll('.seg').forEach((g, i) => g.setAttribute('data-k', ['source', 'changer', 'user'][i]));
    const srcP = ctx.panel(t('panel.source'));
    side.s = ctx.slider(srcP, { label: t('ctl.strength'), min: 0, max: 100, step: 5, value: 60, format: v => v + ' %', change: v => setS(v / 100) });
    side.s.input.setAttribute('data-k', 'strength');
    side.cloudBox = el('div'); srcP.appendChild(side.cloudBox);
    side.clouds = ctx.slider(side.cloudBox, { label: t('ctl.clouds'), min: 0, max: 100, step: 5, value: 20, format: v => (v < 20 ? t('clouds.few') : v < 60 ? t('clouds.some') : t('clouds.lots')), change: v => setClouds(v / 100) });
    side.clouds.input.setAttribute('data-k', 'clouds');
    side.snack = ctx.button(srcP, t('ctl.snack'), () => snack(), 'btn-spark'); side.snack.setAttribute('data-k', 'snack');
    side.store = el('p', { class: 'readout-sm' }); srcP.appendChild(side.store);

    const outP = ctx.panel(t('panel.where'));
    side.out = el('div', { class: 'ew-reads' }); outP.appendChild(side.out);
    let showDots = true;
    const keyP = ctx.panel(t('panel.key'));
    ctx.check(keyP, t('show.dots'), true, v => { showDots = v; keyP.querySelector('.ew-key').hidden = !v; }).setAttribute('data-k', 'dots');
    keyP.appendChild(el('ul', { class: 'ew-key' }, E.FORMS.filter(x => x !== 'elastic').map(fm => el('li', {}, [el('span', { class: 'ew-swatch', style: 'background:' + FORM_COLOR[fm] }), t('key.' + fm)]))));
    keyP.appendChild(el('p', { class: 'readout-sm', text: t('keys.chains') }));
    const pause = timeControls(ctx, () => tick(0.5));
    const dp = ctx.panel(t('panel.describe'));
    const db = ctx.button(dp, t('ctl.describe'), () => describe()); db.setAttribute('data-k', 'describe');
    side.said = el('p', { class: 'ew-said' }); dp.appendChild(side.said);

    function refreshSide() {
      side.cloudBox.hidden = ch.source !== 'sun';
      side.snack.hidden = ch.source !== 'rider' && ch.source !== 'battery';
      side.snack.textContent = t(ch.source === 'battery' ? 'ctl.battery' : 'ctl.snack');
      side.store.hidden = side.snack.hidden;
    }
    refreshSide();
    const stage = ctx.stage({ label: t('bench.chains'), draw, key });
    const readTimer = setInterval(() => {
      const sh = E.shares(f, ch.user);
      const lines = [t('out.in', { W: num(f.input), form: t('form.' + E.SOURCES[ch.source].inForm) })];
      if (!f.ok) lines.push(reasonText());
      else {
        lines.push(t('out.job', { W: num(f.job), form: t('form.' + E.USERS[ch.user].job) }));
        lines.push(t('out.air', { W: num(sh.heat * f.input) }));
      }
      lines.push(t('out.eff', { p: num(f.efficiency * 100) }));
      lines.push(t('out.shares', { j: num(sh.job * 100), h: num(sh.heat * 100), o: num(sh.other * 100) }));
      side.out.replaceChildren(...lines.map(x => el('p', { class: 'ew-read', text: x })));
      if (stores[ch.source] != null) side.store.textContent = t(ch.source === 'rider' ? 'out.food' : 'out.charge', { p: num(100 * stores[ch.source] / E.SOURCES[ch.source].most) });
      stage.canvas.setAttribute('aria-label', t('bench.chains') + ' ' + t('desc.chain', { a: t('src.' + ch.source), b: t('chg.' + ch.changer), c: t('usr.' + ch.user) }) + ' ' + lines.join(' '));
    }, 400);

    return {
      stop() { stage.stop(); clearInterval(readTimer); },
      setPart, setS, setClouds, snack, pause, describe, st, stores,
      flow: () => current(),
      run(s) { tick(s); },
      debug: () => ({ ...ch, showDots, f: current(), stores: { ...stores }, fanRun: st.fanRun, time: st.time, potT: E.tempOf(pot), dots: dots.length, paused: pause.paused(), speed: pause.speed(), fanTurns: fanTurns(current()), said: side.said.textContent,
        cloudsShown: !side.cloudBox.hidden, snackShown: !side.snack.hidden }),
    };
  }

  // ================================================================================================ Stories
  const SCENES = ['toast', 'bike', 'calculator', 'campfire', 'windup'];
  const CARDS = ['light', 'chemical', 'electrical', 'motion', 'heat', 'sound', 'elastic'];
  function mountStory(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    let scene = 'toast', cards = [], geo = null, drag = null, time = 0, sceneLocked = false;
    const side = {};
    function setScene(id) {
      if (sceneLocked && id !== scene) { ctx.toast(t('say.locked')); if (side.scene) side.scene.set(scene); return; }
      scene = id; cards = []; if (side.scene) side.scene.set(id); refresh(); ctx.announce(t('scene.' + id + '.d'));
    }
    function add(form, at) {
      if (cards.length >= 5) { ctx.toast(t('why.full')); return; }
      if (at == null || at > cards.length) at = cards.length;
      cards.splice(at, 0, form); ctx.sfx('click'); refresh(); ctx.announce(t('say.added', { form: t('form.' + form), n: at + 1 }));
    }
    function removeAt(i) { if (i < 0 || i >= cards.length) return; const f = cards.splice(i, 1)[0]; refresh(); ctx.announce(t('say.removed', { form: t('form.' + f) })); }
    function sentences() {
      if (!cards.length) return t('story.empty');
      const S = E.STORIES[scene];
      const out = [];
      if (S.sun && cards[0] === 'light') out.push(t('story.sun'));
      out.push(t('story.first', { form: t('form.' + cards[0]), where: t('story.' + scene + '.' + cards[0]) }));
      for (let i = 1; i < cards.length; i++) out.push(t('story.then', { from: t('form.' + cards[i - 1]), to: t('form.' + cards[i]), where: t('story.' + scene + '.' + cards[i]) }));
      return out.join(' ');
    }
    function judge() { return E.judgeStory(scene, cards); }
    function verdict() {
      const j = judge();
      if (j.ok) return t('story.right');
      if (j.short) return t('story.short');
      return t('story.wrong', { n: j.wrongAt + 1, form: t('form.' + cards[j.wrongAt]) });
    }
    function refresh() {
      side.text.textContent = sentences();
      side.line.textContent = cards.length ? cards.map((c, i) => (i + 1) + '. ' + t('form.' + c)).join(' → ') : t('story.none');
    }

    function layout(w, h) {
      const goal = ctx.level ? document.querySelector('.stage .goal') : null;
      const top = goal ? goal.offsetTop + goal.offsetHeight + 8 : 8;
      const H = h - top;
      const per = w < 560 ? 4 : 7, rows = Math.ceil(CARDS.length / per);
      const cw = Math.min(110, (w - 24 - (per - 1) * 6) / per), chh = Math.max(36, Math.min(62, H * 0.13));
      const deckY = h - rows * (chh + 6) - 4, lineY = deckY - chh - Math.max(26, H * 0.07);
      const pic = { x: 12, y: top, w: w - 24, h: Math.max(60, lineY - top - 12) };
      const slotW = Math.min(cw * 1.15, (w - 24) / 5.4);
      const slots = []; for (let i = 0; i < 5; i++) slots.push({ x: (w - slotW * 5 - 4 * 8) / 2 + i * (slotW + 8), y: lineY, w: slotW, h: chh });
      const deck = CARDS.map((f, i) => { const r = Math.floor(i / per), k = i % per, n = Math.min(per, CARDS.length - r * per); return { f, x: (w - cw * n - 6 * (n - 1)) / 2 + k * (cw + 6), y: deckY + r * (chh + 6), w: cw, h: chh }; });
      return { w, h, top, pic, slots, deck, cw, chh };
    }
    function drawCard(c, x, y, w, h, form, P, ghost) {
      c.save(); c.globalAlpha = ghost ? 0.5 : 1;
      c.fillStyle = P.card; D.rr(c, x, y, w, h, 10); c.fill();
      c.fillStyle = FORM_COLOR[form]; D.rr(c, x, y, w, 8, 4); c.fill();
      c.strokeStyle = FORM_COLOR[form]; c.lineWidth = 2.5; D.rr(c, x, y, w, h, 10); c.stroke();
      D.text(c, t('card.' + form), x + w / 2, y + h / 2 + 4, { size: Math.max(10, Math.min(14, w / 6.5)), color: P.text, align: 'center' });
      c.restore();
    }
    function drawScene(c, r, P) {
      const { x, y, w, h } = r, cx = x + w / 2, cy = y + h / 2, s = Math.min(w / 4, h / 2.2);
      const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, P.dark ? '#24303C' : '#DCEFFC'); g.addColorStop(1, P.dark ? '#2B2A22' : '#FBF3DC');
      c.fillStyle = g; D.rr(c, x, y, w, h, 16); c.fill();
      const S = E.STORIES[scene];
      if (S.sun || scene === 'calculator') { c.fillStyle = '#FFD23F'; c.beginPath(); c.arc(x + w - s * 0.7, y + s * 0.6, s * 0.35, 0, Math.PI * 2); c.fill(); if (S.sun) D.pill(c, x + w - s * 0.7, y + s * 1.15, t('scene.sun'), '#E8B500', { size: 11 }); }
      c.save();
      if (scene === 'toast') {
        c.fillStyle = '#C9CED6'; D.rr(c, cx - s * 0.8, cy - s * 0.2, s * 1.6, s * 0.9, 16); c.fill();
        c.fillStyle = '#D9A45B'; D.rr(c, cx - s * 0.5, cy - s * 0.55 - Math.abs(Math.sin(time)) * 4, s * 0.4, s * 0.5, 6); c.fill(); D.rr(c, cx + s * 0.1, cy - s * 0.55, s * 0.4, s * 0.5, 6); c.fill();
        c.fillStyle = '#FF6A3D'; c.fillRect(cx - s * 0.55, cy - s * 0.15, s * 1.1, 4);
        c.strokeStyle = '#333'; c.lineWidth = 3; c.beginPath(); c.moveTo(cx + s * 0.8, cy + s * 0.4); c.bezierCurveTo(cx + s * 1.2, cy + s * 0.4, cx + s * 1.1, cy + s * 0.8, cx + s * 1.5, cy + s * 0.8); c.stroke();
      } else if (scene === 'bike') {
        c.strokeStyle = P.text; c.lineWidth = 3;
        [-1, 1].forEach(k => { c.beginPath(); c.arc(cx + k * s * 0.6, cy + s * 0.35, s * 0.35, 0, Math.PI * 2); c.stroke(); });
        c.beginPath(); c.moveTo(cx - s * 0.6, cy + s * 0.35); c.lineTo(cx, cy + s * 0.35); c.lineTo(cx + s * 0.6, cy + s * 0.35); c.lineTo(cx + s * 0.3, cy - s * 0.1); c.lineTo(cx - s * 0.2, cy - s * 0.1); c.closePath(); c.stroke();
        c.beginPath(); c.arc(cx - s * 0.1, cy - s * 0.75, s * 0.14, 0, Math.PI * 2); c.stroke();
        c.fillStyle = '#E36F5A'; c.beginPath(); c.arc(cx - s * 1.3, cy + s * 0.3, s * 0.2, 0, Math.PI * 2); c.fill();
      } else if (scene === 'calculator') {
        c.fillStyle = '#3A3F47'; D.rr(c, cx - s * 0.45, cy - s * 0.7, s * 0.9, s * 1.4, 10); c.fill();
        c.fillStyle = '#23407A'; c.fillRect(cx - s * 0.35, cy - s * 0.62, s * 0.7, s * 0.14);
        c.fillStyle = '#BFD8B8'; c.fillRect(cx - s * 0.35, cy - s * 0.4, s * 0.7, s * 0.25);
        D.text(c, '42', cx + s * 0.28, cy - s * 0.27, { size: Math.max(10, s * 0.18), color: '#222', align: 'right' });
        for (let i = 0; i < 9; i++) { c.fillStyle = '#777'; c.fillRect(cx - s * 0.33 + (i % 3) * s * 0.24, cy - s * 0.05 + Math.floor(i / 3) * s * 0.22, s * 0.18, s * 0.15); }
      } else if (scene === 'campfire') {
        c.fillStyle = '#6B4A2B'; c.save(); c.translate(cx, cy + s * 0.55); c.rotate(0.3); c.fillRect(-s * 0.6, -6, s * 1.2, 12); c.rotate(-0.6); c.fillRect(-s * 0.6, -6, s * 1.2, 12); c.restore();
        const fl = 1 + Math.sin(time * 6) * 0.06;
        c.fillStyle = '#FF7A1A'; c.beginPath(); c.moveTo(cx - s * 0.35, cy + s * 0.5); c.quadraticCurveTo(cx, cy - s * 0.8 * fl, cx + s * 0.35, cy + s * 0.5); c.fill();
        c.fillStyle = '#FFD23F'; c.beginPath(); c.moveTo(cx - s * 0.18, cy + s * 0.5); c.quadraticCurveTo(cx, cy - s * 0.3 * fl, cx + s * 0.18, cy + s * 0.5); c.fill();
        c.fillStyle = '#2E7D4F'; c.beginPath(); c.moveTo(cx - s * 1.5, cy + s * 0.6); c.lineTo(cx - s * 1.2, cy - s * 0.4); c.lineTo(cx - s * 0.9, cy + s * 0.6); c.fill();
      } else if (scene === 'windup') {
        c.fillStyle = '#5FB8F0'; D.rr(c, cx - s * 0.5, cy - s * 0.3, s * 1.0, s * 0.7, 14); c.fill();
        c.fillStyle = '#333'; [-1, 1].forEach(k => { c.beginPath(); c.arc(cx + k * s * 0.3, cy + s * 0.45, s * 0.12, 0, Math.PI * 2); c.fill(); });
        c.save(); c.translate(cx - s * 0.6, cy); c.rotate(time * (ctx.reduce ? 0.3 : 2)); c.strokeStyle = '#C99A00'; c.lineWidth = 4; c.beginPath(); c.moveTo(-s * 0.15, 0); c.lineTo(s * 0.15, 0); c.stroke(); c.restore();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(cx + s * 0.25, cy - s * 0.1, s * 0.08, 0, Math.PI * 2); c.fill();
      }
      c.restore();
      D.text(c, t('scene.' + scene), x + 12, y + 16, { size: 14, color: P.text });
    }
    function draw(c, w, h, dt) {
      const P = colors();
      time += dt || 0;
      geo = layout(w, h);
      c.fillStyle = P.bg; c.fillRect(0, 0, w, h);
      drawScene(c, geo.pic, P);
      // the line: slots with arrows between them
      geo.slots.forEach((s, i) => {
        c.save(); c.setLineDash([5, 4]); c.strokeStyle = P.line; c.lineWidth = 2; D.rr(c, s.x, s.y, s.w, s.h, 10); c.stroke(); c.restore();
        if (cards[i] && !(drag && drag.from === 'line' && drag.i === i)) drawCard(c, s.x, s.y, s.w, s.h, cards[i], P);
        if (i < 4 && cards[i + 1]) D.text(c, '→', s.x + s.w + 4, s.y + s.h / 2, { size: 14, color: P.muted, align: 'center' });
      });
      D.text(c, t('line.label'), geo.slots[0].x, geo.slots[0].y - 10, { size: 12, color: P.muted });
      geo.deck.forEach(d => drawCard(c, d.x, d.y, d.w, d.h, d.f, P));
      if (drag) drawCard(c, drag.x - geo.cw / 2, drag.y - geo.chh / 2, geo.slots[0].w, geo.chh, drag.form, P, true);
    }
    const inR = (x, y, r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    function down(x, y) {
      if (!geo) return;
      const d = geo.deck.find(r => inR(x, y, r));
      if (d) { drag = { from: 'deck', form: d.f, x, y }; return; }
      const i = geo.slots.findIndex(r => inR(x, y, r));
      if (i >= 0 && cards[i]) drag = { from: 'line', i, form: cards[i], x, y };
    }
    function moveP(x, y) { if (drag) { drag.x = x; drag.y = y; } }
    function up(x, y) {
      if (!drag) return;
      const d = drag; drag = null;
      const near = geo.slots.findIndex(r => x >= r.x - 6 && x <= r.x + r.w + 6 && y >= r.y - 20 && y <= r.y + r.h + 20);
      if (d.from === 'deck') { if (near >= 0) add(d.form, near); else if (Math.hypot(x - d.x, y - d.y) < 8) add(d.form); return; }
      // from the line: dropped elsewhere on the line moves it; off the line takes it away
      if (near >= 0) { const f = cards.splice(d.i, 1)[0]; cards.splice(Math.min(near, cards.length), 0, f); refresh(); ctx.announce(t('say.moved2', { form: t('form.' + f), n: Math.min(near, cards.length - 1) + 1 })); }
      else removeAt(d.i);
    }
    function key(e) {
      if (/^[1-7]$/.test(e.key)) { add(CARDS[+e.key - 1]); e.preventDefault(); return; }
      if (e.key === 'Backspace') { removeAt(cards.length - 1); e.preventDefault(); return; }
      if (e.key === 'Delete') { cards = []; refresh(); ctx.announce(t('say.cleared')); e.preventDefault(); return; }
      if (e.key === 'r' || e.key === 'R') { read(); e.preventDefault(); }
    }
    function read() { const s = sentences(); ctx.announce(s); ctx.say(s); return s; }

    const sp = ctx.panel(t('panel.scene'));
    side.scene = ctx.seg(sp, { label: t('panel.scene'), value: scene, items: SCENES.map(id => ({ id, text: t('scene.' + id) })), change: id => setScene(id) });
    sp.querySelector('.seg').setAttribute('data-k', 'scene');
    const cp = ctx.panel(t('panel.cards'));
    const grid = el('div', { class: 'ew-cards' });
    CARDS.forEach((fm, i) => grid.appendChild(el('button', { type: 'button', class: 'btn ew-card', 'data-k': 'card-' + fm, style: 'border-color:' + FORM_COLOR[fm], onclick: () => add(fm) }, [(i + 1) + ' ' + t('card.' + fm)])));
    cp.appendChild(grid);
    const row = el('div', { class: 'row' }); cp.appendChild(row);
    ctx.button(row, t('ctl.back'), () => removeAt(cards.length - 1)).setAttribute('data-k', 'back');
    ctx.button(row, t('ctl.clear'), () => { cards = []; refresh(); ctx.announce(t('say.cleared')); }).setAttribute('data-k', 'clear');
    cp.appendChild(el('p', { class: 'readout-sm', text: t('keys.story') }));
    const tp = ctx.panel(t('panel.story'));
    side.line = el('p', { class: 'ew-read', 'data-k': 'line' }); tp.appendChild(side.line);
    side.text = el('p', { class: 'ew-said', 'data-k': 'story' }); tp.appendChild(side.text);
    const rr = el('div', { class: 'row' }); tp.appendChild(rr);
    ctx.button(rr, t('ctl.read'), () => read()).setAttribute('data-k', 'read');
    if (!ctx.level) {
      side.v = el('p', { class: 'ew-read', 'data-k': 'verdict' });
      ctx.button(rr, t('ctl.isRight'), () => { const v = verdict(); side.v.textContent = v; ctx.announce(v); ctx.say(v); }).setAttribute('data-k', 'judge');
      tp.appendChild(side.v);
    }
    refresh();
    const stage = ctx.stage({ label: t('bench.story'), draw, down, move: moveP, up, key });
    return {
      stop() { stage.stop(); },
      setScene, add, removeAt, read, judge, verdict,
      lockScene(v) { sceneLocked = v; },
      cards: () => cards.slice(),
      debug: () => ({ scene, cards: cards.slice(), text: side.text.textContent, geo: geo && { slots: geo.slots, deck: geo.deck, pic: geo.pic } }),
    };
  }

  // ================================================================================================ Lab
  const LAB_MATS = ['metal', 'stone', 'wood', 'water', 'oil', 'ice'];
  function mountLab(ctx) {
    const t = ctx.t, el = ctx.el, D = ctx.draw;
    let mat = 'water', m = 0.25, obj = null, sys = null, time = 0, trace = [], runs = [], foam = false, showParts = true, mystery = null;
    const watch = { on: false, t: 0 };
    const st = { above: 0, fell: false, plateLocked: false, warmLine: null };
    const plate = { on: 'x', s: 0, budget: 0 };
    const side = {};
    function fresh(T0) {
      obj = E.makeObj('x', mystery || mat, m, T0 != null ? T0 : (mat === 'ice' ? -10 : E.ROOM));
      plate.budget = 0;
      sys = { objs: { x: obj }, plates: [plate], touches: [], air: {}, ledger: { plates: 0, room: 0 } };
      wrapAir();
      time = 0; trace = [[0, E.tempOf(obj)]];
      st.above = 0; st.fell = false;
    }
    function wrapAir() { const k = E.K_AIR[E.MATERIALS[obj.mat].kind === 'pot' ? 'pot' : 'block']; sys.air.x = foam ? k / E.FOAM : k; }
    function setMat(v) { if (mystery) return; mat = v; if (side.mat) side.mat.set(v); fresh(); refresh(); ctx.announce(t('say.lab', { what: t('mat.' + v), m: num(m, 2) })); }
    function setMass(v) { m = Math.round(v * 100) / 100; if (side.mass) side.mass.set(Math.round(m * 100)); fresh(); refresh(); }
    function setPower(W) { if (st.plateLocked) return; plate.s = Math.max(-1, Math.min(1, W / E.PLATE_W)); if (side.pw) side.pw.set(Math.round(plate.s * E.PLATE_W)); }
    function give(J) { if (st.plateLocked) return; plate.budget += J; ctx.announce(t('say.give', { J: big(J) })); }
    function setFoam(v) { foam = v; if (side.foam) side.foam.checked = v; wrapAir(); ctx.announce(t(v ? 'say.foamOn' : 'say.foamOff')); }
    function keep() {
      if (trace.length < 2) { ctx.toast(t('why.noRun')); return; }
      runs.push({ name: t(mystery ? 'mat.mystery' : 'mat.' + mat) + ' ' + num(m, 2) + ' kg' + (foam ? ' ' + t('run.foam') : ''), pts: trace.slice() });
      if (runs.length > 3) runs.shift();
      ctx.announce(t('say.kept')); refresh();
    }
    function tick(simDt) {
      let n = Math.ceil(simDt / 0.05); const h = simDt / Math.max(1, n);
      for (; n > 0; n--) {
        E.stepHeat(sys, h);
        time += h; if (watch.on) watch.t += h;
        const T = E.tempOf(obj);
        if (st.warmLine != null) { if (T > st.warmLine && !st.fell) st.above += h; else st.fell = true; }
        const last = trace[trace.length - 1];
        if (time - last[0] >= 0.5) { trace.push([time, T]); if (trace.length > 2000) trace.splice(1, 1); }
      }
    }
    const perDegree = () => obj.m * E.MATERIALS[obj.mat].c;

    function layout(w, h) {
      const goal = ctx.level ? document.querySelector('.stage .goal') : null;
      const top = goal ? goal.offsetTop + goal.offsetHeight + 8 : 8;
      const wide = w > h * 1.1;
      const left = wide ? { x: 0, y: top, w: w * 0.42, h: h - top } : { x: 0, y: top, w, h: (h - top) * 0.48 };
      const graph = wide ? { x: w * 0.42 + 40, y: top + 14, w: w * 0.58 - 56, h: h - top - 50 } : { x: 44, y: top + (h - top) * 0.48 + 14, w: w - 60, h: (h - top) * 0.52 - 46 };
      return { w, h, top, left, graph };
    }
    let geo = null;
    function draw(c, w, h, dt) {
      const P = colors();
      geo = layout(w, h);
      if (!pause.paused() && dt) tick(dt * SPEED[pause.speed()]);
      c.fillStyle = P.dark ? '#191A16' : '#FBF6EA'; c.fillRect(0, 0, w, h);
      const L = geo.left, u = Math.max(30, Math.min(L.w / 3.2, L.h / 3.2));
      const px = L.x + L.w * 0.38, pyTop = L.y + L.h - u * 0.55;
      // the plate
      c.fillStyle = '#2B2B2B'; D.rr(c, px - u, pyTop, u * 2, u * 0.4, 8); c.fill();
      const s = plate.budget > 0 ? 1 : plate.s;
      c.fillStyle = s > 0 ? 'rgba(255,90,40,' + (0.4 + s * 0.6) + ')' : s < 0 ? 'rgba(90,170,255,' + (0.4 - s * 0.6) + ')' : '#555'; D.rr(c, px - u + 8, pyTop - 3, u * 2 - 16, 7, 3); c.fill();
      // the object
      const M = E.MATERIALS[obj.mat], k = M.kind === 'pot' ? Math.cbrt(obj.m / M.rho / E.POT_V) : Math.cbrt(obj.m / M.rho / E.BLOCK_V);
      const ow = (M.kind === 'pot' ? u * 1.3 : u * 0.9) * Math.max(0.45, Math.min(1.7, k)), oh = (M.kind === 'pot' ? u * 1.05 : u * 0.82) * Math.max(0.45, Math.min(1.7, k));
      const box = { x: px, y: pyTop, w: Math.min(ow, L.w * 0.6), h: Math.min(oh, L.h * 0.55) };
      if (obj.mat === 'ice') {
        const melt = E.meltedOf(obj);
        if (melt > 0) { c.fillStyle = 'rgba(76,155,224,0.6)'; D.rr(c, px - box.w * 0.7, pyTop - box.h * 0.25 * melt, box.w * 1.4, box.h * 0.25 * melt, 6); c.fill(); }
        if (melt < 1) { const kk = Math.cbrt(1 - melt); drawObj(c, obj, { x: px, y: pyTop - 2, w: box.w * kk, h: box.h * kk }, P); }
      } else drawObj(c, obj, box, P, { mystery: !!mystery });
      if (foam) { c.save(); c.strokeStyle = '#F2E6A6'; c.lineWidth = 9; c.setLineDash([3, 3]); D.rr(c, px - box.w / 2 - 6, pyTop - box.h - 6, box.w + 12, box.h + 8, 10); c.stroke(); c.restore(); }
      // the readouts over it
      D.pill(c, px, pyTop - box.h - 22, num(E.tempOf(obj), 1) + ' °C', '#D9503F', { size: 15 });
      D.text(c, t('lab.added', { J: big(sys.ledger.plates) }), L.x + 12, L.y + 16, { size: 13, color: P.text });
      D.text(c, t('lab.clock', { s: num(time) }) + (watch.t || watch.on ? ' · ' + t('lab.watch', { s: num(watch.t, 1) }) : ''), L.x + 12, L.y + 34, { size: 12, color: P.muted });
      if (pause.paused()) D.pill(c, L.x + L.w - 50, L.y + 16, t('say.paused'), '#141414', { size: 12 });
      // particles: they jiggle faster as it warms
      if (showParts) {
        const r = Math.min(u * 0.75, L.w * 0.17), cx = L.x + L.w - r - 10, cy = L.y + L.h * 0.5;
        c.save(); c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fillStyle = P.card2; c.fill(); c.strokeStyle = P.line; c.lineWidth = 2; c.stroke(); c.clip();
        const T = E.tempOf(obj), amp = Math.sqrt(Math.max(1, T + 273) / 293) * (ctx.reduce ? 0.6 : 1), solid = M.kind === 'block' && !(obj.mat === 'ice' && E.meltedOf(obj) >= 1);
        const tt = performance.now() / 1000;
        for (let i = 0; i < 16; i++) {
          const gx = cx - r * 0.6 + (i % 4) * r * 0.4, gy = cy - r * 0.6 + Math.floor(i / 4) * r * 0.4;
          const sp = 6 * amp, j = solid ? r * 0.06 * amp : r * 0.22 * amp;
          const x = solid ? gx + Math.sin(tt * sp + i * 1.7) * j : cx + Math.sin(tt * 0.7 * amp + i * 2.1) * r * 0.62 + Math.sin(tt * sp + i) * j * 0.3;
          const y = solid ? gy + Math.cos(tt * sp * 1.1 + i * 2.3) * j : cy + Math.cos(tt * 0.6 * amp + i * 1.3) * r * 0.62 + Math.cos(tt * sp + i) * j * 0.3;
          D.sphere(c, x, y, r * 0.11, mystery ? '#9C9C9C' : M.color, { shadow: false });
        }
        c.restore();
        D.text(c, t('lab.parts'), cx, cy + r + 12, { size: 11, color: P.muted, align: 'center' });
      }
      drawGraph(c, P);
    }
    function drawGraph(c, P) {
      const G = geo.graph;
      const all = runs.map(r => r.pts).concat([trace]);
      let tMax = 60, yMin = 0, yMax = 100;
      all.forEach(pts => pts.forEach(([x, y]) => { tMax = Math.max(tMax, x); yMin = Math.min(yMin, y); yMax = Math.max(yMax, y); }));
      tMax = Math.ceil(tMax / 30) * 30; yMin = Math.floor(yMin / 20) * 20; yMax = Math.ceil((yMax + 5) / 20) * 20;
      const X = x => G.x + (x / tMax) * G.w, Y = y => G.y + G.h - ((y - yMin) / (yMax - yMin)) * G.h;
      c.fillStyle = P.card; c.fillRect(G.x, G.y, G.w, G.h);
      c.strokeStyle = P.line; c.lineWidth = 1;
      const ys = (yMax - yMin) / 20 > 8 ? 50 : 20;
      for (let y = Math.ceil(yMin / ys) * ys; y <= yMax; y += ys) { c.beginPath(); c.moveTo(G.x, Y(y)); c.lineTo(G.x + G.w, Y(y)); c.stroke(); D.text(c, num(y), G.x - 6, Y(y), { size: 10, color: P.muted, align: 'right', weight: 600 }); }
      const xs = tMax / 6;
      for (let x = 0; x <= tMax; x += xs) { c.beginPath(); c.moveTo(X(x), G.y); c.lineTo(X(x), G.y + G.h); c.stroke(); D.text(c, num(x), X(x), G.y + G.h + 10, { size: 10, color: P.muted, align: 'center', weight: 600 }); }
      D.text(c, t('graph.x'), G.x + G.w / 2, G.y + G.h + 26, { size: 11, color: P.muted, align: 'center' });
      D.text(c, t('graph.y'), G.x, G.y - 8, { size: 11, color: P.muted });
      const RUN = ['#9C9C9C', '#7B4FC9', '#1F9D63'];
      all.forEach((pts, i) => {
        if (pts.length < 2) return;
        const col = i === all.length - 1 ? '#D9503F' : RUN[i % 3];
        c.strokeStyle = col; c.lineWidth = i === all.length - 1 ? 3 : 2; c.beginPath();
        pts.forEach(([x, y], k) => (k ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y)))); c.stroke();
        const lp = pts[pts.length - 1];
        if (i < all.length - 1) D.text(c, runs[i].name, Math.min(X(lp[0]) + 4, G.x + G.w - 60), Y(lp[1]) - 8, { size: 10, color: col });
      });
    }
    function key(e) {
      const k = e.key;
      if (k === 'ArrowUp' || k === 'ArrowDown') { setPower(plate.s * E.PLATE_W + (k === 'ArrowUp' ? 250 : -250)); ctx.announce(t('lab.power', { W: num(plate.s * E.PLATE_W) })); e.preventDefault(); return; }
      if (k === 'g' || k === 'G') { give(e.shiftKey ? 10000 : 1000); e.preventDefault(); return; }
      if (k === 'k' || k === 'K') { keep(); e.preventDefault(); return; }
      if (k === 'w' || k === 'W') { watch.on = !watch.on; ctx.announce(t(watch.on ? 'say.watchOn' : 'say.watchOff')); e.preventDefault(); return; }
      if (k === 'f' || k === 'F') { setFoam(!foam); e.preventDefault(); return; }
      if (k === ' ') { pause.set(!pause.paused()); e.preventDefault(); return; }
      if (k === '.') { pause.set(true); tick(1); e.preventDefault(); return; }
      if (k === 'd' || k === 'D') { describe(); e.preventDefault(); }
    }
    function describe() {
      const text = t('desc.lab', { what: t(mystery ? 'mat.mystery' : 'mat.' + mat), m: num(m, 2), T: num(E.tempOf(obj), 1), J: big(sys.ledger.plates), air: big(sys.ledger.room), s: num(time) });
      side.said.textContent = text; ctx.announce(text); ctx.say(text); return text;
    }

    // side panel
    const op = ctx.panel(t('panel.object'));
    side.mat = ctx.seg(op, { label: t('panel.object'), value: mat, items: LAB_MATS.map(id => ({ id, text: t('mat.' + id) })), change: id => setMat(id) });
    op.querySelector('.seg').setAttribute('data-k', 'mat');
    side.mass = ctx.slider(op, { label: t('ctl.mass'), min: 10, max: 200, step: 5, value: 25, format: v => num(v / 100, 2) + ' kg', change: v => setMass(v / 100) });
    side.mass.input.setAttribute('data-k', 'mass');
    side.foam = ctx.check(op, t('ctl.foam'), false, v => setFoam(v)); side.foam.setAttribute('data-k', 'foam');
    ctx.check(op, t('show.parts'), true, v => { showParts = v; }).setAttribute('data-k', 'parts');
    const pp = ctx.panel(t('panel.plate'));
    side.plateBox = el('div', { class: 'ew-col' }); pp.appendChild(side.plateBox);
    side.pw = ctx.slider(side.plateBox, { label: t('ctl.power'), min: -1500, max: 1500, step: 50, value: 0, format: v => (v > 0 ? t('lab.heatW', { W: v }) : v < 0 ? t('lab.coolW', { W: -v }) : t('plate.off')), change: v => setPower(v) });
    side.pw.input.setAttribute('data-k', 'power');
    const gr = el('div', { class: 'row' }); side.plateBox.appendChild(gr);
    ctx.button(gr, t('ctl.off'), () => setPower(0)).setAttribute('data-k', 'off');
    ctx.button(gr, t('ctl.give1'), () => give(1000)).setAttribute('data-k', 'give1');
    ctx.button(gr, t('ctl.give10'), () => give(10000)).setAttribute('data-k', 'give10');
    side.plateNote = el('p', { class: 'readout-sm', text: t('note.plateLocked'), hidden: true }); pp.appendChild(side.plateNote);
    const rp = ctx.panel(t('panel.numbers'));
    side.nums = el('div', { class: 'ew-reads' }); rp.appendChild(side.nums);
    const gp = ctx.panel(t('panel.graph'));
    const gr2 = el('div', { class: 'row' }); gp.appendChild(gr2);
    ctx.button(gr2, t('ctl.keep'), () => keep()).setAttribute('data-k', 'keep');
    ctx.button(gr2, t('ctl.clearRuns'), () => { runs = []; refresh(); ctx.announce(t('say.runsCleared')); }).setAttribute('data-k', 'clear-runs');
    ctx.button(gr2, t('ctl.newRun'), () => { fresh(E.tempOf(obj)); refresh(); ctx.announce(t('say.newRun')); }).setAttribute('data-k', 'new-run');
    side.runs = el('p', { class: 'readout-sm' }); gp.appendChild(side.runs);
    const wp = ctx.panel(t('panel.watch'));
    const wr = el('div', { class: 'row' }); wp.appendChild(wr);
    side.wbtn = ctx.button(wr, t('ctl.watchStart'), () => { watch.on = !watch.on; side.wbtn.textContent = t(watch.on ? 'ctl.watchStop' : 'ctl.watchStart'); ctx.announce(t(watch.on ? 'say.watchOn' : 'say.watchOff')); });
    side.wbtn.setAttribute('data-k', 'watch');
    ctx.button(wr, t('ctl.watchReset'), () => { watch.on = false; watch.t = 0; side.wbtn.textContent = t('ctl.watchStart'); }).setAttribute('data-k', 'watch-reset');
    wp.appendChild(el('p', { class: 'readout-sm', text: t('keys.lab') }));
    const pause = timeControls(ctx, () => tick(1));
    const dp = ctx.panel(t('panel.describe'));
    ctx.button(dp, t('ctl.describe'), () => describe()).setAttribute('data-k', 'describe');
    side.said = el('p', { class: 'ew-said' }); dp.appendChild(side.said);

    function refresh() {
      const T = E.tempOf(obj);
      const lines = [t('lab.T', { T: num(T, 1) }), t('lab.addedLine', { J: big(sys.ledger.plates) }), t('lab.airLine', { J: big(sys.ledger.room) })];
      if (mystery) lines.push(t('lab.mystery', { m: num(m, 2) }));
      else if (obj.mat === 'ice') lines.push(t('lab.ice', { m: num(m, 2), c: E.C_ICE, J: big(m * E.C_ICE), melt: big(m * E.L_MELT) }));
      else lines.push(t('lab.perDegree', { m: num(m, 2), c: E.MATERIALS[obj.mat].c, J: big(perDegree()) }));
      if (E.boiling(obj)) lines.push(t('lab.boiling'));
      side.nums.replaceChildren(...lines.map(x => el('p', { class: 'ew-read', text: x })));
      side.runs.textContent = runs.length ? t('runs.kept', { list: runs.map(r => r.name).join(', ') }) : t('runs.none');
      if (side.wbtn) side.wbtn.textContent = t(watch.on ? 'ctl.watchStop' : 'ctl.watchStart');
    }
    fresh(); refresh();
    const stage = ctx.stage({ label: t('bench.lab'), draw, key });
    const timer = setInterval(() => { refresh(); stage.canvas.setAttribute('aria-label', t('bench.lab') + ' ' + side.nums.textContent); }, 400);
    return {
      stop() { stage.stop(); clearInterval(timer); },
      setMat, setMass, setPower, give, setFoam, keep, pause, describe,
      run(s) { tick(s); refresh(); },
      set(o) { if (o.mystery !== undefined) { mystery = o.mystery; } if (o.mat) mat = o.mat; if (o.m) m = o.m; fresh(o.T); if (side.mat) side.mat.set(mat); if (side.mass) side.mass.set(Math.round(m * 100)); refresh(); },
      lockPlate(v) { st.plateLocked = v; side.plateBox.hidden = v; side.plateNote.hidden = !v; if (v) { plate.s = 0; plate.budget = 0; } },
      hideMat(v) { op.querySelector('.seg').hidden = v; side.mass.input.closest('.slider').hidden = v; },
      warmLine(v) { st.warmLine = v; st.above = 0; st.fell = false; },
      st, tempOf: () => E.tempOf(obj), ledger: () => sys.ledger,
      debug: () => ({ mat, m, mystery, T: E.tempOf(obj), added: sys.ledger.plates, air: sys.ledger.room, time, trace: trace.length, runs: runs.map(r => r.name), foam, showParts, watch: { ...watch }, plate: { ...plate },
        perDegree: perDegree(), melted: E.meltedOf(obj), paused: pause.paused(), speed: pause.speed(), above: st.above, fell: st.fell, numbers: side.nums.textContent, said: side.said.textContent }),
    };
  }

  // ================================================================================================ challenges
  const no = text => ({ ok: false, text });
  const seed = () => (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0;
  function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  /** Asks for a number in the side panel: the input. */
  function askNumber(ctx, label, unit) {
    const p = ctx.panel(label);
    const id = 'n-' + Math.random().toString(36).slice(2, 7);
    const inp = ctx.el('input', { id, class: 'ew-ans', type: 'text', inputmode: 'decimal', autocomplete: 'off', 'data-k': 'answer' });
    p.appendChild(ctx.el('label', { class: 'ew-field', for: id }, [ctx.el('span', { text: unit }), inp]));
    return inp;
  }
  const parseNum = s => { const v = String(s || '').replace(/[\s,]/g, '').replace('−', '-'); return /^-?\d+(\.\d+)?$/.test(v) ? +v : null; };

  const MIDDLE = { hot: 0, opts: null };
  const MYSTERY = { mat: null };
  const LEVELS = [
    { id: 'race', screen: 'warm',
      setup: (ctx, i) => {
        i.move('metal', 'plate0'); i.move('stone', 'plate1'); i.setLinked(true);
        i.pick = choices(ctx, ctx.t('ask.race'), [{ id: 'metal', text: ctx.t('obj.metal') }, { id: 'stone', text: ctx.t('obj.stone') }, { id: 'same', text: ctx.t('ask.same') }]);
        i.lock(true);
        const iv = setInterval(() => { if (i.st.raceTime > 0) { i.pick.lock(true); clearInterval(iv); } }, 200);
        const s0 = i.stop; i.stop = () => { clearInterval(iv); s0(); };
      },
      check: (ctx, i) => {
        const p = i.pick.get();
        if (!p) return no(ctx.t('check.predict'));
        if (i.st.raceTime < 20) return no(ctx.t('check.race', { s: num(i.st.raceTime) }));
        return p === 'stone' ? { ok: true, text: ctx.t('ok.race') } : no(ctx.t('check.raceWrong'));
      } },
    { id: 'boil', screen: 'warm',
      check: (ctx, i) => {
        if (i.st.boilRun >= 5) return { ok: true, text: ctx.t('ok.boil') };
        const T = i.tempOf('water');
        return no(T < 99.5 ? ctx.t('check.boilT', { T: num(T) }) : ctx.t('check.boilRun', { s: num(i.st.boilRun) }));
      } },
    { id: 'middle', screen: 'warm',
      goal: t => {
        const r = E.rng(seed());
        MIDDLE.hot = [150, 180, 210, 240][Math.floor(r() * 4)];
        const m = E.massOf('metal'), w = E.massOf('water');
        const fin = E.shareTemp(E.makeObj('a', 'metal', m, MIDDLE.hot), E.makeObj('b', 'water', w, E.ROOM));
        MIDDLE.right = Math.round(fin);
        MIDDLE.opts = shuffle([{ id: 'half', T: Math.round((MIDDLE.hot + E.ROOM) / 2) }, { id: 'right', T: MIDDLE.right }, { id: 'low', T: Math.round(E.ROOM + (fin - E.ROOM) / 4) }], r);
        return t('goal.middle', { T: MIDDLE.hot });
      },
      setup: (ctx, i) => {
        i.setTemp('metal', MIDDLE.hot);
        i.pick = choices(ctx, ctx.t('ask.middle'), MIDDLE.opts.map(o => ({ id: o.id, text: ctx.t('ask.about', { T: o.T }) })));
        const iv = setInterval(() => { if (i.where('metal').pot === 'water') { i.pick.lock(true); clearInterval(iv); } }, 200);
        const s0 = i.stop; i.stop = () => { clearInterval(iv); s0(); };
        i.middle = MIDDLE;
      },
      check: (ctx, i) => {
        const p = i.pick.get();
        if (!p) return no(ctx.t('check.predict'));
        if (i.where('metal').pot !== 'water') return no(ctx.t('check.inWater'));
        if (Math.abs(i.tempOf('metal') - i.tempOf('water')) > 1.5) return no(ctx.t('check.settle', { a: num(i.tempOf('metal')), b: num(i.tempOf('water')) }));
        return p === 'right' ? { ok: true, text: ctx.t('ok.middle', { T: num(i.tempOf('water')) }) } : no(ctx.t('check.middleWrong', { T: num(i.tempOf('water')) }));
      },
      hint: t => t('hint.middle') },
    { id: 'cool', screen: 'warm',
      setup: (ctx, i) => { i.setTemp('stone', 150); i.pause.set(true); },
      check: (ctx, i) => {
        const T = i.tempOf('stone'), s = i.time();
        if (T < 40 && s <= 60) return { ok: true, text: ctx.t('ok.cool', { s: num(s) }) };
        if (s > 60) return no(ctx.t('check.coolSlow'));
        return no(ctx.t('check.cool', { T: num(T), s: num(s) }));
      } },
    { id: 'sunlight', screen: 'chains',
      setup: (ctx, i) => { i.setPart('source', 'stream', true); i.setPart('changer', 'generator', true); i.setPart('user', 'fan', true); },
      check: (ctx, i) => {
        const d = i.debug();
        if (d.source !== 'sun') return no(ctx.t('check.sun'));
        if (!['bulb', 'cfl', 'led'].includes(d.user)) return no(ctx.t('check.bulb'));
        if (!d.f.ok) return no(ctx.t('check.sunChanger'));
        if ((d.f.outs.light || 0) < 0.5) return no(ctx.t('check.dim'));
        return { ok: true, text: ctx.t('ok.sunlight') };
      } },
    { id: 'fix', screen: 'chains',
      setup: (ctx, i) => { i.setPart('source', 'sun', true); i.setPart('changer', 'generator', true); i.setPart('user', 'bulb', true); },
      check: (ctx, i) => {
        const d = i.debug();
        if (d.user !== 'bulb') return no(ctx.t('check.keepBulb'));
        if (!d.f.ok) return no(ctx.t('check.fix'));
        if ((d.f.outs.light || 0) < 0.5) return no(ctx.t('check.dim'));
        return { ok: true, text: ctx.t('ok.fix') };
      } },
    { id: 'waste', screen: 'chains',
      setup: (ctx, i) => { i.setPart('source', 'stream', true); i.setPart('changer', 'generator', true); i.setPart('user', 'bulb', true); },
      check: (ctx, i) => {
        const d = i.debug();
        if (!['bulb', 'cfl', 'led'].includes(d.user)) return no(ctx.t('check.bulb'));
        if (!d.f.ok || d.f.input <= 0) return no(ctx.t('check.fix'));
        if (d.f.efficiency < 0.3) return no(ctx.t('check.waste', { p: num(d.f.efficiency * 100) }));
        return { ok: true, text: ctx.t('ok.waste', { p: num(d.f.efficiency * 100) }) };
      } },
    { id: 'rider', screen: 'chains',
      setup: (ctx, i) => { i.setPart('source', 'rider', true); i.setPart('changer', 'generator', true); i.setPart('user', 'fan', true); i.setS(0.3); },
      check: (ctx, i) => {
        const d = i.debug();
        if (d.source !== 'rider' || d.user !== 'fan' || d.changer !== 'generator') return no(ctx.t('check.riderChain'));
        if (d.fanRun >= 30) return { ok: true, text: ctx.t('ok.rider') };
        return no(ctx.t(d.stores.rider <= 0 ? 'check.hungry' : 'check.rider', { s: num(d.fanRun) }));
      } },
    { id: 'toast', screen: 'story',
      setup: (ctx, i) => { i.setScene('toast'); i.lockScene(true); },
      check: (ctx, i) => storyCheck(ctx, i) },
    { id: 'bike', screen: 'story',
      setup: (ctx, i) => { i.setScene('bike'); i.lockScene(true); },
      check: (ctx, i) => storyCheck(ctx, i) },
    { id: 'samemass', screen: 'lab',
      setup: (ctx, i) => { i.set({ mat: 'water', m: 0.25 }); i.pick = choices(ctx, ctx.t('ask.samemass'), [{ id: 'water', text: ctx.t('mat.water') }, { id: 'oil', text: ctx.t('mat.oil') }, { id: 'same', text: ctx.t('ask.sameJ') }]); },
      check: (ctx, i) => {
        const p = i.pick.get();
        if (!p) return no(ctx.t('check.predict'));
        return p === 'water' ? { ok: true, text: ctx.t('ok.samemass') } : no(ctx.t('check.samemass'));
      } },
    { id: 'joules', screen: 'lab',
      setup: (ctx, i) => { i.set({ mat: 'water', m: 1, T: 20 }); i.ans = askNumber(ctx, ctx.t('ask.joules'), ctx.t('ask.joulesUnit')); },
      check: (ctx, i) => {
        const v = parseNum(i.ans.value);
        if (v == null) return no(ctx.t('check.number'));
        if (Math.abs(v - 41800) <= 41800 * 0.05) return { ok: true, text: ctx.t('ok.joules') };
        return no(ctx.t(v < 41800 ? 'check.joulesLow' : 'check.joulesHigh'));
      } },
    { id: 'mystery', screen: 'lab',
      goal: t => { const r = E.rng(seed()); MYSTERY.mat = ['metal', 'stone', 'wood'][Math.floor(r() * 3)]; return t('goal.mystery'); },
      setup: (ctx, i) => {
        i.set({ mystery: MYSTERY.mat, mat: MYSTERY.mat, m: 0.5 }); i.hideMat(true);
        i.secret = MYSTERY.mat;
        i.pick = choices(ctx, ctx.t('ask.mystery'), ['metal', 'stone', 'wood'].map(id => ({ id, text: ctx.t('mat.' + id) + ' (' + E.MATERIALS[id].c + ')' })));
      },
      check: (ctx, i) => {
        const p = i.pick.get();
        if (!p) return no(ctx.t('check.predict'));
        if (i.ledger().plates < 500) return no(ctx.t('check.heatFirst'));
        return p === i.secret ? { ok: true, text: ctx.t('ok.mystery', { what: ctx.t('mat.' + p) }) } : no(ctx.t('check.mystery'));
      } },
    { id: 'keepwarm', screen: 'lab',
      setup: (ctx, i) => { i.set({ mat: 'water', m: 0.5, T: 70 }); i.lockPlate(true); i.warmLine(65); i.pause.set(true); },
      check: (ctx, i) => {
        const s = i.st;
        if (s.fell) return no(ctx.t('check.fell'));
        if (s.above >= 300) return { ok: true, text: ctx.t('ok.keepwarm') };
        return no(ctx.t('check.keepwarm', { s: num(s.above), T: num(i.tempOf(), 1) }));
      } },
  ];
  function storyCheck(ctx, i) {
    const j = i.judge(), c = i.cards();
    if (!c.length) return no(ctx.t('check.cards'));
    if (j.ok) return { ok: true, text: ctx.t('ok.story') };
    if (j.short) return no(ctx.t('story.short'));
    return no(ctx.t('story.wrong', { n: j.wrongAt + 1, form: ctx.t('form.' + c[j.wrongAt]) }));
  }

  Lab.app({
    id: 'energy-workshop',
    title: (() => { const l = (typeof BRB !== 'undefined' && BRB.user && BRB.user.lang) || 'en'; return (I18N[l] || I18N[l.split('-')[0]] || {}).title || I18N.en.title; })(),
    strings: I18N,
    about: ABOUT,
    hero,
    screens: [
      { id: 'warm', icon: '🔥', mount: mountWarm },
      { id: 'chains', icon: '🔗', mount: mountChains },
      { id: 'story', icon: '📖', mount: mountStory },
      { id: 'lab', icon: '🌡️', mount: mountLab },
    ],
    levels: LEVELS,
  });
})();
