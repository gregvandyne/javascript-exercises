// Homeroom, step 3a, the teacher's side of live class (docs/decisions.md "Homeroom, step 3a"; server:
// services/homeroom-live.js, GET /api/homeroom/<class>/pulse every 2 s while live and the page is visible):
//   - each desk: a calm status chip hanging under it (Working, Typing, Stuck, Done, Not here, At desk) with a small bar
//     for the handout they are on (that card is marked on the desk), "Needs a look" on a Stuck desk, ✋ when a hand is
//     up; a desk whose student is not here fades. No ranking, no red alarms.
//   - cursors: each student's named cursor moves around their own desk (played back from the samples the desk sent, a
//     couple of seconds behind); above 30 students, presence only (the server says so).
//   - ✋ Hands in the Hub's dock (a count badge): the hands up in the order raised, Answered, the hall pass (Give hall pass
//     or Not now, who has it and for how long, who is next, "X is back", how long the pass lasts).
//   - 📊 Today (the rail's Today drawer): each handout handed out today (or since class started), Done / Working / Stuck / Not started as a
//     stacked bar, the Needs a look names, and the way to the Classroom tab for longer-term progress.
//   - tapping a desk (or its status chip) while live: a look at that student's desk in summary (current handout and how
//     far, their pad as a read-only drawing, their last activity), with Lock desk, Hide cursor and "I'm coming over".
//   - step 4c (docs/decisions.md "Homeroom: K-2 mode, absent and at home"): an Absent desk shows no status and is left
//     out of Needs a look and Today's counts ("2 absent" beside them); an At home desk shows "At home" instead of a
//     cursor; Today lists who is here, absent or at home (the teacher and a sub change it, an aide only sees it); Hands
//     also holds questions sent from home, marked At home, answered from there (even when class isn't live).
//   - Needs a look (docs/decisions.md "Homeroom: onboarding, Needs a look, Oomba follow-ups"; services/homeroom-look.js):
//     a small count on the rail's Today button and a calm list in Today (alphabetical, never ranked): each student with the
//     reasons in plain words, a suggested action as a button, Seen and Snooze today (the teacher's), and Ask Oomba to
//     sum this up (the chat gets "Student A", never a name). From the pulse while live, else asked every minute.
// Nothing here is ever on the projector (its page and poll carry only the teacher's area and the live state).
import { t, api, toast, esc, sheet } from '/js/app.js';
import { iconHtml } from '/js/icons.js';
import { inkLine } from '/js/board-ann.js';
import { DESK, TEAM_DESK } from '/js/homeroom-seats.js';
import { watcher } from '/js/homeroom-watch.js';
import * as BUS from '/js/oomba-bus.js';
import { reasonText, ACTS } from '/js/homeroom-look.js';

const tl = (k, v) => t(`js.homeroom-live.${k}`, v);
const tk = (k, v) => t(`js.homeroom-look.${k}`, v);
const btn = (cls, attrs, label) => `<button type="button" class="${cls}" ${attrs}>${label}</button>`;
const PAD = { w: 900, h: 600 };

/**
 * ctx: { D, H, th, api2, worldEl, setHo(ho), renderLive(), deskSheet(sid), groupOf(sid), nameOfId(sid), teamOf(sid),
 * handout(id), todayEl() (the Today drawer's body while it is open), openToday() }. -> { paint, dockState, here, lookable,
 * onLive, click(e) -> true when it took the click, polling() }
 */
export function liveBoard(ctx) {
  const { D, H } = ctx;
  const LV = { data: null, timer: null, open: '', hv: '', look: null, lookTimer: null, curTimers: new Map(), curSeen: new Map(), needs: D.needs || { items: [], hidden: 0, may: false } };
  const desks = () => (LV.data && LV.data.desks) || {};
  const live = () => !!H.live;
  // watching desks (docs/decisions.md "Homeroom: watching desks and the full catalog"): what each desk in view has open
  const WT = watcher({ worldEl: ctx.worldEl, board: () => ctx.worldEl.closest('.hr-board'), handout: ctx.handout, nameOfId: ctx.nameOfId, repaint: () => paint() });

  // ---------------------------------------------------------------- polling
  async function poll() {
    clearTimeout(LV.timer); LV.timer = null;
    if (LV.paused) return;
    if (!live()) { LV.data = null; paint(); renderPanel(); return; }
    if (!document.hidden) {
      try {
        const r = await api(ctx.api2(`pulse?hv=${encodeURIComponent(LV.hv)}${H.seatsOpen ? '' : WT.query(LV.look ? LV.look.sid : '')}${D.classShare ? `&shv=${encodeURIComponent(LV.shView ? LV.shView.vv : '')}` : ''}`), { background: true });
        LV.data = r; LV.hv = r.hv || '';
        takeShare(r);
        WT.take(r);
        if (r.ho) ctx.setHo(r.ho);
        if (r.needs) LV.needs = r.needs;
        if (!r.live && H.live) { H.live = null; ctx.renderLive(); }
        paint(); renderPanel(); ctx.renderLive();
      } catch { /* try again */ }
    }
    if (live()) LV.timer = setTimeout(poll, 2000);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && live() && !LV.paused) poll(); });

  // ---------------------------------------------------------------- the desks
  const stLabel = (st) => tl(`st.${st}`);
  const kindLabel = k => tl(`hand.${k}`);
  function chip(sid, d) {
    const cards = (H.ho.desks[sid] || []), card = cards.find(x => x.id === d.on), h = card && ctx.handout(card.id);
    const bar = card && !card.done && d.st !== 'away' && d.st !== 'stuck' ? `<span class="hr-lvbar" aria-hidden="true"><i style="width:${card.pct}%"></i></span>` : '';
    const name = ctx.nameOfId(sid);
    // reading in the desk's reading layer (step 4b): "Reading <book>" and the page, a Reading handout or free reading
    if (d.book && d.st !== 'away') {
      const rdText = tl('readingBook', { title: d.book.title });
      // (the page only for a desk whose screen may be seen: services/homeroom-watch.js seeOf)
      const pg = d.book.page !== undefined ? tl('readingPage', { page: d.book.page || 1 }) : '';
      return btn(`hr-lvchip hr-lvread st-${d.st === 'stuck' ? 'stuck' : 'working'}`, `data-hrlook="${esc(sid)}" aria-label="${esc(`${tl('chipLabel', { name, status: stLabel(d.st) })}, ${rdText}${pg ? `, ${pg}` : ''}`)}"`,
        `<span class="hr-lvdot" aria-hidden="true"></span><span class="hr-lvt" dir="auto">${iconHtml('📖', { size: 12 })} ${esc(rdText)}</span>${pg ? `<span class="hr-lvpg">${esc(pg)}</span>` : ''}`);
    }
    const what = d.tool && d.st !== 'away' ? `, ${tl('inTool', { title: d.tool.title })}` : h && d.st !== 'done' ? `, ${tl(d.where === 'game' ? 'inGame' : 'onDesk', { title: h.title })}` : '';
    // at home (step 4c): the chip says so (and there is no cursor)
    if (d.home) return btn(`hr-lvchip hr-lvhome st-${d.st}`, `data-hrlook="${esc(sid)}" aria-label="${esc(`${tl('chipLabel', { name, status: stLabel(d.st) })}, ${tl('att.home')}${what}`)}"`,
      `${iconHtml('🏠', { size: 12 })}<span class="hr-lvt">${esc(tl('att.home'))}</span><span class="hr-lvpg">${esc(stLabel(d.st))}</span>`);
    return btn(`hr-lvchip st-${d.st}`, `data-hrlook="${esc(sid)}" aria-label="${esc(tl('chipLabel', { name, status: stLabel(d.st) }) + what)}"`,
      `<span class="hr-lvdot" aria-hidden="true"></span><span class="hr-lvt">${esc(stLabel(d.st))}</span>${bar}`);
  }
  function handBadge(sid, d, named = false) {
    if (!d.hand && d.pass !== 'out' && d.pass !== 'line') return '';
    const k = d.hand || 'bathroom', icon = k === 'bathroom' ? '🚻' : '✋';
    const label = d.pass === 'out' ? tl('pass.outShort') : d.pass === 'line' ? tl('pass.lineShort') : kindLabel(k);
    const tag = d.pass === 'out' ? tl('pass.outTag') : d.pass === 'line' ? tl('pass.lineTag') : kindLabel(k);
    return btn(`hr-lvhand${d.pass === 'out' ? ' out' : ''}`, `data-hrhands="1" aria-label="${esc(tl('handOf', { name: ctx.nameOfId(sid), what: label }))}"`, `${iconHtml(icon, { size: 14 })} ${named ? `<bdi>${esc(ctx.nameOfId(sid))}</bdi>: ` : ''}${esc(tag)}`);
  }
  const top = (el, html) => { const t2 = document.createElement('div'); t2.className = 'hr-lvtop'; t2.innerHTML = html; el.appendChild(t2); };
  // ---------------------------------------------------------------- a student's screen on the class screen
  // CLASS_SHARE (docs/decisions.md "Hub: a student shows their screen to the class (3 Dec 2026)"; services/homeroom-share.js):
  // look's Ask to show to the class; nothing shows until the student says yes on their desk. While it shows: the desk's
  // Sharing badge, "Showing {name}'s screen" over the board with Stop showing, and On the class screen in look.
  const shareOf = () => (D.classShare && live() && LV.data && LV.data.share) || null;
  function takeShare(r) {
    const x = r && r.share; if (!x) return;
    // (the student showing theirs: their picture comes to the board too, by their own yes)
    if (x.on && r.desks && r.desks[x.on.sid]) r.desks[x.on.sid].shared = true;
    // (at their desk, on the pad, reading or in a tool: what the class screen draws of it, the same here; the view comes
    // again only when it changed, see.vv: services/homeroom-share.js boardView)
    const sv = x.on && x.see && x.see.sid === x.on.sid ? x.see : null;
    LV.shView = !sv ? null : sv.view ? sv : LV.shView && LV.shView.vv === sv.vv ? { ...sv, view: LV.shView.view } : null;
    if (LV.shView && r.desks && r.desks[LV.shView.sid]) r.desks[LV.shView.sid].shareView = LV.shView;
    // "{name} said Not now.": once, for a request made on this page
    LV.nosSeen = LV.nosSeen || {}; LV.askedHere = LV.askedHere || new Set();
    for (const [sid, at] of Object.entries(x.nos || {})) {
      if (LV.nosSeen[sid] === at) continue;
      LV.nosSeen[sid] = at;
      if (LV.askedHere.has(sid)) { LV.askedHere.delete(sid); toast(tl('share.no', { name: ctx.nameOfId(sid) })); }
    }
    if (x.on && LV.askedHere.has(x.on.sid)) { LV.askedHere.delete(x.on.sid); toast(tl('share.yesToast', { name: ctx.nameOfId(x.on.sid) })); }
  }
  /** Look's part: Ask to show to the class (and its hint), Asked, or On the class screen with Stop showing. */
  function shareHtml(sid) {
    const x = shareOf(); if (!x) return '';
    const d = desks()[sid] || {}; if (d.absent || d.home) return '';
    const name = ctx.nameOfId(sid);
    if (x.on && x.on.sid === sid) return `<div class="hr-lkshare on">${iconHtml('📺', { size: 20 })}<p><b>${esc(tl('share.on'))}</b></p>${btn('btn btn-sm hr-chunk', 'data-hrshare="stop"', esc(tl('share.stop')))}</div>`;
    if ((x.asked || {})[sid]) return `<div class="hr-lkshare" role="status">${iconHtml('📺', { size: 20 })}<p>${esc(tl('share.asked', { name }))}</p></div>`;
    const no = (x.nos || {})[sid] ? `<p class="hr-lkshno">${esc(tl('share.no', { name }))}</p>` : '';
    return `<div class="hr-lkshare">${iconHtml('📺', { size: 20 })}${no}${btn('btn btn-sm hr-chunk', 'data-hrshare="ask" aria-describedby="hr-lkshhint"', esc(tl('share.ask')))}<p class="small muted" id="hr-lkshhint">${esc(tl('share.askHint', { name }))}</p></div>`;
  }
  function paintLookShare() {
    if (!LV.look) return;
    const el = LV.look.sh.el.querySelector('[data-lkshare]'); if (!el) return;
    const html = shareHtml(LV.look.sid);
    if (el.dataset.h === html) return;
    const had = el.contains(document.activeElement);
    el.innerHTML = html; el.dataset.h = html;
    if (had) (el.querySelector('button') || el).focus({ preventScroll: true });
  }
  /** "Showing {name}'s screen" over the board, with Stop showing, while a student's screen is on the class screen. */
  function paintShareBar() {
    const x = shareOf(), stage = document.querySelector('.hr-stage');
    let el = document.getElementById('hr-sharebar');
    if (!x || !x.on || !stage) { el?.remove(); return; }
    const html = `${iconHtml('📺', { size: 18 })}<span><bdi>${esc(tl('share.showing', { name: ctx.nameOfId(x.on.sid) }))}</bdi></span>${btn('btn btn-sm', 'data-hrshare="stop"', esc(tl('share.stop')))}`;
    if (!el) {
      el = document.createElement('div'); el.id = 'hr-sharebar'; el.className = 'hr-sharebar'; el.setAttribute('role', 'status'); stage.appendChild(el);
      el.addEventListener('click', e => { if (e.target.closest('[data-hrshare]')) shareAct('stop'); });
    }
    if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
  }
  async function shareAct(action, sid = '') {
    try {
      const r = await api(ctx.api2('share'), { method: 'POST', body: action === 'ask' ? { action, studentId: sid } : { action } });
      if (action === 'ask') { (LV.askedHere = LV.askedHere || new Set()).add(sid); toast(tl('share.askedToast', { name: ctx.nameOfId(sid) })); }
      if (LV.data) LV.data.share = r.share;
      paint();
      poll();
    } catch (err) { toast(err.message, { bad: true }); }
  }
  /** Marks, chips and badges on every desk (after the desks were drawn, and after every poll). */
  function paint() {
    const W = ctx.worldEl, dd = desks(), on = live() && !!LV.data && !H.seatsOpen;
    const shSid = (shareOf() && shareOf().on && shareOf().on.sid) || '';
    for (const el of W.querySelectorAll('.hr-desk')) {
      for (const x of el.querySelectorAll(':scope > .hr-lv, :scope > .hr-lvtop, :scope > .hr-lvshare')) x.remove();
      el.classList.remove('hr-away', 'hr-stuck');
      for (const c of el.querySelectorAll('.hr-card.on')) c.classList.remove('on');
      if (!on) continue;
      const members = el.dataset.team ? ((H.teams.find(x => x.id === el.dataset.team) || {}).members || []) : [el.dataset.sid];
      // (an absent student has no live status: their desk is dimmed with its "Absent today" chip, step 4c)
      const ds = members.map(id => [id, dd[id]]).filter(([, d]) => d && d.st !== 'absent');
      if (!ds.length) continue;
      const box = document.createElement('div'); box.className = 'hr-lv';
      if (el.dataset.team) {
        // a team desk: one dot per member (their name in the label), Needs a look if any is stuck, the first hand up
        const stuck = ds.filter(([, d]) => d.st === 'stuck'), hand = ds.find(([, d]) => d.hand || d.pass);
        box.innerHTML = `<span class="hr-lvteam">${ds.map(([id, d]) => btn(`hr-lvm st-${d.st}`, `data-hrlook="${esc(id)}" aria-label="${esc(tl('chipLabel', { name: ctx.nameOfId(id), status: stLabel(d.st) }))}"`, `<span class="hr-lvdot" aria-hidden="true"></span><bdi>${esc(ctx.nameOfId(id))}</bdi>`)).join('')}</span>
          ${stuck.length ? `<span class="hr-lvflag">${esc(tl('needsLook'))}</span>` : ''}`;
        if (hand) top(el, handBadge(hand[0], hand[1], true));
        el.classList.toggle('hr-away', ds.every(([, d]) => d.st === 'away'));
        el.classList.toggle('hr-stuck', !!stuck.length);
      } else {
        const [sid, d] = ds[0];
        box.innerHTML = `${chip(sid, d)}${d.st === 'stuck' ? `<span class="hr-lvflag">${esc(tl('needsLook'))}</span>` : ''}`;
        const hb = handBadge(sid, d); if (hb) top(el, hb);
        el.classList.toggle('hr-away', d.st === 'away');
        el.classList.toggle('hr-stuck', d.st === 'stuck');
        if (d.on && d.st !== 'away') el.querySelector(`.hr-card[data-hrho="${CSS.escape(d.on)}"]`)?.classList.add('on');
      }
      el.appendChild(box);
      // (on the class screen now, by their own yes)
      if (shSid && members.includes(shSid)) { const b = document.createElement('span'); b.className = 'hr-lvshare'; b.innerHTML = `${iconHtml('📺', { size: 12 })} ${esc(tl('share.badge'))}`; el.appendChild(b); }
    }
    WT.paint(dd, on);
    paintLookScreen();
    paintLookShare();
    paintShareBar();
    paintCursors(on);
  }

  // ---------------------------------------------------------------- cursors
  function deskRect(sid) {
    const tm = ctx.teamOf(sid);
    if (tm) return { x: tm.x, y: tm.y, w: TEAM_DESK.w, h: TEAM_DESK.h };
    const p = H.seats[sid]; return p ? { x: p.x, y: p.y, w: DESK.w, h: DESK.h } : null;
  }
  function paintCursors(on) {
    let layer = ctx.worldEl.querySelector(':scope > .hr-curs');
    if (!on || !LV.data || !LV.data.cursors) { layer?.remove(); return; }
    if (!layer) { layer = document.createElement('div'); layer.className = 'hr-curs'; layer.setAttribute('aria-hidden', 'true'); ctx.worldEl.appendChild(layer); }
    const keep = new Set();
    for (const [sid, d] of Object.entries(desks())) {
      if (!d.cur || !d.cur.length) continue;
      const r = deskRect(sid); if (!r) continue;
      keep.add(sid);
      let el = layer.querySelector(`[data-cur="${CSS.escape(sid)}"]`);
      const g = ctx.groupOf(sid), c = g ? g.color : '#5D5A50';
      if (!el) {
        el = document.createElement('div'); el.className = 'hr-cur'; el.dataset.cur = sid;
        el.innerHTML = `<svg width="18" height="20" viewBox="0 0 18 20"><path d="M1 1l15 8-7 2-3 7z" fill="${esc(c)}" stroke="#fff" stroke-width="1.5"/></svg><span style="background:${esc(c)}"><bdi>${esc(ctx.nameOfId(sid))}</bdi></span>`;
        const [, x, y] = d.cur[0]; el.style.transform = `translate(${r.x + x * r.w}px, ${r.y + y * r.h}px)`;
        layer.appendChild(el);
      }
      // Play the new samples back with their own timing (the oldest now), so the cursor moves a few times a second; the
      // same samples can come in two polls, and play once.
      const seen = LV.curSeen.get(sid) || 0, fresh = d.cur.map(([age, x, y]) => [LV.data.now - age, x, y]).filter(p => p[0] > seen);
      if (!fresh.length) continue;
      LV.curSeen.set(sid, Math.max(...fresh.map(p => p[0])));
      (LV.curTimers.get(sid) || []).forEach(clearTimeout);
      const first = Math.min(...fresh.map(p => p[0]));
      LV.curTimers.set(sid, fresh.map(([at, x, y]) => setTimeout(() => { el.style.transform = `translate(${r.x + x * r.w}px, ${r.y + y * r.h}px)`; }, at - first)));
    }
    for (const el of [...layer.children]) if (!keep.has(el.dataset.cur)) { (LV.curTimers.get(el.dataset.cur) || []).forEach(clearTimeout); el.remove(); }
  }

  // ---------------------------------------------------------------- the top bar's buttons and panels
  /** Questions sent from home (step 4c): from the live poll while live, else the board's handouts view. */
  const asks = () => ((LV.data && LV.data.asks) || (H.ho && H.ho.asks) || []).map(x => ({ ...x, name: x.name || ctx.nameOfId(x.sid) }));
  const handsCount = () => (LV.data ? LV.data.hands.length : 0) + asks().length;
  const handsOn = () => live() || asks().length > 0;
  /** What the Hub's dock shows (public/js/homeroom-hub.js): Hands with its count, whether its panel is open, and
   *  Needs a look's count (the rail's Today button carries it). */
  function dockState() {
    return { hands: handsCount(), handsOn: handsOn(), handsOpen: LV.open === 'hands', needs: (LV.needs.items || []).length, looking: !!LV.look };
  }
  /** Who is here while live: desks with a status other than Not here, of the class (absent students left out). */
  function here() {
    if (!live() || !LV.data) return null;
    const dd = desks(), list = H.students.filter(s => ctx.att(s.id) !== 'absent');
    return { here: list.filter(s => dd[s.id] && dd[s.id].st && dd[s.id].st !== 'away').length, of: list.length };
  }
  /** Students at their desks now (Look's picker): alphabetical, never ranked. */
  function lookable() {
    const dd = desks();
    return H.students.filter(s => dd[s.id] && dd[s.id].st && dd[s.id].st !== 'away' && !dd[s.id].home).sort((a, b) => a.name.localeCompare(b.name));
  }
  function panelEl() {
    let el = document.getElementById('hr-flpanel');
    if (!el) { el = document.createElement('section'); el.id = 'hr-flpanel'; el.className = 'hr-fl'; el.hidden = true; document.querySelector('.hr-stage')?.appendChild(el); }
    return el;
  }
  const mmss = s => `${Math.floor(Math.abs(s) / 60)}:${String(Math.abs(s) % 60).padStart(2, '0')}`;
  const skew = () => (LV.data ? Date.now() - LV.data.now : 0);
  function passClock(p) {
    if (!p || !p.out) return '';
    const left = Math.round((p.out.at + p.minutes * 60e3 - (Date.now() - skew())) / 1000);
    return left > 0 ? tl('pass.left', { time: mmss(left) }) : tl('pass.over', { time: mmss(left) });
  }
  function handsHtml() {
    const d = LV.data || { hands: [], pass: { minutes: 5, out: null, line: [] } }, p = d.pass;
    const rows = d.hands.map(h => `<li class="hr-hrow"><span class="hr-hwho"><b><bdi>${esc(h.name)}</bdi></b> <span class="hr-hkind k-${esc(h.kind)}">${iconHtml(h.kind === 'bathroom' ? '🚻' : h.kind === 'help' ? '🆘' : '💬', { size: 16 })} ${esc(kindLabel(h.kind))}</span></span>
      <span class="hr-hacts">${h.kind === 'bathroom' ? `${btn('btn btn-sm', `data-hrhand="notNow:${esc(h.id)}"`, esc(tl('hands.notNow')))}${btn('btn btn-sm btn-primary', `data-hrhand="pass:${esc(h.id)}"`, esc(p.out ? tl('hands.putInLine') : tl('hands.givePass')))}`
        : btn('btn btn-sm btn-primary', `data-hrhand="answer:${esc(h.id)}"`, esc(tl('hands.answered')))}</span></li>`).join('');
    const left = p.out ? Math.round((p.out.at + p.minutes * 60e3 - (Date.now() - skew())) / 1000) : 0;
    // "At home" only for a student marked at home today; a question sent from a desk (or from inside a live room) while
    // class isn't started is not from home, so it gets no place label and the list is just Questions
    const all = asks(), atHome = x => ctx.att(x.sid) === 'home', allHome = all.length > 0 && all.every(atHome);
    const home = all.map(x => `<li class="hr-hrow hr-askrow"><span class="hr-hwho"><b><bdi>${esc(x.name)}</bdi></b> ${atHome(x) ? `<span class="hr-hkind k-home">${iconHtml('🏠', { size: 16 })} ${esc(tl('att.home'))}</span> ` : ''}<span class="hr-hkind k-${esc(x.kind)}">${iconHtml(x.kind === 'help' ? '🆘' : '💬', { size: 16 })} ${esc(kindLabel(x.kind))}</span>${x.text ? `<span class="hr-asktext" dir="auto">${esc(x.text)}</span>` : ''}</span>
      <span class="hr-hacts">${btn('btn btn-sm btn-primary', `data-hrask="${esc(x.id)}"`, esc(tl('hands.answered')))}</span></li>`).join('');
    return `<header class="hr-flhead"><h2 id="hr-flh">${iconHtml('✋', { size: 20 })} ${esc(tl('hands.title'))}</h2>${btn('iconbtn hr-flclose', `data-hrpanel="" aria-label="${esc(tl('close'))}"`, iconHtml('✖️', { size: 16 }))}</header>
      ${rows ? `<ol class="plain hr-hlist">${rows}</ol>` : live() ? `<p class="small muted">${esc(tl('hands.none'))}</p>` : ''}
      ${home ? `<h3 class="hr-flsub">${iconHtml(allHome ? '🏠' : '💬', { size: 18 })} ${esc(tl(allHome ? 'asks.title' : 'asks.titleAny'))}</h3><p class="small muted">${esc(tl(allHome ? 'asks.lead' : 'asks.leadAny'))}</p><ol class="plain hr-hlist">${home}</ol>` : ''}
      ${live() ? '' : `<p class="small muted">${esc(tl('asks.notLive'))}</p>`}
      ${live() ? `<h3 class="hr-flsub">${iconHtml('🚻', { size: 18 })} ${esc(tl('pass.title'))}</h3>
      ${p.out ? `<div class="hr-pout${left <= 0 ? ' over' : ''}"><span><b><bdi>${esc(p.out.name)}</bdi></b> <span class="hr-pclock" id="hr-pclock">${esc(passClock(p))}</span></span>${btn('btn btn-sm btn-primary', `data-hrhand="back:${esc(p.out.id)}"`, esc(tl('pass.isBack', { name: p.out.name })))}</div>` : `<p class="small muted">${esc(tl('pass.nobody'))}</p>`}
      ${p.line.length ? `<ol class="plain hr-pline">${p.line.map((x, i) => `<li><span>${esc(i ? tl('pass.then') : tl('pass.next'))} <b><bdi>${esc(x.name)}</bdi></b></span>${btn('btn btn-sm', `data-hrhand="back:${esc(x.id)}" aria-label="${esc(tl('pass.removeLine', { name: x.name }))}"`, '×')}</li>`).join('')}</ol>` : ''}
      <div class="hr-pmin"><span id="hr-pminl">${esc(tl('pass.length'))}</span>${btn('btn btn-sm hr-pstep', `data-hrmin="-1" aria-label="${esc(tl('pass.less'))}"${p.minutes <= (D.pulse || {}).passMin ? ' disabled' : ''}`, '−')}<b aria-live="polite">${esc(tl('pass.minutes', { count: p.minutes }))}</b>${btn('btn btn-sm hr-pstep', `data-hrmin="1" aria-label="${esc(tl('pass.more'))}"${p.minutes >= (D.pulse || {}).passMax ? ' disabled' : ''}`, '+')}</div>
      ` : ''}<p class="small muted hr-flnote">${esc(tl('hands.private'))}</p>`;
  }
  /** A Reading handout in Today (step 4b): every student it went to, alphabetical (never ranked), with their step and
   *  the quiz's first-try result. */
  function readingRows(h) {
    const coll = new Intl.Collator(document.documentElement.lang || undefined, { sensitivity: 'base', numeric: true });
    const rows = H.students.map(s => ({ s, card: (H.ho.desks[s.id] || []).find(x => x.id === h.id) })).filter(x => x.card && x.card.rd).sort((a, b) => coll.compare(a.s.name, b.s.name));
    if (!rows.length) return '';
    const step = (card) => { const rd = card.rd; return card.done ? tl('rd.done') : rd.step === 'read' ? (rd.page ? tl('readingPage', { page: rd.page }) : tl('rd.notStarted')) : tl(`rd.${rd.step}`); };
    return `<ul class="plain hr-tgrd">${rows.map(({ s, card }) => `<li><bdi>${esc(s.name)}</bdi><span>${esc(step(card))}${card.rd.total ? ` · <b>${esc(tl('rd.score', { right: card.rd.right, total: card.rd.total }))}</b>` : ''}</span></li>`).join('')}</ul>`;
  }
  /** A Manipulatives practice set in Today: every student it went to, alphabetical (never ranked), with where they are in
   *  it (Done, Question 3 of 5, Started, Not started, Stuck) and how many were right first time. */
  function manipRows(h) {
    const coll = new Intl.Collator(document.documentElement.lang || undefined, { sensitivity: 'base', numeric: true }), dd = desks();
    const rows = H.students.map(s => ({ s, card: (H.ho.desks[s.id] || []).find(x => x.id === h.id) })).filter(x => x.card && x.card.qs).sort((a, b) => coll.compare(a.s.name, b.s.name));
    if (!rows.length) return '';
    const step = (s, card) => { const q = card.qs, d = dd[s.id];
      if (card.done) return tl('today.setDone', { right: q.right, n: q.n });
      if (d && d.st === 'stuck' && d.on === h.id) return tl('today.stuck');
      if (q.answered) return tl('today.setAt', { i: Math.min(q.n, q.answered + 1), n: q.n, right: q.right });
      // opened (now or earlier in this live class) with nothing checked yet: Started, never Not started
      return q.opened || (d && d.on === h.id && d.st !== 'away') ? tl('today.started') : tl('today.notStarted'); };
    return `<ul class="plain hr-tgrd">${rows.map(({ s, card }) => `<li><bdi>${esc(s.name)}</bdi><span>${esc(step(s, card))}</span></li>`).join('')}</ul>`;
  }
  /** Manipulatives tools on desks now (open practice: no counts), each with who has it open. */
  function toolsToday() {
    const list = (H.ho.tools || []); if (!list.length) return '';
    const dd = desks();
    return list.map(x => { const n = Object.values(dd).filter(d => d && d.where === 'tool' && d.tool && d.tool.id === x.id).length;
      return `<li class="hr-tg"><div class="hr-tgh"><b dir="auto">${iconHtml(x.icon, { size: 16 })} ${esc(x.title)}</b><span>${esc(tl('today.toolOpen', { count: n }))}</span></div><p class="hr-tgnums small">${esc(tl('today.toolLine'))}</p></li>`; }).join('');
  }
  /** Today's handouts: handed out since the start of the teacher's day, or since this live class started. */
  function todayHandouts() {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0);
    const since = Math.min(d0.getTime(), H.live ? H.live.since : Infinity);
    return H.ho.handouts.filter(h => (h.at || 0) >= since);
  }
  /** Today's attendance (step 4c): every student, alphabetical, Here, Absent or At home (the teacher and a sub change it;
   *  an aide only sees it). */
  function attHtml() {
    const coll = new Intl.Collator(document.documentElement.lang || undefined, { sensitivity: 'base', numeric: true });
    const list = [...H.students].sort((a, b) => coll.compare(a.name, b.name)), n = k => list.filter(s => ctx.att(s.id) === k).length;
    if (!list.length) return '';
    // Here is a mark too ('present': in the room today, so their screen may be watched); tapping the mark that is on
    // takes it away (not marked)
    const lab = (k, short = '') => tl(`att.${k === 'present' ? 'here' : k}${short}`);
    const seg = s => { const a = ctx.att(s.id); return ctx.markAtt ? `<span class="hr-seg hr-attseg" role="radiogroup" aria-label="${esc(tl('att.of', { name: s.name }))}">${[['present', '✅'], ['absent', '📅'], ['home', '🏠']].map(([k, ic]) => btn(`hr-segb${a === k ? ' on' : ''}`, `role="radio" aria-checked="${a === k}" data-hratt="${esc(s.id)}:${k}" aria-label="${esc(lab(k))}" title="${esc(lab(k))}"`, `${iconHtml(ic, { size: 14 })}<span class="hr-attl"> ${esc(lab(k, 'Short'))}</span>`)).join('')}</span>`
      : `<span class="hr-attchip ${a && a !== 'present' ? a : 'here'}">${esc(tl(a && a !== 'present' ? `att.${a}` : 'att.here'))}</span>`; };
    return `<details class="hr-attbox"${n('absent') || n('home') ? '' : ''}><summary><b>${iconHtml('📋', { size: 18 })} ${esc(tl('att.title'))}</b> <span class="small muted">${esc(tl('att.counts', { here: list.length - n('absent') - n('home'), absent: n('absent'), home: n('home') }))}</span></summary>
      <p class="small muted">${esc(tl('att.lead'))}</p><ul class="plain hr-attlist">${list.map(s => `<li class="${ctx.att(s.id) ? `hr-att-${ctx.att(s.id)}` : ''}"><bdi>${esc(s.name)}</bdi>${seg(s)}</li>`).join('')}</ul></details>`;
  }
  function todayHtml(inDrawer = false) {
    const list = todayHandouts(), dd = desks();
    const rows = list.map(h => {
      let done = 0, stuck = 0, work = 0, total = 0, absent = 0;
      for (const s of H.students) {
        const card = (H.ho.desks[s.id] || []).find(x => x.id === h.id); if (!card) continue;
        // (an absent student's card stays on their desk for when they're back; it is counted on its own, step 4c)
        if (ctx.att(s.id) === 'absent' && !card.done) { absent++; continue; }
        total++;
        const d = dd[s.id];
        if (card.done) done++;
        else if (d && d.st === 'stuck' && d.on === h.id) stuck++;
        else if (card.pct > 0 || (d && d.on === h.id && d.st !== 'away')) work++;
      }
      const none = total - done - stuck - work, pc = n => (total ? (100 * n) / total : 0);
      return `<li class="hr-tg"><div class="hr-tgh"><b dir="auto">${iconHtml(h.icon, { size: 16 })} ${esc(h.title)}</b><span>${esc(tl('today.doneOf', { done, total }))}</span></div>
        <div class="hr-tgbar" role="img" aria-label="${esc(tl('today.barLabel', { done, work, stuck, none }))}"><i class="d" style="width:${pc(done)}%"></i><i class="w" style="width:${pc(work)}%"></i><i class="s" style="width:${pc(stuck)}%"></i></div>
        <p class="hr-tgnums small">${esc(tl('today.nums', { done, work, stuck, none }))}${absent ? ` · ${esc(tl('att.nAbsent', { count: absent }))}` : ''}</p>${h.reading ? readingRows(h) : h.manip ? manipRows(h) : ''}</li>`;
    }).join('') + toolsToday();
    return `${inDrawer ? '' : `<header class="hr-flhead"><h2 id="hr-flh">${iconHtml('📊', { size: 20 })} ${esc(tl('today.title'))}</h2>${btn('iconbtn hr-flclose', `data-hrpanel="" aria-label="${esc(tl('close'))}"`, iconHtml('✖️', { size: 16 }))}</header>`}
      <p class="small muted">${esc(live() ? tl('today.leadLive') : tl('today.lead'))}</p>
      ${rows ? `<ol class="plain hr-tglist">${rows}</ol><div class="hr-tgkey" aria-hidden="true"><span><i class="d"></i>${esc(tl('today.done'))}</span><span><i class="w"></i>${esc(tl('today.working'))}</span><span><i class="s"></i>${esc(tl('today.stuck'))}</span><span><i></i>${esc(tl('today.notStarted'))}</span></div>` : `<p class="muted">${esc(tl('today.none'))}</p>`}
      ${needsHtml()}
      ${attHtml()}
      ${ctx.aide ? '' : `<p class="small hr-flnote">${esc(tl('today.weeks'))} <a href="/class/${esc(encodeURIComponent(D.classId))}/progress">${esc(tl('today.classroom'))}</a></p>`}`;
  }
  /** Needs a look in Today: each student once (alphabetical), the reasons in plain words with a suggested action, Seen
   *  and Snooze today for the class's teachers; an aide reads it. */
  function needsHtml() {
    const N = LV.needs || { items: [] }, may = !!N.may && !ctx.aide;
    const go = (sid, act, r) => {
      // the suggested action's button: a look at their desk, Hands, their handouts, their supports
      const k = act === 'look' ? 'look' : act === 'hands' ? 'hands' : act === 'readWith' && !r.read && ctx.supports && !ctx.aide ? 'supports' : 'desk';
      return btn('btn btn-sm hr-needgo', `data-hrneedgo="${esc(sid)}:${k}"`, esc(tk(`b.${k}`)));
    };
    const rows = (N.items || []).map(x => `<li class="hr-need" data-need="${esc(x.id)}"><div class="hr-needtop">${btn('hr-lookname', `data-hrneedgo="${esc(x.id)}:${x.reasons.some(r => r.live) ? 'look' : 'desk'}"`, `<bdi>${esc(ctx.nameOfId(x.id) || x.name)}</bdi>`)}
        ${x.sup ? `<span class="hr-needtag" title="${esc(tk('supTag'))}">${iconHtml('🧩', { size: 14 })}<span class="sr-only"> ${esc(tk('supTag'))}</span></span>` : ''}${x.home ? `<span class="hr-needtag">${iconHtml('🏠', { size: 14 })} ${esc(tk('homeTag'))}</span>` : ''}
        ${may ? btn('btn btn-sm btn-ghost hr-needsnooze', `data-hrneed="snooze:${esc(x.id)}" aria-label="${esc(tk('snoozeOf', { name: ctx.nameOfId(x.id) || x.name }))}"`, esc(tk('snooze'))) : ''}</div>
      <ul class="plain hr-needwhy">${x.reasons.map(r => { const act = ACTS[r.rule];
        return `<li><span class="hr-needr" dir="auto">${esc(reasonText(r))}</span><span class="hr-needa small">${esc(tk(`a.${act === 'readWith' && !r.read ? 'readAloud' : act}`))}</span>
          <span class="hr-needbtns">${go(x.id, act, r)}${may ? btn('btn btn-sm btn-ghost', `data-hrneed="seen:${esc(x.id)}:${esc(r.rule)}:${esc(r.key)}"`, esc(tk('seen'))) : ''}</span></li>`; }).join('')}</ul></li>`).join('');
    return `<section class="hr-needs hr-tgflag" id="hr-needs" aria-labelledby="hr-needsh"><h3 class="hr-flsub" id="hr-needsh">${iconHtml('🔎', { size: 18 })} ${esc(tk('title'))}${N.items && N.items.length ? ` <span class="hr-needn">${N.items.length}</span>` : ''}</h3>
      <p class="small muted">${esc(tk(ctx.aide ? 'leadAide' : 'lead'))}</p>
      ${rows ? `<ul class="plain hr-needlist">${rows}</ul>` : `<p class="small muted hr-neednone">${esc(tk('none'))}</p>`}
      <div class="hr-needfoot">${N.hidden ? `<span class="small muted">${esc(tk('hidden', { count: N.hidden }))}</span>` : ''}${may && D.chat && rows ? btn('btn btn-sm hr-needask', 'data-hrneedask="1"', `${iconHtml('💬', { size: 16 })} ${esc(tk('ask'))}`) : ''}</div></section>`;
  }
  async function needsAct(v) {
    const [state, studentId, rule = ''] = v.split(':'), key = v.split(':').slice(3).join(':');
    try {
      const r = await api(ctx.api2('needs'), { method: 'POST', body: { studentId, state, rule, key } });
      LV.needs = { items: r.items, hidden: r.hidden, may: r.may };
      renderPanel(); ctx.renderLive(); toast(r.toast);
    } catch (e) { toast(e.message, { bad: true }); }
  }
  async function pollNeeds() {
    if (live() || LV.paused || document.hidden) return;
    try { const r = await api(ctx.api2('needs'), { background: true }); if (JSON.stringify(r) !== JSON.stringify(LV.needs)) { LV.needs = r; ctx.renderLive(); renderToday(); } } catch { /* the next minute */ }
  }
  setInterval(pollNeeds, 60000);
  function needsGo(v) {
    const [sid, k] = v.split(':');
    if (k === 'look') look(sid);
    else if (k === 'hands') { if (LV.open !== 'hands') openPanel('hands'); }
    else if (k === 'supports' && ctx.supports) ctx.supports(sid);
    else ctx.deskSheet(sid);
  }
  function askOomba() {
    if (!BUS.chat()) { toast(tk('noChat')); return; }
    BUS.whenChat(c => {
      c.setMode('open');
      setTimeout(() => { const el = document.getElementById('oc-in'); if (el) { el.value = tk('askText'); el.dispatchEvent(new Event('input', { bubbles: true })); el.focus(); } }, 60);
    });
  }
  function renderPanel() {
    const el = panelEl();
    if (LV.open === 'hands' && !handsOn()) LV.open = '';
    el.hidden = !LV.open;
    if (!LV.open) el.innerHTML = '';
    else {
      // keep the focus where it was across the 2 s refresh
      const f = document.activeElement && el.contains(document.activeElement) ? [...el.querySelectorAll('button,a')].indexOf(document.activeElement) : -1;
      el.setAttribute('aria-labelledby', 'hr-flh');
      el.innerHTML = handsHtml();
      if (f >= 0) el.querySelectorAll('button,a')[f]?.focus();
    }
    renderToday();
  }
  /** Today at a glance, in the Hub's Today drawer while it is open (ctx.todayEl()). */
  function renderToday() {
    const el = ctx.todayEl ? ctx.todayEl() : null; if (!el) return;
    const f = document.activeElement && el.contains(document.activeElement) ? [...el.querySelectorAll('button,a,summary')].indexOf(document.activeElement) : -1;
    const attOpen = !!el.querySelector('.hr-attbox[open]');
    el.innerHTML = todayHtml(true);
    if (attOpen || LV.attOpen) el.querySelector('.hr-attbox')?.setAttribute('open', '');
    if (f >= 0) el.querySelectorAll('button,a,summary')[f]?.focus();
  }
  function openPanel(k) {
    // Today is a drawer of the Hub's rail; Hands floats over the board
    if (k === 'today') { if (ctx.openToday) ctx.openToday(); return; }
    LV.open = LV.open === k ? '' : k;
    renderPanel(); ctx.renderLive();
    if (LV.open) panelEl().querySelector('button,a')?.focus();
  }
  setInterval(() => { if (LV.open === 'hands' && LV.data && LV.data.pass.out) { const el = document.getElementById('hr-pclock'); if (el) el.textContent = passClock(LV.data.pass); } }, 1000);

  async function handAct(v) {
    const [action, studentId] = v.split(':');
    try {
      const r = await api(ctx.api2('hands'), { method: 'POST', body: { action, studentId } });
      if (LV.data) Object.assign(LV.data, { hands: r.hands, pass: r.pass });
      toast(tl(`hands.done.${action}`));
      poll();
    } catch (e) { toast(e.message, { bad: true }); }
  }
  async function answerAsk(id) {
    try {
      const r = await api(ctx.api2('asks'), { method: 'POST', body: { id } });
      if (LV.data) LV.data.asks = r.asks; if (H.ho) H.ho.asks = r.asks;
      toast(tl('asks.done')); renderPanel(); ctx.renderLive();
    } catch (e) { toast(e.message, { bad: true }); }
  }
  async function setMinutes(delta) {
    const cur = LV.data ? LV.data.pass.minutes : 5;
    try { const r = await api(ctx.api2('hands'), { method: 'POST', body: { action: 'minutes', minutes: cur + delta } }); if (LV.data) Object.assign(LV.data, { hands: r.hands, pass: r.pass }); renderPanel(); }
    catch (e) { toast(e.message, { bad: true }); }
  }

  // ---------------------------------------------------------------- look at a student's desk
  const ago = at => {
    if (!at) return tl('look.never');
    const s = Math.max(0, Math.round((Date.now() - skew() - at) / 1000));
    try { const f = new Intl.RelativeTimeFormat(document.documentElement.lang || undefined, { numeric: 'auto' }); return s < 60 ? f.format(-s, 'second') : f.format(-Math.round(s / 60), 'minute'); } catch { return `${s}s`; }
  };
  // last activity: their last input; none yet since they came (inputAt 0): "Just signed in", or since when they are here
  // (audit 7c: never "last activity" from the time of a pulse, nor an hour ago)
  const activity = x => {
    if (x.inputAt) return tl('look.activity', { when: ago(x.inputAt) });
    const since = x.since || x.at, s = since ? (Date.now() - skew() - since) / 1000 : 0;
    return s < 120 ? tl('look.justIn') : tl('look.noInput', { when: ago(since) });
  };
  function lookHtml(x) {
    const fl = x.flags || {};
    // a Manipulatives tool on their desk (open practice, never counted in done of total): shown as what they have, the
    // one open now first, with its room a tap away
    const tools = (x.tools || []).slice().sort((a, b) => Number(b.now) - Number(a.now));
    const toolRows = tools.map(y => `<div class="hr-lkon hr-lktool">${iconHtml(y.icon, { size: 22 })}<div><b dir="auto">${esc(y.title)}</b><span class="small muted">${esc(y.now ? tl('look.toolNow') : tl('look.toolOn'))}</span></div></div>`).join('');
    const nowTool = tools.find(y => y.now);
    const on = nowTool && !x.on ? toolRows : x.on ? `<div class="hr-lkon">${iconHtml(x.on.icon, { size: 22 })}<div><b dir="auto">${esc(x.on.title)}</b><span class="small muted">${esc(x.on.done ? tl('look.done') : tl('look.pct', { pct: x.on.pct }))}</span>
        <span class="hr-lvbar big" aria-hidden="true"><i style="width:${x.on.done ? 100 : x.on.pct}%"></i></span></div></div>${toolRows}` : toolRows || `<p class="muted">${esc(x.total ? tl('look.allDone') : tl('look.nothing'))}</p>`;
    const stuckNote = x.st === 'stuck' ? `<p class="hr-lkstuck">${esc(tl('look.stuckNote', { min: (D.pulse || {}).stuckMin || 3 }))}</p>` : '';
    const d = desks()[x.id] || {}, b0 = d.where === 'tool' && WT.boardOf(x.id), t0 = (x.tools || []).find(y => y.now && y.open), room = b0 && b0.session ? b0 : t0 ? { session: t0.session } : null;   // (a practice set has no room: its board only)
    // watching (services/homeroom-watch.js seeOf): in the room or allowed, their screen shows; anyone else's stays
    // private, and the teacher (never an aide) may ask them to share it
    const see = d.see || x.see || '', watched = see === 'room' || see === 'allowed';
    const seeBox = see === 'never' || !see ? '' : `<div class="hr-lksee" data-see="${esc(see)}">${iconHtml(watched ? '👀' : '🔒', { size: 20 })}<p class="small">${esc(tl(`see.${see}`, { name: x.name }))}</p>${
      !ctx.aide && (see === 'none' || see === 'declined') ? btn('btn btn-sm hr-chunk', 'data-hrsee', `${iconHtml('👀', { size: 16 })} ${esc(tl(see === 'declined' ? 'see.askAgain' : 'see.askBtn'))}`) : ''}</div>`;
    return `<div class="hr-look" data-look="${esc(x.id)}">
      ${seeBox}
      ${D.classShare ? `<div data-lkshare data-h="${esc(shareHtml(x.id))}">${shareHtml(x.id)}</div>` : ''}
      <div class="hr-lkbig" data-lkbig>${WT.bigHtml(x.id, d)}</div>
      ${room && ctx.openRoom ? `<div class="row hr-lkroom">${btn('btn btn-sm hr-chunk', `data-hrroom="${esc(room.session)}"`, `${iconHtml('🧮', { size: 16 })} ${esc(tl('look.openRoom'))}`)}</div>` : ''}
      <p class="small muted hr-lkseen">${esc(tl('look.screenNote'))}</p>
      <div class="hr-lkhead"><span class="hr-lvchip st-${esc(x.st)} static"><span class="hr-lvdot" aria-hidden="true"></span><span class="hr-lvt">${esc(stLabel(x.st))}</span></span>
        <span class="small muted">${esc(x.st === 'away' ? tl('look.lastSeen', { when: ago(x.at) }) : `${tl({ game: 'look.whereGame', tool: 'look.whereTool', reading: 'look.whereReading' }[x.where] || 'look.whereDesk')} · ${activity(x)}`)}</span></div>
      ${stuckNote}
      <h3 class="hr-flsub">${esc(tl('look.on'))}</h3>${on}
      ${x.total ? `<p class="small muted">${esc(tl('look.progress', { done: x.done, total: x.total }))}</p>` : ''}
      ${x.hand || x.pass ? `<p class="hr-lkhand">${iconHtml(x.pass || x.hand === 'bathroom' ? '🚻' : '✋', { size: 18 })} ${esc(x.pass === 'out' ? tl('pass.outShort') : x.pass === 'line' ? tl('pass.lineShort') : kindLabel(x.hand))}</p>` : ''}
      ${watched ? `<h3 class="hr-flsub">${esc(x.team ? tl('look.teamPad') : tl('look.pad'))}</h3>
      <div class="hr-lkpad"><svg viewBox="0 0 ${PAD.w} ${PAD.h}" role="img" aria-label="${esc(tl('look.padLabel', { name: x.name }))}"><rect x="1" y="1" width="${PAD.w - 2}" height="${PAD.h - 2}" rx="14" class="hd-paper"/>${(x.strokes || []).map(s => inkLine(s, PAD.w, PAD.h)).join('')}</svg>${(x.strokes || []).length ? '' : `<span class="hr-lkempty small muted">${esc(tl('look.padEmpty'))}</span>`}</div>` : ''}
      <p class="small muted">${esc(tl('look.private'))}</p>
      <div class="row hr-lkacts">
        ${btn(`btn hr-chunk${fl.coming ? ' on' : ''}`, `data-hrflag="coming" aria-pressed="${!!fl.coming}"`, `${iconHtml('🚶', { size: 18 })} ${esc(fl.coming ? tl('look.comingOn') : tl('look.coming'))}`)}
        ${ctx.aide ? '' : `${btn(`btn hr-chunk${fl.locked ? ' on' : ''}`, `data-hrflag="lock" aria-pressed="${!!fl.locked}"`, `${iconHtml(fl.locked ? '🔓' : '🔒', { size: 18 })} ${esc(fl.locked ? tl('look.unlock') : tl('look.lock'))}`)}
        ${btn(`btn hr-chunk${fl.hidden ? ' on' : ''}`, `data-hrflag="hide" aria-pressed="${!!fl.hidden}"`, `${iconHtml('🙈', { size: 18 })} ${esc(fl.hidden ? tl('look.showCursor') : tl('look.hideCursor'))}`)}`}
        ${btn('btn hr-chunk', 'data-hrlkdesk', `${iconHtml('🎒', { size: 18 })} ${esc(tl('look.handouts'))}`)}
        ${ctx.supports ? btn('btn hr-chunk', 'data-hrlksup', `${iconHtml('🧩', { size: 18 })} ${esc(ctx.supportsLabel || '')}`) : ''}
      </div></div>`;
  }
  async function look(sid) {
    if (LV.look) LV.look.sh.close();
    const name = ctx.nameOfId(sid);
    const sh = sheet({ title: `👀 ${tl('look.title', { name })}`, content: `<div class="hr-lookbox"><p class="muted">${esc(tl('look.loading'))}</p></div>`, onClose: () => { clearInterval(LV.lookTimer); LV.look = null; } });
    const box = sh.el.querySelector('.hr-lookbox');
    LV.look = { sid, sh };
    const load = async () => {
      try {
        const x = await api(ctx.api2(`look/${encodeURIComponent(sid)}`), { background: true });
        if (!LV.look || LV.look.sid !== sid) return;
        const f = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.hrflag || (document.activeElement.hasAttribute('data-hrlkdesk') ? 'desk' : '') : '';
        const first = !box.querySelector('.hr-look');
        box.innerHTML = lookHtml(x);
        // (what they see is at the top: open there)
        WT.fit(box);
        if (first) { const sc = box.closest('.sheet'); if (sc) sc.scrollTop = 0; }
        if (f) box.querySelector(f === 'desk' ? '[data-hrlkdesk]' : `[data-hrflag="${f}"]`)?.focus();
      } catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
    };
    box.addEventListener('click', async e => {
      const fb = e.target.closest('[data-hrflag]');
      if (fb) {
        const flag = fb.dataset.hrflag, on = fb.getAttribute('aria-pressed') !== 'true';
        try { await api(ctx.api2('desk-flag'), { method: 'POST', body: { studentId: sid, flag, on } }); toast(tl(`look.toast.${flag}${on ? 'On' : 'Off'}`, { name })); await load(); poll(); }
        catch (err) { toast(err.message, { bad: true }); }
        return;
      }
      const shb = e.target.closest('[data-hrshare]');
      if (shb) { await shareAct(shb.dataset.hrshare, sid); return; }
      if (e.target.closest('[data-hrsee]')) {
        try { const r = await api(ctx.api2('see'), { method: 'POST', body: { studentId: sid } }); toast(r.toast); await load(); poll(); }
        catch (err) { toast(err.message, { bad: true }); }
        return;
      }
      if (e.target.closest('[data-hrlkdesk]')) { sh.close(); ctx.deskSheet(sid); }
      const rm = e.target.closest('[data-hrroom]'); if (rm && ctx.openRoom) { sh.close(); ctx.openRoom(rm.dataset.hrroom); }
      if (e.target.closest('[data-hrlksup]')) { sh.close(); ctx.supports(sid); }
    });
    LV.look.load = load;
    await load();
    // (the sheet's own first focus may land on a button at the bottom: what they see, at the top, stays in view)
    setTimeout(() => { if (LV.look && LV.look.sid === sid && box.querySelector('.hr-lkscreen')) { sh.el.querySelector('.close')?.focus({ preventScroll: true }); const sc = box.closest('.sheet'); if (sc) sc.scrollTop = 0; } }, 60);
    LV.lookTimer = setInterval(load, 4000);
    if (live()) poll();   // the board asks for this desk's large view at once
  }

  /** The look sheet's large view, fresh after each poll (only when what it shows changed). */
  function paintLookScreen() {
    if (!LV.look) return;
    const box = LV.look.sh.el.querySelector('[data-lkbig]'); if (!box) return;
    const html = WT.bigHtml(LV.look.sid, desks()[LV.look.sid] || {}), key = (/data-key="([^"]*)"/.exec(html) || [])[1] || '';
    const cur = box.firstElementChild ? box.firstElementChild.dataset.key || '' : '', kindWas = box.firstElementChild ? box.firstElementChild.dataset.kind || '' : '';
    if (key !== cur || !html) {
      box.innerHTML = html; WT.fit(box);
      // (what they have open changed: the status and the line under it follow now, not at the next 4 s refresh)
      const kind = box.firstElementChild ? box.firstElementChild.dataset.kind || '' : '';
      if (kind !== kindWas && LV.look.load && Date.now() - (LV.look.loadedAt || 0) > 2500) { LV.look.loadedAt = Date.now(); LV.look.load(); }
      // (the first time it shows: the sheet opens at the top, where it is)
      if (html && !cur) { const sc = box.closest('.sheet'); if (sc) sc.scrollTop = 0; }
    }
  }
  // ---------------------------------------------------------------- clicks
  function click(e) {
    const p = e.target.closest('[data-hrpanel]'); if (p) { openPanel(p.dataset.hrpanel); return true; }
    if (e.target.closest('[data-hrneeds]')) { openPanel('today'); const el = document.getElementById('hr-needs'); el?.scrollIntoView({ block: 'nearest' }); el?.querySelector('button')?.focus(); return true; }
    const nd = e.target.closest('[data-hrneed]'); if (nd) { needsAct(nd.dataset.hrneed); return true; }
    const ng = e.target.closest('[data-hrneedgo]'); if (ng) { needsGo(ng.dataset.hrneedgo); return true; }
    if (e.target.closest('[data-hrneedask]')) { askOomba(); return true; }
    if (e.target.closest('[data-hrhands]')) { if (LV.open !== 'hands') openPanel('hands'); return true; }
    const hh = e.target.closest('[data-hrhand]'); if (hh) { handAct(hh.dataset.hrhand); return true; }
    const ak = e.target.closest('[data-hrask]'); if (ak) { answerAsk(ak.dataset.hrask); return true; }
    const at = e.target.closest('[data-hratt]');
    // (the mark that is on, tapped again: not marked)
    if (at && ctx.markAtt) { const [sid, st] = at.dataset.hratt.split(':'), on = at.getAttribute('aria-checked') === 'true'; LV.attOpen = true; ctx.markAtt(sid, on ? '' : st).then(() => renderPanel()); return true; }
    const mn = e.target.closest('[data-hrmin]'); if (mn) { setMinutes(+mn.dataset.hrmin); return true; }
    const lk = e.target.closest('[data-hrlook]'); if (lk) { look(lk.dataset.hrlook); return true; }
    if (!live() || H.seatsOpen || H.pick) return false;
    // While live a team member's name looks at their desk (their handouts are one tap away from there).
    const tn = e.target.closest('.hr-tname[data-hrdesk]'); if (tn) { look(tn.dataset.hrdesk); return true; }
    return false;
  }
  /** A desk tapped (not one of its buttons) while live: look at it. */
  function tapDesk(desk) {
    if (!live() || H.seatsOpen || H.pick || !desk.dataset.sid) return false;
    look(desk.dataset.sid); return true;
  }
  return {
    paint, dockState, here, lookable, click, tapDesk, look, renderToday,
    /** Attendance changed (step 4c): the desks' marks and the open panel again. */
    refresh() { paint(); renderPanel(); ctx.renderLive(); },
    /** Live class started or ended on this page. */
    onLive() { LV.hv = ''; if (live()) poll(); else { clearTimeout(LV.timer); LV.data = null; if (LV.look) LV.look.sh.close(); paint(); renderPanel(); } },
    polling: () => live(),
    /** Homeroom is not on screen (public/js/class-views.js): no pulse until it is again. */
    pause() { LV.paused = true; clearTimeout(LV.timer); LV.timer = null; },
    resume() { LV.paused = false; if (live()) poll(); else pollNeeds(); },
    /** Needs a look as it is now (the board's page data, the pulse, a mark). */
    needs: () => LV.needs,
    /** The live desks now ({ [studentId]: { st, on } }), or {} when the class isn't live (the Teacher Area's cards). */
    desks: () => (live() && LV.data && LV.data.desks) || {},
    escape() { if (LV.open) { openPanel(LV.open); return true; } return false; },
  };
}
