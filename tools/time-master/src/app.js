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
    act: { wake: '⏰', brush: '🪥', breakfast: '🥣', school: '🏫', play: '🧸', dinner: '🍝', bath: '🛁', bed: '🛏️', home: '🏠', park: '🛝', sunset: '🌇', stars: '🌟' },
    dp: { morning: '🌅', afternoon: '☀️', evening: '🌆', night: '🌙' },
    sl: { song: '🎵', teeth: '🪥', sneeze: '🤧', shoes: '👟', handwash: '🧼', schoolday: '🏫', sleep: '😴', movie: '🎬', trip: '🚗', garden: '🌻' },
    ps: { dress: '👕', breakfast: '🥣', pack: '🎒', teeth: '🪥', dog: '🐶', shoes: '👟', snack: '🍎' },
    tv: { walk: '🚶', bike: '🚲', car: '🚗', bus: '🚌', toBus: '🚶', fromCar: '🚶' },
    pa: { soccer: '⚽', dentist: '🦷', party: '🎂', movie: '🎬', library: '📚', bus: '🚏', swim: '🏊', grandma: '🏡', piano: '🎹', zoo: '🦒' },
    pl: { homework: '📚', snack: '🍎', reading: '📖', game: '🎲', chores: '🧹' },
    ev: { dinner: '🍽️', show: '📺', friend: '👋' },
  };
  var PART_EMO = { k1: '🕒', k2: '🕞', k3: '🌗', k4: '🧩', l1: '🕒', l2: '🕘', l3: '⏱️', l4: '⏳', l5: '🗓️', l6: '🧭', gm: '🔗', gf: '🔧', gr: '🚌', gb: '⏰' };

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
  // does, nothing is spoken and no speaker button shows: the pictures, icons and big targets carry K-2. One line is
  // asked about: the SDK sends one POST /api/tts (check) per line, and every check of a registered line answers the same
  // (the game, the language and its switch), so a second line only made the opening screen call /api/tts twice.
  var VOICE = { ok: false, asked: false };
  function voiceCheck() {
    if (VOICE.asked || !B.aiVoiceCheck) return;
    VOICE.asked = true;
    try { Promise.resolve(B.aiVoiceCheck([said('tb.hi')], { lang: LANG })).then(function (ok) { VOICE.ok = !!ok; document.documentElement.dataset.voice = ok ? 'on' : 'off'; paintHear(); }, function () { /* no voice */ }); } catch (e) { /* no voice */ }
  }
  var SPOKEN = [];   // every line spoken (the tests read it)
  var botEls = [];
  // One voice at a time, and never a backlog: every new line (or set of lines) stops what was being said and what was
  // waiting, through the shared path (BRB.stopSpeaking); lines waiting for a screen to settle (BRB.afterSpeech) are
  // cancelled when the screen changes. SPEECH.gen tells a line's late onend that it is stale.
  var SPEECH = { gen: 0, wait: null };
  function hush() {
    SPEECH.gen++;
    if (SPEECH.wait) { try { SPEECH.wait(); } catch (e) { /* gone */ } SPEECH.wait = null; }
    try { if (B.stopSpeaking) B.stopSpeaking(); } catch (e) { /* no speech */ }
  }
  /** Time Bot says these lines (each { k, v }), one after the other. */
  function speak(lines, force) {
    lines = (lines || []).filter(function (x) { return x && x.k; });
    if (!lines.length) return;
    lines.forEach(function (x) { SPOKEN.push({ k: x.k, text: said(x.k, x.v) }); });
    if (!VOICE.ok || !B.speak || (B.sfx && B.sfx.muted)) return;
    if (!force && S.band !== 'k2') return;
    hush();
    var gen = SPEECH.gen, idle = function () { if (gen === SPEECH.gen) pose('idle'); };
    try {
      pose('talk');
      lines.forEach(function (x, i) {
        B.speak(said(x.k, x.v), { lang: LANG, voice: 'friendly', ai: 'only', queue: i > 0, onend: i === lines.length - 1 ? idle : undefined, onfail: idle });
      });
    } catch (e) { pose('idle'); }
  }
  /** Say these now, or once the line still being said is over (the last problem's praise: BRB.afterSpeech), unless
   *  the screen changes or the student acts first (then they are dropped, never queued up behind). */
  function speakSoon(lines) {
    var busy = false; try { busy = !!(B.speaking && B.speaking()); } catch (e) { /* no speech */ }
    if (!busy || !B.afterSpeech) { speak(lines); return; }
    var gen = SPEECH.gen;
    SPEECH.wait = B.afterSpeech(function () { SPEECH.wait = null; if (gen === SPEECH.gen) speak(lines); }, { max: 4000 });
  }
  function pose(p) { botEls.forEach(function (b) { if (b.isConnected) b.innerHTML = A.bot(p); }); }
  function paintHear() { document.querySelectorAll('.tm-hear').forEach(function (b) { b.hidden = !VOICE.ok; }); }

  // ---------------------------------------------------------------- small DOM helpers
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function btn(cls, text, fn, id) { var b = el('button', cls, text); b.type = 'button'; if (id) b.id = id; if (fn) b.addEventListener('click', fn); return b; }
  /**
   * A button for quick taps in a row (Order your day's pictures): a touch or pen counts when it lifts (pointerup), not
   * on the browser's click. A child's fingers often overlap (the next finger lands before the last one lifts), and the
   * browser then makes no click for any of them, so every tap after the first was lost. The click after a touch that
   * already counted is skipped; a mouse and the keyboard still use the click.
   */
  function onTap(b, fn) {
    var downs = {}, counted = 0;
    b.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') downs[e.pointerId] = [e.clientX, e.clientY]; });
    b.addEventListener('pointercancel', function (e) { delete downs[e.pointerId]; });
    b.addEventListener('pointerup', function (e) {
      var d = downs[e.pointerId]; delete downs[e.pointerId];
      if (!d || b.disabled || Math.abs(e.clientX - d[0]) > 14 || Math.abs(e.clientY - d[1]) > 14) return;   // a scroll, not a tap
      counted = Date.now(); fn();
    });
    b.addEventListener('click', function () { if (Date.now() - counted < 800) return; fn(); });
    return b;
  }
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
  function screen(name, wide, keepVoice) {
    // a new screen starts clean: no voice still talking or waiting (the next problem lets the last praise finish, then
    // speaks: speakSoon), no old feedback read out, no toast, no problem
    if (keepVoice) { SPEECH.gen++; if (SPEECH.wait) { try { SPEECH.wait(); } catch (e) { /* gone */ } SPEECH.wait = null; } } else hush();
    clearInterval(S.idleTimer); P = null;
    sayBox.textContent = ''; toastBox.hidden = true; clearTimeout(toastTimer);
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
  ['prog', 'sets', 'badges', 'titles', 'open', 'seeds', 'runs', 'cur'].forEach(function (k) { if (!SAVE[k] || typeof SAVE[k] !== 'object') SAVE[k] = {}; });
  // a save from before a teacher's set kept its own record could hold a set's max under a level's best ("23 of 12")
  SAVE.prog = C.repairProg(SAVE.prog);
  if (!SAVE.beat || typeof SAVE.beat !== 'object') SAVE.beat = {};
  function persist() { try { if (B.storage) B.storage.set(SAVE_KEY, SAVE); } catch (e) { /* the save is full or off */ } }
  var key = function (band, part) { return band + '.' + part; };
  /** The part's own record (free play: its best of its own problems), the one the map shows. */
  var doneOf = function (band, part) { return SAVE.prog[key(band, part)] || null; };
  /** Played to the end, in free play or in a teacher's set: what opens the next part and lights the mastery row. */
  var reached = function (band, part) { return !!(doneOf(band, part) || SAVE.sets[key(band, part)]); };
  function canEnter(band, part) {
    if (SAVE.open[band]) return true;
    var by = C.unlockedBy(band, part);
    return !by || reached(band, by);
  }

  // ---------------------------------------------------------------- state
  var S = { screen: '', band: SAVE.band === 'k2' || SAVE.band === '35' ? SAVE.band : null, set: null, run: null, timer: 0, reported: false };

  // ---------------------------------------------------------------- the clock (one component: free clock, set, fix, real life)
  var NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  /**
   * An analogue clock. o: { t (0 to 719, or 0 to 1439 with ap), live (draggable), step (what the minute hand snaps
   * to on release: C.stepFor, one minute everywhere), small, off (the hour
   * hand turned away: Fix the Clock), ap (an AM/PM chip; the time is then 0 to 1439), readout ('live': the digital time
   * and the words; 'yours': "Your clock says 6:30", live as the hands move, apart from the target, hidden behind a
   * "Show my time" button (it would give the answer away) until pressed or the answer is settled; 'after': hidden
   * until the answer is settled; 'none'), words, onChange(t) }. -> { el, get(), set(t), touched(), reveal(), ans() }
   * The clock's state (st) lives here, outside paint(): paint only draws it, so a redraw never moves a hand.
   *   - st.t is the time (always on the step); st.disp is where the hands are drawn while a finger turns one (exactly
   *     under it, unrounded) and while it eases back onto st.t after the release; null draws st.t.
   *   - st.sel is the hand that moves: the one last pressed (or chosen with H, M or Tab). It is lit (a gold glow with
   *     an outline, a thicker stroke, and drawn on top) from the first press, or while the clock has the keys' focus.
   */
  function makeClock(o) {
    o = o || {};
    var k2 = S.band === 'k2', step = o.step || 1, PER = o.ap ? 1440 : 720;
    var st = { t: C.mod(o.t || 0, PER), off: o.off || 0, touched: false, sel: 'minute', drag: null, raw: 0, disp: null, anim: 0 };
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
    /**
     * A hand pointing at 12 (rotated into place): a shaft, then an arrowhead whose tip is the hand's end, in three
     * layers (an ink outline and a gold glow, shown when it is the chosen hand, then the hand itself), and a wide
     * invisible grab area along it. w: the shaft's width, base: where the head begins, tip, half: the head's half width.
     */
    function mkHand(cls, w, base, tip, half, hit) {
      var g = svgEl('g', { class: 'tm-hand ' + cls }), head = '100,' + tip + ' ' + (100 + half) + ',' + base + ' 100,' + (base - 3) + ' ' + (100 - half) + ',' + base;
      var parts = {};
      [['tm-ho', w + 9, 9], ['tm-hg', w + 5, 5], ['tm-hb', w, 2]].forEach(function (L) {
        var lg = svgEl('g', { class: L[0] });
        var sh = svgEl('line', { x1: 100, y1: 108, x2: 100, y2: base - 1, 'stroke-width': L[1], 'stroke-linecap': 'round' });
        var hd = svgEl('polygon', { points: head, 'stroke-width': L[2], 'stroke-linejoin': 'round', class: 'tm-head' });
        lg.appendChild(sh); lg.appendChild(hd); g.appendChild(lg); parts[L[0]] = { sh: sh, hd: hd, w: L[1], hw: L[2] };
      });
      g.appendChild(svgEl('line', { x1: 100, y1: hit[0], x2: 100, y2: hit[1], class: 'tm-hit', 'stroke-width': hit[2] }));
      g._b = parts['tm-hb'];
      return g;
    }
    var hh = mkHand('tm-hand-h', k2 ? 11 : 9, k2 ? 66 : 64, k2 ? 44 : 46, k2 ? 14 : 12, [100, 46, 44]);
    var mh = mkHand('tm-hand-m', k2 ? 7 : 5, k2 ? 38 : 36, 14, k2 ? 11 : 9, [58, 16, 40]);
    var cap = svgEl('circle', { cx: 100, cy: 100, r: 7, fill: '#FFD23F', stroke: '#141414', 'stroke-width': 2.5, class: 'tm-cap' });
    [hh, mh, cap].forEach(function (x) { svg.appendChild(x); });
    box.appendChild(svg);
    var read = el('div', 'tm-readout'), dig = el('span', 'tm-digital'), apBtn = null, words = el('p', 'tm-words-out');
    var showRead = o.readout || 'live';
    // 'yours': hidden (st.shown false) until "Show my time"; "Hide" hides it again; the slider then says where the
    // hands are, never the time
    var showBtn = null;
    st.shown = showRead !== 'yours';
    if (showRead === 'yours') {
      read.classList.add('tm-yours'); read.appendChild(el('span', 'tm-yours-l', t('ui.yourClock'))); dig.id = 'tm-yours'; dig.setAttribute('aria-live', 'polite');
      read.id = (o.idp || 'tm') + '-yoursbox'; read.hidden = true;
      showBtn = btn('tm-btn tm-showtime', '', function () { sfx('tap'); showMine(!st.shown); }, (o.idp || 'tm') + '-showtime');
      showBtn.setAttribute('aria-controls', read.id);
    }
    read.appendChild(dig);
    function showMine(on) {
      st.shown = on; read.hidden = !on;
      if (showBtn) { showBtn.textContent = on ? '🙈 ' + t('ui.hideTime') : '👀 ' + t('ui.showTime'); showBtn.setAttribute('aria-expanded', String(on)); }
      paintAria();
    }
    if (showBtn) showMine(false);
    if (o.ap) {
      apBtn = btn('tm-ap', '', function () { sfx('tap'); st.t = C.mod(st.t + 720, 1440); st.touched = true; paint(); if (o.onChange) o.onChange(st.t); });
      apBtn.setAttribute('aria-label', t('ui.apTap')); apBtn.title = t('ui.apTap');
      read.appendChild(apBtn);
    }
    if (showRead !== 'none') { if (showBtn) box.appendChild(showBtn); box.appendChild(read); if (o.words) box.appendChild(words); }
    if (showRead === 'after') { read.style.visibility = 'hidden'; words.style.visibility = 'hidden'; }
    /** The chosen hand: lit, a thicker stroke, and drawn over the other one (so it is the one seen where they cross). */
    function paintSel() {
      if (!o.live) return;
      [[hh, 'hour'], [mh, 'minute']].forEach(function (x) {
        var on = !st.locked && st.sel === x[1], b = x[0]._b;
        x[0].classList.toggle('tm-sel', on);
        b.sh.setAttribute('stroke-width', on ? b.w + 3 : b.w); b.hd.setAttribute('stroke-width', on ? b.hw + 3 : b.hw);
      });
      svg.insertBefore(st.sel === 'hour' ? hh : mh, cap);
    }
    /** Where the hands point, in numbers: the short hand near the hour it has passed, the long hand on (or near) a
     *  number. What a hidden readout's slider says, so it never says the time. */
    function handsText() {
      var hn = Math.floor(C.mod(C.handAngles(st.t, st.off).hour, 360) / 30) || 12, m = C.minute(st.t), mn = Math.round(m / 5) % 12 || 12;
      return t(m % 5 ? 'ui.ariaHandsNear' : 'ui.ariaHandsOn', { h: hn, n: mn });
    }
    function paintAria() {
      if (!o.live) return;
      var m = C.minute(st.t), h = C.h12(st.t);
      if (st.sel === 'hour') {
        svg.setAttribute('aria-label', t('ui.hourHand')); svg.setAttribute('aria-valuemin', '1'); svg.setAttribute('aria-valuemax', '12'); svg.setAttribute('aria-valuenow', String(h));
        svg.setAttribute('aria-valuetext', st.shown ? t('ui.ariaHour', { h: h, time: timeLabel(st.t, false, o.ap) }) : handsText());
      } else {
        svg.setAttribute('aria-label', t('ui.minuteHand')); svg.setAttribute('aria-valuemin', '0'); svg.setAttribute('aria-valuemax', '59'); svg.setAttribute('aria-valuenow', String(m));
        svg.setAttribute('aria-valuetext', st.shown ? t(m === 1 ? 'ui.ariaMin1' : 'ui.ariaMin', { m: m, time: timeLabel(st.t, false, o.ap) }) : handsText());
      }
    }
    function paint() {
      var ang = st.disp || C.handAngles(st.t, st.off);
      hh.setAttribute('transform', 'rotate(' + ang.hour + ' 100 100)');
      mh.setAttribute('transform', 'rotate(' + ang.minute + ' 100 100)');
      svg.dataset.hour = String(Math.round(ang.hour * 100) / 100); svg.dataset.minute = String(Math.round(ang.minute * 100) / 100);
      // a short hand that is off its hour shows no hour (the clock is wrong, and a readout can't say which hour it means)
      dig.textContent = st.off ? '?:' + C.pad(C.minute(st.t)) : C.digital(st.t);
      if (apBtn) apBtn.textContent = T[C.isPm(st.t) ? 'w.pm' : 'w.am'];
      words.textContent = C.phrase(st.t, T) + (o.ap ? ' ' + T['dpi.' + C.dayPartOf(st.t)] : '');
      if (!o.live) svg.setAttribute('aria-label', t('ui.clock', { time: C.digital(st.t) }));
      paintSel(); paintAria();
    }
    /** After a release: the hands ease from where the finger left them onto the time (150 ms; at once when still).
     *  Also how a near answer's hands go to the exact answer (glide, 350 ms). */
    function settle(dur) {
      if (st.anim) { cancelAnimationFrame(st.anim); st.anim = 0; }
      var from = st.disp, to = C.handAngles(st.t, st.off);
      if (!from || still() || !window.requestAnimationFrame) { st.disp = null; paint(); return; }
      var gap = function (x, y) { var d = C.mod(y - x, 360); return d > 180 ? d - 360 : d; };
      var dm = gap(from.minute, to.minute), dh = gap(from.hour, to.hour), t0 = 0, DUR = dur || 150;
      var frame = function (now) {
        if (!t0) t0 = now;
        var k = Math.min(1, (now - t0) / DUR), e = 1 - (1 - k) * (1 - k) * (1 - k);
        if (k >= 1) { st.anim = 0; st.disp = null; paint(); return; }
        st.disp = { minute: C.mod(from.minute + dm * e, 360), hour: C.mod(from.hour + dh * e, 360) }; paint();
        st.anim = requestAnimationFrame(frame);
      };
      st.anim = requestAnimationFrame(frame);
    }
    function stopAnim() { if (st.anim) { cancelAnimationFrame(st.anim); st.anim = 0; } st.disp = null; }
    if (o.live) {
      svg.setAttribute('tabindex', '0'); svg.setAttribute('role', 'slider'); svg.setAttribute('aria-keyshortcuts', 'H M');
      var keysNote = el('span', 'sr', t('ui.handKeys')); keysNote.id = (o.idp || 'tm') + '-keys'; box.appendChild(keysNote);
      svg.setAttribute('aria-describedby', keysNote.id);
      var at = function (e) {
        var b = svg.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 200 - 100, y = (e.clientY - b.top) / b.height * 200 - 100;
        return { deg: C.mod(Math.atan2(y, x) * 180 / Math.PI + 90, 360), r: Math.sqrt(x * x + y * y) / 94 };
      };
      var move = function (deg) {
        var before = st.t, r = C.handDrag(st.t, st.drag, st.raw, deg, st.drag === 'minute' ? step : 1, PER);
        // the short hand left off its hour (Fix the Clock) stays where it is until the short hand itself is moved
        st.raw = r.raw; st.t = r.t; if (st.drag === 'hour') st.off = 0; st.touched = true;
        st.disp = { minute: r.ang.minute, hour: st.drag === 'minute' ? C.mod(r.ang.hour + st.off, 360) : r.ang.hour };
        paint();
        if (o.onChange && before !== st.t) o.onChange(st.t);
      };
      svg.addEventListener('pointerdown', function (e) {
        if (e.button !== undefined && e.button > 0) return;
        e.preventDefault();
        stopAnim();
        var p = at(e);
        // the press chooses the hand (near the middle or along the short hand: the short one; out to the rim: the long
        // one), and it stays chosen, lit, until the other is pressed
        st.drag = C.handFor(st.t, p.deg, p.r, st.off); st.sel = st.drag;
        // the drag starts from where the hand is drawn (Fix the Clock's hour hand may stand off its hour)
        st.raw = st.drag === 'hour' ? st.t * 0.5 + st.off : st.t * 6;
        svg.classList.add('tm-picked'); svg.classList.add('tm-by-ptr'); svg.classList.add('tm-grab-' + st.drag);
        try { svg.setPointerCapture(e.pointerId); } catch (x) { /* an old browser */ }
        try { svg.focus({ preventScroll: true }); } catch (x) { /* gone */ }
        move(p.deg);
      });
      svg.addEventListener('pointermove', function (e) { if (!st.drag) return; e.preventDefault(); move(at(e).deg); });
      var end = function () { if (!st.drag) return; svg.classList.remove('tm-grab-' + st.drag); st.drag = null; settle(); };
      svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end); svg.addEventListener('lostpointercapture', end);
      // the keys: the arrows move the chosen hand (the long hand a minute, five with Shift; the short hand an hour, its
      // minutes kept); Page Up and Down an hour; H and M choose the hand, and Tab goes from the long hand to the short
      // one (Shift+Tab back) before it leaves the clock
      var choose = function (h) { st.sel = h; svg.classList.add('tm-picked'); paintSel(); paintAria(); };
      svg.addEventListener('keydown', function (e) {
        svg.classList.remove('tm-by-ptr');
        if (e.key === 'h' || e.key === 'H' || e.key === 'm' || e.key === 'M') { choose(/h/i.test(e.key) ? 'hour' : 'minute'); e.preventDefault(); return; }
        if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey && (e.shiftKey ? st.sel === 'hour' : st.sel === 'minute')) { choose(e.shiftKey ? 'minute' : 'hour'); e.preventDefault(); return; }
        var dir = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 60, PageDown: -60 }[e.key];
        if (!dir) return;
        e.preventDefault(); stopAnim();
        var d = Math.abs(dir) === 60 || st.sel === 'hour' ? 60 * Math.sign(dir) : dir * step * (e.shiftKey ? 5 : 1);
        var before = st.t;
        st.t = C.mod(Math.abs(d) === 60 ? st.t + d : Math.round((st.t + d) / step) * step, PER); if (Math.abs(d) === 60) st.off = 0; st.touched = true;
        paint(); if (o.onChange && before !== st.t) o.onChange(st.t);
      });
    } else {
      svg.setAttribute('role', 'img');
    }
    paint();
    return {
      el: box, svg: svg,
      get: function () { return st.t; },
      set: function (x, keepOff, touch) { stopAnim(); st.t = C.mod(x, PER); if (!keepOff) st.off = 0; if (touch) st.touched = true; paint(); },
      /** Ease the hands to a time (a near answer taken: the hands go to the exact answer). */
      glide: function (x) { var from = st.disp || C.handAngles(st.t, st.off); stopAnim(); st.disp = from; var before = st.t; st.t = C.mod(x, PER); st.off = 0; settle(350); if (o.onChange && before !== st.t) o.onChange(st.t); },
      touched: function () { return st.touched; },
      sel: function () { return st.sel; },
      reveal: function () { read.style.visibility = ''; words.style.visibility = ''; if (showBtn) { showMine(true); showBtn.hidden = true; } },
      ans: function () { var a = { t: C.mod(st.t, 720), pm: o.ap ? C.isPm(st.t) : false }; if (st.off) a.off = 1; return a; },
      lock: function () { st.locked = true; paint(); svg.classList.remove('tm-live'); svg.classList.remove('tm-picked'); svg.removeAttribute('tabindex'); svg.style.pointerEvents = 'none'; },
    };
  }
  /** A digital clock face, drawn (not a readout): the time a digital-reading problem shows. */
  function digiFace(x, small, ap) {
    var f = el('div', 'tm-digi' + (small ? ' tm-digi-s' : ''));
    f.setAttribute('role', 'img'); f.setAttribute('aria-label', t('ui.digiClock', { time: timeLabel(x, false, ap) }));
    var s = el('span', 'tm-digi-t', C.digital(x)); s.setAttribute('aria-hidden', 'true'); f.appendChild(s);
    if (ap) { var a = el('span', 'tm-digi-ap', T[C.isPm(x) ? 'w.pm' : 'w.am']); a.setAttribute('aria-hidden', 'true'); f.appendChild(a); }
    return f;
  }

  // ---------------------------------------------------------------- the timeline (elapsed time, schedules, leaving on time)
  /**
   * A time line over a window [w0, w1] (minutes after midnight), hour marks labeled. o: { a, b (the start and end
   * markers; null to hide one), drag: the markers that move ('a', 'b', 'ab' or ''), step (5), blocks: [[label,
   * minutes]] laid from a, by (a deadline mark), showLen (the length in words; false hides it until showLen()),
   * onChange(a, b), idp, apEnds (AM or PM on both end labels and on 12:00: free play, whose window moves) }.
   * -> { el, set(a, b), showLen(), blocks(list), get(), win(w0, w1) (a new window; markers that no longer fit are
   * centered in it, their length kept), getWin() }
   * Every marker drags by pointer, touch and keys (each is a slider). The shaded band is clipped to the track, an end
   * before the start says so (never a length from round the clock), and labels that would touch are stacked.
   */
  function makeTimeline(o) {
    var w0 = o.w0, w1 = o.w1, step = o.step || 5, W = 420, x0 = 26, x1 = 394, showLen = o.showLen !== false, idp = o.idp || 'tm-tl';
    var LINE = 76, ROWS = [14, 35];
    var box = el('div', 'tm-tl'), svg = svgEl('svg', { viewBox: '0 0 420 128' });
    box.appendChild(svg);
    var len = el('p', 'tm-tl-len'), cross = el('p', 'tm-tl-cross-note');
    len.setAttribute('aria-live', 'polite');
    box.appendChild(len); box.appendChild(cross);
    var a = o.a, b = o.b, list = o.blocks || [], drags = o.drag || '', blocksMode = !!o.blocks;
    var clampX = function (x) { return Math.max(x0, Math.min(x1, x)); };
    var X = function (tt) { return clampX(x0 + (tt - w0) / (w1 - w0) * (x1 - x0)); };
    // a time as the line places it: one that is earlier than the window by a day (a window past midnight) moves on
    var onLine = function (tt) { return tt < w0 && tt + 1440 <= w1 ? tt + 1440 : tt; };
    var marks = {};
    // a label's width: measured once the line is on the page, else a generous guess (a phone's font may be wider)
    var widths = {};
    function textW(s2, size) {
      var k = size + '|' + s2;
      if (widths[k]) return widths[k];
      if (svg.isConnected && svg.getBoundingClientRect().width) {
        try {
          var probe = svgEl('text', { x: 0, y: -50, 'font-size': size }); probe.textContent = s2; svg.appendChild(probe);
          var wd = probe.getComputedTextLength(); svg.removeChild(probe);
          if (wd > 0) return (widths[k] = wd + 2);
        } catch (e) { /* guess */ }
      }
      return s2.length * size * 0.62 + 2;
    }
    function labelRows(items) {
      // items: [{ x, text }] -> each with its row (0 the lower, nearer the line; 1 above), so no two in a row touch
      var placed = [[], []];
      items.slice().sort(function (p, q) { return p.x - q.x; }).forEach(function (it) {
        var w = textW(it.text, 15) + 10;
        it.x = Math.max(x0 - 18 + w / 2, Math.min(W - w / 2, it.x));
        for (var r = 0; r < placed.length; r++) {
          if (placed[r].every(function (q) { return Math.abs(q.x - it.x) >= (q.w + w) / 2; })) { it.row = r; placed[r].push({ x: it.x, w: w }); return; }
        }
        it.row = 1; placed[1].push({ x: it.x, w: w });
      });
      return items;
    }
    function paint() {
      svg.innerHTML = '';
      var clip = svgEl('clipPath', { id: idp + '-clip' }); clip.appendChild(svgEl('rect', { x: x0, y: 0, width: x1 - x0, height: 128 }));
      var defs = svgEl('defs', {}); defs.appendChild(clip); svg.appendChild(defs);
      var track = svgEl('g', { 'clip-path': 'url(#' + idp + '-clip)' });
      svg.appendChild(svgEl('line', { x1: x0, y1: LINE, x2: x1, y2: LINE, class: 'tm-tl-line', 'stroke-width': 4, 'stroke-linecap': 'round' }));
      svg.appendChild(track);
      var every = Math.max(1, Math.ceil((w1 - w0) / 60 / 5)), axis = [];
      for (var m = Math.ceil(w0 / 5) * 5; m <= w1; m += 5) {
        var big = m % 60 === 0, mid = m % 30 === 0, x = X(m);
        if (!big && !mid && w1 - w0 > 240) continue;
        svg.appendChild(svgEl('line', { x1: x, y1: big ? LINE - 14 : mid ? LINE - 8 : LINE - 4, x2: x, y2: big ? LINE + 14 : mid ? LINE + 8 : LINE + 4, class: 'tm-tl-line', 'stroke-width': big ? 3 : 1.5 }));
        if (big && ((m - w0) / 60) % every === 0) {
          // the hour's label, kept inside the picture (the first one carries AM or PM, so it is the widest)
          var apHere = m === w0 || (o.apEnds && (m === w1 || C.mod(m, 720) === 0));
          axis.push({ m: m, lab: C.digital(C.mod(m, 1440)) + (apHere ? ' ' + T[C.isPm(m) ? 'w.pm' : 'w.am'] : ''), x: x, keep: m === w0 || m === w1 });
        }
      }
      // the hour labels: inside the picture, and one that would touch the one before it is left out (never an end)
      var shown = [];
      axis.forEach(function (it) {
        var half = textW(it.lab, 14) / 2 + 3; it.x = Math.max(half, Math.min(W - half, it.x)); it.half = half;
        var prev = shown[shown.length - 1];
        if (prev && prev.x + prev.half > it.x - it.half) { if (!it.keep) return; if (!prev.keep) shown.pop(); }
        shown.push(it);
      });
      shown.forEach(function (it) { var tx = svgEl('text', { x: it.x, y: LINE + 34, 'text-anchor': 'middle', 'font-size': 14, class: 'tm-tl-hr' }); tx.textContent = it.lab; svg.appendChild(tx); });
      var A = a == null ? null : onLine(a), Bt = b == null ? null : onLine(b), n = null;
      if (list.length) {
        var at0 = A, colors = ['#66C792', '#5AA9D6', '#FFD23F', '#F28C6B', '#9B8CE0'];
        list.forEach(function (it, i) {
          var xa = X(at0), xb = X(at0 + it[1]);
          track.appendChild(svgEl('rect', { x: xa, y: 44, width: Math.max(2, xb - xa), height: 26, rx: 5, fill: colors[i % colors.length], stroke: '#141414', 'stroke-width': 1.5 }));
          var lt = svgEl('text', { x: (xa + xb) / 2, y: 62, 'text-anchor': 'middle', 'font-size': 12 }); lt.textContent = EMO.pl[it[0]] || ''; track.appendChild(lt);
          at0 += it[1];
        });
        Bt = A + list.reduce(function (s2, x) { return s2 + x[1]; }, 0); b = Bt;
      } else if (A != null && Bt != null) {
        n = Bt - A;
        if (n > 0) track.appendChild(svgEl('rect', { x: X(A), y: LINE - 12, width: Math.max(0, X(Bt) - X(A)), height: 24, class: 'tm-tl-span', rx: 4 }));
      }
      var hm = A != null && Bt != null && !list.length && n > 0 ? C.hourMarks(A, Bt) : [];
      hm.forEach(function (h) { var x = X(onLine(h) < A ? onLine(h) + 1440 : onLine(h)); track.appendChild(svgEl('line', { x1: x, y1: LINE - 26, x2: x, y2: LINE + 20, class: 'tm-tl-cross', 'stroke-width': 3, 'stroke-dasharray': '5 3' })); });
      var labels = [];
      if (o.by != null) {
        var xb2 = X(o.by);
        svg.appendChild(svgEl('line', { x1: xb2, y1: 40, x2: xb2, y2: LINE + 20, stroke: '#C8432F', 'stroke-width': 4 }));
        labels.push({ x: xb2, text: '🏁 ' + C.digital(o.by), cls: 'tm-tl-by' });
      }
      [['a', A], ['b', Bt]].forEach(function (pair) {
        if (pair[1] == null || (blocksMode && pair[0] === 'b')) return;
        var x = X(pair[1]), live = drags.indexOf(pair[0]) >= 0;
        var g = svgEl('g', { class: 'tm-tl-mark' + (live ? ' tm-tl-live' : ''), id: idp + '-' + pair[0] });
        g.appendChild(svgEl('circle', { cx: x, cy: LINE, r: live ? 13 : 10, fill: pair[0] === 'a' ? '#1F9D63' : '#FFD23F', stroke: '#141414', 'stroke-width': 3 }));
        if (live) {
          g.setAttribute('tabindex', '0'); g.setAttribute('role', 'slider');
          g.setAttribute('aria-label', t(pair[0] === 'a' ? 'ui.tlStart' : 'ui.tlEnd'));
          g.setAttribute('aria-valuemin', String(w0)); g.setAttribute('aria-valuemax', String(w1)); g.setAttribute('aria-valuenow', String(pair[1]));
          g.setAttribute('aria-valuetext', timeLabel(C.mod(pair[1], 1440), false, true));
        }
        svg.appendChild(g); marks[pair[0]] = g;
        labels.push({ x: x, text: C.digital(C.mod(pair[1], 1440)), mark: pair[0] });
      });
      labelRows(labels).forEach(function (it) {
        var lt2 = svgEl('text', { x: it.x, y: ROWS[1 - it.row], 'text-anchor': 'middle', 'font-size': 15, class: 'tm-tl-lab' + (it.mark ? ' tm-tl-lab-' + it.mark : '') });
        lt2.textContent = it.text; svg.appendChild(lt2);
        if (it.mark) svg.appendChild(svgEl('line', { x1: it.x, y1: ROWS[1 - it.row] + 4, x2: X(it.mark === 'a' ? A : Bt), y2: LINE - 14, class: 'tm-tl-tie', 'stroke-width': 1.2 }));
      });
      if (A != null && Bt != null && !list.length && n !== null && n <= 0 && showLen) {
        len.textContent = n === 0 ? t('ui.tlSame') : t('ui.tlBefore'); cross.textContent = '';
      } else if (A != null && Bt != null && showLen) {
        len.textContent = t('ui.length', { len: { len: Bt - A } });
        // every hour mark it passes, named (9:45 to 11:20 crosses 10:00, 11:00), never only the first
        cross.textContent = hm.length ? t('ui.crosses', { time: hm.map(function (h) { return C.digital(h); }).join(t('ui.listSep')) }) : '';
      } else { len.textContent = ''; cross.textContent = ''; }
      if (focusMark && marks[focusMark]) { try { marks[focusMark].focus({ preventScroll: true }); } catch (e) { /* gone */ } }
    }
    var which = null, focusMark = null;
    var moveTo = function (k, tt) { if (k === 'a') a = tt; else b = tt; paint(); if (o.onChange) o.onChange(a, b); };
    if (drags) {
      var tAt = function (e) { var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W; return Math.max(w0, Math.min(w1, Math.round((w0 + (x - x0) / (x1 - x0) * (w1 - w0)) / step) * step)); };
      svg.addEventListener('pointerdown', function (e) {
        if (e.button !== undefined && e.button > 0) return;
        e.preventDefault();
        var tt = tAt(e), da = Math.abs(tt - onLine(a)), db = Math.abs(tt - onLine(b));
        // the nearer marker; markers on top of each other: the first move decides (later: the end, earlier: the start)
        which = drags.length === 1 ? drags : da === db && onLine(a) === onLine(b) ? '?' : da <= db ? 'a' : 'b';
        focusMark = null;
        try { svg.setPointerCapture(e.pointerId); } catch (x) { /* old browser */ }
        if (which !== '?') moveTo(which, tt); else which0 = tt;
      });
      var which0 = 0;
      svg.addEventListener('pointermove', function (e) {
        if (!which) return;
        e.preventDefault();
        var tt = tAt(e);
        if (which === '?') { if (tt === which0) return; which = tt > which0 ? 'b' : 'a'; }
        if (onLine(which === 'a' ? a : b) !== tt) moveTo(which, tt);
      });
      var stop = function () { which = null; };
      svg.addEventListener('pointerup', stop); svg.addEventListener('pointercancel', stop); svg.addEventListener('lostpointercapture', stop);
      svg.addEventListener('keydown', function (e) {
        var g = e.target && e.target.closest && e.target.closest('.tm-tl-mark'); if (!g) return;
        var k = g.id.slice(-1), d = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: 60, PageDown: -60 }[e.key];
        if (!d) return;
        e.preventDefault(); focusMark = k;
        moveTo(k, Math.max(w0, Math.min(w1, onLine(k === 'a' ? a : b) + d)));
      });
    }
    paint();
    // once on the page, again: the labels' real widths are known then
    if (window.requestAnimationFrame) requestAnimationFrame(function () { if (!which && svg.isConnected) paint(); });
    function win(n0, n1) {
      w0 = n0; w1 = n1;
      var L = function (x) { x = C.mod(x, 1440); return x < w0 ? x + 1440 : x; }, na = L(a), nb = L(b);
      if (na > w1 || nb > w1 || nb < na) {
        var span = w1 - w0, ln = Math.min(C.mod(b - a, 1440) || 30, span - 2 * step);
        na = w0 + Math.round((span - ln) / 2 / step) * step; nb = na + ln;
      }
      a = na; b = nb; paint(); if (o.onChange) o.onChange(a, b);
    }
    return { el: box, set: function (na, nb) { a = na; b = nb; paint(); }, showLen: function () { showLen = true; paint(); }, blocks: function (l) { list = l; paint(); }, get: function () { return { a: a, b: b }; }, win: win, getWin: function () { return [w0, w1]; } };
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
    if (B.params && B.params.mode === 'assign' && B.canAssign && !studentOnly()) return showEditor(null);
    showTitle();
  }
  /** The student path only (BRB.asStudent: a signed-in student, or the game opened from a student's lesson step or Hub
   *  handout; docs/sdk.md "Who's playing"): the title has no Who's playing? and no I'm a teacher, just the levels and
   *  the class code, and the set maker and My worksheets are out of reach. */
  function studentOnly() { return B.asStudent === true; }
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
    var student = studentOnly();
    if (!student) right.appendChild(el('h3', '', t('ui.who')));
    right.appendChild(bigBtn('🎒', t(student ? 'ui.levels' : 'ui.student'), t('ui.studentSub'), function () { sfx('tap'); if (S.band) showMap(S.band); else showBands(); }, 'tm-student'));
    if (!student) right.appendChild(bigBtn('🍎', t('ui.teacher'), t('ui.teacherSub'), function () { sfx('tap'); showEditor(null); }, 'tm-teacher'));
    if (!student && B.canListSets && B.mySets) right.appendChild(bigBtn('📚', t('ed.mine'), t('ed.mineSub'), function () { sfx('tap'); showSheets(); }, 'tm-sheets'));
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
    var lv = C.levels(band), lit = lv.map(function (id) { return reached(band, id); });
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
      else {
        var sw = el('span', 'tm-lv-score');
        if (d) { var dn = Math.min(d.best, d.max); sw.appendChild(stars(C.starRating(dn, d.max), 3)); sw.appendChild(el('small', 'tm-lv-n', t('ui.starsOf', { n: dn, m: d.max }))); }
        var cur = SAVE.cur[key(band, p.id)];
        if (cur && open) sw.appendChild(el('small', 'tm-lv-n tm-lv-cur', t('ui.goOn', { n: cur.res.length + 1, m: cur.n })));
        if (sw.childNodes.length) b.appendChild(sw);
      }
      list.appendChild(b);
    });
    list.appendChild(el('p', 'tm-note tm-star-rule', '⭐ ' + t('ui.starRule')));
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

  // A clock the student sets never starts with both hands at 12 (or lying on each other), so the hand they press is
  // never in doubt, and never starts at, or within an hour of, the answer.
  function startApart(want) {
    var tries = [180, 540, 360, 120, 600, 240, 480], w = C.mod(want, 720);
    for (var i = 0; i < tries.length; i++) { var d = Math.abs(tries[i] - w); if (Math.min(d, 720 - d) >= 60 && C.handsApart(tries[i])) return tries[i]; }
    return 180;
  }

  // ---------------------------------------------------------------- the free clock
  function showFree() {
    var c = screen('free');
    var top = el('div', 'tm-top'); top.appendChild(el('h2', '', t('ui.free'))); top.appendChild(btn('tm-btn', t('ui.back'), function () { sfx('tap'); if (S.band) showMap(S.band); else showTitle(); }, 'tm-back'));
    c.appendChild(top);
    botSays(c, [{ k: 'tb.free' }], 'idle');
    var clock = makeClock({ t: S.band === 'k2' ? 180 : C.at(15, 0), live: true, ap: S.band !== 'k2', words: true, readout: 'live', step: C.stepFor(S.band, null), idp: 'tm-free' });
    c.appendChild(clock.el);
    S.free = clock;
    if (S.band !== 'k2') {
      // Explore a time line: drag either marker (or use its arrow keys) and see how long it is, and the hours it crosses
      c.appendChild(el('h3', '', t('ui.tlExplore')));
      c.appendChild(el('p', 'tm-note', t('ui.tlExploreSub')));
      var tl = makeTimeline({ w0: C.at(8, 0), w1: C.at(12, 0), a: C.at(9, 45), b: C.at(10, 20), drag: 'ab', step: 5, idp: 'tm-ftl', apEnds: true });
      // its window: an hour earlier or later (round noon and midnight too), and 2, 4 or 6 hours wide
      var ctl = el('div', 'tm-tl-ctl'), move = el('div', 'tm-tl-move'), spans = el('div', 'tm-tl-spans');
      spans.setAttribute('role', 'group'); spans.setAttribute('aria-label', t('ui.tlShow'));
      var shift = function (d) { sfx('tap'); var w = tl.getWin(), n0 = C.mod(w[0] + d, 1440); tl.win(n0, n0 + w[1] - w[0]); };
      move.appendChild(btn('tm-btn', '◀ ' + t('ui.tlEarlier'), function () { shift(-60); }, 'tm-ftl-earlier'));
      move.appendChild(btn('tm-btn', t('ui.tlLater') + ' ▶', function () { shift(60); }, 'tm-ftl-later'));
      spans.appendChild(el('span', 'tm-tl-show', t('ui.tlShow')));
      var spanBtns = [2, 4, 6].map(function (h) {
        var sb = btn('tm-btn tm-tl-span-btn', t('ui.tlH' + h), function () { sfx('tap'); var w = tl.getWin(); tl.win(w[0], w[0] + h * 60); paintSpans(); }, 'tm-ftl-h' + h);
        sb.dataset.h = String(h); spans.appendChild(sb); return sb;
      });
      var paintSpans = function () { var w = tl.getWin(); spanBtns.forEach(function (sb) { sb.setAttribute('aria-pressed', String(+sb.dataset.h * 60 === w[1] - w[0])); }); };
      paintSpans();
      ctl.appendChild(move); ctl.appendChild(spans);
      c.appendChild(tl.el); c.appendChild(ctl);
      S.freeLine = tl;
    }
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
    var def = C.partOf(band, part), k = key(band, part);
    var runs = SAVE.runs[k] || 0;
    var seed = opts.seed !== undefined ? opts.seed : runs === 0 ? 0 : 1 + Math.floor(Math.random() * 999998);
    // free play left part way (the game's own save, after every problem): the same problems, from the next one
    var cur = !opts.set && opts.seed === undefined && !opts.fresh ? SAVE.cur[k] : null;
    if (cur) seed = cur.s;
    var n = opts.n || undefined;
    var g = C.gen(band, part, { seed: seed, n: n, pool: C.levels(band).filter(function (id) { return reached(band, id); }) });
    var R = { band: band, part: part, def: def, seed: seed, problems: g.problems, i: 0, res: [], set: opts.set || null };
    if (cur && cur.n === g.problems.length && cur.res.length < cur.n) {
      var upto = part === 'gm' ? Math.floor(cur.res.length / 4) * 4 : cur.res.length;
      R.res = cur.res.slice(0, upto).map(function (x) { return { stars: x.stars, right: x.right }; }); R.i = upto; R.resumed = upto > 0;
    } else if (cur) { delete SAVE.cur[k]; persist(); }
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
    A.mountIntro(sc, { t: C.mod(tm, 720), lit: C.levels(R.band).map(function (id) { return reached(R.band, id); }), still: still() });
    botSays(c, [{ k: 'tb.intro.' + R.part }], 'talk');
    var act = el('div', 'tm-actions');
    if (R.resumed) {
      act.appendChild(btn('tm-btn tm-go', t('ui.goOn', { n: R.i + 1, m: R.problems.length }) + ' ▶', function () { sfx('tap'); showProblem(); }, 'tm-go'));
      act.appendChild(btn('tm-btn', t('ui.startOver'), function () { sfx('tap'); delete SAVE.cur[key(R.band, R.part)]; persist(); startPart(R.band, R.part, { fresh: true, seed: R.seed }); }, 'tm-over'));
    } else act.appendChild(btn('tm-btn tm-go', t('ui.start'), function () { sfx('tap'); showProblem(); }, 'tm-go'));
    c.appendChild(act);
    speak([{ k: 'tb.intro.' + R.part }]);
    focusTop();
  }
  /** The problem on screen: its parts (P) and how it's going. */
  var P = null;
  var TRIES = 2;   // two tries, then the answer is shown
  function showProblem() {
    var R = S.run, p = R.problems[R.i];
    if (!p) return endPart();
    if (p.type === 'pair') return showMatch();
    var c = screen('play', false, R.i > 0);
    P = { p: p, tries: 0, hintsUsed: 0, hintStep: 0, last: null, lastAns: undefined, why: null, settled: false, stage: 1, idle: 0, step: C.stepFor(R.band, p), lineStep: C.lineStep(R.band, p), near: undefined };
    var top = el('div', 'tm-top'); top.appendChild(el('h2', '', t('lv.' + R.part)));
    top.appendChild(el('span', 'tm-note', t('ui.problem', { n: R.i + 1, m: R.problems.length })));
    c.appendChild(top);
    var row = el('div', 'tm-striprow'); row.appendChild(strip(R));
    P.try = el('span', 'tm-try'); P.try.id = 'tm-try'; row.appendChild(P.try); c.appendChild(row);
    paintTry();
    var lines = C.askLines(p);
    // shown: the question; the time a K-2 child hears is on the screen as a picture (the clock or the chip)
    // (Plan Ahead's steps and trip are listed with their pictures on the stage, by the plan strip)
    var shown = lines.map(function (x) { return { k: x.k, v: x.v, show: !(/^at\.|^tw\./.test(x.k)) && !(/^(act|sl|est|pl|ps|tv)\./.test(x.k)) && x.k.indexOf('st.fix') !== 0 }; });
    P.bot = botSays(c, shown, 'talk');
    var stage = el('div', 'tm-stage'); c.appendChild(stage);
    P.feed = el('p', 'tm-feed'); P.feed.setAttribute('role', 'status'); c.appendChild(P.feed);
    P.hintBox = el('p', 'tm-feed tm-hintbox'); P.hintBox.id = 'tm-hintline'; c.appendChild(P.hintBox);
    // the buttons stay in sight (a sticky bar), however tall the problem is (Order Your Day's 8 slots on a laptop)
    var act = el('div', 'tm-actions tm-sticky'); c.appendChild(act);
    P.hint = btn('tm-btn', '💡 ' + t('ui.hint'), function () { sfx('tap'); giveHint(); }, 'tm-hint');
    P.check = btn('tm-btn tm-go', '✔ ' + t('ui.check'), function () { sfx('tap'); if (P.getAns) answer(P.getAns()); }, 'tm-check');
    P.next = btn('tm-btn tm-go', t('ui.next') + ' ▶', function () { sfx('tap'); nextProblem(); }, 'tm-next');
    P.next.hidden = true;
    act.appendChild(P.hint); act.appendChild(P.check); act.appendChild(P.next);
    P.getAns = null;
    RENDER[p.type](stage, p);
    if (!P.getAns) P.check.hidden = true;
    speakSoon(lines);
    S.idleTimer = setInterval(function () { if (!P || P.settled) return; P.idle++; if (P.idle >= 45) P.hint.classList.add('tm-lit'); }, 1000);
    focusTop();
  }
  /** "Try 1 of 2": the try the student is on, so a miss never costs a star silently. */
  function paintTry() {
    if (!P || !P.try) return;
    if (P.settled) { P.try.textContent = ''; P.try.hidden = true; return; }
    P.try.hidden = false;
    P.try.textContent = t('ui.try', { n: Math.min(P.tries + 1, TRIES), m: TRIES });
    P.try.classList.toggle('tm-last', P.tries + 1 >= TRIES);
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
  var shown = function (lines) { return lines.filter(function (x) { return !/^at\.|^tw\./.test(x.k); }).map(function (x) { return t(x.k, x.v); }).join(' '); };
  function feed(lines, kind) {
    P.feed.className = 'tm-feed tm-' + kind;
    P.feed.textContent = shown(lines);
    var a = C.answerOf(P.p);
    if (kind === 'bad' && P.settled && a.time !== undefined && !a.ap) P.feed.textContent += ' ' + timeLabel(a.time, false, false);
    if (P.hintBox) P.hintBox.textContent = '';   // a new line of feedback: the hint for the last one is gone
    announce(P.feed.textContent);
    keepInSight(P.feed);
  }
  /**
   * A hint, beside the feedback, never in its place. Before any answer: the hint ladder, a step a press. After a
   * mistake: that mistake's feedback stays and the hint under it is the next step of that mistake's own ladder
   * (C.hintLines with the mistake, the answer given and its feedback), saying back what the student gave. The voice
   * says the same: the feedback, then the hint.
   */
  function giveHint() {
    if (P.settled) return;
    var hs = C.hintLines(P.p, P.last, S.band, P.lastAns, P.hintStep, P.why);
    if (!hs.length) return;
    P.hintStep++;
    if (P.hintsUsed < 3) P.hintsUsed++;
    showHint(P.why, hs);
    P.hint.classList.remove('tm-lit'); P.idle = 0;
  }
  /** The mistake's feedback (why, or null) and the hint lines (hs) under it, on the screen and in the voice. */
  function showHint(why, hs) {
    if (why) { P.feed.className = 'tm-feed tm-bad'; P.feed.textContent = shown([why]); }
    var box = P.hintBox || P.feed;
    if (!P.hintBox) box.className = 'tm-feed tm-hintbox';
    box.textContent = (P.hintBox ? '' : (why ? shown([why]) + ' ' : '')) + shown(hs);
    announce((why && P.hintBox ? P.feed.textContent + ' ' : '') + box.textContent);
    speak(why ? [why].concat(hs) : hs);
    keepInSight(box);
  }
  /** The feedback and the hint stay above the sticky action bar: a line under it is scrolled up into sight. */
  function keepInSight(x) {
    var bar = MAIN.querySelector('.tm-sticky');
    if (!bar || !x || !x.textContent) return;
    var r = x.getBoundingClientRect(), top = bar.getBoundingClientRect().top;
    if (r.bottom > top - 4) window.scrollBy(0, r.bottom - top + 12);   // at once: a smooth scroll would move a clock under a finger
  }
  /** Check an answer: an empty one is no try; a wrong one is counted, gets its own line (one that never says the
   *  answer: C.check's why), and lights Hint; the second wrong one shows the answer (with C.check's full line). What is checked is what the student set, read from the clock at the moment of Check. */
  function answer(ans) {
    if (!P || P.settled) return;
    P.idle = 0;
    if (ans === null || ans === 'part') { var w = { k: ans === 'part' ? 'fb.pickFirst' : P.emptyKey || 'fb.nothing' }; feed([w], 'bad'); speak([w]); return; }
    var r = C.check(P.p, ans, S.band);
    if (r.empty) { feed([r.why], 'bad'); speak([r.why]); return; }
    // a clock within the problem's tolerance (C.tolFor: 6:29 for 6:30): right, and its hands move to the exact answer
    if (r.ok && r.near && P.clock && P.clock.glide) { P.clock.glide(r.at); P.near = r.at; }
    if (r.ok && P.p.type === 'fix' && P.stage === 1) { P.stage = 2; sfx('right'); feed([P.near === undefined ? { k: 'tb.yay2' } : nearPraise()].concat(exactLine()), 'good'); P.near = undefined; P.stage2(); return; }
    if (r.ok) return settle(true);
    P.tries++; P.last = r.last; P.lastAns = ans; P.why = r.why || { k: 'fb.notYet' }; P.hintStep = 0;
    sfx('wrong');
    shake(P.feed);
    // the second miss, or any miss of a question with two answers (yes or no, short or long: a retry with one button
    // left is no question): the answer shown, with the line that says why
    if (P.tries >= TRIES || C.twoWay(P.p)) { settle(false, r.full || r.why); return; }
    var lines = [r.why || { k: 'fb.notYet' }];
    feed(lines, 'bad'); speak(lines);
    paintTry();
    P.hint.classList.add('tm-lit');
    if (P.onWrong) P.onWrong(ans, r);
  }
  /** The praise for a near answer taken (C.tolFor): its own lines, never one that says the clock was exact. */
  function nearPraise() { return { k: 'tb.near' + (1 + C.mod(S.run ? S.run.i : 0, 3)) }; }
  /** After a near answer was taken: the praise says the exact time the hands went to. [] otherwise. */
  function exactLine() { return P.near === undefined ? [] : [{ k: 'fb.exactAt', v: { x: { time: P.near, ap: P.p.type === 'el' || !!P.p.ap } } }]; }
  function shake(x) { if (still() || !x) return; x.classList.remove('tm-shake'); void x.offsetWidth; x.classList.add('tm-shake'); }
  function settle(right, why) {
    var R = S.run, p = P.p;
    P.settled = true; clearInterval(S.idleTimer);
    var s = C.starsFor(right, P.tries, P.hintsUsed);
    R.res[R.i] = { stars: s, right: right };
    paintTry();
    var lines;
    if (right) {
      sfx('right'); lines = [P.near === undefined ? C.praiseOf(p, R.i) : nearPraise()].concat(exactLine());
      if (P.p.type !== 'fix') feed(lines, 'good');
      pose('cheer');
      if (P.pickedBtn) P.pickedBtn.classList.add('tm-right');
      if (P.clock) P.clock.reveal();
      if (P.revealMore) P.revealMore();
      if (P.pickedBtn) { var g0 = P.pickedBtn.parentNode; g0.querySelectorAll('.tm-choice').forEach(function (b) { b.disabled = true; }); }
    }
    else {
      lines = (why ? [why] : []).concat(C.showLines(p)).concat({ k: 'fb.goOn' });
      feed(lines, 'bad');
      if (P.reveal) P.reveal();
      if (P.revealMore) P.revealMore();
    }
    if (P.clock && P.clock.lock) P.clock.lock();
    speak(lines);
    P.check.hidden = true; P.hint.hidden = true; P.next.hidden = false;
    var sp = MAIN.querySelector('.tm-strip'); if (sp) sp.replaceWith(strip(R));
    afterSettled(R);
    try { P.next.focus({ preventScroll: true }); } catch (e) { /* gone */ }
  }
  /** After each settled problem: the game's own save keeps where the run is (so it can go on later), the platform hears
   *  done of total (BRB.setProgress), and at the last problem the part's result is saved at once (stars, badge,
   *  unlocks, best), before any end card: leaving through Home, or closing the tab, keeps it. */
  function afterSettled(R) {
    var done = R.res.filter(Boolean).length;
    if (done >= R.problems.length) saveDone(R);
    else if (!R.set) { SAVE.cur[key(R.band, R.part)] = { s: R.seed, n: R.problems.length, res: R.res.map(function (x) { return x ? { stars: x.stars, right: x.right } : null; }).filter(Boolean) }; persist(); }
    report();
  }
  /** After each settled problem: done of total and the score so far (BRB.setProgress). Opened from a lesson step, the
   *  step is started at the first and done, with its score, at the last, with no end screen needed. */
  function report() {
    var R = S.run, done = R.res.filter(Boolean).length, score = R.res.filter(function (x) { return x && x.right; }).length;
    if (R.set) { done += R.set.done; score += R.set.score; }
    try { if (B.setProgress) B.setProgress({ done: done, total: R.total, score: score }); } catch (e) { /* no SDK */ }
  }
  function nextProblem() { S.run.i++; showProblem(); }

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
  function answerValue(p) { var a = C.answerOf(p); if (p.type === 'plan' || p.type === 'when') return a.time !== undefined ? a.time : a.word; return a.time !== undefined ? C.mod(a.time, 720) : a.len !== undefined ? a.len : a.word !== undefined ? a.word : a.act; }
  var RENDER = {
    read: function (stage, p) {
      stage.appendChild(makeClock({ t: p.t, readout: 'none' }).el);
      var words = p.show === 'words' && S.band !== 'k2';
      choices(stage, p.choices, function (x) { return timeLabel(x, words); }, words ? 'tm-words' : '');
    },
    // a digital clock face: pick the analog clock that shows it (or, in 3-5, the words)
    dread: function (stage, p) {
      stage.appendChild(digiFace(p.t));
      var words = p.show === 'words' && S.band !== 'k2';
      if (words) { choices(stage, p.choices, function (x) { return timeLabel(x, true); }, 'tm-words'); return; }
      choices(stage, p.choices, function (x) { return [makeClock({ t: x, small: true, readout: 'none' }).el]; }, 'tm-clockpick');
    },
    set: function (stage, p) {
      var words = p.show === 'words' && S.band !== 'k2';
      // the target: a digital clock face, a digital time, or words; apart from it, what the student's clock says
      var tg = el('div', 'tm-targetbox');
      tg.appendChild(el('span', 'tm-target-l', t('ui.setTo')));
      tg.appendChild(p.show === 'face' ? digiFace(p.t) : el('div', 'tm-target', timeLabel(p.t, words)));
      stage.appendChild(tg);
      var start = startApart(p.t);
      var clock = makeClock({ t: start, live: true, readout: 'yours', step: P.step });
      stage.appendChild(clock.el);
      P.getAns = function () { return clock.touched() ? clock.ans() : null; };
      P.emptyKey = 'fb.moveFirst';
      P.reveal = function () { clock.set(p.t); clock.reveal(); };
      P.clock = clock;
    },
    fix: function (stage, p) {
      stage.appendChild(el('p', 'tm-story', t('st.' + p.story) + ' ' + timeLabel(p.t, false)));
      var picBox = el('div', 'tm-pic-card'); picBox.style.maxWidth = '200px'; picBox.innerHTML = A.vignette(A.STORY_PIC[p.story]); stage.appendChild(picBox);
      var clock = makeClock({ t: p.show, off: p.off, live: true, readout: 'yours', step: P.step });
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
    // Plan Your Day: which start time gets it all done in time (the event, the things to do, four start times)
    when: function (stage, p) {
      dayStory(stage, p);
      choices(stage, p.choices, function (x) { return timeLabel(x, false, true); }, 'tm-words');
    },
    // Plan Your Day: how many minutes are left over (the event, the things to do, the clock now, four lengths)
    spare: function (stage, p) {
      dayStory(stage, p);
      var now = el('figure', 'tm-day-now');
      now.appendChild(makeClock({ t: p.a, small: true, readout: 'none' }).el);
      now.appendChild(el('figcaption', '', t('ui.nowIs', { t: { time: p.a, ap: true } })));
      stage.appendChild(now);
      choices(stage, p.choices, durText, 'tm-words');
    },
    bud: function (stage, p) {
      var tiles = el('div', 'tm-tiles');
      p.items.forEach(function (it) { var x = el('span', 'tm-tile'); x.appendChild(el('span', '', EMO.pl[it[0]] + ' ' + t('pl.' + it[0]))); x.appendChild(el('small', '', t('dur.m', { m: it[1] }))); tiles.appendChild(x); });
      stage.appendChild(tiles);
      var bar = el('div', 'tm-bar'), fill2 = el('i'); fill2.style.width = '100%'; bar.appendChild(fill2); stage.appendChild(bar);
      stage.appendChild(el('p', 'tm-note', '🪁 ' + t('ui.freeTime', { len: { len: p.free } })));
      choices(stage, ['yes', 'no'], function (x) { return [el('span', 'tm-emoji', x === 'yes' ? '👍' : '👎'), el('small', '', t('ui.' + x))]; });
    },
    order: function (stage, p) {
      var picked = [], slots = el('div', 'tm-slots' + (p.acts.length > 4 ? ' tm-five' : '')), tiles = el('div', 'tm-choices');
      var paint = function () {
        slots.innerHTML = '';
        p.acts.forEach(function (x, i) {
          var a = picked[i], s = onTap(btn('tm-slot' + (a ? ' tm-filled' : '')), function () { if (P.settled || !a || picked[i] !== a) return; sfx('tap'); picked.splice(i, 1); paint(); });
          s.appendChild(el('b', '', String(i + 1)));
          if (a) { s.appendChild(el('span', 'tm-emoji', EMO.act[a])); s.appendChild(el('span', '', t('act.' + a))); }
          s.id = 'tm-slot' + i; slots.appendChild(s);
        });
        tiles.querySelectorAll('button').forEach(function (b) { b.disabled = P.settled || picked.indexOf(b.dataset.v) >= 0; });
      };
      p.acts.forEach(function (x, i) {
        var b = onTap(choiceBtn([el('span', 'tm-emoji', EMO.act[x]), el('small', '', t('act.' + x))], ''), function () { if (P.settled || picked.indexOf(x) >= 0) return; sfx('tap'); picked.push(x); paint(); });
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
      var ca = makeClock({ t: p.a, ap: true, small: true, live: askS, readout: 'live', step: P.step, idp: 'tm-ca', onChange: function (x) { tl.set(x, p.b); } });
      var cb = makeClock({ t: askE ? p.a : p.b, ap: true, small: true, live: askE, readout: 'live', step: P.step, idp: 'tm-cb', onChange: function (x) { tl.set(p.a, x); } });
      if (askS) ca.set(p.b);
      fa.appendChild(ca.el); fb2.appendChild(cb.el);
      two.appendChild(fa); two.appendChild(fb2); stage.appendChild(two);
      // the time line: on "when does it end / start?" the marker the student sets drags (its clock follows); on "how
      // long?" both drag, to explore, with the length kept hidden until the answer is checked
      var w = p.win, tl = makeTimeline({ w0: w[0] - (askS ? 60 : 0), w1: w[1] + (askE ? 60 : 0), a: askS ? p.b : p.a, b: askE ? p.a : p.b, drag: askE ? 'b' : askS ? 'a' : 'ab', step: P.lineStep, showLen: p.ask !== 'd', idp: 'tm-tl',
        onChange: function (a, b) { if (askE) cb.set(b, false, true); if (askS) ca.set(a, false, true); } });
      stage.appendChild(tl.el);
      if (p.ask === 'd') {
        choices(stage, p.choices, durText, 'tm-words');
        P.revealMore = function () { tl.set(p.a, p.b); tl.showLen(); };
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
      var tl = makeTimeline({ w0: w0, w1: Math.max(Math.ceil((p.school + 1) / 60) * 60, w0 + 120), a: start, b: p.school, drag: 'a', step: P.lineStep, idp: 'tm-tl', onChange: function (a) { clock.set(a, false, true); } });
      var clock = makeClock({ t: start, ap: true, live: true, readout: 'live', step: P.step, onChange: function (x) { tl.set(x, p.school); } });
      stage.appendChild(clock.el); stage.appendChild(tl.el);
      P.getAns = function () { return clock.touched() ? clock.ans() : null; };
      P.emptyKey = 'fb.moveFirst';
      P.reveal = function () { clock.set(p.t); tl.set(p.t, p.school); };
      P.clock = clock;
    },
    // Plan Ahead: the place's picture, the steps and the trip, the plan strip, then the clock (start getting ready,
    // leave home), Yes or No (on time?) or four times (when will you get there?)
    plan: function (stage, p) {
      var top = el('div', 'tm-plan-top');
      var pc = el('div', 'tm-pic-card tm-plan-pic'); pc.innerHTML = A.vignette(p.pic); top.appendChild(pc);
      var ul = el('ul', 'tm-plan-list');
      C.planStory(p).slice(1).forEach(function (x) {
        if (x.k === 'q.planEarly') return;
        var kind = x.k.split('.')[0], id = x.k.slice(kind.length + 1), li = el('li');
        li.appendChild(el('span', 'tm-plan-emo', EMO[kind][id])); li.appendChild(el('span', '', t(x.k, x.v))); ul.appendChild(li);
      });
      top.appendChild(ul); stage.appendChild(top);
      var strip = planStrip(p); stage.appendChild(strip.el);
      if (p.ask === 'start' || p.ask === 'leave') {
        // the clock starts in the event's half of the day, apart from the answer (AM or PM is the child's to set)
        var clock = makeClock({ t: startApart(p.t) + (C.isPm(p.ev) ? 720 : 0), ap: true, live: true, readout: 'live', step: P.step, idp: 'tm-pc' });
        stage.appendChild(clock.el);
        P.getAns = function () { return clock.touched() ? clock.ans() : null; };
        P.emptyKey = 'fb.moveFirst';
        P.reveal = function () { clock.set(p.t); };
        P.clock = clock;
      } else {
        stage.appendChild(el('p', 'tm-plan-by', '🏁 ' + t('ui.planBy', { t: { time: C.planOf(p).by, ap: true } })));
        if (p.ask === 'ontime') choices(stage, ['yes', 'no'], function (x) { return [el('span', 'tm-emoji', x === 'yes' ? '👍' : '👎'), el('small', '', t('ui.' + x))]; });
        else choices(stage, p.choices, function (x) { return timeLabel(x, false, true); }, 'tm-words');
      }
      P.revealMore = function () { strip.play(); };
      P.strip = strip;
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
  /** Plan Your Day's story on the screen: the event's picture, then the event and each thing to do, a line each. */
  function dayStory(stage, p) {
    var top = el('div', 'tm-plan-top');
    var pc = el('div', 'tm-pic-card tm-plan-pic'); pc.innerHTML = A.vignette(p.pic); top.appendChild(pc);
    var ul = el('ul', 'tm-plan-list');
    C.askLines(p).slice(0, -1).forEach(function (x) {
      var kind = x.k.split('.')[0], id = x.k.slice(kind.length + 1), li = el('li');
      li.appendChild(el('span', 'tm-plan-emo', kind === 'tk' ? EMO.pl[id] : EMO.ev[id])); li.appendChild(el('span', '', t(x.k, x.v))); ul.appendChild(li);
    });
    top.appendChild(ul); stage.appendChild(top);
  }
  /**
   * Plan Ahead's plan strip, a calm bar in one hue: the getting ready steps (pale mint), then the trip (mint) and any
   * early minutes (striped), each block's width growing with its minutes (never under 12%, so a 5 minute block keeps its
   * picture), a picture in each block, the minutes in one row under the bar, and an end cap joined to the bar's right
   * end. Start getting ready and leave home are laid out back from the event: the cap shows the event's time and a
   * yellow "?" pin stands on the edge asked about (the bar's start, or between getting ready and the trip). On time and
   * get there are laid out on from the given start: the start's time is shown and the cap is the "?". play(), 300 ms
   * after the answer settles, counts from the known end to the asked edge only (a fill sweep for each block, then its
   * edge's time above the bar), turns the "?" into the answer on a mint pill, then shows the other edges' times
   * together; at once with reduced motion. el.dataset.state: ready, playing, done.
   */
  function planStrip(p) {
    var y = C.planOf(p), back = p.ask === 'start' || p.ask === 'leave';
    var blocks = p.steps.map(function (x) { return { emo: EMO.ps[x[0]], m: x[1], k: 'ps.' + x[0], step: true }; })
      .concat(p.legs.map(function (x) { return { emo: EMO.tv[x[0]], m: x[1], k: 'tv.' + x[0] }; }));
    if (back && p.early) blocks.push({ emo: '⏳', m: p.early, k: 'q.planEarly', early: true });
    var n = blocks.length, from = back ? y.start : p.s, total = blocks.reduce(function (s2, b) { return s2 + b.m; }, 0), MIN = 12, rest = 100 - MIN * n;
    var edges = [from], acc = from, lefts = [0], left = 0;
    blocks.forEach(function (b) { b.w = MIN + rest * b.m / total; acc += b.m; edges.push(acc); left += b.w; lefts.push(Math.min(left, 100)); });
    // the edge asked about: the start, between getting ready and the trip, or the end (the cap)
    var ans = p.ask === 'start' ? 0 : p.ask === 'leave' ? p.steps.length : n;
    // the blocks counted, in order: back from the end to the asked edge, or on from the start to the end
    var order = [];
    if (back) for (var oi = n - 1; oi >= ans; oi--) order.push(oi); else for (var oj = 0; oj < n; oj++) order.push(oj);
    var box = el('div', 'tm-ps ' + (back ? 'tm-ps-back' : 'tm-ps-on-from')); box.dir = 'ltr'; box.dataset.state = 'ready'; box.id = 'tm-ps';
    box.setAttribute('role', 'img'); box.setAttribute('aria-label', t('ui.planStrip'));
    var top = el('div', 'tm-ps-top'), row = el('div', 'tm-ps-row'), mins = el('div', 'tm-ps-mins'), bEls = [], tEls = [];
    blocks.forEach(function (b, i) {
      var d = el('div', 'tm-ps-b' + (b.step ? ' tm-ps-ready' : ' tm-ps-trip') + (b.early ? ' tm-ps-early' : ''));
      d.style.width = b.w.toFixed(2) + '%'; d.title = t(b.k, { m: b.m }); d.id = 'tm-ps-b' + i;
      d.appendChild(el('span', 'tm-ps-fill')); d.appendChild(el('span', 'tm-ps-emo', b.emo));
      row.appendChild(d); bEls.push(d);
      var m = el('span', 'tm-ps-m', t('ui.planMin', { m: b.m })); m.style.left = ((lefts[i] + lefts[i + 1]) / 2).toFixed(2) + '%';
      mins.appendChild(m);
    });
    // a time above each edge but the last (the cap has it); the asked one is the pin, its time in place from the start
    // under its "?" (so nothing moves when the answer comes)
    for (var ei = 0; ei < n; ei++) {
      var lab = el('span', 'tm-ps-t' + (ei === ans ? ' tm-ps-pin tm-ps-ans tm-ps-q' : '') + (ei === 0 ? ' tm-ps-first' : ''));
      lab.style.left = lefts[ei].toFixed(2) + '%'; lab.id = 'tm-ps-t' + ei; lab.dataset.t = C.digital(edges[ei]);
      lab.appendChild(el('span', 'tm-ps-tx', C.digital(edges[ei])));
      if (ei === ans || (!back && ei === 0)) lab.classList.add('tm-ps-shown');
      top.appendChild(lab); tEls.push(lab);
    }
    var cap = el('div', 'tm-ps-cap' + (ans === n ? ' tm-ps-ans tm-ps-q' : ''));
    cap.id = 'tm-ps-t' + n; cap.dataset.t = C.digital(edges[n]);
    cap.appendChild(el('span', 'tm-ps-cemo', EMO.pa[p.place] || '🏁')); cap.appendChild(el('span', 'tm-ps-tx', C.digital(edges[n])));
    tEls.push(cap);
    box.appendChild(top); box.appendChild(row); box.appendChild(cap); box.appendChild(mins);
    // labels never go past the bar's start; one that would touch the one before it moves aside a little (its tick
    // stays on its edge), or, when that is not enough, goes up a row (above the bar) or down a row (under it)
    function fit() {
      var x0 = row.getBoundingClientRect().left, G = 4;
      [top, mins].forEach(function (c) {
        var prev = null, raised = false;
        [].forEach.call(c.children, function (x) {
          x.classList.remove('tm-ps-up'); x.style.setProperty('--tm-ps-nudge', '0px');
          var r = x.getBoundingClientRect(), L = r.left, R = r.right, nudge = 0;
          if (L < x0) { nudge = x0 - L; L += nudge; R += nudge; }
          var d = prev ? prev.R + G - L : 0;
          if (d > 0 && d <= 12 && x.classList.contains('tm-ps-pin') && !prev.x.classList.contains('tm-ps-first')) {
            prev.x.style.setProperty('--tm-ps-nudge', (prev.n - d).toFixed(1) + 'px');
          } else if (d > 0 && d <= 12) { nudge += d; L += d; R += d; }
          else if (d > 0) { x.classList.add('tm-ps-up'); raised = true; return; }
          x.style.setProperty('--tm-ps-nudge', nudge.toFixed(1) + 'px');
          prev = { x: x, R: R, n: nudge };
        });
        c.classList.toggle('tm-ps-two', raised);
      });
    }
    if (window.ResizeObserver) new ResizeObserver(function () { if (box.isConnected) fit(); }).observe(box);
    var timers = [];
    function later(fn, ms) { timers.push(setTimeout(function () { if (box.isConnected) fn(); }, ms)); }
    function show(i) { tEls[i].classList.add('tm-ps-shown'); }
    function answer(at) {
      var a = tEls[ans];
      if (at) { a.classList.add('tm-ps-qout'); later(function () { a.classList.remove('tm-ps-q', 'tm-ps-qout'); a.classList.add('tm-ps-got'); }, 200); }
      else { a.classList.remove('tm-ps-q'); a.classList.add('tm-ps-got'); }
    }
    function end() { tEls.forEach(function (x, i) { if (i !== ans) show(i); }); }
    function play() {
      if (box.dataset.state !== 'ready') return;
      box.dataset.state = 'playing';
      if (still()) { order.forEach(function (i) { bEls[i].classList.add('tm-ps-on'); }); answer(false); end(); fit(); box.dataset.state = 'done'; return; }
      var sweep = order.length >= 4 ? 600 : 700;
      box.style.setProperty('--tm-ps-sweep', sweep + 'ms');
      function step(j) {
        var i = order[j], e = back ? i : i + 1;
        bEls[i].classList.add('tm-ps-on');
        later(function () {
          if (e === ans) {
            answer(true);
            later(function () { box.classList.add('tm-ps-rest'); end(); later(function () { box.dataset.state = 'done'; }, back ? 400 : 0); }, 650);
          } else { show(e); later(function () { step(j + 1); }, 250); }
        }, sweep);
      }
      later(function () { step(0); }, 300);
    }
    return { el: box, play: play, edges: edges, order: order, stop: function () { timers.forEach(clearTimeout); } };
  }
  function durText(n) { var d = C.durOf(n); return t(d.k, d.v); }
  /** A little clock face with one hand (or both) lit: what was wrong in Fix the Clock. */
  function handPic(w) {
    var h = w === 'minute' ? '#141414' : '#FFD23F', m = w === 'hour' ? '#1F9D63' : '#FFD23F';
    return '<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="27" fill="#FFFDF2" stroke="#141414" stroke-width="3"/><line x1="30" y1="30" x2="30" y2="16" stroke="' + (w === 'minute' ? '#C8C3B3' : h) + '" stroke-width="' + (w === 'minute' ? 5 : 7) + '" stroke-linecap="round" transform="rotate(100 30 30)"/><line x1="30" y1="30" x2="30" y2="8" stroke="' + (w === 'hour' ? '#C8C3B3' : m) + '" stroke-width="' + (w === 'hour' ? 3.5 : 5) + '" stroke-linecap="round"/><circle cx="30" cy="30" r="3.5" fill="#141414"/></svg>';
  }

  // ---------------------------------------------------------------- Match the Time: pairs, four at a time
  function showMatch() {
    var R = S.run, c = screen('match');
    // a round: up to 4 pairs in a row, every card the same kind (a digital face, or words), so a grid never mixes them
    var rest = R.problems.slice(R.i), round = [];
    for (var ri = 0; ri < rest.length && round.length < 4 && rest[ri].type === 'pair' && (!round.length || rest[ri].with === round[0].with); ri++) round.push(rest[ri]);
    var top = el('div', 'tm-top'); top.appendChild(el('h2', '', t('lv.gm')));
    top.appendChild(el('span', 'tm-note', t('ui.round', { n: Math.floor(R.i / 4) + 1, m: Math.ceil(R.problems.length / 4) })));
    var srow = el('div', 'tm-striprow'); srow.appendChild(strip(R));
    c.appendChild(top); c.appendChild(srow);
    P = { p: round[0], tries: 0, hintsUsed: 0, last: null, lastAns: undefined, settled: false };
    P.try = el('span', 'tm-try'); P.try.id = 'tm-try'; P.try.hidden = true; srow.appendChild(P.try);
    var bot = botSays(c, [{ k: 'q.pair' }], 'talk');
    void bot;
    var grid = el('div', 'tm-clocks'), cards = el('div', 'tm-choices');
    var sel = null, state = round.map(function () { return { tries: 0, hints: 0, step: 0, why: null, done: false }; });
    P.feed = el('p', 'tm-feed'); P.feed.setAttribute('role', 'status');
    P.hintBox = el('p', 'tm-feed tm-hintbox'); P.hintBox.id = 'tm-hintline';
    var clockBtns = round.map(function (p, i) {
      var b = btn('tm-choice', null, function () { if (state[i].done) return; sfx('tap'); sel = i; P.p = p; P.tries = state[i].tries; P.last = state[i].last; P.lastAns = state[i].lastAns; paintTry(); clockBtns.forEach(function (x, j) { x.style.borderColor = j === i ? 'var(--accent-press)' : ''; x.setAttribute('aria-pressed', String(j === i)); }); });
      b.appendChild(makeClock({ t: p.t, small: true, readout: 'none' }).el);
      b.id = 'tm-mc' + i; b.dataset.t = String(p.t);
      var f = el('figure'); f.appendChild(b); grid.appendChild(f);
      return b;
    });
    var order = C.rng(R.seed * 7 + R.i + 3).shuffle(round.map(function (p, i) { return i; }));
    var cardBtns = order.map(function (i, k) {
      var p = round[i];
      var face = p.with === 'face';
      var b = btn('tm-choice' + (p.with === 'words' ? ' tm-words' : face ? ' tm-faces' : ''), face ? null : timeLabel(p.t, p.with === 'words' && S.band !== 'k2'), function () {
        if (sel === null) { var w = { k: 'q.pair' }; feed([w], 'hintbox'); speak([w]); return; }
        if (state[i].done && i !== sel) return;
        var s0 = state[sel], target = round[sel];
        sfx('tap');
        if (i === sel) {
          s0.done = true; R.res[R.i + sel] = { stars: C.starsFor(true, s0.tries, s0.hints), right: true };
          clockBtns[sel].classList.add('tm-right'); clockBtns[sel].disabled = true; b.classList.add('tm-right'); b.disabled = true;
          sfx('right'); var y = C.praiseOf(target, R.i + sel); feed([y], 'good'); speak([y]);
          sel = null; P.try.hidden = true; afterPair();
        } else {
          s0.tries++; s0.last = null; s0.lastAns = p.t;
          var why = C.readWhy(target.t, p.t, S.band);
          s0.last = why.last; s0.why = { k: why.k, v: why.v }; s0.step = 0; P.tries = s0.tries; P.lastAns = p.t;
          sfx('wrong'); shake(b);
          if (s0.tries >= 2) {
            s0.done = true; R.res[R.i + sel] = { stars: 0, right: false };
            clockBtns[sel].classList.add('tm-right'); clockBtns[sel].disabled = true;
            cardBtns.forEach(function (x) { if (x.dataset.i === String(sel)) { x.classList.add('tm-right'); x.disabled = true; } });
            var lines = [{ k: why.k, v: why.v }, { k: 'fb.shown' }]; feed(lines, 'bad'); speak(lines);
            sel = null; P.try.hidden = true; afterPair();
          } else { var l2 = [{ k: why.k, v: why.v }]; P.last = why.last; feed(l2, 'bad'); speak(l2); paintTry(); hint.classList.add('tm-lit'); }
        }
      });
      if (face) b.appendChild(digiFace(p.t, true));
      b.dataset.i = String(i); b.id = 'tm-mt' + k;
      cards.appendChild(b);
      return b;
    });
    c.appendChild(grid); c.appendChild(cards); c.appendChild(P.feed); c.appendChild(P.hintBox);
    var act = el('div', 'tm-actions tm-sticky');
    var hint = btn('tm-btn', '💡 ' + t('ui.hint'), function () {
      if (sel === null) { var w = { k: 'q.pair' }; feed([w], 'hintbox'); speak([w]); return; }
      var s0 = state[sel], hs = C.hintLines(round[sel], s0.last, S.band, s0.lastAns, s0.step, s0.why);
      if (!hs.length) return;
      s0.step++; if (s0.hints < 3) s0.hints++; showHint(s0.why, hs); hint.classList.remove('tm-lit');
    }, 'tm-hint');
    var next = btn('tm-btn tm-go', t('ui.next') + ' ▶', function () { sfx('tap'); R.i += round.length; showProblem(); }, 'tm-next');
    next.hidden = true;
    act.appendChild(hint); act.appendChild(next); c.appendChild(act);
    function afterPair() {
      var sp = MAIN.querySelector('.tm-strip'); if (sp) sp.replaceWith(strip(R));
      afterSettled(R);
      if (state.every(function (x) { return x.done; })) { next.hidden = false; hint.hidden = true; try { next.focus({ preventScroll: true }); } catch (e) { /* gone */ } }
    }
    speakSoon([{ k: 'q.pair' }]);
    focusTop();
  }

  // ---------------------------------------------------------------- the end of a part
  /**
   * The part's result into the game's own save, once a run, the moment its last problem is settled: the best stars,
   * the badge, the title, what it unlocks, and the run counted. In free play the platform hears the score then too
   * (BRB.gameOver: the player's own best), so nothing waits for the end card. -> R.done { got, max, right, newBadge,
   * newTitle }.
   */
  function saveDone(R) {
    if (R.done) return R.done;
    var max = R.problems.length * 3;
    var got = R.res.reduce(function (s2, x) { return s2 + (x ? x.stars : 0); }, 0), right = R.res.filter(function (x) { return x && x.right; }).length;
    // a teacher's set has its own problems (often fewer): its result is kept beside the part's own record, never in
    // it, so the map's "best of max" is always the part's own
    var k = key(R.band, R.part), book = R.set ? SAVE.sets : SAVE.prog, was = book[k];
    if (was && was.max !== max) was = null;   // a different number of problems: a record of its own
    book[k] = { best: Math.max(was ? was.best : 0, got), max: max, right: Math.max(was ? was.right || 0 : 0, right) };
    SAVE.runs[k] = (SAVE.runs[k] || 0) + 1;
    if (!R.set) delete SAVE.cur[k];   // a set never ends the part's own free play left part way
    var newBadge = null, newTitle = null;
    if (R.def && R.def.badge && right * 2 >= R.problems.length && !SAVE.badges[R.band + '.' + R.def.badge]) { SAVE.badges[R.band + '.' + R.def.badge] = Date.now(); newBadge = R.def.badge; }
    var tkey = R.band === 'k2' ? 'explorer' : 'master';
    if (!SAVE.titles[tkey] && C.levels(R.band).every(function (id) { return reached(R.band, id); })) { SAVE.titles[tkey] = Date.now(); SAVE.open[R.band] = 1; newTitle = tkey; }
    persist();
    R.done = { got: got, max: max, right: right, newBadge: newBadge, newTitle: newTitle };
    if (!R.set) finished(R);
    return R.done;
  }
  /** Confetti behind the end card's words, never over them (the card's own layer, under its text). */
  function confettiBehind(card) {
    if (still()) return;
    var layer = el('div', 'tm-confetti'); layer.setAttribute('aria-hidden', 'true');
    var colors = ['#66C792', '#FFD23F', '#5AA9D6', '#F28C6B', '#9B8CE0'];
    for (var i = 0; i < 36; i++) {
      var bit = el('i');
      bit.style.left = (2 + (i * 37) % 96) + '%'; bit.style.background = colors[i % colors.length];
      bit.style.animationDelay = ((i % 9) * 0.12).toFixed(2) + 's'; bit.style.animationDuration = (2.2 + (i % 5) * 0.3).toFixed(1) + 's';
      layer.appendChild(bit);
    }
    card.insertBefore(layer, card.firstChild);
    setTimeout(function () { layer.remove(); }, 4200);
  }
  function endPart() {
    var R = S.run, d = saveDone(R), max = d.max, got = d.got, right = d.right, newBadge = d.newBadge, newTitle = d.newTitle;
    var inSet = R.set, last = !inSet || R.set.i >= R.set.item.p.length - 1;
    var c = screen('end');
    c.classList.add('tm-end');
    c.appendChild(el('h2', '', inSet && last ? t('ui.setDone') : t('ui.partDone', { name: { key: 'lv.' + R.part } })));
    var sc = el('div'); c.appendChild(sc);
    if (newTitle) A.mountTitle(sc, { title: newTitle, still: still(), label: t('ti.' + newTitle) });
    else A.mountMastery(sc, { badge: newBadge || (R.def && R.def.badge && SAVE.badges[R.band + '.' + R.def.badge] ? R.def.badge : null), lit: C.levels(R.band).map(function (id) { return reached(R.band, id); }), still: still() });
    var st = el('div', 'tm-stars'); st.setAttribute('aria-hidden', 'true');
    var three = C.starRating(got, max);
    for (var i = 0; i < 3; i++) { var x = el('span'); x.innerHTML = A.star(i < three); st.appendChild(x); }
    c.appendChild(st);
    c.appendChild(el('p', 'tm-msg', t('ui.right', { n: right, m: R.problems.length }) + ' · ' + t('ui.stars', { n: got, m: max })));
    var lines = [{ k: 'tb.done' }];
    if (newBadge) { c.appendChild(el('p', 'tm-msg', '🏅 ' + t('ui.badgeNew', { name: { key: 'bd.' + newBadge } }))); lines.push({ k: 'tb.badge' }); }
    if (newTitle) { c.appendChild(el('p', 'tm-msg', '👑 ' + t('ui.titleNew', { name: { key: 'ti.' + newTitle } }))); lines = [{ k: 'tb.' + newTitle }]; }
    botSays(c, lines, 'cheer');
    if (USER.isGuest && (newBadge || newTitle)) c.appendChild(el('p', 'tm-note', '🔒 ' + t('ui.guestKeep')));
    sfx(newBadge || newTitle ? 'badge' : 'win');
    confettiBehind(c);
    var act = el('div', 'tm-actions');
    if (inSet && !last) {
      var s = R.set;
      act.appendChild(btn('tm-btn tm-go', t('ui.nextPart') + ' ▶', function () { sfx('tap'); nextSetPart(s, R); }, 'tm-nextpart'));
    } else {
      if (inSet) finished(R);
      if (!inSet) {
        // three ways on: the next lesson on the map (when there is one and it is open), new problems here, or the course map
        var parts = C.PARTS[R.band], at = parts.findIndex(function (p) { return p.id === R.part; }), nx = at >= 0 ? parts[at + 1] : null;
        if (nx && canEnter(R.band, nx.id)) {
          act.appendChild(btn('tm-btn tm-go', t('ui.nextLesson') + ' ▶', function () { sfx('tap'); if (nx.kind === 'beat') showBeat(); else startPart(R.band, nx.id, {}); }, 'tm-nextlesson'));
        }
        act.appendChild(btn('tm-btn' + (nx && canEnter(R.band, nx.id) ? '' : ' tm-go'), t('ui.again'), function () { sfx('tap'); startPart(R.band, R.part, { seed: 1 + Math.floor(Math.random() * 999998) }); }, 'tm-again'));
        act.appendChild(btn('tm-btn', t('ui.backCourse'), function () { sfx('tap'); showMap(R.band); }, 'tm-back'));
      } else if (S.preview) {
        act.appendChild(btn('tm-btn tm-go', t('ed.backEdit'), function () { sfx('tap'); S.set = null; S.preview = false; ED.keep = true; showEditor(null); }, 'tm-backedit'));
      } else {
        act.appendChild(btn('tm-btn tm-go', t('ui.home'), function () { sfx('tap'); S.set = null; showTitle(); }, 'tm-home2'));
      }
    }
    c.appendChild(act);
    speak(lines);
    focusTop();
  }
  /** The end card: BRB.gameOver once a run (a lesson step's end; the credit already came with setProgress). */
  function finished(R) {
    if (S.reported) return;
    S.reported = true;
    var right = R.res.filter(function (x) { return x && x.right; }).length, score = right + (R.set ? R.set.score : 0);
    // free play: the score with "right of all" as its words (digits only, the same in every language)
    try { if (B.gameOver) B.gameOver(R.set ? { won: true, score: score } : { won: true, score: score, label: right + '/' + R.problems.length }); } catch (e) { /* no SDK */ }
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
    var pool = C.levels('35').filter(function (id) { return reached('35', id); });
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
          else { sfx('wrong'); B2.misses++; b.classList.add('tm-wrong'); b.disabled = true; shake(b); var w = C.firstWhy(C.readWhy(p.t, x, '35')); fb.className = 'tm-feed tm-bad'; fb.textContent = t(w.k, w.v); }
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
    if (all) A.mountMastery(sc, { still: still(), lit: C.levels('35').map(function (id) { return reached('35', id); }) });
    if (best) c.appendChild(el('p', 'tm-msg', '⭐ ' + t('ui.newBest')));
    if (SAVE.beat.best) c.appendChild(el('p', 'tm-msg', t('ui.best', { s: (SAVE.beat.best / 1000).toFixed(1) })));
    c.appendChild(el('p', 'tm-note', t('ui.ownBest')));
    if (all) { sfx('win'); confettiBehind(c); }
    var act = el('div', 'tm-actions');
    act.appendChild(btn('tm-btn tm-go', t('ui.again'), function () { sfx('tap'); runBeat(!!SAVE.beat.more); }, 'tm-again'));
    act.appendChild(btn('tm-btn', t('ui.back'), function () { sfx('tap'); showMap('35'); }, 'tm-back'));
    c.appendChild(act);
    focusTop();
  }

  // ---------------------------------------------------------------- the teacher's editor (a set: band, parts, counts)
  var ED = null;
  function showEditor(from) {
    if (studentOnly()) return showTitle();   // (the set maker is the teacher's path)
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
    if (p.type === 'sched') s += ' ' + p.items.map(function (a) { return t('pl.' + a[0]) + ' ' + durText(a[1]); }).join(', ');
    return s;
  }
  function answerText(p) {
    var a = C.answerOf(p);
    if (a.time !== undefined) return timeLabel(a.time, false, a.ap);
    if (a.len !== undefined) return durText(a.len);
    if (a.word !== undefined) return a.word === 'yes' || a.word === 'no' || a.word === 'short' || a.word === 'long' ? t('ui.' + a.word) : t('dp.' + a.word);
    if (a.order) return a.order.map(function (x) { return t('act.' + x); }).join(', ');
    if (a.act !== undefined) return t('act.' + a.act);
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
    if (studentOnly()) return showTitle();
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
        hint: P && P.hintBox ? P.hintBox.textContent : '', step: P && P.step, tryText: P && P.try && !P.try.hidden ? P.try.textContent : '', yours: (document.getElementById('tm-yours') || {}).textContent || '', yoursShown: !!(document.getElementById('tm-yours') && document.getElementById('tm-yours').getClientRects().length),
        line: S.freeLine ? S.freeLine.get() : null, lineWin: S.freeLine ? S.freeLine.getWin() : null,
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
      if ((p.type === 'plan' && p.ask === 'arrive') || p.type === 'when') return answer(p.t);
      if (a.time !== undefined) return answer(p.type === 'read' || p.type === 'pair' || p.type === 'dread' ? C.mod(a.time, 720) : { t: C.mod(a.time, 720), pm: C.isPm(a.time) });
      answer(a.len !== undefined ? a.len : a.word !== undefined ? a.word : a.order || a.act);
    },
    tmStart: function (band, part, seed) { startPart(band, part, { seed: seed || 0 }); showProblem(); },
    // tests only: put the live clock at a time without counting it as moved (the drag tests start from 12:00)
    tmClockAt: function (x) { if (P && P.clock) P.clock.set(x); },
    // tests only: show this problem in place of the current one (a plan with no getting ready steps, say)
    tmProblem: function (p) { S.run.problems[S.run.i] = p; showProblem(); },
    tmMap: function (band) { S.band = band; showMap(band); },
    tmVoice: function (on) { VOICE.ok = !!on; paintHear(); },
  });
  begin();
})();
