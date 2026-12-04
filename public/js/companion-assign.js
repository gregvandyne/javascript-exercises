// The Oomba chat's one Assign card (docs/decisions.md "Chat: one Assign card, Open in Hub (1 Dec 2026)"; server:
// services/companion-assign.js): for every build the chat assigns (a Figures worksheet, a Manipulatives board's
// practice, a Builder activity, a saved activity, a lesson plan) one card asks
//   - Who gets it? Whole class (N students) / A group (N groups) / Pick students (any of N): a group's list, or the
//     students with a search box, checkboxes and each one's group dot;
//   - Due date (optional): No due date / Pick a day;
//   - "Students will see this: <who> in <class>. Nothing is assigned until you press Assign.", then Assign and Cancel.
// The tap sends { to: { kind, ids }, due, classId } (public/js/companion.js onAct); the server checks it all again. The
// class's roster (GET /api/companion/assign-targets/:classId) comes to this page only: the chat's turns keep ids and
// counts, and students' names are filled in here, never sent to Oomba's AI. The done card names who got it the same way.
import { t, api, esc } from '/js/app.js';
import { iconHtml } from '/js/icons.js';

const L = (k, v) => t(`js.companion-assign.${k}`, v);
const ic = (e, size = 18) => iconHtml(e, { size });
const rosters = new Map();   // classId -> { data } | { wait: Promise } | { failed: true }
const sel = new Map();       // turn id -> the card's picks { kind, group, ids: Set, due, dueOn, q, classId }
let redraw = () => {};
let chatRef = null;          // the chat panel (oomba-chat.js), tucked away when the Hub takes over

/** The roster of one class (once per page), then the chat drawn again. -> the roster | null (still coming) */
export function roster(classId) {
  if (!classId) return null;
  const r = rosters.get(classId);
  if (r) return r.data || null;
  const wait = api(`/api/companion/assign-targets/${encodeURIComponent(classId)}`, { background: true })
    .then(d => { rosters.set(classId, { data: d }); redraw(); }).catch(() => { rosters.set(classId, { failed: true }); redraw(); });
  rosters.set(classId, { wait });
  return null;
}
const fmtDay = d => { const v = new Date(`${d}T12:00:00Z`); return Number.isFinite(v.getTime()) ? v.toLocaleDateString(document.documentElement.lang || undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : ''; };
const dayOf = v => (typeof v === 'number' ? new Date(v).toISOString().slice(0, 10) : String(v || '').slice(0, 10));
const KIND = { sheet: 'sheet', test: 'test', board: 'board', lesson: 'lesson', game: 'game', book: 'book', grammar: 'grammar' };
const ICON = { sheet: '📐', test: '📝', board: '🧮', lesson: '📝', game: '🎮', book: '📚', grammar: '🔤' };

/** The card's picks, made once from what the card asked for (the AI's students, its due day; the chat's class). */
function picksOf(id, card, pageClass) {
  if (!sel.has(id)) {
    const cls = (card.classes || []).some(c => c.id === pageClass) ? pageClass : card.classId;
    sel.set(id, { kind: (card.students || []).length ? 'students' : 'all', group: '', ids: new Set(card.students || []), due: card.due || '', dueOn: !!card.due, q: '', classId: cls });
  }
  return sel.get(id);
}
/** Who the picks name, in words, with their count: -> { text (bold part), n, ok } */
function whoText(s, r) {
  const total = r ? r.students.length : 0;
  if (s.kind === 'all') return { text: total ? L('who.all', { count: total }) : L('who.class'), n: total, ok: true };
  if (s.kind === 'group') { const g = r && r.groups.find(x => x.id === s.group); return g ? { text: L('who.group', { name: g.name || L('unnamed'), count: g.count }), n: g.count, ok: g.count > 0 } : { text: L('who.noGroup'), n: 0, ok: false }; }
  const n = s.ids.size; return { text: L('who.some', { count: n }), n, ok: n > 0 };
}

/**
 * The open card. card: { what (sheet | board | lesson | game | book | grammar), title, sub (its kind line), classId,
 * className, students (ids the AI asked for), due, classes ([{ id, name }]: the class menu), share (a game shared with
 * the class first), bookOnly (a book: the whole class only) }; act: the tap's act ('assign' | 'actionDo'); no: Cancel's.
 */
export function cardHtml(x, card, { act, no, pageClass = '' }) {
  const s = picksOf(x.id, card, pageClass), cls = (card.classes || []).find(c => c.id === s.classId) || { id: card.classId, name: card.className };
  const r = roster(cls.id), total = r ? r.students.length : null, groups = r ? r.groups : [];
  const id = esc(x.id), whole = !!card.bookOnly;
  const seg = (k, label, sub) => `<button type="button" class="oc-asgseg${s.kind === k ? ' on' : ''}" role="radio" aria-checked="${s.kind === k}" data-asg="kind" data-turn="${id}" data-v="${k}"${whole && k !== 'all' ? ' disabled' : ''}><b>${esc(label)}</b><span>${esc(sub)}</span></button>`;
  const segs = `<div class="oc-asgsegs" role="radiogroup" aria-label="${esc(L('who.q'))}">${seg('all', L('seg.all'), total === null ? '…' : L('seg.allN', { count: total }))}${seg('group', L('seg.group'), r ? L('seg.groupN', { count: groups.filter(g => g.count).length }) : '…')}${seg('students', L('seg.some'), s.kind === 'students' && s.ids.size ? L('seg.picked', { count: s.ids.size }) : total === null ? '…' : L('seg.any', { count: total }))}</div>`;
  let pick = '';
  if (s.kind === 'group' && r) {
    pick = `<p class="oc-asgq">${esc(L('group.q'))}</p><div class="oc-asggroups">${groups.map(g => `<button type="button" class="oc-asgg${s.group === g.id ? ' on' : ''}" data-asg="group" data-turn="${id}" data-v="${esc(g.id)}" aria-pressed="${s.group === g.id}"${g.count ? '' : ' disabled'}><i class="oc-asgdot" style="--c:${esc(g.color)}"></i><span dir="auto">${esc(g.name || L('unnamed'))}</span> · ${g.count}</button>`).join('')}</div>`;
  }
  if (s.kind === 'students' && r) {
    const dot = new Map(); for (const g of groups) for (const m of g.members) dot.set(m, g.color);
    const qq = s.q.trim().toLowerCase();
    pick = `<p class="oc-asgq">${esc(L('students.q'))}</p><div class="oc-asgfind"><input class="input" type="search" data-asg="find" data-turn="${id}" placeholder="${esc(L('students.find'))}" aria-label="${esc(L('students.find'))}" value="${esc(s.q)}" autocomplete="off"><b class="oc-asgcount" aria-live="polite">${esc(L('seg.picked', { count: s.ids.size }))}</b></div>
      <ul class="oc-asglist">${r.students.map(st => { const on = s.ids.has(st.id); return `<li${qq && !st.name.toLowerCase().includes(qq) ? ' hidden' : ''}><label class="oc-asgst${on ? ' on' : ''}"><input type="checkbox" data-asg="student" data-turn="${id}" value="${esc(st.id)}"${on ? ' checked' : ''}>${dot.has(st.id) ? `<i class="oc-asgdot" style="--c:${esc(dot.get(st.id))}"></i>` : '<i class="oc-asgdot none"></i>'}<span class="oc-name" dir="auto">${esc(st.name)}</span></label></li>`; }).join('')}</ul>`;
  }
  const dueChip = s.dueOn && s.due ? `${ic('📅', 16)} ${esc(fmtDay(s.due))}` : `${ic('📅', 16)} ${esc(L('due.pick'))}`;
  const due = `<p class="oc-asgq">${esc(L('due.q'))} <span class="oc-asgopt">${esc(L('due.optional'))}</span></p><div class="oc-asgdue"><button type="button" class="oc-asgchip${s.dueOn ? '' : ' on'}" data-asg="nodue" data-turn="${id}" aria-pressed="${!s.dueOn}">${esc(L('due.none'))}</button><button type="button" class="oc-asgchip${s.dueOn ? ' on' : ''}" data-asg="due" data-turn="${id}" aria-pressed="${s.dueOn}">${dueChip}</button>${s.dueOn ? `<input class="input oc-asgdate" type="date" data-asg="day" data-turn="${id}" value="${esc(s.due)}" aria-label="${esc(L('due.pick'))}">` : ''}</div>`;
  const w = whoText(s, r);
  const menu = (card.classes || []).length > 1 ? `<label class="oc-asgclass"><span>${esc(L('class.q'))}</span><select class="input" data-asg="class" data-turn="${id}">${card.classes.map(c => `<option value="${esc(c.id)}"${c.id === cls.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : '';
  const share = (card.classes || []).length > 1 ? !!(card.classes.find(c => c.id === cls.id) || {}).share : !!card.share;
  const notes = [share ? `<p class="oc-hsub">${ic('🔗', 14)} <span dir="auto">${esc(L('share', { class: cls.name }))}</span></p>` : '',
    whole ? `<p class="oc-hsub">${esc(L('bookWhole'))}</p>` : '',
    r && r.gc && s.kind !== 'all' ? `<p class="oc-hsub">${ic('🎓', 14)} ${esc(L('gcWhole'))}</p>` : ''].join('');
  return `<div class="oc-change oc-cls oc-act oc-asg" data-asgcard="${id}"><p class="oc-asgh">${ic(ICON[card.what] || '🎒', 20)} <b dir="auto">${esc(L('title', { title: card.title || '' }))}</b></p>
    <p class="oc-hsub" dir="auto">${esc([card.sub || L(`kind.${KIND[card.what] || 'game'}`), cls.name].filter(Boolean).join(' · '))}</p>${menu}
    <p class="oc-asgq">${esc(L('who.q'))}</p>${segs}${pick}${due}${notes}
    <p class="oc-asgsee" role="note">${ic('⚠️', 16)} <span>${esc(L('see.lead'))} <b dir="auto">${esc(t('js.companion-assign.see.who', { who: w.text, class: cls.name }))}</b> ${esc(L('see.after'))}</span></p>
    <p class="oc-asgerr err" role="alert"></p>
    <div class="oc-acts"><button type="button" class="btn btn-sm btn-primary" data-c="act" data-act="${act}" data-turn="${id}"${w.ok ? '' : ' aria-disabled="true"'}>${ic('🎒', 16)} ${esc(L('assign'))}</button><button type="button" class="btn btn-sm" data-c="act" data-act="${no}" data-turn="${id}">${esc(L('cancel'))}</button></div></div>`;
}

/** The tap's value: { to, due, classId } as JSON, or null when the picks are not complete (the card says why). */
export function tapValue(turnId) {
  const s = sel.get(turnId); if (!s) return JSON.stringify({ to: { kind: 'all', ids: [] }, due: '' });
  const r = rosters.get(s.classId); const ro = r && r.data;
  if (s.kind === 'group' && !(ro && ro.groups.some(g => g.id === s.group && g.count))) return { why: L('err.pickGroup') };
  if (s.kind === 'students' && !s.ids.size) return { why: L('err.pickStudents') };
  if (s.dueOn && !s.due) return { why: L('err.pickDay') };
  return JSON.stringify({ to: { kind: s.kind, ids: s.kind === 'group' ? [s.group] : s.kind === 'students' ? [...s.ids] : [] }, due: s.dueOn ? s.due : '', classId: s.classId || '' });
}
/** A card's own error line (the server's reason when a tap did not assign). -> whether the card was there */
export function cardErr(turnId, msg) {
  const el = document.querySelector(`[data-asgcard="${CSS.escape(turnId)}"] .oc-asgerr`);
  if (el) el.textContent = msg || '';
  return !!el;
}

/** The done card (A-5): "Assigned to <who> in <class>", the title and due day, the students' names (this page only),
 *  then See it in Assigned and Undo (the chat's own). c: the change ({ classId, className, title, students, to, ids, due }). */
export function doneHtml(c) {
  const r = roster(c.classId), to = c.to || { kind: c.students ? 'students' : 'all', n: c.students || 0 };
  const g = to.kind === 'group' && r ? r.groups.find(x => x.id === to.group) : null;
  const who = to.kind === 'all' ? L('done.all') : to.kind === 'group' ? (g ? L('who.group', { name: g.name || L('unnamed'), count: to.n }) : L('who.some', { count: to.n })) : L('who.some', { count: to.n || c.students || 0 });
  const names = r && (c.ids || []).length ? c.ids.map(id => (r.students.find(s => s.id === id) || {}).name).filter(Boolean) : [];
  const due = c.due ? L('done.due', { day: fmtDay(dayOf(c.due)) }) : '';
  return `<div class="oc-asgdone"><p class="oc-asgh">${ic('✓', 18)} <b dir="auto">${esc(L('done.title', { who, class: c.className || (r && r.className) || '' }))}</b></p>
    <p class="oc-hsub" dir="auto">${esc([`“${c.title || ''}”`, due].filter(Boolean).join(' · '))}</p>${names.length ? `<p class="oc-hsub oc-asgnames" dir="auto">${esc(names.join(', '))}</p>` : ''}</div>`;
}
/** See it in Assigned: the class's Hub with its Assigned drawer open. */
export const seeHtml = c => `<a class="btn btn-sm oc-open oc-asgsee-btn" href="/class/${encodeURIComponent(c.classId)}/hub?drawer=assigned">${ic('🎒', 16)} ${esc(L('done.see'))}</a>`;

// ---------------------------------------------------------------- Open in Hub (build cards)
// A build card's Open in Hub (public/js/companion-tools.js, companion-build.js): what to do with it in a class's Hub,
// by kind. A worksheet: Show on my screen, Hand out, Keep it for later (My desk). A board: Start with my class (the
// board loaded into the room), Hand out, Full page. An activity: Hand out, and Host live where it can run live. Slides:
// Show on my screen (the slideshow, in a Hub window when the Hub has them). The class is the chat's (the page's) or,
// elsewhere, the teacher's first with a class menu. On that class's Hub page the Hub does it in place ('oomba:hub');
// anywhere else the Hub opens with ?use=<kind>:<id>:<how> (public/js/homeroom-use.js).
const hubOpen = new Set();   // the cards whose Open in Hub is open (key: turn and job)
const hubPick = new Map();   // key -> the class picked on its menu
let hubList = null;          // the teacher's Hub classes ([{ id, name }]), once asked
let hubArea = false;         // they have the Teacher Area (Hub windows): Keep it for later waits there, not on My desk
/** Keep it for later's words: the Teacher Area's Ready cards (public/js/hub-area.js), or My desk without Hub windows. */
const areaOn = () => hubArea || !!document.getElementById('hr-area-panel');
const hubText = (kind, h) => L(kind === 'sheet' && h === 'keep' && areaOn() ? 'hub.sheet.keepAreaText' : `hub.${kind}.${h}Text`);
const pageClassOf = () => { try { const p = JSON.parse(document.body.dataset.oc || 'null'); return p && p.classId ? { id: p.classId, name: p.name || '' } : null; } catch { return null; } };
const HUB_CHOICES = { sheet: ['show', 'hand', 'keep'], board: ['start', 'hand', 'full'], game: ['hand', 'live'], deck: ['show'] };
const HUB_ICON = { show: '📺', hand: '🎒', keep: '📌', start: '✦', full: '⤢', live: '📡', screen: '📺' };
/** The button in a build card's grid ("Open in Hub", one line). */
export const hubBtnHtml = key => `<button type="button" class="btn btn-sm ocb-hub${hubOpen.has(key) ? ' on' : ''}" data-hub="toggle" data-key="${esc(key)}" aria-expanded="${hubOpen.has(key)}">${ic('🏫', 16)} <span>${esc(L('hub.btn'))}</span></button>`;
/** The choices under the grid, while open. item: { kind: 'sheet' | 'board' | 'game', id, live?, liveId? (a game's live
 *  version, hosted instead of it: one chat card per activity), noHand? (a live-only game: Host live only), screen? (a
 *  quiet game: Show on my screen only, id its slug) } */
export function hubMenuHtml(key, item) {
  if (!hubOpen.has(key)) return '';
  const here = pageClassOf();
  if (!here && !hubList) { hubClasses(); return `<div class="oc-hubmenu" aria-busy="true"><span class="oc-pulse" aria-hidden="true"></span></div>`; }
  const list = here ? [here] : hubList;
  if (!list.length) return `<div class="oc-hubmenu"><p class="oc-hsub">${esc(L('hub.noClass'))}</p></div>`;
  const cur = list.find(c => c.id === hubPick.get(key)) || list[0];
  const menu = list.length > 1 ? `<label class="oc-asgclass"><span>${esc(L('class.q'))}</span><select class="input" data-hub="class" data-key="${esc(key)}">${list.map(c => `<option value="${esc(c.id)}"${c.id === cur.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : '';
  // (a game that can be live: Host live first, the reason Open in Hub is on an activity's card)
  // (an activity card's Host live, item.turn: the live setup in the chat itself, its own card, never the Hub's setup layer;
  // docs/decisions.md "Chat: live setup in the chat (1 Dec 2026)")
  // (a quiet game, a noise meter: Show on my screen only, its id the game's slug)
  const hows = item.screen ? ['screen'] : (item.kind === 'game' && item.live ? ['live', 'hand'] : HUB_CHOICES[item.kind]).filter(h => (h !== 'live' || item.live) && !(h === 'hand' && item.noHand));
  return `<div class="oc-hubmenu" role="group" aria-label="${esc(L('hub.in', { class: cur.name }))}"><p class="oc-hubh">${ic('🏫', 16)} <b dir="auto">${esc(L('hub.in', { class: cur.name }))}</b></p>${menu}
    ${hows.map(h => `<button type="button" class="oc-hubc" ${h === 'live' && item.turn ? `data-c="act" data-act="hostLiveCard" data-turn="${esc(item.turn)}" data-v="${esc(`${item.liveId || item.id}|${cur.id}|${document.documentElement.lang || 'en'}`)}"` : 'data-hub="go"'} data-key="${esc(key)}" data-kind="${esc(item.kind)}" data-id="${esc(h === 'live' && item.liveId ? item.liveId : item.id)}" data-how="${h}" data-class="${esc(cur.id)}"><span class="oc-hubi" aria-hidden="true">${ic(HUB_ICON[h], 22)}</span><span class="oc-hubt"><b>${esc(L(`hub.${item.kind}.${h}`))}</b><span>${esc(hubText(item.kind, h))}</span></span></button>`).join('')}</div>`;
}
function hubClasses() {
  if (hubList || hubClasses.asked) return; hubClasses.asked = true;
  api('/api/companion/hub-classes', { background: true }).then(r => { hubList = r.classes || []; hubArea = !!r.area; redraw(); }).catch(() => { hubList = []; redraw(); });
}
/** Go: in place on that class's Hub, else the Hub opened with it. */
function hubGo(b) {
  const cid = b.dataset.class, kind = b.dataset.kind, id = b.dataset.id, how = b.dataset.how;
  // (the chat steps down to its bar, so the board, the class screen or the yellow bar is in view)
  if (location.pathname === `/class/${cid}/hub` && document.getElementById('homeroom')) {
    hubOpen.delete(b.dataset.key); redraw();
    if (chatRef) chatRef.setMode('min', { focus: false });
    document.dispatchEvent(new CustomEvent('oomba:hub', { detail: { classId: cid, kind, id, how } }));
    return;
  }
  try { sessionStorage.setItem('oc:companion', 'min'); } catch { /* the chat opens as it was */ }
  location.href = `/class/${encodeURIComponent(cid)}/hub?use=${encodeURIComponent(`${kind}:${id}:${how}`)}`;
}

/** The card's own controls (not taps that reach the server): who, a group, students, the search, the due day, the class. */
export function wire(root, draw, chat = null) {
  redraw = draw; chatRef = chat;
  const again = () => { const f = document.activeElement; const keep = f && f.dataset && f.dataset.asg === 'find' ? { turn: f.dataset.turn, at: f.selectionStart } : null; draw();
    if (keep) { const el = root.querySelector(`[data-asg="find"][data-turn="${CSS.escape(keep.turn)}"]`); if (el) { el.focus(); try { el.setSelectionRange(keep.at, keep.at); } catch { /* not a text field */ } } } };
  root.addEventListener('click', e => {
    const hb = e.target.closest('button[data-hub]');
    if (hb) { if (hb.dataset.hub === 'toggle') { const k = hb.dataset.key; if (hubOpen.has(k)) hubOpen.delete(k); else hubOpen.add(k); draw(); } else if (hb.dataset.hub === 'go') hubGo(hb); return; }
    const b = e.target.closest('button[data-asg]'); if (!b || b.disabled) return;
    const s = sel.get(b.dataset.turn); if (!s) return;
    const k = b.dataset.asg;
    if (k === 'kind') s.kind = b.dataset.v;
    else if (k === 'group') s.group = b.dataset.v;
    else if (k === 'nodue') { s.dueOn = false; }
    else if (k === 'due') { s.dueOn = true; if (!s.due) { const d = new Date(); d.setDate(d.getDate() + 1); s.due = d.toISOString().slice(0, 10); } }
    else return;
    cardErr(b.dataset.turn, ''); again();
    if (k === 'due') { const el = root.querySelector(`[data-asg="day"][data-turn="${CSS.escape(b.dataset.turn)}"]`); if (el) { el.focus(); try { el.showPicker(); } catch { /* not every browser */ } } }
  });
  root.addEventListener('change', e => {
    const hs = e.target.closest('select[data-hub="class"]'); if (hs) { hubPick.set(hs.dataset.key, hs.value); draw(); return; }
    const el = e.target.closest('[data-asg]'); if (!el) return;
    const s = sel.get(el.dataset.turn); if (!s) return;
    if (el.dataset.asg === 'student') { if (el.checked) s.ids.add(el.value); else s.ids.delete(el.value); again(); }
    else if (el.dataset.asg === 'day') { s.due = el.value || ''; again(); }
    else if (el.dataset.asg === 'class') { s.classId = el.value; s.group = ''; s.ids = new Set(); again(); }
  });
  root.addEventListener('input', e => {
    const el = e.target.closest('[data-asg="find"]'); if (!el) return;
    const s = sel.get(el.dataset.turn); if (!s) return;
    s.q = el.value; const qq = s.q.trim().toLowerCase();
    for (const li of el.closest('.oc-asg').querySelectorAll('.oc-asglist li')) li.hidden = !!qq && !li.textContent.toLowerCase().includes(qq);
  });
}
