// The Lab kit's shell (labkit/core; docs/plans/science-and-math-lab.md section 2a): one home, one way through screens and
// challenges, for every Science and Math Lab activity. An activity calls Lab.app({...}) with its screens and levels; the
// shell gives it the home page (its hero art, the screens, Challenges, and About: Topics, Sample learning goals),
// screen tabs, the challenge flow (goal card, Check, Hint, stars, saved progress), read aloud and drawing helpers.
//
// Lessons: BRB.params.chapter is a screen id or "challenge" (with level = its number); lock = 1 keeps the student there.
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
   * time), down(x, y, e), move(x, y, e), up(x, y, e), key(e), label }. -> { canvas, redraw(), size: { w, h }, stop() }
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

    // the frame
    var root = el('div', { class: 'lab' });
    var title = el('h1', { class: 'lab-title', text: def.title });
    var back = el('button', { class: 'btn btn-ghost btn-icon', 'aria-label': t('lab.home'), onclick: function () { go('home'); } }, [icon('home')]);
    var tabs = el('div', { class: 'seg', role: 'group', 'aria-label': t('lab.screens') });
    var speaker = el('button', { class: 'btn btn-ghost btn-icon', 'aria-pressed': String(readAloud), 'aria-label': t('lab.readAloud'), onclick: function () {
      readAloud = !readAloud; store.set('lab.read', readAloud); speaker.setAttribute('aria-pressed', String(readAloud)); speaker.replaceChildren(icon(readAloud ? 'sound' : 'mute'));
      if (!readAloud && SDK && SDK.stopSpeaking) SDK.stopSpeaking();
    } }, [icon(readAloud ? 'sound' : 'mute')]);
    var top = el('header', { class: 'lab-top' }, [back, title, tabs, speaker]);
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
      current = null; body.replaceChildren(); tabs.replaceChildren(); tabs.hidden = true;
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
      var misses = 0, hinted = false;
      var goalText = typeof l.goal === 'function' ? l.goal(t) : t('goal.' + l.id);
      var fb = el('div', { class: 'feedback', role: 'status', hidden: true });
      var goal = el('div', { class: 'goal' }, [
        el('p', {}, [el('span', { class: 'tag', text: t('lab.goal') }), goalText]),
        el('button', { class: 'btn btn-ghost btn-icon', type: 'button', 'aria-label': t('lab.readGoal'), onclick: function () { say(goalText); } }, [icon('sound')]),
      ]);
      work.querySelector('.stage').appendChild(goal);
      var actions = el('section', { class: 'panel' }, [el('h3', { text: t('lab.goal') }), el('p', { style: 'margin:0', text: goalText }), fb]);
      var row = el('div', { class: 'row' });
      ctx.button(row, t('lab.check'), function () {
        var r = l.check(ctx, inst);
        fb.hidden = false;
        if (r && r.ok) {
          fb.className = 'feedback ok'; fb.textContent = r.text || t('lab.right'); sfx('win');
          var got = misses === 0 && !hinted ? 3 : misses <= 2 ? 2 : 1;
          stars[l.id] = Math.max(stars[l.id] || 0, got); store.set('lab.stars', stars);
          report();
          finish(i, got, r.text);
        } else {
          misses++; fb.className = 'feedback no'; fb.textContent = (r && r.text) || t('lab.notYet'); sfx('hit');
          say(fb.textContent);
        }
      }, 'btn-go');
      ctx.button(row, t('lab.hint'), function () {
        hinted = true; fb.hidden = false; fb.className = 'feedback hint';
        fb.textContent = typeof l.hint === 'function' ? l.hint(t, ctx, inst) : t('hint.' + l.id); say(fb.textContent);
      });
      actions.appendChild(row);
      ctx.side.appendChild(actions);
      var inst = screen.mount(ctx) || {};
      current = inst;
      if (l.setup) l.setup(ctx, inst);
      say(goalText);
    }
    function report() {
      var done = def.levels.filter(function (l) { return stars[l.id]; }).length;
      var score = def.levels.reduce(function (n, l) { return n + (stars[l.id] || 0); }, 0);
      try { if (SDK && SDK.setProgress) SDK.setProgress({ done: Math.max(1, done), total: def.levels.length, score: score }); } catch (e) { /* older page */ }
      try { if (SDK && SDK.gameOver) SDK.gameOver({ won: true, score: score }); } catch (e) { /* older page */ }
    }
    function finish(i, got, text) {
      if (SDK && SDK.fx && !reduce) try { SDK.fx.confetti(); } catch (e) { /* fine */ }
      var next = i + 1 < def.levels.length;
      var card = el('div', { class: 'done', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'done-h' }, [el('div', { class: 'done-card' }, [
        el('h2', { id: 'done-h', text: t('lab.wellDone') }), starsEl(got), el('p', { text: text || t('lab.right') }),
        el('div', { class: 'row', style: 'justify-content:center' }, [
          next ? el('button', { class: 'btn btn-go', type: 'button', text: t('lab.next'), onclick: function () { go('level', i + 1); } }) : null,
          lock ? null : el('button', { class: 'btn', type: 'button', text: t('lab.allLevels'), onclick: function () { go('levels'); } }),
        ]),
      ])]);
      body.appendChild(card);
      var f = card.querySelector('button'); if (f) f.focus();
      say(t('lab.wellDone') + ' ' + (text || ''));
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
    var ch = String(P.chapter || '');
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

  // ------------------------------------------------------------------------------------------------ icons
  var ICONS = {
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
    sound: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 010 6M18.5 6.5a8 8 0 010 11"/>',
    mute: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/>',
    reset: '<path d="M4 12a8 8 0 108-8 8 8 0 00-6 2.7"/><path d="M4 4v5h5"/>',
    play: '<path d="M7 5l12 7-12 7z"/>',
    pause: '<path d="M8 5v14M16 5v14"/>',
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
    'lab.meta': 'Grades {grades} · about {minutes} minutes', 'lab.level': 'Level {n}', 'lab.stars': '{n} stars',
    'lab.goal': 'Your goal', 'lab.readGoal': 'Read the goal aloud', 'lab.check': 'Check', 'lab.hint': 'Hint', 'lab.right': 'That’s it!',
    'lab.notYet': 'Not yet. Look again and try once more.', 'lab.wellDone': 'Well done!', 'lab.next': 'Next level', 'lab.allLevels': 'All levels',
    'lab.reset': 'Reset',
  };
  return { app: app, draw: draw, stage: stage, el: el, icon: icon, store: store, sfx: sfx, WORDS: WORDS, FONT: FONT, reduce: reduce };
})();
