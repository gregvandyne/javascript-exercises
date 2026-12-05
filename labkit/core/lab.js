// The Lab kit's shell (labkit/core; docs/plans/science-and-math-lab.md section 2a): one home, one way through screens and
// challenges, for every Science and Math Lab activity. An activity calls Lab.app({...}) with its screens and levels; the
// shell gives it the home page (its hero art, the screens, Challenges, and About: Topics, Sample learning goals),
// screen tabs, the challenge flow (goal card, Check, Hint, stars, saved progress), read aloud and drawing helpers.
//
// Lessons: BRB.params.chapter is a screen id or "challenge" (with level = its number); lock = 1 keeps the student there;
// mode = guided or own picks the challenge help mode (Guided moves on by itself; On my own judges only on Check).
// Saved per player (BRB.storage): stars per level, and the last screen.
/* global BRB */
var Lab = (function () {
  'use strict';
  var SDK = typeof BRB !== 'undefined' ? BRB : null;
  var P = (SDK && SDK.params) || {};
  var reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ------------------------------------------------------------------------------------------------ small helpers
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function fill(s, vars) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return vars && vars[k] != null ? vars[k] : m; }); }
  var store = {
    get: function (k, d) { try { var v = SDK ? SDK.storage.get(k) : JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
    set: function (k, v) { try { if (SDK) SDK.storage.set(k, v); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* not saved */ } },
    // (sent at once: a passed challenge's stars are kept even when the player leaves straight away)
    flush: function () { try { if (SDK && SDK.storage && SDK.storage.flush) SDK.storage.flush(); } catch (e) { /* older page */ } },
  };
  var sfx = function (name) { try { if (SDK && SDK.sfx) SDK.sfx.play(name); } catch (e) { /* no sound */ } };

  // ------------------------------------------------------------------------------------------------ drawing
  var draw = {
    /** A rounded rectangle path. */
    rr: function (c, x, y, w, h, r) {
      r = Math.min(r, w / 2, h / 2);
      c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
      c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
    },
    /** Mixes a hex color toward white (t > 0) or black (t < 0). */
    shade: function (hex, t) {
      var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255, to = t < 0 ? 0 : 255, a = Math.abs(t);
      return 'rgb(' + Math.round(r + (to - r) * a) + ',' + Math.round(g + (to - g) * a) + ',' + Math.round(b + (to - b) * a) + ')';
    },
    /** A glossy, lit ball: a soft shadow under it, a body lit from the top left, a rim light and a highlight. */
    sphere: function (c, x, y, r, color, opt) {
      opt = opt || {};
      if (opt.shadow !== false) {
        c.save(); c.globalAlpha = 0.22; c.fillStyle = '#000';
        c.beginPath(); c.ellipse(x + r * 0.15, y + r * 0.95, r * 0.85, r * 0.28, 0, 0, Math.PI * 2); c.fill(); c.restore();
      }
      var g = c.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.08, x, y, r);
      g.addColorStop(0, draw.shade(color, 0.55)); g.addColorStop(0.35, color); g.addColorStop(1, draw.shade(color, -0.45));
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fillStyle = g; c.fill();
      var rim = c.createRadialGradient(x + r * 0.3, y + r * 0.35, r * 0.6, x, y, r * 1.02);
      rim.addColorStop(0, 'rgba(255,255,255,0)'); rim.addColorStop(1, 'rgba(255,255,255,0.18)');
      c.fillStyle = rim; c.fill();
      c.beginPath(); c.ellipse(x - r * 0.35, y - r * 0.42, r * 0.32, r * 0.2, -0.6, 0, Math.PI * 2);
      c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill();
      if (opt.ring) { c.beginPath(); c.arc(x, y, r + 4, 0, Math.PI * 2); c.lineWidth = 3; c.strokeStyle = opt.ring; c.stroke(); }
    },
    /** A rod between two points, shaded like a cylinder. */
    rod: function (c, x1, y1, x2, y2, w, color) {
      var dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
      var g = c.createLinearGradient(x1 + nx * w / 2, y1 + ny * w / 2, x1 - nx * w / 2, y1 - ny * w / 2);
      g.addColorStop(0, draw.shade(color, -0.35)); g.addColorStop(0.45, draw.shade(color, 0.45)); g.addColorStop(1, draw.shade(color, -0.4));
      c.save(); c.lineCap = 'round'; c.strokeStyle = g; c.lineWidth = w;
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.restore();
    },
    /** An arrow from (x1, y1) to (x2, y2) with a label. */
    arrow: function (c, x1, y1, x2, y2, color, width, label) {
      var dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy);
      if (l < 2) return;
      var ux = dx / l, uy = dy / l, head = Math.min(18, l * 0.5), w = width || 6;
      c.save(); c.strokeStyle = color; c.fillStyle = color; c.lineWidth = w; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2 - ux * head * 0.8, y2 - uy * head * 0.8); c.stroke();
      c.beginPath(); c.moveTo(x2, y2); c.lineTo(x2 - ux * head - uy * head * 0.6, y2 - uy * head + ux * head * 0.6);
      c.lineTo(x2 - ux * head + uy * head * 0.6, y2 - uy * head - ux * head * 0.6); c.closePath(); c.fill();
      if (label) draw.pill(c, x2 + uy * 0 + ux * 8, y2 + uy * 14, label, color);
      c.restore();
    },
    /** A small label on a rounded pill, centred at (x, y). */
    pill: function (c, x, y, text, color, opt) {
      opt = opt || {};
      c.save(); c.font = (opt.weight || 700) + ' ' + (opt.size || 13) + 'px ' + FONT;
      var w = c.measureText(text).width + 16, h = (opt.size || 13) + 10;
      draw.rr(c, x - w / 2, y - h / 2, w, h, h / 2);
      c.fillStyle = opt.bg || 'rgba(255,253,242,0.94)'; c.fill();
      if (color) { c.lineWidth = 2; c.strokeStyle = color; c.stroke(); }
      c.fillStyle = opt.ink || '#141414'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y + 0.5);
      c.restore();
      return w;
    },
    /** Text with the font of the shell. */
    text: function (c, s, x, y, opt) {
      opt = opt || {};
      c.save(); c.font = (opt.weight || 700) + ' ' + (opt.size || 14) + 'px ' + FONT;
      c.fillStyle = opt.color || '#141414'; c.textAlign = opt.align || 'left'; c.textBaseline = opt.base || 'middle';
      c.fillText(s, x, y); c.restore();
    },
  };
  var FONT = '"Bricolage Grotesque", ui-rounded, system-ui, sans-serif';

  /**
   * A canvas filling a box, crisp on every screen, redrawn every frame while it is on screen. opt: { draw(c, w, h, dt,
   * time), down(x, y, e), move(x, y, e), up(x, y, e), key(e), context(x, y, e) (a right-click), label }. -> { canvas, redraw(), size: { w, h }, stop() }
   */
  function stage(box, opt) {
    var cv = el('canvas', { tabindex: '0', role: 'application', 'aria-label': opt.label || '' });
    box.appendChild(cv);
    var c = cv.getContext('2d'), size = { w: 1, h: 1 }, live = true, last = 0, dpr = 1;
    function fit() {
      var r = box.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      size.w = Math.max(1, r.width); size.h = Math.max(1, r.height);
      cv.width = Math.round(size.w * dpr); cv.height = Math.round(size.h * dpr);
    }
    fit();
    var ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    if (ro) ro.observe(box); else window.addEventListener('resize', fit);
    function frame(now) {
      if (!live) return;
      var dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      opt.draw && opt.draw(c, size.w, size.h, dt, now / 1000);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    function at(e) { var r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
    var dragging = false;
    cv.addEventListener('pointerdown', function (e) { dragging = true; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } var p = at(e); opt.down && opt.down(p[0], p[1], e); });
    cv.addEventListener('pointermove', function (e) { var p = at(e); opt.move && opt.move(p[0], p[1], e, dragging); });
    var end = function (e) { if (!dragging) return; dragging = false; var p = at(e); opt.up && opt.up(p[0], p[1], e); };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    if (opt.key) cv.addEventListener('keydown', opt.key);
    // a right-click is the hold wheel's (opt.context), never the browser's menu
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); if (opt.context) { var p = at(e); opt.context(p[0], p[1], e); } });
    return { canvas: cv, size: size, stop: function () { live = false; if (ro) ro.disconnect(); } };
  }

  // ------------------------------------------------------------------------------------------------ the app
  /**
   * def: { id, title, strings: { en: {...} }, about: { topics, goals (string keys), grades, minutes }, hero(c, w, h, time),
   *        screens: [{ id, icon, mount(ctx) }], levels: [{ id, screen, goal, setup(ctx), check(ctx), hint }] }
   * A screen's mount(ctx) gets ctx = { t, say, sfx, toast, stage, side (the side panel), panel(title), slider(...),
   * seg(...), button(...), readout(...), level (in a challenge), store, draw, el } and returns { stop() } (optional).
   */
  function app(def) {
    var lang = (SDK && SDK.user && SDK.user.lang) || 'en';
    var S = def.strings[lang] || def.strings[lang.split('-')[0]] || {};
    var EN = def.strings.en;
    function t(k, vars) { return fill(S[k] != null ? S[k] : EN[k] != null ? EN[k] : WORDS[k] != null ? WORDS[k] : k, vars); }
    document.documentElement.lang = lang;
    var theme = SDK && SDK.theme;
    if (theme) document.documentElement.setAttribute('data-theme', theme);
    if (SDK && SDK.support && SDK.support.big) document.body.classList.add('big-text');

    var readAloud = store.get('lab.read', true);
    function say(text) {
      if (!readAloud || !SDK || !SDK.speak) return false;
      try { SDK.stopSpeaking && SDK.stopSpeaking(); return SDK.speak(text); } catch (e) { return false; }
    }
    var stars = store.get('lab.stars', {}) || {};
    // The optional timer (off unless the student turns it on): the time a challenge took and the best time, per player.
    // It never changes stars or progress (asked 5 Dec 2026).
    var timerOn = store.get('lab.timer', false) === true, best = store.get('lab.best', {}) || {};
    function clock(ms) { var s = Math.floor(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

    // the frame
    var root = el('div', { class: 'lab' });
    var title = el('h1', { class: 'lab-title', text: def.title });
    var back = el('button', { class: 'btn btn-ghost btn-icon', 'aria-label': t('lab.home'), onclick: function () { go('home'); } }, [icon('home')]);
    var tabs = el('div', { class: 'seg', role: 'group', 'aria-label': t('lab.screens') });
    var speaker = el('button', { class: 'btn btn-ghost btn-icon', 'aria-pressed': String(readAloud), 'aria-label': t('lab.readAloud'), onclick: function () {
      readAloud = !readAloud; store.set('lab.read', readAloud); speaker.setAttribute('aria-pressed', String(readAloud)); speaker.replaceChildren(icon(readAloud ? 'sound' : 'mute'));
      if (!readAloud && SDK && SDK.stopSpeaking) SDK.stopSpeaking();
    } }, [icon(readAloud ? 'sound' : 'mute')]);
    // Reset: the screen or challenge back to how it opened (the screen mounted afresh, a challenge's setup again)
    var resetBtn = el('button', { class: 'btn btn-ghost btn-icon', type: 'button', 'data-k': 'reset', 'aria-label': t('lab.reset'), title: t('lab.reset'), hidden: true, onclick: function () {
      if (view.name === 'screen' || view.name === 'level') { go(view.name, view.arg); toast(t('lab.resetDone')); }
    } }, [icon('reset')]);
    var top = el('header', { class: 'lab-top' }, [back, title, tabs, resetBtn, speaker]);
    var body = el('main', { class: 'lab-body' });
    var toastEl = el('div', { class: 'toast', role: 'status', hidden: true });
    var liveEl = el('div', { class: 'live', 'aria-live': 'polite' });
    root.append(top, body, toastEl, liveEl);
    document.body.appendChild(root);
    var toastTimer = 0;
    function toast(msg) {
      toastEl.textContent = msg; toastEl.hidden = false; liveEl.textContent = msg;
      clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.hidden = true; }, 2600);
    }
    var lock = P.lock === 1;
    var ch = String(P.chapter || '');
    var current = null;

    function ctxFor(screen, level, work) {
      var side = work.querySelector('.side');
      var ctx = {
        t: t, say: say, sfx: sfx, toast: toast, store: store, draw: draw, el: el, level: level || null, reduce: reduce,
        side: side,
        stage: function (opt) { return stage(work.querySelector('.stage'), opt); },
        panel: function (heading) { var p = el('section', { class: 'panel' }, heading ? [el('h3', { text: heading })] : []); side.appendChild(p); return p; },
        slider: function (into, o) {
          var id = 'sl-' + Math.random().toString(36).slice(2, 8), out = el('span', { class: 'readout-sm' });
          var input = el('input', { type: 'range', id: id, min: o.min, max: o.max, step: o.step || 1, value: o.value });
          function show() { out.textContent = o.format ? o.format(+input.value) : input.value; }
          input.addEventListener('input', function () { show(); o.change && o.change(+input.value); });
          show();
          var w = el('div', { class: 'slider' }, [el('label', { for: id }, [el('span', { text: o.label }), out]), input]);
          into.appendChild(w);
          return { input: input, set: function (v) { input.value = v; show(); }, get: function () { return +input.value; } };
        },
        seg: function (into, o) {
          var g = el('div', { class: 'seg', role: 'group', 'aria-label': o.label || '' });
          var bs = o.items.map(function (it) {
            var b = el('button', { type: 'button', 'aria-pressed': String(it.id === o.value), text: it.text, onclick: function () {
              bs.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); o.change && o.change(it.id);
            } });
            return b;
          });
          bs.forEach(function (b) { g.appendChild(b); });
          into.appendChild(g);
          return { set: function (id) { bs.forEach(function (b, i) { b.setAttribute('aria-pressed', String(o.items[i].id === id)); }); } };
        },
        button: function (into, text, onclick, cls) { var b = el('button', { type: 'button', class: 'btn ' + (cls || ''), text: text, onclick: onclick }); into.appendChild(b); return b; },
        check: function (into, text, value, change) {
          var id = 'ck-' + Math.random().toString(36).slice(2, 8);
          var i = el('input', { type: 'checkbox', id: id }); i.checked = !!value;
          i.addEventListener('change', function () { change(i.checked); });
          var w = el('label', { class: 'row', for: id, style: 'font-weight:700;min-height:40px' }, [i, el('span', { text: text })]);
          into.appendChild(w); return i;
        },
        announce: function (msg) { liveEl.textContent = msg; },
      };
      return ctx;
    }

    function workView() {
      return el('div', { class: 'work' }, [el('div', { class: 'stage' }), el('aside', { class: 'side' })]);
    }

    function clear() {
      if (current && current.stop) try { current.stop(); } catch (e) { /* gone */ }
      current = null; body.replaceChildren(); tabs.replaceChildren(); tabs.hidden = true; resetBtn.hidden = true;
      if (SDK && SDK.stopSpeaking) SDK.stopSpeaking();
    }

    // ---------------------------------------------------------------------------------------------- home
    function home() {
      clear(); back.hidden = true; title.textContent = def.title;
      var screen = el('div', { class: 'lab-screen' });
      var hero = el('div', { class: 'home-hero' });
      var heroCv = el('canvas', { 'aria-hidden': 'true' });
      hero.append(heroCv, el('div', { class: 'home-name' }, [el('h1', { text: def.title }), el('p', { text: t('lead') })]));
      var modes = el('div', { class: 'modes' });
      def.screens.forEach(function (s) {
        modes.appendChild(el('button', { class: 'mode mode-explore', type: 'button', 'data-screen': s.id, onclick: function () { go('screen', s.id); } }, [
          el('span', { class: 'ico', 'aria-hidden': 'true', text: s.icon }), el('b', { text: t('screen.' + s.id) }), el('span', { text: t('screen.' + s.id + '.d') }),
        ]));
      });
      if (def.levels && def.levels.length) {
        var got = def.levels.reduce(function (n, l) { return n + (stars[l.id] || 0); }, 0);
        modes.appendChild(el('button', { class: 'mode mode-challenge', type: 'button', 'data-screen': 'challenge', onclick: function () { go('levels'); } }, [
          el('span', { class: 'ico', 'aria-hidden': 'true', text: '⭐' }), el('b', { text: t('lab.challenges') }),
          el('span', { text: t('lab.starsOf', { n: got, of: def.levels.length * 3 }) }),
        ]));
      }
      var a = def.about;
      var about = el('section', { class: 'about', 'aria-labelledby': 'about-h' }, [
        el('h2', { id: 'about-h', text: t('lab.about') }),
        el('div', { class: 'about-cols' }, [
          el('div', {}, [el('h3', {}, [el('span', { 'aria-hidden': 'true', text: '🧭' }), t('lab.topics')]),
            el('ul', { class: 'chips' }, a.topics.map(function (x) { return el('li', { class: 'chip', text: t(x) }); }))]),
          el('div', {}, [el('h3', {}, [el('span', { 'aria-hidden': 'true', text: '🎯' }), t('lab.goals')]),
            el('ul', { class: 'goals' }, a.goals.map(function (x) { return el('li', { text: t(x) }); }))]),
        ]),
        el('p', { class: 'meta', text: t('lab.meta', { grades: a.grades, minutes: a.minutes }) }),
      ]);
      screen.append(el('div', { class: 'home' }, [hero, modes, about]));
      body.appendChild(screen);
      var hc = heroCv.getContext('2d'), live = true;
      function frame(now) {
        if (!live) return;
        var r = heroCv.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
        if (heroCv.width !== Math.round(r.width * d)) { heroCv.width = Math.round(r.width * d); heroCv.height = Math.round(r.height * d); }
        hc.setTransform(d, 0, 0, d, 0, 0);
        def.hero(hc, r.width, r.height, reduce ? 0 : now / 1000);
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
      current = { stop: function () { live = false; } };
      say(def.title + '. ' + t('lead'));
    }

    // ---------------------------------------------------------------------------------------------- a screen
    function showScreen(id) {
      clear(); back.hidden = lock;
      var s = def.screens.find(function (x) { return x.id === id; }) || def.screens[0];
      title.textContent = def.title;
      if (!lock && def.screens.length > 1) {
        tabs.hidden = false;
        def.screens.forEach(function (x) {
          tabs.appendChild(el('button', { type: 'button', 'aria-pressed': String(x.id === s.id), 'data-tab': x.id, onclick: function () { go('screen', x.id); } }, [
            el('span', { 'aria-hidden': 'true', text: x.icon + ' ' }), t('screen.' + x.id),
          ]));
        });
      }
      var work = workView();
      body.appendChild(work);
      store.set('lab.last', s.id);
      current = s.mount(ctxFor(s, null, work)) || null;
      resetBtn.hidden = false;
      say(t('screen.' + s.id + '.d'));
    }

    // ---------------------------------------------------------------------------------------------- challenges
    function levels() {
      clear(); back.hidden = lock; title.textContent = def.title + ' · ' + t('lab.challenges');
      var tiles = el('div', { class: 'tiles' });
      def.levels.forEach(function (l, i) {
        var n = stars[l.id] || 0;
        tiles.appendChild(el('button', { class: 'tile', type: 'button', 'data-level': String(i + 1), onclick: function () { go('level', i); } }, [
          el('span', { class: 'n', text: t('lab.level', { n: i + 1 }) }), el('b', { text: t('level.' + l.id) }), starsEl(n),
          timerOn && best[l.id] ? el('span', { class: 'n', 'data-best': l.id, text: t('lab.bestTime', { t: clock(best[l.id]) }) }) : null,
        ]));
      });
      body.appendChild(el('div', { class: 'lab-screen' }, [el('div', { class: 'levels' }, [el('h2', { text: t('lab.challenges') }), tiles])]));
      say(t('lab.challenges'));
    }
    function starsEl(n) {
      var s = el('span', { class: 'stars', 'aria-label': t('lab.stars', { n: n }) });
      for (var i = 0; i < 3; i++) s.appendChild(el('span', { class: i < n ? '' : 'off', text: '★' }));
      return s;
    }

    function level(i) {
      var l = def.levels[i];
      if (!l) return levels();
      clear(); back.hidden = lock; title.textContent = t('lab.level', { n: i + 1 }) + ' · ' + t('level.' + l.id);
      var work = workView();
      body.appendChild(work);
      var screen = def.screens.find(function (x) { return x.id === l.screen; });
      var ctx = ctxFor(screen, l, work);
      var misses = 0, hinted = false, passed = false;
      // The help modes every Oomba activity shares: Guided watches as you work and moves on by itself the moment the
      // goal is met, never counting a wrong try (at most 2 stars: it helped); On my own judges only on Check.
      var help = P.mode === 'guided' || P.mode === 'own' ? P.mode : store.get('lab.help', 'own');   // a lesson step's ?mode=guided|own
      var goalText = typeof l.goal === 'function' ? l.goal(t) : t('goal.' + l.id);
      var fb = el('div', { class: 'feedback', role: 'status', hidden: true });
      var goal = el('div', { class: 'goal' }, [
        el('p', {}, [el('span', { class: 'tag', text: t('lab.goal') }), goalText]),
        el('button', { class: 'btn btn-ghost btn-icon', type: 'button', 'aria-label': t('lab.readGoal'), onclick: function () { say(goalText); } }, [icon('sound')]),
      ]);
      work.querySelector('.stage').appendChild(goal);
      var actions = el('section', { class: 'panel' }, [el('h3', { text: t('lab.goal') }), el('p', { style: 'margin:0', text: goalText }), fb]);
      var row = el('div', { class: 'row' });
      function pass(r) {
        passed = true; clearInterval(watch);
        fb.hidden = false; fb.className = 'feedback ok'; fb.textContent = r.text || t('lab.right'); sfx('win');
        var got = help === 'guided' ? (hinted ? 1 : 2) : misses === 0 && !hinted ? 3 : misses <= 2 ? 2 : 1;
        stars[l.id] = Math.max(stars[l.id] || 0, got); store.set('lab.stars', stars); store.flush();
        report();
        var took = null;
        if (timerOn) { took = Date.now() - started; if (!best[l.id] || took < best[l.id]) { best[l.id] = took; store.set('lab.best', best); store.flush(); } }
        finish(i, got, r.text, took);
      }
      var started = Date.now();
      var timeEl = el('p', { class: 'readout-sm', 'data-k': 'timer-show', style: 'margin:4px 0 0', hidden: !timerOn });
      function tick() { if (!passed) timeEl.textContent = t('lab.time', { t: clock(Date.now() - started) }) + (best[l.id] ? ' · ' + t('lab.bestTime', { t: clock(best[l.id]) }) : ''); }
      tick();
      var timerBox = ctx.check(el('div'), t('lab.timer'), timerOn, function (on) {
        timerOn = on; store.set('lab.timer', on); timeEl.hidden = !on; if (on) { started = Date.now(); tick(); }
      });
      timerBox.dataset.k = 'timer';
      var helpSeg = el('div', { class: 'seg', role: 'group', 'aria-label': t('lab.help') });
      [['guided', t('lab.guided')], ['own', t('lab.own')]].forEach(function (m) {
        helpSeg.appendChild(el('button', { type: 'button', 'data-help': m[0], 'aria-pressed': String(help === m[0]), text: m[1], onclick: function () {
          help = m[0]; store.set('lab.help', help);
          helpSeg.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.help === help)); });
          checkBtn.hidden = help === 'guided'; helpNote.textContent = t(help === 'guided' ? 'lab.guidedNote' : 'lab.ownNote');
        } }));
      });
      var helpNote = el('p', { class: 'readout-sm', style: 'margin:4px 0 0', text: t(help === 'guided' ? 'lab.guidedNote' : 'lab.ownNote') });
      var checkBtn = ctx.button(row, t('lab.check'), function () {
        if (passed) return;
        var r = l.check(ctx, inst);
        fb.hidden = false;
        if (r && r.ok) {
          pass(r); return;
        } else {
          misses++; fb.className = 'feedback no'; fb.textContent = (r && r.text) || t('lab.notYet'); sfx('hit');
          say(fb.textContent);
        }
      }, 'btn-go');
      ctx.button(row, t('lab.hint'), function () {
        hinted = true; fb.hidden = false; fb.className = 'feedback hint';
        fb.textContent = typeof l.hint === 'function' ? l.hint(t, ctx, inst) : t('hint.' + l.id); say(fb.textContent);
      });
      checkBtn.hidden = help === 'guided';
      actions.appendChild(row);
      actions.appendChild(el('div', { class: 'help-mode', style: 'margin-top:10px' }, [helpSeg, helpNote, timerBox.parentElement, timeEl]));
      ctx.side.appendChild(actions);
      var inst = screen.mount(ctx) || {};
      if (l.setup) l.setup(ctx, inst);
      var watch = setInterval(function () {
        if (timerOn) tick();
        if (passed || help !== 'guided' || !root.isConnected) return;
        var r; try { r = l.check(ctx, inst); } catch (e) { r = null; }
        if (r && r.ok) pass(r);
      }, 500);
      var stopInst = inst.stop;
      current = Object.assign(inst, { stop: function () { clearInterval(watch); if (stopInst) stopInst.call(inst); } });
      resetBtn.hidden = false;
      say(goalText);
    }
    // The lesson step's progress (docs/sdk.md BRB.setProgress): the challenges passed, out of how many there are, the
    // score the number passed (never the stars: 3 stars on one of 8 is 1 of 8, not 3 of 8). The activity ends
    // (BRB.gameOver, the step done) only once every challenge is passed, or, for a step locked to one challenge
    // (?chapter=challenge&level=N&lock=1), once that one is: then it is 1 of 1.
    function report() {
      var one = lock && ch === 'challenge' && P.level ? def.levels[Math.max(0, Math.min(def.levels.length - 1, P.level - 1))] : null;
      var total = one ? 1 : def.levels.length;
      var passed = one ? (stars[one.id] ? 1 : 0) : def.levels.filter(function (l) { return stars[l.id]; }).length;
      if (!passed) return;
      try { if (SDK && SDK.setProgress) SDK.setProgress({ done: passed, total: total, score: passed }); } catch (e) { /* older page */ }
      if (passed >= total) try { if (SDK && SDK.gameOver) SDK.gameOver({ won: true, score: passed }); } catch (e) { /* older page */ }
    }
    function finish(i, got, text, took) {
      if (SDK && SDK.fx && !reduce) try { SDK.fx.confetti(); } catch (e) { /* fine */ }
      var next = i + 1 < def.levels.length && !(lock && P.level);   // (a step locked to one challenge has no next one)
      var card = el('div', { class: 'done', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'done-h' }, [el('div', { class: 'done-card' }, [
        el('h2', { id: 'done-h', text: t('lab.wellDone') }), starsEl(got), el('p', { text: text || t('lab.right') }),
        took != null ? el('p', { 'data-k': 'took', text: t('lab.time', { t: clock(took) }) + ' · ' + t('lab.bestTime', { t: clock(best[def.levels[i].id]) }) }) : null,
        el('div', { class: 'row', style: 'justify-content:center' }, [
          next ? el('button', { class: 'btn btn-go', type: 'button', text: t('lab.next'), onclick: function () { go('level', i + 1); } }) : null,
          lock ? null : el('button', { class: 'btn', type: 'button', text: t('lab.allLevels'), onclick: function () { go('levels'); } }),
        ]),
      ])]);
      body.appendChild(card);
      var f = card.querySelector('button'); if (f) f.focus();
      say(t('lab.wellDone') + ' ' + (text || '') + (took != null ? ' ' + t('lab.time', { t: clock(took) }) : ''));
    }

    // ---------------------------------------------------------------------------------------------- routing
    var view = { name: '', arg: null };
    function go(where, arg) {
      view = { name: where, arg: arg == null ? null : arg };
      if (where === 'home') return lock ? null : home();
      if (where === 'screen') return showScreen(arg);
      if (where === 'levels') return levels();
      if (where === 'level') return level(arg);
    }
    if (ch === 'challenge') { if (P.level) go('level', Math.max(0, Math.min(def.levels.length - 1, P.level - 1))); else go('levels'); }
    else if (ch && def.screens.some(function (s) { return s.id === ch; })) go('screen', ch);
    else go('home');
    if (SDK && SDK.ready) try { SDK.ready(); } catch (e) { /* older page */ }
    // the tests' view (window.__brbTest, which the SDK makes): where we are, the stars, the screen's own instance
    if (typeof window !== 'undefined') window.__brbTest = Object.assign(window.__brbTest || {}, {
      labState: function () { return { view: view.name, arg: view.arg, stars: stars, title: title.textContent }; },
      labInst: function () { return current; },
    });
    return { go: go, t: t };
  }

  // ------------------------------------------------------------------------------------------------ hold to edit
  /*
   * The Manipulatives' hold-to-edit wheel (public/js/manip-wheel.js; docs/decisions.md "Virtual math manipulatives: hold
   * to edit"), the same look and timing for Lab activities: hold a thing about 450 ms (a ring fills from 120 ms) and a
   * ring of 48 px dark icon buttons opens around the finger. Right-click and, from the keyboard, Enter, Shift+F10 or the
   * ContextMenu key open the same wheel. A fixed overlay on <body>; near an edge it moves inward up to 36 px, else it
   * opens as a half wheel away from the edge. It closes on a tap outside (that tap is used up), Esc, resizing or the
   * mouse wheel; the activity closes it after an action that is done. A copy, not an import: an activity is one
   * self-contained page (labkit/build.mjs).
   */
  var HOLD_MS = 450, RING_MS = 120, SLOP = 10, WB = 48, WM = 8;
  function clampN(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function wheelLayout(fx, fy, n, w, h) {
    if (n === 1) { var y1 = fy - 70; if (y1 - WB / 2 < WM) y1 = fy + 70; return { mode: 'single', pts: [{ x: clampN(fx, WM + WB / 2, w - WM - WB / 2), y: clampN(y1, WM + WB / 2, h - WM - WB / 2) }] }; }
    var R = n <= 4 ? 60 : n <= 5 ? 64 : 70, ext = R + WB / 2, i, pts = [];
    var sx = Math.max(0, WM + ext - fx) - Math.max(0, fx + ext - (w - WM)), sy = Math.max(0, WM + ext - fy) - Math.max(0, fy + ext - (h - WM));
    if (Math.hypot(sx, sy) <= 36) {
      for (i = 0; i < n; i++) { var a = -Math.PI / 2 + (i * 2 * Math.PI) / n; pts.push({ x: fx + sx + R * Math.cos(a), y: fy + sy + R * Math.sin(a) }); }
      return { mode: 'ring', pts: pts };
    }
    var dir = Math.atan2(Math.sign(sy), Math.sign(sx)), R2 = n > 5 ? 96 : 86, step = Math.PI / (n - 1);
    var cx = clampN(fx, WM + 4, w - WM - 4), cy = clampN(fy, WM + 4, h - WM - 4);
    for (i = 0; i < n; i++) { var b = dir - Math.PI / 2 + i * step; pts.push({ x: cx + R2 * Math.cos(b), y: cy + R2 * Math.sin(b) }); }
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    pts.forEach(function (p) { minX = Math.min(minX, p.x - WB / 2); maxX = Math.max(maxX, p.x + WB / 2); minY = Math.min(minY, p.y - WB / 2); maxY = Math.max(maxY, p.y + WB / 2); });
    var ox = Math.max(0, WM - minX) - Math.max(0, maxX - (w - WM)), oy = Math.max(0, WM - minY) - Math.max(0, maxY - (h - WM));
    return { mode: 'arc', pts: pts.map(function (p) { return { x: p.x + ox, y: p.y + oy }; }) };
  }
  var ring = null;
  function hideRing() { if (ring) ring.classList.remove('on'); }
  /** A hold at screen point (x, y): the ring shows after RING_MS, onHold runs after HOLD_MS. -> { cancel() } */
  function startHold(x, y, onHold) {
    var done = false;
    var t1 = setTimeout(function () {
      if (done) return;
      if (!ring || !ring.isConnected) {
        ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        ring.setAttribute('class', 'lab-press'); ring.setAttribute('viewBox', '0 0 64 64'); ring.setAttribute('aria-hidden', 'true');
        ring.innerHTML = '<circle cx="32" cy="32" r="28"/>';
        document.body.appendChild(ring);
      }
      ring.style.left = x + 'px'; ring.style.top = y + 'px'; ring.classList.remove('on'); void ring.getBoundingClientRect(); ring.classList.add('on');
    }, RING_MS);
    var t2 = setTimeout(function () {
      if (done) return; done = true; hideRing();
      try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) { /* no haptics */ }
      onHold();
    }, HOLD_MS);
    return { cancel: function () { done = true; clearTimeout(t1); clearTimeout(t2); hideRing(); } };
  }
  var W = null, swallow = 0;
  /**
   * Open the wheel at screen point (x, y). items: [{ k, label, icon, bad }] in ring order (the first at the top,
   * clockwise). onPick(k) runs on a button; focusBack: the element focus goes back to after a keyboard wheel.
   */
  function openWheel(o) {
    closeWheel(false);
    var vw = document.documentElement.clientWidth || window.innerWidth, vh = window.innerHeight;
    var L = wheelLayout(o.x, o.y, o.items.length, vw, vh);
    var box = el('div', { class: 'lab-wheel', role: 'menu', 'aria-label': o.label || '', 'data-mode': L.mode });
    var tip = el('div', { class: 'lab-wtip', 'aria-hidden': 'true', hidden: true });
    o.items.forEach(function (it, i) {
      var b = el('button', { type: 'button', role: 'menuitem', class: 'lab-wbtn' + (it.bad ? ' bad' : ''), 'data-wk': it.k, 'aria-label': it.label,
        style: 'left:' + Math.round(L.pts[i].x) + 'px;top:' + Math.round(L.pts[i].y) + 'px;animation-delay:' + (i * 18) + 'ms' }, [icon(it.icon || it.k)]);
      b.dataset.name = it.label;
      box.appendChild(b);
    });
    document.body.append(box, tip);
    W = { el: box, tip: tip, keyboard: !!o.keyboard, focusBack: o.focusBack, at: Date.now() };
    function show(b) {
      tip.textContent = b.dataset.name; tip.hidden = false;
      var r = b.getBoundingClientRect(), tw = tip.offsetWidth, ty = r.top - 6;
      tip.style.left = clampN(r.left + r.width / 2, tw / 2 + 6, vw - tw / 2 - 6) + 'px';
      if (ty - 30 < 4) ty = r.bottom + 34;
      tip.style.top = ty + 'px';
    }
    box.addEventListener('pointerover', function (e) { var b = e.target.closest('.lab-wbtn'); if (b) show(b); });
    box.addEventListener('pointerout', function (e) { if (e.target.closest('.lab-wbtn')) tip.hidden = true; });
    box.addEventListener('focusin', function (e) { var b = e.target.closest('.lab-wbtn'); if (b) show(b); });
    box.addEventListener('click', function (e) { var b = e.target.closest('.lab-wbtn'); if (b && W && W.el === box) o.onPick(b.dataset.wk); });
    box.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    box.addEventListener('keydown', function (e) {
      var btns = [].slice.call(box.querySelectorAll('.lab-wbtn')), i = btns.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeWheel(); return; }
      var next = e.key === 'ArrowRight' || e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey), prev = e.key === 'ArrowLeft' || e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey);
      if (next || prev) { e.preventDefault(); btns[((i < 0 ? 0 : i) + (next ? 1 : -1) + btns.length) % btns.length].focus({ preventScroll: true }); }
    });
    if (o.keyboard) { var f = box.querySelector('.lab-wbtn'); if (f) f.focus({ preventScroll: true }); }
    return box;
  }
  /** Close the wheel (focus goes back where it came from when it was opened from the keyboard). */
  function closeWheel(focus) {
    if (!W) return;
    var w = W; W = null;
    w.el.remove(); w.tip.remove();
    if (focus !== false && w.keyboard && w.focusBack) { var f = w.focusBack(); if (f) f.focus({ preventScroll: true }); }
  }
  if (typeof document !== 'undefined') {
    // a press outside the open wheel only closes it: the press and the click after it are used up
    document.addEventListener('pointerdown', function (e) {
      swallow = 0;
      if (!W || e.target.closest('.lab-wheel')) return;
      e.preventDefault(); e.stopPropagation(); closeWheel(false); swallow = Date.now();
    }, true);
    var eat = function (e) { if (swallow && Date.now() - swallow < 900) { e.stopPropagation(); if (e.type === 'click') { e.preventDefault(); swallow = 0; } } };
    document.addEventListener('pointerup', eat, true); document.addEventListener('click', eat, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && W) { e.preventDefault(); closeWheel(); } });
    window.addEventListener('resize', function () { closeWheel(false); });
    window.addEventListener('wheel', function () { if (W) closeWheel(false); }, { passive: true, capture: true });
  }
  var undoEl = null, undoTimer = 0;
  function hideUndo() { if (undoEl) undoEl.hidden = true; clearTimeout(undoTimer); }
  /** "<thing> deleted" with an Undo button, for 5 seconds. */
  function undoToast(msg, undoLabel, onUndo) {
    if (!undoEl || !undoEl.isConnected) { undoEl = el('div', { class: 'lab-undo', role: 'status' }); document.body.appendChild(undoEl); }
    var b = el('button', { type: 'button', class: 'lab-undobtn', text: undoLabel });
    undoEl.replaceChildren(el('span', { text: msg }), b);
    undoEl.hidden = false;
    clearTimeout(undoTimer); undoTimer = setTimeout(hideUndo, 5000);
    b.onclick = function () { hideUndo(); onUndo(); };
  }
  var wheel = { HOLD_MS: HOLD_MS, SLOP: SLOP, layout: wheelLayout, startHold: startHold, open: openWheel, close: closeWheel, isOpen: function () { return !!W; }, undo: undoToast, hideUndo: hideUndo };

  // ------------------------------------------------------------------------------------------------ icons
  var ICONS = {
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
    sound: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/>',
    mute: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/>',
    reset: '<path d="M4 12a8 8 0 108-8 8 8 0 00-6 2.7"/><path d="M4 4v5h5"/>',
    play: '<path d="M7 5l12 7-12 7z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    rotate: '<path d="M20 12a8 8 0 1 1-2.6-5.9L20 8.5"/><path d="M20 3.5v5h-5"/>',
    flip: '<path d="M12 3v18"/><path d="M8 7L3 12l5 5z"/><path d="M16 7l5 5-5 5z"/>',
    delete: '<path d="M3.5 6h17"/><path d="M9 6V4h6v2"/><path d="M18.5 6l-.9 13.2a2 2 0 0 1-2 1.8H8.4a2 2 0 0 1-2-1.8L5.5 6"/><path d="M10 10.5v6M14 10.5v6"/>',
    apart: '<circle cx="6" cy="12" r="3"/><circle cx="18" cy="12" r="3"/><path d="M10 9l1.5 3L10 15M14 9l-1.5 3L14 15"/>',
    cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
    box: '<path d="M3 8l9-4 9 4v9l-9 4-9-4z"/><path d="M3 8l9 4 9-4M12 12v9"/>',
  };
  function icon(name) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '2.2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = ICONS[name] || '';
    return s;
  }

  /** The shell's own words (an activity's strings add to these and may change them). */
  var WORDS = {
    'lab.home': 'Home', 'lab.screens': 'Screens', 'lab.readAloud': 'Read aloud', 'lab.challenges': 'Challenges',
    'lab.starsOf': '{n} of {of} stars', 'lab.about': 'About this activity', 'lab.topics': 'Topics', 'lab.goals': 'Sample learning goals',
    'lab.meta': 'Grades {grades} · about {minutes} minutes', 'lab.level': 'Challenge {n}', 'lab.stars': '{n} stars',
    'lab.goal': 'Your goal', 'lab.readGoal': 'Read the goal aloud', 'lab.check': 'Check', 'lab.hint': 'Hint', 'lab.right': 'That’s it!',
    'lab.notYet': 'Not yet. Look again and try once more.', 'lab.wellDone': 'Well done!', 'lab.next': 'Next challenge', 'lab.allLevels': 'All challenges',
    'lab.reset': 'Reset', 'lab.resetDone': 'Back to the start.',
    'lab.timer': 'Time me', 'lab.time': 'Time: {t}', 'lab.bestTime': 'Best: {t}',
    'lab.help': 'Help', 'lab.guided': 'Guided', 'lab.own': 'On my own',
    'lab.guidedNote': 'Guided: it moves on by itself as soon as you reach the goal.', 'lab.ownNote': 'On my own: press Check when you think you have it.',
  };
  return { app: app, draw: draw, stage: stage, el: el, icon: icon, wheel: wheel, store: store, sfx: sfx, WORDS: WORDS, FONT: FONT, reduce: reduce };
})();
