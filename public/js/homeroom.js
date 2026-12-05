// Homeroom, the teacher's board (docs/homeroom.md; server: routes/homeroom.js, services/homeroom.js). Step 1a: one big
// board with the Manipulatives live room's feel and its pieces (public/js/board-view.js: pan, zoom, Fit, the zoom pill
// and the minimap; public/js/board-ann.js: pen marks and text; the room's sticky notes and its CSS), holding:
//   - the teacher's area across the top (yellow band, everyone will see it): sticky notes, text, pen and shapes, saved
//     half a second after a change (POST /api/homeroom/<class>/area), cleaned on the server like the room's area; the
//     pen also draws anywhere else on the board (board ink, public/js/homeroom-ink.js, saved with the area);
//   - the teacher's desk, and a desk per student with their name above it and their group's color as its border;
//   - Arrange seats: Rows, Tables of 4, U-shape, Circle, then drag any desk (or move it with the arrow keys); saved per
//     class (POST .../seats);
//   - groups the teacher names, with a color each (POST .../groups).
//   - live class (step 1b): Everyone to Homeroom starts it (students get a prompt to go to their desks), then Bring
//     everyone to me (every desk shows the teacher's area) and Pause screens ("Eyes on your teacher" on every desk);
//     End class and the projector view are in the ⋯ menu (POST .../live; docs/decisions.md "Homeroom, step 1b").
//   - Students sign in (step 1c), in the ⋯ menu: the class sign-in's QR code and code (public/js/homeroom-signin-panel.js).
//   - handing out (step 2a): tap a game in the left panel, then a desk, a group or Whole class (phones and tablets), or
//     drag it there with a mouse or pen; a sheet asks for instructions, the order on the desk, how it is graded and a
//     due day (POST .../handouts). Each desk shows its handouts with progress; tap one to see it or take it off that
//     desk or every desk (POST .../handouts/<id>/remove). The desks refresh every so often while the page is open.
//   - lessons (step 2b; public/js/homeroom-lessons.js): My lessons in the panel, "+ Build a lesson", each lesson handed
//     out like a game (tap-then-tap or drag) with its own sheet (versions by group, Score by default).
//   - step 2c: team desks (Arrange seats: Make a team from the desks picked, Split team; a team desk shows its members'
//     names, is dragged like a desk, and a handout dropped on it goes to every member; POST .../teams); a comment and a
//     sticker on a finished card (the desk's sheet; POST .../handouts/<id>/feedback); "Also post to Google Classroom" in
//     the hand-out sheet when the class is linked (Whole class only, as Classroom's Assign).
//   - step 3a, live class (public/js/homeroom-live.js): each desk's status, current handout, cursor and hand; ✋ Hands
//     with the hall pass; 📊 Today; tapping a desk looks at that student's desk (Lock desk, Hide cursor, I'm coming over).
//   - the teacher's own desk (docs/decisions.md "Homeroom: the teacher's desk"): "My desk" under the teacher's area holds
//     games, lessons and tools the teacher drops or tap-places there, even with no students in the class, to try them
//     (Play / Preview) and hand them out later (Hand out picks the item, then a desk, a group or Whole class; or the card
//     is dragged there). Staged, never assigned: students never see it (POST .../staged).
//   - the day plan (public/js/homeroom-plan.js; docs/decisions.md "Homeroom: the day plan"): planned in the Oomba chat
//     only; the top bar's plan pill shows Now with a countdown and Next, +5 min and Next while it runs, Time's up in
//     yellow (it never moves on by itself), and Finish class with a short summary. End class offers Finish class while a
//     plan runs.
//   - step 3c (public/js/homeroom-helpers.js): a desk's menu (tap the student's name) with their supports, the desk's
//     small 🧩 when they have any, a handout's simpler wording (the desk's sheet), Aides and Sub link for today in the ⋯
//     menu, "While you were out" after a sub. An aide (D.role) gets the board read-only with Hands, Today, a look at a
//     desk, comments and stickers.
//   - step 4c (docs/decisions.md "Homeroom: K-2 mode, absent and at home"): today's attendance on the desks (an Absent
//     desk dimmed with "Absent today", an "At home" chip), marked from the desk's menu and Today; K-2 desks in the ⋯ menu
//     (by the class's grade, on or off; per student from the desk's menu).
//   - touch drag, the eraser, the resizable area, the whole board (docs/decisions.md "Homeroom: touch drag, eraser,
//     resizable area, the whole board"): a finger drags out of the panel (dragStart); Board tools' Eraser
//     (public/js/board-erase.js); the area's edges resize it (frameHandles, area.frame); notes, text and shapes go
//     anywhere on the board; students' lines on the room when the teacher allows it (public/js/homeroom-marks.js).
//   - onboarding, Needs a look, Oomba follow-ups (docs/decisions.md "Homeroom: onboarding, Needs a look, Oomba
//     follow-ups"): the first-run guide (public/js/homeroom-tour.js) the first time a teacher opens Homeroom, again from
//     the ⋯ menu's Show me around; Needs a look's chip and list (public/js/homeroom-live.js).
import { t, api, toast, esc, pageData, sheet, ask } from '/js/app.js';
import { iconHtml } from '/js/icons.js';
import { clamp, zoomAround, fitView, applyTransform, miniHtml, miniPoint, zoomPillHtml } from '/js/board-view.js';
import { areaEditor, MAX } from '/js/homeroom-board.js';
import { INK, inkSvg } from '/js/homeroom-ink.js';
import { GL, shapeIcon, toolStyleHtml, tb } from '/js/homeroom-board-ui.js';
import { PICKS, isLine } from '/js/board-shapes.js';
import { eraseStrokes, ERASER, ERASER_SIZES } from '/js/board-erase.js';
import { marksLayer } from '/js/homeroom-marks.js';
import { placePopover } from '/js/popover-place.js';
import { signinBox } from '/js/homeroom-signin-panel.js';
import { renderLessons, lessonMenu, openBuilder, lessonGiveSheet } from '/js/homeroom-lessons.js';
import { liveBoard } from '/js/homeroom-live.js';
import { gamePlayer } from '/js/homeroom-player.js';
import { planPill } from '/js/homeroom-plan.js';
import { dueField, wireDue, dueLabel, afterDue } from '/js/homeroom-due.js';
import { helpers as helpersOf } from '/js/homeroom-helpers.js';
import { bookPicker } from '/js/homeroom-reading.js';
import { wireCatalog, catalogSheet, noteRecent } from '/js/homeroom-catalog.js';
import { liveHost, liveHref, ROOM_ONLY } from '/js/homeroom-livegame.js';
import { multiSelect } from '/js/homeroom-multi.js';
import { tour } from '/js/homeroom-tour.js';
import { hubLayout, fitDock, SVG } from '/js/homeroom-hub.js';
import { assignedDrawer } from '/js/homeroom-assigned.js';
import { teacherArea } from '/js/hub-area.js';
import { classRoom } from '/js/homeroom-classroom.js';
import { figuresOnScreen } from '/js/homeroom-figscreen.js';
import { hubFiles, fileWindow } from '/js/homeroom-files.js';
import { boardFiles } from '/js/homeroom-boardfiles.js';
import { wireQuietGames } from '/js/quiet-games.js';
import { hubUse } from '/js/homeroom-use.js';
import { usedMade } from '/js/oomba-made.js';
import { AREA, BOARD, DESK, TEAM_DESK, TEAM_MAX, PRESETS, GROUP_COLORS, GROUPS_MAX, GROUP_NAME_MAX, FRAME, layout, clampSeat, boardSize, frameOf, cleanFrame, tdeskOf, seatsTop } from '/js/homeroom-seats.js';

const D = pageData();
// An aide (step 3c; docs/decisions.md "Homeroom: supports, aides and sub links"): the same board to watch and help, with
// nothing that changes the class (no hand-out panel, Arrange seats, board tools, My desk, removing handouts, live class's
// buttons, End class); the server refuses those to an aide anyway.
const AIDE = D.role === 'aide';
const Z_MIN = 0.12, Z_MAX = 2.5, Z_FIT = 0.05;
const MODES = ['note', 'text', 'pen', 'erase', 'shape'];
const btn = (cls, attrs, label) => `<button type="button" class="${cls}" ${attrs}>${label}</button>`;
const phone = () => window.matchMedia('(max-width: 819px)').matches;
const tm = (k, v) => t(`js.manip-room.${k}`, v);
const th = (k, v) => t(`js.homeroom.${k}`, v);
const tw = (k, v) => t(`js.homeroom-watch.${k}`, v);
const tu = (k, v) => t(`js.homeroom.hub.${k}`, v);
const tlv = (k, v) => t(`js.homeroom-live.${k}`, v);
const tpl = (k, v) => t(`js.homeroom-plan.${k}`, v);
const newId = () => Math.random().toString(36).slice(2, 10);

const room = D.room || {};
const H = {
  students: room.students || [], seats: room.seats || {}, preset: room.preset || 'rows', groups: room.groups || [], members: room.members || {},
  ann: { notes: [], texts: [], strokes: [], ...((room.area || {}).__ann || {}) }, shapes: Array.isArray((room.area || {}).shapes) ? room.area.shapes : [],
  ink: Array.isArray((room.area || {}).ink) ? room.area.ink : [],
  // the teacher's area as the teacher sized it ({ x, y, w, h } board pixels; AREA for a board never resized)
  frame: frameOf(room.area || {}),
  view: { x: 0, y: 0, z: 0.5 }, mode: 'move', hist: [], redo: [], sels: [], edit: false, gesture: null, pointers: new Map(),
  justPanned: false, menuOpen: false, seatsOpen: false, dockFold: 0, deskSel: null, live: D.live || null, liveBusy: false,
  ho: { handouts: [], desks: {}, tools: [], room: null, att: {}, asks: [], ...(D.handouts || {}) }, pick: null, drag: null, giving: false, lessons: Array.isArray(D.lessons) ? D.lessons : [],
  teams: Array.isArray(room.teams) ? room.teams : [], teamPick: null, staged: Array.isArray(D.staged) ? D.staged : [], away: false,
  // step 4c: the class's K-2 setting ({ mode, auto, on }) and each student's own ({ id: 'on' | 'off' })
  k2: D.k2 || { mode: '', auto: false, on: false }, k2Students: D.k2Students || {},
  // the parents' view (step 4d): on unless the class's teachers turned it off
  parents: D.parents !== false,
};
const $ = id => document.getElementById(id);
const board = $('hr-board'), worldEl = $('hr-world');
// One page with Classroom and Dashboard (public/js/class-views.js): the top bar is shared, and Homeroom's buttons are in
// its Homeroom group; while another view is on screen this one is hidden (H.away): it asks for nothing, and keys go to
// the view on screen.
const barActs = () => document.querySelector('[data-cv-acts="homeroom"]');
const viewEl = board ? board.closest('.cv-view') : null;

// ---------------------------------------------------------------- groups and names
const groupOf = sid => H.groups.find(g => g.id === H.members[sid]) || null;
const groupName = g => (g.name || (g.key ? th(`groups.${g.key}`) : '')) || th('groups.unnamed');
const count = g => H.students.filter(s => H.members[s.id] === g.id).length;
function renderChips() {
  $('hr-groupchips').innerHTML = `${btn('hr-gchip whole', 'data-hrto="all"', esc(th('wholeClass', { count: H.students.length })))}${H.groups.map(g => btn('hr-gchip', `data-hrto="group:${esc(g.id)}" style="--gc:${esc(g.color)}"`, `<span class="rm-dot" style="--c:${esc(g.color)}"></span>${esc(groupName(g))} · ${count(g)}`)).join('')}
    ${btn('hr-gedit', 'data-hr="groups"', `${iconHtml('🏷️', { size: 16 })} ${esc(th('editGroups'))}`)}`;
}

// ---------------------------------------------------------------- team desks (step 2c)
const teamOf = sid => H.teams.find(x => x.members.includes(sid)) || null;
const teamById = id => H.teams.find(x => x.id === id) || null;
const soloStudents = () => H.students.filter(s => !teamOf(s.id));
const nameOfId = sid => (H.students.find(s => s.id === sid) || {}).name || '';
const teamNames = tm => tm.members.map(nameOfId).filter(Boolean).join(', ');

// ---------------------------------------------------------------- the board
/** The board: its desks and the teacher's area, grown to hold everything drawn or put on it with room to spare, so a
 *  pen line, a shape or a note goes anywhere and never meets a wall (up to BOARD.maxW x BOARD.maxH, as the server keeps). */
const GROW = 400;
function world() {
  const w = boardSize(H.seats, H.teams, H.frame); let x = 0, y = 0;
  for (const p of boardStuff()) { if (p.x > x) x = p.x; if (p.y > y) y = p.y; }
  return { w: Math.min(BOARD.maxW, Math.max(w.w, Math.ceil(x + GROW))), h: Math.min(BOARD.maxH, Math.max(w.h, Math.ceil(y + GROW))) };
}
/** The board's size follows what is on it (world()): the page, the pen lines' layer and the minimap. */
function sizeWorld() {
  const w = world(); worldEl.style.width = `${w.w}px`; worldEl.style.height = `${w.h}px`;
  const el = $('hr-ink'); if (el && +el.getAttribute('width') !== w.w || el && +el.getAttribute('height') !== w.h) { el.setAttribute('width', w.w); el.setAttribute('height', w.h); el.setAttribute('viewBox', `0 0 ${w.w} ${w.h}`); }
  return w;
}
const tdesk = () => tdeskOf(H.frame);
/** The Teacher Area (public/js/hub-area.js; docs/decisions.md "Hub: the Teacher Area (4 Dec 2026)"): with Hub windows
 *  on, a panel over the board holds the cards, My desk's items are its Ready cards, and the desk is not drawn (its place
 *  stays, so no seat moves). */
const AREA_ON = !!D.hubWindows;
let TA = null;
function areaInner() { return `<div class="rm-in hr-areain">${ed.html()}</div>`; }
/** The board's handouts view as the server sent it (services/homeroom-handouts.js boardView), every part kept. */
const hoOf = r => ({ handouts: r.handouts || [], desks: r.desks || {}, tools: r.tools || [], room: r.room || null, att: r.att || {}, present: r.present || {}, asks: r.asks || [] });
const handout = id => H.ho.handouts.find(h => h.id === id) || null;
const cardsOf = sid => (H.ho.desks[sid] || []).filter(x => handout(x.id));
/** Manipulatives tools on this desk (services/homeroom-tools.js boardList: ids null is the whole class): open practice,
 *  shown after the handouts with Remove from this desk and from every desk in the desk's sheet. */
const toolsOf = sid => (H.ho.tools || []).filter(x => !x.ids || x.ids.includes(sid));
const toolById = id => (H.ho.tools || []).find(x => x.id === id) || null;
function toolRow(x, sid) {
  const inner = `<span class="hr-cico" aria-hidden="true">${iconHtml(x.icon, { size: 14 })}</span><span class="hr-ct" dir="auto">${esc(x.title)}</span><span class="hr-cchip">${esc(th('ho.toolChip'))}</span><span class="sr-only">, ${esc(th('ho.toolState'))}</span>`;
  return H.seatsOpen ? `<span class="hr-card hr-toolcard">${inner}</span>` : btn('hr-card hr-toolcard', `data-hrho="${esc(x.id)}" data-sid="${esc(sid)}"`, inner);
}
/** A handout on a desk: its icon and name, a bar (or ✓ when done, 🔒 while it waits for the ones before it). */
/** A Reading handout's step for a student (step 4b): "Reading p. 12", "Quiz", "Notes", "Done" (or "Picking a book"). */
const rdStep = rd => (!rd ? '' : rd.step === 'read' ? (rd.page ? th('rd.readingPage', { page: rd.page }) : th('rd.notStarted')) : th(`rd.${rd.step}`));
function cardRow(x, sid) {
  const h = handout(x.id), state = x.done ? th('ho.done') : x.locked ? th('ho.later') : x.pct ? th('ho.pct', { pct: x.pct }) : th('ho.notStarted');
  // A Reading handout (step 4b): the book's cover and title, and the routine's step instead of a bar.
  if (x.rd) {
    const bk = x.rd.book, step = x.done ? th('ho.done') : x.locked ? th('ho.later') : rdStep(x.rd);
    const inner = `${bk ? `<img class="hr-ccover" src="${esc(bk.cover)}" alt="" width="22" height="18" loading="lazy">` : `<span class="hr-cico" aria-hidden="true">${iconHtml('📖', { size: 14 })}</span>`}<span class="hr-ct" dir="auto">${esc(bk ? bk.title : h.title)}</span>
      ${x.done ? `<span class="hr-cdone" aria-hidden="true">✓</span>` : `<span class="hr-cstep${x.rd.step === 'quiz' || x.rd.step === 'notes' ? ' on' : ''}">${esc(step)}</span>`}<span class="sr-only">, ${esc(step)}</span>`;
    return H.seatsOpen ? `<span class="hr-card hr-rdc${x.done ? ' done' : ''}">${inner}</span>` : btn(`hr-card hr-rdc${x.done ? ' done' : ''}`, `data-hrho="${esc(x.id)}" data-sid="${esc(sid)}"`, inner);
  }
  const inner = `<span class="hr-cico" aria-hidden="true">${iconHtml(h.icon, { size: 14 })}</span><span class="hr-ct" dir="auto">${esc(h.title)}</span>
    ${x.done ? `<span class="hr-cdone" aria-hidden="true">✓</span>${x.fb && x.fb.src ? `<img class="hr-cfb" src="${esc(x.fb.src)}" alt="" width="18" height="18">` : x.fb && x.fb.comment ? `<span class="hr-cfbc" aria-hidden="true">${iconHtml('💬', { size: 12 })}</span>` : ''}` : x.locked ? `<span class="hr-clock" aria-hidden="true">${iconHtml('🔒', { size: 12 })}</span>` : `<span class="hr-cbar" aria-hidden="true"><i style="width:${x.pct}%"></i></span>`}<span class="sr-only">, ${esc(state)}</span>`;
  return H.seatsOpen ? `<span class="hr-card${x.done ? ' done' : ''}">${inner}</span>` : btn(`hr-card${x.done ? ' done' : ''}`, `data-hrho="${esc(x.id)}" data-sid="${esc(sid)}"`, inner);
}
/** Today's attendance mark of a student ('absent' | 'home' | ''), from the board's handouts view (step 4c). */
const attOf = sid => ((H.ho && H.ho.att) || {})[sid] || '';
/** Today's mark as the attendance controls show it: 'absent' | 'home' | 'present' (Here, in the room) | '' (none). */
const markOf = sid => attOf(sid) || (((H.ho && H.ho.present) || {})[sid] ? 'present' : '');
const attChip = sid => { const a = attOf(sid); return a ? `<span class="hr-attchip ${a}">${iconHtml(a === 'absent' ? '📅' : '🏠', { size: 14 })} ${esc(th(`att.${a}`))}</span>` : ''; };
/** A desk's cards in the order its tile shows them (QA round 2, N2): a tool first (it is on the tile above, never under
 *  "+N more"), then what is not done yet, the newest handed out first, then what is done. */
function deskFirst(list) {
  const at = x => (handout(x.id) || {}).at || 0;
  return [...list.filter(x => !x.done).sort((a, b) => at(b) - at(a)), ...list.filter(x => x.done)];
}
function deskInner(s) {
  const g = groupOf(s.id), c = g ? g.color : '', rows = [...toolsOf(s.id).map(x => ['t', x]), ...deskFirst(cardsOf(s.id)).map(x => ['h', x])], cards = rows, many = cards.length > 3, shown = many ? cards.slice(0, 2) : cards;
  // (the name opens the desk's menu, step 3c: supports, handouts, a look; a plain name while seats are arranged)
  const nm = `<span class="rm-dot"${c ? ` style="--c:${esc(c)}"` : ''}></span><bdi>${esc(s.name)}</bdi>${HLP ? HLP.supIcon(s.id) : ''}`;
  return `${H.seatsOpen ? `<span class="hr-name">${nm}</span>` : btn('hr-name hr-namebtn', `data-hrdmenu="${esc(s.id)}" aria-label="${esc(th('helpers.deskMenu', { name: s.name }))}" aria-haspopup="dialog"`, nm)}${attChip(s.id)}
    ${cards.length ? `<div class="hr-cards">${shown.map(([k, x]) => (k === 't' ? toolRow(x, s.id) : cardRow(x, s.id))).join('')}${many ? (H.seatsOpen ? `<span class="hr-more">${esc(th('ho.more', { count: cards.length - 2 }))}</span>` : btn('hr-more', `data-hrdesk="${esc(s.id)}"`, esc(th('ho.more', { count: cards.length - 2 })))) : ''}</div>`
      : `<span class="hr-empty">${esc(th('emptyDesk'))}</span>${g ? `<span class="hr-gtag">${esc(groupName(g))}</span>` : ''}`}`;
}
function deskHtml(s) {
  const p = H.seats[s.id] || { x: 0, y: 0 }, g = groupOf(s.id), c = g ? g.color : '', picked = H.teamPick && H.teamPick.includes(s.id);
  return `<div class="hr-desk${H.deskSel === s.id ? ' sel' : ''}${picked ? ' picked' : ''}${attOf(s.id) ? ` hr-att-${attOf(s.id)}` : ''}" data-sid="${esc(s.id)}" role="group" aria-label="${esc(th('deskOf', { name: s.name }))}"${H.seatsOpen ? ' tabindex="0"' : ''}${H.teamPick ? ` aria-pressed="${!!picked}"` : ''}
    style="left:${p.x}px;top:${p.y}px;width:${DESK.w}px;height:${DESK.h}px${c ? `;--gc:${esc(c)}` : ''}">${deskInner(s)}</div>`;
}
/** A team desk's handouts: each handout any member has, with how many of them are done (✓ when all are). */
function teamCards(tm) {
  const by = new Map();
  for (const sid of tm.members) for (const x of cardsOf(sid)) { const e = by.get(x.id) || { id: x.id, n: 0, done: 0 }; e.n++; if (x.done) e.done++; by.set(x.id, e); }
  return [...by.values()];
}
function teamInner(tm) {
  const cards = teamCards(tm), many = cards.length > 3, shown = many ? cards.slice(0, 2) : cards;
  const names = tm.members.map(sid => { const g = groupOf(sid), sup = HLP ? HLP.supIcon(sid) : ''; return H.seatsOpen || H.teamPick ? `<span class="hr-tname"><span class="rm-dot"${g ? ` style="--c:${esc(g.color)}"` : ''}></span><bdi>${esc(nameOfId(sid))}</bdi>${sup}</span>`
    : btn(`hr-tname${attOf(sid) ? ` hr-att-${attOf(sid)}` : ''}`, `data-hrdesk="${esc(sid)}" aria-label="${esc(th('deskOf', { name: nameOfId(sid) }))}${attOf(sid) ? `, ${esc(th(`att.${attOf(sid)}`))}` : ''}"`, `<span class="rm-dot"${g ? ` style="--c:${esc(g.color)}"` : ''}></span><bdi>${esc(nameOfId(sid))}</bdi>${sup}${attOf(sid) ? iconHtml(attOf(sid) === 'absent' ? '📅' : '🏠', { size: 12 }) : ''}`); }).join('');
  const row = e => { const h = handout(e.id); if (!h) return ''; const all = e.done >= e.n;
    const inner = `<span class="hr-cico" aria-hidden="true">${iconHtml(h.icon, { size: 14 })}</span><span class="hr-ct" dir="auto">${esc(h.title)}</span><span class="hr-tcount${all ? ' all' : ''}">${all ? '✓' : esc(th('team.doneOf', { done: e.done, n: e.n }))}</span>`;
    return H.seatsOpen ? `<span class="hr-card${all ? ' done' : ''}">${inner}</span>` : btn(`hr-card${all ? ' done' : ''}`, `data-hrteam="${esc(tm.id)}"`, inner); };
  return `<span class="hr-name hr-teamcap">${iconHtml('🤝', { size: 16 })} <span>${esc(th('team.label'))}</span></span><div class="hr-tnames">${names}</div>
    ${cards.length ? `<div class="hr-cards">${shown.map(row).join('')}${many ? `<span class="hr-more">${esc(th('ho.more', { count: cards.length - 2 }))}</span>` : ''}</div>` : ''}
    ${H.seatsOpen && !H.teamPick ? btn('btn btn-sm hr-split', `data-hrsplit="${esc(tm.id)}"`, `${iconHtml('✂️', { size: 14 })} ${esc(th('team.split'))}`) : ''}`;
}
function teamHtml(tm) {
  return `<div class="hr-desk hr-team${H.deskSel === `team:${tm.id}` ? ' sel' : ''}" data-team="${esc(tm.id)}" role="group" aria-label="${esc(th('team.deskOf', { names: teamNames(tm) }))}"${H.seatsOpen ? ' tabindex="0"' : ''}
    style="left:${tm.x}px;top:${tm.y}px;width:${TEAM_DESK.w}px;min-height:${TEAM_DESK.h}px">${teamInner(tm)}</div>`;
}
// ---------------------------------------------------------------- the teacher's own desk (staged items)
const STAGED_SHOWN = 3;
const stagedById = id => H.staged.find(x => x.id === id) || null;
/** A My desk item that is a Figures page (a worksheet, or Figures itself): it opens in a Hub window (routes/figures.js ?in=hr). */
const opensFigures = x => !!x && !!x.href && (x.kind === 'sheet' || x.ref === 'figures') && /^\/figures(\/|$)/.test(x.href);
/** My desk: a card per staged game, lesson or tool (tap: Play / Preview, Hand out, Take off my desk; drag: hand out). */
function tdeskInner() {
  const list = H.staged, many = list.length > STAGED_SHOWN + 1, shown = many ? list.slice(0, STAGED_SHOWN) : list;
  const card = x => btn(`hr-scard${x.tool ? ' tool' : ''}`, `data-hrstaged="${esc(x.id)}" aria-label="${esc(th('my.cardLabel', { title: x.title }))}"`,
    `<span class="hr-cico" aria-hidden="true">${iconHtml(x.icon, { size: 20 })}</span><span class="hr-ct" dir="auto">${esc(x.title)}</span>`);
  return `<span class="hr-tdeskcap">${iconHtml('🧑‍🏫', { size: 22 })} <b>${esc(th('my.title'))}</b><span class="hr-tdesknote">${esc(th('my.note'))}</span></span>
    ${list.length ? `<div class="hr-scards">${shown.map(card).join('')}${many ? btn('hr-scard hr-smore', 'data-hrstagedall', esc(th('ho.more', { count: list.length - STAGED_SHOWN }))) : ''}</div>`
      : `<span class="hr-tdeskempty">${esc(th('my.empty'))}</span>`}`;
}
function renderTdesk() { const el = $('hr-tdesk'); if (el) el.innerHTML = tdeskInner(); renderGivebar(); if (TA) TA.render(); }
async function stagedApi(bodyIn) {
  try {
    const r = await api(api2('staged'), { method: 'POST', body: bodyIn });
    H.staged = r.staged || []; renderTdesk(); toast(r.toast);
    return r;
  } catch (e) { toast(e.message, { bad: true }); return null; }
}
/** Put the picked game, lesson or tool on My desk (tap-then-tap or a drop on it). */
async function stagePick(p) {
  if (!p) return;
  setPick(null);
  const r = await stagedApi({ action: 'add', pick: p.id });
  if (r && r.id) worldEl.querySelector(`[data-hrstaged="${CSS.escape(r.id)}"]`)?.focus({ preventScroll: true });
}
const pickOfStaged = x => ({ id: x.pick, icon: x.icon, title: x.title, staged: x.id });
/** A card on My desk: Play / Preview (the game, the lesson's own question set, the tool), Hand out, Take off my desk. */
function stagedMenu(id) {
  const x = stagedById(id); if (!x) return;
  const play = x.href ? `<a class="btn btn-primary hr-chunk" data-sm="play" href="${esc(x.href)}">${iconHtml(x.tool ? '🧰' : x.lesson ? '👀' : '▶️', { size: 18 })} ${esc(th(x.tool ? 'my.open' : x.lesson ? 'my.preview' : 'my.play'))}</a>` : '';
  const sh = sheet({ title: `${x.icon} ${x.title}`, content: `<div class="hr-smenu"><p class="small muted">${esc(th(x.manip ? 'my.manipLead' : x.tool ? 'my.toolLead' : x.lesson ? 'my.lessonLead' : 'my.lead'))}</p>
    <div class="hr-smenuacts">${play}
      ${x.tool && !x.manip ? '' : btn('btn hr-chunk', 'data-sm="give"', `${iconHtml('🎒', { size: 18 })} ${esc(th('my.handOut'))}`)}
      ${btn('btn hr-chunk', 'data-sm="off"', `${iconHtml('↩️', { size: 18 })} ${esc(th('my.takeOff'))}`)}</div></div>` });
  sh.el.querySelector('.hr-smenu').addEventListener('click', async e => {
    const b = e.target.closest('[data-sm]'); if (!b) return;
    // Play / Preview opens the game over the board (public/js/homeroom-player.js); a tool, or a click for a new tab,
    // opens its page as the link it is.
    if (b.dataset.sm === 'play') { if ((x.tool && !x.manip) || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); sh.close(); PL.open(x.id); return; }
    if (b.dataset.sm === 'give') { sh.close(); if (H.seatsOpen) openSeats(false); setPick(pickOfStaged(x)); return; }
    if (b.dataset.sm === 'off') { sh.close(); stagedApi({ action: 'remove', id: x.id }); }
  });
}
/** Everything on My desk, when there is more than the desk shows. */
function stagedList() {
  const sh = sheet({ title: `🧑‍🏫 ${th('my.title')}`, content: `<ul class="plain hr-slist">${H.staged.map(x => `<li>${btn('btn hr-chunk hr-sitem', `data-sl="${esc(x.id)}"`, `${iconHtml(x.icon, { size: 18 })} <span dir="auto">${esc(x.title)}</span>`)}</li>`).join('')}</ul>` });
  sh.el.addEventListener('click', e => { const b = e.target.closest('[data-sl]'); if (b) { sh.close(); stagedMenu(b.dataset.sl); } });
}

/** Only the desks again (fresh progress, a new handout), leaving the teacher's area and its edits alone. */
function renderDesks() {
  for (const s of soloStudents()) {
    const el = worldEl.querySelector(`.hr-desk[data-sid="${CSS.escape(s.id)}"]`); if (!el) continue;
    el.innerHTML = deskInner(s);
    for (const a of ['absent', 'home']) el.classList.toggle(`hr-att-${a}`, attOf(s.id) === a);
  }
  for (const tm of H.teams) { const el = worldEl.querySelector(`.hr-team[data-team="${CSS.escape(tm.id)}"]`); if (el) el.innerHTML = teamInner(tm); }
  if (AS) AS.render();   // the Assigned drawer and its count follow the board's handouts
  if (TA) TA.render();   // and the Teacher Area's cards
  if (CR) CR.sync();   // the class's tool room on the board follows them too (homeroom-classroom.js)
  LV.paint();
  if (LGH) LGH.paint();
}
function renderWorld() {
  ed.clear();   // a fresh board: nothing selected or being typed in
  const w = world(), f = H.frame, td = tdesk();
  worldEl.style.width = `${w.w}px`; worldEl.style.height = `${w.h}px`;
  // The teacher's area at the size the teacher gave it, its objects in the default area's units from AREA's top left
  // (homeroom-seats.js frameOf): they may sit anywhere on the board, inside it or around the desks. The teacher pulls
  // its edges and corners to resize it (frameHandles).
  worldEl.innerHTML = `<section class="rm-area teach${AIDE ? '' : ' editable'} hr-area${H.mode !== 'move' && MODES.includes(H.mode) ? ' drawing' : ''}" data-key="t" style="left:${f.x}px;top:${f.y}px;width:${f.w}px;height:${f.h}px" aria-label="${esc(tm('teacherArea'))}">
      <header class="rm-label">✦ ${AREA_ON ? esc(th('area.title')) : `${esc(tm('teacherArea'))} · ${esc(tm('teacherAreaNote'))}`}</header><div class="hr-areabody" style="left:${AREA.x - f.x}px;top:${AREA.y - f.y}px;width:${AREA.w}px;height:${AREA.h}px">${areaInner()}</div>${frameHandles()}</section>
    <div class="hr-tdesk" id="hr-tdesk"${AIDE || AREA_ON ? ' hidden' : ''} role="group" aria-label="${esc(th('my.label'))}" style="left:${td.x}px;top:${td.y}px;width:${td.w}px;height:${td.h}px">${tdeskInner()}</div>
    ${soloStudents().map(deskHtml).join('')}${H.teams.map(teamHtml).join('')}
    ${H.students.length ? '' : AIDE ? `<p class="hr-nostudents" style="left:${f.x}px;top:${td.y + td.h + 46}px;width:${f.w}px">${esc(th('noStudents'))}</p>` : `<p class="hr-nostudents" style="left:${f.x}px;top:${td.y + td.h + 46}px;width:${f.w}px">${esc(th('noStudents'))} <a href="/class/${esc(D.classId)}?tab=students">${esc(th('addStudents'))}</a></p>`}
    <svg class="hr-ink" id="hr-ink" aria-hidden="true" focusable="false"></svg><svg class="hr-ink hr-smarks" id="hr-smarks" aria-hidden="true" focusable="false"></svg>`;
  board.classList.toggle('hr-seating', H.seatsOpen);
  if (TA) TA.mount();   // (the Teacher Area's cards live in the band: drawn again with it)
  renderInk();
  applyView();
  LV.paint();
}
/** The area's resize handles (the teacher's, never an aide's): its right and left edges, its bottom and the bottom
 *  corners (its top stays put). */
function frameHandles() {
  if (AIDE) return '';
  return ['e', 'w', 's', 'se', 'sw'].map(h => `<span class="hr-fh hr-fh-${h}" data-hrframe="${h}" role="presentation" title="${esc(th('frame.resize'))}"></span>`).join('');
}
/** The area's place and size after its edges moved: the area, its objects' layer, My desk and the empty-room note. */
function placeFrame() {
  const f = H.frame, td = tdesk(), sec = worldEl.querySelector('.hr-area'), body = sec && sec.querySelector('.hr-areabody'), my = $('hr-tdesk');
  if (sec) Object.assign(sec.style, { left: `${f.x}px`, top: `${f.y}px`, width: `${f.w}px`, height: `${f.h}px` });
  if (body) Object.assign(body.style, { left: `${AREA.x - f.x}px`, top: `${AREA.y - f.y}px` });
  if (my) Object.assign(my.style, { left: `${td.x}px`, top: `${td.y}px` });
  const ns = worldEl.querySelector('.hr-nostudents'); if (ns) Object.assign(ns.style, { left: `${f.x}px`, top: `${td.y + td.h + 46}px`, width: `${f.w}px` });
  sizeWorld();
  ed.renderSel(); renderMini();
}
function renderArea() {
  const el = worldEl.querySelector('.hr-areabody'); if (!el) return;
  el.innerHTML = areaInner(); ed.renderSel(); renderInk();
}
/** The pen lines drawn elsewhere on the board (public/js/homeroom-ink.js), over the desks, in board pixels. */
function renderInk() {
  const el = $('hr-ink'); if (!el) return;
  sizeWorld();
  el.innerHTML = inkSvg(H.ink);
  MK.render();
}

// ---------------------------------------------------------------- the view
function size() { return { w: board.clientWidth || 800, h: board.clientHeight || 600 }; }
const toWorld = (cx, cy) => { const r = board.getBoundingClientRect(); return { x: (cx - r.left - H.view.x) / H.view.z, y: (cy - r.top - H.view.y) / H.view.z }; };
function applyView() {
  applyTransform(worldEl, H.view); ed.place();
  if (BF) BF.zoomed();
  for (const p of document.querySelectorAll('#hr-zoom .rm-pct')) p.textContent = `${Math.round(H.view.z * 100)}%`;
  renderMini();
}
function zoomAt(f, sx, sy) { H.view = zoomAround(H.view, f, sx, sy, Math.min(Z_MIN, H.view.z), Z_MAX); applyView(); }
function zoomMid(f) { const s = size(); zoomAt(f, s.w / 2, s.h / 2); }
/** The free part of the board's box: right of the teacher's desk panel (under it on a phone), under the seat bar. */
function freeBox() {
  // (the drawers sit beside the board, not over it; the dock floats along its foot)
  // (and the minimap, above the dock at the bottom right, never over a desk at the fit)
  const mini = $('hr-mini'), mh = mini && mini.offsetHeight ? mini.offsetHeight + 8 : 0;
  const s = size(), left = 12, top = 12, bottom = 96 + mh;
  return { left, top, w: Math.max(100, s.w - left - 16), h: Math.max(100, s.h - top - bottom) };
}
function fit() {
  const seats = [...soloStudents().map(s => ({ ...(H.seats[s.id] || { x: 0, y: 0 }), ...DESK })), ...H.teams.map(tm => ({ x: tm.x, y: tm.y, ...TEAM_DESK }))];
  // (and whatever the teacher put outside the area: notes, text, shapes, pen lines)
  const ob = boardStuff(), f = H.frame, td = tdesk(), w = world(), xs = [f.x, ...seats.map(p => p.x), ...ob.map(p => p.x)], ys = [...seats.map(p => p.y + p.h), ...ob.map(p => p.y)];
  const x0 = Math.max(0, Math.min(...xs) - 20), x1 = Math.max(f.x + f.w, ...seats.map(p => p.x + p.w), ...ob.map(p => p.x)) + 20;
  const rect = { x: x0, y: 0, w: Math.min(w.w, x1) - x0, h: Math.max(td.y + td.h + (H.students.length ? 12 : 90), ...ys) + 40 };
  H.view = fitView(rect, freeBox(), { pad: 12, zMin: Z_FIT, zMax: 1 });
  applyView();
}
/** The corners of what is drawn on the board outside the area, in board pixels (fit() shows them too). */
function boardStuff() {
  const out = [], P = (x, y) => out.push({ x: AREA.x + x * AREA.w, y: AREA.y + y * AREA.h });
  for (const n of [...H.ann.notes, ...H.ann.texts]) { P(+n.x || 0, +n.y || 0); P((+n.x || 0) + (+n.w || 200) / AREA.w, (+n.y || 0) + (+n.h || 60) / AREA.h); }
  for (const o of H.shapes) { P(o.x, o.y); P(o.x2, o.y2); }
  for (const o of H.ann.strokes) for (const p of o.pts) P(p.x, p.y);
  for (const k of H.ink) for (const p of k.pts) out.push(p);
  return out;
}
function renderMini() {
  const el = $('hr-mini'); if (!el) return;
  if (phone()) { el.innerHTML = ''; return; }
  const items = [{ rect: H.frame, cls: 't', c: '#FFD23F' }, { rect: tdesk(), cls: '', c: '#141414' },
    ...soloStudents().map(s => ({ rect: { ...(H.seats[s.id] || { x: 0, y: 0 }), ...DESK }, cls: '', c: (groupOf(s.id) || { color: '#B9B3A0' }).color })),
    ...H.teams.map(tm => ({ rect: { x: tm.x, y: tm.y, ...TEAM_DESK }, cls: '', c: '#B9B3A0' }))];
  el.innerHTML = miniHtml({ world: world(), items, view: H.view, size: size(), width: 150, label: tm('map') });
}
function renderZoom() {
  $('hr-zoom').innerHTML = zoomPillHtml({ z: H.view.z, attr: 'data-hr', labels: { zoom: tm('zoom'), zoomOut: tm('zoomOut'), zoomIn: tm('zoomIn'), fit: tm('fit') } });
}

// ---------------------------------------------------------------- the board tools (the teacher's area)
function renderTools() {
  const tool = (mode, icon, label, extra = '') => btn(`mp-tbtn hr-tool${H.mode === mode ? ' on' : ''}`, `data-hrmode="${mode}" aria-pressed="${H.mode === mode}"${extra}`, `${icon}<span> ${esc(label)}</span>`);
  const pick = PICKS.find(p => p.id === H.shapePick) || PICKS[0], shapeOpen = !!(H.pop && H.pop.kind === 'shapes');
  const act = (k, glyph, label, dis) => btn('mp-tbtn hr-tool', `data-hr="${k}" aria-label="${esc(label)}" title="${esc(label)}"${dis ? ' disabled' : ''}`, `${glyph}<span> ${esc(label)}</span>`);
  const style = H.mode === 'pen' ? toolStyleHtml('pen', H.style.pen, H.pop && H.pop.for === 'pen' ? H.pop.kind : null)
    : H.mode === 'erase' ? eraserSizes()
    : H.mode === 'shape' ? toolStyleHtml('shape', { ...(isLine(pick.k) ? H.style.line : H.style.shape), closed: !isLine(pick.k) }, H.pop && H.pop.for === 'shape' ? H.pop.kind : null) : '';
  // On a phone the pen's (or a shape's) style, undo, redo and Clear the pen are their own bar (one row: across the top of the board on a phone)
  // (#hr-penbar: icons, 40px targets), not more buttons at the end of the sideways strip.
  // (and wherever the drawer floats over the board: it steps aside while the tool is on)
  const bar = !!style && (phone() || !!(HUB && HUB.overlay()));
  // (the Board tools drawer's, docs/decisions.md "Hub: Board tools on the rail, Supports in Today"; an aide has none)
  const tl = $('hr-tools');
  if (tl) tl.innerHTML = `<div class="hr-toolgrid">${tool('move', iconHtml('👆', { size: 18 }), th('select'))}${tool('note', iconHtml('🗒️', { size: 18 }), tm('note'))}${tool('text', '<b class="mp-tglyph">T</b>', tm('text'))}${tool('pen', iconHtml('✎', { size: 18 }), tm('pen'))}${tool('erase', GL.eraser, th('erase.tool'))}
      ${tool('shape', shapeIcon(pick.id, 20), tb('shapes'), ` aria-haspopup="true" aria-expanded="${shapeOpen}" title="${esc(tb('shapes'))}"`)}
      ${act('undo', GL.undo, tm('undo'), !H.hist.length)}${act('redo', GL.redo, tb('redo'), !H.redo.length)}${act('paste', GL.paste, tb('paste'), false)}</div>
    ${style && !bar ? `<div class="row rm-pens hr-toolrow">${style}${H.mode === 'pen' || H.mode === 'erase' ? btn('chip', 'data-hr="clearpen"', esc(tm('clearPen'))) : ''}</div>` : ''}
    <p class="hr-toolhint small">${esc(H.mode === 'move' ? tb('hintSelect') : H.mode === 'pen' ? th('hintDraw') : H.mode === 'erase' ? th('erase.hint') : H.mode === 'shape' ? tb('hintShape') : th('hintPlace'))}</p>`;
  let pb = $('hr-penbar');
  // (narrow: the tool's bar takes the dock's place at the foot of the board while the tool is on; Select ends it)
  $('homeroom')?.classList.toggle('hr-toolon', bar);
  if (!bar) { if (pb) { pb.hidden = true; pb.innerHTML = ''; } return; }
  if (!pb) { pb = document.createElement('div'); pb.id = 'hr-penbar'; pb.className = 'rm-float hr-penbar'; pb.setAttribute('role', 'toolbar'); board.after(pb); }
  pb.setAttribute('aria-label', H.mode === 'pen' ? tm('pen') : H.mode === 'erase' ? th('erase.tool') : tb('shapes'));
  const icon = (k, glyph, label, dis) => btn('hr-pbb', `data-hr="${k}" aria-label="${esc(label)}" title="${esc(label)}"${dis ? ' disabled' : ''}`, glyph);
  // (Select first: the tool goes off from here, the drawer stays shut)
  pb.innerHTML = `${btn('hr-pbb', `data-hrmode="move" aria-label="${esc(th('select'))}" title="${esc(th('select'))}"`, iconHtml('👆', { size: 20 }))}${style}${icon('undo', GL.undo, tm('undo'), !H.hist.length)}${icon('redo', GL.redo, tb('redo'), !H.redo.length)}${H.mode === 'pen' || H.mode === 'erase' ? icon('clearpen', GL.clear, tm('clearPen'), !H.ann.strokes.length && !H.ink.length) : ''}`;
  pb.hidden = false;
}
function setMode(m, { on = false } = {}) {
  H.mode = on ? m : H.mode === m ? 'move' : m;
  ed.clear(); if (H.pop && H.pop.for !== 'sel' && !(on && m === 'shape')) ed.closePop();
  board.classList.toggle('inking', H.mode !== 'move'); board.classList.toggle('hr-penon', H.mode === 'pen'); board.classList.toggle('hr-eraseon', H.mode === 'erase');
  if (H.mode !== 'erase') eraserCursor(null);
  // (narrow: the drawer floats over the board, so it steps aside for the board tool)
  // (and the Board tools drawer itself, any tool: the board shows again)
  if (HUB && HUB.overlay() && HUB.cur() && (H.mode !== 'move' || HUB.cur() === 'tools')) HUB.set('', { save: false });
  renderTools(); renderArea();
  worldEl.querySelector('.hr-area')?.classList.toggle('drawing', H.mode !== 'move');
}
const snapshot = () => JSON.stringify({ ann: H.ann, shapes: H.shapes, ink: H.ink, frame: H.frame });
// Undo and redo (Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z or Ctrl+Y, and the Board tools' buttons): a snapshot of the area before
// each change. remember() before a change; forget() when it turned out to change nothing (the redo list comes back).
let redoKept = null;
function remember() { H.hist.push(snapshot()); if (H.hist.length > 80) H.hist.shift(); redoKept = H.redo; H.redo = []; }
function forget() { H.hist.pop(); if (redoKept) H.redo = redoKept; redoKept = null; renderTools(); }
let saveTimer = null;
function queueSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveArea, 450); renderTools(); }
async function saveArea() {
  saveTimer = null;
  const fr = cleanFrame(H.frame);
  const state = { __ann: { notes: H.ann.notes, strokes: H.ann.strokes, texts: H.ann.texts.filter(x => String(x.text || '').trim()) }, shapes: H.shapes, ink: H.ink, ...(fr ? { frame: fr } : {}) };
  try { await api(`/api/homeroom/${encodeURIComponent(D.classId)}/area`, { method: 'POST', body: { state } }); } catch (e) { toast(e.message, { bad: true }); }
}
function restore(snap) {
  const o = JSON.parse(snap), was = JSON.stringify(H.frame);
  H.ann = o.ann; H.shapes = o.shapes; H.ink = o.ink || []; H.frame = o.frame || frameOf({}); H.sels = []; H.edit = false;
  if (JSON.stringify(H.frame) !== was) renderWorld(); else renderArea();
  queueSave();
}
function undo() { ed.finishEdit(); const last = H.hist.pop(); if (!last) return; H.redo.push(snapshot()); restore(last); }
function redo() { ed.finishEdit(); const next = H.redo.pop(); if (!next) return; H.hist.push(snapshot()); restore(next); }
/** A point inside the teacher's area (its frame, as the teacher sized it), as fractions of the default area from its top
 *  left, kept inside the frame (null outside it; pad: how far outside still counts, in parts of the frame). */
function inArea(cx, cy, pad = 0) {
  const p = toWorld(cx, cy), f = H.frame, px = pad * f.w, py = pad * f.h;
  if (p.x < f.x - px || p.y < f.y - py || p.x > f.x + f.w + px || p.y > f.y + f.h + py) return null;
  return { x: (clamp(p.x, f.x, f.x + f.w) - AREA.x) / AREA.w, y: (clamp(p.y, f.y, f.y + f.h) - AREA.y) / AREA.h };
}
/** A point anywhere on the board, as fractions of the default area from its top left (notes, text and shapes go
 *  anywhere: docs/decisions.md "Homeroom: touch drag, eraser, resizable area, the whole board"). */
function boardFrac(cx, cy) { const p = onBoard(cx, cy); return { x: (p.x - AREA.x) / AREA.w, y: (p.y - AREA.y) / AREA.h }; }
/** A point on the board, in board pixels, kept inside the largest board (it grows to hold it, world()). */
function onBoard(cx, cy) { const p = toWorld(cx, cy); return { x: Math.round(clamp(p.x, 0, BOARD.maxW) * 10) / 10, y: Math.round(clamp(p.y, 0, BOARD.maxH) * 10) / 10 }; }
// The pen anywhere on the board (docs/decisions.md "Homeroom: the pen anywhere on the board"): a line started outside
// the teacher's area is board ink (public/js/homeroom-ink.js), one undo step like any other change.
function inkStart(p) {
  if (H.ink.length >= INK.strokes) { toast(th('tooMany'), { bad: true }); return false; }
  remember(); H.ink.push({ id: `k${newId()}`, ...H.style.pen, pts: [p] }); return true;
}
function inkMove(p) {
  const s = H.ink[H.ink.length - 1]; if (!s || s.pts.length >= INK.points) return;
  const q = s.pts[s.pts.length - 1]; if (Math.hypot(p.x - q.x, p.y - q.y) * H.view.z < 1.5) return;
  s.pts.push(p); renderInk();
}
function inkEnd() {
  const s = H.ink[H.ink.length - 1];
  if (!s || new Set(s.pts.map(p => `${p.x},${p.y}`)).size < 2) { H.ink.pop(); forget(); renderInk(); return; }
  renderInk(); queueSave();
}
/** A second finger came down while a line was being drawn: that was the start of a pinch or a pan, not a line. */
function inkCancel(g) {
  // (an erase just started: everything it took comes back)
  if (g.kind === 'erase') { const snap = H.hist.pop(); if (snap) { const o = JSON.parse(snap); H.ann.strokes = o.ann.strokes; H.ink = o.ink || []; } if (redoKept) H.redo = redoKept; redoKept = null; renderArea(); renderTools(); return; }
  if (g.kind === 'bink') { H.ink.pop(); forget(); renderInk(); }
  else { H.ann.strokes.pop(); forget(); renderArea(); }
}
// ---------------------------------------------------------------- the eraser (public/js/board-erase.js)
// Erases only what it passes over: the teacher's area's pen lines and board ink are cut where it crosses them. Its size
// (S, M, L) is a radius on the screen, so it feels the same at every zoom; one press is one undo step.
H.eraser = (() => { try { const v = localStorage.getItem('oomba-hr-eraser'); return ERASER_SIZES.includes(v) ? v : 'M'; } catch { return 'M'; } })();
function eraserSizes() {
  return `<div class="hr-seg2 hr-erasesz" role="group" aria-label="${esc(th('erase.size'))}">${ERASER_SIZES.map(k => btn(`hr-segb2${H.eraser === k ? ' on' : ''}`, `data-hrerase="${k}" aria-pressed="${H.eraser === k}" aria-label="${esc(th(`erase.sizes.${k}`))}" title="${esc(th(`erase.sizes.${k}`))}"`, `<span class="hr-erdot" style="--d:${Math.round(ERASER[k] * 0.9) + 4}px"></span>`)).join('')}</div>`;
}
const r5 = v => Math.round(v * 1e5) / 1e5, r1 = v => Math.round(v * 10) / 10;
/** Erase along the eraser's last move (board pixels). -> whether anything changed */
function eraseAlong(path) {
  const r = ERASER[H.eraser] / H.view.z;
  const a = eraseStrokes(H.ann.strokes, path, r, { toPx: p => ({ x: AREA.x + p.x * AREA.w, y: AREA.y + p.y * AREA.h }), fromPx: p => ({ x: r5((p.x - AREA.x) / AREA.w), y: r5((p.y - AREA.y) / AREA.h) }), newId: () => `p-${newId()}`, maxPts: 600 });
  const k = eraseStrokes(H.ink, path, r, { fromPx: p => ({ x: r1(p.x), y: r1(p.y) }), newId: () => `k${newId()}`, maxPts: INK.points });
  if (!a.changed && !k.changed) return false;
  if (a.strokes.length > MAX.stroke || k.strokes.length > INK.strokes) { if (!H.eraseFull) toast(th('tooMany'), { bad: true }); H.eraseFull = true; return false; }
  if (a.changed) { H.ann.strokes = a.strokes; ed.redrawSvg(); }
  if (k.changed) { H.ink = k.strokes; renderInk(); }
  return true;
}
/** The eraser's ring under the pointer (null hides it). */
function eraserCursor(e) {
  let el = $('hr-erasecur');
  if (!e) { if (el) el.hidden = true; return; }
  if (!el) { el = document.createElement('div'); el.id = 'hr-erasecur'; el.className = 'hr-erasecur'; el.setAttribute('aria-hidden', 'true'); board.append(el); }
  const r = board.getBoundingClientRect(), d = ERASER[H.eraser] * 2;
  Object.assign(el.style, { width: `${d}px`, height: `${d}px`, left: `${e.clientX - r.left - d / 2}px`, top: `${e.clientY - r.top - d / 2}px` });
  el.hidden = false;
}
/** Back to Select after a note, a text or a shape is placed (the pen stays on until Select or Escape). */
function backToSelect() { H.mode = 'move'; board.classList.remove('inking', 'hr-penon', 'hr-eraseon'); worldEl.querySelector('.hr-area')?.classList.remove('drawing'); renderTools(); }
const ed = areaEditor({ H, AREA, board, stage: $('hr-stage') || board?.parentElement, worldEl, zoom: () => H.view.z, remember, forget, snapshot, queueSave, renderArea, renderInk, undo, redo,
  bounds: () => ({ x0: -AREA.x, y0: -AREA.y, x1: BOARD.maxW - AREA.x, y1: BOARD.maxH - AREA.y }),
  framePx: () => ({ x: H.frame.x - AREA.x, y: H.frame.y - AREA.y, w: H.frame.w, h: H.frame.h }),
  renderPanel: () => renderTools(), setMode: m => setMode(m, { on: true }),
  areaPt: (cx, cy) => { const p = toWorld(cx, cy); return { x: p.x - AREA.x, y: p.y - AREA.y }; } });

// ---------------------------------------------------------------- Arrange seats
function renderSeatbar() {
  const el = $('hr-seatbar');
  el.hidden = !H.seatsOpen;
  document.querySelector('[data-hr="seats"]')?.setAttribute('aria-pressed', String(H.seatsOpen));
  if (!H.seatsOpen) { el.innerHTML = ''; return; }
  if (H.teamPick) {
    const n = H.teamPick.length;
    el.innerHTML = `<span class="hr-seatlead">${iconHtml('🤝', { size: 18 })} ${esc(th('team.pickLead', { max: TEAM_MAX }))}</span><span class="hr-seathint small" aria-live="polite">${esc(th('team.picked', { count: n }))}</span>
      ${btn('btn btn-sm hr-chunk', 'data-hr="teamcancel"', esc(th('ho.cancel')))}${btn('btn btn-sm btn-primary hr-chunk hr-done', `data-hr="teammake"${n >= 2 ? '' : ' disabled'}`, esc(th('team.make')))}`;
    return;
  }
  el.innerHTML = `<span class="hr-seatlead">${esc(th('seats.lead'))}</span>${PRESETS.map(p => btn(`btn btn-sm hr-chunk${H.preset === p ? ' on' : ''}`, `data-hrpreset="${p}" aria-pressed="${H.preset === p}"`, esc(th(`seats.${p}`)))).join('')}
    <span class="hr-seathint small">${esc(th('seats.hint'))}</span>${soloStudents().length >= 2 ? btn('btn btn-sm hr-chunk', 'data-hr="teampick"', `${iconHtml('🤝', { size: 16 })} ${esc(th('team.makeA'))}`) : ''}${btn('btn btn-sm hr-chunk hr-done', 'data-hr="seatsdone"', esc(th('seats.done')))}`;
}
async function teamsApi(bodyIn) {
  try {
    const r = await api(api2('teams'), { method: 'POST', body: bodyIn });
    H.teams = r.teams || []; if (r.handouts) H.ho = hoOf(r);
    return r;
  } catch (e) { toast(e.message, { bad: true }); return null; }
}
async function makeTeam() {
  const list = H.teamPick || []; if (list.length < 2) return;
  const r = await teamsApi({ action: 'make', members: list });
  if (!r) return;
  H.teamPick = null; renderSeatbar(); renderWorld(); toast(th('team.made', { names: teamNames(r.team) }));
}
async function splitTeam(id) {
  const tm = teamById(id); if (!tm) return;
  if (!(await ask({ title: th('team.split'), text: th('team.splitConfirm', { names: teamNames(tm) }), ok: th('team.split') }))) return;
  const r = await teamsApi({ action: 'split', id });
  if (!r) return;
  H.deskSel = null; renderSeatbar(); renderWorld(); toast(th('team.splitDone'));
}
let teamTimer = null;
function teamMoved(id) { clearTimeout(teamTimer); const tm = teamById(id); if (!tm) return; teamTimer = setTimeout(() => teamsApi({ action: 'move', id, x: tm.x, y: tm.y }), 300); renderMini(); }
function moveTeamEl(id) { const el = worldEl.querySelector(`.hr-team[data-team="${CSS.escape(id)}"]`), tm = teamById(id); if (el && tm) { el.style.left = `${tm.x}px`; el.style.top = `${tm.y}px`; } }
function openSeats(on = !H.seatsOpen) {
  if (on === H.seatsOpen) { if (HUB && on && HUB.cur() !== 'seats') HUB.set('seats'); return; }
  H.seatsOpen = on; H.deskSel = null; H.menuOpen = false; H.teamPick = null; renderMenu();
  if (on && H.pick) setPick(null);
  if (on && H.mode !== 'move') setMode(H.mode);
  renderSeatbar(); renderWorld();
  // (Arrange seats is the rail's Seats drawer: opening one opens the other, Done closes both)
  if (HUB && on && HUB.cur() !== 'seats') HUB.set('seats');
  if (HUB && !on && HUB.cur() === 'seats') HUB.back();
  if (!on) toast(th('seats.saved', { class: D.className }));
}
async function saveSeats(body) {
  try { const r = await api(`/api/homeroom/${encodeURIComponent(D.classId)}/seats`, { method: 'POST', body }); H.seats = r.seats; H.preset = r.preset; }
  catch (e) { toast(e.message, { bad: true }); }
}
async function usePreset(p) {
  const spots = layout(p, H.students.length, seatsTop(H.frame)), seats = {};
  H.students.forEach((s, i) => { seats[s.id] = spots[i]; });
  H.seats = seats; H.preset = p; renderSeatbar(); renderWorld(); fit();
  await saveSeats({ preset: p, seats });
}
let seatTimer = null;
function seatMoved(sid) { clearTimeout(seatTimer); const at = H.seats[sid]; seatTimer = setTimeout(() => saveSeats({ seats: { [sid]: at } }), 300); renderMini(); }
function moveDeskEl(sid) {
  const el = worldEl.querySelector(`.hr-desk[data-sid="${CSS.escape(sid)}"]`), p = H.seats[sid];
  if (el && p) { el.style.left = `${p.x}px`; el.style.top = `${p.y}px`; }
}

// ---------------------------------------------------------------- live class
// The shared bar's status ("● Live · 24 min · 22 of 24 here") and the dock over the board (docs/decisions.md "Hub
// layout: rail, drawers and dock"): while live, Hands, Pause screens, Bring to me or Back to desks, Look, Projector,
// More and End class; before class, Start class, the sign-in code, Projector and More. An aide's dock has Hands, Look
// and Projector (the server refuses them the rest anyway).
function renderLive() {
  if (TA) TA.render();   // (who is working now, who needs help)
  const dot = $('hr-live');
  $('homeroom')?.classList.toggle('hr-islive', !!H.live);
  barActs()?.classList.toggle('hr-islive', !!H.live);
  if (dot) {
    dot.hidden = !H.live;
    if (H.live) {
      const min = Math.max(0, Math.round((Date.now() - H.live.since) / 60e3)), hc = LV.here();
      const html = `<span class="hr-lsdot" aria-hidden="true"></span><b>${esc(tu('live'))}</b><span class="hr-ls-min"> · ${esc(tu('liveMin', { count: min }))}</span>${hc ? `<span class="hr-ls-here"> · ${esc(tu('here', { here: hc.here, of: hc.of }))}</span>` : ''}`;
      if (dot.dataset.html !== html) { dot.dataset.html = html; dot.innerHTML = html; dot.setAttribute('aria-label', hc ? tu('liveLabelHere', { count: min, here: hc.here, of: hc.of }) : tu('liveLabel', { count: min })); }
    }
  }
  if (HUB) HUB.badge('today', LV.dockState().needs);
  renderDock();
}
/** The dock's buttons: [key, html] in order; foldable ones (fold: true) go into More from the end when it doesn't fit. */
function dockItems() {
  const L = H.live, st = LV.dockState(), items = [];
  const db = (k, attrs, icon, label, extra = '') => btn(`hr-dockb${extra}`, attrs, `${icon}<span class="hr-dockt">${esc(label)}</span>`);
  if (st.handsOn) items.push({ k: 'hands', html: db('hands', `data-hrpanel="hands" aria-expanded="${st.handsOpen}" aria-label="${esc(tlv('hands.label', { count: st.hands }))}"`, SVG.hands, tlv('hands.button'), ` hr-handsbtn${st.hands ? ' hot' : ''}${st.handsOpen ? ' on' : ''}`).replace('</button>', `${st.hands ? `<span class="hr-count hr-dockn" aria-hidden="true">${st.hands}</span>` : ''}</button>`) });
  if (L && !AIDE) {
    items.push({ k: 'pause', fold: 4, label: th(L.paused ? 'resume' : 'pause'), html: db('pause', `data-hr="${L.paused ? 'resume' : 'pause'}" aria-pressed="${L.paused}"`, L.paused ? SVG.resume : SVG.pause, th(L.paused ? 'resume' : 'pause'), L.paused ? ' on' : '') });
    items.push({ k: 'bring', fold: 3, label: L.bring ? th('back') : tu('bring'), html: db('bring', `data-hr="${L.bring ? 'back' : 'bring'}" aria-pressed="${L.bring}"${L.bring ? '' : ` aria-label="${esc(th('bring'))}"`}`, L.bring ? SVG.back : SVG.bring, L.bring ? th('back') : tu('bring'), L.bring ? ' on' : '') });
  }
  if (L) items.push({ k: 'look', fold: 2, label: tu('look'), html: db('look', `data-hr="look" aria-haspopup="dialog" aria-pressed="${st.looking}" aria-label="${esc(tu('lookLabel'))}"`, SVG.look, tu('look'), st.looking ? ' on' : '') });
  if (!L && !AIDE) {
    items.push({ k: 'start', pin: true, html: btn('hr-dockstart', `data-hr="golive" aria-label="${esc(th('everyone'))}"`, `${SVG.start}<span>${esc(tu('startClass'))}</span>`) });
    items.push({ k: 'signin', fold: 2, label: tu('signin'), html: db('signin', `data-hr="signin" aria-haspopup="dialog" aria-label="${esc(th('signin'))}"`, SVG.signin, tu('signin')) });
  }
  items.push({ k: 'projector', fold: 1, label: tu('projector'), href: projectorHref(), html: `<a class="hr-dockb" href="${esc(projectorHref())}" target="_blank" rel="noopener" data-hr="projector" aria-label="${esc(th('projector'))}">${SVG.projector}<span class="hr-dockt">${esc(tu('projector'))}</span></a>` });
  return items;
}
const projectorHref = () => `/class/${encodeURIComponent(D.classId)}/hub/projector`;
/** A phone's dock scrolls sideways before the pinned Start class or End class: while more is to come, its end fades
 *  out (a label cut by the edge reads as "more this way", never as a button hidden behind Start class). */
function dockEdge() {
  const sc = document.querySelector('#hr-dock .hr-dockscroll'); if (!sc) return;
  const more = sc.scrollWidth - sc.clientWidth - Math.abs(sc.scrollLeft) > 2;
  sc.classList.toggle('hr-dockmore', more);
  if (!sc.dataset.edge) { sc.dataset.edge = '1'; sc.addEventListener('scroll', dockEdge, { passive: true }); }
}
function renderDock() {
  try { if (CR && CR.on()) CR.renderDock(); } catch { /* before the room is set up */ }   // the class's tool room dock shows the Hub's Hands too (homeroom-classroom.js)
  const el = $('hr-dock'); if (!el) return;
  const items = dockItems(), foldable = items.filter(x => x.fold).sort((a, b) => a.fold - b.fold);
  const draw = fold => {
    const out = new Set(foldable.slice(0, fold).map(x => x.k));
    H.dockFolded = items.filter(x => out.has(x.k));
    const hasMore = menuItems().length > 0;
    // (Start class and End class are pinned at the dock's end, outside the part that scrolls on a phone: never a
    // sideways scroll away)
    const pinned = [...items.filter(x => x.pin).map(x => x.html), ...(H.live && !AIDE ? [btn('hr-dockend', 'data-hr="end"', `${SVG.end}<span>${esc(th('endClass'))}</span>`)] : [])];
    // (the Windows group first: minimized Hub windows, public/js/hub-windows.js)
    const html = `<div class="hr-dockscroll">${WIN ? WIN.dockHtml() : ''}${items.filter(x => !x.pin && !out.has(x.k)).map(x => x.html).join('')
      }${hasMore ? btn(`hr-dockb${H.menuOpen ? ' on' : ''}`, `data-hr="menu" aria-expanded="${H.menuOpen}" aria-haspopup="true" aria-controls="hr-menu"`, `${SVG.more}<span class="hr-dockt">${esc(tu('more'))}</span>`) : ''}</div>`
      + (pinned.length ? `<span class="hr-docksep" aria-hidden="true"></span>${pinned.join('')}` : '');
    // the poll redraws this every 2 s while live: only when something changed, so the focus stays put
    if (html !== liveHtml) {
      const f = document.activeElement && el.contains(document.activeElement) ? document.activeElement.dataset.hr || document.activeElement.dataset.hrpanel : null;
      liveHtml = html; el.innerHTML = html;
      if (f) el.querySelector(`[data-hr="${f}"], [data-hrpanel="${f}"]`)?.focus();
    }
  };
  // (fitted again only when its buttons or its room changed: a poll redraws it as it is)
  const sig = JSON.stringify([items.map(x => x.k), el.parentElement ? el.parentElement.clientWidth : 0, H.live && [H.live.paused, H.live.bring], WIN ? WIN.sig() : '']);
  if (sig === H.dockSig) draw(H.dockFold);
  else { H.dockSig = sig; H.dockFold = fitDock(el, draw, foldable.length); if (HUB) HUB.layout({ quiet: true }); }
  dockEdge();
  if (H.menuOpen) renderMenu();
  if (CR) CR.renderDock();
}
let liveHtml = '';
const LIVE_TOAST = { start: 'started', bring: 'bringing', back: 'backToDesks', pause: 'paused', resume: 'resumed', end: 'ended' };
async function liveAction(action) {
  if (H.liveBusy) return;
  // A plan still running: End class offers Finish class (its short summary; unfinished handouts stay as homework).
  if (action === 'end' && PLAN && PLAN.running()) {
    if (!(await PLAN.finishForEnd(th('endClass')))) return;
  } else if (action === 'end' && !(await ask({ title: th('endClass'), text: (H.ho.tools || []).length ? th('endConfirmTools', { tools: [...new Set(H.ho.tools.map(x => x.title))].join(', ') }) : th('endConfirm'), ok: th('endClass') }))) return;
  H.liveBusy = true;
  try {
    const r = await api(`/api/homeroom/${encodeURIComponent(D.classId)}/live`, { method: 'POST', body: { action } });
    const was = !!H.live;
    H.live = r.live || null; renderLive(); toast(th(LIVE_TOAST[action]));
    if (was !== !!H.live) LV.onLive();
    if (action === 'end') pollHandouts();   // (End class took the tools off the desks)
  } catch (e) { toast(e.message, { bad: true }); } finally { H.liveBusy = false; }
}

// ---------------------------------------------------------------- the dock's More and the groups
/** More's items: what did not fit in the dock (with its words), then the class's settings and the rest of the old ⋯
 *  menu (Students sign in, Aides, Sub link for today, K-2 desks, Parents' view, Students drawing, Show me around, Host a
 *  live lesson). Arrange seats and Groups are the rail's; Projector and End class are the dock's. */
function menuItems() {
  const mi = (k, icon, label, tag = '') => btn('rm-mi', `role="menuitem" data-hr="${k}"`, `${iconHtml(icon, { size: 18 })} ${esc(label)}${tag ? `<span class="hr-mitag">${esc(tag)}</span>` : ''}`);
  const folded = (H.dockFolded || []).map(x => (x.href ? `<a class="rm-mi" role="menuitem" href="${esc(x.href)}" target="_blank" rel="noopener" data-hr="projector">${SVG[x.k] || ''} ${esc(x.label)}</a>`
    : btn('rm-mi', `role="menuitem" data-hr="${x.k === 'pause' ? (H.live && H.live.paused ? 'resume' : 'pause') : x.k === 'bring' ? (H.live && H.live.bring ? 'back' : 'bring') : x.k}"`, `${SVG[x.k === 'pause' && H.live && H.live.paused ? 'resume' : x.k === 'bring' && H.live && H.live.bring ? 'back' : x.k] || ''} ${esc(x.label)}`)));
  if (AIDE) return folded;
  return [...folded,
    ...(H.live ? [mi('signin', '🔑', th('signin'))] : []),
    mi('aides', '🤝', th('helpers.aides')), mi('sublink', '🔗', th('helpers.subMenu')),
    mi('k2', '🧒', th('k2.menu'), th(H.k2.on ? 'k2.on' : 'k2.off')), mi('parents', '👪', th('parents.menu'), th(H.parents ? 'parents.on' : 'parents.off')),
    mi('studentdraw', '🖍️', th('draw.menu'), th(MK.st.on ? 'draw.on' : 'draw.off')), mi('tour', '🧭', th('tourMenu')),
    ...(D.hostLive ? [`<a class="rm-mi" role="menuitem" href="${esc(D.hostLive)}" data-hr="hostlive">${iconHtml('📡', { size: 18 })} ${esc(th('hostLive'))}</a>`] : [])];
}
function renderMenu() {
  const el = $('hr-menu'), b = document.querySelector('#hr-dock [data-hr="menu"]');
  b?.setAttribute('aria-expanded', String(H.menuOpen)); b?.classList.toggle('on', H.menuOpen);
  if (!H.menuOpen || !b) { H.menuOpen = false; el.innerHTML = ''; el.dataset.html = ''; return; }
  const html = `<div class="rm-menu panel hr-menu" role="menu" aria-label="${esc(tu('more'))}"><div class="rm-menu-body">${menuItems().join('')}</div></div>`;
  if (el.dataset.html === html && el.firstElementChild) { placePopover(el.firstElementChild, b); return; }
  const had = el.contains(document.activeElement);
  el.dataset.html = html; el.innerHTML = html;
  placePopover(el.firstElementChild, b);
  if (!had) el.querySelector('button, a')?.focus();
}
// K-2 desks (step 4c): by the class's grade (on for K, 1 and 2), on or off for the whole class; one student's own from
// the desk's menu.
function k2Sheet() {
  const draw = () => `<div class="hr-k2box"><p class="small muted">${esc(th('k2.lead'))}</p>
    <ul class="hr-k2what small">${['big', 'one', 'read', 'hands', 'notes'].map(k => `<li>${esc(th(`k2.what.${k}`))}</li>`).join('')}</ul>
    <div class="hr-seg hr-k2seg" role="radiogroup" aria-label="${esc(th('k2.menu'))}">${['', 'on', 'off'].map(m => btn(`hr-segb${H.k2.mode === m ? ' on' : ''}`, `role="radio" aria-checked="${H.k2.mode === m}" data-k2mode="${m}"`, esc(m ? th(`k2.mode.${m}`) : th(H.k2.auto ? 'k2.mode.gradeOn' : 'k2.mode.gradeOff')))).join('')}</div>
    <p class="small muted">${esc(th('k2.perStudent'))}</p></div>`;
  const sh = sheet({ title: `🧒 ${th('k2.title')}`, content: draw() });
  const body = sh.el.querySelector('.sheet-body') || sh.el;
  body.addEventListener('click', async e => {
    const b = e.target.closest('[data-k2mode]'); if (!b) return;
    try {
      const r = await api(api2('k2'), { method: 'POST', body: { mode: b.dataset.k2mode } });
      H.k2 = r.k2; H.k2Students = r.k2Students || {}; toast(r.toast);
      const box = body.querySelector('.hr-k2box'); if (box) box.outerHTML = draw();
    } catch (err) { toast(err.message, { bad: true }); }
  });
}
// The parents' view (step 4d; services/homeroom-parents.js): what a student's linked grown-up sees of this class, read
// only, on by default; the class's teachers turn it off or on again.
function parentsSheet() {
  const draw = () => `<div class="hr-k2box hr-parbox"><p class="small muted">${esc(th('parents.lead'))}</p>
    <p class="hr-parcap small"><b>${esc(th('parents.sees'))}</b></p>
    <ul class="hr-k2what small">${['handouts', 'feedback', 'reading', 'notes'].map(k => `<li>${esc(th(`parents.what.${k}`))}</li>`).join('')}</ul>
    <p class="hr-parcap small"><b>${esc(th('parents.never'))}</b></p>
    <p class="small muted">${esc(th('parents.neverList'))}</p>
    <div class="hr-seg hr-k2seg" role="radiogroup" aria-label="${esc(th('parents.menu'))}">${[true, false].map(on => btn(`hr-segb${H.parents === on ? ' on' : ''}`, `role="radio" aria-checked="${H.parents === on}" data-parents="${on ? 1 : 0}"`, esc(th(on ? 'parents.modeOn' : 'parents.modeOff')))).join('')}</div>
    <p class="small muted">${esc(th('parents.how'))}</p></div>`;
  const sh = sheet({ title: `👪 ${th('parents.title')}`, content: draw() });
  const body = sh.el.querySelector('.sheet-body') || sh.el;
  body.addEventListener('click', async e => {
    const b = e.target.closest('[data-parents]'); if (!b) return;
    try {
      const r = await api(api2('parents'), { method: 'POST', body: { on: b.dataset.parents === '1' } });
      H.parents = !!r.parents; toast(r.toast);
      const box = body.querySelector('.hr-parbox'); if (box) box.outerHTML = draw();
    } catch (err) { toast(err.message, { bad: true }); }
  });
}
// Students drawing on the room (services/homeroom-marks.js): off by default; when on, students in See the room draw
// with a pen (and erase their own lines) outside other students' desks. The sheet: on or off, whose lines are on the
// room (Remove), and Clear students' drawings.
function drawSheet() {
  const st = MK.st;
  const draw = () => {
    const list = st.marks.filter(m => m.strokes.length);
    return `<div class="hr-k2box hr-drawbox"><p class="small muted">${esc(th('draw.lead'))}</p>
    <div class="hr-seg hr-k2seg" role="radiogroup" aria-label="${esc(th('draw.menu'))}">${[true, false].map(on => btn(`hr-segb${st.on === on ? ' on' : ''}`, `role="radio" aria-checked="${st.on === on}" data-drawon="${on ? 1 : 0}"`, esc(th(on ? 'draw.modeOn' : 'draw.modeOff')))).join('')}</div>
    <ul class="hr-k2what small">${['where', 'seen', 'locked'].map(k => `<li>${esc(th(`draw.what.${k}`))}</li>`).join('')}</ul>
    <p class="hr-parcap small"><b>${esc(th('draw.whose'))}</b></p>
    ${list.length ? `<ul class="plain hr-drawlist">${list.map(m => `<li><bdi>${esc(m.name)}</bdi> <span class="small muted">${esc(th('draw.lines', { count: m.strokes.length }))}</span>${btn('btn btn-sm', `data-drawrm="${esc(m.id)}"`, `${iconHtml('↩️', { size: 14 })} ${esc(th('draw.remove'))}`)}</li>`).join('')}</ul>
      <div class="row">${btn('btn btn-sm btn-danger', 'data-drawclear', `${iconHtml('🧽', { size: 16 })} ${esc(th('draw.clear'))}`)}</div>` : `<p class="small muted">${esc(th('draw.none'))}</p>`}</div>`;
  };
  const sh = sheet({ title: `🖍️ ${th('draw.title')}`, content: draw() });
  const body = sh.el.querySelector('.sheet-body') || sh.el;
  const redraw = () => { const box = body.querySelector('.hr-drawbox'); if (box) box.outerHTML = draw(); };
  body.addEventListener('click', async e => {
    const on = e.target.closest('[data-drawon]'), rm = e.target.closest('[data-drawrm]'), clear = e.target.closest('[data-drawclear]');
    if (!on && !rm && !clear) return;
    try {
      if (on) { const r = await api(api2('student-draw'), { method: 'POST', body: { on: on.dataset.drawon === '1' } }); st.on = !!r.on; toast(r.toast); MK.poll(); }
      else {
        if (clear && !(await ask({ title: th('draw.clear'), text: th('draw.clearConfirm'), ok: th('draw.clear') }))) return;
        const r = await api(api2('marks'), { method: 'POST', body: clear ? { action: 'clear' } : { action: 'remove', studentId: rm.dataset.drawrm } }); MK.take(r); toast(r.toast);
      }
      redraw();
    } catch (err) { toast(err.message, { bad: true }); }
  });
}
// Students sign in (step 1c): the class sign-in's QR code and code, open or closed, in a sheet.
async function signinSheet() {
  H.menuOpen = false; renderMenu();
  const sh = sheet({ title: `🔑 ${th('signin')}`, content: `<div class="hs-sheet" id="hr-signbox"><p class="muted">${esc(th('loadingSignin'))}</p></div>` });
  const el = sh.el.querySelector('#hr-signbox');
  try { const r = await api(`/api/homeroom/${encodeURIComponent(D.classId)}/signin`); signinBox(el, D.classId, r.signin, { panelLink: true }); }
  catch (e) { el.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
// Groups, in the rail's Groups drawer: names, colors and who is in each, kept with Save (the drawer stays open).
const GF = { groups: [], members: {} };
function groupsDrawer(body) {
  if (!body) return;
  GF.groups = H.groups.map(g => ({ ...g, name: groupName(g) })); GF.members = { ...H.members };
  body.innerHTML = groupsHtml();
  if (!body.dataset.wired) { body.dataset.wired = '1'; body.addEventListener('click', groupsClick); }
}
function groupsHtml() {
  const { groups, members } = GF;
  return `<p class="small muted">${esc(th('groupsLead'))}</p>
    <ol class="hr-glist">${groups.map((g, i) => `<li><span class="rm-dot" style="--c:${esc(g.color)}"></span>
      <label class="sr-only" for="hrg-${i}">${esc(th('groupName', { n: i + 1 }))}</label><input class="input input-sm" id="hrg-${i}" data-gname="${i}" maxlength="${GROUP_NAME_MAX}" value="${esc(g.name)}">
      <span class="hr-swatches" role="radiogroup" aria-label="${esc(th('groupColor', { n: i + 1 }))}">${GROUP_COLORS.map((c, k) => `<button type="button" class="hr-sw${g.color === c ? ' on' : ''}" role="radio" aria-checked="${g.color === c}" data-gcolor="${i}:${c}" style="background:${c}" aria-label="${esc(th('colorN', { n: k + 1 }))}"></button>`).join('')}</span>
      ${groups.length > 1 ? btn('btn btn-sm', `data-gdel="${i}" aria-label="${esc(th('removeGroup', { name: g.name || th('groups.unnamed') }))}"`, '×') : ''}</li>`).join('')}</ol>
    ${groups.length < GROUPS_MAX ? btn('btn btn-sm', 'data-gadd', `+ ${esc(th('addGroup'))}`) : ''}
    <h3 class="hr-gsub">${esc(th('whoIsIn'))}</h3>
    ${H.students.length ? `<ul class="plain hr-gstudents">${H.students.map(s => `<li><label for="hrm-${esc(s.id)}"><bdi>${esc(s.name)}</bdi></label><select class="input input-sm" id="hrm-${esc(s.id)}" data-gmember="${esc(s.id)}">
      <option value="">${esc(th('noGroup'))}</option>${groups.map(g => `<option value="${esc(g.id)}"${members[s.id] === g.id ? ' selected' : ''}>${esc(g.name || th('groups.unnamed'))}</option>`).join('')}</select></li>`).join('')}</ul>` : `<p class="small muted">${esc(th('noStudents'))}</p>`}
    <div class="row hr-gacts">${btn('btn btn-primary', 'data-gsave', esc(th('save')))}</div>`;
}
async function groupsClick(e) {
  const body = e.currentTarget, { groups, members } = GF;
  const read = () => { for (const inp of body.querySelectorAll('[data-gname]')) groups[+inp.dataset.gname].name = inp.value; for (const sel of body.querySelectorAll('[data-gmember]')) { if (sel.value) members[sel.dataset.gmember] = sel.value; else delete members[sel.dataset.gmember]; } };
  const redraw = () => { body.innerHTML = groupsHtml(); };
  {
    const c = e.target.closest('[data-gcolor]');
    if (c) { read(); const [i, col] = c.dataset.gcolor.split(':'); groups[+i].color = col; redraw(); body.querySelector(`[data-gcolor="${i}:${col}"]`)?.focus(); return; }
    const del = e.target.closest('[data-gdel]');
    if (del) { read(); const g = groups.splice(+del.dataset.gdel, 1)[0]; for (const k of Object.keys(members)) if (members[k] === g.id) delete members[k]; redraw(); return; }
    if (e.target.closest('[data-gadd]')) {
      read(); const used = new Set(groups.map(g => g.color));
      groups.push({ id: `g${newId()}`, name: '', color: GROUP_COLORS.find(x => !used.has(x)) || GROUP_COLORS[0] }); redraw();
      body.querySelector(`[data-gname="${groups.length - 1}"]`)?.focus(); return;
    }
    if (e.target.closest('[data-gsave]')) {
      read();
      // A default group whose name was left as it was keeps following the teacher's language.
      const out = groups.map(g => { const d = g.key && g.name.trim() === th(`groups.${g.key}`); return { id: g.id, ...(g.key && (d || !g.name.trim()) ? { key: g.key } : {}), name: d ? '' : g.name.trim(), color: g.color }; });
      if (out.some(g => !g.name && !g.key)) { toast(th('needName'), { bad: true }); return; }
      try {
        const r = await api(`/api/homeroom/${encodeURIComponent(D.classId)}/groups`, { method: 'POST', body: { groups: out, members } });
        H.groups = r.groups; H.members = r.members; renderChips(); renderWorld(); toast(th('groupsSaved')); groupsDrawer(body);
      } catch (err) { toast(err.message, { bad: true }); }
    }
  }
}

// ---------------------------------------------------------------- handing out (step 2a)
// Tap a game in the panel (it stays picked: the yellow bar says what to do), then a desk, a group chip or Whole class.
// With a mouse or a pen the game can also be dragged there. Then the sheet: instructions, order, grading, due day.
const api2 = path => `/api/homeroom/${encodeURIComponent(D.classId)}/${path}`;
function setPick(p) {
  // (Hand out's panel in a tool's bar shuts when the pick changes)
  if (!p || !H.pick || p.id !== H.pick.id) H.handOpen = false;
  H.pick = p;
  for (const b of document.querySelectorAll('[data-hritem]')) b.setAttribute('aria-pressed', String(!!p && b.dataset.hritem === p.id));
  $('homeroom').classList.toggle('hr-picking', !!p);
  $('homeroom').classList.toggle('hr-picking-mine', !!(p && p.staged));
  // (narrow: the drawer floats over the board, so it steps aside for the tap on a desk; while a finger drags out of it,
  // it only hides, so the drag goes on, and shuts at the drop)
  if (p && HUB && HUB.overlay() && HUB.cur()) { if (H.drag && H.drag.ghost && !H.drag.dropped) $('homeroom').classList.add('hr-drawer-away'); else HUB.set('', { save: false }); }
  renderGivebar();
}
function renderGivebar() {
  let el = $('hr-givebar');
  if (!el) { el = document.createElement('div'); el.id = 'hr-givebar'; el.className = 'hr-givebar'; el.setAttribute('role', 'status'); $('hr-board').after(el); }
  el.hidden = !H.pick || H.seatsOpen || H.giving;
  // The groups and Whole class again in the bar, so they are one tap away wherever the panel is scrolled (a phone).
  const onMine = H.pick && H.staged.some(x => x.pick === H.pick.id);
  const chips = [...(H.pick && mineOnly(H.pick) ? [] : [btn('hr-gchip whole', 'data-hrto="all"', esc(th('ho.wholeClass'))), ...H.groups.filter(g => count(g)).map(g => btn('hr-gchip', `data-hrto="group:${esc(g.id)}" style="--gc:${esc(g.color)}"`, `<span class="rm-dot" style="--c:${esc(g.color)}"></span>${esc(groupName(g))}`))]),
    ...(onMine || (H.pick && (H.pick.multi || libPick(H.pick) || H.pick.id.startsWith('R:') || H.pick.id.startsWith('T:task:') || H.pick.id.startsWith('T:gl:') || H.pick.id.startsWith('B:'))) ? [] : [btn('hr-gchip mine', 'data-hrto="me"', `${iconHtml('🧑‍🏫', { size: 14 })} ${esc(th(AREA_ON ? 'area.title' : 'my.title'))}`)])].join('');
  // (a saved board B:<id> and a worksheet W:<id> from My library or the chat's Open in Hub get a tool's bar too)
  const toolPick = !!(H.pick && !AIDE && (H.pick.id.startsWith('T:manip:') || H.pick.id.startsWith('B:') || ((H.pick.id === 'T:figures' || H.pick.id.startsWith('W:')) && D.figures)) && !onMine && !H.pick.multi);
  // a tool picked: its own bar offers Start with my class, so the drawer's Whole class chip and its hint step aside
  $('homeroom')?.classList.toggle('hr-toolpick', toolPick && !el.hidden);
  // (while the class's tool room runs, a Manipulatives tool or a saved board picked shows its bar over the room:
  // homeroom.css .hr-inroom #hr-givebar.hr-giveroom; any other pick waits for the desks to come back)
  el.classList.toggle('hr-giveroom', toolPick && (H.pick.id.startsWith('T:manip:') || H.pick.id.startsWith('B:')));
  if (toolPick) { el.classList.add('hr-givetool'); el.innerHTML = toolBarHtml(chips); return; }
  el.classList.remove('hr-givetool');
  el.innerHTML = H.pick ? `<span class="hr-giveico" aria-hidden="true">${iconHtml(H.pick.icon, { size: 20 })}</span><span class="hr-givet"><b dir="auto">${esc(H.pick.title)}</b> <span>${esc(th(mineOnly(H.pick) ? (AREA_ON ? 'area.tapMine' : 'my.tapMine') : onMine ? 'ho.tapWhere' : AREA_ON ? 'area.tapWhere' : 'my.tapWhere'))}</span></span>
    <span class="hr-giveto">${chips}</span>${btn('btn btn-sm hr-chunk', 'data-hr="unpick"', esc(th('ho.cancel')))}` : '';
}
// A teaching tool's choices in the yellow bar (docs/decisions.md "Hub: Start with my class"), two rows: the tool, one
// sentence and Cancel; then Start with my class (the board becomes its live room, every desk gets it:
// public/js/homeroom-classroom.js), Hand out (a panel under the bar: the groups and My desk; a tap on a desk still hands
// out) and Full page (the tool's own page). Figures shows a worksheet on the class screen (public/js/homeroom-figscreen.js)
// and has no Hand out. Hand out's panel is local state (H.handOpen), shut again when the pick changes. A pick may carry
// its own Full page link (p.full: a saved board, /manipulatives#board/<id>).
const tt = (k, v) => t(`js.homeroom.tool.${k}`, v);
// (chat-assign-hub: a saved board B:<id> starts with my class loaded with it; a worksheet W:<id> is Show on my screen
// with a Hand out of its own, the Whole class chip kept: docs/decisions.md "Chat: one Assign card, Open in Hub")
function toolBarHtml(chips) {
  const p = H.pick, sheetPick = p.id.startsWith('W:'), fig = p.id === 'T:figures' || sheetPick, slug = p.id.startsWith('T:manip:') ? p.id.slice(8) : p.tool || '';
  const href = p.full || (fig ? '/figures' : `/manipulatives#${slug}`);
  // (Start with my class is Whole class for a tool: no Whole class chip; a worksheet keeps it)
  const some = sheetPick ? chips : chips.replace(/<button[^>]*hr-gchip whole[^>]*>[\s\S]*?<\/button>/, '');
  // (while the class's tool room runs the desks are under it: Hand out's panel has the groups and My desk, no tap hint)
  const hands = !fig || sheetPick, open = hands && !!H.handOpen;
  const full = tt('fullPage');
  return `<div class="hr-gtrow"><span class="hr-giveico" aria-hidden="true">${iconHtml(p.icon, { size: 20 })}</span>
    <span class="hr-givet"><b dir="auto">${esc(p.title)}</b> <span>${esc(tt(fig ? 'figLead' : 'startLead'))}</span></span>
    ${btn('btn btn-sm hr-chunk hr-givecancel', 'data-hr="unpick"', esc(th('ho.cancel')))}</div>
    <div class="hr-givechoice${hands ? ' hr-gtho' : ''}">
      ${btn('btn btn-primary hr-chunk hr-startboard', 'data-hr="toolstart"', `${iconHtml(fig ? '📺' : '✦', { size: 18 })} ${esc(tt(fig ? 'figShow' : 'start'))}`)}
      ${!hands ? '' : btn(`btn hr-chunk hr-gthand${open ? ' on' : ''}`, `data-hr="handout" aria-expanded="${open}" aria-controls="hr-gtpanel"`, `${iconHtml('👥', { size: 18 })} <span>${esc(tt('handOut'))}</span> <span class="hr-gtcaret" aria-hidden="true">${open ? '▴' : '▾'}</span>`)}
      <a class="btn hr-chunk hr-givefull" href="${esc(href)}" target="_blank" rel="noopener" aria-label="${esc(full)}">${iconHtml('⤢', { size: 16 })} <span class="hr-gtfull">${esc(full)}</span></a>
    </div>${open ? `<div class="hr-gtpanel" id="hr-gtpanel" role="group" aria-labelledby="hr-gtto">
      <p class="hr-gtto" id="hr-gtto">${esc(tt('handOutTo'))}</p>
      <div class="hr-gtchips"><span class="hr-giveto">${some}</span>${CR && CR.on() ? '' : `<span class="hr-gthint">${iconHtml('👆', { size: 16 })} ${esc(tt('tapDesk'))}</span>`}</div>
    </div>` : ''}`;
}
/** Start with my class / Show on my screen for a pick: a tool's room (a saved board B:<id> loaded into it), Figures'
 *  worksheet list, or one worksheet W:<id> on the class screen. */
function toolStart(p) {
  if (p.id === 'T:figures') { FS.start(); return; }
  if (p.id.startsWith('W:')) { usedMade('worksheet', p.id.slice(2)); FS.showSheet(p.id.slice(2)); return; }
  if (p.id.startsWith('B:')) { usedMade('board', p.id.slice(2)); CR.start({ ...p, id: `T:manip:${p.tool}`, fromBoard: p.id.slice(2) }); return; }
  CR.start(p);
}
/** Hand out a worksheet (W:<id>) to Whole class, a group or a desk: assigned as the worksheet's own Assign does
 *  (POST /api/figures/worksheets/:id/assign, with these students), asked first. */
async function sheetHand(p, to) {
  const who = whoLabel(to);
  if (!who.n && to.kind !== 'all') { toast(th('ho.emptyGroup'), { bad: true }); return; }
  if (!(await ask({ title: th('lib.sheetTitle', { title: p.title }), text: th('lib.sheetText', { who: who.label }), ok: th('lib.sheetOk') }))) return;
  const ids = to.kind === 'all' ? [] : to.kind === 'group' ? H.students.filter(s => H.members[s.id] === to.id).map(s => s.id) : to.kind === 'team' ? (teamById(to.id) || { members: [] }).members : [to.id];
  try {
    await api(`/api/figures/worksheets/${encodeURIComponent(p.id.slice(2))}/assign`, { method: 'POST', body: { classId: D.classId, students: ids } });
    noteRecent(p.id); usedMade('worksheet', p.id.slice(2)); setPick(null); handed(to, {}); pollHandouts();
  } catch (err) { toast(err.message, { bad: true }); }
}
/** A pick that only goes on My desk (Figures: a teacher's tool); every Manipulatives tool ('T:manip:<slug>') and task
 *  ('T:task:<tool>/<key>') hands out. */
const mineOnly = p => !!p && p.id.startsWith('T:') && !p.id.startsWith('T:manip:') && !p.id.startsWith('T:task:') && !p.id.startsWith('T:gl:');
/** A pick from the catalog's My library that only goes on students' desks: an activity ('A:<set>') or a Classroom lesson
 *  plan ('P:<lesson>'); a game of theirs is a game id, as everywhere. */
const libPick = p => !!p && (p.id.startsWith('A:') || p.id.startsWith('P:'));
const pickFrom = b => ({ id: b.dataset.hritem, icon: b.dataset.icon || '🎮', title: b.querySelector('.hr-itemt')?.textContent || '', ...(b.dataset.full ? { full: b.dataset.full } : {}), ...(b.dataset.tool ? { tool: b.dataset.tool } : {}), ...(b.dataset.starts ? { starts: startsFrom(b) } : {}) });
/** A Science or Math Lab activity's parts (server: services/lab-starts.js): { label, choices: [{ value, label }] }. */
const startsFrom = b => { try { const c = JSON.parse(b.dataset.starts); return Array.isArray(c) && c.length ? { label: b.dataset.startl || '', choices: c } : null; } catch { return null; } };
// ---------------------------------------------------------------- lessons (step 2b)
const lessonOfPick = p => (p && p.id.startsWith('L:') ? H.lessons.find(l => l.id === p.id.slice(2)) || null : null);
const lessonCtx = {
  D, H, th, api2: path => api2(path), groupName, gcField, gcPicked, emptyNote, putLabel,
  onLessons: list => { H.lessons = list; if (H.pick && H.pick.id.startsWith('L:') && !lessonOfPick(H.pick)) setPick(null); renderLessons(lessonCtx); },
  onHanded: r => { if (H.pick) noteRecent(H.pick.id); H.ho = hoOf(r); setPick(null); renderDesks(); handed(H.giveTo, r); },
};
/** The groups with students in a target, and how many of them have no group (the lesson sheet's versions by group). */
function groupsIn(to) {
  const ids = to.kind === 'all' ? H.students.map(s => s.id) : to.kind === 'group' ? H.students.filter(s => H.members[s.id] === to.id).map(s => s.id) : to.kind === 'team' ? (teamById(to.id) || { members: [] }).members : [to.id];
  return { groupsIn: H.groups.map(g => ({ g, n: ids.filter(id => H.members[id] === g.id).length })).filter(x => x.n), none: ids.filter(id => !H.groups.some(g => g.id === H.members[id])).length };
}
/** Where a drop or a tap lands: a desk, a group chip or Whole class. */
function targetAt(el) {
  if (!el) return null;
  const chip = el.closest('[data-hrto]');
  if (chip) { const v = chip.dataset.hrto; return v === 'all' ? { kind: 'all' } : v === 'me' ? { kind: 'me' } : { kind: 'group', id: v.slice(6) }; }
  if (el.closest('.hr-tdesk') && !H.seatsOpen) return { kind: 'me' };
  const desk = el.closest('.hr-desk');
  if (!desk || H.seatsOpen) return null;
  return desk.dataset.team ? { kind: 'team', id: desk.dataset.team } : { kind: 'desk', id: desk.dataset.sid };
}
function whoLabel(to) {
  if (to.kind === 'all') return { label: th('ho.wholeClass'), n: H.students.length };
  if (to.kind === 'group') { const g = H.groups.find(x => x.id === to.id); return { label: g ? groupName(g) : '', n: g ? count(g) : 0 }; }
  if (to.kind === 'team') { const tm = teamById(to.id); return { label: tm ? th('team.forNames', { names: teamNames(tm) }) : '', n: tm ? tm.members.length : 0 }; }
  const s = H.students.find(x => x.id === to.id); return { label: s ? s.name : '', n: 1 };
}
/** "Also post to Google Classroom" (step 2c), when this teacher can post to the class's linked Classroom class. Only a
 *  Whole class handout goes there (in Classroom it would reach the whole course), as with Classroom's Assign. */
function gcField(to) {
  if (!D.gc) return '';
  const whole = to.kind === 'all';
  return `<label class="hr-gcalso${whole ? '' : ' off'}"><input type="checkbox" class="hr-gcpost"${whole ? '' : ' disabled'}> <span>${iconHtml('🎓', { size: 18 })} ${esc(th('ho.gcAlso'))}</span></label>
    <p class="small muted hr-seghint">${esc(th(whole ? 'ho.gcHint' : 'ho.gcWholeOnly'))}</p>`;
}
/** After a hand-out (a tap, a drag, Select or the chat): "Handed out to Whole class · See what's assigned", the button
 *  opening the Assigned drawer. Said whoever is in the class or signed in (none: it waits for them). */
function handed(to, r) {
  const who = to ? whoLabel(to).label : '';
  const text = `${who ? th('assigned.handedTo', { who }) : th('assigned.handed')}${r && r.also ? ` · ${r.also}` : ''}`;
  if (AS) AS.toastHanded(text); else toast(text);
}
/** Whole class with nobody in the class yet: a calm note (it waits for whoever joins) and the sheet's button. */
function emptyNote(to, who) { return to.kind === 'all' && !who.n ? `<p class="hr-emptynote" role="note">${iconHtml('🌱', { size: 18 })} ${esc(th('ho.noStudentsYet'))}</p>` : ''; }
function putLabel(to, who) { return to.kind === 'all' && !who.n ? th('ho.putClass') : who.n === 1 && to.kind === 'desk' ? th('ho.putOne') : th('ho.putMany', { count: who.n }); }
function gcPicked(f) { const c = f.querySelector('.hr-gcpost'); return !!(c && c.checked); }
/** The handout sheet (the mockup's "Game · free play"): instructions, Order on the desk, Grade it by, a due day. */
function giveSheet(to) {
  const p = H.pick; if (!p) return;
  // several at once (public/js/homeroom-multi.js): one sheet for all of them
  if (p.multi) { if (to.kind === 'me') { toast(th('ho.multiNotMine')); return; } H.giving = true; renderGivebar(); MS.sheet(to, p.multi); return; }
  if (to.kind === 'me' && p.id.startsWith('R:')) { toast(th('rd.notMine')); return; }
  // a Manipulatives task (docs/decisions.md "Manipulatives: tasks you can practice and assign"): its Preview is on the
  // Manipulatives page; on desks it is a graded lesson of N questions, each student their own
  if (to.kind === 'me' && p.id.startsWith('T:task:')) { toast(th('task.notMine')); return; }
  // a Grammar Lab unit (services/homeroom-handouts.js handOutGrammar): students work through it in Grammar Lab
  if (to.kind === 'me' && p.id.startsWith('T:gl:')) { toast(th('gl.notMine')); return; }
  // My library's activities and lesson plans (services/homeroom-library.js): tried from My library, handed out here
  if (to.kind === 'me' && libPick(p)) { toast(th('lib.notMine')); return; }
  // a saved board (B:<id>) goes on students' desks or starts with the class; a worksheet (W:<id>) is assigned
  if (to.kind === 'me' && p.id.startsWith('B:')) { toast(th('lib.boardNotMine')); return; }
  if (p.id.startsWith('W:') && to.kind !== 'me') { sheetHand(p, to); return; }
  if (to.kind === 'me') { stagePick(p); return; }
  if (mineOnly(p)) { toast(th('my.toolSoon')); return; }
  // a Manipulatives tool (docs/decisions.md "Homeroom: watching desks and the full catalog"): its live room for the class,
  // open practice (no order, grade or due day), the teacher's words on the card
  const tool = p.id.startsWith('T:manip:') ? p.id.slice(8) : p.id.startsWith('B:') ? p.tool || '' : '';
  const fromBoard = p.id.startsWith('B:') ? p.id.slice(2) : '';
  const task = p.id.startsWith('T:task:') ? p.id.slice(7) : '';
  const gl = p.id.startsWith('T:gl:') ? p.id.slice(5) : '';
  const reading = p.id.startsWith('R:');
  // a Classroom lesson plan (My library): assigned as the class page assigns it, so it keeps its own steps and grading
  const plan = p.id.startsWith('P:') ? p.id.slice(2) : '';
  const setId = p.id.startsWith('A:') ? p.id.slice(2) : '';
  const who = whoLabel(to);
  // Whole class works with nobody in the class yet: it waits for whoever joins (the sheet says so).
  if (!who.n && to.kind !== 'all') { toast(th('ho.emptyGroup'), { bad: true }); return; }
  const lesson = lessonOfPick(p);
  if (p.id.startsWith('L:') && !lesson) { setPick(null); return; }
  H.giving = true; H.giveTo = to; renderGivebar();
  if (lesson) { lessonGiveSheet(lessonCtx, lesson, to, who, { ...groupsIn(to), onClose: () => { H.giving = false; renderGivebar(); } }); return; }
  const seg = (name, opts, on) => `<div class="hr-seg" role="radiogroup" aria-labelledby="hrg-${name}">${opts.map(([v, label]) => btn(`hr-segb${v === on ? ' on' : ''}`, `role="radio" aria-checked="${v === on}" data-seg="${name}" data-v="${v}"`, esc(label))).join('')}</div>`;
  const max = D.instructionsMax || 300;
  // One Manipulatives room per class: a tool while another tool's room runs says so up front, with the way to take that
  // one off every desk right there (never a refusal at Put on desks)
  const busy = () => { const rm = H.ho.room; return tool && rm && rm.tool !== tool ? rm : null; };
  const busyHtml = () => { const rm = busy(); if (!rm) return '';
    return `<div class="hr-onetool" role="note">${iconHtml(rm.icon, { size: 20 })}<p>${esc(th(rm.handout ? 'ho.oneToolBusy' : 'ho.oneToolRoom', { tool: rm.title, next: p.title }))}</p>
      ${rm.handout ? btn('btn btn-sm', `data-give="takeoff" data-id="${esc(rm.handout)}"`, `${iconHtml('🗑️', { size: 16 })} ${esc(th('ho.takeOffAll'))}`) : btn('btn btn-sm', `data-give="room" data-id="${esc(rm.session)}"`, `${iconHtml('🧮', { size: 16 })} ${esc(th('ho.openThatRoom'))}`)}</div>`; };
  const sh = sheet({
    title: `${p.icon} ${th('ho.title', { game: p.title, who: who.label })}`,
    onClose: () => { H.giving = false; renderGivebar(); },
    content: `<form class="hr-giveform" novalidate><p class="hr-eyebrow">${esc(tool ? tw('toolEyebrow') : task ? th('task.eyebrow') : gl ? th('gl.eyebrow') : plan ? th('lib.planEyebrow') : th(reading ? 'rd.eyebrow' : 'ho.eyebrow'))}</p><p class="small muted">${esc(tool ? tw('toolLead') : task ? th('task.lead') : gl ? th('gl.lead') : plan ? th('lib.planLead') : th(reading ? (p.id === 'R:' ? 'rd.leadAny' : 'rd.leadBook') : 'ho.lead'))}</p>${emptyNote(to, who)}<div class="hr-onetoolbox">${busyHtml()}</div>
      ${p.starts && !setId && !tool && !task && !gl && !plan && !reading ? `<label class="hr-label" for="hr-start">${esc(p.starts.label)}</label><select class="input hr-start" id="hr-start">${p.starts.choices.map(c => `<option value="${esc(c.value)}">${esc(c.label)}</option>`).join('')}</select>` : ''}
      ${task ? `<label class="hr-label" for="hr-tcount">${esc(th('task.count'))}</label><input class="input hr-tcount" id="hr-tcount" type="number" min="1" max="10" value="5" inputmode="numeric">
      <p class="small muted hr-seghint">${esc(th('task.countHint'))} <a href="/manipulatives#practice/${esc(task)}" target="_blank" rel="noopener">${esc(th('task.preview'))}</a></p>` : ''}
      ${plan ? `${dueField('hrg')}${gcField(to)}` : `<label class="hr-label" for="hr-ins">${esc(th('ho.instructions'))}</label>
      <textarea class="input hr-ins" id="hr-ins" rows="3" maxlength="${max}" placeholder="${esc(th('ho.instructionsPh'))}"></textarea>
      <p class="small muted hr-count" id="hr-inscount" aria-live="polite">${esc(th('ho.left', { count: max }))}</p>`}
      ${tool || plan ? '' : `<p class="hr-label" id="hrg-order">${esc(th('ho.order'))}</p>${seg('order', [['in', th('ho.inOrder')], ['any', th('ho.anyOrder')]], 'in')}
      <p class="small muted hr-seghint" id="hr-orderhint">${esc(th('ho.inOrderHint'))}</p>
      <p class="hr-label" id="hrg-grade">${esc(th('ho.grade'))}</p>${seg('grade', [['score', th('ho.score')], ['completion', th('ho.completion')], ['none', th('ho.notGraded')]], task ? 'score' : 'completion')}
      <p class="small muted hr-seghint" id="hr-gradehint">${esc(th(task ? 'ho.taskScoreHint' : 'ho.completionHint'))}</p>
      ${dueField('hrg')}
      ${gcField(to)}`}
      <p class="err" id="hr-giveerr" aria-live="polite"></p>
      <div class="row hr-giveacts">${btn('btn', 'data-give="cancel"', esc(th('ho.cancel')))}<button class="btn btn-primary hr-giveok" type="submit">${esc(putLabel(to, who))}</button></div></form>`,
  });
  const f = sh.el.querySelector('form'), val = { order: 'in', grade: task ? 'score' : 'completion' };
  const hints = { in: 'inOrderHint', any: 'anyOrderHint', score: 'scoreHint', completion: 'completionHint', none: 'notGradedHint' };
  // Reading (step 4b): Completion is the whole routine; Score is the quiz's % right
  if (task) hints.score = 'taskScoreHint';
  if (reading) { hints.score = 'rdScoreHint'; hints.completion = 'rdCompletionHint'; f.querySelector('#hr-gradehint').textContent = th('ho.rdCompletionHint'); }
  if (tool) val.tool = tool;
  const ins = f.querySelector('#hr-ins') || { value: '', focus() {}, addEventListener() {} }, dueOf = wireDue(f);
  // (a lesson plan is due on a day: Classroom's due, with no time)
  if (plan) { const tm = f.querySelector('.hr-duetime'); if (tm) tm.closest('label').hidden = true; }
  ins.addEventListener('input', () => { f.querySelector('#hr-inscount').textContent = th('ho.left', { count: Math.max(0, max - ins.value.length) }); });
  f.addEventListener('click', e => {
    const b = e.target.closest('[data-seg]');
    if (b && b.dataset.seg) {
      val[b.dataset.seg] = b.dataset.v;
      for (const x of f.querySelectorAll(`[data-seg="${b.dataset.seg}"]`)) { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); }
      f.querySelector(b.dataset.seg === 'order' ? '#hr-orderhint' : '#hr-gradehint').textContent = th(`ho.${hints[b.dataset.v]}`);
      return;
    }
    if (e.target.closest('[data-give="cancel"]')) sh.close();
    const off = e.target.closest('[data-give="takeoff"]');
    if (off) {
      off.disabled = true;
      api(api2(`handouts/${encodeURIComponent(off.dataset.id)}/remove`), { method: 'POST', body: {} })
        .then(r => { H.ho = hoOf(r); renderDesks(); toast(r.toast); f.querySelector('.hr-onetoolbox').innerHTML = busyHtml(); f.querySelector('.hr-giveok').disabled = !!busy(); })
        .catch(err => { off.disabled = false; f.querySelector('#hr-giveerr').textContent = err.message; });
      return;
    }
    const rm = e.target.closest('[data-give="room"]'); if (rm) { sh.close(); PL.open(`lk:${rm.dataset.id}`); }
  });
  f.querySelector('.hr-giveok').disabled = !!busy();
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const ok = f.querySelector('.hr-giveok'); ok.disabled = true;
    try {
      const common = tool ? { to, instructions: ins.value } : { to, instructions: ins.value, order: val.order, grade: val.grade, ...dueOf(), gcPost: gcPicked(f) };
      const r = await api(api2('handouts'), { method: 'POST', body: plan ? { planId: plan, to, dueAt: dueOf().dueAt || null, gcPost: gcPicked(f) } : setId ? { setId, ...common } : tool ? { tool, ...(fromBoard ? { fromBoard } : {}), ...common } : task ? { task, count: +f.querySelector('#hr-tcount').value || 5, ...common } : gl ? { grammar: gl, ...common } : reading ? { reading: true, bookId: p.id.slice(2), ...common } : { gameId: p.id, ...(f.querySelector('#hr-start') && f.querySelector('#hr-start').value ? { start: f.querySelector('#hr-start').value } : {}), ...common } });
      noteRecent(p.id); usedMade(fromBoard ? 'board' : 'game', fromBoard || p.id); H.ho = hoOf(r); sh.close(); setPick(null); renderDesks(); handed(to, r);
    } catch (err) { f.querySelector('#hr-giveerr').textContent = err.message; ok.disabled = false; }
  });
  requestAnimationFrame(() => ins.focus());
}
/** Reading (step 4b): "Choose a book" opens the Story Library's books (the class's grade first); a book picked is
 *  handed out like a game (tap a desk, a group or Whole class). */
function bookSheet() {
  const sh = sheet({ title: `📚 ${th('rd.chooseTitle')}`, content: `<div class="hr-booksheet"><p class="small muted">${esc(th('rd.chooseLead'))}</p><div id="hr-bookpick"></div></div>` });
  sh.el.classList.add('hr-booksheetwrap');
  bookPicker(sh.el.querySelector('#hr-bookpick'), { grade: D.libraryGrade || null, pickLabel: b => th('rd.pickLabel', { title: b.title }),
    onPick: b => { sh.close(); if (H.seatsOpen) openSeats(false); setPick({ id: `R:${b.id}`, icon: '📖', title: b.title }); } });
}
/** Clicks for handing out; true when it took the click. */
function giveClick(e) {
  const item = e.target.closest('[data-hritem]');
  if (item) { if (H.drag && H.drag.dropped) { H.drag = null; return true; } const p = pickFrom(item); setPick(H.pick && H.pick.id === p.id ? null : p); return true; }
  if (e.target.closest('[data-hr="unpick"]')) { setPick(null); return true; }
  if (e.target.closest('[data-hr="handout"]') && H.pick) { H.handOpen = !H.handOpen; renderGivebar(); $('hr-givebar').querySelector('[data-hr="handout"]')?.focus(); return true; }
  if (e.target.closest('[data-hr="toolstart"]') && H.pick) { const p = H.pick; setPick(null); toolStart(p); return true; }
  const sc = e.target.closest('[data-hrstaged]');
  if (sc && H.drag && H.drag.dropped) { H.drag = null; return true; }
  if (sc && !H.pick) { stagedMenu(sc.dataset.hrstaged); return true; }
  if (e.target.closest('[data-hrstagedall]') && !H.pick) { stagedList(); return true; }
  const lm = e.target.closest('[data-hrlmore]'); if (lm) { lessonMenu(lessonCtx, lm.dataset.hrlmore); return true; }
  if (e.target.closest('[data-hr="build"]')) { openBuilder(lessonCtx); return true; }
  const ho = e.target.closest('[data-hrho]'), more = e.target.closest('[data-hrdesk]'), tcard = e.target.closest('[data-hrteam]');
  if (H.pick && !H.seatsOpen) {
    const to = targetAt(e.target);
    if (to) { giveSheet(to); return true; }
  } else if (e.target.closest('[data-hrto]')) { toast(th('ho.pickFirst')); return true; }
  else if (e.target.closest('.hr-tdesk') && !H.seatsOpen && !e.target.closest('button, a')) { toast(th('my.pickFirst')); return true; }
  const dmenu = e.target.closest('[data-hrdmenu]');
  if (dmenu) { HLP.deskMenu(dmenu.dataset.hrdmenu); return true; }
  if (ho) { deskSheet(ho.dataset.sid, ho.dataset.hrho); return true; }
  if (tcard) { teamSheet(tcard.dataset.hrteam); return true; }
  if (more && more.classList.contains('hr-tname')) { HLP.deskMenu(more.dataset.hrdesk); return true; }
  if (more) { deskSheet(more.dataset.hrdesk); return true; }
  return false;
}
// Dragging a game, lesson, tool or book onto My desk, a desk, a team desk, a group chip or Whole class (docs/decisions.md
// "Homeroom: touch drag, eraser, resizable area, the whole board"): pointer events for every pointer (iOS Safari has no
// HTML drag and drop for this), a ghost under the finger or the pointer, the target outlined, and the board panning by
// itself near its edges. A mouse or a pen drags at once. A finger in the panel waits for a short hold, or for a clear
// move across the way the panel scrolls (up out of a phone's sideways strip, sideways out of the tall panel): a move
// the way it scrolls is a scroll (the browser takes the finger: pointercancel), so a sideways swipe still scrolls the
// strip. A card on My desk sits on the board, so a finger drags it at once (dragStaged). A tap still picks.
const HOLD_MS = 280, EDGE = 48, PAN_SPEED = 16;
function dragStart(e) {
  const item = e.target.closest('[data-hritem]');
  if (!item || e.button > 0 || H.seatsOpen || AIDE || (H.drag && !H.drag.dropped)) return;
  const touch = e.pointerType === 'touch';
  // (the phone's Find lessons sheet, public/js/homeroom-catalog.js: it scrolls up and down, and steps aside once a drag
  // starts so the board shows; it closes at the drop)
  const sheetBg = item.closest('.sheet-bg');
  H.drag = { p: (MS.has(item.dataset.hritem) && MS.pick()) || pickFrom(item), sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, id: e.pointerId, ghost: null, dropped: false, touch, armed: !touch, strip: false, sheetBg, v: { x: 0, y: 0 } };
  if (touch) H.drag.hold = setTimeout(() => { const d = H.drag; if (d && d.id === e.pointerId && !d.ghost && !d.dropped) { d.armed = true; lift(d); } }, HOLD_MS);
}
function stagedDragStart(e) {
  const card = e.target.closest('[data-hrstaged]');
  if (!card || e.button > 0 || H.seatsOpen || (H.drag && !H.drag.dropped)) return;
  const x = stagedById(card.dataset.hrstaged); if (!x || x.tool) return;
  H.drag = { p: pickOfStaged(x), sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, id: e.pointerId, ghost: null, dropped: false, staged: true, touch: e.pointerType === 'touch', armed: true, v: { x: 0, y: 0 } };
}
/** The drag starts: the ghost, the item picked (the yellow bar and its chips show), the board's targets outlined. */
function lift(d) {
  d.ghost = document.createElement('div'); d.ghost.className = `hr-ghost${d.touch ? ' touch' : ''}`; d.ghost.setAttribute('aria-hidden', 'true');
  d.ghost.innerHTML = `${iconHtml(d.p.icon, { size: 18 })}<span dir="auto">${esc(d.p.title)}</span>`; document.body.appendChild(d.ghost);
  $('homeroom').classList.add('hr-dragging');
  if (d.sheetBg) { d.sheetBg.style.visibility = 'hidden'; d.sheetBg.style.pointerEvents = 'none'; }
  setPick(d.p); placeGhost(d); markTarget(d);
}
// (a finger: the ghost above it, where the finger does not cover it)
function placeGhost(d) { if (d.ghost) d.ghost.style.transform = d.touch ? `translate(${d.x - 24}px, ${d.y - 64}px)` : `translate(${d.x + 12}px, ${d.y + 12}px)`; }
function targetUnder(d) {
  const under = document.elementFromPoint(d.x, d.y);
  return under && (under.closest('[data-hrto]') || under.closest('.hr-desk') || (d.staged ? null : under.closest('.hr-tdesk')));
}
function markTarget(d) {
  const at = targetUnder(d);
  for (const el of document.querySelectorAll('.hr-droptarget')) if (el !== at) el.classList.remove('hr-droptarget');
  if (at) at.classList.add('hr-droptarget');
}
/** The Find lessons sheet a drag came from: closed once the item is dropped (or back if nothing was dragged). */
function sheetDone(d) { if (d.sheetBg && d.sheetBg.isConnected) { if (d.ghost) d.sheetBg.querySelector('.close')?.click(); else { d.sheetBg.style.visibility = ''; d.sheetBg.style.pointerEvents = ''; } } }
/** A drag out of a floating drawer ended: the drawer, hidden while it went on, shuts. */
function drawerBack() {
  const root = $('homeroom'); if (!root.classList.contains('hr-drawer-away')) return;
  root.classList.remove('hr-drawer-away'); if (HUB) HUB.set('', { save: false });
}
function cancelDrag() {
  const d = H.drag; if (!d) return;
  clearTimeout(d.hold); sheetDone(d); d.ghost?.remove(); H.drag = null; $('homeroom').classList.remove('hr-dragging'); drawerBack();
  for (const el of document.querySelectorAll('.hr-droptarget')) el.classList.remove('hr-droptarget');
}
/** Near the free part of the board's edges (not over the panel or the bars), the board pans toward that edge. */
let panRaf = null;
function autoPan(d) {
  const r = board.getBoundingClientRect(), fb = freeBox(), L = r.left + fb.left, T = r.top + fb.top, R = L + fb.w, B = T + fb.h;
  let vx = 0, vy = 0;
  if (d.x >= L && d.x <= R && d.y >= T && d.y <= B) {
    if (d.x < L + EDGE) vx = PAN_SPEED * (1 - (d.x - L) / EDGE); else if (d.x > R - EDGE) vx = -PAN_SPEED * (1 - (R - d.x) / EDGE);
    if (d.y < T + EDGE) vy = PAN_SPEED * (1 - (d.y - T) / EDGE); else if (d.y > B - EDGE) vy = -PAN_SPEED * (1 - (B - d.y) / EDGE);
  }
  // (only once the pointer rests near the edge a moment: passing through on the way to a desk pans nothing)
  if (vx || vy) d.edgeAt = d.edgeAt || Date.now(); else d.edgeAt = 0;
  d.v = { x: vx, y: vy };
  if ((vx || vy) && !panRaf) panRaf = requestAnimationFrame(panStep);
}
const EDGE_WAIT = 350;
function panStep() {
  panRaf = null;
  const d = H.drag; if (!d || !d.ghost || d.dropped || !(d.v.x || d.v.y)) return;
  if (Date.now() - d.edgeAt >= EDGE_WAIT) { H.view.x += d.v.x; H.view.y += d.v.y; applyView(); markTarget(d); }
  panRaf = requestAnimationFrame(panStep);
}
function dragMove(e) {
  const d = H.drag; if (!d || d.dropped || e.pointerId !== d.id) return;
  d.x = e.clientX; d.y = e.clientY;
  if (!d.ghost) {
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (Math.abs(dx) + Math.abs(dy) < (d.touch ? 10 : 8)) return;
    if (!d.armed) {
      // a finger before the hold: across the panel's scrolling drags, along it scrolls (and is let go)
      const along = d.strip ? Math.abs(dx) : Math.abs(dy), across = d.strip ? Math.abs(dy) : Math.abs(dx);
      if (across > along * 1.2) d.armed = true; else { cancelDrag(); return; }
    }
    lift(d);
  }
  placeGhost(d); markTarget(d); autoPan(d);
}
function dragEnd(e) {
  const d = H.drag; if (!d || d.dropped || (e.pointerId !== undefined && e.pointerId !== d.id)) return;
  clearTimeout(d.hold);
  if (!d.ghost) { H.drag = null; return; }
  sheetDone(d); d.ghost.remove(); d.dropped = true; d.v = { x: 0, y: 0 }; drawerBack();
  $('homeroom').classList.remove('hr-dragging');
  for (const el of document.querySelectorAll('.hr-droptarget')) el.classList.remove('hr-droptarget');
  H.justPanned = false;
  setTimeout(() => { if (H.drag === d) H.drag = null; }, 400);
  if (e.type !== 'pointerup') { setPick(null); return; }
  // held and let go where it started: picked, as a tap picks it (the tap's click may not come after a long press)
  if (d.touch && !d.staged && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 12) { if (!MS.on()) setPick(d.p); else setPick(null); return; }
  // a selection dropped on a desk, a team, a group or Whole class: all of them, with the sheet's defaults
  if (d.p.multi) { const at = targetAt(document.elementFromPoint(e.clientX, e.clientY)); if (at && at.kind !== 'me') MS.direct(at, d.p.multi); else { setPick(null); if (at) toast(th('ho.multiNotMine')); } return; }
  const to = targetAt(document.elementFromPoint(e.clientX, e.clientY));
  // a card dragged off My desk and dropped back on it: nothing to do
  if (to && !(d.staged && to.kind === 'me')) giveSheet(to); else setPick(null);
}
/** A desk's handouts: each with its state and instructions, and Remove from this desk / from every desk. */
function deskSheet(sid, first = null) {
  const s = H.students.find(x => x.id === sid); if (!s) return;
  // a Manipulatives tool on the desk: open practice in its room (Open the room as its host), Remove from this desk or
  // from every desk (docs/decisions.md "Homeroom: QA fixes for Manipulatives in Homeroom")
  const toolItem = x => `<li class="hr-ditem hr-dtool${x.id === first ? ' first' : ''}"><div class="hr-dhead"><span class="hr-cico" aria-hidden="true">${iconHtml(x.icon, { size: 20 })}</span><b dir="auto">${esc(x.title)}</b>
      <span class="hr-dstate">${esc(th('ho.toolState'))}</span></div>${x.instructions ? `<p class="hr-dins" dir="auto">${esc(x.instructions)}</p>` : ''}
      <p class="small muted">${esc([th('ho.toolMeta'), x.ids ? th('ho.onDesks', { count: x.students }) : th('ho.wholeClass'), th(x.open ? 'ho.roomOpen' : 'ho.roomClosed')].join(' · '))}</p>
      ${AIDE ? '' : `<div class="row">${x.open ? btn('btn btn-sm', `data-hrroom="${esc(x.session)}"`, `${iconHtml('🧮', { size: 16 })} ${esc(th('ho.openRoom'))}`) : ''}${btn('btn btn-sm', `data-rm="${esc(x.id)}"`, `${iconHtml('↩️', { size: 16 })} ${esc(th('ho.removeOne', { name: s.name }))}`)}${btn('btn btn-sm btn-danger', `data-rmall="${esc(x.id)}"`, `${iconHtml('🗑️', { size: 16 })} ${esc(th('ho.removeAll'))}`)}</div>`}</li>`;
  const draw = () => {
    const cards = cardsOf(sid), tools = toolsOf(sid);
    return cards.length || tools.length ? `<ol class="plain hr-dlist">${cards.map(x => { const h = handout(x.id); return `<li class="hr-ditem${x.id === first ? ' first' : ''}${x.done ? ' done' : ''}">
      <div class="hr-dhead"><span class="hr-cico" aria-hidden="true">${iconHtml(h.icon, { size: 20 })}</span><b dir="auto">${esc(h.title)}</b>
        <span class="hr-dstate">${esc(x.done ? th('ho.done') : x.locked ? th('ho.later') : x.pct ? th('ho.pct', { pct: x.pct }) : th('ho.notStarted'))}${x.late ? ` <span class="hr-afterdue">${esc(afterDue())}</span>` : ''}</span></div>
      ${h.instructions ? `<p class="hr-dins" dir="auto">${esc(h.instructions)}</p>` : ''}${x.rd ? rdBlock(x, sid, s.name) : ''}
      <p class="small muted">${esc([...(h.lesson ? [th('ho.lesson'), ...(h.version ? [th('ho.version', { name: h.version })] : [])] : []), th(h.inOrder ? 'ho.inOrder' : 'ho.anyOrder'), th(`ho.${{ score: 'score', completion: 'completion', none: 'notGraded' }[h.grade]}`), h.target === 'all' ? th('ho.wholeClass') : th('ho.onDesks', { count: h.students }), h.due ? dueLabel(h.due, h.dueMin) : '', x.score !== null && x.score !== undefined ? th('ho.best', { score: x.score }) : ''].filter(Boolean).join(' · '))}</p>
      ${x.done ? fbBlock(x, edit === x.id) : ''}
      ${!AIDE && H.simples && H.simples[x.id] ? `<p class="hr-dsimple" dir="auto"><b>${iconHtml('✏️', { size: 14 })} ${esc(th('helpers.simpler'))}:</b> ${esc(H.simples[x.id])}</p>` : ''}
      ${h.cls ? `<p class="small hr-dcls">${iconHtml('📌', { size: 14 })} ${esc(th('ho.fromClassroom'))}</p>` : ''}
      <div class="row">${x.done && edit !== x.id && !h.page ? btn('btn btn-sm', `data-fbedit="${esc(x.id)}"`, `${iconHtml('💬', { size: 16 })} ${esc(th(x.fb ? 'feedback.edit' : 'feedback.add'))}`) : ''}${AIDE || h.cls ? '' : `${btn('btn btn-sm', `data-simpler="${esc(x.id)}"`, `${iconHtml('✏️', { size: 16 })} ${esc(th('helpers.simpler'))}`)}${btn('btn btn-sm', `data-rm="${esc(x.id)}"`, `${iconHtml('↩️', { size: 16 })} ${esc(th('ho.removeOne', { name: s.name }))}`)}${btn('btn btn-sm btn-danger', `data-rmall="${esc(x.id)}"`, `${iconHtml('🗑️', { size: 16 })} ${esc(th('ho.removeAll'))}`)}`}</div></li>`; }).join('')}${tools.map(toolItem).join('')}</ol>`
      : `<p class="muted">${esc(th('emptyDesk'))}</p>`;
  };
  // A Reading handout (step 4b): the book, the step, the quiz's result, and its 3 notes (a page of the student's notebook,
  // read only; never for an aide).
  const rdBlock = (x) => {
    const rd = x.rd, bk = rd.book;
    return `<div class="hr-drd">${bk ? `<img src="${esc(bk.cover)}" alt="" width="64" height="48" loading="lazy">` : ''}<p><b dir="auto">${esc(bk ? bk.title : th('rd.noBook'))}</b><span class="small">${esc(x.done ? th('ho.done') : rdStep(rd))}${rd.total ? ` · ${esc(th('rd.quizScore', { right: rd.right, total: rd.total }))}` : ''}</span></p>
      ${rd.notes && !AIDE ? btn('btn btn-sm', `data-rdnotes="${esc(rd.notes)}"`, `${iconHtml('📒', { size: 16 })} ${esc(th('rd.readNotes'))}`) : ''}</div>`;
  };
  // A comment and a sticker on a finished card (step 2c): shown, or the little editor (one at a time).
  let edit = null, pickSt = '';
  const fbBlock = (x, editing) => {
    const f = x.fb || null;
    if (!editing) return f ? `<div class="hr-fbshow">${f.src ? `<img src="${esc(f.src)}" alt="${esc(((D.stickers || []).find(z => z.k === f.sticker) || {}).label || '')}" width="48" height="48">` : ''}${f.comment ? `<p dir="auto">${esc(f.comment)}</p>` : ''}</div>` : '';
    const max = D.commentMax || 140;
    return `<div class="hr-fbedit" data-fbbox="${esc(x.id)}"><label class="hr-label" for="hr-fbc">${esc(th('feedback.comment'))}</label>
      <textarea class="input hr-fbc" id="hr-fbc" rows="2" maxlength="${max}" placeholder="${esc(th('feedback.commentPh'))}">${esc(f ? f.comment : '')}</textarea>
      <p class="hr-label" id="hr-fbsl">${esc(th('feedback.sticker'))}</p>
      <div class="hr-stickers" role="radiogroup" aria-labelledby="hr-fbsl">${btn(`hr-st none${!pickSt ? ' on' : ''}`, `role="radio" aria-checked="${!pickSt}" data-fbst=""`, esc(th('feedback.noSticker')))}${(D.stickers || []).map(st => btn(`hr-st${pickSt === st.k ? ' on' : ''}`, `role="radio" aria-checked="${pickSt === st.k}" data-fbst="${esc(st.k)}" aria-label="${esc(st.label)}"`, `<img src="${esc(st.src)}" alt="" width="44" height="44" loading="lazy">`)).join('')}</div>
      <p class="small muted">${esc(th('feedback.private'))}</p><p class="err" id="hr-fberr" aria-live="polite"></p>
      <div class="row">${btn('btn btn-sm', 'data-fbcancel', esc(th('ho.cancel')))}${f ? btn('btn btn-sm', `data-fbclear="${esc(x.id)}"`, esc(th('feedback.remove'))) : ''}${btn('btn btn-sm btn-primary', `data-fbsave="${esc(x.id)}"`, esc(th('save')))}</div></div>`;
  };
  const sh = sheet({ title: `🎒 ${th('deskOf', { name: s.name })}`, content: `<div class="row hr-dsupbtn">${btn('btn btn-sm', 'data-dsup', `${iconHtml('🧩', { size: 16 })} ${esc(th('helpers.supports'))}`)}</div><div class="hr-dsheet">${draw()}</div>` });
  sh.el.querySelector('[data-dsup]').addEventListener('click', () => { sh.close(); HLP.deskMenu(sid); });
  const box = sh.el.querySelector('.hr-dsheet');
  box.querySelector('.hr-ditem.first')?.scrollIntoView({ block: 'nearest' });
  const saveFb = async (id, comment, sticker) => {
    try {
      const r = await api(api2(`handouts/${encodeURIComponent(id)}/feedback`), { method: 'POST', body: { studentId: sid, comment, sticker } });
      H.ho = hoOf(r); edit = null; renderDesks(); box.innerHTML = draw(); toast(r.toast);
    } catch (err) { const el = box.querySelector('#hr-fberr'); if (el) el.textContent = err.message; else toast(err.message, { bad: true }); }
  };
  box.addEventListener('click', async e => {
    const rn = e.target.closest('[data-rdnotes]');
    if (rn) { sh.close(); import(`/js/notebook.js${new URL(import.meta.url).search}`).then(m => m.viewNotebook(sid, s.name, { page: rn.dataset.rdnotes, classId: D.classId })).catch(() => toast(t('js.app.wentWrong'))); return; }
    const fe = e.target.closest('[data-fbedit]');
    if (fe) { edit = fe.dataset.fbedit; const x = cardsOf(sid).find(c => c.id === edit); pickSt = (x && x.fb && x.fb.sticker) || ''; box.innerHTML = draw(); box.querySelector('#hr-fbc')?.focus(); return; }
    const st = e.target.closest('[data-fbst]');
    if (st) { pickSt = st.dataset.fbst; for (const b of box.querySelectorAll('[data-fbst]')) { const on = b === st; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); } return; }
    if (e.target.closest('[data-fbcancel]')) { edit = null; box.innerHTML = draw(); return; }
    const fs = e.target.closest('[data-fbsave]'); if (fs) { saveFb(fs.dataset.fbsave, box.querySelector('#hr-fbc')?.value || '', pickSt); return; }
    const fc = e.target.closest('[data-fbclear]'); if (fc) { saveFb(fc.dataset.fbclear, '', ''); return; }
    const sp = e.target.closest('[data-simpler]'); if (sp) { sh.close(); HLP.simplerSheet(handout(sp.dataset.simpler)); return; }
    const rr = e.target.closest('[data-hrroom]'); if (rr) { sh.close(); PL.open(`lk:${rr.dataset.hrroom}`); return; }
    const one = e.target.closest('[data-rm]'), all = e.target.closest('[data-rmall]'); if (!one && !all) return;
    const id = (one || all).dataset[one ? 'rm' : 'rmall'];
    if (all && !(await ask({ title: th('ho.removeAll'), text: th('ho.removeAllConfirm', { title: handout(id)?.title || toolById(id)?.title || '' }), ok: th('ho.removeAll') }))) return;
    try {
      const r = await api(api2(`handouts/${encodeURIComponent(id)}/remove`), { method: 'POST', body: one ? { studentId: sid } : {} });
      H.ho = hoOf(r); renderDesks(); box.innerHTML = draw(); toast(r.toast);
    } catch (err) { toast(err.message, { bad: true }); }
  });
}
/** A team desk's sheet: its members, each opening their own desk's sheet (their handouts, comments and stickers). */
function teamSheet(id) {
  const tm = teamById(id); if (!tm) return;
  const sh = sheet({ title: `🤝 ${th('team.deskOf', { names: teamNames(tm) })}`, content: `<div class="hr-dsheet"><p class="small muted">${esc(th('team.sheetLead'))}</p><ul class="plain hr-tlist">${tm.members.map(sid => {
    const cards = cardsOf(sid), done = cards.filter(x => x.done).length;
    return `<li>${btn('btn hr-chunk hr-tmember', `data-tm="${esc(sid)}"`, `<bdi>${esc(nameOfId(sid))}</bdi> <span class="small muted">${esc(th('team.doneOf', { done, n: cards.length }))}</span>`)}</li>`; }).join('')}</ul></div>` });
  sh.el.addEventListener('click', e => { const b = e.target.closest('[data-tm]'); if (b) { sh.close(); deskSheet(b.dataset.tm); } });
}
// The desks' progress, asked for every so often while the page is open (faster while class is live), never while hidden.
let pollTimer = null;
const pollEvery = () => (H.live ? 8000 : 20000);
async function pollHandouts() {
  clearTimeout(pollTimer); pollTimer = null;
  if (document.hidden || H.away) return;
  // while live the board's 2 s pulse brings the handouts whenever they change (public/js/homeroom-live.js)
  if (LV.polling()) { pollTimer = setTimeout(pollHandouts, pollEvery()); return; }
  try {
    const r = await api(api2('handouts'), { background: true });
    const ho = hoOf(r); if (JSON.stringify(ho) !== JSON.stringify(H.ho)) { H.ho = ho; renderDesks(); renderLive(); }
  } catch { /* try again later */ }
  pollTimer = setTimeout(pollHandouts, pollEvery());
}

// ---------------------------------------------------------------- input
const UI = 'button, a, input, select, textarea, label, .hr-panel, .hr-drawer, .hr-dock, .hr-seatbar, .rm-float, .rm-menu, .hr-seltools, .hr-pop';
const PEN_UI = '.hr-panel, .hr-drawer, .hr-dock, .hr-seatbar, .rm-float, .rm-menu, .hr-seltools, .hr-pop, .hr-penbar, .hr-givebar, .hr-fl, .hr-outnotes, .hr-plan, .hr-player';
function down(e) {
  H.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (H.pointers.size === 2) { if (H.gesture && (H.gesture.kind === 'ink' || H.gesture.kind === 'bink' || H.gesture.kind === 'erase')) inkCancel(H.gesture); const [a, b] = [...H.pointers.values()]; H.gesture = { kind: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 }; return; }
  if (H.pointers.size > 2) return;
  // The pen draws anywhere on the board, over the desks too (one finger draws; two pan and zoom). Only the floating
  // tools and menus keep their presses.
  if (H.mode === 'pen' && e.button === 0 && !AIDE && !H.seatsOpen && !e.target.closest(PEN_UI)) {
    ed.clear(); e.preventDefault();
    const at = inArea(e.clientX, e.clientY);
    if (at) { if (ed.penStart(at)) { H.gesture = { kind: 'ink' }; board.setPointerCapture(e.pointerId); } return; }
    if (inkStart(onBoard(e.clientX, e.clientY))) { H.gesture = { kind: 'bink' }; board.setPointerCapture(e.pointerId); }
    return;
  }
  if (H.mode === 'erase' && e.button === 0 && !AIDE && !H.seatsOpen && !e.target.closest(PEN_UI)) {
    ed.clear(); e.preventDefault(); remember(); H.eraseFull = false;
    const p = toWorld(e.clientX, e.clientY);
    H.gesture = { kind: 'erase', last: p, changed: eraseAlong([p]) };
    eraserCursor(e); board.setPointerCapture(e.pointerId); return;
  }
  if (e.target.closest(UI)) return;
  // the teacher's area's edges and corners resize it (Select only)
  const fh = e.target.closest('[data-hrframe]');
  if (fh && !AIDE && !H.seatsOpen && H.mode === 'move') {
    ed.clear(); remember();
    H.gesture = { kind: 'frame', h: fh.dataset.hrframe, sx: e.clientX, sy: e.clientY, f0: { ...H.frame }, moved: false };
    board.setPointerCapture(e.pointerId); e.preventDefault(); return;
  }
  // a card on My desk is dragged (any pointer, a finger too: dragStaged), not the board under it
  if (e.target.closest('[data-hrstaged]') && !H.seatsOpen) return;
  const desk = e.target.closest('.hr-desk');
  if (H.seatsOpen && desk && desk.dataset.team) {
    const tm = teamById(desk.dataset.team); if (!tm || H.teamPick) return;
    H.deskSel = `team:${tm.id}`; for (const d of worldEl.querySelectorAll('.hr-desk.sel')) d.classList.remove('sel'); desk.classList.add('sel');
    H.gesture = { kind: 'team', id: tm.id, sx: e.clientX, sy: e.clientY, x0: tm.x, y0: tm.y, moved: false };
    board.setPointerCapture(e.pointerId); e.preventDefault(); return;
  }
  if (H.seatsOpen && desk) {
    const sid = desk.dataset.sid, p = H.seats[sid] || { x: 0, y: 0 };
    H.deskSel = sid; for (const d of worldEl.querySelectorAll('.hr-desk.sel')) d.classList.remove('sel'); desk.classList.add('sel');
    H.gesture = { kind: 'desk', sid, sx: e.clientX, sy: e.clientY, x0: p.x, y0: p.y, moved: false };
    board.setPointerCapture(e.pointerId); e.preventDefault(); return;
  }
  // a note, a text box or a shape goes anywhere on the board (the pen chose above: the area's own line or board ink)
  const at = AIDE || H.mode === 'move' ? null : boardFrac(e.clientX, e.clientY);
  if (at && !H.seatsOpen && H.mode !== 'move') {
    ed.clear();
    if (H.mode === 'pen') { if (ed.penStart(at)) { H.gesture = { kind: 'ink' }; board.setPointerCapture(e.pointerId); } return; }
    if (H.mode === 'note' || H.mode === 'text') {
      if (H.ann[H.mode === 'note' ? 'notes' : 'texts'].length >= MAX[H.mode]) { toast(th('tooMany'), { bad: true }); return; }
      const k = H.mode; backToSelect(); ed.add(k, at); H.justPanned = true; e.preventDefault(); return;
    }
    if (H.mode === 'shape') {
      const s = ed.shapeStart(at); if (!s) return;
      H.gesture = { kind: 'shape', s }; board.setPointerCapture(e.pointerId); return;
    }
  }
  if (!H.seatsOpen && !AIDE && ed.down(e)) return;
  // (a desk tapped without moving: live class looks at it, public/js/homeroom-live.js; the capture below sends the click
  // to the board, so the tap is told here)
  H.gesture = { kind: 'pan', sx: e.clientX, sy: e.clientY, x0: H.view.x, y0: H.view.y, moved: false, desk: desk && !H.seatsOpen ? desk : null };
  board.setPointerCapture(e.pointerId);
}
function move(e) { moveNow(e); follow(e); }
// Dragging something (or drawing a shape, a pen line or a marquee) near the board's edge moves the board along, so
// it can be taken anywhere without letting go (the board grows to hold it, world()).
const FOLLOW_EDGE = 56, FOLLOW_SPEED = 16;
let edge = null;   // { e: the last pointer move, raf }
const following = () => (ed.dragging() || ['shape', 'ink', 'bink'].includes(H.gesture && H.gesture.kind)) && H.pointers.size < 2;
function edgeStep(cx, cy) {
  const r = board.getBoundingClientRect(), v = (d, lo, hi) => (d < lo + FOLLOW_EDGE ? (lo + FOLLOW_EDGE - d) / FOLLOW_EDGE : d > hi - FOLLOW_EDGE ? -(d - (hi - FOLLOW_EDGE)) / FOLLOW_EDGE : 0);
  const top = r.top, bottom = r.bottom - 88;   // (above the bottom bar)
  let vx = Math.round(Math.max(-1, Math.min(1, v(cx, r.left, r.right))) * FOLLOW_SPEED), vy = Math.round(Math.max(-1, Math.min(1, v(cy, top, bottom))) * FOLLOW_SPEED);
  // never past the board's top or left edge, nor past the largest board
  if (vx > 0) vx = Math.max(0, Math.min(vx, 40 - H.view.x)); if (vy > 0) vy = Math.max(0, Math.min(vy, 40 - H.view.y));
  if (vx < 0) vx = Math.min(0, Math.max(vx, r.width - 40 - BOARD.maxW * H.view.z - H.view.x)); if (vy < 0) vy = Math.min(0, Math.max(vy, r.height - 40 - BOARD.maxH * H.view.z - H.view.y));
  return [vx, vy];
}
function follow(e) {
  if (!following()) { if (edge) { cancelAnimationFrame(edge.raf); edge = null; } return; }
  const last = { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey, pointerType: e.pointerType, target: e.target };
  if (edge) { edge.e = last; return; }
  edge = { e: last, raf: 0 };
  const tick = () => {
    if (!edge) return;
    if (!following()) { edge = null; return; }
    const [vx, vy] = edgeStep(edge.e.clientX, edge.e.clientY);
    if (vx || vy) {
      H.view.x += vx; H.view.y += vy; applyView();
      ed.shiftStart(vx, vy);
      if (H.gesture && H.gesture.sx != null && !ed.dragging()) { H.gesture.sx += vx; H.gesture.sy += vy; }
      moveNow(edge.e); sizeWorld();
    }
    edge.raf = requestAnimationFrame(tick);
  };
  edge.raf = requestAnimationFrame(tick);
}
function moveNow(e) {
  if (H.pointers.has(e.pointerId)) H.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (H.mode === 'erase' && e.pointerType !== 'touch') eraserCursor(e);
  ed.hoverAt(e);
  if (ed.move(e)) return;
  const g = H.gesture; if (!g) return;
  if (g.kind === 'pinch') {
    if (H.pointers.size !== 2) return;
    const [a, b] = [...H.pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, r = board.getBoundingClientRect();
    H.view.x += cx - g.cx; H.view.y += cy - g.cy; zoomAt(d / (g.d || d), cx - r.left, cy - r.top); Object.assign(g, { d, cx, cy }); return;
  }
  const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
  if (g.kind === 'pan') { if (Math.abs(dx) + Math.abs(dy) > 4) g.moved = true; H.view.x = g.x0 + dx; H.view.y = g.y0 + dy; applyView(); return; }
  if (g.kind === 'ink') { ed.penMove(inArea(e.clientX, e.clientY, 1)); return; }
  if (g.kind === 'bink') { inkMove(onBoard(e.clientX, e.clientY)); return; }
  if (g.kind === 'erase') {
    const evs = typeof e.getCoalescedEvents === 'function' && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e];
    for (const ev of evs) { const p = toWorld(ev.clientX, ev.clientY); if (eraseAlong([g.last, p])) g.changed = true; g.last = p; }
    eraserCursor(e); return;
  }
  if (g.kind === 'shape') { ed.shapeMove(boardFrac(e.clientX, e.clientY), e.shiftKey); return; }
  if (g.kind === 'frame') { if (Math.abs(dx) + Math.abs(dy) > 3) g.moved = true; if (g.moved) { H.frame = pulledFrame(g, dx / H.view.z, dy / H.view.z); placeFrame(); } return; }
  if (!g.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
  if (!g.moved && g.kind !== 'desk') remember();
  g.moved = true;
  const z = H.view.z;
  if (g.kind === 'desk') { if (H.teamPick) return; const p = seatAt({ x: Math.round((g.x0 + dx / z) / 10) * 10, y: Math.round((g.y0 + dy / z) / 10) * 10 }); if (p) { H.seats[g.sid] = p; moveDeskEl(g.sid); } return; }
  if (g.kind === 'team') { const tm = teamById(g.id), p = seatAt({ x: Math.round((g.x0 + dx / z) / 10) * 10, y: Math.round((g.y0 + dy / z) / 10) * 10 }); if (tm && p) { tm.x = p.x; tm.y = p.y; moveTeamEl(g.id); } return; }
}
function up(e) {
  H.pointers.delete(e.pointerId);
  if (ed.up(e)) { H.justPanned = true; return; }
  const g = H.gesture; if (!g) return;
  if (g.kind === 'pinch') { if (H.pointers.size < 2) H.gesture = null; return; }
  H.gesture = null;
  if (g.kind === 'pan') {
    H.justPanned = g.moved;
    // a game, lesson or book picked, then a desk clicked with a mouse (the capture sends that click to the board; a
    // finger's tap still reaches the desk as a click, giveClick)
    if (!g.moved && g.desk && H.pick && !H.giving && e.pointerType === 'mouse') { const to = targetAt(g.desk); if (to) { H.justPanned = true; giveSheet(to); return; } }
    if (!g.moved && g.desk && LV.tapDesk(g.desk)) { H.justPanned = true; return; }
    if (!g.moved) {
      ed.clear();
      if (H.deskSel) { H.deskSel = null; for (const d of worldEl.querySelectorAll('.hr-desk.sel')) d.classList.remove('sel'); }
    }
    return;
  }
  if (g.kind === 'desk') {
    // Make a team: a tap picks the desk (or unpicks it).
    if (H.teamPick) { if (!g.moved) togglePick(g.sid); H.justPanned = true; return; }
    if (g.moved) seatMoved(g.sid); H.justPanned = true; return;
  }
  if (g.kind === 'team') { if (g.moved) teamMoved(g.id); H.justPanned = true; return; }
  if (g.kind === 'frame') { H.justPanned = true; if (!g.moved || JSON.stringify(g.f0) === JSON.stringify(H.frame)) { forget(); return; } frameDone(g.f0); return; }
  if (g.kind === 'ink') { ed.penEnd(); H.justPanned = true; return; }
  if (g.kind === 'bink') { inkEnd(); H.justPanned = true; return; }
  if (g.kind === 'erase') { H.justPanned = true; if (e.pointerType === 'touch') eraserCursor(null); if (g.changed) { renderArea(); queueSave(); } else forget(); return; }
  if (g.kind === 'shape') {
    // A shape is drawn by dragging; a tap with a shape tool puts a middle-sized one there. Then back to Select, the new
    // shape selected (its handles show how to resize it).
    const r = ed.shapeEnd(); backToSelect(); renderArea(); if (r) ed.selectNew(r); H.justPanned = true; return;
  }
}
/** A desk's place while seats are arranged: clampSeat, and never up into the teacher's area or My desk. */
function seatAt(p) { const q = clampSeat(p); if (q) q.y = Math.max(q.y, seatsTop(H.frame)); return q; }
/** The area with one handle pulled by (dx, dy) board pixels, within FRAME (its top stays put). */
function pulledFrame(g, dx, dy) {
  const f0 = g.f0; let { x, w, h } = f0;
  if (g.h.includes('e')) w = clamp(f0.w + dx, FRAME.wMin, FRAME.wMax);
  if (g.h.includes('w')) { w = clamp(f0.w - dx, FRAME.wMin, Math.min(FRAME.wMax, f0.x + f0.w)); x = f0.x + f0.w - w; }
  if (g.h.includes('s')) h = clamp(f0.h + dy, FRAME.hMin, FRAME.hMax);
  return frameOf({ frame: { x: Math.round(x), w: Math.round(w), h: Math.round(h) } });
}
/** The area was resized (from f0): saved with the area; desks it would now cover move down, with the board's pen lines
 *  and objects under the area (the room keeps its shape); a smaller area leaves the desks where they are. */
function frameDone(f0) {
  const top = seatsTop(H.frame), ys = [...soloStudents().map(s => (H.seats[s.id] || {}).y), ...H.teams.map(tm => tm.y)].filter(Number.isFinite);
  const dy = ys.length ? Math.ceil((top - Math.min(...ys)) / 10) * 10 : 0;
  if (dy > 0) {
    const under = f0.y + f0.h;
    for (const sid of Object.keys(H.seats)) H.seats[sid] = { x: H.seats[sid].x, y: H.seats[sid].y + dy };
    for (const tm of H.teams) tm.y += dy;
    for (const k of H.ink) if (Math.min(...k.pts.map(p => p.y)) >= under) k.pts = k.pts.map(p => ({ x: p.x, y: Math.round((p.y + dy) * 10) / 10 }));
    ed.shiftBelow(under, dy);
    saveSeats({ seats: H.seats });
    for (const tm of H.teams) teamsApi({ action: 'move', id: tm.id, x: tm.x, y: tm.y });
  }
  renderWorld(); queueSave();
}
function togglePick(sid) {
  const list = H.teamPick; if (!list) return;
  const i = list.indexOf(sid);
  if (i >= 0) list.splice(i, 1); else if (list.length < TEAM_MAX) list.push(sid); else { toast(th('team.full', { max: TEAM_MAX }), { bad: true }); return; }
  const el = worldEl.querySelector(`.hr-desk[data-sid="${CSS.escape(sid)}"]`);
  if (el) { el.classList.toggle('picked', list.includes(sid)); el.setAttribute('aria-pressed', String(list.includes(sid))); }
  renderSeatbar();
}
function click(e) {
  if (H.justPanned) { H.justPanned = false; if (!e.target.closest(UI)) return; }
  const sp = e.target.closest('[data-hrsplit]'); if (sp) { splitTeam(sp.dataset.hrsplit); return; }
  const su = e.target.closest('[data-hrsup]'); if (su) { HLP.deskMenu(su.dataset.hrsup); return; }
  if (LV.click(e)) return;
  if (giveClick(e)) return;
  const mode = e.target.closest('[data-hrmode]');
  // the Shapes button opens the picker (a shape picked there turns the tool on)
  if (mode) { if (mode.dataset.hrmode === 'shape') { ed.openPop('shapes', 'shape'); return; } return setMode(mode.dataset.hrmode); }
  const preset = e.target.closest('[data-hrpreset]'); if (preset) return usePreset(preset.dataset.hrpreset);
  const esz = e.target.closest('[data-hrerase]');
  if (esz) { H.eraser = esz.dataset.hrerase; try { localStorage.setItem('oomba-hr-eraser', H.eraser); } catch { /* this page only */ } renderTools(); return; }
  if (ed.click(e)) return;
  const a = e.target.closest('[data-hr]'); if (!a) { if (H.menuOpen && !e.target.closest('.hr-morewrap')) { H.menuOpen = false; renderMenu(); } return; }
  const k = a.dataset.hr;
  if (k !== 'menu' && H.menuOpen) { H.menuOpen = false; renderMenu(); }
  if (k === 'zin') zoomMid(1.25);
  else if (k === 'zout') zoomMid(1 / 1.25);
  else if (k === 'fit') fit();
  else if (k === 'undo') undo();
  else if (k === 'redo') redo();
  else if (k === 'paste') ed.pasteButton();
  else if (k === 'clearpen') { if (H.ann.strokes.length || H.ink.length) { remember(); H.ann.strokes = []; H.ink = []; renderArea(); queueSave(); } }
  else if (k === 'seats') openSeats(true);
  else if (k === 'look') lookPicker();
  else if (k === 'seatsdone') openSeats(false);
  else if (k === 'teampick') { H.teamPick = []; H.deskSel = null; renderSeatbar(); renderWorld(); }
  else if (k === 'teamcancel') { H.teamPick = null; renderSeatbar(); renderWorld(); }
  else if (k === 'teammake') makeTeam();
  else if (k === 'menu') { H.menuOpen = !H.menuOpen; renderMenu(); }
  else if (k === 'groups') { if (HUB) HUB.set('groups', { focus: true }); }
  else if (k === 'pickbook') bookSheet();
  else if (k === 'catalog') catalogSheet(b => { if (H.seatsOpen) openSeats(false); setPick(pickFrom(b)); }, { select: MS, other: (e, close) => { if (!e.target.closest('[data-hr="build"], [data-hrlmore]')) return false; close(); giveClick(e); return true; } });
  else if (k === 'signin') signinSheet();
  else if (k === 'aides') { H.menuOpen = false; renderMenu(); HLP.aidesSheet(); }
  else if (k === 'sublink') { H.menuOpen = false; renderMenu(); HLP.subSheet(); }
  else if (k === 'k2') { H.menuOpen = false; renderMenu(); k2Sheet(); }
  else if (k === 'parents') { H.menuOpen = false; renderMenu(); parentsSheet(); }
  else if (k === 'studentdraw') { H.menuOpen = false; renderMenu(); drawSheet(); }
  else if (k === 'tour') { H.menuOpen = false; renderMenu(); TOUR.start(); }
  else if (k === 'golive') liveAction('start');
  else if (['bring', 'back', 'pause', 'resume', 'end'].includes(k)) liveAction(k);
}
function keys(e) {
  if (e.key === 'Escape') {
    if (H.pick && !H.giving) { setPick(null); return; }
    if (LGH && LGH.escape()) return;
    if (LV.escape()) return;
    if (H.menuOpen) { H.menuOpen = false; renderMenu(); document.querySelector('#hr-dock [data-hr="menu"]')?.focus(); return; }
    if (H.teamPick) { H.teamPick = null; renderSeatbar(); renderWorld(); return; }
    if (H.seatsOpen) { openSeats(false); return; }
    if (H.mode !== 'move') { setMode(H.mode); return; }
    if (HUB && HUB.cur() && (HUB.overlay() || e.target.closest?.('.hr-drawer'))) { const k = HUB.cur(); HUB.set(''); document.querySelector(`[data-hrrail="${k}"]`)?.focus(); return; }
  }
  if (e.target.matches && e.target.matches('input, textarea, select')) return;
  // Arrange seats from the keyboard: a desk with the focus moves 10 pixels per arrow key (50 with Shift).
  const desk = e.target.closest && e.target.closest('.hr-desk');
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (H.teamPick && desk && desk.dataset.sid && (e.key === 'Enter' || e.key === ' ')) { togglePick(desk.dataset.sid); e.preventDefault(); return; }
  if (H.seatsOpen && desk && desk.dataset.team && dir) {
    const tm = teamById(desk.dataset.team), step = e.shiftKey ? 50 : 10;
    const at = tm && seatAt({ x: tm.x + dir[0] * step, y: tm.y + dir[1] * step }); if (at) { tm.x = at.x; tm.y = at.y; moveTeamEl(tm.id); teamMoved(tm.id); }
    e.preventDefault(); return;
  }
  if (H.seatsOpen && desk && dir && !H.teamPick) {
    const sid = desk.dataset.sid, p = H.seats[sid], step = e.shiftKey ? 50 : 10;
    const at = seatAt({ x: p.x + dir[0] * step, y: p.y + dir[1] * step }); if (at) { H.seats[sid] = at; moveDeskEl(sid); seatMoved(sid); }
    e.preventDefault();
  }
}

// ---------------------------------------------------------------- start
// ---------------------------------------------------------------- attendance (step 4c)
/** Mark a student Absent or At home today, or here again (''): the desks, Today and the plan's counts follow. */
async function markAtt(sid, status) {
  let tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* the school's zone, else UTC */ }
  try {
    const r = await api(api2('attendance'), { method: 'POST', body: { studentId: sid, status, tz } });
    if (r.handouts) H.ho = hoOf(r);
    renderDesks(); LV.refresh(); toast(r.toast);
    return true;
  } catch (e) { toast(e.message, { bad: true }); return false; }
}

// ---------------------------------------------------------------- live class: watching desks (step 3a)
const LV = liveBoard({ att: markOf, markAtt: AIDE ? null : markAtt,
  D, H, th, api2: path => api2(path), worldEl, renderLive: () => renderLive(), deskSheet: sid => deskSheet(sid), groupOf, nameOfId, teamOf, handout, aide: AIDE, supports: sid => HLP.deskMenu(sid), supportsLabel: th('helpers.supports'),
  setHo: r => { const ho = hoOf(r); if (JSON.stringify(ho) !== JSON.stringify(H.ho)) { H.ho = ho; renderDesks(); } },
  // look's Open the room: the tool's Manipulatives live room, as its host, in the layer over the board
  openRoom: AIDE ? null : session => PL.open(`lk:${session}`),
  // Today is the rail's Today drawer (public/js/homeroom-hub.js)
  todayEl: () => (HUB ? HUB.body('today') : null), openToday: () => { if (HUB) HUB.set('today', { focus: true }); },
});

// Students' lines on the room (public/js/homeroom-marks.js), over the desks, with whose they are.
const MK = marksLayer({ url: api2('marks'), svg: () => $('hr-smarks'), size: () => world(), away: () => H.away, every: 6000 });
MK.st.on = !!D.studentDraw;
// Step 3c: supports, simpler wording, aides, sub links, While you were out (public/js/homeroom-helpers.js).
const HLP = helpersOf({ D, H, api2: path => api2(path), aide: AIDE, att: markOf, markAtt, nameOfId, renderDesks: () => { renderDesks(); renderSupports(); }, deskSheet: sid => deskSheet(sid), look: sid => LV.look(sid), live: () => !!H.live });

/** Another view is on screen: the board keeps its zoom, place and selection; typing ends, menus close, nothing polls. */
function away() {
  H.away = true; ed.finishEdit();
  if (H.menuOpen) { H.menuOpen = false; renderMenu(); }
  if (H.drag) cancelDrag();
  H.gesture = null; H.pointers.clear();
  clearTimeout(pollTimer); pollTimer = null; LV.pause(); MK.stop();
}
/** Back on screen: the same view of the board, and the desks asked for now. */
function back() {
  H.away = false;
  applyView(); renderMini();
  pollHandouts(); LV.resume(); MK.poll();
}

// A game from My desk, played over the board (public/js/homeroom-player.js): the board stays as it is underneath.
const PL = gamePlayer({
  host: $('hr-stage') || board?.parentElement, path: `/class/${encodeURIComponent(D.classId)}/hub`, back: th('playBack'),
  // (HUB_WINDOWS: in Hub windows instead of the layer; an activity is a preview that never saves, or As a student)
  wins: D.hubWindows ? () => wins() : null, classId: D.classId,
  win: D.hubWindows ? (k => ({ preview: k('badgePreview'), student: k('badgeStudent'), asStudent: k('asStudent') }))(k => t(`js.hub-windows.${k}`)) : null,
  // (a Manipulatives tool opens its own page, the same tool, in the layer: docs/decisions.md "Homeroom: watching desks
  // and the full catalog"; a desk's look opens that tool's live room as its host the same way: lk:<session>)
  find: id => {
    if (/^lk:[A-Za-z0-9_-]{1,40}$/.test(id)) return { href: `/manipulatives#live/${id.slice(3)}`, title: tw('roomTitle'), icon: '🧮' };
    // a quiet game (a classroom noise meter) on the teacher's own screen: its play page, which listens after a tap there
    // (docs/decisions.md "Hub: the quiet games on my screen")
    if (/^quiet:[a-z0-9-]{1,40}$/.test(id)) { const c = document.querySelector(`[data-hrquiet="${id.slice(6)}"]`); return { href: `/play/${id.slice(6)}`, title: c ? c.querySelector('.hr-itemt')?.textContent || '' : '', icon: (c && c.dataset.icon) || '🤫' }; }
    // a game's door (Atlas Quest's Live games card: Play, Host live, Build a lesson), opened to try, never assigned
    // (try: in a window, a preview that never saves, with As a student)
    if (/^door:[a-z0-9-]{1,40}$/.test(id)) { const c = document.querySelector(`[data-hrdoor="${id.slice(5)}"]`); return c ? { href: `/play/${id.slice(5)}`, title: c.querySelector('.hr-itemt')?.textContent || '', icon: c.dataset.icon || '🎮', badge: th('my.previewNote'), try: true } : null; }
    // a Teacher Area card of a game handed out: its preview (homeroom-handouts.js previewOf), never the students' link
    // (or anything else handed out but a book: the lesson as the class's teachers see it, view; a Manipulatives tool: its
    // page to try, nothing saved; docs/decisions.md "Hub: lessons, worksheets and Manipulatives in windows (4 Dec 2026)")
    if (/^area:[A-Za-z0-9_-]{1,80}$/.test(id)) {
      const k = id.slice(5), h = (H.ho.handouts || []).find(x => x.id === k);
      if (h && h.play) return { href: h.play, title: h.title, icon: h.icon || '🎮', badge: th('my.previewNote'), try: true };
      if (h && h.view) return { href: h.view, title: h.title, icon: h.icon || '📘', badge: th('area.viewBadge') };
      const tl = (H.ho.tools || []).find(x => x.id === k);
      return tl && tl.tool ? { href: `/manipulatives#${encodeURIComponent(tl.tool)}`, title: tl.title, icon: tl.icon || '🧮', badge: th('area.tryBadge') } : null;
    }
    // (a card from My desk is a preview: nothing is assigned or saved, and the bar says so; with the windows, a worksheet
    // or Figures opens in one too)
    const x = stagedById(id); return x && x.href && (!x.tool || x.manip || (AREA_ON && opensFigures(x))) ? { href: x.href, title: x.title, icon: x.icon, ...(x.tool ? {} : { badge: th('my.previewNote'), try: true }) } : null;
  },
  away: () => H.away,
  // the door's Host live: this class's live layer (public/js/homeroom-livegame.js), the class already chosen
  hostLive: mode => { if (LGH) LGH.open(`/live?mode=${encodeURIComponent(mode)}&class=${encodeURIComponent(D.classId)}`); },
});
// An aide's Quiet games button (their Hub has no Activities drawer): the list, whose games open below
if (AIDE) wireQuietGames();
// A quiet game's card (Show on my screen): over the board, full screen from its own bar; never handed out.
document.addEventListener('click', e => {
  const b = e.target.closest('[data-hrquiet]');
  if (!b || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault(); e.stopPropagation();
  if (b.closest('.hr-cselecting')) { toast(th('liveNotSelect')); return; }
  b.closest('.sheet-bg')?.querySelector('.close')?.click();
  if (HUB && HUB.overlay() && HUB.cur()) HUB.set('', { save: false });
  PL.open(`quiet:${b.dataset.hrquiet}`);
}, true);
// A Live games card that opens a game's door (Atlas Quest): the game over the board, where its first screen asks what
// for (Play, Host live, Build a lesson). Not while selecting several (a door can't be handed out).
document.addEventListener('click', e => {
  const b = e.target.closest('[data-hrdoor]');
  if (!b || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault(); e.stopPropagation();
  if (b.closest('.hr-cselecting')) { toast(th('liveNotSelect')); return; }
  b.closest('.sheet-bg')?.querySelector('.close')?.click();
  PL.open(`door:${b.dataset.hrdoor}`);
}, true);

// A deck's card in My library (docs/decisions.md "Teacher decks (4 Dec 2026)"): with Hub windows, its slideshow opens in
// one (the page framed: routes/teacher-decks.js hrFrame); without, the link opens the slideshow's page as before.
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-hrdeck]');
  if (!a || !WIN || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault(); e.stopPropagation();
  if (a.closest('.hr-cselecting')) { toast(th('liveNotSelect')); return; }
  a.closest('.sheet-bg')?.querySelector('.close')?.click();
  openDeck(a.dataset.hrdeck, a.querySelector('.hr-itemt')?.textContent || '');
}, true);
/** A deck's slideshow on this screen: in a Hub window (the page framed), or its own page without windows. Also the
 *  chat's Open in Hub, Show on my screen on a slides card (public/js/homeroom-use.js). */
function openDeck(id, title) {
  if (!WIN) { location.href = `/decks/${encodeURIComponent(id)}`; return; }
  if (HUB && HUB.overlay() && HUB.cur()) HUB.set('', { save: false });
  WIN.open({ key: `deck:${id}`, title, iconHtml: iconHtml('🖼️', { size: 20 }), frame: true, size: { w: 960, h: 600 },
    mount: body => { body.innerHTML = `<iframe class="hr-playframe" src="/decks/${encodeURIComponent(id)}?in=hr" title="${esc(title)}" allow="fullscreen" allowfullscreen></iframe>`; } });
}

// Several at once from Find lessons (public/js/homeroom-multi.js): one sheet, then each on the desks in the order picked.
const MS = multiSelect({ api2: path => api2(path), setPick: p => setPick(p), whoLabel: to => whoLabel(to), putLabel, emptyNote, gcField, gcPicked,
  room: () => (H.ho && H.ho.room ? { ...H.ho.room, title: H.ho.room.title || '' } : null),
  onHanded: r => { if (H.pick && H.pick.multi) noteRecent(H.pick.multi.map(x => x.id)); H.ho = hoOf(r); renderDesks(); },
  handed: text => (AS ? AS.toastHanded(text) : toast(text)),
  onClosed: () => { H.giving = false; renderGivebar(); } });
// Live games inside Homeroom (public/js/homeroom-livegame.js): hosted in a layer over the board, folded into a pill.
let LGH = null;
let PLAN = null, TOUR = null, HUB = null, AS = null, CR = null, FS = null, HFI = null, BF = null;
// Hub windows (public/js/hub-windows.js; docs/decisions.md "Hub: windows (3 Dec 2026)"): only while HUB_WINDOWS is on
// for this teacher (D.hubWindows); off, it is never loaded and nothing below changes.
let WIN = null;
/** The Teacher Area: mounted once the rail is (it takes over the rail's Assigned). */
function mountArea() {
  const stage = $('hr-stage');
  TA = teacherArea({ H, ro: AIDE, stage, groupName,
    needs: () => LV.needs(), live: () => LV.desks(),
    canOpen: c => (c.kind === 'ready' ? (x => !!(x && x.href && (!x.tool || x.manip || opensFigures(x))))(stagedById(c.id)) : !!(c.play || c.view || c.manip)),
    open: c => PL.open(c.kind === 'ready' ? c.id : `area:${c.id}`),
    handOut: c => { const x = stagedById(c.id); if (!x) return; if (H.seatsOpen) openSeats(false); setPick(pickOfStaged(x)); },
    takeOff: c => stagedApi({ action: 'remove', id: c.id }),
    takeBack: b => (AS ? AS.takeBack(b) : Promise.resolve()), removeClass: b => (AS ? AS.removeClass(b) : Promise.resolve()),
    activities: () => { if (HUB) HUB.set('lessons', { focus: true }); },
    // (the cards sit in the board's yellow Teacher Area; See all zooms the board to it)
    band: () => worldEl.querySelector('.hr-area'),
    focus: () => { const f = H.frame, s = size(), z = Math.min(Z_MAX, Math.max(0.05, Math.min(s.w / (f.w + 80), s.h / (f.h + 80)))); H.view = { x: s.w / 2 - (f.x + f.w / 2) * z, y: s.h / 2 - (f.y + f.h / 2) * z, z }; applyView(); } });
  // the rail's Assigned: the area's whole list instead of the drawer (and a drawer left open from before is shut)
  $('hr-rail')?.addEventListener('click', e => {
    if (!e.target.closest('[data-hrrail="assigned"]')) return;
    e.stopPropagation(); if (HUB.cur()) HUB.set('', { save: false }); TA.all();
  }, true);
  if (HUB.cur() === 'assigned') HUB.set('', { save: false });
}
/** The windows once loaded (a promise of them, or of null), only while HUB_WINDOWS is on: games, quiet games and live
 *  games open in them too (homeroom-player.js, homeroom-livegame.js; docs/decisions.md "Hub: games, quiet games and live
 *  in windows (3 Dec 2026)"). */
let winReady = null;
const wins = D.hubWindows ? () => winReady || Promise.resolve(null) : null;
/** An event from inside a Hub window: the board's own clicks and keys leave it alone. */
const inWin = e => !!(WIN && e.target && e.target.closest && e.target.closest('.hw-win'));
/** The dock's Look: who is at their desk now, a tap looks at their screen (homeroom-live.js look(); the student's
 *  desk shows that the teacher is looking, as when their desk is tapped). */
function lookPicker() {
  const list = LV.lookable();
  const sh = sheet({ title: `👀 ${tu('lookTitle')}`, content: `<div class="hr-lookpick"><p class="small muted">${esc(tu(list.length ? 'lookLead' : 'lookNone'))}</p>
    ${list.length ? `<ul class="plain hr-lookgrid">${list.map(s => `<li>${btn('btn hr-lookb', `data-hrpick="${esc(s.id)}"`, `<bdi>${esc(s.name)}</bdi>`)}</li>`).join('')}</ul>` : ''}</div>` });
  sh.el.addEventListener('click', e => { const b = e.target.closest('[data-hrpick]'); if (!b) return; sh.close(); LV.look(b.dataset.hrpick); });
}
/** A drawer opened or closed beside the board: the same middle of the board stays in the middle. */
let boardW = 0;
function keepCenter() {
  const w = board.clientWidth;
  if (boardW && w && w !== boardW && !H.away) { H.view.x += (w - boardW) / 2; applyView(); }
  if (w) boardW = w;
}
/** The Supports drawer again (a student's supports changed). */
function renderSupports() { const el = HUB && HUB.body('supports'); if (el) el.innerHTML = HLP.supportsHtml(); }
/** A drawer opened from the rail: what it holds is drawn now (Arrange seats starts with the Seats drawer). */
function drawerOpened(k, body) {
  if (k === 'seats') { const bar = $('hr-seatbar'); if (body && bar && bar.parentElement !== body) body.appendChild(bar); openSeats(true); }
  else if (k === 'groups') groupsDrawer(body);
  else if (k === 'plan') PLAN && PLAN.renderDrawer();
  else if (k === 'today') LV.renderToday();
  else if (k === 'supports') renderSupports();
  else if (k === 'assigned' && AS) AS.render();
}
function drawerClosed(k) {
  if (k === 'seats' && H.seatsOpen) openSeats(false);
}
function start() {
  document.querySelector('main#main')?.classList.add('rm-main');
  PLAN = planPill({ D, H, viewEl, readOnly: AIDE, drawerEl: () => (HUB ? HUB.body('plan') : null), openDrawer: () => { if (HUB) HUB.set('plan', { focus: true }); } });
  renderChips(); renderZoom(); renderSeatbar(); renderLive(); renderWorld(); renderGivebar(); renderLessons(lessonCtx);
  // the rail, its drawers and the dock (public/js/homeroom-hub.js); the board tools in their own drawer
  HUB = hubLayout({ aide: AIDE, fill: { tools: '<div class="hr-tools" id="hr-tools"></div>' }, chat: !AIDE && !!document.body.dataset.oc, planNote: !AIDE && !document.body.dataset.oc ? D.oombaPlan || '' : '', onOpen: drawerOpened, onClose: drawerClosed, onLayout: () => { keepCenter(); renderMini(); renderDock(); },
    titles: { assigned: th('assigned.title'), plan: tpl('title'), groups: th('groupsTitle'), seats: th('arrange'), today: tlv('today.title'), supports: th('helpers.supports') } });
  renderTools();
  // Start with my class and Figures on the class screen (docs/decisions.md "Hub: Start with my class"): the board
  // becomes the class's tool room (opened again here when one runs), or shows a Figures worksheet
  if (!AIDE) {
    CR = classRoom({ stage: $('hr-stage'), classId: D.classId, phone, projectorHref: projectorHref(), live: () => !!H.live, tools: () => H.ho.tools || [],
      onHo: r => { H.ho = hoOf(r); renderDesks(); }, onShow: () => { if (HUB) HUB.layout({ quiet: true }); renderGivebar(); }, hubHands: () => { const st = LV.dockState(); return { n: st.hands, on: st.handsOn, open: st.handsOpen }; }, drawer: k => { if (HUB) HUB.set(k, { save: false }); }, refresh: () => pollHandouts(),
      labels: { signin: tu('signin'), projector: tu('projector'), more: tu('more'), startClass: tu('startClass'), endClass: th('endClass') } });
    CR.sync();
    FS = figuresOnScreen({ stage: $('hr-stage'), classId: D.classId, className: D.className || '', present: D.present && D.present.ws ? D.present : null, drawer: k => { if (HUB) HUB.set(k, { save: false }); }, onHanded: () => pollHandouts() });
    // a teacher's own files: dropped on the Hub or Upload from your computer (public/js/homeroom-files.js); My library
    // reads its files again once one is added (public/js/homeroom-use.js listens)
    // files on the board (public/js/homeroom-boardfiles.js): placed where dropped or in view, moved, resized, zoomed and
    // paged there; Open big is the file viewer (homeroom-files.js)
    if (D.hubWindows) winReady = import('/js/hub-windows.js').then(m => (WIN = m.hubWindows({ stage: $('hr-stage'), dock: () => $('hr-dock'), onDock: () => renderDock() }))).catch(() => null);   // (failed: Open big stays the viewer, games the layer)
    BF = boardFiles({ board, view: () => H.view, toWorld, size, free: freeBox, classId: D.classId, windows: !!D.hubWindows, items: D.boardFiles || [], present: D.present && D.present.file ? D.present : null,
      focus: r => { const s = size(), z = Math.min(Z_MAX, Math.max(0.05, Math.min(s.w / (r.w + 80), s.h / (r.h + 80)))); H.view = { x: s.w / 2 - (r.x + r.w / 2) * z, y: s.h / 2 - (r.y + r.h / 2) * z, z }; applyView(); },
      // (HUB_WINDOWS: in a Hub window instead, public/js/homeroom-files.js fileWindow)
      openBig: (f, page) => (WIN ? fileWindow(WIN, { classId: D.classId, onLibrary: () => document.dispatchEvent(new CustomEvent('oomba:made', { detail: { kind: 'file' } })) }, f, page) : HFI && HFI.open(f, page)) });
    HFI = hubFiles({ stage: $('hr-stage'), root: $('homeroom'), classId: D.classId, slides: !!D.slides, present: D.present && D.present.file && !BF.has(D.present.file) ? D.present : null, drawer: k => { if (HUB) HUB.set(k, { save: false }); }, onLibrary: () => document.dispatchEvent(new CustomEvent('oomba:made', { detail: { kind: 'file' } })),
      place: (f, at) => BF.place(f, at), onRemoved: fid => BF.dropFile(fid) });
  }
  // the Teacher Area (public/js/hub-area.js): the cards over the board; the rail's Assigned opens its whole list
  if (AREA_ON && HUB) mountArea();
  // the Assigned drawer (public/js/homeroom-assigned.js): what students have now, with Take back; its count on the rail
  // (with the Teacher Area: only its count and its Take back, the list is the area's)
  if (!AIDE && HUB) {
    AS = assignedDrawer({ D, H, api2: path => api2(path), groupName, onBoard: r => { H.ho = hoOf(r); renderDesks(); },
      body: () => HUB.body('assigned'), open: () => (TA ? TA.all(true) : HUB.set('assigned', { focus: true })), badge: (n, label) => HUB.badge('assigned', n, label) });
    AS.render();
    // a link to it (the chat's "See what's assigned": ?drawer=assigned): open it, and the address forgets it
    const sp = new URLSearchParams(location.search);
    if (sp.get('drawer') === 'assigned' || (TA && sp.get('area') === 'all')) {
      sp.delete('drawer'); sp.delete('area');
      if (TA) TA.all(true); else HUB.set('assigned', { save: false });
      try { history.replaceState(history.state, '', `${location.pathname}${sp.toString() ? `?${sp}` : ''}${location.hash}`); } catch { /* the address keeps it */ }
    }
    // Oomba handed something out or took it back here (public/js/companion.js 'oomba:handouts'): the board and the list
    // follow, a hand-out says so like any other, and a Take back shows what is left
    document.addEventListener('oomba:handouts', async e => {
      const d = e.detail || {}; if (d.classId && d.classId !== D.classId) return;
      try { H.ho = hoOf(await api(api2('handouts'), { background: true })); renderDesks(); } catch { /* the poll brings it */ }
      if (d.action === 'handOut' && d.to) handed(d.to, {});
      if (d.action === 'takeBack' && TA) TA.all(true);
      else if (d.action === 'takeBack' && HUB.cur() !== 'assigned' && !HUB.overlay()) HUB.set('assigned', { save: false });
    });
  }
  renderLive();
  wireCatalog($('hr-panel'), { onSelect: MS });
  $('hr-panel').addEventListener('pointerdown', dragStart);
  // (and from the phone's Find lessons sheet: its items are the panel's, in a sheet over the board)
  document.addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('.hr-csheet [data-hritem]')) dragStart(e); });
  board.addEventListener('pointerdown', stagedDragStart);
  // a game's icon is a picture: the browser's own image drag would cancel ours (pointercancel)
  document.addEventListener('dragstart', e => { if (e.target.closest && e.target.closest('[data-hritem], [data-hrstaged]')) e.preventDefault(); });
  document.addEventListener('pointermove', dragMove); document.addEventListener('pointerup', dragEnd); document.addEventListener('pointercancel', dragEnd);
  // while a finger drags, the page and the panel do not scroll under it (iOS Safari: a touchmove's preventDefault), and
  // a long press opens no menu
  document.addEventListener('touchmove', e => { if (H.drag && H.drag.ghost && !H.drag.dropped) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', e => { if (H.drag && e.target.closest && e.target.closest('[data-hritem], [data-hrstaged]')) e.preventDefault(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !H.away) { pollHandouts(); MK.poll(); } });
  pollTimer = setTimeout(pollHandouts, pollEvery());
  MK.poll();
  if (H.live) LV.onLive();
  requestAnimationFrame(fit);
  board.addEventListener('pointerdown', down);
  board.addEventListener('pointermove', move);
  board.addEventListener('pointerup', up); board.addEventListener('pointercancel', up);
  board.addEventListener('wheel', e => { e.preventDefault(); const r = board.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  const root = $('homeroom');
  for (const el of [root, barActs()].filter(Boolean)) { el.addEventListener('click', e => { if (!inWin(e)) click(e); }); el.addEventListener('keydown', e => { if (!inWin(e)) keys(e); }); }
  document.addEventListener('keydown', e => { if (!H.away && !PL.current() && !AIDE && !inWin(e)) ed.key(e); });
  // copy, cut and paste for the board's objects (public/js/homeroom-board.js): only while the board is on screen
  const clip = f => e => { if (!H.away && !PL.current() && !H.seatsOpen && !AIDE) f(e); };
  document.addEventListener('copy', clip(e => ed.onCopy(e, false))); document.addEventListener('cut', clip(e => ed.onCopy(e, true))); document.addEventListener('paste', clip(e => ed.onPaste(e)));
  // The minimap sits outside the board: a press on it moves the view there.
  $('hr-mini').addEventListener('pointerdown', e => { if (!e.target.closest('.rm-mini')) return; const p = miniPoint(e, world()), s = size(); H.view.x = s.w / 2 - p.x * H.view.z; H.view.y = s.h / 2 - p.y * H.view.z; applyView(); });
  if (D.hostLive && !AIDE) LGH = liveHost({ classId: D.classId, stage: $('hr-stage') || board.parentElement, slot: () => document.getElementById('hr-plan'), desks: () => [...worldEl.querySelectorAll('.hr-desk[data-sid]')], away: () => H.away, closeMenu: () => { if (H.menuOpen) { H.menuOpen = false; renderMenu(); } },
    // (HUB_WINDOWS: the live game in a Hub window; Minimize puts it in the dock instead of the pill)
    wins });
  // Live games start in the Hub (docs/decisions.md "Live games start in the Hub"): /live elsewhere on the site comes here
  // as ?live=<what was picked>; the layer opens with it preselected (or the game running now), and the address forgets it.
  let liveAsked = false;
  if (LGH) {
    const sp = new URLSearchParams(location.search);
    if (sp.has('live')) {
      const lv = sp.get('live'); sp.delete('live'); liveAsked = true;
      try { history.replaceState(history.state, '', `${location.pathname}${sp.toString() ? `?${sp}` : ''}${location.hash}`); } catch { /* the address keeps it */ }
      // (?live=room: the Oomba chat opened the room, already set up: its host room, never the setup layer)
      if (lv === ROOM_ONLY) LGH.room(); else LGH.openSoon(liveHref(lv, D.classId));
    }
    // The Oomba chat opened a room for this class, or its Open it in the Hub was tapped here (public/js/companion.js
    // 'oomba:live'): the host room in the layer; the chat minimizes first (homeroom-livegame.js show, 'oomba:yield').
    document.addEventListener('oomba:live', e => { const d = e.detail || {}; if (!d.classId || d.classId === D.classId) LGH.room(); });
  }
  // Open in Hub from the chat (?use=, 'oomba:hub') and My library's new builds, New first (public/js/homeroom-use.js)
  if (!AIDE) hubUse({ classId: D.classId, panel: $('hr-panel'), aide: AIDE, quiet: slug => PL.open(`quiet:${slug}`), deck: (id, title) => (wins ? wins().then(() => openDeck(id, title)) : openDeck(id, title)), setPick: p => { if (HUB && !HUB.overlay()) HUB.set('lessons', { save: false }); setPick(p); }, toolStart, stage: pick => stagePick({ id: pick }),
    hostLive: id => { if (LGH) { liveAsked = true; LGH.openSoon(liveHref(`game=${id}`, D.classId)); } else toast(th('lib.noLive'), { bad: true }); } });
  PL.sync();   // a game the address names (#play=<card>): open over the board
  if (!AIDE) HLP.notes();   // what a sub did, until Got it
  // the first-run guide (once per teacher; the ⋯ menu's Show me around opens it again), after the board found its fit
  TOUR = tour({ D, students: () => H.students.length, away: () => H.away });
  if (D.tour && !AIDE && !PL.current() && !liveAsked) setTimeout(() => { if (!H.away) TOUR.start(); }, 900);
  // (another class: the shared bar's switcher, public/js/class-views.js)
  viewEl?.addEventListener('cv:hide', away);
  // (the Oomba chat floats over the board on the Hub only: public/css/companion.css body.oc-float)
  if (HUB) { HUB.onScreen(!viewEl || !viewEl.hidden); viewEl?.addEventListener('cv:hide', () => HUB.onScreen(false)); viewEl?.addEventListener('cv:show', () => HUB.onScreen(true)); }
  viewEl?.addEventListener('cv:hide', () => TOUR.stop());
  viewEl?.addEventListener('cv:show', back);
  // (a phone turned sideways, a window made narrower: the pen's bar moves between the panel and its own row)
  let rz = null, wasPhone = phone(), wasOver = !!(HUB && HUB.overlay()); window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { renderMini(); ed.place(); if (phone() !== wasPhone || (HUB && HUB.overlay()) !== wasOver) { wasPhone = phone(); wasOver = !!(HUB && HUB.overlay()); renderTools(); } }, 150); });
  window.addEventListener('pagehide', () => { ed.finishEdit(); if (saveTimer) { clearTimeout(saveTimer); saveArea(); } });
}
if (board && worldEl) start();
