// Homeroom's projector view (routes/homeroom.js /class/:id/homeroom/projector): the teacher's area as big as the screen,
// the class's name and the Live dot. It asks for the area again every few seconds (GET /api/homeroom/<class>/state,
// which sends the area only when it changed) and never shows a name, a desk or anyone's work. While the class sign-in is
// open (step 1c) a "Students sign in" card shows its QR code, the short address and the code beside the area. While a day
// plan runs (docs/decisions.md "Homeroom: the day plan") the top shows Now with its countdown and Next: part names and
// the timer only. While the class has a live game, its host screen fills the projector (public/js/homeroom-livegame.js).
// Teaching tools on the board (docs/decisions.md "Hub: Start with my class"): while a tool is started with the whole
// class, the projector shows its live room's teacher's area large and read-only (drawn by the tool's own code, manip.js
// readOnlyBoard; never a student's square), and while a Figures worksheet is on the class screen, its question large
// (the figure as a student may see it; the answer only once the teacher shows it). The poll sends each one again only
// when it changed (rv, pv).
// A student showing their screen to the class (CLASS_SHARE; docs/decisions.md "Hub: a student shows their screen to the
// class (3 Dec 2026)"; services/homeroom-share.js): only after the student's own yes, their live picture fills the
// projector, titled "{name}'s work" with the activity and the class, and a Live pill; a picture that stopped coming shows
// "Waiting for {name}'s screen". While it lasts the picture is asked for about every 1.2 s (GET .../share), and only then.
// At their desk, on the doodle pad, reading or in a Manipulatives tool there is no picture: the share's poll sends what to
// draw from their state instead (view), and public/js/homeroom-shareview.js draws it large, under the same "{name}'s work"
// ("Their desk", "Doodle pad", the book's or the tool's title), switching to the activity's picture and back as they go
// (docs/decisions.md "Hub share: the desk, the doodle pad and reading on the class screen (3 Dec 2026)").
import { api, pageData, esc, t } from '/js/app.js';
import { iconHtml } from '/js/icons.js';
import { inkLine } from '/js/board-ann.js';
import { areaHtml, fitAreas } from '/js/homeroom-area.js';
import { questionHtml } from '/js/homeroom-figscreen.js';
import { roomLayout, layoutOf } from '/js/manip-data.js';
import { boxesOf, bbox } from '/js/manip-board.js';
import { nowNextHtml } from '/js/homeroom-plan.js';
import { liveProjector } from '/js/homeroom-livegame.js';
import { drawFile, fileUrl } from '/js/hub-file-view.js';
import { viewHtml, subtitle, fit as fitShare } from '/js/homeroom-shareview.js';

const D = pageData();
const box = document.getElementById('hr-projarea'), dot = document.getElementById('hr-live'), sign = document.getElementById('hr-projsign');
let v = null, sc = '', plan = null, skew = 0, area = {}, areaV = 0, room = null, present = null, M = null, drawn = '', share = null, shareTimer = null;
const tj = (k, x) => t(`js.homeroom-projector.${k}`, x);
// a live game of the class: its host screen over the whole projector while it runs (docs/decisions.md "Homeroom: live
// games inside Homeroom, a simpler Find lessons")
const LIVE = liveProjector({ classId: D.classId });
const planBox = document.getElementById('hr-projplan');
function showPlan() {
  if (!planBox) return;
  planBox.hidden = !plan;
  const h = nowNextHtml(plan, skew);
  if (planBox.innerHTML !== h) planBox.innerHTML = h;
  planBox.classList.toggle('up', !!plan && !plan.done && plan.endsAt - (Date.now() - skew) <= 0);
}
function showSignin(s) {
  if (!sign || !s) return;
  const was = !sign.hidden;
  sign.hidden = !s.open;
  if (s.open) {
    if (s.qr) document.getElementById('hr-projqr').innerHTML = s.qr;
    document.getElementById('hr-projurl').textContent = s.shown;
    document.getElementById('hr-projcode').textContent = `${s.code.slice(0, 3)} ${s.code.slice(3)}`;
  }
  sc = s.open ? s.code : '';
  if (was !== s.open) requestAnimationFrame(() => fitAreas(box));
}
function show(st) {
  if (!st) return;
  if (dot) dot.hidden = !st.live;
  showSignin(st.signin);
  if ('livegame' in st) LIVE.apply(st.livegame);
  if ('plan' in st) { plan = st.plan || null; skew = plan ? Date.now() - plan.now : 0; showPlan(); }
  if ('area' in st) { area = st.area || {}; areaV++; }
  // (a version alone: the page has it already)
  if ('room' in st) room = !st.room ? null : st.room.state !== undefined ? st.room : room && room.v === st.room.v ? room : null;
  if ('present' in st) present = !st.present ? null : (st.present.svg !== undefined || st.present.kind) ? st.present : present && present.v === st.present.v ? present : null;
  if ('share' in st) takeShare(st.share);
  drawMain();
  v = st.v;
}
/** The class's tool room's teacher's area, read-only, as big as the screen. */
function roomHtml(r) {
  if (!M) { import('/js/manip.js').then(m => { M = m; drawn = ''; drawMain(); }).catch(() => {}); return ''; }
  let st = {}; try { st = JSON.parse(r.state || '{}') || {}; } catch { st = {}; }
  const L = roomLayout(r.tool, layoutOf(st)), sp = { w: L.teacher.w, h: L.teacher.h }, rb = M.readOnlyBoard(r.tool, st, sp);
  if (!rb) return '';
  // (what is on it, with room around, never less than half the area: the class reads it from the back of the room)
  const bb = bbox(boxesOf(r.tool, { ...rb.st, __ann: rb.ann }, sp)), pad = 60;
  let vw = bb ? Math.max(sp.w / 2, bb.w + pad * 2) : sp.w, vh = bb ? Math.max(sp.h / 2, bb.h + pad * 2) : sp.h;
  vw = Math.min(vw, sp.w); vh = Math.min(vh, sp.h);
  const vx = bb ? Math.min(Math.max(0, bb.x + bb.w / 2 - vw / 2), sp.w - vw) : 0, vy = bb ? Math.min(Math.max(0, bb.y + bb.h / 2 - vh / 2), sp.h - vh) : 0;
  const notes = rb.ann.notes.map(n => `<div class="mp-sticky" style="left:${(+n.x || 0) * 100}%;top:${(+n.y || 0) * 100}%"><p dir="auto">${esc(n.text || '')}</p></div>`).join('');
  const texts = rb.ann.texts.map(x => `<div class="mp-text" style="left:${(+x.x || 0) * 100}%;top:${(+x.y || 0) * 100}%"><p dir="auto">${esc(x.text || '')}</p></div>`).join('');
  return `<div class="hr-projroom"><div class="hr-projrbar">${iconHtml(r.icon, { size: 30 })}<span dir="auto">${esc(r.title)}</span></div>
    <div class="hr-projrin"><div class="hr-mscreen" data-x="${vx}" data-y="${vy}" data-w="${vw}" data-h="${vh}" style="width:${sp.w}px;height:${sp.h}px"><div class="rm-in hr-msq"><div class="mp-content mp-abs">${rb.html}</div>
      <svg class="mp-ink" viewBox="0 0 ${sp.w} ${sp.h}" aria-hidden="true">${rb.ann.strokes.map(k => inkLine(k, sp.w, sp.h)).join('')}</svg><div class="mp-notes">${notes}</div><div class="mp-texts">${texts}</div></div></div></div></div>`;
}
/** The room's teacher's area scaled to fill its box. */
function fitRoom() {
  const m = box.querySelector('.hr-projrin .hr-mscreen'); if (!m) return;
  const b = m.parentElement, x = +m.dataset.x || 0, y = +m.dataset.y || 0, w = +m.dataset.w, h = +m.dataset.h, k = Math.min(b.clientWidth / w, b.clientHeight / h);
  m.style.transform = `translate(${(b.clientWidth - w * k) / 2 - x * k}px, ${(b.clientHeight - h * k) / 2 - y * k}px) scale(${k})`;
}
/** A student's screen on the class screen: what the poll said (a picture or a view only when it changed; keep the one
 *  we have). */
function takeShare(x) {
  const had = share;
  share = !x ? null : x.img !== undefined || x.view !== undefined || x.waiting ? x
    : had && had.v === x.v && (had.img || had.view) ? { ...x, ...(had.img ? { img: had.img, w: had.w, h: had.h } : { view: had.view }) } : x;
  if (share && share.waiting) { delete share.img; delete share.view; }
  if (share && share.view && share.view.kind === 'tool' && !M) import('/js/manip.js').then(m => { M = m; drawn = ''; drawMain(); }).catch(() => {});
  if (share && !shareTimer) shareTimer = setTimeout(pollShare, share.every || 1200);
}
/** While a student shows their screen: their newest picture, about every 1.2 s. */
async function pollShare() {
  shareTimer = null;
  if (!share) return;
  if (!document.hidden) {
    try { const r = await api(`/api/homeroom/${encodeURIComponent(D.classId)}/share?sv=${encodeURIComponent(share.v)}`, { background: true }); takeShare(r.share); drawMain(); } catch { /* try again */ }
  }
  if (share && !shareTimer) shareTimer = setTimeout(pollShare, share.every || 1200);
}
/** The bar's small line: where they are (an activity's, the book's or the tool's title, "Their desk", "Doodle pad") and
 *  the class. */
const shareSub = x => [x.img ? x.title : x.view ? subtitle(x.view.kind, x.title) : '', D.className].filter(Boolean).join(' · ');
function shareHtml(x) {
  const sub = shareSub(x);
  const pic = x.img ? `<img class="hr-projshimg" data-v="${esc(x.v)}" src="${esc(x.img)}" alt="${esc(tj('picAlt', { name: x.name }))}" width="${x.w | 0}" height="${x.h | 0}">`
    : x.view ? viewHtml(x.view, { name: x.name, manip: M })
    : `<div class="hr-projshwait" role="status">${iconHtml('⏳', { size: 48 })}<span dir="auto">${esc(tj('waiting', { name: x.name }))}</span></div>`;
  return `<div class="hr-projfig hr-projshare"><div class="hr-projrbar">${iconHtml('📺', { size: 30 })}<span class="hr-projshname" dir="auto">${esc(tj('work', { name: x.name }))}</span>${sub ? `<small dir="auto">${esc(sub)}</small>` : ''}<span class="hr-projshlive">${esc(tj('live'))}</span></div>
    <div class="hr-projshbox${x.view && !x.img ? ` hr-projshview" data-kind="${esc(x.view.kind)}` : ''}">${pic}</div></div>`;
}
/** What fills the projector under the bar: a student's screen they share, a Figures question, the class's tool room,
 *  else the teacher's area. */
function drawMain() {
  const key = share ? `s${share.v}:${share.img ? 1 : share.view ? `v${share.view.kind === 'tool' && M ? 1 : 0}` : 0}:${share.title || ''}` : present ? `p${present.v}` : room ? `r${room.v}:${M ? 1 : 0}` : `a${areaV}`;
  if (key === drawn) return;
  // (a new picture of the same share: only the picture changes, no flicker)
  const im = share && share.img && drawn.startsWith('s') && box.querySelector('.hr-projshimg');
  if (im && box.querySelector('.hr-projshname')?.textContent === tj('work', { name: share.name }) && (box.querySelector('.hr-projrbar small')?.textContent || '') === shareSub(share)) {
    im.src = share.img; im.dataset.v = share.v; drawn = key; return;
  }
  drawn = key;
  if (share) { box.innerHTML = shareHtml(share); if (share.view) requestAnimationFrame(() => fitShare(box)); return; }
  // a teacher's own file (services/hub-files.js): its page, as big as the screen
  if (present && present.file) {
    const ic = { pdf: '📄', image: '🖼️', docx: '📝' }[present.kind] || '📄';
    box.innerHTML = `<div class="hr-projfig hr-projfile"><div class="hr-projrbar">${iconHtml(ic, { size: 30 })}<span dir="auto">${esc(present.title)}</span></div><div class="hr-projfilebox"></div></div>`;
    drawFile(box.querySelector('.hr-projfilebox'), { kind: present.kind, url: fileUrl(D.classId, present.file), page: present.page, title: present.title }).catch(() => { drawn = ''; });
  } else if (present) box.innerHTML = `<div class="hr-projfig"><div class="hr-projrbar">${iconHtml('📐', { size: 30 })}<span dir="auto">${esc(present.title)}</span></div><div class="hr-fsbody">${questionHtml(present, { big: true })}</div></div>`;
  else if (room) { box.innerHTML = roomHtml(room); requestAnimationFrame(fitRoom); }
  else { box.innerHTML = areaHtml(area, { mode: 'contain' }); requestAnimationFrame(() => fitAreas(box)); }
}
async function poll() {
  if (!document.hidden) {
    try { show(await api(`/api/homeroom/${encodeURIComponent(D.classId)}/state?v=${encodeURIComponent(v ?? '')}&sc=${encodeURIComponent(sc)}&rv=${encodeURIComponent(room ? room.v : '')}&pv=${encodeURIComponent(present ? present.v : '')}${share ? `&sv=${encodeURIComponent(share.v)}` : ''}`, { background: true })); } catch { /* try again next time */ }
  }
  setTimeout(poll, 3000);
}
if (box) {
  setInterval(showPlan, 1000);
  show(D.state);
  window.addEventListener('resize', () => { fitAreas(box); fitRoom(); fitShare(box); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) fitAreas(box); });
  setTimeout(poll, 3000);
}
