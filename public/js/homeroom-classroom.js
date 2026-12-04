// Hub: Start with my class (docs/decisions.md "Hub: Start with my class"; docs/homeroom.md "Teaching tools on the board").
// A Manipulatives tool started with the whole class makes the Hub's board BECOME that tool's live room, teacher view:
// the very room services/homeroom-tools.js starts when a tool is handed out to Whole class (its card on every desk, each
// student in their own square, live through the room's socket), opened as its host in a frame filling the Hub's board
// region (/manipulatives?in=hr&host=hub#live/<session>: routes/manipulatives.js gives that page body.mp-onhub, and
// public/css/manipulatives.css hides the room's own bar and makes its palette slim). Nothing sits above the room: its
// controls are in the Hub's dock, which presses the room's own (hidden) buttons through the same-origin frame:
//   - the tool's chip (live dot and name): Switch tool, Full page, and whatever does not fit in the dock;
//   - Hands (with how many are up; the room's hands list), Bring everyone to me, the room's steps when it has 2+;
//   - More: the room's own ⋯ menu (its End session hidden: End, back to desks is the way out here);
//   - Start class or End class, and End, back to desks (asks first; takes the tool off every desk through the existing
//     route, which ends its room; everyone's work is kept), pinned at the end.
// The parts of the room's page this reads or presses (manip-room.js renderBar, renderMenu, renderPal): every one is
// looked up each time, and a dock item whose part is missing is left out rather than broken:
//   #rm-bar [data-rtool="hands"] (its label's digits are the count; .on while any hand is up), [data-rtool="bring"],
//   [data-rtool="menu"] (aria-expanded), .mp-tag.bad (the room ended), .rm-steps [data-rtool="prev"|"next"] and .rm-stepnow, #rm-pal .mp-palette
//   holding .mp-pal.add (named data-hradd and focusable here, so a tap opens it: the palette is drawn again, so a watch
//   puts them back), .rm-area[data-key="t"] (the teacher's area: the view is fitted to it on start, and always on a phone,
//   with the room's own wheel: Ctrl+wheel zooms around a point, a plain wheel pans; manip.js wheelMove).
// The layer opens again when the Hub loads while a whole-class tool room runs, and closes (the desks come back) when the
// room ends anywhere else (End class, End session on the Manipulatives page, another tool started).
import { t, esc, api, toast, ask } from '/js/app.js';
import { iconHtml } from '/js/icons.js';
import { SVG } from '/js/homeroom-hub.js';

const tt = (k, v) => t(`js.homeroom-classroom.${k}`, v);
/** Digits of any script in a label ("Hands up · 3", "٣"): the number they make, or null. */
export function digitsIn(s) {
  const ZERO = [0x30, 0x660, 0x6F0, 0x966, 0x9E6, 0xFF10];
  let out = '';
  for (const ch of String(s || '')) {
    const c = ch.codePointAt(0), z = ZERO.find(b => c >= b && c <= b + 9);
    if (z !== undefined) out += String(c - z); else if (out) break;
  }
  return out ? Number(out) : null;
}

/**
 * ctx: { stage (#hr-stage), classId, phone(), tools() (the board's tool handouts, services/homeroom-tools.js boardList),
 *        onHo(r) (a hand-out answer: the board's handouts), drawer(k), live() (the Hub's live class), projectorHref,
 *        refresh() (ask for the board's handouts now), labels: { signin, projector, more, startClass, endClass } (the Hub's
 *        own dock words), onShow() (the room opened or closed: the chat's bubble and the yellow bar follow) }
 * -> { start(pick), sync(), on(), cur(), renderDock() }
 */
export function classRoom(ctx) {
  const S = { el: null, x: null, dock: null, obs: [], hostObs: [], menu: false, fitted: false, gone: new Set(), compact: false };
  const api2 = p => `/api/homeroom/${encodeURIComponent(ctx.classId)}/${p}`;
  /** The tool started with the whole class from here (board) whose room is open (one per class). */
  const wholeOf = slug => ctx.tools().find(x => !x.ids && x.board && x.open && (!slug || x.tool === slug)) || null;
  const doc = () => { try { return S.el && S.el.querySelector('iframe').contentDocument; } catch { return null; } };
  const roomBtn = k => doc()?.querySelector(`#rm-bar [data-rtool="${k}"]`) || null;

  // ---------------------------------------------------------------- the dock
  const db = (k, icon, label, extra = '', attrs = '') => `<button type="button" class="hr-dockb${extra}" data-rd="${k}" ${attrs}>${icon}<span class="hr-dockt">${esc(label)}</span></button>`;
  /** Hands: the room's raised hands plus the class's own (Ask my teacher, sent from a desk inside the room, reaches
   *  the Hub's Hands, homeroom-live.js), one count. It opens the Hub's Hands panel when the class has any, else the
   *  room's own hands list. */
  function handsItem() {
    const b = roomBtn('hands'), hub = (ctx.hubHands && ctx.hubHands()) || { n: 0, on: false, open: false };
    if (!b && !hub.on) return '';
    const rn = b ? (digitsIn(b.textContent) || 0) : 0, n = rn + (hub.n || 0);
    const on = n > 0 || (!!b && b.classList.contains('on'));
    const label = n ? tt('handsN', { n }) : tt('hands');
    const shown = S.compact > 2 ? (n ? String(n) : '') : label;   // (icons only: just the count)
    const useHub = hub.n > 0 || !b;
    return useHub
      ? `<button type="button" class="hr-dockb hr-handsbtn${on ? ' hot' : ''}${hub.open ? ' on' : ''}" data-hrpanel="hands" aria-expanded="${!!hub.open}" aria-label="${esc(label)}">${SVG.hands}<span class="hr-dockt">${esc(shown)}</span></button>`
      : db('hands', SVG.hands, shown, ` hr-handsbtn${on ? ' hot' : ''}`, `aria-label="${esc(b.getAttribute('aria-label') || b.textContent.trim() || label)}"`);
  }
  function stepsItem() {
    const d = doc(), box = d && d.querySelector('#rm-bar .rm-steps'); if (!box) return '';
    const prev = box.querySelector('[data-rtool="prev"]'), next = box.querySelector('[data-rtool="next"]'), now = box.querySelector('.rm-stepnow');
    if (!prev || !next || !now) return '';
    return `<span class="hr-rdsteps" role="group" aria-label="${esc(tt('steps'))}"><button type="button" class="hr-rdstep" data-rd="prev"${prev.disabled ? ' disabled' : ''} aria-label="${esc(tt('stepBack'))}"><span class="flip" aria-hidden="true">◀</span></button><b class="hr-rdstepnow">${esc(now.textContent.trim())}</b><button type="button" class="hr-rdstep" data-rd="next"${next.disabled ? ' disabled' : ''} aria-label="${esc(tt('stepNext'))}"><span class="flip" aria-hidden="true">▶</span></button></span>`;
  }
  /** The Hub's own items: Sign-in code and Projector (before class), Start class or End class. */
  const hubItems = () => ({
    signin: ctx.live() ? '' : `<button type="button" class="hr-dockb" data-hr="signin">${SVG.signin}<span class="hr-dockt">${esc(ctx.labels.signin)}</span></button>`,
    projector: `<a class="hr-dockb" href="${esc(ctx.projectorHref)}" target="_blank" rel="noopener" data-hr="projector">${SVG.projector}<span class="hr-dockt">${esc(ctx.labels.projector)}</span></a>`,
    cls: ctx.live() ? `<button type="button" class="hr-dockend hr-rdcls" data-hr="end">${SVG.end}<span>${esc(ctx.labels.endClass)}</span></button>`
      : `<button type="button" class="hr-dockstart" data-hr="golive">${SVG.start}<span>${esc(ctx.labels.startClass)}</span></button>`,
  });
  /** compact: 0 the whole dock, 1 Sign-in code and Projector in the chip's menu, 2 (a phone, or a drawer open beside a
   *  narrow board) Start class or End class there too. */
  function dockHtml(compact) {
    const x = S.x, phone = compact > 1, menu = roomBtn('menu'), hub = hubItems();
    const chip = `<button type="button" class="hr-rdchip" data-rd="chip" aria-haspopup="true" aria-expanded="${S.menu}" aria-label="${esc(tt('chipLabel', { tool: x.title }))}"><i class="hr-rddot" aria-hidden="true"></i>${iconHtml(x.icon, { size: 16 })}${phone ? '' : `<span class="hr-rdname" dir="auto">${esc(x.title)}</span>`}<span aria-hidden="true">▾</span></button>`;
    const small = ctx.phone();
    const bring = roomBtn('bring') ? db('bring', SVG.bring, compact ? tt('bringShort') : tt('bring'), '', `aria-label="${esc(tt('bring'))}"`) : '';
    const more = menu ? db('more', SVG.more, ctx.labels.more, menu.getAttribute('aria-expanded') === 'true' ? ' on' : '', `aria-haspopup="true" aria-expanded="${menu.getAttribute('aria-expanded') === 'true'}"`) : '';
    // (More is never in the part that can scroll sideways: it stays in view beside it, the staging recheck of #822
    // found it cut off at 1024 with the drawer open)
    const items = [handsItem(), bring, stepsItem(), ...(compact ? [] : [hub.signin, hub.projector])].filter(Boolean);
    const end = `<button type="button" class="hr-dockend hr-rdend" data-rd="end">${SVG.end}<span>${esc(small ? tt('endShort') : tt('endBack'))}</span></button>`;
    const pop = S.menu ? `<div class="hr-rdpop panel" role="menu">
        <button type="button" class="hr-rdmi" role="menuitem" data-rd="switch">${iconHtml('🔁', { size: 18 })} ${esc(tt('switchTool'))}</button>
        <a class="hr-rdmi" role="menuitem" href="/manipulatives#live/${esc(x.session)}" target="_blank" rel="noopener">${iconHtml('⤢', { size: 18 })} ${esc(tt('fullPage'))}</a>
        ${compact ? `${hub.signin ? `<button type="button" class="hr-rdmi" role="menuitem" data-hr="signin">${SVG.signin} ${esc(ctx.labels.signin)}</button>` : ''}<a class="hr-rdmi" role="menuitem" href="${esc(ctx.projectorHref)}" target="_blank" rel="noopener">${SVG.projector} ${esc(ctx.labels.projector)}</a>${phone ? `<button type="button" class="hr-rdmi" role="menuitem" data-hr="${ctx.live() ? 'end' : 'golive'}">${ctx.live() ? SVG.end : SVG.start} ${esc(ctx.live() ? ctx.labels.endClass : ctx.labels.startClass)}</button>` : ''}` : ''}</div>` : '';
    return `${chip}<span class="hr-docksep" aria-hidden="true"></span><div class="hr-dockscroll">${items.join('')}</div>${more}<span class="hr-docksep" aria-hidden="true"></span>${phone ? '' : hub.cls}${end}${pop}`;
  }
  function renderDock() {
    if (!S.dock || !S.x) return;
    const f = document.activeElement && S.dock.contains(document.activeElement) ? document.activeElement.dataset.rd || document.activeElement.dataset.hr : null;
    // the whole dock when it fits; else Sign-in code and Projector move into the chip's menu (a phone: Start class too)
    const over = () => { const sc = S.dock.querySelector('.hr-dockscroll'); return !!sc && sc.scrollWidth > sc.clientWidth + 2; };
    // (measured without the icons-only look: left on from the last fit it hides Bring everyone to me's name, so the
    // labeled dock measured as fitting and then ran under More once the class came off; each fit undid the last, and
    // at 1024 with the drawer open the dock ended either way)
    S.dock.classList.remove('hr-rdicons');
    S.compact = ctx.phone() ? 2 : 0;
    const h = dockHtml(S.compact);
    if (S.dock.innerHTML !== h) S.dock.innerHTML = h;
    while (S.compact < 2 && over()) { S.compact++; S.dock.innerHTML = dockHtml(S.compact); }
    // (still too narrow, e.g. 1024 with the drawer open: Hands and Bring everyone to me show only their icons, Hands
    // with its count; their full names stay as their labels for screen readers. The recheck of #824 found Bring half
    // under More there.)
    if (S.compact === 2 && over()) { S.compact = 3; S.dock.innerHTML = dockHtml(S.compact); }
    S.dock.classList.toggle('hr-rdicons', S.compact > 2);
    if (f) S.dock.querySelector(`[data-rd="${f}"], [data-hr="${f}"]`)?.focus();
    S.fitW = S.dock.clientWidth;
    inset();
  }
  /** Every second while the room shows (see show): fit the dock again when its width moved since the last fit, or its
   *  middle still runs under More. The staging recheck of #827 found the dock unfitted at 1024 after the drawer opened,
   *  though a window resize fixed it at once: neither the observer nor transitionend caught the dock's last width. */
  function tick() {
    const sc = S.dock?.querySelector('.hr-dockscroll');
    if (S.dock && (S.dock.clientWidth !== S.fitW || (sc && S.compact < 3 && sc.scrollWidth > sc.clientWidth + 2))) renderDock();
    else inset();
  }

  // ---------------------------------------------------------------- what sits over the frame
  /** The room's palette is never under the dock or the chat's bubble (staging recheck of the room): a narrow room
   *  (under 900px: a drawer open beside it, a tablet, a phone) has its palette as a strip at its bottom, and the dock
   *  (and on a phone the bubble, just above the dock) can sit over it. The frame is told how far to keep clear, in its
   *  own pixels: --hub-inset-b (the dock's height over its bottom), --hub-inset-r and --hub-inset-l (the bubble and its
   *  tuck beside the strip); public/css/manipulatives.css .mp-onhub lifts and narrows the strip by them. */
  let insetQ = 0;
  function inset() { if (!insetQ) insetQ = requestAnimationFrame(() => { insetQ = 0; insetNow(); }); }
  function insetNow() {
    const fr = S.el && S.el.querySelector('iframe'), d = doc(); if (!fr || !d) return;
    const F = fr.getBoundingClientRect(), root = d.documentElement; if (!root || !root.style || !F.width) return;
    const vis = el => el && !el.hidden && el.getClientRects().length ? el.getBoundingClientRect() : null;
    const across = r => r && r.left < F.right && r.right > F.left;
    const D = vis(S.dock);
    const b = D && across(D) && D.top < F.bottom - 1 && D.bottom > F.top ? Math.ceil(F.bottom - D.top) + 6 : 0;
    let l = 0, r = 0;
    const pal = d.getElementById('rm-pal');
    if (pal && d.defaultView.innerWidth < 900) {
      // (the strip's band, as it sits once lifted: its own bottom gap is 6px)
      const bot = F.bottom - b - 6, top = bot - (pal.offsetHeight || 56);
      for (const el of [document.getElementById('oc-bubble'), document.getElementById('oc-tuck')]) {
        const B = vis(el); if (!B || !across(B) || B.top >= bot || B.bottom <= top) continue;
        if (B.left + B.width / 2 > F.left + F.width / 2) r = Math.max(r, Math.ceil(F.right - B.left) + 6);
        else l = Math.max(l, Math.ceil(B.right - F.left) + 6);
      }
    }
    for (const [k, v] of [['b', b], ['r', r], ['l', l]]) {
      const now = `${v}px`;
      if (root.style.getPropertyValue(`--hub-inset-${k}`) !== now) root.style.setProperty(`--hub-inset-${k}`, now);
    }
  }

  // ---------------------------------------------------------------- the frame
  /** The room's palette: the "Add a ..." items behind one Add tile (manipulatives.css .mp-onhub [data-hradd]). */
  function markAdd(d) {
    for (const p of d.querySelectorAll('#rm-pal .mp-palette')) {
      if (!p.querySelector('.mp-pal.add') || p.hasAttribute('data-hradd')) continue;
      p.setAttribute('data-hradd', tt('add')); p.setAttribute('tabindex', '0'); p.setAttribute('role', 'group'); p.setAttribute('aria-label', tt('add'));
    }
  }
  const watch = (d, sel, fn) => {
    const go = (n = 0) => { const el = d.querySelector(sel); if (!el) { if (n < 40) setTimeout(() => go(n + 1), 250); return; } const o = new MutationObserver(fn); o.observe(el, { subtree: true, childList: true, characterData: true, attributes: true }); S.obs.push(o); fn(); };
    go();
  };
  /** Fit the room's view to its teacher's area, with the room's own wheel (zoom around its corner, then pan). */
  async function fitArea() {
    const d = doc(), w = d && d.defaultView; if (!w) return;
    const area = d.querySelector('.rm-area[data-key="t"]'); if (!area) return;
    const frame = d.documentElement, pal = d.getElementById('rm-pal'), pr = pal ? pal.getBoundingClientRect() : null, phone = w.innerWidth < 900;
    const box = { left: phone || !pr ? 8 : pr.right + 12, top: 12, right: frame.clientWidth - 12, bottom: phone && pr ? pr.top - 8 : frame.clientHeight - 108 };
    const wheel = o => area.dispatchEvent(new w.WheelEvent('wheel', { bubbles: true, cancelable: true, deltaMode: 0, ...o }));
    let a = area.getBoundingClientRect(); if (!a.width || !a.height) return;
    const f = Math.min((box.right - box.left) / a.width, (box.bottom - box.top) / a.height);
    if (Math.abs(f - 1) > 0.02) wheel({ ctrlKey: true, deltaY: -100 * Math.log(f), clientX: a.left, clientY: a.top });
    await new Promise(r => w.requestAnimationFrame(r));
    a = area.getBoundingClientRect();
    const mx = box.left + Math.max(0, (box.right - box.left - a.width) / 2) - a.left, my = box.top + Math.max(0, (box.bottom - box.top - a.height) / 2) - a.top;
    if (Math.abs(mx) > 1 || Math.abs(my) > 1) wheel({ deltaX: -mx, deltaY: -my, clientX: box.left + 4, clientY: box.top + 4 });
  }
  function wire(frame) {
    frame.addEventListener('load', () => {
      const d = doc(); if (!d) return;
      for (const o of S.obs) o.disconnect(); S.obs = [];
      // (the dock follows the room's bar: its hands, its menu open or shut, its steps)
      // (and when the room shows it ended, ended elsewhere: the board asks for its handouts now, and the layer follows)
      let told = false;
      watch(d, '#rm-bar', () => { renderDock(); if (!told && d.querySelector('#rm-bar .mp-tag.bad') && ctx.refresh) { told = true; ctx.refresh(); } });
      watch(d, '#rm-pal', () => { markAdd(d); inset(); });
      inset();
      // the teacher's area fills the view once the room is drawn: on start, and every time on a phone
      const fit = (n = 0) => { if (!S.el) return; const a = d.querySelector('.rm-area[data-key="t"]'); if (!a || !a.getBoundingClientRect().width) { if (n < 40) setTimeout(() => fit(n + 1), 250); return; } setTimeout(fitArea, 300); };
      if (!S.fitted || ctx.phone()) { S.fitted = true; fit(); }
    });
  }
  function show(x, { fit = false } = {}) {
    hide({ quiet: true });
    S.x = x; S.menu = false; S.fitted = !fit;
    const el = document.createElement('div');
    el.className = 'hr-croom'; el.setAttribute('role', 'region'); el.setAttribute('aria-label', tt('roomLabel', { tool: x.title }));
    el.innerHTML = `<iframe class="hr-crframe" src="/manipulatives?in=hr&amp;host=hub#live/${esc(encodeURIComponent(x.session))}" title="${esc(x.title)}" allow="fullscreen"></iframe>`;
    ctx.stage.appendChild(el); wire(el.querySelector('iframe'));
    const dock = document.createElement('div'); dock.className = 'hr-dock hr-roomdock'; dock.id = 'hr-roomdock';
    dock.setAttribute('role', 'toolbar'); dock.setAttribute('aria-label', tt('dockLabel', { tool: x.title }));
    dock.addEventListener('click', onClick); ctx.stage.appendChild(dock);
    document.getElementById('homeroom')?.classList.add('hr-inroom');
    S.el = el; S.dock = dock; renderDock();
    // (the bubble moves when the chat opens, closes or tucks; the dock and the board change size)
    const oc = document.getElementById('oc-root');
    if (oc) { const o = new MutationObserver(inset); o.observe(oc, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'] }); S.hostObs.push(o); }
    // (the bubble also moves without telling: minimized to its pill it slides to just above the dock once the Hub has
    // laid out again; the staging recheck of #822 found the pill over the strip's end. So measure again every second
    // while the room shows: a few rectangles, the variables written only when they change)
    clearInterval(S.insetI); clearTimeout(S.refitT); S.insetI = setInterval(tick, 1000);
    if (window.ResizeObserver) { const o = new ResizeObserver(inset); o.observe(dock); o.observe(el); S.hostObs.push(o); }
    // (the room's width changes with the drawer, not the window: fit the dock again then, so a narrow room gets the
    // compact dock at once. The staging recheck of #826 found it re-fitted only on the next redraw. The room's size
    // never depends on the dock's contents, so this can't loop.)
    if (window.ResizeObserver) { let w = 0, q = 0; const o = new ResizeObserver(es => { const nw = Math.round(es[0].contentRect.width); if (nw === w) return; w = nw; cancelAnimationFrame(q); q = requestAnimationFrame(() => renderDock()); clearTimeout(S.refitT); S.refitT = setTimeout(renderDock, 450); }); o.observe(el); S.hostObs.push(o); }
    // (the dock itself slides to its new width after the drawer: fit it again once it has stopped)
    dock.addEventListener('transitionend', e => { if (e.target === dock) renderDock(); });
    if (ctx.onShow) ctx.onShow();
  }
  function hide({ quiet = false } = {}) {
    for (const o of [...S.obs, ...S.hostObs]) o.disconnect(); S.obs = []; S.hostObs = []; clearInterval(S.insetI);
    S.el?.remove(); S.dock?.remove();
    const was = S.x; S.el = S.dock = S.x = null; S.menu = false;
    document.getElementById('homeroom')?.classList.remove('hr-inroom');
    if (was && ctx.onShow) ctx.onShow();
    if (!quiet && was) toast(tt('ended', { tool: was.title }));
  }
  /** The board's handouts changed (its poll, a hand-out, End class): the room layer follows the class's room. */
  function sync() {
    const x = wholeOf('');
    if (S.x && (!x || x.session !== S.x.session)) { hide(); }
    if (!S.x && x && !S.gone.has(x.session)) { ctx.drawer(''); show(x); }
  }

  // ---------------------------------------------------------------- start, end
  /** Start with my class: the tool on every desk (its room), then the board becomes the room. Another tool's room on
   *  every desk asks first, and is taken off (ended, work kept) before this one starts. */
  // p.fromBoard: one of the teacher's saved boards (docs/decisions.md "Chat: one Assign card, Open in Hub (1 Dec 2026)"):
  // the room starts with it in the teacher's area (services/homeroom-tools.js handOutTool fromBoard); a room of this tool
  // that runs already has its teacher's area replaced, so that is asked first.
  async function start(p) {
    const slug = p.id.replace(/^T:manip:/, ''), run = ctx.tools().find(x => !x.ids && x.tool !== slug) || null;
    if (run && !(await ask({ title: tt('swapTitle', { next: p.title }), text: tt('swapText', { tool: run.title, next: p.title }), ok: tt('swapOk', { next: p.title }) }))) return;
    const same = p.fromBoard ? ctx.tools().find(x => x.tool === slug && x.open) || null : null;
    if (same && !(await ask({ title: tt('loadTitle', { board: p.title }), text: tt('loadText', { tool: same.title, board: p.title }), ok: tt('loadOk') }))) return;
    try {
      if (run) { S.gone.add(run.session); ctx.onHo(await api(api2(`handouts/${encodeURIComponent(run.id)}/remove`), { method: 'POST', body: {} })); }
      let x = wholeOf(slug);
      if (!x || p.fromBoard) {
        // (the same tool already on every desk becomes the board's, its room and squares kept: homeroom-tools.js)
        const r = await api(api2('handouts'), { method: 'POST', body: { tool: slug, to: { kind: 'all' }, instructions: '', board: true, ...(p.fromBoard ? { fromBoard: p.fromBoard } : {}) } });
        ctx.onHo(r); x = wholeOf(slug); toast(r.toast);
      }
      // (a room already on the board shows the board it was given afresh)
      if (x && p.fromBoard && S.x && S.x.session === x.session) hide({ quiet: true });
      if (x) { ctx.drawer(''); S.gone.delete(x.session); show(x, { fit: true }); }
    } catch (e) { toast(e.message, { bad: true }); }
  }
  async function end() {
    const x = S.x; if (!x) return;
    if (!(await ask({ title: tt('endTitle', { tool: x.title }), text: tt('endText', { tool: x.title }), ok: tt('endOk') }))) return;
    try {
      S.gone.add(x.session);
      ctx.onHo(await api(api2(`handouts/${encodeURIComponent(x.id)}/remove`), { method: 'POST', body: {} }));
      hide({ quiet: true }); toast(tt('ended', { tool: x.title }));
    } catch (e) { S.gone.delete(x.session); toast(e.message, { bad: true }); }
  }
  function onClick(e) {
    const b = e.target.closest('[data-rd]');
    if (!b) { if (S.menu && e.target.closest('[data-hr]')) { S.menu = false; renderDock(); } return; }
    const k = b.dataset.rd;
    if (k === 'chip') { S.menu = !S.menu; renderDock(); return; }
    S.menu = false;
    if (k === 'hands' || k === 'bring' || k === 'more' || k === 'prev' || k === 'next') { (k === 'more' ? roomBtn('menu') : k === 'prev' || k === 'next' ? doc()?.querySelector(`#rm-bar .rm-steps [data-rtool="${k}"]`) : roomBtn(k))?.click(); renderDock(); return; }
    if (k === 'switch') { renderDock(); ctx.drawer('lessons'); return; }
    if (k === 'end') end();
  }
  // A click inside the dock (even on a button the dock just redrew, so no longer in it) never closes the chip's menu.
  document.addEventListener('click', e => { if (S.menu && S.dock && !S.dock.contains(e.target) && !(e.target.closest && e.target.closest('[data-rd]'))) { S.menu = false; renderDock(); } });
  window.addEventListener('resize', () => renderDock());
  return { start, sync, renderDock, on: () => !!S.el, cur: () => S.x };
}
