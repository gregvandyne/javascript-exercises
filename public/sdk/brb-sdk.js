/* Oomba Academy in-frame SDK. Injected (inline) into every game frame before the game's own code.
 * Games run in an opaque-origin sandbox with no network; everything they may do with the platform
 * goes through window.BRB and postMessage to the parent play page, which validates every message.
 * Docs: docs/sdk.md */
(function () {
  'use strict';

  // ---- Lockdown: runs before any game code --------------------------------------------
  // The frame CSP already blocks fetch / XHR / WebSocket / EventSource, but two gaps are not
  // covered by any CSP directive, so we close them here, before the game's scripts run:
  //   1. WebRTC. No browser has a CSP directive for it, so connect-src 'none' does not stop a
  //      data channel. We delete every WebRTC entry point from this window, non-restorable.
  //   2. Window borrowing. The sanitizer removes <iframe>/<object>/<embed>/<frame> from stored
  //      HTML, but a game can still build one at runtime and reach a fresh window through it
  //      (a new browsing context has its own, un-deleted, WebRTC + network constructors). We
  //      make that inner window unreachable: contentWindow/contentDocument return null, and a
  //      frame-making element can never be attached to the page, so no child context is created
  //      (which also means window.frames stays empty and window[0] stays undefined).
  // Everything is defined non-configurable / non-writable so game code cannot put it back.
  (function lockdown() {
    var def = function (obj, name, desc) {
      try { Object.defineProperty(obj, name, desc); return true; } catch (e) { return false; }
    };
    var hardUndefined = function (obj, names) {
      names.forEach(function (n) {
        if (!def(obj, n, { value: undefined, writable: false, configurable: false, enumerable: false })) {
          try { obj[n] = undefined; } catch (e) { /* ignore */ }
        }
      });
    };
    // WebRTC: peer connection, data channel and every helper type we know of.
    hardUndefined(window, ['RTCPeerConnection', 'webkitRTCPeerConnection', 'mozRTCPeerConnection',
      'RTCDataChannel', 'webkitRTCDataChannel', 'RTCSessionDescription', 'RTCIceCandidate',
      'RTCRtpSender', 'RTCRtpReceiver', 'RTCRtpTransceiver', 'RTCCertificate', 'RTCDtlsTransport',
      'RTCIceTransport', 'RTCSctpTransport', 'RTCDataChannelEvent', 'RTCPeerConnectionIceEvent',
      'RTCPeerConnectionIceErrorEvent', 'RTCTrackEvent', 'RTCStatsReport', 'RTCError', 'RTCErrorEvent']);

    // Inner windows/documents of frame-ish elements are off limits.
    var nullGet = { get: function () { return null; }, configurable: false, enumerable: true };
    ['HTMLIFrameElement', 'HTMLFrameElement', 'HTMLObjectElement', 'HTMLEmbedElement'].forEach(function (c) {
      var proto = window[c] && window[c].prototype; if (!proto) return;
      def(proto, 'contentWindow', nullGet);
      def(proto, 'contentDocument', nullGet);
      if ('getSVGDocument' in proto) def(proto, 'getSVGDocument', { value: function () { return null; }, writable: false, configurable: false });
    });

    // document.write/open could re-open the document and wipe these locks before the game's own
    // scripts re-run, or inject a frame; games never need them.
    def(document, 'write', { value: function () {}, writable: false, configurable: false });
    def(document, 'writeln', { value: function () {}, writable: false, configurable: false });
    def(document, 'open', { value: function () { return document; }, writable: false, configurable: false });

    // Stop a child browsing context from ever being created. If a frame-ish element never joins
    // the live document it gets no window, so there is nothing to borrow and nothing in
    // window.frames. We screen every DOM-insertion path for these tags.
    var FRAME_TAGS = { IFRAME: 1, FRAME: 1, OBJECT: 1, EMBED: 1, PORTAL: 1, FRAMESET: 1 };
    var FRAME_SEL = 'iframe,frame,object,embed,portal,frameset';
    var isFrameish = function (node) {
      try {
        if (node && node.tagName && FRAME_TAGS[node.tagName.toUpperCase()]) return true;
        // A wrapper element (nodeType 1) or a fragment (nodeType 11, e.g. from a <template> or Range) can
        // carry frame elements as descendants; querySelector finds them wherever they are.
        if (node && (node.nodeType === 1 || node.nodeType === 11) && node.querySelector && node.querySelector(FRAME_SEL)) return true;
      } catch (e) { /* ignore */ }
      return false;
    };
    var scrub = function (node) {
      // Remove frame elements from a subtree about to be inserted, leaving the rest intact.
      try {
        if (node && node.tagName && FRAME_TAGS[node.tagName.toUpperCase()]) return null;
        if (node && node.querySelectorAll) {
          var bad = node.querySelectorAll(FRAME_SEL);
          for (var i = 0; i < bad.length; i++) if (bad[i].parentNode) bad[i].parentNode.removeChild(bad[i]);
        }
      } catch (e) { /* ignore */ }
      return node;
    };
    var wrapInsert = function (proto, name) {
      if (!proto || typeof proto[name] !== 'function') return;
      var orig = proto[name];
      def(proto, name, { value: function () {
        var args = arguments;
        for (var i = 0; i < args.length; i++) {
          var a = args[i];
          if (a && typeof a === 'object' && a.nodeType) { if (isFrameish(a)) return a; scrub(a); }
        }
        return orig.apply(this, args);
      }, writable: false, configurable: false });
    };
    ['appendChild', 'insertBefore', 'replaceChild', 'moveBefore'].forEach(function (m) { wrapInsert(window.Node && Node.prototype, m); });
    ['append', 'prepend', 'before', 'after', 'replaceWith', 'replaceChildren'].forEach(function (m) {
      wrapInsert(window.Element && Element.prototype, m);
      wrapInsert(window.DocumentFragment && DocumentFragment.prototype, m);
      wrapInsert(window.Document && Document.prototype, m);
    });
    // insertAdjacentElement returns the element but never attaches a frame (nor a wrapper carrying one);
    // a safe element is scrubbed first, like the other insert paths.
    if (window.Element && typeof Element.prototype.insertAdjacentElement === 'function') {
      var origIAE = Element.prototype.insertAdjacentElement;
      def(Element.prototype, 'insertAdjacentElement', { value: function (pos, el) {
        if (el && typeof el === 'object' && el.nodeType) { if (isFrameish(el)) return el; scrub(el); }
        return origIAE.call(this, pos, el);
      }, writable: false, configurable: false });
    }
    // Range.insertNode / Range.surroundContents attach a node straight into the live document, bypassing the
    // Node/Element insert methods above, so they are screened the same way.
    ['insertNode', 'surroundContents'].forEach(function (m) { wrapInsert(window.Range && Range.prototype, m); });
    // String-based insertion (the parser builds and attaches the frame itself, with no appendChild call).
    var FRAME_RE = /<(iframe|frame|frameset|object|embed|portal)[\s/>]/i;
    var stripFrames = function (s) { return FRAME_RE.test(s) ? s.replace(/<(iframe|frame|frameset|object|embed|portal)\b[\s\S]*?(<\/\1\s*>|>)/gi, '') : s; };
    if (window.Element && typeof Element.prototype.insertAdjacentHTML === 'function') {
      var origIAH = Element.prototype.insertAdjacentHTML;
      def(Element.prototype, 'insertAdjacentHTML', { value: function (pos, html) {
        return origIAH.call(this, pos, stripFrames(String(html)));
      }, writable: false, configurable: false });
    }
    ['Element', 'ShadowRoot'].forEach(function (n) {
      var ctor = window[n]; if (!ctor || !ctor.prototype || typeof ctor.prototype.setHTMLUnsafe !== 'function') return;
      var orig = ctor.prototype.setHTMLUnsafe;
      def(ctor.prototype, 'setHTMLUnsafe', { value: function (html) { return orig.call(this, stripFrames(String(html))); }, writable: false, configurable: false });
    });
    [['Element', 'innerHTML'], ['Element', 'outerHTML'], ['ShadowRoot', 'innerHTML']].forEach(function (pair) {
      var ctor = window[pair[0]]; if (!ctor || !ctor.prototype) return;
      var d = Object.getOwnPropertyDescriptor(ctor.prototype, pair[1]); if (!d || !d.set) return;
      def(ctor.prototype, pair[1], { configurable: false, enumerable: d.enumerable,
        get: d.get, set: function (html) { d.set.call(this, stripFrames(String(html))); } });
    });
    // A detached document (DOMParser / createHTMLDocument) has defaultView === null, so it hands
    // out no usable window; Range.createContextualFragment still flows through the insert guards above.

    // Backstop: if a child browsing context ever appears (window.length > 0) through a path we did not wrap,
    // pull its frame elements back out. A child context's WebRTC is usable the instant it is attached, so this
    // is defence-in-depth behind the synchronous insert guards, not the guard itself. Gated on window.length,
    // so the common case (no child context) is one integer check, not a document query, on every mutation.
    var sweepFrames = function () {
      try {
        if (!window.length) return;
        var bad = document.querySelectorAll(FRAME_SEL);
        for (var i = 0; i < bad.length; i++) if (bad[i].parentNode) bad[i].parentNode.removeChild(bad[i]);
      } catch (e) { /* ignore */ }
    };
    try {
      if (window.MutationObserver) {
        var watch = function () { new MutationObserver(sweepFrames).observe(document.documentElement, { childList: true, subtree: true }); sweepFrames(); };
        if (document.documentElement) watch(); else document.addEventListener('DOMContentLoaded', watch);
      }
    } catch (e) { /* ignore */ }
  })();

  var INIT = window.__BRB_INIT__ || {};
  var parentWin = window.parent;
  function send(type, payload, transfer) {
    try { var m = payload || {}; m.brb = 1; m.type = type; if (transfer) parentWin.postMessage(m, '*', transfer); else parentWin.postMessage(m, '*'); } catch (e) { /* ignore */ }
  }

  // ---- Oomba Live: the frame's private line to the live page, and no typing ------------------
  // A live frame (INIT.live, from /live/frame/...) talks to the page over a MessagePort made here, before the game's
  // code runs, and handed to the page with the first brb:ready. A page the frame navigates to never has that port, so
  // no roster or game data can reach it (the page also tears the frame down on a second load). Everything sent is
  // checked here against the wire protocol (docs/live-protocol.md) and checked again by the page and the server. Game
  // event data can hold only numbers, booleans, null and identifier tokens, so a game can never become a chat; and in a
  // live frame nothing can be typed: prompt() is gone, and text boxes and editable elements are read-only.
  var LIVE = INIT.live && typeof INIT.live === 'object' ? INIT.live : null, livePort = null, liveChan = null;
  var liveSubs = [], liveQueue = [];
  var LIVE_TOKEN = /^[a-z0-9_-]{1,24}$/, LIVE_KIND = /^[a-z][a-z0-9_-]{0,23}$/;
  function liveData(d, depth) {
    if (d === null || typeof d === 'boolean') return true;
    if (typeof d === 'number') return isFinite(d);
    if (typeof d === 'string') return LIVE_TOKEN.test(d);
    if (depth >= 2 || typeof d !== 'object') return false;
    var keys = Object.keys(d);
    if (Array.isArray(d)) return d.length <= 64 && d.every(function (x) { return liveData(x, depth + 1); });
    return keys.length <= 32 && keys.every(function (k) { return LIVE_TOKEN.test(k) && liveData(d[k], depth + 1); });
  }
  var isInt = function (v, lo, hi) { return typeof v === 'number' && Math.floor(v) === v && v >= lo && v <= hi; };
  // What a frame may say, and its exact shape (anything else is dropped with a warning in the console).
  var LIVE_OUT = {
    rdy: function (m) { return { view: m.view === '2d' ? '2d' : '3d', cfg: m.cfg && typeof m.cfg === 'object' ? JSON.parse(JSON.stringify(m.cfg)) : undefined }; },
    mv: function (m) { var p = m.p; return Array.isArray(p) && p.length === 5 && isInt(p[0], -100000, 100000) && isInt(p[1], -100000, 100000) && isInt(p[2], -100000, 100000) && isInt(p[3], 0, 255) && isInt(p[4], 0, 7) ? { p: p.slice() } : null; },
    ev: function (m) { if (!LIVE_KIND.test(String(m.k)) || !liveData(m.d, 0)) return null; var o = { k: m.k, d: m.d };
      // to: 'host' (anyone), 'team' (a player: their own team and the host) or a seat (the host); tm: a team (the host).
      // A target that is not allowed drops the event (never sent to everyone instead).
      var host = LIVE.role === 'host';
      if (m.to !== undefined && m.to !== null) { if (m.to === 'host' || (m.to === 'team' && !host) || (host && isInt(m.to, 1, 100000))) o.to = m.to; else return null; }
      if (m.tm !== undefined && m.tm !== null) { if (host && isInt(m.tm, 1, 6) && o.to === undefined) o.tm = m.tm; else return null; }
      return JSON.stringify(o).length <= 600 ? o : null; },
    sc: function (m) { return isInt(m.n, 0, 1e6) ? { n: m.n } : null; },
    it: function (m) { return isInt(m.i, 0, 199) ? { i: m.i, ok: !!m.ok } : null; },
    // c: a choice (0-3), or a country on a map question (Atlas Quest Live: up to 255)
    an: function (m) { return isInt(m.i, 0, 1000) && isInt(m.c, 0, 255) && isInt(m.e, 0, 600000) ? { i: m.i, c: m.c, e: m.e } : null; },
    em: function (m) { return isInt(m.e, 0, 5) ? { e: m.e } : null; },
    st: function (m) { return LIVE.role === 'host' && m.d && typeof m.d === 'object' ? { d: JSON.parse(JSON.stringify(m.d)) } : null; }
  };
  var liveApi = null;
  if (LIVE && typeof MessageChannel === 'function') {
    liveChan = new MessageChannel(); livePort = liveChan.port1;
    livePort.onmessage = function (e) {
      var m = e.data; if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
      if (!liveSubs.length) { if (liveQueue.length < 500) liveQueue.push(m); return; }
      for (var i = 0; i < liveSubs.length; i++) { try { liveSubs[i](m); } catch (err) { if (window.console) console.error(err); } }
    };
    var liveInit = JSON.parse(JSON.stringify({ v: 1, role: LIVE.role === 'host' ? 'host' : 'player', seat: LIVE.seat | 0, frame: LIVE.frame, nameMode: LIVE.nameMode, mode: LIVE.mode, nicks: Array.isArray(LIVE.nicks) ? LIVE.nicks : [], view: LIVE.view === '2d' ? '2d' : '3d', me: LIVE.me || null,
      // the 8 team presets (colour, ink, shape, icon, name in the frame's language): strings only
      teamPresets: (Array.isArray(LIVE.teamPresets) ? LIVE.teamPresets : []).slice(0, 8).map(function (p) { var o = {}; ['id', 'color', 'ink', 'shape', 'icon', 'name', 'shapeName'].forEach(function (k) { o[k] = p && typeof p[k] === 'string' ? p[k].slice(0, 40) : ''; }); return o; }) }));
    liveApi = {
      v: 1, active: true, init: null,
      send: function (t, m) {
        var f = LIVE_OUT[t], o = f && m && typeof m === 'object' ? f(m) : null;
        if (!o) { if (window.console) console.warn('[oomba live] not sent: ' + t + ' (see docs/kit-api.md, Live class games)'); return false; }
        o.t = t; try { livePort.postMessage(o); return true; } catch (e) { return false; }
      },
      on: function (fn) {
        if (typeof fn !== 'function') return;
        liveSubs.push(fn);
        if (liveQueue.length) { var q = liveQueue; liveQueue = []; q.forEach(function (m) { try { fn(m); } catch (err) { /* game's own */ } }); }
      }
    };
    liveApi.init = deepFreezeEarly(liveInit);
    // No typing in a live frame (the only text anyone enters in Oomba Live is the join code, on the site's own page).
    try { Object.defineProperty(window, 'prompt', { value: function () { return null; }, writable: false, configurable: false }); } catch (e) { /* ignore */ }
    var OPEN_TYPES = { button: 1, submit: 1, reset: 1, range: 1, checkbox: 1, radio: 1, color: 1, image: 1, file: 0, hidden: 1 };
    // The one exception: Doodle Hoot Live's guess box (the built-in mode 'doodle' with typed guesses: the server sets
    // INIT.live.guess for a player's frame). Its text goes to the server only, never to another player.
    var GUESS_BOX = LIVE.guess === 1 && LIVE.mode === 'doodle' && LIVE.role !== 'host';
    var lockText = function (root) {
      try {
        var list = root.querySelectorAll ? root.querySelectorAll('input,textarea,[contenteditable]') : [];
        var one = function (el) {
          if (el.tagName === 'INPUT' && OPEN_TYPES[String(el.type || 'text').toLowerCase()] === 1) return;
          if (GUESS_BOX && el.tagName === 'INPUT' && String(el.type || 'text').toLowerCase() === 'text' && el.hasAttribute('data-live-guess')) return;
          if (el.tagName === 'INPUT' && String(el.type).toLowerCase() === 'file') el.disabled = true;
          if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') { if (!el.readOnly) el.readOnly = true; }
          if (el.hasAttribute && el.hasAttribute('contenteditable') && el.getAttribute('contenteditable') !== 'false') el.setAttribute('contenteditable', 'false');
        };
        if (root.tagName) one(root);
        for (var i = 0; i < list.length; i++) one(list[i]);
      } catch (e) { /* ignore */ }
    };
    var watchText = function () {
      lockText(document.documentElement);
      try { new MutationObserver(function (recs) { recs.forEach(function (r) { if (r.type === 'attributes') lockText(r.target); else for (var i = 0; i < r.addedNodes.length; i++) if (r.addedNodes[i].nodeType === 1) lockText(r.addedNodes[i]); }); })
        .observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['contenteditable', 'type', 'readonly'] }); } catch (e) { /* ignore */ }
    };
    if (document.documentElement) watchText(); else document.addEventListener('DOMContentLoaded', watchText);
  }
  // ---- Online matches: two players on their own devices (docs/sdk.md "Online matches") -------------
  // Like Oomba Live, a match frame (INIT.match) gets a private MessagePort, handed to the page with the first brb:ready;
  // the page relays to the server. What a game sends is checked here (and again by the page and the server): kind 'mv'
  // or 'act', and an object of up to 8 one- or two-letter keys holding integers 0-9999 or booleans. Never a string, so a
  // match can never carry text. Any game may call BRB.match.menu() (the site's "Play online" sheet, for online games).
  var MATCH = INIT.match && typeof INIT.match === 'object' ? INIT.match : null, matchChan = null, matchPort = null;
  var matchSubs = [], matchQueue = [];
  function matchData(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    var keys = Object.keys(d), out = {}; if (keys.length > 8) return null;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], v = d[k];
      if (!/^[a-z]{1,2}$/.test(k)) return null;
      if (typeof v === 'boolean' || isInt(v, 0, 9999)) out[k] = v; else return null;
    }
    return out;
  }
  var matchApi = {
    v: 1, active: false, init: null,
    menu: function () { send('brb:online', {}); },
    send: function () { return false; }, on: function () {}, leave: function () {}
  };
  if (MATCH && typeof MessageChannel === 'function') {
    matchChan = new MessageChannel(); matchPort = matchChan.port1;
    matchPort.onmessage = function (e) {
      var m = e.data; if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
      if (!matchSubs.length) { if (matchQueue.length < 500) matchQueue.push(m); return; }
      for (var i = 0; i < matchSubs.length; i++) { try { matchSubs[i](m); } catch (err) { if (window.console) console.error(err); } }
    };
    matchApi.active = true;
    matchApi.init = deepFreezeEarly({ v: 1, seat: MATCH.seat === 1 ? 1 : 0 });
    matchApi.send = function (k, d) {
      var data = matchData(d);
      if ((k !== 'mv' && k !== 'act') || !data) { if (window.console) console.warn('[oomba match] not sent: ' + k + ' (numbers and booleans only, see docs/sdk.md)'); return false; }
      try { matchPort.postMessage({ t: 'ev', k: k, d: data }); return true; } catch (e) { return false; }
    };
    matchApi.on = function (fn) {
      if (typeof fn !== 'function') return;
      matchSubs.push(fn);
      if (matchQueue.length) { var q = matchQueue; matchQueue = []; q.forEach(function (m) { try { fn(m); } catch (err) { /* game's own */ } }); }
    };
    matchApi.leave = function () { try { matchPort.postMessage({ t: 'leave' }); } catch (e) { /* ignore */ } };
  }
  // ---- Leaving part way (BRB.leaveGuard): the page asks the game before it leaves ------------------------------------
  // A game with something under way (a set of problems started) gives a function that asks the player, in the game's
  // own words, whether to leave (docs/sdk.md). While one is set, the play page asks it before any way out of the page:
  // its Back links, the browser's Back, Homeroom's layer (its bar, Escape). The page waits for the answer only when the
  // game says at once that it is asking (brb:leave-asking), so a game that stopped answering never keeps anyone there.
  var leaveFn = null;
  window.addEventListener('message', function (e) {
    var m = e.data;
    if (e.source !== parentWin || !m || m.brb !== 1 || m.type !== 'brb:leave-ask' || typeof m.id !== 'number') return;
    var id = m.id, fn = leaveFn;
    if (!fn) { send('brb:leave-answer', { id: id, ok: true }); return; }
    send('brb:leave-asking', { id: id });
    var answer = function (ok) { send('brb:leave-answer', { id: id, ok: ok !== false }); };
    try { Promise.resolve(fn()).then(answer, function () { answer(true); }); } catch (err) { answer(true); }
  });
  // ---- Polls (BRB.poll): asked of the page with postMessage, answered by the page (public/js/play.js) ----------------
  var pollWait = {}, pollN = 0;
  window.addEventListener('message', function (e) {
    var m = e.data;
    if (e.source !== parentWin || !m || m.brb !== 1 || m.type !== 'brb:pollResult' || typeof m.n !== 'number' || !pollWait[m.n]) return;
    var done = pollWait[m.n]; delete pollWait[m.n];
    done(m.off ? null : { a: m.a | 0, b: m.b | 0, total: m.total | 0, min: m.min | 0 });
  });
  function pollAsk(item, choice, seat) {
    return new Promise(function (resolve) {
      item = String(item || ''); choice = choice === 1 ? 1 : choice === 0 ? 0 : -1; seat = seat | 0;
      if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(item) || choice < 0 || seat < 0 || seat > 5) { resolve(null); return; }
      var n = ++pollN; pollWait[n] = resolve;
      setTimeout(function () { if (pollWait[n]) { delete pollWait[n]; resolve(null); } }, 5000);
      send('brb:poll', { item: item, choice: choice, seat: seat, n: n });
    });
  }
  // ---- Loudness (BRB.loudness): how loud the room is, as a number from the play page (docs/sdk.md "Loudness") ----------
  // The official noise meters and Builder games that use it (server/services/mic-games.js). The PAGE (the play page, or the
  // Studio page for the preview) opens the microphone after a tap and posts one dBFS number (-100..0) about 20 times a
  // second; this frame never touches the microphone (it can't: it is opaque-origin and its header says microphone=()).
  // Covers, Live frames and online matches answer 'off'. Audio never exists in here, only the number.
  var LOUD_STATES = ['ready', 'on', 'off', 'idle', 'denied', 'nodevice', 'busy', 'unavailable', 'needsTap', 'stopped'];
  // loudWanted: this game called start() (and not stop() since). Only then does it keep the page's lease alive: an 'on'
  // it never asked for (a start left over from before a reload) is answered with stop at once.
  var loudSubs = [], loudStateSubs = [], loudWait = null, loudKeep = null, loudState = 'idle', loudKnown = null, loudWanted = false;
  function loudKeepOn(on) {
    if (!on) { if (loudKeep) { clearInterval(loudKeep); loudKeep = null; } return; }
    if (!loudKeep) { send('brb:loud', { op: 'keep' }); loudKeep = setInterval(function () { send('brb:loud', { op: 'keep' }); }, 2000); }
  }
  function loudSet(st) {
    if (st === 'on' && !loudWanted) { send('brb:loud', { op: 'stop' }); st = 'idle'; }
    loudState = st;
    // the lease stays alive while the page waits for its own "Tap to start listening" (needsTap) too
    loudKeepOn(loudWanted && (st === 'on' || st === 'needsTap'));
    if (st !== 'on' && st !== 'needsTap' && st !== 'ready') loudWanted = false;
    loudStateSubs.slice().forEach(function (fn) { try { fn(st); } catch (err) { /* game's own */ } });
  }
  window.addEventListener('message', function (e) {
    var m = e.data;
    if (e.source !== parentWin || !m || m.brb !== 1) return;
    if (m.type === 'brb:loudState' && LOUD_STATES.indexOf(m.state) >= 0) {
      if (m.state === 'ready') { loudKnown = true; if (loudWait && loudWait.hello) { var h = loudWait; loudWait = null; h.done('ready'); } return; }
      if (loudWait && loudWait.hello && m.state !== 'off') { loudKnown = true; var h2 = loudWait; loudWait = null; h2.done('ready'); return; }
      if (m.state === 'off') loudKnown = false;
      if (loudWait && !loudWait.hello) { var w = loudWait; loudWait = null; w.done(m.state); }
      else if (loudWait && loudWait.hello && m.state === 'off') { var w2 = loudWait; loudWait = null; w2.done('off'); }
      loudSet(m.state);
    } else if (m.type === 'brb:level' && typeof m.db === 'number' && m.db >= -100 && m.db <= 0 && loudState === 'on') {
      var db = Math.round(m.db * 10) / 10;
      loudSubs.slice().forEach(function (fn) { try { fn(db); } catch (err) { /* game's own */ } });
    }
  });
  function loudAsk(op, ms, hello) {
    return new Promise(function (resolve) {
      if (loudWait) loudWait.done(null);
      var w = { hello: hello, done: function (st) { if (w.over) return; w.over = true; clearTimeout(w.t); resolve(st); } };
      w.t = setTimeout(function () { if (loudWait === w) loudWait = null; if (!hello) loudWanted = false; w.done(hello ? 'off' : 'unavailable'); }, ms);
      loudWait = w; send('brb:loud', { op: op });
    });
  }
  var loudApi = {
    /** Can this page listen at all? -> Promise<boolean> (false on every other page, after at most 800 ms). Only the
     *  page's own answer is remembered: a timeout says false this time and asks again next time. */
    available: function () {
      if (loudKnown !== null) return Promise.resolve(loudKnown);
      return loudAsk('hello', 800, true).then(function (st) { if (st === 'ready') loudKnown = true; return st === 'ready'; });
    },
    /** Ask the page to listen; call it from a tap. -> Promise<state>: 'on' | 'off' | 'denied' | 'nodevice' | 'busy' |
     *  'unavailable' | 'needsTap'. (The browser may show its microphone prompt first, so this can take a while.) */
    start: function () {
      return loudApi.available().then(function (ok) {
        if (!ok) { loudSet('off'); return 'off'; }
        loudWanted = true;
        return loudAsk('start', 120000, false);
      });
    },
    /** Stop listening (the page stops every microphone track). */
    stop: function () { loudWanted = false; loudKeepOn(false); loudState = 'idle'; send('brb:loud', { op: 'stop' }); },
    /** fn(db) about 20 times a second while on; -> off(). */
    on: function (fn) { if (typeof fn !== 'function') return function () {}; loudSubs.push(fn); return function () { var i = loudSubs.indexOf(fn); if (i >= 0) loudSubs.splice(i, 1); }; },
    /** fn(state) when the page changes it ('stopped': the teacher pressed Stop, the page was hidden, ...); -> off(). */
    onState: function (fn) { if (typeof fn !== 'function') return function () {}; loudStateSubs.push(fn); return function () { var i = loudStateSubs.indexOf(fn); if (i >= 0) loudStateSubs.splice(i, 1); }; },
  };
  Object.defineProperty(loudApi, 'state', { get: function () { return loudState; }, enumerable: true });

  function deepFreezeEarly(o) { if (o && typeof o === 'object') { Object.keys(o).forEach(function (k) { deepFreezeEarly(o[k]); }); Object.freeze(o); } return o; }

  // ---- Canvas contexts: remember which kind each canvas got -----------------------------
  // A canvas can only ever have one kind of context, so BRB.fx.fit() must never make a 2D one on a
  // canvas that is (or will be) used for WebGL. We note the kind when the game creates it.
  var ctxKind = new WeakMap(), pendingScale = new WeakMap();
  try {
    var origGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind) {
      var c = origGetContext.apply(this, arguments);
      if (c && !ctxKind.has(this)) {
        ctxKind.set(this, String(kind));
        // fit() ran before the game made its 2D context: start that context at the fitted scale.
        if (String(kind) === '2d' && pendingScale.has(this)) { try { var d = pendingScale.get(this); c.setTransform(d, 0, 0, d, 0, 0); } catch (e) { /* ignore */ } }
      }
      return c;
    };
  } catch (e) { /* ignore */ }

  // ---- Device check for 3D games --------------------------------------------------------
  // The server marks games that need WebGL 2 and import maps (Three.js games) in INIT.device. If this
  // browser can't do them, or the 3D picture is lost and does not come back, we show a friendly,
  // translated message instead of a blank screen.
  var DEV = INIT.device && typeof INIT.device === 'object' ? INIT.device : null;
  var devBox = null, RESTORE_MS = 4000;
  function deviceMessage(why) {
    if (!DEV || devBox) return;
    // A lost 3D picture happens on new phones and tablets too (GPU reset, memory pressure, coming back from
    // the background), so it gets its own message and a "Try again" button that asks the page to reload the game. The
    // "needs a newer device" wording is only for a browser that truly can't run the game (no import maps / WebGL 2).
    var lost = why === 'lost';
    function show() {
      if (devBox) return;
      devBox = document.createElement('div'); devBox.id = 'brb-device'; devBox.setAttribute('role', 'alert'); devBox.setAttribute('data-why', why);
      devBox.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:20px;background:#1d2340;font-family:system-ui,sans-serif;text-align:center';
      var card = document.createElement('div');
      card.style.cssText = 'background:#fff;color:#1d2340;border-radius:28px;padding:28px 22px;max-width:420px;width:100%;box-shadow:0 10px 0 rgba(0,0,0,.25)';
      if (INIT.user && INIT.user.dir === 'rtl') card.dir = 'rtl';
      var emo = document.createElement('div'); emo.setAttribute('aria-hidden', 'true'); emo.textContent = lost ? '\ud83c\udfae' : '\ud83d\udcf1\ud83d\udcbb';
      emo.style.cssText = 'font-size:56px;line-height:1.1';
      var h = document.createElement('h2');
      h.textContent = lost ? (typeof DEV.lostTitle === 'string' && DEV.lostTitle ? DEV.lostTitle : 'Oops, the 3D picture stopped')
        : (typeof DEV.title === 'string' && DEV.title ? DEV.title : 'This activity needs a newer device or browser');
      h.style.cssText = 'margin:12px 0 8px;font:800 26px/1.15 system-ui,sans-serif';
      var p = document.createElement('p');
      p.textContent = lost ? (typeof DEV.lostText === 'string' && DEV.lostText ? DEV.lostText : 'Tap Try again to start it over.')
        : (typeof DEV.text === 'string' && DEV.text ? DEV.text : 'Try it on a newer tablet or computer, or update the browser. There are lots of other activities to play too!');
      p.style.cssText = 'margin:0;font:600 18px/1.4 system-ui,sans-serif;color:#55607a';
      card.appendChild(emo); card.appendChild(h); card.appendChild(p);
      if (lost) {
        var btn = document.createElement('button'); btn.type = 'button';
        btn.textContent = typeof DEV.retry === 'string' && DEV.retry ? DEV.retry : 'Try again';
        btn.style.cssText = 'margin-top:20px;min-height:52px;padding:0 28px;border:0;border-radius:16px;background:#2f6bff;color:#fff;font:800 20px system-ui,sans-serif;cursor:pointer;box-shadow:0 5px 0 #1b47c7';
        // The page reloads the game: a reload started in here goes without the sign-in cookie, so the server refuses it.
        btn.addEventListener('click', function () { send('brb:retry'); });
        card.appendChild(btn);
      }
      devBox.appendChild(card);
      (document.body || document.documentElement).appendChild(devBox);
    }
    if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
  }
  var devMissing = [];
  if (DEV) {
    var missing = devMissing;
    if (DEV.importmap) {
      // Only say import maps are missing when the browser can tell us so. A browser with no
      // HTMLScriptElement.supports() is "unknown": let it try and the template's own 20 s fallback handle it.
      var hasSupports = false, maps = true;
      try { hasSupports = typeof HTMLScriptElement.supports === 'function'; if (hasSupports) maps = !!HTMLScriptElement.supports('importmap'); } catch (e) { /* ignore */ }
      if (hasSupports && !maps) missing.push('importmap');
    }
    if (DEV.webgl2) {
      // A real (tiny) context tells us more than the API existing: a blocked graphics chip has the API but no context.
      var gl = null; try { gl = document.createElement('canvas').getContext('webgl2'); var lose = gl && gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); } catch (e) { gl = null; }
      if (!gl) missing.push('webgl2');
    }
    // A live class game with its own 2D path (<meta name="oomba-live" content="2d">) draws that instead of the card.
    if (missing.length && DEV.fallback !== '2d') deviceMessage(missing.join(' '));
    // A lost 3D picture: if the game does not ask for it back (preventDefault), or it is not back soon, say so.
    window.addEventListener('webglcontextlost', function (e) {
      var cv = e.target;
      setTimeout(function () {   // after the game's own handlers have run
        if (!cv || !cv.isConnected) return;
        if (!e.defaultPrevented) { deviceMessage('lost'); return; }
        var t = setTimeout(function () { if (cv.isConnected) deviceMessage('lost'); }, RESTORE_MS);
        cv.addEventListener('webglcontextrestored', function () { clearTimeout(t); }, { once: true });
      }, 0);
    }, true);
    window.addEventListener('webglcontextrestored', function () {
      if (devBox && devBox.getAttribute('data-why') === 'lost') { devBox.remove(); devBox = null; }
    }, true);
  }

  // ---- Cloud save + localStorage shim -------------------------------------------------
  var store = {};
  var seed = INIT.save || {};
  Object.keys(seed).forEach(function (k) { if (typeof seed[k] === 'string') store[k] = seed[k]; });
  var MAX = 450000, timer = null;
  function size() { var n = 0; for (var k in store) n += k.length + store[k].length; return n; }
  function flush() { timer = null; send('brb:save', { data: store }); }
  function queue() { if (!INIT.canSave) return; if (timer) clearTimeout(timer); timer = setTimeout(flush, 400); }
  function makeStorage(backing, persist) {
    var api = {
      getItem: function (k) { k = String(k); return Object.prototype.hasOwnProperty.call(backing, k) ? backing[k] : null; },
      setItem: function (k, v) {
        k = String(k); v = String(v); var old = backing[k]; backing[k] = v;
        if (persist && size() > MAX) { if (old === undefined) delete backing[k]; else backing[k] = old; var e = new Error('Save is full'); e.name = 'QuotaExceededError'; throw e; }
        if (persist) queue();
      },
      removeItem: function (k) { k = String(k); if (k in backing) { delete backing[k]; if (persist) queue(); } },
      clear: function () { Object.keys(backing).forEach(function (k) { delete backing[k]; }); if (persist) queue(); },
      key: function (i) { return Object.keys(backing)[i] || null; }
    };
    Object.defineProperty(api, 'length', { get: function () { return Object.keys(backing).length; } });
    return api;
  }
  var local = makeStorage(store, true), session = makeStorage({}, false);
  try { Object.defineProperty(window, 'localStorage', { configurable: true, get: function () { return local; } }); } catch (e) { /* ignore */ }
  try { Object.defineProperty(window, 'sessionStorage', { configurable: true, get: function () { return session; } }); } catch (e) { /* ignore */ }
  window.addEventListener('pagehide', function () { if (timer) { clearTimeout(timer); flush(); } });

  // ---- Fullscreen + orientation routed through the parent ------------------------------
  function askFullscreen() { send('brb:fullscreen', { on: true }); return Promise.resolve(); }
  try {
    Element.prototype.requestFullscreen = askFullscreen;
    Element.prototype.webkitRequestFullscreen = askFullscreen;
    Element.prototype.webkitRequestFullScreen = askFullscreen;
    Document.prototype.exitFullscreen = function () { send('brb:fullscreen', { on: false }); return Promise.resolve(); };
    Document.prototype.webkitExitFullscreen = Document.prototype.exitFullscreen;
  } catch (e) { /* ignore */ }
  try { if (screen.orientation) screen.orientation.lock = function (o) { send('brb:orientation', { value: String(o) }); return Promise.resolve(); }; } catch (e) { /* ignore */ }

  // ---- Juice helpers ------------------------------------------------------------------
  var reduced = false; try { reduced = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { /* ignore */ }
  var actx = null, muted = false;
  try { muted = local.getItem('__brb_muted') === '1'; } catch (e) { /* ignore */ }
  function ac() { if (!actx) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; actx = new C(); } if (actx.state === 'suspended') actx.resume(); return actx; }
  function tone(f0, f1, dur, type, vol, delay) {
    var c = ac(); if (!c) return; var t = c.currentTime + (delay || 0);
    var o = c.createOscillator(), g = c.createGain(); o.type = type || 'square';
    o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(vol || 0.15, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol) {
    var c = ac(); if (!c) return; var len = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var s = c.createBufferSource(), g = c.createGain(); g.gain.value = vol || 0.2; s.buffer = b; s.connect(g); g.connect(c.destination); s.start();
  }
  var SFX = {
    jump: function () { tone(300, 700, 0.15, 'square', 0.12); },
    hit: function () { noise(0.15, 0.25); tone(160, 60, 0.15, 'sawtooth', 0.12); },
    coin: function () { tone(988, 0, 0.08, 'square', 0.1); tone(1319, 0, 0.18, 'square', 0.1, 0.08); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0, 0.18, 'triangle', 0.15, i * 0.12); }); },
    lose: function () { [392, 330, 262].forEach(function (f, i) { tone(f, f * 0.95, 0.25, 'triangle', 0.15, i * 0.2); }); },
    click: function () { tone(660, 0, 0.05, 'square', 0.08); },
    powerup: function () { tone(200, 1200, 0.35, 'sawtooth', 0.1); }
  };
  function overlayCanvas() {
    var cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2147483646';
    cv.width = innerWidth * (devicePixelRatio || 1); cv.height = innerHeight * (devicePixelRatio || 1);
    document.body.appendChild(cv); return cv;
  }
  var fx = {
    confetti: function (opts) {
      if (reduced) return; opts = opts || {}; var cv = overlayCanvas(), c = cv.getContext('2d'), dpr = devicePixelRatio || 1;
      var colors = opts.colors || ['#2f6bff', '#ff6b5c', '#84cc16', '#ffc83d', '#a855f7', '#22d3ee'];
      var parts = []; for (var i = 0; i < (opts.count || 140); i++) parts.push({ x: cv.width / 2, y: cv.height * 0.35, vx: (Math.random() - 0.5) * 18 * dpr, vy: (-Math.random() * 16 - 4) * dpr, r: (4 + Math.random() * 5) * dpr, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4, col: colors[i % colors.length] });
      var start = performance.now();
      (function step(t) {
        c.clearRect(0, 0, cv.width, cv.height);
        parts.forEach(function (p) { p.vy += 0.45 * dpr; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.a += p.va; c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.fillStyle = p.col; c.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); c.restore(); });
        if (t - start < 2600) requestAnimationFrame(step); else cv.remove();
      })(start);
    },
    shake: function (el, strength) {
      if (reduced) return; el = el || document.body; var s = strength || 8;
      if (el.animate) el.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(' + -s + 'px,' + s / 2 + 'px)' }, { transform: 'translate(' + s + 'px,' + -s / 2 + 'px)' }, { transform: 'translate(' + -s / 2 + 'px,' + s / 3 + 'px)' }, { transform: 'translate(0,0)' }], { duration: 300 });
    },
    flash: function (color) {
      if (reduced) return; var d = document.createElement('div');
      d.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483645;background:' + (color || '#fff');
      document.body.appendChild(d);
      // One gentle flash only (never repeated quickly; see docs/safety.md).
      var a = d.animate ? d.animate([{ opacity: 0.6 }, { opacity: 0 }], { duration: 250 }) : null;
      setTimeout(function () { d.remove(); }, 260); return a;
    },
    tween: function (from, to, ms, onUpdate, ease) {
      return new Promise(function (resolve) {
        var t0 = performance.now(), e = ease || function (x) { return 1 - Math.pow(1 - x, 3); };
        (function step(t) { var k = Math.min(1, (t - t0) / ms); onUpdate(from + (to - from) * e(k)); if (k < 1) requestAnimationFrame(step); else resolve(); })(t0);
      });
    },
    // A 2D canvas of w x h game pixels, scaled to fit the screen and kept crisp. It only touches a 2D
    // context the game already made (or starts the one it makes later at this scale); it never creates
    // one, so it is harmless on a WebGL canvas. For a 3D renderer use fit3d.
    fit: function (canvas, w, h) {
      function resize() {
        var dpr = devicePixelRatio || 1, scale = Math.min(innerWidth / w, innerHeight / h);
        canvas.width = w * dpr; canvas.height = h * dpr; canvas.style.width = w * scale + 'px'; canvas.style.height = h * scale + 'px';
        var kind = ctxKind.get(canvas);
        if (kind === '2d') { var ctx = canvas.getContext('2d'); if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0); }
        else if (!kind) pendingScale.set(canvas, dpr);
      }
      resize(); addEventListener('resize', resize); return { scale: function () { return Math.min(innerWidth / w, innerHeight / h); } };
    },
    // A 3D renderer (e.g. a Three.js WebGLRenderer) filling the screen (or opts.element): pixel ratio
    // first (capped, default 1.5), then the size, then the camera's aspect; again on every resize and
    // rotate. opts: { maxDpr, element, onResize(w, h, dpr) }. maxDpr(n) changes the cap (quality ladders).
    fit3d: function (renderer, camera, opts) {
      opts = opts || {};
      var cap = +opts.maxDpr > 0 ? +opts.maxDpr : 1.5, el = opts.element || null, tries = 0;
      function resize() {
        var w = el ? el.clientWidth : innerWidth, h = el ? el.clientHeight : innerHeight;
        // A frame that has no size yet (still being laid out): try again on the next frames.
        if ((!w || !h) && tries++ < 30) requestAnimationFrame(resize);
        w = Math.max(1, w); h = Math.max(1, h);
        var dpr = Math.min(devicePixelRatio || 1, cap);
        if (renderer && renderer.setPixelRatio) renderer.setPixelRatio(dpr);
        if (renderer && renderer.setSize) renderer.setSize(w, h);
        if (camera) { if ('aspect' in camera) camera.aspect = w / h; if (camera.updateProjectionMatrix) camera.updateProjectionMatrix(); }
        if (typeof opts.onResize === 'function') opts.onResize(w, h, dpr);
      }
      resize(); addEventListener('resize', resize);
      return {
        resize: resize,
        maxDpr: function (n) { if (+n > 0) { cap = +n; resize(); } return cap; },
        stop: function () { removeEventListener('resize', resize); }
      };
    },
    sfx: {
      play: function (name) { if (muted) return; try { (SFX[name] || SFX.click)(); } catch (e) { /* ignore */ } },
      mute: function (on) { muted = on === undefined ? !muted : !!on; try { local.setItem('__brb_muted', muted ? '1' : '0'); } catch (e) { /* ignore */ } return muted; },
      get muted() { return muted; }
    }
  };

  // ---- Speech: the most natural voice the device already has ---------------------------
  // Browsers list many voices for a language, and the first one is often the worst: an old Windows
  // "Desktop" voice, eSpeak on Linux, or one of Apple's novelty voices ("Albert", "Bad News"...), which
  // sort first alphabetically. So we score every voice and keep the best one for the language.
  // Order within the language: on-device natural voices (Natural/Neural, Premium, Siri, Enhanced), then the
  // browser's ONLINE voices (localService === false or "-network": Edge's "Microsoft Aria Online (Natural)",
  // Chrome's "Google US English"), then plain on-device voices, then eSpeak / Eloquence / novelty voices.
  // An online voice sends the spoken text to the browser vendor (Microsoft or Google). The owner accepted that
  // on 29 Oct 2026 (docs/decisions.md): games already used those voices, and without them Windows speech is
  // robotic ("Desktop" voices) or silent (no local voice for the language). With no voice at all, speak() says nothing.
  // voice-pick:start (seed-games/word-peek.html and shark-plank.html carry a copy; tests/unit/voice.test.js checks they agree)
  // The regions we prefer for each site language, best first. A voice for the exact language and region
  // wins over one for the language only (an en-GB page gets a British voice before an American one).
  //   pt: the site's pt is Brazilian Portuguese (docs/sdk.md), so pt-BR first, then pt-PT.
  //   zh-Hant: spoken as Mandarin: Taiwanese Mandarin (zh-TW) first, then mainland Mandarin (zh-CN, which reads
  //            Traditional characters fine), and Hong Kong (zh-HK) last: those voices (Apple's Sinji, Windows' Tracy,
  //            Android's yue) speak Cantonese, a different spoken language.
  //   A tag with a region that has no entry here ("en-US", "es-MX", "zh-TW") tries that region first, then the
  //   language's own list (en-US on a device with no American voice gets a British one before an Indian one).
  //   he: he-IL; Android and old browsers still say "iw", which counts as he.
  var VOICE_REGIONS = { en: ['us', 'gb', 'ca', 'au'], 'en-gb': ['gb', 'ie', 'au'], pt: ['br', 'pt'], 'zh-hant': ['tw', 'cn', 'hk'], zh: ['cn', 'tw', 'hk'],
    he: ['il'], es: ['es', 'mx', 'us'], fr: ['fr', 'ca'], de: ['de', 'at', 'ch'], it: ['it'], nl: ['nl', 'be'], ja: ['jp'], ru: ['ru'], ar: ['sa', 'eg', 'ae'] };
  // Matched against "name voiceURI". The language match is worth 100 (preferred region; 10 less for each
  // step down the list) or 40 (same language, another region), so these move a voice within its language.
  var VOICE_SCORES = [
    [/\b(natural|neural)\b/i, 30],   // Windows 11 / ChromeOS "Natural" voices (when they are on the device)
    [/premium/i, 30],                // Apple's best downloadable voices ("Ava (Premium)")
    [/siri/i, 25],                   // Apple's Siri voices, where a browser lists them
    [/enhanced/i, 25],               // Apple's larger download of a standard voice ("Samantha (Enhanced)")
    [/^google\b/i, 10],              // Google's own voices when they are local (Android, ChromeOS)
    [/\bdesktop\b/i, -15],           // Windows SAPI 5 "Microsoft David/Zira/Mark Desktop": the oldest Windows voices
    [/compact/i, -10],               // Apple's small "compact" voices: fine, but any download beats them
    [/^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i, -40],   // Apple's Eloquence voices (2022): clear but very synthetic
    // Apple's novelty and 1990s MacinTalk voices: sound effects or robots. Always last for their language.
    [/^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|pipe organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph|agnes|bruce|princess|vicki|victoria)\b/i, -80],
    [/e-?speak/i, -60]               // eSpeak / espeak-ng (Linux): the most robotic of all
  ];
  // An online voice gets this instead of the bonuses above (penalties still count): below an on-device
  // natural voice (+25..+40), above a plain on-device one (at most +15: a local Google voice that is the default).
  var VOICE_ONLINE = 20;
  // "en_US", "iw-IL", "cmn-Hant-TW", "yue-HK" -> { lang, region } in one spelling.
  function voiceTag(t) {
    var p = String(t || '').replace(/_/g, '-').toLowerCase().split('-'), lang = p[0], region = '', script = '';
    for (var i = 1; i < p.length; i++) { if (/^[a-z]{4}$/.test(p[i])) script = p[i]; else if (!region && /^([a-z]{2}|\d{3})$/.test(p[i])) region = p[i]; }
    if (lang === 'iw') lang = 'he';
    if (lang === 'cmn' || lang === 'yue') lang = 'zh';
    if (lang === 'zh' && !region) region = script === 'hant' ? 'tw' : script === 'hans' ? 'cn' : '';
    return { lang: lang, region: region };
  }
  // The best voice in list for a BCP-47 tag ("en-GB", "pt", "zh-Hant"), or null. Ties keep list order.
  function pickVoice(list, lang) {
    var key = String(lang || 'en').replace(/_/g, '-').toLowerCase(), want = voiceTag(key);
    var regions = VOICE_REGIONS[key];
    if (!regions) { regions = want.region ? [want.region] : []; (VOICE_REGIONS[want.lang] || []).forEach(function (r) { if (regions.indexOf(r) < 0) regions.push(r); }); }
    var best = null, top = -Infinity;
    for (var i = 0; list && i < list.length; i++) {
      var v = list[i]; if (!v) continue;
      var id = String(v.name || '') + ' ' + String(v.voiceURI || '');
      var t = voiceTag(v.lang); if (t.lang !== want.lang) continue;
      var online = v.localService === false || /-network\b/i.test(id);   // the text goes to Google / Microsoft
      var r = regions.indexOf(t.region), s = r >= 0 ? 100 - 10 * r : 40;
      for (var j = 0; j < VOICE_SCORES.length; j++) if (VOICE_SCORES[j][0].test(id) && !(online && VOICE_SCORES[j][1] > 0)) s += VOICE_SCORES[j][1];
      if (online) s += VOICE_ONLINE;
      if (v.default) s += 5;           // the voice the person chose in their device settings
      if (s > top) { best = v; top = s; }
    }
    return best;
  }
  // voice-pick:end
  var synth = null, Utter = null;
  try { if (window.speechSynthesis && window.SpeechSynthesisUtterance) { synth = window.speechSynthesis; Utter = window.SpeechSynthesisUtterance; } } catch (e) { /* none */ }
  var USER_LANG = (INIT.user && typeof INIT.user.lang === 'string' && INIT.user.lang) || 'en';
  var voiceList = [], voiceCache = {}, voicesSettled = false, pendingSpeech = [], liveUtterances = [];
  function loadVoices() { try { voiceList = (synth && synth.getVoices()) || []; } catch (e) { voiceList = []; } voiceCache = {}; return voiceList; }
  function voiceFor(lang) {
    if (!synth) return null;
    if (!voiceList.length) loadVoices();
    var key = String(lang || USER_LANG);
    if (!Object.prototype.hasOwnProperty.call(voiceCache, key)) voiceCache[key] = pickVoice(voiceList, key);
    return voiceCache[key];
  }
  // Chrome stops an utterance that runs longer than about 15 seconds, so long text is spoken a sentence
  // (at most ~180 characters) at a time.
  function speechChunks(s) {
    var out = [], parts = s.match(/[^.!?。！？]+[.!?。！？]*\s*/g) || [s], cur = '';
    parts.forEach(function (p) {
      while (p.length > 180) {   // one very long sentence: break at a comma or space, else anywhere (Chinese, Japanese)
        var cut = Math.max(p.lastIndexOf(', ', 178) + 1, p.lastIndexOf(' ', 179)), end = cut >= 60 ? cut + 1 : 180;
        if (cur) { out.push(cur); cur = ''; } out.push(p.slice(0, end)); p = p.slice(end);
      }
      if ((cur + p).length > 180) { out.push(cur); cur = p; } else cur += p;
    });
    if (cur) out.push(cur);
    return out.map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function num(x, lo, hi, d) { x = +x; return isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; }
  function startSpeech(s, opts, lang) {
    var v = voiceFor(lang); if (!v) return false;   // no voice for this language
    var parts = speechChunks(s), rate = num(opts.rate, 0.5, 2, 1), pitch = num(opts.pitch, 0, 2, 1), vol = num(opts.volume, 0, 1, 1);
    try { if (synth.paused) synth.resume(); } catch (e) { /* ignore */ }   // iOS and Chrome can be left paused (tab switch, call)
    parts.forEach(function (p, i) {
      var u = new Utter(p); u.voice = v; u.lang = v.lang; u.rate = rate; u.pitch = pitch; u.volume = vol; markOwn(u);
      // Chrome can garbage-collect a playing utterance and never fire onend: hold on to it until it is done.
      var done = function () { var k = liveUtterances.indexOf(u); if (k >= 0) liveUtterances.splice(k, 1); };
      liveUtterances.push(u);
      // A line that fails (not one stopped by a new line) still ends for the AI-voice fallback (opts.onfail, internal).
      u.onerror = function (ev) { done(); if (i === parts.length - 1 && typeof opts.onfail === 'function' && !(ev && /cancel|interrupt/.test(String(ev.error || '')))) opts.onfail(); };
      u.onend = function () { done(); if (i === parts.length - 1 && typeof opts.onend === 'function') { try { opts.onend(); } catch (e) { /* game's own error */ } } };
      synth.speak(u);
    });
    return true;
  }
  function flushPending() {
    if (!voiceList.length && !voicesSettled) return;
    var list = pendingSpeech; pendingSpeech = [];
    // An AI-voice fallback line (opts.onfail, internal) that finds no voice after all still ends, so the queue moves on.
    // A game's own queued lines behave as before (no onend when there is no voice).
    list.forEach(function (a) { var ok = false; try { ok = startSpeech(a[0], a[1], a[2]); } catch (e) { /* ignore */ } if (!ok && a[1] && typeof a[1].onfail === 'function') endLater(a[1]); });
  }
  // What a voice must never say: emoji and pictographs. A row of stars in a counting question is a
  // picture, not words — read aloud literally it is "star star star…". The same rule as the server's
  // tidy() and public/js/tts.js: applied where a line is taken in, so the text asked of the AI voice
  // and the text the device's voice falls back to are the same words. A keycap digit keeps its digit
  // ("1️⃣" speaks "1"). Built with RegExp so this file still parses on engines without \p literals.
  var speakableText = (function () {
    var re = null;
    try { re = new RegExp('[\\p{Extended_Pictographic}\\u{1F1E6}-\\u{1F1FF}\\uFE0F\\u20E3\\u200D]', 'gu'); } catch (e) { /* old engine: no stripping */ }
    return function (text) {
      var s = String(text == null ? '' : text);
      if (re) s = s.replace(re, ' ');
      return s.replace(/\s+/g, ' ').trim();
    };
  })();
  // speak(text, { lang, rate, pitch, volume, queue, onend }): true if it started (or is waiting for the
  // device's voice list, which some browsers fill a moment after the page loads); false when there is
  // no speech here or no voice for the language. A new line stops the one playing unless queue is true.
  // With AI voices on for this game and language (INIT.tts, see "AI voices" below), the line is read by the server's
  // voice instead, and falls back to the device's voice if that does not come. opts.voice: a character role for AI
  // voices ('narrator', 'friendly', 'bright', 'deep', 'wise', 'grumpy'); opts.device: true = always the device's voice.
  // Once speak() has returned true, onend comes exactly once (unless the line is stopped by a new one or stopSpeaking).
  // opts.ai: 'only' = the AI voice or nothing, never the device's voice: false when no AI voice is on for this game and
  // language (or the player chose the device's voice); once started, a line the AI voice does not read ends with
  // opts.onfail instead of onend (the Oomba Kit's how-to speaker button, kit 1.1.6).
  function speak(text, opts) {
    opts = opts || {};
    var s = speakableText(text); if (!s) return false;
    var lang = typeof opts.lang === 'string' && opts.lang ? opts.lang : USER_LANG;
    if (opts.ai === 'only') { if (!ttsWanted(s, lang, opts)) return false; try { return ttsSpeak(s, opts, lang, null); } catch (e) { return false; } }
    if (kitHowtoRead(s)) return false;
    if (ttsWanted(s, lang, opts)) { try { return ttsSpeak(s, opts, lang, null); } catch (e) { /* fall through to the device */ } }
    if (!synth || !Utter) return false;
    try {
      if (!opts.queue) { pendingSpeech = []; ttsStop(); synth.cancel(); }
      if (!voiceList.length) loadVoices();
      if (!voiceList.length) { if (voicesSettled) return false; pendingSpeech.push([s, opts, lang]); return true; }
      return startSpeech(s, opts, lang);
    } catch (e) { return false; }
  }
  // The Oomba Kit's how-to cards are read only when the player taps the card's speaker button (the owner's decision,
  // docs/decisions.md "How-to cards: read aloud only on a tap, with the AI voice"). Kits before 1.1.6 read them by
  // themselves as the card opens, with one say() of the cards' words joined by spaces: that line is not spoken here.
  // It is recognised exactly: a kit how-to modal (.ok-modal.ok-howto) is open and the line is its cards' text, joined.
  function kitHowtoRead(s) {
    try {
      var m = document.querySelector('.ok-modal.ok-howto'); if (!m) return false;
      var cards = m.querySelectorAll('.ok-howcard'), t = [];
      for (var i = 0; i < cards.length; i++) t.push(cards[i].textContent || '');
      return t.length > 0 && speakableText(t.join(' ')) === s;
    } catch (e) { return false; }
  }
  function stopSpeaking() { pendingSpeech = []; ttsStop(); try { if (synth) synth.cancel(); } catch (e) { /* ignore */ } }
  function endLater(opts) { if (opts && typeof opts.onend === 'function') setTimeout(function () { try { opts.onend(); } catch (e) { /* game's own error */ } }, 0); }

  // tts-client:start
  // ---- AI voices (docs/sdk.md "AI voices"; server/routes/tts.js) --------------------------------------
  // Official games listed for voices, a game the admin switched on, and a Builder game whose published version passed
  // the safety scanner get INIT.tts ({ langs: locales on }); others (and every preview) never have it, and then
  // nothing below runs. A Builder game's line is read only when it is exactly one of the lines fixed in its saved
  // version (the server checks against its own copy): anything typed or put together while playing is refused there
  // and read by the device's voice. The frame can't fetch (connect-src 'none'), so it asks the play page (brb:tts {id, text, lang,
  // role, rate}); the page asks our server and hands back the MP3's bytes, which play here as a blob: URL on one shared
  // Audio element. Queueing, stopping, volume and onend stay here, as with the device's voice. No answer in 4 s, a
  // refusal, or audio that won't play: that line is spoken with the device's voice instead. The play page can also say
  // the player chose the device's voice (brb:tts-mode). Only the game's own words are sent; the server checks again.
  var TTS = INIT.tts && typeof INIT.tts === 'object' && Array.isArray(INIT.tts.langs) && INIT.tts.langs.length ? INIT.tts : null;
  var TTS_ROLES = ['narrator', 'friendly', 'bright', 'deep', 'wise', 'grumpy'];
  var TTS_SITE = ['en', 'ar', 'de', 'es', 'fr', 'he', 'it', 'ja', 'nl', 'pt', 'ru'];
  var TTS_WAIT_MS = 4000, TTS_MAX = 600;
  var TTS_SILENT = 'data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YRAAAACAgICAgICAgICAgICAgICA';
  var ttsMode = 'ai', ttsQueue = [], ttsCur = null, ttsSeq = 0, ttsById = {}, ttsAudio = null;
  // A language tag -> the site locale its AI voice speaks, or null (zh-CN and pt-PT: the site's zh is Traditional and
  // its pt Brazilian, so those keep the device's voice).
  function ttsLocale(tag) {
    var t = String(tag || '').trim().replace(/_/g, '-').toLowerCase();
    if (!t || t.length > 20) return null;
    if (t === 'en-gb' || t === 'en-uk') return 'en-GB';
    if (/^zh-(hant|tw|hk|mo)\b/.test(t)) return 'zh-Hant';
    if (t === 'zh' || t.indexOf('zh-') === 0 || t === 'pt-pt') return null;
    var base = t.split('-')[0];
    return TTS_SITE.indexOf(base) >= 0 ? base : null;
  }
  function ttsWanted(s, lang, opts) {
    if (!TTS || ttsMode !== 'ai' || (opts && opts.device === true) || s.length > TTS_MAX) return false;
    var l = ttsLocale(lang);
    return !!l && TTS.langs.indexOf(l) >= 0;
  }
  function ttsRole(r) { return TTS_ROLES.indexOf(r) >= 0 ? r : 'narrator'; }
  // opts.card (Flashcards only; docs/decisions.md "Flashcards: AI voices for cards (3 Dec 2026)"): the card this line
  // reads, by reference ({ lib: a ready-made set's id } or { set: a saved set's id }, with i: the card's number and side:
  // 't' or 'd'). The server reads its own copy of that card's words (and only for our sets or a teacher's); the text is
  // only compared with it. Anything else is left out.
  function ttsCard(c) {
    if (!c || typeof c !== 'object' || typeof c.i !== 'number' || !(c.i >= 0 && c.i < 100 && c.i % 1 === 0) || (c.side !== 't' && c.side !== 'd')) return undefined;
    if (typeof c.lib === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(c.lib)) return { lib: c.lib, i: c.i, side: c.side };
    if (typeof c.set === 'string' && /^s-[a-z0-9]{10}$/.test(c.set)) return { set: c.set, i: c.i, side: c.side };
    return undefined;
  }
  function ttsAsk(item, pre) {
    var msg = { id: item.id, text: item.s, lang: ttsLocale(item.lang), role: ttsRole(item.opts.voice), rate: num(item.opts.rate, 0.5, 2, 1), pre: pre ? true : undefined };
    var card = ttsCard(item.opts.card); if (card) msg.card = card;
    send('brb:tts', msg);
  }
  // dev: how to say this line with the device's voice instead (a game's own utterance keeps its own; see the wrapper).
  function ttsSpeak(s, opts, lang, dev) {
    if (!opts.queue) { ttsStop(); pendingSpeech = []; try { if (synth) synthCancel.call(synth); } catch (e) { /* ignore */ } }
    var item = { id: ++ttsSeq, s: s, opts: opts, lang: lang, dev: dev, buf: null, state: 'asked', timer: null, url: null };
    ttsById[item.id] = item; ttsQueue.push(item); ttsAsk(item, false);
    if (!ttsCur) ttsNext();
    return true;
  }
  function ttsNext() {
    ttsCur = ttsQueue.shift() || null; if (!ttsCur) return;
    var it = ttsCur;
    if (it.state === 'ready') ttsPlay(it); else if (it.state === 'failed') ttsFallback(it);
    else it.timer = setTimeout(function () { if (ttsCur === it && it.state === 'asked') { it.state = 'failed'; ttsFallback(it); } }, TTS_WAIT_MS);
  }
  function ttsForget(it) { delete ttsById[it.id]; if (it.timer) clearTimeout(it.timer); it.timer = null; if (it.url) { try { URL.revokeObjectURL(it.url); } catch (e) { /* ignore */ } it.url = null; } }
  // The line is over (played or spoken): its onend, once, then the next line.
  function ttsDone(it) {
    if (it.state === 'done' || it.state === 'stopped') return;
    it.state = 'done'; ttsForget(it);
    if (ttsCur === it) ttsCur = null;
    if (typeof it.opts.onend === 'function') { try { it.opts.onend(); } catch (e) { /* game's own error */ } }
    if (!ttsCur) ttsNext();
  }
  function ttsFallback(it) {
    if (it.state === 'done' || it.state === 'stopped' || it.fell) return;
    it.fell = true; ttsForget(it);
    // An AI-only line (speak opts.ai 'only') never goes to the device's voice: it ends with onfail, then the next line.
    if (it.opts.ai === 'only') {
      it.state = 'done'; if (ttsCur === it) ttsCur = null;
      if (typeof it.opts.onfail === 'function') { try { it.opts.onfail(); } catch (e) { /* game's own error */ } }
      if (!ttsCur) ttsNext();
      return;
    }
    // A watchdog: some devices never say the device's speech ended (iOS drops speech outside a tap without an event,
    // Chrome sometimes never fires onend). Without it, every later queued line would wait forever.
    var dog = setTimeout(function () { ttsDone(it); }, 4000 + it.s.length * 120);
    var fin = function () { clearTimeout(dog); ttsDone(it); };
    if (it.dev) { try { it.dev(fin); return; } catch (e) { fin(); return; } }
    if (!synth || !Utter) { setTimeout(fin, 0); return; }
    var o = {}; for (var k in it.opts) if (Object.prototype.hasOwnProperty.call(it.opts, k)) o[k] = it.opts[k];
    o.onend = fin; o.onfail = fin; o.queue = true;
    try {
      if (!voiceList.length) loadVoices();
      if (!voiceList.length && !voicesSettled) { pendingSpeech.push([it.s, o, it.lang]); return; }
      if (!startSpeech(it.s, o, it.lang)) setTimeout(fin, 0);
    } catch (e) { setTimeout(fin, 0); }
  }
  function ttsEl() {
    if (!ttsAudio) { try { ttsAudio = new Audio(); ttsAudio.preload = 'auto'; } catch (e) { ttsAudio = null; } }
    return ttsAudio;
  }
  function ttsPlay(it) {
    var a = ttsEl(); if (!a) { ttsFallback(it); return; }
    it.state = 'playing';
    try { it.url = URL.createObjectURL(new Blob([it.buf], { type: 'audio/mpeg' })); } catch (e) { ttsFallback(it); return; }
    it.buf = null;
    a.onended = function () { if (ttsCur === it) ttsDone(it); };
    a.onerror = function () { if (ttsCur === it && it.state === 'playing') ttsFallback(it); };
    a.volume = num(it.opts.volume, 0, 1, 1);
    a.src = it.url;
    if (typeof it.onstart === 'function') { try { it.onstart(); } catch (e) { /* ignore */ } }
    try { var p = a.play(); if (p && typeof p.catch === 'function') p.catch(function () { if (ttsCur === it && it.state === 'playing') ttsFallback(it); }); }
    catch (e) { ttsFallback(it); }
  }
  // Stop every AI line (a new line without queue, stopSpeaking, the page closing). No onend for stopped lines.
  function ttsStop() {
    if (!TTS) return;
    var all = ttsQueue.slice(); if (ttsCur) all.unshift(ttsCur);
    ttsQueue = []; ttsCur = null;
    all.forEach(function (it) { it.state = 'stopped'; ttsForget(it); });
    if (ttsAudio) { try { ttsAudio.onended = ttsAudio.onerror = null; ttsAudio.pause(); ttsAudio.removeAttribute('src'); } catch (e) { /* ignore */ } }
  }
  // Lines a game will say soon (a whole conversation card): the play page fetches them now, so they start at once.
  function prefetchSpeech(lines, opts) {
    opts = opts || {};
    if (!TTS || !lines || typeof lines.length !== 'number') return false;
    var lang = typeof opts.lang === 'string' && opts.lang ? opts.lang : USER_LANG, n = 0;
    for (var i = 0; i < lines.length && n < 20; i++) {
      var s = String(lines[i] == null ? '' : lines[i]).replace(/\s+/g, ' ').trim();
      if (!s || !ttsWanted(s, lang, opts)) continue;
      ttsAsk({ id: ++ttsSeq, s: s, opts: opts, lang: lang }, true); n++;
    }
    return n > 0;
  }
  // Is anything being said, or waiting to be said? An AI line asked of the server and not yet back counts (it is
  // about to play), and so does a queued line and the device's own voice.
  function speaking() {
    if (ttsCur || ttsQueue.length) return true;
    if (pendingSpeech.length || liveUtterances.length) return true;
    try { return !!(synth && (synth.speaking || synth.pending)); } catch (e) { return false; }
  }
  // afterSpeech(fn, { min, max, gap }): fn once nothing is being said (speaking() false for gap ms, 250 by default), and
  // never before min ms (0) nor after max ms (10 s: a line that never says it ended can't hold the game). Games call it
  // where they move on to the next question, so the last line is never cut off by the next one (docs/decisions.md
  // "Voices finish before the next question"). -> a function that cancels it.
  function afterSpeech(fn, opts) {
    opts = opts || {};
    var min = num(opts.min, 0, 60000, 0), max = Math.max(min, num(opts.max, 0, 60000, 10000)), gap = num(opts.gap, 0, 2000, 250);
    // Time is counted in ticks of 60 ms or by the clock, whichever says more (a slowed background tab can't stretch max).
    var t0 = Date.now(), ticks = 0, quietAt = -1, done = false, timer = null;
    var tick = function () {
      if (done) return;
      var el = Math.max(ticks * 60, Date.now() - t0); ticks++;
      if (speaking()) quietAt = -1; else if (quietAt < 0) quietAt = el;
      if (el >= max || (el >= min && quietAt >= 0 && el - quietAt >= gap)) { done = true; try { fn(); } catch (e) { /* game's own error */ } return; }
      timer = setTimeout(tick, 60);
    };
    timer = setTimeout(tick, 0);
    return function () { done = true; if (timer) clearTimeout(timer); };
  }
  // Is this line going to be read by an AI voice? (lang: as for speak). Games use it to leave out their own "voice" beeps.
  function aiVoice(lang) { return !!TTS && ttsMode === 'ai' && ttsWanted('x', typeof lang === 'string' && lang ? lang : USER_LANG, {}); }
  // aiVoiceCheck(lines, { lang, voice }) -> Promise<boolean>: will the AI voice read every one of these lines? The play
  // page asks the server (POST /api/tts with check: true: the same game, language and allowlist checks as a real
  // read, but no audio is made), so a game can offer a "read it to me" button only where it would get the AI voice.
  // false at once without INIT.tts, with the device's voice chosen, or for a language that is off. At most 8 lines;
  // no answer in 4 s is false. A yes is remembered for the page's life, a no is asked again next time.
  var ttsChecks = {}, ttsCheckMemo = {};
  function aiVoiceCheck(lines, opts) {
    opts = opts || {};
    var lang = typeof opts.lang === 'string' && opts.lang ? opts.lang : USER_LANG, list = [];
    if (lines && typeof lines.length === 'number') for (var i = 0; i < lines.length && list.length < 8; i++) { var s = speakableText(lines[i]); if (s) list.push(s); }
    if (typeof Promise !== 'function') return null;
    if (!list.length) return Promise.resolve(false);
    for (var j = 0; j < list.length; j++) if (!ttsWanted(list[j], lang, opts)) return Promise.resolve(false);
    var role = ttsRole(opts.voice), loc = ttsLocale(lang);
    return Promise.all(list.map(function (s) {
      var key = loc + '|' + role + '|' + s;
      if (ttsCheckMemo[key]) return ttsCheckMemo[key];
      var p = new Promise(function (res) {
        var id = ++ttsSeq, timer = setTimeout(function () { delete ttsChecks[id]; res(false); }, TTS_WAIT_MS);
        ttsChecks[id] = function (ok) { clearTimeout(timer); delete ttsChecks[id]; res(ok); };
        send('brb:tts', { id: id, text: s, lang: loc, role: role, rate: 1, check: true });
      });
      ttsCheckMemo[key] = p;
      p.then(function (ok) { if (!ok) delete ttsCheckMemo[key]; });
      return p;
    })).then(function (all) { return all.every(Boolean) && ttsMode === 'ai'; });
  }
  // copy(text | Blob): the frame can't use the clipboard (it is sandboxed), so the play page copies for it: only a link
  // to this game's own play page (BRB.gameUrl, with any query), or a PNG picture (a QR code of that link), and only
  // right after a tap. -> Promise<boolean> (false when refused, or no answer in 3 s).
  var copyWait = {}, copySeq = 0;
  function copy(what) {
    if (typeof Promise !== 'function') return null;
    var isPng = typeof Blob === 'function' && what instanceof Blob;
    if (!isPng && typeof what !== 'string') return Promise.resolve(false);
    return new Promise(function (res) {
      var id = ++copySeq, timer = setTimeout(function () { delete copyWait[id]; res(false); }, 3000);
      copyWait[id] = function (ok) { clearTimeout(timer); delete copyWait[id]; res(ok === true); };
      send('brb:copy', isPng ? { id: id, png: what } : { id: id, text: what });
    });
  }
  window.addEventListener('message', function (e) {
    if (e.source !== parentWin) return;
    var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:copied' || typeof m.id !== 'number') return;
    var w = copyWait[m.id]; if (w) w(m.ok);
  });
  // Question sets (an official game on the list; docs/sdk.md "Question sets"): BRB.questionSet is the set a link opened
  // ({ id, items, mine } or { id, missing: true }), null otherwise. BRB.saveQuestionSet(items, id?) asks the page to save
  // a teacher's set (a new one, or their own one changed): a Promise of { id } or { error } ('guest', 'bad', 'full',
  // 'notYours', 'offline').
  var setWait = {}, setSeq = 0;
  // opts.title: the set's name in the teacher's own list ("My worksheets"; at most 60 characters, through the site's text
  // filter; one it refuses is left out and the set still saves).
  function saveQuestionSet(items, id, opts) {
    if (typeof Promise !== 'function') return null;
    return new Promise(function (res) {
      var n = ++setSeq, timer = setTimeout(function () { delete setWait[n]; res({ error: 'offline' }); }, 10000);
      setWait[n] = function (r) { clearTimeout(timer); delete setWait[n]; res(r); };
      var msg = { id: n, items: items, set: typeof id === 'string' ? id : null };
      if (opts && typeof opts.title === 'string') msg.title = opts.title.slice(0, 60);
      send('brb:set-save', msg);
    });
  }
  // BRB.findQuestionSet(code): a class code a student typed -> a Promise of { id, items } or { error: 'none'|'offline' }.
  var findWait = {}, findSeq = 0;
  function findQuestionSet(code) {
    if (typeof Promise !== 'function') return null;
    return new Promise(function (res) {
      if (typeof code !== 'string' || code.length > 40) return res({ error: 'none' });
      var n = ++findSeq, timer = setTimeout(function () { delete findWait[n]; res({ error: 'offline' }); }, 10000);
      findWait[n] = function (r) { clearTimeout(timer); delete findWait[n]; res(r); };
      send('brb:set-find', { id: n, code: code });
    });
  }
  window.addEventListener('message', function (e) {
    if (e.source !== parentWin) return;
    var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:set-found' || typeof m.id !== 'number') return;
    var w = findWait[m.id]; if (!w) return;
    if (typeof m.set === 'string' && /^s-[a-z0-9]{10}$/.test(m.set) && Array.isArray(m.items)) {
      var fz = function (v) { if (v && typeof v === 'object') { Object.keys(v).forEach(function (k) { fz(v[k]); }); Object.freeze(v); } return v; };
      w({ id: m.set, items: fz(JSON.parse(JSON.stringify(m.items))) });
    } else w({ error: m.error === 'offline' ? 'offline' : 'none' });
  });
  window.addEventListener('message', function (e) {
    if (e.source !== parentWin) return;
    var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:set-saved' || typeof m.id !== 'number') return;
    var w = setWait[m.id]; if (!w) return;
    w(typeof m.set === 'string' && /^s-[a-z0-9]{10}$/.test(m.set) ? { id: m.set } : { error: typeof m.error === 'string' ? m.error : 'offline' });
  });
  // "My worksheets" (docs/sdk.md "Question sets"): the signed-in teacher's own sets in this game (BRB.canListSets: school
  // staff, not in a preview). BRB.mySets() -> a Promise of { sets: [{ id, code, title, label, n, updated, items }] }
  // (newest first; items in the game's own shape), BRB.deleteQuestionSet(id) -> { ok: true }, BRB.renameQuestionSet(id,
  // title) -> { ok: true, title }, BRB.duplicateQuestionSet(id) -> { id, set }; or { error } ('notAllowed', 'none' (not
  // theirs, or gone), 'title' (a name the text filter refuses), 'full', 'offline'). The page asks the server.
  var mineWait = {}, mineSeq = 0;
  var SET_RE = /^s-[a-z0-9]{10}$/;
  function setsAsk(op, set, title) {
    if (typeof Promise !== 'function') return null;
    return new Promise(function (res) {
      // A student's or a child's own Flashcards set (BRB.makePrivate) may be deleted by them too (no list, no rename).
      if (INIT.mySets !== true && !(op === 'delete' && INIT.makePrivate === true && INIT.make === true)) return res({ error: 'notAllowed' });
      if (op !== 'list' && (typeof set !== 'string' || !SET_RE.test(set))) return res({ error: 'none' });
      if (op === 'rename' && (typeof title !== 'string' || title.length > 200)) return res({ error: 'title' });
      var n = ++mineSeq, timer = setTimeout(function () { delete mineWait[n]; res({ error: 'offline' }); }, 10000);
      mineWait[n] = function (r) { clearTimeout(timer); delete mineWait[n]; res(r); };
      var msg = { id: n, op: op };
      if (op !== 'list') msg.set = set;
      if (op === 'rename') msg.title = title;
      send('brb:sets', msg);
    });
  }
  var cleanMine = function (x) {
    if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !SET_RE.test(x.id) || !Array.isArray(x.items)) return null;
    return { id: x.id, code: typeof x.code === 'string' ? x.code : '', title: typeof x.title === 'string' ? x.title : '', label: typeof x.label === 'string' ? x.label : '',
      n: typeof x.n === 'number' ? x.n : 0, updated: typeof x.updated === 'number' ? x.updated : 0, items: JSON.parse(JSON.stringify(x.items)) };
  };
  window.addEventListener('message', function (e) {
    if (e.source !== parentWin) return;
    var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:sets-done' || typeof m.id !== 'number') return;
    var w = mineWait[m.id]; if (!w) return;
    if (typeof m.error === 'string') return w({ error: m.error });
    if (Array.isArray(m.sets)) return w({ sets: m.sets.map(cleanMine).filter(Boolean) });
    if (typeof m.set === 'string' && SET_RE.test(m.set)) return w({ id: m.set, set: cleanMine(m.view) });
    if (m.ok === true) return w(typeof m.title === 'string' ? { ok: true, title: m.title } : { ok: true });
    w({ error: 'offline' });
  });
  var questionSet = (function (s) {
    if (!s || typeof s !== 'object' || typeof s.id !== 'string') return null;
    if (s.missing) return Object.freeze({ id: s.id, missing: true });
    // The game's own shape (the server cleaned it for this game): a frozen copy.
    var freeze = function (v) { if (v && typeof v === 'object') { Object.keys(v).forEach(function (k) { freeze(v[k]); }); Object.freeze(v); } return v; };
    var items = Array.isArray(s.items) ? freeze(JSON.parse(JSON.stringify(s.items))) : Object.freeze([]);
    // shared: a student's Flashcards set shared with the viewer's class ({ by: the sharer's name as this viewer may see
    // it, cls: the class's name}; services/flash-share.js).
    var sh = s.shared && typeof s.shared === 'object' ? Object.freeze({ by: String(s.shared.by || ''), cls: String(s.shared.cls || '') }) : null;
    return Object.freeze(sh ? { id: s.id, items: items, mine: s.mine === true, shared: sh } : { id: s.id, items: items, mine: s.mine === true });
  })(INIT.set);
  // Crossword's "Write clues with AI" (BRB.canWriteClues: a grown-up who may host, with AI on): BRB.writeClues(words,
  // { level }) asks the page, which asks the server; a Promise of { clues: [string] } (same order, '' where none) or
  // { error } ('notAllowed', 'aiOff', 'aiFailed', 'words', 'offline'). The clues are for the teacher to read and edit.
  var clueWait = {}, clueSeq = 0;
  function writeClues(words, opts) {
    if (typeof Promise !== 'function') return null;
    return new Promise(function (res) {
      if (INIT.clues !== true) return res({ error: 'notAllowed' });
      if (!Array.isArray(words) || !words.length || words.length > 30 || !words.every(function (w) { return typeof w === 'string' && w.length <= 40; })) return res({ error: 'words' });
      var level = opts && typeof opts.level === 'string' ? opts.level.slice(0, 60) : '';
      var n = ++clueSeq, timer = setTimeout(function () { delete clueWait[n]; res({ error: 'offline' }); }, 100000);
      clueWait[n] = function (r) { clearTimeout(timer); delete clueWait[n]; res(r); };
      send('brb:clues', { id: n, words: words.slice(), level: level });
    });
  }
  window.addEventListener('message', function (e) {
    if (e.source !== parentWin) return;
    var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:clues-done' || typeof m.id !== 'number') return;
    var w = clueWait[m.id]; if (!w) return;
    if (Array.isArray(m.clues) && m.clues.every(function (c) { return typeof c === 'string'; })) w({ clues: m.clues.slice() });
    else w({ error: typeof m.error === 'string' ? m.error : 'offline' });
  });
  // Crossword's "Upload a word list" (the same grown-ups as writeClues): BRB.wordsFromDoc(file, { kind: 'pdf'|'docx', level, focus })
  // (Atlas Quest's "Upload a geography lesson" too, which may also send kind 'txt': its words are [question, answer]).
  // focus: the teacher's own optional line for the AI ("Science words only"), at most 200 characters; the server runs it
  // through the site's text filter ('focusBad' when it refuses it, before any AI).
  // -> a Promise of { title, words: [[word, clue]], cut, ai } or { error } ('notAllowed', 'aiOff', 'aiFailed', 'docBad',
  // 'docBig', 'docType', 'docPages', 'docScan', 'docEmpty', 'docNone', 'docLimit', 'focusBad', 'offline'). cut: only the first
  // pages were read; ai: the AI took the words out (false: a plain list, read as it is). The file (a Blob, at most
  // 2 MB) goes to the page, which sends it to the server.
  var docWait = {}, docSeq = 0;
  function wordsFromDoc(file, opts) {
    if (typeof Promise !== 'function') return null;
    return new Promise(function (res) {
      if (INIT.clues !== true) return res({ error: 'notAllowed' });
      var kind = opts && (opts.kind === 'pdf' || opts.kind === 'docx' || opts.kind === 'txt') ? opts.kind : '';   // txt: Atlas Quest's lessons
      if (!kind || typeof Blob !== 'function' || !(file instanceof Blob)) return res({ error: 'docBad' });
      if (file.size > 2 * 1024 * 1024) return res({ error: 'docBig' });
      var level = opts && typeof opts.level === 'string' ? opts.level.slice(0, 60) : '';
      var focus = opts && typeof opts.focus === 'string' ? opts.focus.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
      var n = ++docSeq, timer = setTimeout(function () { delete docWait[n]; res({ error: 'offline' }); }, 150000);
      docWait[n] = function (r) { clearTimeout(timer); delete docWait[n]; res(r); };
      send('brb:doc', { id: n, file: file, kind: kind, level: level, focus: focus });
    });
  }
  window.addEventListener('message', function (e) {
    if (e.source !== parentWin) return;
    var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:doc-done' || typeof m.id !== 'number') return;
    var w = docWait[m.id]; if (!w) return;
    if (Array.isArray(m.words) && m.words.every(function (p) { return Array.isArray(p) && p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string'; })) w({ title: typeof m.title === 'string' ? m.title : '', words: m.words.slice(0, 30), cut: m.cut === true, ai: m.ai !== false });
    else w({ error: typeof m.error === 'string' ? m.error : 'offline' });
  });
  // Fraction Lab's "Make problems with AI" (BRB.canWriteClues: a grown-up who may host, with AI on):
  // BRB.draftFractions(ask, { kind: 'whole' | 'multiply', count: 5 | 10 | 15 | 20 }) asks the page, which asks the server;
  // a Promise of { title, problems, food? } (problems: [[numerator, denominator, whole]] or [[a, b]], each one checked
  // by the game's rules) or { error } ('notAllowed', 'aiOff', 'aiFailed', 'ask', 'askBad' (the site's text filter
  // refused the line), 'offline'). The problems are for the teacher to read and edit; nothing is saved.
  var fracWait = {}, fracSeq = 0;
  function draftFractions(ask, opts) {
    if (typeof Promise !== 'function') return null;
    return new Promise(function (res) {
      if (INIT.clues !== true) return res({ error: 'notAllowed' });
      if (ask !== undefined && (typeof ask !== 'string' || ask.length > 200)) return res({ error: 'ask' });
      var kind = opts && opts.kind === 'multiply' ? 'multiply' : 'whole';
      var count = opts && [5, 10, 15, 20].indexOf(opts.count) >= 0 ? opts.count : 10;
      var n = ++fracSeq, timer = setTimeout(function () { delete fracWait[n]; res({ error: 'offline' }); }, 100000);
      fracWait[n] = function (r) { clearTimeout(timer); delete fracWait[n]; res(r); };
      send('brb:fractions', { id: n, ask: (ask || '').replace(/\s+/g, ' ').trim(), kind: kind, count: count });
    });
  }
  window.addEventListener('message', function (e) {
    if (e.source !== parentWin) return;
    var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:fractions-done' || typeof m.id !== 'number') return;
    var w = fracWait[m.id]; if (!w) return;
    var okRow = function (p) { return Array.isArray(p) && ((p.length === 3 && p.every(function (x) { return typeof x === 'number' && x % 1 === 0; })) || (p.length === 2 && typeof p[0] === 'string' && typeof p[1] === 'string')); };
    if (Array.isArray(m.problems) && m.problems.length && m.problems.length <= 20 && m.problems.every(okRow)) w({ title: typeof m.title === 'string' ? m.title.slice(0, 60) : '', problems: m.problems.map(function (p) { return p.slice(); }), food: typeof m.food === 'string' ? m.food : undefined });
    else w({ error: typeof m.error === 'string' ? m.error : 'offline' });
  });
  // Flashcards' "Draft cards with AI" (BRB.canWriteClues: a grown-up who may host, with AI on): BRB.draftCards(topic,
  // { level, count }) asks the page, which asks the server; a Promise of { title, cards: [[term, definition, emoji]] } or
  // { error } ('notAllowed', 'aiOff', 'aiFailed', 'topic', 'topicBad' (the site's text filter refused the topic),
  // 'offline'). The cards are for the teacher to read and edit; nothing is saved.
  var cardWait = {}, cardSeq = 0;
  function draftCards(topic, opts) {
    if (typeof Promise !== 'function') return null;
    return new Promise(function (res) {
      if (INIT.clues !== true) return res({ error: 'notAllowed' });
      if (typeof topic !== 'string' || !topic.trim() || topic.length > 200) return res({ error: 'topic' });
      var level = opts && typeof opts.level === 'string' ? opts.level.slice(0, 60) : '';
      var count = opts && [5, 10, 15, 20, 30].indexOf(opts.count) >= 0 ? opts.count : 10;
      var n = ++cardSeq, timer = setTimeout(function () { delete cardWait[n]; res({ error: 'offline' }); }, 100000);
      cardWait[n] = function (r) { clearTimeout(timer); delete cardWait[n]; res(r); };
      send('brb:cards', { id: n, topic: topic.replace(/\s+/g, ' ').trim(), level: level, count: count });
    });
  }
  window.addEventListener('message', function (e) {
    if (e.source !== parentWin) return;
    var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:cards-done' || typeof m.id !== 'number') return;
    var w = cardWait[m.id]; if (!w) return;
    var okCard = function (c) { return Array.isArray(c) && c.length === 3 && typeof c[0] === 'string' && typeof c[1] === 'string' && typeof c[2] === 'string'; };
    if (Array.isArray(m.cards) && m.cards.every(okCard)) w({ title: typeof m.title === 'string' ? m.title : '', cards: m.cards.slice(0, 30).map(function (c) { return c.slice(); }) });
    else w({ error: typeof m.error === 'string' ? m.error : 'offline' });
  });
  // Flashcards' card states for the teacher (docs/sdk.md "Flashcards"): BRB.flashProgress(cards), cards [[level -1..3,
  // misses]] in the set's own order. Only when the game was opened from the student's lesson step (an assignment or a
  // Hub handout) does the page send it on (POST /api/progress/:cl/:step/flash); anywhere else nothing leaves the frame.
  // -> a Promise of { ok: true, mastered, n } or { error } ('notLesson', 'bad', 'offline').
  var flashWait = {}, flashSeq = 0;
  function flashProgress(cards) {
    if (typeof Promise !== 'function') return null;
    return new Promise(function (res) {
      if (!Array.isArray(cards) || !cards.length || cards.length > 50) return res({ error: 'bad' });
      var n = ++flashSeq, timer = setTimeout(function () { delete flashWait[n]; res({ error: 'offline' }); }, 10000);
      flashWait[n] = function (r) { clearTimeout(timer); delete flashWait[n]; res(r); };
      send('brb:flash', { id: n, cards: JSON.parse(JSON.stringify(cards)) });
    });
  }
  window.addEventListener('message', function (e) {
    if (e.source !== parentWin) return;
    var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:flash-done' || typeof m.id !== 'number') return;
    var w = flashWait[m.id]; if (!w) return;
    if (m.ok === true) w({ ok: true, mastered: +m.mastered || 0, n: +m.n || 0 });
    else w({ error: typeof m.error === 'string' ? m.error : 'offline' });
  });
  // Flashcards' pictures (docs/sdk.md "Flashcards"; services/flash-pics.js). BRB.flashPics: { upload, paint, left } for
  // the grown-ups who may add pictures (Storybook's rule), null for everyone else (students and children: emoji only).
  // BRB.flashPicUpload(base64 JPEG) -> { ref, width, height }; BRB.flashPaint([{ subject, note? }]) -> { refs: [ref |
  // null], more, left } (queued: show a placeholder until it is painted); BRB.flashPicState(refs) -> { pics: { ref:
  // { state, reason } } }; BRB.flashPicUrl(ref, setId) -> { url: a data: URL } | { painting: true } | { error }, for
  // anyone who may open that set (the page fetches it: the frame can't). Each a Promise; { error } on a refusal.
  var fpicWait = {}, fpicSeq = 0;
  function fpicAsk(type, body, ms, open) {
    if (typeof Promise !== 'function') return null;
    return new Promise(function (res) {
      if (!open && !INIT.flashPics) return res({ error: 'notAllowed' });
      var n = ++fpicSeq, timer = setTimeout(function () { delete fpicWait[n]; res({ error: 'offline' }); }, ms);
      fpicWait[n] = function (r) { clearTimeout(timer); delete fpicWait[n]; res(r); };
      var m = body || {}; m.id = n; send(type, m);
    });
  }
  var REF = /^img:[A-Za-z0-9]{10,40}$/;
  window.addEventListener('message', function (e) {
    if (e.source !== parentWin) return;
    var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:fpic-done' || typeof m.id !== 'number') return;
    var w = fpicWait[m.id]; if (!w) return;
    if (typeof m.error === 'string') return w({ error: m.error });
    if (typeof m.url === 'string' && /^data:image\/(jpeg|png);base64,/.test(m.url)) return w({ url: m.url });
    if (m.painting === true) return w({ painting: true });
    if (typeof m.ref === 'string' && REF.test(m.ref)) return w({ ref: m.ref, width: +m.width || 0, height: +m.height || 0 });
    if (Array.isArray(m.refs)) return w({ refs: m.refs.map(function (x) { return typeof x === 'string' && REF.test(x) ? x : null; }), more: +m.more || 0, left: +m.left || 0 });
    if (m.pics && typeof m.pics === 'object') { var out = {}; Object.keys(m.pics).forEach(function (k) { var v = m.pics[k]; if (REF.test(k) && v && typeof v.state === 'string') out[k] = { state: v.state, reason: typeof v.reason === 'string' ? v.reason : '' }; }); return w({ pics: out }); }
    w({ error: 'offline' });
  });
  function flashPicUpload(data) { return typeof data === 'string' && data.length <= 2200000 ? fpicAsk('brb:fpic-up', { data: data.replace(/^data:image\/jpeg;base64,/, '') }, 60000) : Promise.resolve({ error: 'imgBig' }); }
  function flashPaint(asks) {
    if (!Array.isArray(asks) || !asks.length || asks.length > 30) return Promise.resolve({ error: 'bad' });
    return fpicAsk('brb:fpic-paint', { asks: asks.map(function (a) { return { subject: String(a && a.subject || '').slice(0, 80), note: String(a && a.note || '').slice(0, 120) }; }) }, 20000);
  }
  function flashPicState(refs) { return fpicAsk('brb:fpic-state', { refs: (refs || []).filter(function (r) { return REF.test(r); }).slice(0, 100) }, 10000); }
  function flashPicUrl(ref, set) { return REF.test(String(ref)) ? fpicAsk('brb:fpic-get', { ref: ref, set: /^s-[a-z0-9]{10}$/.test(set || '') ? set : '' }, 20000, true) : Promise.resolve({ error: 'none' }); }
  // Flashcards shared with a class (docs/sdk.md "Flashcards"; services/flash-share.js). BRB.flashShare: { classes: [{ id,
  // name }], list: 'class' } for a student in a class (they may share their own sets; "Shared by my class"), { classes:
  // [], list: 'students' } for a class's teachers and aides ("Shared by students"), null for everyone else.
  // BRB.flashShareMine() -> { classes, sets: { setId: [{ id, on, hidden }] } }; BRB.flashSharedList() -> { list, sets:
  // [{ id, title, n, items, by, classId, className, at, hidden?, canHide? }] }; BRB.flashShareSet(set, classId, on) ->
  // { classes: [{ id, name, on, hidden }] }; BRB.flashShareHide(set, classId, hidden) -> { ok, hidden }. Each a
  // Promise; { error } on a refusal ('none', 'hidden', 'bad', 'forbidden', 'offline').
  var shareWait = {}, shareSeq = 0;
  function shareAsk(op, set, cls, on) {
    if (typeof Promise !== 'function') return null;
    return new Promise(function (res) {
      if (!INIT.flashShare) return res({ error: 'notAllowed' });
      if ((op === 'set' || op === 'hide') && (!SET_RE.test(String(set)) || !/^[A-Za-z0-9_-]{1,40}$/.test(String(cls)))) return res({ error: 'none' });
      var n = ++shareSeq, timer = setTimeout(function () { delete shareWait[n]; res({ error: 'offline' }); }, 10000);
      shareWait[n] = function (r) { clearTimeout(timer); delete shareWait[n]; res(r); };
      var m = { id: n, op: op }; if (op === 'set' || op === 'hide') { m.set = set; m.cls = cls; m.on = on === true; }
      send('brb:fshare', m);
    });
  }
  var cleanShared = function (x) {
    if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !SET_RE.test(x.id) || !Array.isArray(x.items)) return null;
    var o = { id: x.id, title: String(x.title || ''), n: +x.n || 0, items: JSON.parse(JSON.stringify(x.items)), by: String(x.by || ''), classId: String(x.classId || ''), className: String(x.className || ''), at: +x.at || 0 };
    if (x.hidden !== undefined) o.hidden = x.hidden === true;
    if (x.canHide !== undefined) o.canHide = x.canHide === true;
    return o;
  };
  var cleanClass = function (c) { return c && typeof c.id === 'string' ? { id: c.id, name: String(c.name || ''), on: c.on === true, hidden: c.hidden === true } : null; };
  window.addEventListener('message', function (e) {
    if (e.source !== parentWin) return;
    var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:fshare-done' || typeof m.id !== 'number') return;
    var w = shareWait[m.id]; if (!w) return;
    if (typeof m.error === 'string') return w({ error: m.error });
    if (m.ok === true) return w({ ok: true, hidden: m.hidden === true });
    if (typeof m.list === 'string' && Array.isArray(m.sets)) return w({ list: m.list, sets: m.sets.map(cleanShared).filter(Boolean) });
    if (Array.isArray(m.classes) && m.sets && typeof m.sets === 'object') {
      var sets = {}; Object.keys(m.sets).forEach(function (k) { if (SET_RE.test(k) && Array.isArray(m.sets[k])) sets[k] = m.sets[k].map(cleanClass).filter(Boolean); });
      return w({ classes: m.classes.map(cleanClass).filter(Boolean), sets: sets });
    }
    if (Array.isArray(m.classes)) return w({ classes: m.classes.map(cleanClass).filter(Boolean) });
    w({ error: 'offline' });
  });
  // Mistake Hunt's "Upload a passage" (BRB.canReadDocs: a grown-up who may host): BRB.textFromDoc(file, { kind: 'pdf'|'docx' })
  // -> a Promise of { text, cut } (the document's text, read on the server with no AI; cut: only the first pages were
  // read) or { error } ('notAllowed', 'docBad', 'docBig', 'docType', 'docPages', 'docScan', 'docEmpty', 'docLimit',
  // 'offline'). The file (a Blob, at most 2 MB) goes to the page, which sends it to the server.
  var textWait = {}, textSeq = 0;
  function textFromDoc(file, opts) {
    if (typeof Promise !== 'function') return null;
    return new Promise(function (res) {
      if (INIT.docText !== true) return res({ error: 'notAllowed' });
      var kind = opts && (opts.kind === 'pdf' || opts.kind === 'docx') ? opts.kind : '';
      if (!kind || typeof Blob !== 'function' || !(file instanceof Blob)) return res({ error: 'docBad' });
      if (file.size > 2 * 1024 * 1024) return res({ error: 'docBig' });
      var n = ++textSeq, timer = setTimeout(function () { delete textWait[n]; res({ error: 'offline' }); }, 60000);
      textWait[n] = function (r) { clearTimeout(timer); delete textWait[n]; res(r); };
      send('brb:textdoc', { id: n, file: file, kind: kind });
    });
  }
  window.addEventListener('message', function (e) {
    if (e.source !== parentWin) return;
    var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:textdoc-done' || typeof m.id !== 'number') return;
    var w = textWait[m.id]; if (!w) return;
    if (typeof m.text === 'string') w({ text: m.text.slice(0, 20000), cut: m.cut === true });
    else w({ error: typeof m.error === 'string' ? m.error : 'offline' });
  });
  // Mistake Hunt's AI tools (BRB.proofAi: { access: 'plan'|'free', left: n|null, plans }, teachers only):
  // BRB.proofAsk(op, body) with op 'draft' (Power with AI passages), 'scan' (Check my passage) or 'why' (why lines) ->
  // a Promise of the server's answer ({ passages, ai, reason?, left } / { flags, ai, reason?, left } / { lines, ai,
  // reason? }) or { error, left? } ('notAllowed', 'cap', 'names', 'words', 'personal', 'topic', 'short', 'bad',
  // 'offline'). Nothing is saved; the teacher reviews it all. BRB.openTrial(): the page opens the Teacher plan's trial
  // page, right after a tap. Phase 3, Oomba's chat on a set (BRB.proofAi.chat: 'yes' with the Teacher plan, 'plan' for
  // the plan note): op 'chat' ({ setId?, text, set, retry? } -> { chat }), 'chat-get' ({ setId? } -> { chat }) and
  // 'chat-applied' ({ setId?, turnId } -> { ok }); errors 'teacherPlan', 'chatBusy', 'brief', 'names', 'words', 'personal'.
  var aiWait = {}, aiSeq = 0;
  function proofAsk(op, body) {
    if (typeof Promise !== 'function') return null;
    return new Promise(function (res) {
      if (!INIT.proofAi || typeof INIT.proofAi !== 'object') return res({ error: 'notAllowed' });
      if (['draft', 'scan', 'why', 'chat', 'chat-get', 'chat-applied'].indexOf(op) < 0) return res({ error: 'bad' });
      var copy; try { copy = JSON.parse(JSON.stringify(body || {})); } catch (e) { copy = null; }
      if (!copy || typeof copy !== 'object' || Array.isArray(copy) || JSON.stringify(copy).length > 60000) return res({ error: 'bad' });
      var n = ++aiSeq, timer = setTimeout(function () { delete aiWait[n]; res({ error: 'offline' }); }, 130000);
      aiWait[n] = function (r) { clearTimeout(timer); delete aiWait[n]; res(r); };
      send('brb:proofai', { id: n, op: op, body: copy });
    });
  }
  window.addEventListener('message', function (e) {
    if (e.source !== parentWin) return;
    var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:proofai-done' || typeof m.id !== 'number') return;
    var w = aiWait[m.id]; if (!w) return;
    var r = m.r && typeof m.r === 'object' && !Array.isArray(m.r) ? m.r : { error: 'offline' };
    try { w(JSON.parse(JSON.stringify(r))); } catch (x) { w({ error: 'offline' }); }
  });
  // A graded Mistake Hunt step (BRB.proofStep: the words students see, their saved fixes, marks once handed in, the
  // key only once the teacher allows it). BRB.proofSave(edits, { handIn }) -> a Promise of { view } (the step as it is
  // now) or { error } ('handedIn', 'words', 'badRequest', 'noHints', 'offline'). Hand in is final. With { hint: i } (when
  // BRB.proofStep.hints): the fixes are saved and the server answers a hint for passage i -> { view, hint: { i, a, b, k,
  // g } | null } (the sentence a..b over the words students see, the kind of mistake; null: nothing left to hint).
  var pfWait = {}, pfSeq = 0;
  function proofSave(edits, opts) {
    if (typeof Promise !== 'function') return null;
    return new Promise(function (res) {
      if (!INIT.proofStep || typeof INIT.proofStep !== 'object') return res({ error: 'notAllowed' });
      var copy; try { copy = JSON.parse(JSON.stringify(edits)); } catch (e) { copy = null; }
      if (!Array.isArray(copy) || JSON.stringify(copy).length > 60000) return res({ error: 'badRequest' });
      var n = ++pfSeq, timer = setTimeout(function () { delete pfWait[n]; res({ error: 'offline' }); }, 20000);
      pfWait[n] = function (r) { clearTimeout(timer); delete pfWait[n]; res(r); };
      var h = opts && typeof opts.hint === 'number' && opts.hint % 1 === 0 && opts.hint >= 0 && opts.hint < 100 ? opts.hint : undefined;
      send('brb:proof', h === undefined ? { id: n, edits: copy, handIn: !!(opts && opts.handIn) } : { id: n, edits: copy, handIn: false, hint: h });
    });
  }
  window.addEventListener('message', function (e) {
    if (e.source !== parentWin) return;
    var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:proof-done' || typeof m.id !== 'number') return;
    var w = pfWait[m.id]; if (!w) return;
    if (m.view && typeof m.view === 'object') {
      try {
        var out = { view: JSON.parse(JSON.stringify(m.view)) };
        if ('hint' in m) out.hint = m.hint && typeof m.hint === 'object' ? JSON.parse(JSON.stringify(m.hint)) : null;
        w(out);
      } catch (x) { w({ error: 'offline' }); }
    }
    else w({ error: typeof m.error === 'string' ? m.error : 'offline' });
  });
  // Crossword's Print (BRB.canPrint): the frame can't print (no allow-modals), so BRB.print(doc) hands the puzzle to the
  // page as plain data, { t, w: [[word, clue]], b, g: { w, h, e: [[word index, 'a'|'d', row, col]] }, key, set }, right
  // after a tap; the page has the server check it and make the printable page, then prints it. A Promise of { ok: true }
  // or { error } ('notAllowed', 'bad', 'key' (the answer key is for teachers), 'tap', 'offline'). No HTML, ever.
  var printWait = {}, printSeq = 0;
  function askPrint(doc) {
    if (typeof Promise !== 'function') return null;
    return new Promise(function (res) {
      if (INIT.print !== true) return res({ error: 'notAllowed' });
      var copy; try { copy = JSON.parse(JSON.stringify(doc)); } catch (e) { copy = null; }
      if (!copy || typeof copy !== 'object' || Array.isArray(copy) || JSON.stringify(copy).length > 24000) return res({ error: 'bad' });
      var n = ++printSeq, timer = setTimeout(function () { delete printWait[n]; res({ error: 'offline' }); }, 20000);
      printWait[n] = function (r) { clearTimeout(timer); delete printWait[n]; res(r); };
      send('brb:print', { id: n, doc: copy });
    });
  }
  window.addEventListener('message', function (e) {
    if (e.source !== parentWin) return;
    var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:printed' || typeof m.id !== 'number') return;
    var w = printWait[m.id]; if (!w) return;
    w(m.ok === true ? { ok: true } : { error: typeof m.error === 'string' ? m.error : 'offline' });
  });
  // Assign what the teacher made to a class (a set game, school staff only: BRB.canAssign): the page, after a tap, opens
  // its Assign page with these lesson parameters (the problem or the set the class will open).
  function assign(query) {
    if (INIT.canAssign !== true || typeof query !== 'string' || query.length > 200) return false;
    send('brb:assign', { opts: query.replace(/^\?/, '') });
    return true;
  }
  var synthCancel = synth ? synth.cancel : null;
  if (TTS) {
    window.addEventListener('message', function (e) {
      if (e.source !== parentWin) return;
      var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1) return;
      if (m.type === 'brb:tts-mode') { if (m.mode === 'ai' || m.mode === 'device') { ttsMode = m.mode; if (ttsMode === 'device' && (ttsCur || ttsQueue.length)) { var w = ttsQueue.slice(); if (ttsCur && ttsCur.state === 'asked') w.unshift(ttsCur); w.forEach(function (it) { if (it.state === 'asked') it.state = 'failed'; }); if (ttsCur && ttsCur.state === 'failed') ttsFallback(ttsCur); } } return; }
      if (m.type !== 'brb:tts' || typeof m.id !== 'number') return;
      if (m.check === true) { var ck = ttsChecks[m.id]; if (ck) ck(m.ok === true); return; }   // an aiVoiceCheck answer
      var it = ttsById[m.id]; if (!it || it.state !== 'asked') return;   // stopped, timed out or a prefetch: dropped
      if (m.ok === true && m.buf instanceof ArrayBuffer && m.buf.byteLength > 0) { it.buf = m.buf; it.state = 'ready'; if (ttsCur === it) { if (it.timer) clearTimeout(it.timer); it.timer = null; ttsPlay(it); } }
      else { it.state = 'failed'; if (ttsCur === it) ttsFallback(it); }
    });
    // Unlock the shared Audio element on a tap or key (iPhone, iPad), with a silent sound. The listeners go only once a
    // play() inside a gesture worked (a touchend after a scroll is not a gesture: the next tap tries again). If an AI line
    // is waiting to play (its play() was refused outside a tap), this tap plays it instead.
    var ttsUnlocked = false;
    var ttsUnlockDone = function () {
      if (ttsUnlocked) return; ttsUnlocked = true;
      ['touchend', 'pointerup', 'click', 'keydown'].forEach(function (n) { window.removeEventListener(n, ttsUnlock, true); });
    };
    var ttsUnlock = function () {
      if (ttsUnlocked) return;
      var a = ttsEl(); if (!a) return;
      var cur = ttsCur;
      try {
        var p;
        if (cur && cur.state === 'playing' && cur.url && !cur.fell) { if (!a.paused) { ttsUnlockDone(); return; } p = a.play(); }
        else { a.src = TTS_SILENT; p = a.play(); }   // nothing on the element now (a line being fetched sets its own src)
        if (p && typeof p.then === 'function') {
          p.then(function () { ttsUnlockDone(); if (!ttsCur || ttsCur.state !== 'playing') { try { if (a.src === TTS_SILENT) a.pause(); } catch (e) { /* ignore */ } } }, function () { /* not a gesture: next time */ });
        } else ttsUnlockDone();
      } catch (e) { /* ignore */ }
    };
    ['touchend', 'pointerup', 'click', 'keydown'].forEach(function (n) { window.addEventListener(n, ttsUnlock, true); });
    window.addEventListener('pagehide', function () { ttsStop(); });
  }
  // tts-client:end

  // ---- Better voices for games that call speechSynthesis.speak directly ------------------------------
  // Older games (Builder games saved before BRB.speak existed, and some seed games) build their own
  // SpeechSynthesisUtterance and pick a voice with getVoices().find(...), which often lands on the worst one
  // (Albert, eSpeak, "Desktop"). The owner decided on 29 Oct 2026 (docs/decisions.md) to upgrade every game's
  // voices from here, without editing the games. speechSynthesis.speak is wrapped once, on the instance (so
  // 'speechSynthesis' in window, instanceof SpeechSynthesis and SpeechSynthesis.prototype are untouched), and
  // each utterance is adjusted just before the browser's own speak() gets it:
  //   - no voice set: the best voice for u.lang (empty: the game's language); no voice for it: left as it is.
  //   - a voice set by the game: replaced only when it is a penalised voice (score below 0: eSpeak, Eloquence,
  //     Apple novelty/MacinTalk, Windows "Desktop", Apple compact) AND the best voice for the same language
  //     scores at least VOICE_UPGRADE_MARGIN more. 30 means a "Desktop" (-15) or compact (-10) voice is only
  //     swapped for an on-device natural voice (+25..+30) or an online one (+20), never for another plain local
  //     voice (Microsoft Mark, 0), while the really bad ones (Eloquence -40, eSpeak -60, novelty -80) give way to
  //     any ordinary voice. A voice in another language than the utterance's is the game's choice and is kept.
  //   - a mild pitch shift (0.85..1.25, not 1) becomes 1: that is what made old games sound robotic. Stronger
  //     shifts are deliberate character voices and are kept. Rate and volume are never touched.
  // BRB.speak's own utterances are marked and passed straight through. Nothing waits: with no voice list yet,
  // the utterance is spoken as the game made it. Old games' text is not split (only BRB.speak does that).
  var VOICE_UPGRADE_MARGIN = 30;
  var ownUtterances = typeof WeakSet === 'function' ? new WeakSet() : null;
  function markOwn(u) { if (ownUtterances) ownUtterances.add(u); else { try { u.__brbOwn = true; } catch (e) { /* ignore */ } } }
  function isOwn(u) { return ownUtterances ? ownUtterances.has(u) : !!u.__brbOwn; }
  // A voice's quality alone (the scores above, without the language and region part): below 0 = penalised.
  function voiceQuality(v) {
    var id = String(v.name || '') + ' ' + String(v.voiceURI || ''), online = v.localService === false || /-network\b/i.test(id), s = online ? VOICE_ONLINE : 0;
    for (var j = 0; j < VOICE_SCORES.length; j++) if (VOICE_SCORES[j][0].test(id) && !(online && VOICE_SCORES[j][1] > 0)) s += VOICE_SCORES[j][1];
    return s;
  }
  // The game's language for an utterance without one: the player's site language, else the page's lang.
  function gameLang() {
    if (INIT.user && typeof INIT.user.lang === 'string' && INIT.user.lang) return INIT.user.lang;
    try { if (document.documentElement.lang) return document.documentElement.lang; } catch (e) { /* no document */ }
    return 'en';
  }
  function upgradeUtterance(u) {
    if (!u || typeof u !== 'object' || (Utter && !(u instanceof Utter)) || isOwn(u)) return;
    var p = u.pitch;
    if (typeof p === 'number' && p !== 1 && p >= 0.85 && p <= 1.25) u.pitch = 1;
    if (!voiceList.length) loadVoices();
    if (!voiceList.length) return;   // voices not listed yet: speak it as it is, now
    var cur = u.voice;
    if (!cur) {
      var v = voiceFor(u.lang || gameLang());
      if (v) { u.voice = v; if (!u.lang) u.lang = v.lang; }
      return;
    }
    var vl = voiceTag(cur.lang).lang;
    if (!vl || (u.lang && voiceTag(u.lang).lang !== vl)) return;   // a voice in another language: the game's choice
    var q = voiceQuality(cur); if (q >= 0) return;                   // not a penalised voice: keep it
    var best = voiceFor(cur.lang);
    if (best && best !== cur && best.name !== cur.name && voiceQuality(best) - q >= VOICE_UPGRADE_MARGIN) u.voice = best;
  }
  // With AI voices on (INIT.tts: official or admin-chosen games), a game's own utterance is read by the AI voice too: start and
  // end events are fired on the utterance, and the game's speechSynthesis.cancel() stops it. If the AI voice does not
  // come, the utterance goes to the device as before (upgraded as above), so its own events fire as usual.
  function utterEvent(u, type) {
    var ev = null;
    try { ev = new window.SpeechSynthesisEvent(type, { utterance: u }); } catch (e) { try { ev = new Event(type); } catch (e2) { ev = null; } }
    try { if (ev && typeof u.dispatchEvent === 'function') u.dispatchEvent(ev); else if (typeof u['on' + type] === 'function') u['on' + type]({ type: type, utterance: u }); } catch (e) { /* game's own error */ }
  }
  function routeUtterance(u, orig, self) {
    var s = speakableText(u.text), lang = u.lang || gameLang();
    if (!s || !ttsWanted(s, lang, {})) return false;
    // The utterance itself carries the spoken words from here: if the AI voice does not come, the
    // device fallback below speaks this same utterance, and it must read the same emoji-free text.
    try { u.text = s; } catch (e) { /* a read-only utterance: the AI read still uses the clean text */ }
    var opts = { lang: lang, rate: u.rate, volume: u.volume, queue: true, onend: function () { utterEvent(u, 'end'); } };
    ttsSpeak(s, opts, lang, function (fin) {
      try { upgradeUtterance(u); } catch (e) { /* ignore */ }
      var gone = function () { u.removeEventListener('end', gone); u.removeEventListener('error', gone); opts.onend = null; fin(); };
      try { u.addEventListener('end', gone); u.addEventListener('error', gone); } catch (e) { /* ignore */ }
      opts.onend = null;   // the device fires the game's own end event
      orig.call(self, u);
    });
    var it = ttsById[ttsSeq]; if (it) it.onstart = function () { utterEvent(u, 'start'); };
    return true;
  }
  function installSpeakUpgrade() {
    var orig = synth.speak;
    if (typeof orig !== 'function' || orig.__brbUpgrade) return;   // once, even if the SDK runs twice
    var wrapped = function (u) {
      try { if (TTS && u && typeof u === 'object' && !isOwn(u) && (!Utter || u instanceof Utter) && routeUtterance(u, orig, this)) return undefined; } catch (e) { /* the device's voice, below */ }
      try { upgradeUtterance(u); } catch (e) { /* never stop the game's speech */ }
      return orig.apply(this, arguments);
    };
    wrapped.__brbUpgrade = true;
    try { synth.speak = wrapped; } catch (e) { /* read-only: leave it */ }
    if (TTS && typeof synthCancel === 'function') {
      var cancel = function () { ttsStop(); return synthCancel.apply(this, arguments); };
      try { synth.cancel = cancel; } catch (e) { /* read-only: leave it */ }
    }
  }
  if (synth) {
    installSpeakUpgrade();
    loadVoices(); if (voiceList.length) voicesSettled = true;
    var onVoices = function () { loadVoices(); if (voiceList.length) voicesSettled = true; flushPending(); };
    try { if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', onVoices); } catch (e) { /* ignore */ }
    // A browser with no voices at all never fires voiceschanged: after a moment, stop waiting.
    setTimeout(function () { if (!voiceList.length) loadVoices(); voicesSettled = true; flushPending(); }, 1500);
    // iPhones and iPads only allow speech that a tap started. A silent, empty line on the first tap or key
    // unlocks it, so a game can also speak later (after an animation or a timer).
    var unlock = function () {
      ['touchend', 'pointerup', 'click', 'keydown'].forEach(function (n) { window.removeEventListener(n, unlock, true); });
      try { var u = new Utter(' '); u.volume = 0; markOwn(u); synth.speak(u); } catch (e) { /* ignore */ }
    };
    ['touchend', 'pointerup', 'click', 'keydown'].forEach(function (n) { window.addEventListener(n, unlock, true); });
    window.addEventListener('pagehide', stopSpeaking);   // never keep talking after the game is closed
  }

  function deepFreeze(o) { if (o && typeof o === 'object') { Object.keys(o).forEach(function (k) { deepFreeze(o[k]); }); Object.freeze(o); } return o; }
  // Lesson parameters (docs/sdk.md "Lesson parameters"): a lesson step may open the game at a chapter, for a band, in a
  // mode, at a level, locked or not, in an art style. Only those six keys, values [a-z0-9-]{1,16}; band '1b' or '2'; level 1-30 and
  // lock 0 or 1 as numbers; style 'ink' or 'pixel'. Anything else is dropped, so a game reads (window.BRB && BRB.params) || {} and nothing more.
  function cleanParams(p) {
    var out = {};
    if (!p || typeof p !== 'object') return out;
    var str = function (v) { if (typeof v === 'number' && isFinite(v)) v = String(v); return typeof v === 'string' && /^[a-z0-9-]{1,16}$/.test(v) ? v : null; };
    // Own properties only: nothing arrives through a prototype (the server sends a plain object; this is belt and braces).
    var own = function (k) { return Object.prototype.hasOwnProperty.call(p, k) ? p[k] : undefined; };
    var chapter = str(own('chapter')), band = str(own('band')), mode = str(own('mode')), level = str(own('level')), lock = str(own('lock')), style = str(own('style'));
    if (chapter) out.chapter = chapter;
    if (band === '1b' || band === '2') out.band = band;
    if (mode) out.mode = mode;
    if (level && /^[0-9]{1,2}$/.test(level) && +level >= 1 && +level <= 30) out.level = +level;
    if (lock === '0' || lock === '1') out.lock = +lock;
    if (style === 'ink' || style === 'pixel') out.style = style;   // the art style (an Oomba Kit game with a pixel look)
    return out;
  } /* end cleanParams */
  var BRB = {
    version: 1,
    // lang: the player's site language ("en", "fr", "ar"...); dir: "rtl" for right-to-left languages (he, ar), else "ltr".
    // character: the Oomba character the player designed on their Me page (a small parts spec, never a picture), or null.
    user: Object.freeze({ displayName: (INIT.user && INIT.user.displayName) || 'Player', avatar: (INIT.user && INIT.user.avatar) || '🙂', isGuest: !!(INIT.user && INIT.user.isGuest),
      character: deepFreeze(INIT.user && INIT.user.character && typeof INIT.user.character === 'object' ? JSON.parse(JSON.stringify(INIT.user.character)) : null),
      lang: (INIT.user && typeof INIT.user.lang === 'string' && INIT.user.lang) || 'en', dir: INIT.user && INIT.user.dir === 'rtl' ? 'rtl' : 'ltr' }),
    game: Object.freeze({ id: (INIT.game && INIT.game.id) || '', title: (INIT.game && INIT.game.title) || '' }),
    // The site's theme ('light' / 'dark'; '' = follow the device) and motion preference ('reduce' / 'full'; '' = the
    // device setting). Read-only plumbing: the Oomba Kit uses them; games that keep their own colours can ignore them.
    theme: INIT.theme === 'light' || INIT.theme === 'dark' ? INIT.theme : '',
    motion: INIT.motion === 'reduce' || INIT.motion === 'full' ? INIT.motion : '',
    preview: !!INIT.preview,
    // Lesson parameters ({ chapter, band, mode, level, lock }, see cleanParams above): frozen, {} when there are none.
    params: Object.freeze(cleanParams(INIT.params)),
    // An official game's rule from the player's teacher (Typing Zoo: { acc, wpm } to unlock each next lesson), or null.
    classRules: INIT.classRules && typeof INIT.classRules === 'object' ? Object.freeze({ acc: Math.max(0, Math.min(100, +INIT.classRules.acc || 0)), wpm: Math.max(0, Math.min(200, +INIT.classRules.wpm || 0)) }) : null,
    // The player's supports from their teacher (a Homeroom handout; docs/sdk.md "Supports"): time 1, 1.5 or 2 (extra time
    // on anything timed), read (read instructions aloud), simple (simpler wording), big (bigger text). All off otherwise.
    support: Object.freeze({ time: INIT.support && (INIT.support.time === 150 || INIT.support.time === 200) ? INIT.support.time / 100 : 1, read: !!(INIT.support && INIT.support.read), simple: !!(INIT.support && INIT.support.simple), big: !!(INIT.support && INIT.support.big) }),
    // A timed part's seconds with the player's extra time: BRB.timeFor(60) is 90 with 1.5x, 60 without.
    timeFor: function (secs) { var n = +secs; if (!isFinite(n) || n <= 0) return 0; var f = INIT.support && (INIT.support.time === 150 || INIT.support.time === 200) ? INIT.support.time / 100 : 1; return Math.round(n * f); },
    // 3D games: what this browser can do ({webgl2, importmap}); null for 2D games. Live class games read it to pick their
    // 2D path (docs/kit-api.md "Live class games").
    device: DEV ? Object.freeze({ webgl2: devMissing.indexOf('webgl2') < 0, importmap: devMissing.indexOf('importmap') < 0 }) : null,
    // Oomba Live (live frames only): the transport the kit's live pack uses. Games use Oomba.live, never this.
    live: liveApi ? Object.freeze(liveApi) : Object.freeze({ v: 1, active: false }),
    // Online matches (BRB.match): menu() opens the site's "Play online" sheet; in a match frame, send/on/leave.
    match: Object.freeze(matchApi),
    // Polls (official games on the list, e.g. Would You Rather): count a choice, get everyone's totals back.
    // BRB.poll(item, choice 0|1, seat 0-5) -> Promise<{ a, b, total, min } | null>; null when off, offline or slow (5 s).
    poll: function (item, choice, seat) { return pollAsk(item, choice, seat); },
    // Loudness (official classroom games only; the page measures, the game gets a number): see "Loudness" above.
    loudness: Object.freeze(loudApi),
    storage: {
      get: function (k) { var v = local.getItem(k); if (v === null) return null; try { return JSON.parse(v); } catch (e) { return v; } },
      set: function (k, v) { local.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); },
      remove: function (k) { local.removeItem(k); },
      // Send what is waiting now, without the 400 ms wait (a result the player must not lose if they leave at once: a
      // Lab activity's stars as a challenge is passed).
      flush: function () { if (timer) { clearTimeout(timer); flush(); } }
    },
    // How far the player is through a set of questions (docs/sdk.md): { done, total, score, label? } after each one is
    // answered. Opened from a student's lesson step, the page counts the step as started with the score so far, and as
    // done once done reaches total (the end screen need not be reached). Anywhere else nothing is kept. -> true when sent.
    setProgress: function (p) {
      p = p || {}; var d = Math.floor(+p.done), n = Math.floor(+p.total), s = Math.floor(+p.score);
      if (!(n >= 1 && n <= 500 && d >= 0 && d <= n && s >= 0 && s <= 1e9)) return false;
      send('brb:progress', { done: d, total: n, score: s, label: typeof p.label === 'string' ? p.label.slice(0, 40) : '' });
      return true;
    },
    // While a set is under way: fn() -> boolean | Promise<boolean> (true: the player may leave), asked before the page
    // leaves; null once there is nothing to lose. -> true.
    leaveGuard: function (fn) { var on = typeof fn === 'function', was = !!leaveFn; leaveFn = on ? fn : null; if (on !== was) send('brb:guard', { on: on }); return true; },
    score: { submit: function (score, label) { var n = Math.floor(+score); if (!isFinite(n) || n < 0) return; send('brb:score', { score: n, label: String(label || '').slice(0, 40) }); } },
    // helped (optional, Oomba Canvas 1.3.0): the teacher showed an answer in this set (those problems are not in the score).
    // r.label (optional, at most 40 characters): a few words that go with the score, as BRB.score.submit's label does.
    gameOver: function (r) { r = r || {}; var m = { won: !!r.won, score: isFinite(+r.score) ? Math.floor(+r.score) : null }; if (r.helped === true) m.helped = true; send('brb:gameover', m); if (r.score != null) BRB.score.submit(r.score, typeof r.label === 'string' ? r.label : ''); },
    fullscreen: function () { return askFullscreen(); },
    // Start the game over from scratch (a "Try again" after the game could not start): the play page reloads it. Only
    // after a tap (the page checks), so a game can never reload itself in a loop.
    retry: function () { send('brb:retry'); },
    // Ask the play page to go back to where this game was launched from (a course step or a class lesson).
    // The frame is sandboxed with an opaque origin and cannot navigate the page itself, so a "Back to
    // class/course" button inside the game has to ask. The page goes back only when the game was launched
    // from somewhere with a way back, and only after a tap (the page checks) — in free play this is a no-op.
    back: function () { send('brb:back', {}); },
    orientation: function (o) { send('brb:orientation', { value: String(o || 'any') }); },
    fx: fx,
    sfx: fx.sfx,
    // Speech with the most natural voice available (see "Speech" above and docs/sdk.md).
    voice: function (lang) { try { return voiceFor(lang); } catch (e) { return null; } },
    speak: speak,
    stopSpeaking: stopSpeaking,
    // Moving on after speech: fn once the last line is finished (afterSpeech above); whether a line is playing or waiting.
    afterSpeech: afterSpeech,
    speaking: speaking,
    // AI voices (official games, when on): fetch lines ahead, and whether a language is read by an AI voice now.
    prefetchSpeech: prefetchSpeech,
    aiVoice: aiVoice,
    // Whether the AI voice will read these lines (a Promise of true/false); speak(text, { ai: 'only' }) reads them.
    aiVoiceCheck: aiVoiceCheck,
    // The game's own play page (https://…/play/<slug>), or null in a preview: a game that shares a link to itself
    // (with lesson parameters, docs/sdk.md "Lesson parameters") builds it from this.
    gameUrl: INIT.game && typeof INIT.game.url === 'string' && /^https?:\/\/[^/]+\/play\/[a-z0-9-]+$/.test(INIT.game.url) ? INIT.game.url : null,
    copy: copy,
    questionSet: questionSet,
    saveQuestionSet: saveQuestionSet,
    findQuestionSet: findQuestionSet,
    // Whether this viewer may save a set / look up a class code (false: the server would refuse it, so hide it).
    canSaveSet: INIT.setSave !== false,
    canFindSet: INIT.setFind !== false,
    // "My worksheets": the teacher's own saved sets (school staff only; false: hide the button).
    canListSets: INIT.mySets === true,
    mySets: function () { return setsAsk('list'); },
    deleteQuestionSet: function (id) { return setsAsk('delete', id); },
    renameQuestionSet: function (id, title) { return setsAsk('rename', id, title); },
    duplicateQuestionSet: function (id) { return setsAsk('duplicate', id); },
    // "Make your own" (Crossword, Word Hunt, Atlas Quest): the builder and its drafts, for grown-ups who may host only
    // (false: a student, a child, a guest, signed out, a preview; hide Make and the drafts list).
    canMake: INIT.make === true,
    // Flashcards: a student's or a child's own sets (no class code, link or assign; a student may share one with their class: BRB.flashShare).
    makePrivate: INIT.make === true && INIT.makePrivate === true,
    flashPics: INIT.flashPics && typeof INIT.flashPics === 'object' ? { upload: INIT.flashPics.upload === true, paint: INIT.flashPics.paint === true, left: +INIT.flashPics.left || 0 } : null,
    flashPicUpload: flashPicUpload,
    flashPaint: flashPaint,
    flashPicState: flashPicState,
    flashPicUrl: flashPicUrl,
    flashShare: INIT.flashShare && typeof INIT.flashShare === 'object' && (INIT.flashShare.list === 'class' || INIT.flashShare.list === 'students')
      ? Object.freeze({ list: INIT.flashShare.list, classes: Object.freeze((Array.isArray(INIT.flashShare.classes) ? INIT.flashShare.classes : []).map(function (c) { return Object.freeze({ id: String(c.id), name: String(c.name || '') }); })) }) : null,
    flashShareMine: function () { return shareAsk('mine'); },
    flashSharedList: function () { return shareAsk('list'); },
    flashShareSet: function (set, cls, on) { return shareAsk('set', set, cls, on); },
    flashShareHide: function (set, cls, hidden) { return shareAsk('hide', set, cls, hidden); },
    canAssign: INIT.canAssign === true,
    // The student path (docs/sdk.md "Who's playing"): true for a signed-in student, a game opened from a student's lesson
    // step or Hub handout, and the Studio's "As a student". A game with a "Who's playing? I'm a student / I'm a teacher"
    // chooser then opens at the student's screen and never offers the teacher's path. False: the chooser stays.
    asStudent: INIT.asStudent === true,
    // Atlas Quest's door: "Host live" starts the game's live version (a grown-up who may host while Oomba Live is on;
    // false: hide it). hostLive() asks the play page, which goes there only after a tap.
    canHostLive: INIT.hostLive === true,
    hostLive: function () { if (INIT.hostLive !== true) return false; send('brb:hostlive', {}); return true; },
    canWriteClues: INIT.clues === true,
    writeClues: writeClues,
    draftCards: draftCards,
    draftFractions: draftFractions,
    flashProgress: flashProgress,
    wordsFromDoc: wordsFromDoc,
    canReadDocs: INIT.docText === true,
    textFromDoc: textFromDoc,
    proofAi: INIT.proofAi && typeof INIT.proofAi === 'object' ? JSON.parse(JSON.stringify(INIT.proofAi)) : null,
    proofAsk: proofAsk,
    openTrial: function () { send('brb:trial', {}); },
    proofStep: INIT.proofStep && typeof INIT.proofStep === 'object' ? JSON.parse(JSON.stringify(INIT.proofStep)) : null,
    proofSave: proofSave,
    canPrint: INIT.print === true,
    // A classroom activity's answer key (Oomba Canvas 1.2.0): its maker and school staff only (the server checks too).
    canPrintKey: INIT.print === true && INIT.printKey === true,
    // A classroom activity's teacher controls (Oomba Canvas 1.3.0): its maker and school staff only, never "As a student".
    canTeach: INIT.teach === true,
    print: askPrint,
    assign: assign
  };
  Object.freeze(BRB.storage); Object.freeze(BRB.score);
  try { Object.defineProperty(window, 'BRB', { value: BRB, writable: false, configurable: false }); } catch (e) { window.BRB = BRB; }
  // ---- Homeroom: a small picture of the game for the student's own teacher ---------------------------------------
  // docs/decisions.md "Homeroom: watching desks and the full catalog". Only a Homeroom handout's play page asks (while
  // the teacher's board shows this desk, at most once a second, public/js/homeroom-pulse.js): the picture is drawn here,
  // inside the frame, since nothing outside it can read the game. The page is drawn through an SVG picture of its own
  // copy (canvases put in as their pictures, drawn on the next frame so a WebGL canvas still has its drawing); where the
  // browser refuses that, the game's biggest canvas alone; where it refuses both (a canvas with pictures from elsewhere),
  // an empty answer, and the teacher sees the game's name instead. Small (at most 640 pixels wide), nothing kept here,
  // never sent anywhere but the play page, and never asked for outside Homeroom.
  (function homeroomSnap() {
    var cur = null;
    function at(e) { var w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight); cur = [Math.round(Math.min(1, Math.max(0, e.clientX / w)) * 1000) / 1000, Math.round(Math.min(1, Math.max(0, e.clientY / h)) * 1000) / 1000]; }
    window.addEventListener('pointermove', at, true); window.addEventListener('pointerdown', at, true);
    function encode(c, q) {
      var url = '';
      try { url = c.toDataURL('image/webp', q); } catch (e) { return ''; }
      if (url.indexOf('data:image/webp') !== 0) { try { url = c.toDataURL('image/jpeg', q); } catch (e) { return ''; } }
      return url;
    }
    function canvasPic(W, H, q) {
      var best = null, area = 0, vw = window.innerWidth, vh = window.innerHeight;
      [].forEach.call(document.querySelectorAll('canvas'), function (c) {
        var r = c.getBoundingClientRect(), a = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
        if (a > area) { area = a; best = c; }
      });
      if (!best) return '';
      var out = document.createElement('canvas'); out.width = W; out.height = H;
      var x = out.getContext('2d'), r = best.getBoundingClientRect(), k = W / Math.max(1, vw);
      x.fillStyle = getComputedStyle(document.body || document.documentElement).backgroundColor || '#fff'; x.fillRect(0, 0, W, H);
      try { x.drawImage(best, r.left * k, r.top * k, r.width * k, r.height * k); } catch (e) { return ''; }
      return encode(out, q);
    }
    function domPic(W, H, q, done) {
      try {
        var vw = window.innerWidth, vh = window.innerHeight, doc = document.documentElement.cloneNode(true);
        var src = document.querySelectorAll('canvas'), dst = doc.querySelectorAll('canvas');
        for (var i = 0; i < src.length && i < dst.length; i++) {
          var img = document.createElement('img'), r = src[i].getBoundingClientRect();
          try { img.src = src[i].toDataURL('image/jpeg', 0.7); } catch (e) { img.src = ''; }
          img.setAttribute('style', (src[i].getAttribute('style') || '') + ';width:' + r.width + 'px;height:' + r.height + 'px');
          if (src[i].className) img.setAttribute('class', String(src[i].className.baseVal !== undefined ? src[i].className.baseVal : src[i].className));
          if (src[i].id) img.id = src[i].id;
          dst[i].parentNode.replaceChild(img, dst[i]);
        }
        // what is in a text box now (the copy has only what the page started with)
        var si = document.querySelectorAll('input, textarea, select'), di = doc.querySelectorAll('input, textarea, select');
        for (var j = 0; j < si.length && j < di.length; j++) {
          if (si[j].tagName === 'TEXTAREA') di[j].textContent = si[j].value;
          else if (si[j].tagName === 'SELECT') { [].forEach.call(di[j].options, function (o, k) { if (k === si[j].selectedIndex) o.setAttribute('selected', ''); else o.removeAttribute('selected'); }); }
          else if (si[j].type === 'checkbox' || si[j].type === 'radio') { if (si[j].checked) di[j].setAttribute('checked', ''); else di[j].removeAttribute('checked'); }
          else di[j].setAttribute('value', si[j].value);
        }
        [].forEach.call(doc.querySelectorAll('script, noscript, video, audio'), function (n) { n.parentNode && n.parentNode.removeChild(n); });
        var sx = window.scrollX || 0, sy = window.scrollY || 0;
        var xml = new XMLSerializer().serializeToString(doc);
        var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + vw + '" height="' + vh + '"><foreignObject x="' + (-sx) + '" y="' + (-sy) + '" width="' + (vw + sx) + '" height="' + (vh + sy) + '">' + xml + '</foreignObject></svg>';
        var im = new Image();
        im.onload = function () {
          var out = document.createElement('canvas'); out.width = W; out.height = H;
          var x = out.getContext('2d');
          x.fillStyle = getComputedStyle(document.body || document.documentElement).backgroundColor || '#fff'; x.fillRect(0, 0, W, H);
          try { x.drawImage(im, 0, 0, W, H); } catch (e) { done(''); return; }
          done(encode(out, q));
        };
        im.onerror = function () { done(''); };
        im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      } catch (e) { done(''); }
    }
    var busy = false;
    window.addEventListener('message', function (e) {
      if (e.source !== parentWin) return;
      var m = e.data; if (!m || typeof m !== 'object' || m.brb !== 1 || m.type !== 'brb:snap' || typeof m.n !== 'number' || busy) return;
      busy = true;
      var vw = Math.max(1, window.innerWidth), vh = Math.max(1, window.innerHeight);
      var W = Math.max(80, Math.min(640, Math.round(+m.w || 240))), H = Math.max(16, Math.min(W * 2, Math.round(W * vh / vw)));
      var q = Math.max(0.2, Math.min(0.85, +m.q || 0.55));
      requestAnimationFrame(function () {
        domPic(W, H, q, function (url) {
          if (!url) url = canvasPic(W, H, q);
          busy = false;
          send('brb:snapped', { n: m.n, img: url || '', w: W, h: H, cur: cur });
        });
      });
    });
  })();

  var readySent = false;
  function ready() {
    // A live frame hands its port to the page with the first brb:ready (and only then).
    if (liveChan && !readySent) { readySent = true; send('brb:ready', { title: document.title || '', live: 1 }, [liveChan.port2]); return; }
    if (matchChan && !readySent) { readySent = true; send('brb:ready', { title: document.title || '', match: 1 }, [matchChan.port2]); return; }
    readySent = true; send('brb:ready', { title: document.title || '' });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else setTimeout(ready, 0);
})();
