// Playing a game inside Homeroom (docs/decisions.md "Homeroom: one page, three views", "Playing inside Homeroom"): the
// teacher's board (Play / Preview on a My desk card) and a student's desk (a handout card) open the game in a layer over
// themselves, so nothing underneath goes away: the board keeps its zoom, place and live polling; the desk keeps Raise
// hand, Pause screens, Bring everyone to me, the lock and its state poll. The layer is the game's own play page in a
// frame (?in=hr: routes/games.js lets this site, and only this site, frame it, and hides its Back links), under a bar
// with "Back to Homeroom" / "Back to my desk". The address carries the open game (#play=<id>), so a reload opens it
// again and Back closes it; Escape closes it too, and a game's own "back" (play.js brb:back) asks the layer to close.
//
// Hub windows (HUB_WINDOWS; docs/decisions.md "Hub: games, quiet games and live in windows (3 Dec 2026)"): with opts.wins
// the teacher's board opens each game in a Hub window instead (public/js/hub-windows.js), several at once, the board
// usable around them; the address no longer carries the game (a #play= link still opens one, once). An activity
// (find's try: a My desk game or lesson, a game's door) opens as a preview that never saves (?hpv=1: services/
// hub-preview.js), with "As a student" in the window (?hras=1&hrc=<class>: the student's path, still nothing saved) and
// the window's mode badge saying which. The frame's allow is the layer's own, unchanged. A game with a set under way
// asks before its window closes. The 3-running limit and its pause are hub-windows.js's own (frame: true).
import { esc } from '/js/app.js';
import { iconHtml } from '/js/icons.js';

// The frame's allow, the layer's and a window's alike (one attribute: tests/unit/mic-scope.test.js). The microphone goes
// to the same-site play page only, for a quiet game (docs/decisions.md "Hub: the quiet games on my screen"); the game
// frame inside that page keeps microphone=().
const FRAME_ALLOW = 'allow="fullscreen; autoplay; microphone"';

/**
 * opts: { host: element the layer covers, path: the page's own address (no hash), back: the close button's words,
 * find: id -> { href, title, icon } | null (null: not playable here), onOpen(id), onClose(id), away: () => true while
 * the page is not on screen (another view), hostLive(mode): a game in the layer asked to host its live version,
 * wins: () => a promise of the Hub's windows (hubWindows) or null (HUB_WINDOWS: in windows; absent: the layer),
 * classId and win: { preview, student, asStudent } (the windows' words) }.
 * -> { open(id), close(), current(), sync() }
 */
export function gamePlayer(opts) {
  let cur = null, el = null;
  const hashId = () => { const m = /^#play=([^&]{1,120})$/.exec(location.hash); try { return m ? decodeURIComponent(m[1]) : null; } catch { return null; } };
  const onPage = () => location.pathname.replace(/\/+$/, '') === opts.path;
  // (?in=hr, and a window's own words, go before a #hash: a Manipulatives tool's address is /manipulatives#<tool> or
  // #join/<room>)
  const withQ = (href, q) => { const [path, hash] = [href.split('#')[0], href.includes('#') ? href.slice(href.indexOf('#')) : '']; return `${path}${path.includes('?') ? '&' : '?'}${q}${hash}`; };
  const src = href => withQ(href, 'in=hr');
  const plain = () => location.pathname + location.search;
  function show(id) {
    if (cur === id && el) return true;
    const x = opts.find(id); if (!x || !x.href) return false;
    hide(false);
    el = document.createElement('div');
    el.className = 'hr-player'; el.setAttribute('role', 'region'); el.setAttribute('aria-label', x.title || '');
    // (one compact bar: the way back, the title (two lines at most, never cut short on a phone), a preview's label, and a
    // slot the desk fills with its Raise hand, so nothing above the game says it twice)
    el.innerHTML = `<div class="hr-playtop"><button type="button" class="btn hr-chunk hr-playback" data-hrplayer="close" aria-label="${esc(opts.back)}"><span class="flip" aria-hidden="true">←</span> <span class="hr-playbackt">${esc(opts.back)}</span></button>
      <span class="hr-playt" dir="auto">${iconHtml(x.icon || '🎮', { size: 20 })} <b>${esc(x.title || '')}</b></span>${x.badge ? `<span class="hr-playbadge">${iconHtml('👀', { size: 16 })} <span>${esc(x.badge)}</span></span>` : ''}${opts.note ? `<span class="hr-playnote">${iconHtml('👀', { size: 16 })} <span>${esc(opts.note)}</span></span>` : ''}<span class="hr-playslot"></span></div>
      <iframe class="hr-playframe" src="${esc(src(x.href))}" title="${esc(x.title || '')}" ${FRAME_ALLOW} allowfullscreen></iframe>`;
    el.querySelector('[data-hrplayer]').addEventListener('click', () => askThen(close));
    opts.host.appendChild(el);
    cur = id;
    if (opts.onOpen) opts.onOpen(id);
    el.querySelector('.hr-playback').focus({ preventScroll: true });
    return true;
  }
  function hide(notify = true) {
    if (!el) return;
    el.remove(); el = null;
    const was = cur; cur = null;
    if (notify && opts.onClose) opts.onClose(was);
  }
  /** Open a game from a tap: a new history entry, so Back closes it. (Windows: a window, the address unchanged.) */
  function open(id) {
    const w = wmOf();
    // (what it is, read now: the card that asked may be gone once the windows are ready, its drawer closed)
    if (w) { const x = opts.find(id); if (!x || !x.href) return false; w.then(wm => (wm ? openWin(id, wm, x) : openLayer(id))); return true; }
    return openLayer(id);
  }
  function openLayer(id) {
    if (!show(id)) return false;
    if (hashId() !== id) history.pushState({ ...(history.state || {}), hrplay: id }, '', `${plain()}#play=${encodeURIComponent(id)}`);
    return true;
  }
  /** now: hide it here and now, without going Back (the frame moved on by itself, as a live game's Leave does: that put
   *  the frame's own page in the history, so Back would only take the frame back) */
  function close(o) {
    if (!cur) return;
    if (!(o && o.now === true) && history.state && history.state.hrplay === cur && hashId() === cur) { history.back(); return; }   // popstate hides it
    hide();
    if (hashId()) history.replaceState(history.state, '', plain());
  }
  // A game with something under way (play.js window.oombaGuarded: Arithmetic Lab's set started) asks first whenever the
  // player closes the layer (its bar, Escape, the game page's own Escape, Back); the page's own closes (the teacher brings
  // everyone back, the lock) do not ask.
  const winOf = f => { try { return f && f.contentWindow; } catch { return null; } };
  const layerFrame = () => el && el.querySelector('iframe');
  const guarded = (f = layerFrame()) => { try { const w = winOf(f); return !!(w && typeof w.oombaGuarded === 'function' && w.oombaGuarded()); } catch { return false; } };
  /** fn once the game in frame f lets go (it asks first when something is under way); no: it said to stay. */
  function askThen(fn, f = layerFrame(), no = null) {
    if (!guarded(f)) return fn();
    let ask = null; try { ask = winOf(f).oombaAskLeave; } catch { ask = null; }
    if (typeof ask !== 'function') return fn();
    Promise.resolve(ask()).then(ok => { if (ok) fn(); else if (no) no(); }, () => fn());
  }

  // ---------------------------------------------------------------- in Hub windows (HUB_WINDOWS)
  const WS = new Map();   // id -> { x, api, frame, as }
  const winSrc = (x, as) => { const s = src(x.href); return x.try ? withQ(s, as ? `hras=1&hrc=${encodeURIComponent(opts.classId || '')}` : 'hpv=1') : s; };
  // (a game to try: Preview or As a student; anything else says what it is itself, find's badge: a lesson's Teacher's
  // view, a Manipulatives tool's Try it)
  const badgeOf = (x, as) => (x.try ? (as ? opts.win.student : opts.win.preview) : x.badge || '');
  function openWin(id, wm, found = opts.find(id)) {
    const had = WS.get(id);
    if (had) { had.api.show(); return true; }
    const x = found; if (!x || !x.href) return false;
    const st = { x, api: null, frame: null, as: false };
    const api = wm.open({
      key: `play:${id}`, title: x.title || '', iconHtml: iconHtml(x.icon || '🎮', { size: 20 }), badge: badgeOf(x, false), frame: true, size: { w: 960, h: 640 },
      mount: body => {
        // (the same frame as the layer's: the same allow, never moved in the page once it is in)
        body.innerHTML = `${x.try ? `<div class="hw-tools"><button type="button" class="btn btn-sm hr-chunk hw-asstudent" data-hrwin="as" aria-pressed="false">${iconHtml('🎒', { size: 16 })} <span>${esc(opts.win.asStudent)}</span></button></div>` : ''}<iframe class="hr-playframe" src="${esc(winSrc(x, false))}" title="${esc(x.title || '')}" ${FRAME_ALLOW} allowfullscreen></iframe>`;
        st.frame = body.querySelector('iframe');
        body.addEventListener('click', e => {
          const b = e.target.closest('[data-hrwin="as"]'); if (!b || !st.api) return;
          // As a student, and back: the same frame loads the other path (its own game save is never touched: nothing saves)
          askThen(() => {
            st.as = !st.as;
            b.setAttribute('aria-pressed', String(st.as));
            st.frame.setAttribute('src', winSrc(x, st.as));
            st.api.setBadge(badgeOf(x, st.as));
          }, st.frame);
        });
      },
      beforeClose: () => new Promise(res => askThen(() => res(true), st.frame, () => res(false))),
      onClose: () => { WS.delete(id); if (opts.onClose) opts.onClose(id); },
    });
    if (!api) return false;   // (a 7th window: refused, with its message)
    st.api = api; WS.set(id, st);
    if (opts.onOpen) opts.onOpen(id);
    return true;
  }
  /** The windows, when this board has them (null: the layer, as before). */
  const wmOf = () => (opts.wins ? Promise.resolve(opts.wins()).catch(() => null) : null);
  let letGo = false;
  /** The address says which game is open (a reload, Back, Forward). */
  function sync() {
    if (!onPage()) return;
    const id = hashId();
    // (windows: a #play= link opens its window once, and the address forgets it)
    const w = wmOf();
    if (w && id && !cur) {
      w.then(wm => { if (!wm) { if (hashId() === id && !show(id)) history.replaceState(history.state, '', plain()); return; } openWin(id, wm); if (hashId() === id) history.replaceState(history.state, '', plain()); });
      return;
    }
    if (id && id !== cur) { if (!show(id)) history.replaceState(history.state, '', plain()); }
    else if (!id && cur) {
      if (letGo || !guarded()) { letGo = false; hide(); return; }
      // Back with a set under way: the layer stays, and the game asks
      const was = cur;
      history.pushState({ ...(history.state || {}), hrplay: was }, '', `${plain()}#play=${encodeURIComponent(was)}`);
      askThen(() => { if (cur !== was) return; letGo = true; close(); if (!cur) letGo = false; });
    }
  }
  addEventListener('popstate', sync);
  addEventListener('message', e => {
    if (e.origin !== location.origin || !e.data) return;
    // a game in a window: its "back" closes that window (asking first); its door's Host live opens the live window
    for (const st of WS.values()) {
      if (!st.frame || e.source !== st.frame.contentWindow) continue;
      if (e.data.type === 'hr:close') askThen(() => st.api.close(), st.frame);
      else if (e.data.type === 'hr:hostlive' && opts.hostLive && /^[a-z-]{1,20}$/.test(String(e.data.mode || ''))) { const mode = e.data.mode; st.api.close(); opts.hostLive(mode); }
      return;
    }
    const f = el && el.querySelector('iframe');
    if (!f || e.source !== f.contentWindow) return;
    if (e.data.type === 'hr:close') askThen(close);
    // a game's door asked to host its live version (Atlas Quest's Host live, play.js brb:hostlive): this layer closes and
    // the page opens its live layer (opts.hostLive)
    else if (e.data.type === 'hr:hostlive' && opts.hostLive && /^[a-z-]{1,20}$/.test(String(e.data.mode || ''))) { const mode = e.data.mode; close(); opts.hostLive(mode); }
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !cur || (opts.away && opts.away()) || document.querySelector('.sheet-bg, dialog[open]')) return;
    e.preventDefault(); e.stopImmediatePropagation(); askThen(close);
  }, true);
  return { open, close, sync, current: () => cur, slot: () => (el ? el.querySelector('.hr-playslot') : null) };
}
