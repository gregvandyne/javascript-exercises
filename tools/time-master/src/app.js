(function () {
  'use strict';
  /* Time Master: the game. The core (TimeCore) makes and checks every problem; the art (TimeArt) draws every picture;
     this file is the screens. Every word comes from the I18N table; every spoken line is one of its own lines, read by
     the AI voice through BRB.speak (ai: 'only', never the device's voice: a language whose voice is off stays silent,
     and the pictures carry the band). */
  var C = window.TimeCore, A = window.TimeArt, QR = window.TimeQR, B = window.BRB || {};
  var USER = B.user || {}, LANG = USER.lang || 'en';
  var OWN = I18N[LANG] || I18N[LANG.split('-')[0]] || I18N.en;
  var T = Object.assign({}, I18N.en, OWN);
  function t(k, v) { return C.fill(T, k, v, false); }
  function said(k, v) { return C.fill(T, k, v, true); }
  var DIR = USER.dir === 'rtl' ? 'rtl' : 'ltr';
  document.documentElement.lang = LANG; document.documentElement.dir = DIR;
  var darkMq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  function applyTheme() { var th = B.theme === 'light' || B.theme === 'dark' ? B.theme : (darkMq && darkMq.matches ? 'dark' : 'light'); document.documentElement.dataset.theme = th; }
  applyTheme(); if (darkMq && darkMq.addEventListener) darkMq.addEventListener('change', applyTheme);
  var motionMq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  var still = function () { return B.motion === 'reduce' || !!(motionMq && motionMq.matches); };
  document.documentElement.dataset.motion = still() ? 'still' : 'full';
  document.title = t('title');
  document.getElementById('tm-apptitle').textContent = t('title');
  document.getElementById('tm-logo').innerHTML = A.bot('idle');

  var SAVE_KEY = 'time-master-v1';
  var EMO = {
    act: { wake: '⏰', brush: '🪥', breakfast: '🥣', school: '🏫', play: '🧸', dinner: '🍝', bath: '🛁', bed: '🛏️', sunrise: '🌅', lunch: '🥪', park: '🛝', sunset: '🌇', story: '📖', stars: '✨', owl: '🦉', rooster: '🐓' },
    dp: { morning: '🌅', afternoon: '☀️', evening: '🌆', night: '🌙' },
    sl: { song: '🎵', teeth: '🪥', sneeze: '🤧', shoes: '👟', handwash: '🧼', schoolday: '🏫', sleep: '😴', movie: '🎬', trip: '🚗', garden: '🌻' },
    est: { teeth: '🪥', movie: '🎬', walk: '🎒', lunch: '🥪', shoes: '👟', sleep: '😴', song: '🎵' },
    pl: { breakfast: '🥣', school: '🏫', practice: '⚽', homework: '📚', free: '🪁', snack: '🍎', reading: '📖', game: '🎲', chores: '🧹', tv: '📺', packBag: '🎒', feedPet: '🐶', drawing: '🖍️', cartoon: '🎞️' },
  };
  var PART_EMO = { k1: '🕒', k2: '🕞', k3: '🌗', k4: '🧩', l1: '🕒', l2: '🕘', l3: '⏱️', l4: '⏳', l5: '🗓️', gm: '🔗', gf: '🔧', gr: '🚌', gb: '⏰' };

  // ---------------------------------------------------------------- sound and Time Bot's voice
  var SOUND = { tap: 'click', right: 'coin', wrong: 'hit', win: 'win', badge: 'powerup' };
  function sfx(n) { try { if (SOUND[n] && B.sfx && !B.sfx.muted) B.sfx.play(SOUND[n]); } catch (e) { /* no sound */ } }
  var soundBtn = document.getElementById('tm-sound');
  function showSound() { var off = !!(B.sfx && B.sfx.muted); soundBtn.textContent = off ? '🔇' : '🔊'; soundBtn.setAttribute('aria-pressed', String(!off)); soundBtn.setAttribute('aria-label', t('ui.sound')); soundBtn.title = t('ui.sound'); }
  soundBtn.addEventListener('click', function () { if (B.sfx && B.sfx.mute) B.sfx.mute(); if (B.sfx && B.sfx.muted && B.stopSpeaking) B.stopSpeaking(); showSound(); sfx('tap'); });
  showSound();
  var homeBtn = document.getElementById('tm-homebtn');
  homeBtn.setAttribute('aria-label', t('ui.home')); homeBtn.title = t('ui.home');
  homeBtn.addEventListener('click', function () { sfx('tap'); stopTimer(); if (S.band && !S.set && S.screen !== 'map') showMap(S.band); else showTitle(); });

  // VOICE.ok: the AI voice reads this game's lines in this language (BRB.aiVoiceCheck). Until then, and when it never
  // does, nothing is spoken and no speaker button shows: the pictures, icons and big targets carry K-2.
  var VOICE = { ok: false, asked: false };
  function voiceCheck() {
    if (VOICE.asked || !B.aiVoiceCheck) return;
    VOICE.asked = true;
    try { Promise.resolve(B.aiVoiceCheck([said('tb.hi'), said('q.read')], { lang: LANG })).then(function (ok) { VOICE.ok = !!ok; document.documentElement.dataset.voice = ok ? 'on' : 'off'; paintHear(); }, function () { /* no voice */ }); } catch (e) { /* no voice */ }
  }
  var SPOKEN = [];   // every line spoken (the tests read it)
  var botEls = [];
  /** Time Bot says these lines (each { k, v }), one after the other. */
  function speak(lines, force) {
    lines = (lines || []).filter(function (x) { return x && x.k; });
    if (!lines.length) return;
    lines.forEach(function (x) { SPOKEN.push({ k: x.k, text: said(x.k, x.v) }); });
    if (!VOICE.ok || !B.speak || (B.sfx && B.sfx.muted)) return;
    if (!force && S.band !== 'k2') return;
    try {
      if (B.stopSpeaking) B.stopSpeaking();
      pose('talk');
      lines.forEach(function (x, i) {
        B.speak(said(x.k, x.v), { lang: LANG, voice: 'friendly', ai: 'only', queue: i > 0, onend: i === lines.length - 1 ? function () { pose('idle'); } : undefined, onfail: function () { pose('idle'); } });
      });
    } catch (e) { pose('idle'); }
  }
  function pose(p) { botEls.forEach(function (b) { if (b.isConnected) b.innerHTML = A.bot(p); }); }
  function paintHear() { document.querySelectorAll('.tm-hear').forEach(function (b) { b.hidden = !VOICE.ok; }); }

  // ---------------------------------------------------------------- small DOM helpers
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(cls, text, fn, id) { var b = el('button', cls, text); b.type = 'button'; if (id) b.id = id; if (fn) b.addEventListener('click', fn); return b; }
  function bigBtn(emo, title, sub, fn, id, pic) {
    var b = btn('tm-big', null, fn, id);
    if (pic) { var p = el('span', 'tm-pic'); p.innerHTML = pic; b.appendChild(p); } else b.appendChild(el('span', 'tm-emo', emo));
    var s = el('span'); s.appendChild(el('b', '', title)); if (sub) s.appendChild(el('small', '', sub)); b.appendChild(s);
    return b;
  }
  var sayBox = document.getElementById('tm-say'), toastBox = document.getElementById('tm-toast'), toastTimer = 0;
  function announce(s) { sayBox.textContent = ''; setTimeout(function () { sayBox.textContent = s; }, 30); }
  function toast(s) { toastBox.textContent = s; toastBox.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastBox.hidden = true; }, 2800); }
  var MAIN = document.getElementById('tm');
  function screen(name, wide) {
    MAIN.innerHTML = ''; MAIN.dataset.screen = name; S.screen = name; botEls = [];
    window.scrollTo(0, 0);
    var c = el('div', 'tm-card' + (wide ? ' tm-wide' : '') + (S.band === 'k2' ? ' k2' : ''));
    MAIN.appendChild(c);
    return c;
  }
  function focusTop() { var h = MAIN.querySelector('h2'); if (h) { h.tabIndex = -1; try { h.focus({ preventScroll: true }); } catch (e) { /* gone */ } } }
  /** Time Bot with a speech bubble: lines [{ k, v }] shown and (K-2) spoken; the speaker button says them again. */
  function botSays(box, lines, p) {
    var row = el('div', 'tm-bot-row'), b = el('div', 'tm-bot-box'), bub = el('div', 'tm-bubble');
    b.innerHTML = A.bot(p || 'idle'); botEls.push(b);
    var hear = btn('tm-hear', '🔊', function () { sfx('tap'); speak(lines, true); });
    hear.setAttribute('aria-label', t('ui.hear')); hear.title = t('ui.hear'); hear.hidden = !VOICE.ok;
    bub.appendChild(hear);
    lines.forEach(function (x) { if (x.show !== false) bub.appendChild(el('p', '', t(x.k, x.v))); });
    row.appendChild(b); row.appendChild(bub); box.appendChild(row);
    return { row: row, bub: bub, set: function (ls) { lines = ls; Array.prototype.slice.call(bub.querySelectorAll('p')).forEach(function (q) { q.remove(); }); ls.forEach(function (x) { if (x.show !== false) bub.appendChild(el('p', '', t(x.k, x.v))); }); } };
  }

  // ---------------------------------------------------------------- the save (the player's own, BRB.storage)
  function load() { try { var s = B.storage && B.storage.get(SAVE_KEY); return s && typeof s === 'object' ? s : {}; } catch (e) { return {}; } }
  var SAVE = load();
  ['prog', 'badges', 'titles', 'open', 'seeds', 'runs'].forEach(function (k) { if (!SAVE[k] || typeof SAVE[k] !== 'object') SAVE[k] = {}; });
  if (!SAVE.beat || typeof SAVE.beat !== 'object') SAVE.beat = {};
  function persist() { try { if (B.storage) B.storage.set(SAVE_KEY, SAVE); } catch (e) { /* the save is full or off */ } }
  var key = function (band, part) { return band + '.' + part; };
  var doneOf = function (band, part) { return SAVE.prog[key(band, part)] || null; };
  function canEnter(band, part) {
    if (SAVE.open[band]) return true;
    var by = C.unlockedBy(band, part);
    return !by || !!doneOf(band, by);
  }

  // ---------------------------------------------------------------- state
  var S = { screen: '', band: SAVE.band === 'k2' || SAVE.band === '35' ? SAVE.band : null, set: null, run: null, timer: 0, reported: false };

  // ---------------------------------------------------------------- the clock (one component: free clock, set, fix, real life)
  var NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  /**
   * An analogue clock. o: { t (0 to 719, or 0 to 1439 with ap), live (draggable), step (1, or 30 for K-2), small,
   * off (the hour hand turned away: Fix the Clock), ap (an AM/PM chip; the time is then 0 to 1439), readout ('live',
   * 'none', 'after'), words, onChange(t) }. -> { el, get(), set(t), touched(), reveal() }
   */
  function makeClock(o) {
    o = o || {};
    var k2 = S.band === 'k2', step = o.step || (k2 ? 30 : 1), time = C.mod(o.t || 0, o.ap ? 1440 : 720), off = o.off || 0, touched = false;
    var box = el('div', 'tm-clockbox');
    var svg = svgEl('svg', { viewBox: '0 0 200 200', class: 'tm-clock' + (o.live ? ' tm-live' : '') + (o.small ? ' tm-small' : '') });
    svg.appendChild(svgEl('circle', { cx: 100, cy: 100, r: 94, class: 'tm-face', 'stroke-width': 6 }));
    for (var i = 0; i < 60; i++) {
      if (k2 && i % 5) continue;
      var a = (i * 6 - 90) * Math.PI / 180, r1 = 90, r2 = i % 5 ? 85 : 80;
      svg.appendChild(svgEl('line', { x1: 100 + r1 * Math.cos(a), y1: 100 + r1 * Math.sin(a), x2: 100 + r2 * Math.cos(a), y2: 100 + r2 * Math.sin(a), stroke: '#141414', 'stroke-width': i % 5 ? 1.2 : 3, 'stroke-linecap': 'round' }));
    }
    for (var n = 1; n <= 12; n++) {
      var an = (n * 30 - 90) * Math.PI / 180, rn = k2 ? 64 : 67;
      var tx = svgEl('text', { x: 100 + rn * Math.cos(an), y: 100 + rn * Math.sin(an), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': k2 ? 24 : 18 });
      tx.textContent = String(n); svg.appendChild(tx);
    }
    var hh = svgEl('line', { x1: 100, y1: 100, x2: 100, y2: 52, class: 'tm-hand-h', 'stroke-width': k2 ? 11 : 9, 'stroke-linecap': 'round' });
    var mh = svgEl('line', { x1: 100, y1: 100, x2: 100, y2: 24, class: 'tm-hand-m', 'stroke-width': k2 ? 8 : 6, 'stroke-linecap': 'round' });
    var hhit = svgEl('line', { x1: 100, y1: 100, x2: 100, y2: 50, class: 'tm-hit', 'stroke-width': 44 });
    var mhit = svgEl('line', { x1: 100, y1: 100, x2: 100, y2: 20, class: 'tm-hit', 'stroke-width': 40 });
    [hhit, mhit, hh, mh].forEach(function (x) { svg.appendChild(x); });
    svg.appendChild(svgEl('circle', { cx: 100, cy: 100, r: 7, fill: '#FFD23F', stroke: '#141414', 'stroke-width': 2.5 }));
    box.appendChild(svg);
    var read = el('div', 'tm-readout'), dig = el('span', 'tm-digital'), apBtn = null, words = el('p', 'tm-words-out');
    read.appendChild(dig);
    if (o.ap) {
      apBtn = btn('tm-ap', '', function () { sfx('tap'); time = C.mod(time + 720, 1440); touched = true; paint(); if (o.onChange) o.onChange(time); });
      apBtn.setAttribute('aria-label', t('ui.apTap')); apBtn.title = t('ui.apTap');
      read.appendChild(apBtn);
    }
    var showRead = o.readout || 'live';
    if (showRead !== 'none') { box.appendChild(read); if (o.words) box.appendChild(words); }
    if (showRead === 'after') { read.style.visibility = 'hidden'; words.style.visibility = 'hidden'; }
    function paint() {
      var ang = C.handAngles(time, off);
      hh.setAttribute('transform', 'rotate(' + ang.hour + ' 100 100)'); hhit.setAttribute('transform', 'rotate(' + ang.hour + ' 100 100)');
      mh.setAttribute('transform', 'rotate(' + ang.minute + ' 100 100)'); mhit.setAttribute('transform', 'rotate(' + ang.minute + ' 100 100)');
      dig.textContent = C.digital(time);
      if (apBtn) apBtn.textContent = T[C.isPm(time) ? 'w.pm' : 'w.am'];
      words.textContent = C.phrase(time, T) + (o.ap ? ' ' + T['dpi.' + C.dayPartOf(time)] : '');
      svg.setAttribute('aria-valuetext', C.digital(time) + (o.ap ? ' ' + T[C.isPm(time) ? 'w.pm' : 'w.am'] : ''));
    }
    if (o.live) {
      svg.setAttribute('tabindex', '0'); svg.setAttribute('role', 'slider'); svg.setAttribute('aria-label', t('ui.minuteHand'));
      svg.setAttribute('aria-valuemin', '0'); svg.setAttribute('aria-valuemax', o.ap ? '1439' : '719');
      var drag = null;
      var at = function (e) {
        var b = svg.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 200 - 100, y = (e.clientY - b.top) / b.height * 200 - 100;
        return { deg: C.mod(Math.atan2(y, x) * 180 / Math.PI + 90, 360), r: Math.sqrt(x * x + y * y) / 94 };
      };
      var move = function (deg) {
        var before = time, pm = o.ap && C.isPm(time);
        var next = C.dragTo(before, drag, deg, step);
        if (off) { off = 0; }
        if (o.ap) {
          // crossing 12 with the minute hand turns AM into PM and back, as a real day does
          var b12 = C.mod(before, 720), wrapF = drag === 'minute' && b12 >= 660 && next < 60, wrapB = drag === 'minute' && b12 < 60 && next >= 660;
          if (wrapF || wrapB) pm = !pm;
          next = C.withAp(next, pm);
        }
        time = next; touched = true; paint();
        if (o.onChange && before !== time) o.onChange(time);
      };
      svg.addEventListener('pointerdown', function (e) {
        if (e.button !== undefined && e.button > 0) return;
        e.preventDefault();
        var p = at(e);
        drag = C.handFor(time, p.deg, p.r, off);
        svg.classList.add('tm-grab-' + drag);
        try { svg.setPointerCapture(e.pointerId); } catch (x) { /* an old browser */ }
        move(p.deg);
      });
      svg.addEventListener('pointermove', function (e) { if (!drag) return; e.preventDefault(); move(at(e).deg); });
      var end = function () { if (drag) svg.classList.remove('tm-grab-' + drag); drag = null; };
      svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end); svg.addEventListener('lostpointercapture', end);
      svg.addEventListener('keydown', function (e) {
        var d = { ArrowRight: step === 1 ? 5 : step, ArrowUp: step === 1 ? 5 : step, ArrowLeft: -(step === 1 ? 5 : step), ArrowDown: -(step === 1 ? 5 : step), PageUp: 60, PageDown: -60 }[e.key];
        if (!d) return;
        e.preventDefault(); off = 0; touched = true;
        time = C.mod(time + d, o.ap ? 1440 : 720); paint(); if (o.onChange) o.onChange(time);
      });
    } else {
      svg.setAttribute('role', 'img');
      svg.setAttribute('aria-label', t('ui.clock', { time: C.digital(time) }));
    }
    paint();
    return {
      el: box, svg: svg,
      get: function () { return time; },
      set: function (x, keepOff) { time = C.mod(x, o.ap ? 1440 : 720); if (!keepOff) off = 0; paint(); },
      touched: function () { return touched; },
      reveal: function () { read.style.visibility = ''; words.style.visibility = ''; },
      ans: function () { return { t: C.mod(time, 720), pm: o.ap ? C.isPm(time) : false }; },
    };
  }

  // ---------------------------------------------------------------- the timeline (elapsed time, schedules, leaving on time)
  /**
   * A time line over a window [w0, w1] (minutes after midnight), hour marks labeled. o: { marks: { a, b } (the start
   * and end markers; null to hide one), drag: 'a' | 'b' | 'ab' | '', step (5), blocks: [[label, minutes]] laid from
   * a, by (a deadline mark), onChange(a, b) }. -> { el, set(a, b), blocks(list) }
   */
  function makeTimeline(o) {
    var w0 = o.w0, w1 = o.w1, step = o.step || 5, W = 420, x0 = 26, x1 = 394, showLen = o.showLen !== false;
    var box = el('div', 'tm-tl'), svg = svgEl('svg', { viewBox: '0 0 420 118' });
    box.appendChild(svg);
    var len = el('p', 'tm-tl-len'), cross = el('p', 'tm-tl-cross-note');
    box.appendChild(len); box.appendChild(cross);
    var a = o.a, b = o.b, list = o.blocks || [];
    var X = function (tt) { return x0 + (tt - w0) / (w1 - w0) * (x1 - x0); };
    function paint() {
      svg.innerHTML = '';
      svg.appendChild(svgEl('line', { x1: x0, y1: 64, x2: x1, y2: 64, class: 'tm-tl-line', 'stroke-width': 4, 'stroke-linecap': 'round' }));
      for (var m = Math.ceil(w0 / 5) * 5; m <= w1; m += 5) {
        var big = m % 60 === 0, mid = m % 30 === 0, x = X(m);
        if (!big && !mid && w1 - w0 > 240) continue;
        svg.appendChild(svgEl('line', { x1: x, y1: big ? 50 : mid ? 56 : 60, x2: x, y2: big ? 78 : mid ? 72 : 68, class: 'tm-tl-line', 'stroke-width': big ? 3 : 1.5 }));
        var every = Math.max(1, Math.ceil((w1 - w0) / 60 / 5));
        if (big && ((m - w0) / 60) % every === 0) { var tx = svgEl('text', { x: x, y: 98, 'text-anchor': 'middle', 'font-size': 14 }); tx.textContent = C.digital(m) + (m === w0 ? ' ' + T[C.isPm(m) ? 'w.pm' : 'w.am'] : ''); svg.appendChild(tx); }
      }
      if (list.length) {
        var at0 = a, colors = ['#66C792', '#5AA9D6', '#FFD23F', '#F28C6B', '#9B8CE0'];
        list.forEach(function (it, i) {
          var xa = X(at0), xb = X(Math.min(w1, at0 + it[1]));
          svg.appendChild(svgEl('rect', { x: xa, y: 30, width: Math.max(2, xb - xa), height: 26, rx: 5, fill: colors[i % colors.length], stroke: '#141414', 'stroke-width': 1.5 }));
          var lt = svgEl('text', { x: (xa + xb) / 2, y: 48, 'text-anchor': 'middle', 'font-size': 12 }); lt.textContent = EMO.pl[it[0]] || ''; svg.appendChild(lt);
          at0 += it[1];
        });
        b = a + list.reduce(function (s2, x) { return s2 + x[1]; }, 0);
      } else if (a != null && b != null) {
        svg.appendChild(svgEl('rect', { x: X(a), y: 52, width: Math.max(0, X(a + C.elapsed(a, b)) - X(a)), height: 24, class: 'tm-tl-span', rx: 4 }));
      }
      var marks = a != null && b != null && !list.length ? C.hourMarks(a, b) : [];
      marks.forEach(function (hm) { var x = X(hm < a ? hm + 1440 : hm); svg.appendChild(svgEl('line', { x1: x, y1: 36, x2: x, y2: 84, class: 'tm-tl-cross', 'stroke-width': 3, 'stroke-dasharray': '5 3' })); });
      if (o.by != null) {
        var xb2 = X(o.by);
        svg.appendChild(svgEl('line', { x1: xb2, y1: 20, x2: xb2, y2: 84, stroke: '#C8432F', 'stroke-width': 4 }));
        var bt = svgEl('text', { x: xb2, y: 16, 'text-anchor': 'middle', 'font-size': 14 }); bt.textContent = '🏁 ' + C.digital(o.by); svg.appendChild(bt);
      }
      [['a', a], ['b', b]].forEach(function (pair) {
        if (pair[1] == null || (list.length && pair[0] === 'b')) return;
        var x = X(pair[1] < w0 ? pair[1] + 1440 : pair[1]), live = (o.drag || '').indexOf(pair[0]) >= 0;
        var g = svgEl('g', { class: 'tm-tl-mark' });
        g.appendChild(svgEl('circle', { cx: x, cy: 64, r: live ? 13 : 10, fill: pair[0] === 'a' ? '#1F9D63' : '#FFD23F', stroke: '#141414', 'stroke-width': 3 }));
        var lt2 = svgEl('text', { x: x, y: 30, 'text-anchor': 'middle', 'font-size': 15 }); lt2.textContent = C.digital(pair[1]); g.appendChild(lt2);
        svg.appendChild(g);
      });
      if (a != null && b != null && showLen) {
        len.textContent = t('ui.length', { len: { len: C.elapsed(a, b) } });
        cross.textContent = marks.length ? t('ui.crosses', { time: { time: marks[0] } }) : '';
      } else { len.textContent = ''; cross.textContent = ''; }
    }
    if (o.drag) {
      var which = null;
      var tAt = function (e) { var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W; return Math.max(w0, Math.min(w1, Math.round((w0 + (x - x0) / (x1 - x0) * (w1 - w0)) / step) * step)); };
      svg.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        var tt = tAt(e);
        which = o.drag.length === 1 ? o.drag : Math.abs(tt - a) <= Math.abs(tt - b) ? 'a' : 'b';
        try { svg.setPointerCapture(e.pointerId); } catch (x) { /* old browser */ }
        moveTo(tt);
      });
      svg.addEventListener('pointermove', function (e) { if (which) { e.preventDefault(); moveTo(tAt(e)); } });
      var stop = function () { which = null; };
      svg.addEventListener('pointerup', stop); svg.addEventListener('pointercancel', stop);
      var moveTo = function (tt) { if (which === 'a') a = tt; else b = tt; paint(); if (o.onChange) o.onChange(a, b); };
    }
    paint();
    return { el: box, set: function (na, nb) { a = na; b = nb; paint(); }, showLen: function () { showLen = true; paint(); }, blocks: function (l) { list = l; paint(); }, get: function () { return { a: a, b: b }; } };
  }
  /** A time as it shows on a button or a chip: digital, or in words. */
  function timeLabel(x, words, ap) { return words ? C.phrase(x, T) : C.digital(x) + (ap ? ' ' + T[C.isPm(x) ? 'w.pm' : 'w.am'] : ''); }

  // ---------------------------------------------------------------- the title: who is playing
  function begin() {
    voiceCheck();
    var qs = B.questionSet;
    if (qs) {
      if (qs.missing) return showMissing();
      var it = qs.items && C.cleanItem(qs.items[0]);
      if (it) return playSet(it, qs.id);
    }
    if (B.params && B.params.mode === 'assign' && B.canAssign) return showEditor(null);
    showTitle();
  }
  function showMissing() {
    var c = screen('missing');
    botSays(c, [{ k: 'tb.hi' }], 'think');
    c.appendChild(el('p', 'tm-msg', t('ui.missing')));
    c.appendChild(btn('tm-btn tm-go', t('ui.start'), function () { showTitle(); }));
  }
  function showTitle() {
    S.set = null; S.run = null;
    var c = screen('title', true);
    var top = el('div', 'tm-map');
    var tw = el('div', 'tm-towerbox'); tw.innerHTML = A.tower({ t: 600, lit: [1, 1, 1, 0] }); top.appendChild(tw);
    var right = el('div', 'tm-list');
    right.appendChild(el('h2', '', t('title')));
    right.appendChild(el('p', 'tm-sub', t('ui.tag')));
    botSays(right, [{ k: 'tb.hi' }], 'talk');
    right.appendChild(el('h3', '', t('ui.who')));
    right.appendChild(bigBtn('🎒', t('ui.student'), t('ui.studentSub'), function () { sfx('tap'); if (S.band) showMap(S.band); else showBands(); }, 'tm-student'));
    right.appendChild(bigBtn('🍎', t('ui.teacher'), t('ui.teacherSub'), function () { sfx('tap'); showEditor(null); }, 'tm-teacher'));
    if (B.canListSets && B.mySets) right.appendChild(bigBtn('📚', t('ed.mine'), t('ed.mineSub'), function () { sfx('tap'); showSheets(); }, 'tm-sheets'));
    if (B.canFindSet !== false) drawCode(right);
    top.appendChild(right); c.appendChild(top);
    focusTop();
  }
  function drawCode(c) {
    var box = el('div', 'tm-code'), lab = el('label', '', '🔑 ' + t('ui.code')), row = el('div', 'tm-row'), inp = el('input', 'tm-in tm-grow');
    lab.htmlFor = 'tm-codein'; inp.id = 'tm-codein'; inp.autocomplete = 'off'; inp.autocapitalize = 'characters'; inp.spellcheck = false; inp.maxLength = 14; inp.placeholder = 'ABCDE 12345'; inp.style.flex = '1 1 160px';
    var msg = el('p', 'tm-msg'); msg.setAttribute('role', 'status');
    var go = btn('tm-btn tm-go', t('ui.go'), function () {
      var code = inp.value.trim(); if (!code) { inp.focus(); return; }
      if (!B.findQuestionSet) { msg.textContent = t('ui.codeOffline'); return; }
      go.disabled = true; msg.textContent = '…';
      B.findQuestionSet(code).then(function (r) {
        go.disabled = false;
        var it = r && r.items && C.cleanItem(r.items[0]);
        if (!r || r.error || !it) { msg.textContent = t(r && r.error === 'offline' ? 'ui.codeOffline' : 'ui.codeBad'); return; }
        sfx('tap'); playSet(it, r.id);
      });
    }, 'tm-codego');
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); go.click(); } });
    row.appendChild(inp); row.appendChild(go);
    box.appendChild(lab); box.appendChild(el('small', '', t('ui.codeSub'))); box.appendChild(row); box.appendChild(msg);
    c.appendChild(box);
  }
  function showBands() {
    var c = screen('bands', true);
    botSays(c, [{ k: 'tb.pickBand' }], 'talk');
    c.appendChild(el('h2', '', t('ui.pickBand')));
    var g = el('div', 'tm-bands');
    C.BANDS.forEach(function (band) {
      var b = btn('tm-band' + (S.band === band ? ' tm-on' : ''), null, function () { sfx('tap'); S.band = band; SAVE.band = band; persist(); showMap(band); }, 'tm-band-' + band);
      var pic = el('div'); pic.innerHTML = A.cover(band); b.appendChild(pic);
      b.appendChild(el('b', '', t('ui.band.' + band))); b.appendChild(el('small', '', t('ui.band.' + band + 'Sub')));
      g.appendChild(b);
    });
    c.appendChild(g);
    speak([{ k: 'tb.pickBand' }], true);
    focusTop();
  }

  // ---------------------------------------------------------------- the map: the clock tower
  function stars(n, m) { var s = el('span', 'tm-lv-stars'); for (var i = 0; i < m; i++) { var x = el('span'); x.innerHTML = A.star(i < n); s.appendChild(x); } return s; }
  function showMap(band) {
    S.band = band; S.set = null; S.run = null; stopTimer();
    var c = screen('map', true);
    var lv = C.levels(band), lit = lv.map(function (id) { return !!doneOf(band, id); });
    var map = el('div', 'tm-map'), tw = el('div', 'tm-towerbox');
    tw.innerHTML = A.tower({ t: band === 'k2' ? 180 : 585, lit: lit, label: t('title') });
    map.appendChild(tw);
    var list = el('div', 'tm-list');
    var head = el('div', 'tm-row'); head.appendChild(el('h2', 'tm-grow', t('ui.band.' + band)));
    head.appendChild(btn('tm-btn', t('ui.changeBand'), function () { sfx('tap'); showBands(); }, 'tm-change'));
    list.appendChild(head);
    botSays(list, [{ k: 'tb.map' }], 'idle');
    list.appendChild(bigBtn('🕰️', t('ui.free'), t('ui.freeSub'), function () { sfx('tap'); showFree(); }, 'tm-free'));
    list.appendChild(el('h3', '', t('ui.levels')));
    C.PARTS[band].forEach(function (p, i) {
      if (i === lv.length) list.appendChild(el('h3', '', t('ui.games')));
      var open = canEnter(band, p.id), d = doneOf(band, p.id);
      var b = btn('tm-level', null, function () {
        sfx('tap');
        if (!open) { var by = C.unlockedBy(band, p.id); toast(t('ui.locked', { name: { key: 'lv.' + by } })); return; }
        if (p.kind === 'beat') showBeat(); else startPart(band, p.id, {});
      }, 'tm-part-' + p.id);
      if (!open) b.setAttribute('aria-disabled', 'true');
      var bd = el('span', 'tm-lv-badge');
      bd.innerHTML = p.badge ? A.badge(p.badge, { locked: !SAVE.badges[band + '.' + p.badge] }) : '<span style="font-size:2em;display:grid;place-items:center;height:100%">' + PART_EMO[p.id] + '</span>';
      b.appendChild(bd);
      var tx = el('span', 'tm-lv-text'); tx.appendChild(el('b', '', t('lv.' + p.id)));
      tx.appendChild(el('small', '', open ? t('lvd.' + p.id) : t('ui.locked', { name: { key: 'lv.' + C.unlockedBy(band, p.id) } })));
      b.appendChild(tx);
      if (p.kind === 'beat') { if (SAVE.beat.best) b.appendChild(el('small', '', t('ui.best', { s: Math.round(SAVE.beat.best / 100) / 10 }))); }
      else if (d) b.appendChild(stars(Math.round(d.best / Math.max(1, d.max) * 3), 3));
      list.appendChild(b);
    });
    var earned = Object.keys(SAVE.badges).filter(function (k) { return k.indexOf(band + '.') === 0; });
    var tkey = band === 'k2' ? 'explorer' : 'master';
    if (earned.length || SAVE.titles[tkey]) {
      list.appendChild(el('h3', '', t('ui.badges')));
      var row = el('div', 'tm-badges');
      if (SAVE.titles[tkey]) { var f0 = el('figure'); f0.innerHTML = A.badge(tkey); f0.appendChild(el('figcaption', '', t('ti.' + tkey))); row.appendChild(f0); }
      earned.forEach(function (k) { var f = el('figure'); var id = k.split('.')[1]; f.innerHTML = A.badge(id); f.appendChild(el('figcaption', '', t('bd.' + id))); row.appendChild(f); });
      list.appendChild(row);
    }
    if (USER.isGuest) list.appendChild(el('p', 'tm-note', '🔒 ' + t('ui.guestKeep')));
    map.appendChild(list); c.appendChild(map);
    speak([{ k: 'tb.map' }]);
    focusTop();
  }

  // ---------------------------------------------------------------- the free clock
  function showFree() {
    var c = screen('free');
    var top = el('div', 'tm-top'); top.appendChild(el('h2', '', t('ui.free'))); top.appendChild(btn('tm-btn', t('ui.back'), function () { sfx('tap'); if (S.band) showMap(S.band); else showTitle(); }, 'tm-back'));
    c.appendChild(top);
    botSays(c, [{ k: 'tb.free' }], 'idle');
    var clock = makeClock({ t: S.band === 'k2' ? 180 : C.at(15, 15), live: true, ap: S.band !== 'k2', words: true, readout: 'live' });
    c.appendChild(clock.el);
    S.free = clock;
    speak([{ k: 'tb.free' }]);
    focusTop();
  }

  // ---------------------------------------------------------------- a run: one part's problems
  /**
   * Start a part. opts: { seed, set: { item, id, parts, i, done, score, total } } (a teacher's set) or {} (free play:
   * the given problems the first time through, new ones after).
   */
  function startPart(band, part, opts) {
    S.band = band;
    var def = C.partOf(band, part);
    var runs = SAVE.runs[key(band, part)] || 0;
    var seed = opts.seed !== undefined ? opts.seed : runs === 0 ? 0 : 1 + Math.floor(Math.random() * 999998);
    var n = opts.n || undefined;
    var g = C.gen(band, part, { seed: seed, n: n, pool: C.levels(band).filter(function (id) { return doneOf(band, id); }) });
    var R = { band: band, part: part, def: def, seed: seed, problems: g.problems, i: 0, res: [], set: opts.set || null };
    R.total = R.set ? R.set.total : R.problems.length;
    S.run = R; S.reported = false;
    showIntro(R);
  }
  function showIntro(R) {
    var c = screen('intro');
    var top = el('div', 'tm-top'); top.appendChild(el('h2', '', t('lv.' + R.part)));
    if (!R.set) top.appendChild(btn('tm-btn', t('ui.back'), function () { sfx('tap'); showMap(R.band); }, 'tm-back'));
    c.appendChild(top);
    var sc = el('div'); c.appendChild(sc);
    var p0 = R.problems[0], tm = p0 && p0.t !== undefined ? p0.t : p0 && p0.a !== undefined ? p0.a : 0;
    A.mountIntro(sc, { t: C.mod(tm, 720), lit: C.levels(R.band).map(function (id) { return !!doneOf(R.band, id); }), still: still() });
    botSays(c, [{ k: 'tb.intro.' + R.part }], 'talk');
    var go = btn('tm-btn tm-go', t('ui.start'), function () { sfx('tap'); showProblem(); }, 'tm-go');
    var act = el('div', 'tm-actions'); act.appendChild(go); c.appendChild(act);
    speak([{ k: 'tb.intro.' + R.part }]);
    focusTop();
  }
  /** The problem on screen: its parts (P) and how it's going. */
  var P = null;
  function showProblem() {
    var R = S.run, p = R.problems[R.i];
    if (!p) return endPart();
    if (p.type === 'pair') return showMatch();
    var c = screen('play');
    P = { p: p, tries: 0, hintsUsed: 0, last: null, settled: false, stage: 1, idle: 0 };
    var top = el('div', 'tm-top'); top.appendChild(el('h2', '', t('lv.' + R.part)));
    top.appendChild(el('span', 'tm-note', t('ui.problem', { n: R.i + 1, m: R.problems.length })));
    c.appendChild(top);
    c.appendChild(strip(R));
    var lines = C.askLines(p);
    // shown: the question; the time a K-2 child hears is on the screen as a picture (the clock or the chip)
    var shown = lines.map(function (x) { return { k: x.k, v: x.v, show: !(/^at\.|^tw\./.test(x.k)) && !(/^(act|sl|est|pl)\./.test(x.k)) && x.k.indexOf('st.fix') !== 0 }; });
    P.bot = botSays(c, shown, 'talk');
    var stage = el('div', 'tm-stage'); c.appendChild(stage);
    P.feed = el('p', 'tm-feed'); P.feed.setAttribute('role', 'status'); c.appendChild(P.feed);
    var act = el('div', 'tm-actions'); c.appendChild(act);
    P.hint = btn('tm-btn', '💡 ' + t('ui.hint'), function () { sfx('tap'); giveHint(); }, 'tm-hint');
    P.check = btn('tm-btn tm-go', '✔ ' + t('ui.check'), function () { sfx('tap'); if (P.getAns) answer(P.getAns()); }, 'tm-check');
    P.next = btn('tm-btn tm-go', t('ui.next') + ' ▶', function () { sfx('tap'); nextProblem(); }, 'tm-next');
    P.next.hidden = true;
    act.appendChild(P.hint); act.appendChild(P.check); act.appendChild(P.next);
    P.getAns = null;
    RENDER[p.type](stage, p);
    if (!P.getAns) P.check.hidden = true;
    speak(lines);
    clearInterval(S.idleTimer);
    S.idleTimer = setInterval(function () { if (!P || P.settled) return; P.idle++; if (P.idle >= 45) P.hint.classList.add('tm-lit'); }, 1000);
    focusTop();
  }
  function strip(R) {
    var s = el('div', 'tm-strip'); s.setAttribute('aria-hidden', 'true');
    R.problems.forEach(function (x, i) {
      var d = el('i'), r = R.res[i];
      if (r) { d.className = 'tm-s' + r.stars; if (r.stars) d.innerHTML = A.star(true); }
      if (i === R.i) d.classList.add('tm-now');
      s.appendChild(d);
    });
    return s;
  }
  function feed(lines, kind) {
    P.feed.className = 'tm-feed tm-' + kind;
    P.feed.textContent = lines.filter(function (x) { return !/^at\.|^tw\./.test(x.k); }).map(function (x) { return t(x.k, x.v); }).join(' ');
    var a = C.answerOf(P.p);
    if (kind === 'bad' && P.settled && a.time !== undefined && !a.ap) P.feed.textContent += ' ' + timeLabel(a.time, false, false);
    announce(P.feed.textContent);
  }
  function giveHint() {
    if (P.settled) return;
    var hs = C.hints(P.p, P.last, S.band);
    if (!hs.length) return;
    var h = hs[Math.min(P.hintsUsed, hs.length - 1)];
    if (P.hintsUsed < 3) P.hintsUsed++;
    feed([h], 'hintbox');
    speak([h]);
    P.hint.classList.remove('tm-lit'); P.idle = 0;
  }
  /** Check an answer: an empty one is no try; a wrong one is counted, gets its own line, and lights Hint; the second
   *  wrong one shows the answer. */
  function answer(ans) {
    if (!P || P.settled) return;
    P.idle = 0;
    if (ans === null || ans === 'part') { var w = { k: ans === 'part' ? 'fb.pickFirst' : P.emptyKey || 'fb.nothing' }; feed([w], 'bad'); speak([w]); return; }
    var r = C.check(P.p, ans, S.band);
    if (r.empty) { feed([r.why], 'bad'); speak([r.why]); return; }
    if (r.ok && P.p.type === 'fix' && P.stage === 1) { P.stage = 2; sfx('right'); feed([{ k: 'tb.yay2' }], 'good'); P.stage2(); return; }
    if (r.ok) return settle(true);
    P.tries++; P.last = r.last;
    sfx('wrong');
    shake(P.feed);
    if (P.tries >= 2) { settle(false, r.why); return; }
    var lines = [r.why || { k: 'fb.notYet' }];
    feed(lines, 'bad'); speak(lines);
    P.hint.classList.add('tm-lit');
    if (P.onWrong) P.onWrong(ans, r);
  }
  function shake(x) { if (still() || !x) return; x.classList.remove('tm-shake'); void x.offsetWidth; x.classList.add('tm-shake'); }
  function settle(right, why) {
    var R = S.run, p = P.p;
    P.settled = true; clearInterval(S.idleTimer);
    var s = C.starsFor(right, P.tries, P.hintsUsed);
    R.res[R.i] = { stars: s, right: right };
    var lines;
    if (right) {
      sfx('right'); lines = [{ k: 'tb.yay' + (1 + (R.i % 4)) }];
      if (P.p.type !== 'fix') feed(lines, 'good');
      pose('cheer');
      if (P.pickedBtn) P.pickedBtn.classList.add('tm-right');
      if (P.clock) P.clock.reveal();
      if (P.revealMore) P.revealMore();
      if (P.pickedBtn) { var g0 = P.pickedBtn.parentNode; g0.querySelectorAll('.tm-choice').forEach(function (b) { b.disabled = true; }); }
    }
    else {
      lines = (why ? [why] : []).concat(C.showLines(p)).concat({ k: 'fb.shown' });
      feed(lines, 'bad');
      if (P.reveal) P.reveal();
      if (P.revealMore) P.revealMore();
    }
    speak(lines);
    P.check.hidden = true; P.hint.hidden = true; P.next.hidden = false;
    var sp = MAIN.querySelector('.tm-strip'); if (sp) sp.replaceWith(strip(R));
    report();
    try { P.next.focus({ preventScroll: true }); } catch (e) { /* gone */ }
  }
  /** After each settled problem: done of total and the score so far (BRB.setProgress). Opened from a lesson step, the
   *  step is started at the first and done, with its score, at the last, with no end screen needed. */
  function report() {
    var R = S.run, done = R.res.filter(Boolean).length, score = R.res.filter(function (x) { return x && x.right; }).length;
    if (R.set) { done += R.set.done; score += R.set.score; }
    try { if (B.setProgress) B.setProgress({ done: done, total: R.total, score: score }); } catch (e) { /* no SDK */ }
  }
  function nextProblem() { S.run.i++; if (B.stopSpeaking) try { B.stopSpeaking(); } catch (e) { /* no speech */ } showProblem(); }

  // ---------------------------------------------------------------- the problem types
  function choiceBtn(content, cls, fn) {
    var b = btn('tm-choice' + (cls ? ' ' + cls : ''), null, fn);
    if (typeof content === 'string') b.textContent = content; else content.forEach(function (x) { b.appendChild(x); });
    return b;
  }
  function pic(emo, label) { var f = el('div', 'tm-act'); f.appendChild(el('span', 'tm-emoji', emo)); if (label) f.appendChild(el('span', '', label)); return f; }
  /** Pick-one choices: values, a label maker, and what a tap answers. */
  function choices(stage, vals, label, cls) {
    var g = el('div', 'tm-choices'), bs = [];
    vals.forEach(function (v, i) {
      var lab = label(v);
      var b = choiceBtn(lab, cls, function () { if (P.settled) return; sfx('tap'); P.picked = v; P.pickedBtn = b; answer(v); });
      b.dataset.v = String(v); b.id = 'tm-c' + i; bs.push(b); g.appendChild(b);
    });
    stage.appendChild(g);
    P.onWrong = function () { if (P.pickedBtn) { P.pickedBtn.classList.add('tm-wrong'); P.pickedBtn.disabled = true; } };
    P.reveal = function () { bs.forEach(function (b) { if (b.dataset.v === String(answerValue(P.p))) b.classList.add('tm-right'); b.disabled = true; }); };
    return bs;
  }
  function answerValue(p) { var a = C.answerOf(p); return a.time !== undefined ? C.mod(a.time, 720) : a.len !== undefined ? a.len : a.word !== undefined ? a.word : a.act; }
  var RENDER = {
    read: function (stage, p) {
      stage.appendChild(makeClock({ t: p.t, readout: 'none' }).el);
      var words = p.show === 'words' && S.band !== 'k2';
      choices(stage, p.choices, function (x) { return timeLabel(x, words); }, words ? 'tm-words' : '');
    },
    set: function (stage, p) {
      var words = p.show === 'words' && S.band !== 'k2';
      var chip = el('div', 'tm-target', timeLabel(p.t, words)); stage.appendChild(chip);
      var start = S.band === 'k2' ? (C.mod(p.t, 720) === 0 ? 360 : 0) : (C.mod(p.t, 720) === 0 ? 300 : 0);
      var clock = makeClock({ t: start, live: true, readout: 'after' });
      stage.appendChild(clock.el);
      P.getAns = function () { return clock.touched() ? clock.ans() : null; };
      P.emptyKey = 'fb.moveFirst';
      P.reveal = function () { clock.set(p.t); clock.reveal(); };
      P.clock = clock;
    },
    fix: function (stage, p) {
      stage.appendChild(el('p', 'tm-story', t('st.' + p.story) + ' ' + timeLabel(p.t, false)));
      var picBox = el('div', 'tm-pic-card'); picBox.style.maxWidth = '200px'; picBox.innerHTML = A.vignette(A.STORY_PIC[p.story]); stage.appendChild(picBox);
      var clock = makeClock({ t: p.show, off: p.off, live: true, readout: 'after' });
      stage.appendChild(clock.el);
      P.getAns = function () { return clock.touched() ? clock.ans() : null; };
      P.emptyKey = 'fb.moveFirst';
      P.reveal = function () { clock.set(p.t); clock.reveal(); };
      P.clock = clock;
      P.stage2 = function () {
        // the clock is right: now say what was wrong with it
        P.check.hidden = true; clock.reveal();
        var want = C.fixWhat(p.show, p.t, p.off);
        P.bot.set([{ k: 'q.fixWhat' }]);
        speak([{ k: 'q.fixWhat' }]);
        var g = el('div', 'tm-choices');
        ['minute', 'hour', 'both'].forEach(function (w, i) {
          var face = el('span'); face.style.width = '56px'; face.innerHTML = handPic(w);
          var b = choiceBtn([face, el('small', '', t('fx.' + w))], 'tm-words', function () {
            if (P.settled) return; sfx('tap');
            if (w === want) { feed([{ k: 'fb.fixWas.' + w }], 'good'); speak([{ k: 'fb.fixWas.' + w }]); b.classList.add('tm-right'); settle(true); return; }
            P.tries++; b.classList.add('tm-wrong');
            var lines = [{ k: 'fb.fixNot.' + w }, { k: 'fb.fixWas.' + want }];
            sfx('wrong');
            g.querySelectorAll('button').forEach(function (x, j) { if (['minute', 'hour', 'both'][j] === want) x.classList.add('tm-right'); });
            settle(true); feed(lines, 'bad'); speak(lines);
          });
          b.id = 'tm-w' + i; g.appendChild(b);
        });
        stage.appendChild(g);
      };
    },
    part: function (stage, p) {
      stage.appendChild(pic(EMO.act[p.act], t('act.' + p.act)));
      choices(stage, p.choices, function (x) { return [el('span', 'tm-emoji', EMO.dp[x]), el('small', '', t('dp.' + x))]; });
    },
    next: function (stage, p) {
      stage.appendChild(pic(EMO.act[p.act], t('act.' + p.act)));
      choices(stage, p.choices, function (x) { return [el('span', 'tm-emoji', EMO.act[x]), el('small', '', t('act.' + x))]; });
    },
    len: function (stage, p) {
      stage.appendChild(pic(EMO.sl[p.thing], t('sl.' + p.thing)));
      choices(stage, ['short', 'long'], function (x) { return [el('span', 'tm-emoji', x === 'short' ? '🐇' : '🐢'), el('small', '', t('ui.' + x))]; });
    },
    est: function (stage, p) {
      stage.appendChild(pic(EMO.est[p.thing], t('est.' + p.thing)));
      choices(stage, p.choices, durText, 'tm-words');
    },
    prio: function (stage, p) {
      choices(stage, p.choices, function (x) { return [el('span', 'tm-emoji', EMO.pl[x]), el('small', '', t('pl.' + x))]; });
    },
    bud: function (stage, p) {
      var tiles = el('div', 'tm-tiles');
      p.items.forEach(function (it) { var x = el('span', 'tm-tile'); x.appendChild(el('span', '', EMO.pl[it[0]] + ' ' + t('pl.' + it[0]))); x.appendChild(el('small', '', t('dur.m', { m: it[1] }))); tiles.appendChild(x); });
      stage.appendChild(tiles);
      var bar = el('div', 'tm-bar'), fill2 = el('i'); fill2.style.width = '100%'; bar.appendChild(fill2); stage.appendChild(bar);
      stage.appendChild(el('p', 'tm-note', '🪁 ' + t('ui.free2') + ': ' + t('dur.m', { m: p.free })));
      choices(stage, ['yes', 'no'], function (x) { return [el('span', 'tm-emoji', x === 'yes' ? '👍' : '👎'), el('small', '', t('ui.' + x))]; });
    },
    order: function (stage, p) {
      var picked = [], slots = el('div', 'tm-slots' + (p.acts.length > 4 ? ' tm-eight' : '')), tiles = el('div', 'tm-choices');
      var paint = function () {
        slots.innerHTML = '';
        p.acts.forEach(function (x, i) {
          var a = picked[i], s = btn('tm-slot' + (a ? ' tm-filled' : ''), null, function () { if (P.settled || !a) return; sfx('tap'); picked.splice(i, 1); paint(); });
          s.appendChild(el('b', '', String(i + 1)));
          if (a) { s.appendChild(el('span', 'tm-emoji', EMO.act[a])); s.appendChild(el('span', '', t('act.' + a))); }
          s.id = 'tm-slot' + i; slots.appendChild(s);
        });
        tiles.querySelectorAll('button').forEach(function (b) { b.disabled = P.settled || picked.indexOf(b.dataset.v) >= 0; });
      };
      p.acts.forEach(function (x, i) {
        var b = choiceBtn([el('span', 'tm-emoji', EMO.act[x]), el('small', '', t('act.' + x))], '', function () { if (P.settled || picked.indexOf(x) >= 0) return; sfx('tap'); picked.push(x); paint(); });
        b.dataset.v = x; b.id = 'tm-c' + i; tiles.appendChild(b);
      });
      stage.appendChild(slots); stage.appendChild(tiles);
      paint();
      P.getAns = function () { return picked.length === p.acts.length ? picked.slice() : picked.length ? 'part' : null; };
      P.emptyKey = 'fb.pickFirst';
      P.onWrong = function (ans, r) { if (r.at >= 0) { picked = picked.slice(0, r.at); paint(); } };
      P.reveal = function () { picked = p.ans.slice(); paint(); };
    },
    el: function (stage, p) {
      if (p.story) {
        var pc = el('div', 'tm-pic-card'); pc.innerHTML = A.vignette(p.pic); stage.appendChild(pc);
      }
      var two = el('div', 'tm-clocks');
      var fa = el('figure'), fb2 = el('figure');
      fa.appendChild(el('figcaption', '', t('ui.start2'))); fb2.appendChild(el('figcaption', '', t('ui.end')));
      var askE = p.ask === 'e', askS = p.ask === 's';
      var ca = makeClock({ t: p.a, ap: true, small: true, live: askS, readout: 'live', onChange: function (x) { tl.set(x, p.b); } });
      var cb = makeClock({ t: askE ? p.a : p.b, ap: true, small: true, live: askE, readout: 'live', onChange: function (x) { tl.set(p.a, x); } });
      if (askS) ca.set(p.b);
      fa.appendChild(ca.el); fb2.appendChild(cb.el);
      two.appendChild(fa); two.appendChild(fb2); stage.appendChild(two);
      var w = p.win, tl = makeTimeline({ w0: w[0] - (askS ? 60 : 0), w1: w[1] + (askE ? 60 : 0), a: askS ? p.b : p.a, b: askE ? p.a : p.b, drag: askE ? 'b' : askS ? 'a' : '', showLen: p.ask !== 'd', onChange: function (a, b) { if (askE) cb.set(b); if (askS) ca.set(a); } });
      stage.appendChild(tl.el);
      if (p.ask === 'd') {
        choices(stage, p.choices, durText, 'tm-words');
        P.revealMore = function () { tl.showLen(); };
      } else {
        var live = askE ? cb : ca;
        P.getAns = function () { return live.touched() ? live.ans() : null; };
        P.emptyKey = 'fb.moveFirst';
        P.reveal = function () { var want = askE ? p.b : p.a; live.set(want); tl.set(p.a, p.b); };
        P.clock = live;
      }
    },
    leave: function (stage, p) {
      var pc = el('div', 'tm-pic-card'); pc.style.maxWidth = '200px'; pc.innerHTML = A.vignette('bell'); stage.appendChild(pc);
      var start = p.school;
      var w0 = Math.floor((p.school - 60) / 60) * 60;
      var tl = makeTimeline({ w0: w0, w1: Math.max(Math.ceil((p.school + 1) / 60) * 60, w0 + 120), a: start, b: p.school, drag: 'a', onChange: function (a) { clock.set(a); } });
      var clock = makeClock({ t: start, ap: true, live: true, readout: 'live', onChange: function (x) { tl.set(x, p.school); } });
      stage.appendChild(clock.el); stage.appendChild(tl.el);
      P.getAns = function () { return clock.touched() ? clock.ans() : null; };
      P.emptyKey = 'fb.moveFirst';
      P.reveal = function () { clock.set(p.t); tl.set(p.t, p.school); };
      P.clock = clock;
    },
    sched: function (stage, p) {
      var total = p.items.reduce(function (s2, x) { return s2 + x[1]; }, 0);
      var w0 = Math.floor(p.start / 60) * 60, w1 = Math.max(Math.ceil((p.start + total) / 60) * 60, Math.ceil(p.by / 60) * 60 + 60);
      var placed = [], tl = makeTimeline({ w0: w0, w1: w1, a: p.start, b: p.start, blocks: [], by: p.by, showLen: false });
      var tiles = el('div', 'tm-tiles');
      var yesNo = el('div'); yesNo.hidden = true;
      p.items.forEach(function (it, i) {
        var b = btn('tm-tile', null, function () { if (P.settled || placed.indexOf(it) >= 0) return; sfx('tap'); placed.push(it); b.disabled = true; tl.blocks(placed.slice()); if (placed.length === p.items.length) { yesNo.hidden = false; endNote.textContent = t('ui.fits', { end: { time: p.start + total, ap: true } }); } });
        b.appendChild(el('span', '', EMO.pl[it[0]] + ' ' + t('pl.' + it[0]))); b.appendChild(el('small', '', durText(it[1])));
        b.id = 'tm-tile' + i; tiles.appendChild(b);
      });
      var undo = btn('tm-btn', '↩ ' + t('ui.undo'), function () { if (P.settled || !placed.length) return; var it = placed.pop(); tiles.querySelectorAll('button')[p.items.indexOf(it)].disabled = false; tl.blocks(placed.slice()); yesNo.hidden = true; endNote.textContent = ''; }, 'tm-undo');
      stage.appendChild(tl.el); stage.appendChild(tiles); stage.appendChild(undo);
      var endNote = el('p', 'tm-msg'); stage.appendChild(endNote);
      stage.appendChild(yesNo);
      choices(yesNo, ['yes', 'no'], function (x) { return [el('span', 'tm-emoji', x === 'yes' ? '👍' : '👎'), el('small', '', t('ui.' + x))]; });
      P.reveal = (function (r0) { return function () { r0(); placed = p.items.slice(); tl.blocks(placed); yesNo.hidden = false; }; })(P.reveal);
    },
  };
  function durText(n) { var d = C.durOf(n); return t(d.k, d.v); }
  /** A little clock face with one hand (or both) lit: what was wrong in Fix the Clock. */
  function handPic(w) {
    var h = w === 'minute' ? '#141414' : '#FFD23F', m = w === 'hour' ? '#1F9D63' : '#FFD23F';
    return '<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="27" fill="#FFFDF2" stroke="#141414" stroke-width="3"/><line x1="30" y1="30" x2="30" y2="16" stroke="' + (w === 'minute' ? '#C8C3B3' : h) + '" stroke-width="' + (w === 'minute' ? 5 : 7) + '" stroke-linecap="round" transform="rotate(100 30 30)"/><line x1="30" y1="30" x2="30" y2="8" stroke="' + (w === 'hour' ? '#C8C3B3' : m) + '" stroke-width="' + (w === 'hour' ? 3.5 : 5) + '" stroke-linecap="round"/><circle cx="30" cy="30" r="3.5" fill="#141414"/></svg>';
  }

  // ---------------------------------------------------------------- Match the Time: pairs, four at a time
  function showMatch() {
    var R = S.run, c = screen('match');
    var rest = R.problems.slice(R.i), round = rest.slice(0, 4);
    var top = el('div', 'tm-top'); top.appendChild(el('h2', '', t('lv.gm')));
    top.appendChild(el('span', 'tm-note', t('ui.round', { n: Math.floor(R.i / 4) + 1, m: Math.ceil(R.problems.length / 4) })));
    c.appendChild(top); c.appendChild(strip(R));
    P = { p: round[0], tries: 0, hintsUsed: 0, last: null, settled: false };
    var bot = botSays(c, [{ k: 'q.pair' }], 'talk');
    void bot;
    var grid = el('div', 'tm-clocks'), cards = el('div', 'tm-choices');
    var sel = null, state = round.map(function () { return { tries: 0, hints: 0, done: false }; });
    P.feed = el('p', 'tm-feed'); P.feed.setAttribute('role', 'status');
    var clockBtns = round.map(function (p, i) {
      var b = btn('tm-choice', null, function () { if (state[i].done) return; sfx('tap'); sel = i; P.p = p; P.tries = state[i].tries; clockBtns.forEach(function (x, j) { x.style.borderColor = j === i ? 'var(--accent-press)' : ''; x.setAttribute('aria-pressed', String(j === i)); }); });
      b.appendChild(makeClock({ t: p.t, small: true, readout: 'none' }).el);
      b.id = 'tm-mc' + i; b.dataset.t = String(p.t);
      var f = el('figure'); f.appendChild(b); grid.appendChild(f);
      return b;
    });
    var order = C.rng(R.seed * 7 + R.i + 3).shuffle(round.map(function (p, i) { return i; }));
    var cardBtns = order.map(function (i, k) {
      var p = round[i];
      var b = btn('tm-choice' + (p.with === 'words' ? ' tm-words' : ''), timeLabel(p.t, p.with === 'words' && S.band !== 'k2'), function () {
        if (sel === null) { var w = { k: 'q.pair' }; feed([w], 'hintbox'); speak([w]); return; }
        if (state[i].done && i !== sel) return;
        var s0 = state[sel], target = round[sel];
        sfx('tap');
        if (i === sel) {
          s0.done = true; R.res[R.i + sel] = { stars: C.starsFor(true, s0.tries, s0.hints), right: true };
          clockBtns[sel].classList.add('tm-right'); clockBtns[sel].disabled = true; b.classList.add('tm-right'); b.disabled = true;
          sfx('right'); var y = { k: 'tb.yay' + (1 + sel % 4) }; feed([y], 'good'); speak([y]);
          sel = null; afterPair();
        } else {
          s0.tries++;
          var why = C.readWhy(target.t, p.t, S.band);
          sfx('wrong'); shake(b);
          if (s0.tries >= 2) {
            s0.done = true; R.res[R.i + sel] = { stars: 0, right: false };
            clockBtns[sel].classList.add('tm-right'); clockBtns[sel].disabled = true;
            cardBtns.forEach(function (x) { if (x.dataset.i === String(sel)) { x.classList.add('tm-right'); x.disabled = true; } });
            var lines = [{ k: why.k, v: why.v }, { k: 'fb.shown' }]; feed(lines, 'bad'); speak(lines);
            sel = null; afterPair();
          } else { var l2 = [{ k: why.k, v: why.v }]; P.last = why.last; feed(l2, 'bad'); speak(l2); hint.classList.add('tm-lit'); }
        }
      });
      b.dataset.i = String(i); b.id = 'tm-mt' + k;
      cards.appendChild(b);
      return b;
    });
    c.appendChild(grid); c.appendChild(cards); c.appendChild(P.feed);
    var act = el('div', 'tm-actions');
    var hint = btn('tm-btn', '💡 ' + t('ui.hint'), function () {
      if (sel === null) { var w = { k: 'q.pair' }; feed([w], 'hintbox'); speak([w]); return; }
      var s0 = state[sel], hs = C.clockHints(round[sel].t, P.last, S.band), h = hs[Math.min(s0.hints, hs.length - 1)];
      if (s0.hints < 3) s0.hints++; feed([h], 'hintbox'); speak([h]); hint.classList.remove('tm-lit');
    }, 'tm-hint');
    var next = btn('tm-btn tm-go', t('ui.next') + ' ▶', function () { sfx('tap'); R.i += round.length; showProblem(); }, 'tm-next');
    next.hidden = true;
    act.appendChild(hint); act.appendChild(next); c.appendChild(act);
    function afterPair() {
      var sp = MAIN.querySelector('.tm-strip'); if (sp) sp.replaceWith(strip(R));
      report();
      if (state.every(function (x) { return x.done; })) { next.hidden = false; hint.hidden = true; try { next.focus({ preventScroll: true }); } catch (e) { /* gone */ } }
    }
    speak([{ k: 'q.pair' }]);
    focusTop();
  }

  // ---------------------------------------------------------------- the end of a part
  function endPart() {
    var R = S.run, max = R.problems.length * 3;
    var got = R.res.reduce(function (s2, x) { return s2 + (x ? x.stars : 0); }, 0), right = R.res.filter(function (x) { return x && x.right; }).length;
    clearInterval(S.idleTimer);
    var k = key(R.band, R.part), was = SAVE.prog[k];
    SAVE.prog[k] = { best: Math.max(was ? was.best : 0, got), max: max, right: right };
    SAVE.runs[k] = (SAVE.runs[k] || 0) + 1;
    var newBadge = null, newTitle = null;
    if (R.def && R.def.badge && right * 2 >= R.problems.length && !SAVE.badges[R.band + '.' + R.def.badge]) { SAVE.badges[R.band + '.' + R.def.badge] = Date.now(); newBadge = R.def.badge; }
    var tkey = R.band === 'k2' ? 'explorer' : 'master';
    if (!SAVE.titles[tkey] && C.levels(R.band).every(function (id) { return doneOf(R.band, id); })) { SAVE.titles[tkey] = Date.now(); SAVE.open[R.band] = 1; newTitle = tkey; }
    persist();
    var inSet = R.set, last = !inSet || R.set.i >= R.set.item.p.length - 1;
    var c = screen('end');
    c.classList.add('tm-end');
    c.appendChild(el('h2', '', inSet && last ? t('ui.setDone') : t('ui.partDone', { name: { key: 'lv.' + R.part } })));
    var sc = el('div'); c.appendChild(sc);
    if (newTitle) A.mountTitle(sc, { title: newTitle, still: still(), label: t('ti.' + newTitle) });
    else A.mountMastery(sc, { badge: newBadge || (R.def && R.def.badge && SAVE.badges[R.band + '.' + R.def.badge] ? R.def.badge : null), lit: C.levels(R.band).map(function (id) { return !!doneOf(R.band, id); }), still: still() });
    var st = el('div', 'tm-stars'); st.setAttribute('aria-hidden', 'true');
    var three = Math.round(got / Math.max(1, max) * 3);
    for (var i = 0; i < 3; i++) { var x = el('span'); x.innerHTML = A.star(i < three); st.appendChild(x); }
    c.appendChild(st);
    c.appendChild(el('p', 'tm-msg', t('ui.right', { n: right, m: R.problems.length }) + ' · ' + t('ui.stars', { n: got, m: max })));
    var lines = [{ k: 'tb.done' }];
    if (newBadge) { c.appendChild(el('p', 'tm-msg', '🏅 ' + t('ui.badgeNew', { name: { key: 'bd.' + newBadge } }))); lines.push({ k: 'tb.badge' }); }
    if (newTitle) { c.appendChild(el('p', 'tm-msg', '👑 ' + t('ui.titleNew', { name: { key: 'ti.' + newTitle } }))); lines = [{ k: 'tb.' + newTitle }]; }
    botSays(c, lines, 'cheer');
    if (USER.isGuest && (newBadge || newTitle)) c.appendChild(el('p', 'tm-note', '🔒 ' + t('ui.guestKeep')));
    sfx(newBadge || newTitle ? 'badge' : 'win');
    try { if (!still() && B.fx && B.fx.confetti) B.fx.confetti(); } catch (e) { /* no confetti */ }
    var act = el('div', 'tm-actions');
    if (inSet && !last) {
      var s = R.set;
      act.appendChild(btn('tm-btn tm-go', t('ui.nextPart') + ' ▶', function () { sfx('tap'); nextSetPart(s, R); }, 'tm-nextpart'));
    } else {
      if (inSet) finished(R);
      if (!inSet) {
        act.appendChild(btn('tm-btn tm-go', t('ui.again'), function () { sfx('tap'); startPart(R.band, R.part, { seed: 1 + Math.floor(Math.random() * 999998) }); }, 'tm-again'));
        act.appendChild(btn('tm-btn', t('ui.back'), function () { sfx('tap'); showMap(R.band); }, 'tm-back'));
      } else if (S.preview) {
        act.appendChild(btn('tm-btn tm-go', t('ed.backEdit'), function () { sfx('tap'); S.set = null; S.preview = false; ED.keep = true; showEditor(null); }, 'tm-backedit'));
      } else {
        act.appendChild(btn('tm-btn tm-go', t('ui.home'), function () { sfx('tap'); S.set = null; showTitle(); }, 'tm-home2'));
      }
    }
    c.appendChild(act);
    speak(lines);
    if (!inSet) finished(R);
    focusTop();
  }
  /** The end card: BRB.gameOver once a run (a lesson step's end; the credit already came with setProgress). */
  function finished(R) {
    if (S.reported) return;
    S.reported = true;
    var score = R.res.filter(function (x) { return x && x.right; }).length + (R.set ? R.set.score : 0);
    try { if (B.gameOver) B.gameOver({ won: true, score: score }); } catch (e) { /* no SDK */ }
  }

  // ---------------------------------------------------------------- a teacher's set
  function playSet(item, id) {
    S.band = item.b;
    var seed = item.s;
    if (item.d) {
      // a different set for each student: the student's own seed, kept in their save so a reload gives the same set
      seed = id !== 'preview' && SAVE.seeds[id] || 1 + Math.floor(Math.random() * 999998);
      if (id !== 'preview') { SAVE.seeds[id] = seed; persist(); }
    }
    var total = C.setTotal(item, seed);
    S.set = { item: item, id: id, i: 0, done: 0, score: 0, total: total, seed: seed };
    startSetPart();
  }
  function startSetPart() {
    var s = S.set, part = s.item.p[s.i];
    startPart(s.item.b, part, { seed: s.seed, n: s.item.n || undefined, set: s });
  }
  function nextSetPart(s, R) {
    s.done += R.res.filter(Boolean).length;
    s.score += R.res.filter(function (x) { return x && x.right; }).length;
    s.i++;
    startSetPart();
  }

  // ---------------------------------------------------------------- Beat the Clock (3-5): own best time only
  function stopTimer() { if (S.timer) { clearInterval(S.timer); S.timer = 0; } }
  function showBeat() {
    var c = screen('beat');
    var top = el('div', 'tm-top'); top.appendChild(el('h2', '', t('lv.gb'))); top.appendChild(btn('tm-btn', t('ui.back'), function () { sfx('tap'); showMap('35'); }, 'tm-back'));
    c.appendChild(top);
    botSays(c, [{ k: 'tb.intro.gb' }], 'talk');
    c.appendChild(el('p', 'tm-msg', SAVE.beat.best ? t('ui.best', { s: (SAVE.beat.best / 1000).toFixed(1) }) : t('ui.noBest')));
    c.appendChild(el('p', 'tm-note', t('ui.ownBest')));
    var lab = el('label', 'tm-check'), cb = el('input'); cb.type = 'checkbox'; cb.id = 'tm-more'; cb.checked = !!SAVE.beat.more;
    lab.appendChild(cb); var sp = el('span'); sp.appendChild(el('b', '', t('ui.moreTime'))); sp.appendChild(document.createElement('br')); sp.appendChild(el('small', '', t('ui.moreTimeSub'))); lab.appendChild(sp);
    c.appendChild(lab);
    var act = el('div', 'tm-actions');
    act.appendChild(btn('tm-btn tm-go', t('ui.start'), function () { sfx('tap'); SAVE.beat.more = cb.checked; persist(); runBeat(cb.checked); }, 'tm-go'));
    c.appendChild(act);
    focusTop();
  }
  function runBeat(more) {
    var pool = C.levels('35').filter(function (id) { return doneOf('35', id); });
    var g = C.gen('35', 'gb', { seed: 1 + Math.floor(Math.random() * 999998), pool: pool });
    var secs = (more ? 120 : 60), limit = (B.timeFor ? B.timeFor(secs) : secs) * 1000;
    var B2 = { ps: g.problems, i: 0, right: 0, misses: 0, t0: Date.now(), limit: limit, over: false };
    S.beat = B2;
    var c = screen('beatplay');
    var top = el('div', 'tm-top'); top.appendChild(el('h2', '', t('lv.gb'))); var cnt = el('span', 'tm-note'); top.appendChild(cnt); c.appendChild(top);
    var bar = el('div', 'tm-bar'), fill2 = el('i'); bar.appendChild(fill2); c.appendChild(bar);
    var left = el('p', 'tm-note'); c.appendChild(left);
    var stage = el('div', 'tm-stage'); c.appendChild(stage);
    var fb = el('p', 'tm-feed'); c.appendChild(fb);
    function tick() {
      var used = Date.now() - B2.t0, rest = Math.max(0, B2.limit - used);
      fill2.style.width = (rest / B2.limit * 100).toFixed(1) + '%'; bar.classList.toggle('tm-low', rest < B2.limit * 0.25);
      left.textContent = t('ui.timeLeft', { s: Math.ceil(rest / 1000) });
      if (!rest && !B2.over) { B2.over = true; stopTimer(); beatEnd(false); }
    }
    function show() {
      var p = B2.ps[B2.i]; stage.innerHTML = ''; fb.textContent = ''; fb.className = 'tm-feed';
      cnt.textContent = t('ui.problem', { n: B2.i + 1, m: B2.ps.length });
      stage.appendChild(makeClock({ t: p.t, readout: 'none' }).el);
      var g2 = el('div', 'tm-choices');
      p.choices.forEach(function (x, i) {
        var b = choiceBtn(C.digital(x), '', function () {
          if (B2.over) return;
          if (C.mod(x, 720) === C.mod(p.t, 720)) { sfx('right'); B2.right++; B2.i++; if (B2.i >= B2.ps.length) { B2.over = true; stopTimer(); beatEnd(true); } else show(); }
          else { sfx('wrong'); B2.misses++; b.classList.add('tm-wrong'); b.disabled = true; shake(b); var w = C.readWhy(p.t, x, '35'); fb.className = 'tm-feed tm-bad'; fb.textContent = t(w.k, w.v); }
        });
        b.id = 'tm-c' + i; g2.appendChild(b);
      });
      stage.appendChild(g2);
    }
    show(); tick(); stopTimer(); S.timer = setInterval(tick, 200);
  }
  function beatEnd(all) {
    var B2 = S.beat, ms = Date.now() - B2.t0, c = screen('beatend');
    c.classList.add('tm-end');
    var best = false;
    if (all && (!SAVE.beat.best || ms < SAVE.beat.best)) { SAVE.beat.best = ms; best = true; persist(); }
    c.appendChild(el('h2', '', all ? t('ui.beatDone', { s: (ms / 1000).toFixed(1) }) : t('ui.timeUp', { n: B2.right, m: B2.ps.length })));
    var sc = el('div'); c.appendChild(sc);
    if (all) A.mountMastery(sc, { still: still(), lit: C.levels('35').map(function (id) { return !!doneOf('35', id); }) });
    if (best) c.appendChild(el('p', 'tm-msg', '⭐ ' + t('ui.newBest')));
    if (SAVE.beat.best) c.appendChild(el('p', 'tm-msg', t('ui.best', { s: (SAVE.beat.best / 1000).toFixed(1) })));
    c.appendChild(el('p', 'tm-note', t('ui.ownBest')));
    if (all) { sfx('win'); try { if (!still() && B.fx && B.fx.confetti) B.fx.confetti(); } catch (e) { /* none */ } }
    var act = el('div', 'tm-actions');
    act.appendChild(btn('tm-btn tm-go', t('ui.again'), function () { sfx('tap'); runBeat(!!SAVE.beat.more); }, 'tm-again'));
    act.appendChild(btn('tm-btn', t('ui.back'), function () { sfx('tap'); showMap('35'); }, 'tm-back'));
    c.appendChild(act);
    focusTop();
  }

  // ---------------------------------------------------------------- the teacher's editor (a set: band, parts, counts)
  var ED = null;
  function showEditor(from) {
    // from: one of the teacher's saved sets ({ id, title, items }) to edit, or null for a new one
    var it = from && C.cleanItem(from.items && from.items[0]);
    ED = ED && !from && ED.keep ? ED : { item: it || { b: S.band || '35', p: C.levels(S.band || '35'), n: 0, s: 0 }, id: from ? from.id : null, title: from ? from.title || '' : '', saved: !!from };
    ED.keep = false;
    var prevBand = S.band; S.band = null;
    var c = screen('editor', true);
    S.band = prevBand;
    var top = el('div', 'tm-top'); top.appendChild(el('h2', '', t('ed.title'))); top.appendChild(btn('tm-btn', t('ui.back'), function () { sfx('tap'); showTitle(); }, 'tm-back'));
    c.appendChild(top);
    c.appendChild(el('p', 'tm-sub', t('ed.sub')));
    var f1 = el('div', 'tm-field'), l1 = el('label', '', t('ed.name')), inp = el('input', 'tm-in');
    l1.htmlFor = 'tm-name'; inp.id = 'tm-name'; inp.maxLength = 60; inp.placeholder = t('ed.namePh'); inp.value = ED.title;
    inp.addEventListener('input', function () { ED.title = inp.value; ED.saved = false; });
    f1.appendChild(l1); f1.appendChild(inp); c.appendChild(f1);
    var f2 = el('div', 'tm-field'); f2.appendChild(el('span', '', t('ed.band')));
    var bands = el('div', 'tm-bands');
    C.BANDS.forEach(function (band) {
      var b = btn('tm-band' + (ED.item.b === band ? ' tm-on' : ''), null, function () { sfx('tap'); if (ED.item.b === band) return; ED.item = { b: band, p: C.levels(band), n: ED.item.n, s: ED.item.s, d: ED.item.d }; ED.saved = false; ED.keep = true; showEditor(null); }, 'tm-eb-' + band);
      b.setAttribute('aria-pressed', String(ED.item.b === band));
      var pc = el('div'); pc.innerHTML = A.cover(band); b.appendChild(pc); b.appendChild(el('b', '', t('ui.band.' + band)));
      bands.appendChild(b);
    });
    f2.appendChild(bands); c.appendChild(f2);
    var f3 = el('div', 'tm-field'); f3.appendChild(el('span', '', t('ed.parts')));
    var checks = el('div', 'tm-checks');
    C.assignable(ED.item.b).forEach(function (id) {
      var lab = el('label', 'tm-check'), cb = el('input'); cb.type = 'checkbox'; cb.id = 'tm-ep-' + id; cb.checked = ED.item.p.indexOf(id) >= 0;
      cb.addEventListener('change', function () {
        var ps = C.assignable(ED.item.b).filter(function (x) { return x === id ? cb.checked : ED.item.p.indexOf(x) >= 0; });
        ED.item.p = ps; ED.saved = false; paintList();
      });
      lab.appendChild(cb); lab.appendChild(el('span', '', PART_EMO[id] + ' ' + t('lv.' + id))); checks.appendChild(lab);
    });
    f3.appendChild(checks);
    if (ED.item.b === '35') f3.appendChild(el('p', 'tm-note', '⏰ ' + t('ed.noBeat')));
    c.appendChild(f3);
    var f4 = el('div', 'tm-row');
    var cl = el('label', '', t('ed.count')); cl.htmlFor = 'tm-count'; cl.style.fontWeight = '800';
    var sel = el('select', 'tm-select'); sel.id = 'tm-count'; sel.style.width = 'auto';
    [0, 4, 5, 6, 8, 10, 12].forEach(function (n) { var o = el('option', '', n ? String(n) : t('ed.countOwn')); o.value = String(n); if (n === (ED.item.n || 0)) o.selected = true; sel.appendChild(o); });
    sel.addEventListener('change', function () { ED.item.n = +sel.value; ED.saved = false; paintList(); });
    f4.appendChild(cl); f4.appendChild(sel);
    f4.appendChild(btn('tm-btn', '🎲 ' + t('ed.mix'), function () { sfx('tap'); ED.item.s = 1 + Math.floor(Math.random() * 999998); ED.saved = false; paintList(); }, 'tm-mix'));
    c.appendChild(f4);
    var each = el('label', 'tm-check'), ecb = el('input'); ecb.type = 'checkbox'; ecb.id = 'tm-each'; ecb.checked = !!ED.item.d;
    ecb.addEventListener('change', function () { if (ecb.checked) ED.item.d = 1; else delete ED.item.d; ED.saved = false; });
    each.appendChild(ecb); each.appendChild(el('span', '', t('ed.each'))); c.appendChild(each);
    var msg = el('p', 'tm-msg'); msg.id = 'tm-edmsg'; msg.setAttribute('role', 'status');
    var acts = el('div', 'tm-actions');
    acts.appendChild(btn('tm-btn', '▶ ' + t('ed.try'), function () {
      sfx('tap'); var it2 = C.cleanItem(ED.item); if (!it2) { msg.textContent = t('ed.pickPart'); return; }
      ED.keep = true; S.preview = true; playSet(it2, 'preview');
    }, 'tm-try'));
    acts.appendChild(btn('tm-btn tm-go', '💾 ' + t('ed.save'), function () { sfx('tap'); saveSet(msg, share); }, 'tm-save'));
    c.appendChild(acts); c.appendChild(msg);
    var share = el('div'); c.appendChild(share);
    var lh = el('h3', '', t('ed.preview')); c.appendChild(lh);
    var total = el('p', 'tm-note'); c.appendChild(total);
    var listBox = el('div'); c.appendChild(listBox);
    function paintList() {
      listBox.innerHTML = '';
      var it2 = C.cleanItem(ED.item);
      if (!it2) { total.textContent = t('ed.pickPart'); return; }
      total.textContent = t('ed.total', { n: C.setTotal(it2) });
      C.setProblems(it2).forEach(function (x) {
        listBox.appendChild(el('h3', '', PART_EMO[x.part] + ' ' + t('lv.' + x.part)));
        var ol = el('ol', 'tm-plist');
        x.problems.forEach(function (p) { var li = el('li'); li.appendChild(document.createTextNode(describe(p) + ' ')); li.appendChild(el('span', 'tm-ans', '→ ' + answerText(p))); ol.appendChild(li); });
        listBox.appendChild(ol);
      });
    }
    paintList();
    if (ED.saved && ED.id) drawShare(share, ED.id);
    focusTop();
  }
  /** A problem in one line, for the teacher's list: its question with its own numbers. */
  function describe(p) {
    var lines = C.askLines(p).filter(function (x) { return !/^at\.|^tw\./.test(x.k); });
    var s = lines.map(function (x) { return t(x.k, x.v); }).join(' ');
    if (p.type === 'read' || p.type === 'pair') s += ' (' + C.digital(p.t) + ')';
    if (p.type === 'set') s += ' ' + C.digital(p.t);
    if (p.type === 'fix') s = t('q.fix') + ' ' + t('st.' + p.story) + ' ' + C.digital(p.t) + ' (' + C.digital(p.show) + ')';
    if (p.type === 'order') s += ' ' + p.acts.map(function (a) { return t('act.' + a); }).join(', ');
    if (p.type === 'prio') s += ' ' + p.choices.map(function (a) { return t('pl.' + a); }).join(' / ');
    if (p.type === 'sched') s += ' ' + p.items.map(function (a) { return t('pl.' + a[0]) + ' ' + durText(a[1]); }).join(', ');
    return s;
  }
  function answerText(p) {
    var a = C.answerOf(p);
    if (a.time !== undefined) return timeLabel(a.time, false, a.ap);
    if (a.len !== undefined) return durText(a.len);
    if (a.word !== undefined) return a.word === 'yes' || a.word === 'no' || a.word === 'short' || a.word === 'long' ? t('ui.' + a.word) : t('dp.' + a.word);
    if (a.order) return a.order.map(function (x) { return t('act.' + x); }).join(', ');
    if (a.act !== undefined) return t((p.type === 'prio' ? 'pl.' : 'act.') + a.act);
    return '';
  }
  function saveSet(msg, share) {
    var it = C.cleanItem(ED.item);
    if (!it) { msg.textContent = t('ed.pickPart'); return; }
    if (USER.isGuest || B.canSaveSet === false) { msg.textContent = t('ed.saveGuest'); return; }
    if (!B.saveQuestionSet) { msg.textContent = t('ed.offline'); return; }
    msg.textContent = t('ed.saving');
    B.saveQuestionSet([it], ED.id || undefined, { title: (ED.title || '').trim() || undefined }).then(function (r) {
      if (!r || r.error) { msg.textContent = t(r && r.error === 'guest' ? 'ed.saveGuest' : r && r.error === 'full' ? 'ed.saveFull' : r && r.error === 'offline' ? 'ed.offline' : 'ed.saveBad'); return; }
      ED.id = r.id; ED.saved = true; msg.textContent = t('ed.saved');
      drawShare(share, r.id);
    });
  }
  function linkOf(id) { return B.gameUrl ? B.gameUrl + '?chapter=' + id + '&lock=1' : ''; }
  function codeOf(id) { var s = String(id).replace(/^s-/, '').toUpperCase(); return s.slice(0, 5) + ' ' + s.slice(5); }
  function drawShare(box, id) {
    box.innerHTML = '';
    var sec = el('div', 'tm-share'); sec.id = 'tm-share';
    sec.appendChild(el('b', '', t('ed.classCode')));
    var cc = el('div', 'tm-classcode', codeOf(id)); cc.id = 'tm-classcode'; sec.appendChild(cc);
    var link = linkOf(id);
    if (link) {
      var row = el('div', 'tm-row'), li = el('input', 'tm-in tm-grow'); li.id = 'tm-link'; li.readOnly = true; li.value = link; li.style.flex = '1 1 200px';
      li.setAttribute('aria-label', t('ed.link'));
      row.appendChild(li);
      if (B.copy) row.appendChild(btn('tm-btn', '📋 ' + t('ed.copy'), function () { B.copy(link).then(function (ok) { toast(ok ? t('ed.copied') : link); }); }, 'tm-copy'));
      sec.appendChild(row);
      var q = qrCanvas(link); if (q) sec.appendChild(q);
    }
    if (B.canAssign && B.assign) sec.appendChild(btn('tm-btn tm-go', '📚 ' + t('ed.assign'), function () { B.assign('chapter=' + id + '&lock=1'); }, 'tm-assign'));
    if (B.canPrint && B.print) {
      var nl = el('label', '', t('ed.printNote')), note = el('textarea', 'tm-area'); note.id = 'tm-note'; note.maxLength = 300; nl.htmlFor = 'tm-note'; nl.style.fontWeight = '800';
      sec.appendChild(nl); sec.appendChild(note);
      var pr = el('div', 'tm-row'), pmsg = el('p', 'tm-msg'); pmsg.setAttribute('role', 'status');
      pr.appendChild(btn('tm-btn', '🖨️ ' + t('ed.print'), function () { printIt(false, id, note.value, pmsg); }, 'tm-print'));
      if (B.canAssign) pr.appendChild(btn('tm-btn', '🔑 ' + t('ed.printKey'), function () { printIt(true, id, note.value, pmsg); }, 'tm-printkey'));
      sec.appendChild(pr); sec.appendChild(pmsg);
    }
    box.appendChild(sec);
  }
  function printIt(withKey, id, note, msg) {
    var it = C.cleanItem(ED.item); if (!it) return;
    msg.textContent = t('ed.printing');
    var doc = { b: it.b, p: it.p, n: it.n, s: it.s, key: !!withKey, set: id || '' };
    var n2 = String(note || '').trim(); if (n2) doc.note = n2.slice(0, 300);
    B.print(doc).then(function (r) { msg.textContent = r && r.ok ? '' : t('ed.printBad'); });
  }
  function qrCanvas(text) {
    try {
      var q = QR.qr(text, { max: 10 }), n = q.size + 8, px = 6, cv = el('canvas', 'tm-qr'), g;
      cv.width = n * px; cv.height = n * px; cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', t('ed.qr')); cv.id = 'tm-qr';
      g = cv.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#000000';
      for (var y = 0; y < q.size; y++) for (var x = 0; x < q.size; x++) if (q.modules[y][x]) g.fillRect((x + 4) * px, (y + 4) * px, px, px);
      return cv;
    } catch (e) { return null; }
  }
  /** My worksheets: the teacher's saved sets (BRB.mySets), to open, play or delete (asked on the page itself, never in a browser dialog). */
  function showSheets() {
    var c = screen('sheets', true);
    var top = el('div', 'tm-top'); top.appendChild(el('h2', '', t('ed.mine'))); top.appendChild(btn('tm-btn', t('ui.back'), function () { sfx('tap'); showTitle(); }, 'tm-back'));
    c.appendChild(top);
    c.appendChild(btn('tm-btn tm-go', '➕ ' + t('ed.new'), function () { sfx('tap'); ED = null; showEditor(null); }, 'tm-new'));
    var list = el('div', 'tm-sets'); c.appendChild(list);
    list.textContent = t('ui.loading');
    B.mySets().then(function (r) {
      list.textContent = '';
      var sets = (r && r.sets || []).filter(function (s2) { return s2.items && C.cleanItem(s2.items[0]); });
      if (!sets.length) { list.appendChild(el('p', 'tm-note', t('ed.mineNone'))); return; }
      sets.forEach(function (s2) {
        var row = el('div', 'tm-set'), d = el('div'); d.appendChild(el('b', '', s2.title || s2.label || s2.code)); d.appendChild(el('small', '', s2.code + ' · ' + t('ed.problems', { n: C.setTotal(C.cleanItem(s2.items[0])) })));
        row.appendChild(d);
        row.appendChild(btn('tm-btn', t('ed.open'), function () { sfx('tap'); ED = null; showEditor(s2); }));
        var del = btn('tm-btn', t('ed.delete'), function () {
          var ask = el('div', 'tm-row'); ask.appendChild(el('span', 'tm-grow', t('ed.deleteAsk')));
          ask.appendChild(btn('tm-btn tm-go', t('ed.deleteYes'), function () { B.deleteQuestionSet(s2.id).then(function () { row.remove(); }); }));
          ask.appendChild(btn('tm-btn', t('ed.keep'), function () { ask.remove(); del.hidden = false; }));
          del.hidden = true; row.appendChild(ask);
        });
        row.appendChild(del);
        list.appendChild(row);
      });
    });
    focusTop();
  }

  // ---------------------------------------------------------------- test handles (the browser tests and the covers)
  window.__brbTest = Object.assign(window.__brbTest || {}, {
    tmState: function () {
      var R = S.run;
      return {
        screen: S.screen, band: S.band, part: R && R.part, i: R && R.i, n: R && R.problems.length, settled: !!(P && P.settled), tries: P && P.tries,
        problem: P && P.p ? JSON.parse(JSON.stringify(P.p)) : null, res: R ? JSON.parse(JSON.stringify(R.res)) : [], feed: P && P.feed ? P.feed.textContent : '',
        clock: P && P.clock ? P.clock.get() : S.free ? S.free.get() : null, spoken: SPOKEN.slice(), save: JSON.parse(JSON.stringify(SAVE)), voice: VOICE.ok,
        set: S.set ? { i: S.set.i, total: S.set.total, done: S.set.done } : null, beat: S.beat ? { i: S.beat.i, over: S.beat.over } : null,
      };
    },
    tmAnswer: function (a) { answer(a); },
    tmRight: function () {
      var p = P.p, a = C.answerOf(p);
      if (p.type === 'fix') {
        if (P.stage === 1) answer({ t: C.mod(p.t, 720), pm: false });
        var w = ['minute', 'hour', 'both'].indexOf(C.fixWhat(p.show, p.t, p.off)), b = document.getElementById('tm-w' + w); if (b) b.click();
        return;
      }
      if (p.type === 'el' && p.ask === 'd') return answer(a.len);
      if (a.time !== undefined) return answer(p.type === 'read' || p.type === 'pair' ? C.mod(a.time, 720) : { t: C.mod(a.time, 720), pm: C.isPm(a.time) });
      answer(a.len !== undefined ? a.len : a.word !== undefined ? a.word : a.order || a.act);
    },
    tmStart: function (band, part, seed) { startPart(band, part, { seed: seed || 0 }); showProblem(); },
    tmMap: function (band) { S.band = band; showMap(band); },
    tmVoice: function (on) { VOICE.ok = !!on; paintHear(); },
  });
  begin();
})();
