// The Builder in the Oomba chat (docs/decisions.md "Builder in the chat (phase 2)"; services/companion-build.js): the
// cards public/js/companion.js draws for a game built in the chat.
//   - the ask card: each question a stack of choice cards (icon, bold label, one plain line), the picked one checked; each
//     pick is kept on the card's own turn on the server (buildPick), so it survives a reload;
//   - the plan card: what students do, what goes to the Builder (the topic, grade, where and help the server reads back
//     from the plan it sends: card.sends) and the teacher's own words in a box they may edit (sent as they are),
//     Build it (one tap, one of today's builds) and Change;
//   - the game's job card: while it builds, the Builder's real steps (GET /api/companion/build/:gameId every 1.5 s) and
//     a thin bar by steps done; when it is done, Oomba's words about what was checked, the game's own sandboxed preview
//     (16:10, a still picture: a tap on it plays it full screen; its address is minted for this viewer), the version line and Play, Change, Assign, Host
//     live, Open in Studio ("Studio" on a narrow card). A change by message shows the version before it, with "Version 2 building…" over it.
import { t, api, esc } from '/js/app.js';
import { iconHtml } from '/js/icons.js';
import * as BUS from '/js/oomba-bus.js';
import { hubBtnHtml, hubMenuHtml } from '/js/companion-assign.js';
import { noteMade } from '/js/oomba-made.js';

const L = (k, v) => t(`js.companion-build.${k}`, v);
/** Studio with Oomba (docs/decisions.md "Builder in the chat (phase 3)"): the game open in Studio, whose big preview is
 *  beside the chat ({ id, shown: the version on screen }), or null on any other page. Its cards are compact there. */
const studio = () => { const a = BUS.page(); const g = a && typeof a.game === 'function' ? a.game() : null; return g && g.id ? g : null; };
const inStudio = gameId => { const g = studio(); return !!g && g.id === gameId; };
const ic = (e, size = 18) => iconHtml(e, { size });
const ICON = { game: '🎮', lesson: '📋', devices: '💻', board: '🖥️', show: '👀', hints: '💡', own: '🎯' };
const OPTIONS = { kind: ['game', 'lesson'], use: ['devices', 'board'], help: ['show', 'hints', 'own'] };
const ROWS = ['safe', 'plan', 'write', 'play', 'scan'];
const POLL_MS = 1500;

const S = { chat: null, picks: new Map(), told: new Map(), live: new Map(), seen: new Map(), pv: new Map(), asked: new Set(), timer: null, pend: new Set(), made: new Set(),
  // the done card's Versions: each game's versions (newest first), and the version a card shows (job id -> version id)
  vers: new Map(), cardV: new Map(), states: new Map(), newsAt: 0, fill: null, wait: new Map() };
// A read that failed is asked again later, each time twice as long (3 s up to a minute), and one that is gone (404: the
// activity was deleted) never again, rather than every tick forever.
const due = key => { const w = S.wait.get(key); return !w || (!w.gone && Date.now() >= w.at); };
function failed(key, e) { const n = ((S.wait.get(key) || {}).n || 0) + 1; S.wait.set(key, { n, gone: !!e && e.status === 404, at: Date.now() + Math.min(60e3, 3e3 * 2 ** (n - 1)) }); }
/** The chat panel (oomba-chat.js mountChat), once mounted. */
export function setChat(chat) {
  S.chat = chat;
  // What the teacher types in a plan's box stays while the panel redraws (it goes only with Build it).
  chat.root.addEventListener('input', e => { const el = e.target.closest && e.target.closest('textarea[data-ocb-told]'); if (el) S.told.set(el.dataset.ocbTold, el.value); });
  if (!S.timer) S.timer = setInterval(poll, POLL_MS);
  setTimeout(poll, 0);
}
const turns = () => ((S.chat && S.chat.state().chat && S.chat.state().chat.turns) || []);
const gameJobs = () => turns().flatMap(x => ((x.note && x.note.jobs) || []).filter(j => j.kind === 'game' && j.gameId).map(j => ({ x, j })));

// ---------------------------------------------------------------- the ask and plan cards
const gradeText = g => (!g ? '' : g === 'K' ? L('gradeK') : L('grade', { g }));
const picksOf = (x, card) => ({ ...(card.pick || {}), ...(S.picks.get(x.id) || {}) });
export function cardHtml(x, card) {
  if (card.state === 'classPick' || card.state === 'classPicked') return classHtml(x, card);
  if (card.state === 'gamePick' || card.state === 'gamePicked') return gamePickHtml(x, card);
  if (card.state === 'change' || card.state === 'changeSent' || card.state === 'changeNo') return changeHtml(x, card);
  if (card.state === 'ask' || card.state === 'answered') return askHtml(x, card);
  return planHtml(x, card);
}
function askHtml(x, card) {
  const p = picksOf(x, card), open = card.state === 'ask';
  if (!open) {
    const list = ['kind', 'use', 'help'].filter(k => card.pick && card.pick[k]).map(k => L(k === 'kind' ? `opt.${card.pick[k]}.label` : `short.${card.pick[k]}`).replace(/\.$/, ''));
    return `<div class="oc-ask done ocb-ask"><p class="oc-hsub">${ic('✓', 14)} ${esc(L('answered', { list: list.join(' · ') }))}</p></div>`;
  }
  const qs = card.asked.filter(k => !(k !== 'kind' && p.kind === 'lesson'));
  const fs = qs.map(k => `<fieldset class="ocb-q"><legend>${esc(L(`q.${k}`))}</legend><div class="ocb-opts" role="radiogroup" aria-label="${esc(L(`q.${k}`))}">${OPTIONS[k].map(o => {
    const on = p[k] === o;
    return `<button type="button" class="ocb-opt${on ? ' on' : ''}" role="radio" aria-checked="${on}" data-c="act" data-act="buildPick" data-turn="${esc(x.id)}" data-v="${k}:${o}"><span class="ocb-oi" aria-hidden="true">${ic(ICON[o], 24)}</span><span class="ocb-ot"><b>${esc(L(`opt.${o}.label`))}</b><span>${esc(L(`opt.${o}.text`))}</span></span><span class="ocb-ck" aria-hidden="true">${on ? ic('✓', 14) : ''}</span></button>`;
  }).join('')}</div></fieldset>`).join('');
  const ready = qs.every(k => p[k]);
  return `<div class="oc-hand ocb-ask" data-ocb="${esc(card.id)}">${fs}<div class="oc-acts"><button type="button" class="btn btn-sm btn-primary" data-c="act" data-act="buildPlan" data-turn="${esc(x.id)}"${ready ? '' : ' aria-disabled="true"'}>${esc(L('showPlan'))}</button></div></div>`;
}
/** Assign on a done card, for a teacher with several classes: which class first (then the assign card). */
function classHtml(x, card) {
  const list = card.classes || [];
  if (card.state !== 'classPick') {
    const c = list.find(y => y.id === card.picked);
    return `<div class="oc-ask done ocb-ask"><p class="oc-hsub">${ic('✓', 14)} <span dir="auto">${esc(c ? c.name : '')}</span></p></div>`;
  }
  return `<div class="oc-hand ocb-ask" data-ocb="${esc(card.id)}"><fieldset class="ocb-q"><legend dir="auto">${esc(L('asg.pick', { title: card.title || '' }))}</legend><div class="ocb-opts">${list.map(c => `<button type="button" class="ocb-opt" data-c="act" data-act="buildClass" data-turn="${esc(x.id)}" data-v="${esc(c.id)}"><span class="ocb-oi" aria-hidden="true">${ic('🎒', 22)}</span><span class="ocb-ot"><b dir="auto">${esc(c.name)}</b></span></button>`).join('')}</div></fieldset></div>`;
}
/** A change to one of the teacher's games from another page (docs/decisions.md "Chat edits from anywhere (29 Nov)"):
 *  which game first, when several fit. */
function gamePickHtml(x, card) {
  const list = card.games || [];
  if (card.state !== 'gamePick') {
    const g = list.find(y => y.id === card.picked);
    return `<div class="oc-ask done ocb-ask"><p class="oc-hsub">${ic('✓', 14)} <span dir="auto">${esc(g ? g.title : '')}</span></p></div>`;
  }
  return `<div class="oc-hand ocb-ask" data-ocb="${esc(card.id)}"><fieldset class="ocb-q"><legend>${esc(L('edit.pick'))}</legend><div class="ocb-opts">${list.map(g => `<button type="button" class="ocb-opt" data-c="act" data-act="buildGame" data-turn="${esc(x.id)}" data-v="${esc(g.id)}"><span class="ocb-oi" aria-hidden="true">${ic('🎮', 22)}</span><span class="ocb-ot"><b dir="auto">${esc(g.title)}</b>${g.version ? `<span>${esc(L('versionOf', { n: g.version, total: g.version }))}</span>` : ''}</span></button>`).join('')}</div></fieldset></div>`;
}
/** The game and the teacher's own words, before they go to its Builder: Send to the Builder / Not now. */
function changeHtml(x, card) {
  const v = Number(card.version) || 0;
  const head = `<h4>${ic('✏️', 18)} <span dir="auto">${esc(L('edit.title', { title: card.title || '' }))}</span></h4><p class="ocb-tl">${esc(L('tell'))}</p><div class="oc-brief" dir="auto">${esc(card.words || '')}</div><p class="oc-hsub">${esc(v ? L('edit.versions', { n: v, next: v + 1 }) : L('edit.first'))}</p>`;
  if (card.state !== 'change') return `<div class="oc-hand ocb-plan done">${head}<p class="oc-hsub">${ic(card.state === 'changeSent' ? '✓' : '➖', 14)} ${esc(L(card.state === 'changeSent' ? 'edit.sent' : 'edit.declined'))}</p></div>`;
  return `<div class="oc-hand ocb-plan" data-ocb="${esc(card.id)}">${head}<div class="oc-acts"><button type="button" class="btn btn-sm btn-primary" data-c="act" data-act="buildSend" data-turn="${esc(x.id)}">${ic('🔨', 16)} ${esc(L('edit.send'))}</button><button type="button" class="btn btn-sm" data-c="act" data-act="buildSkip" data-turn="${esc(x.id)}">${esc(L('edit.notNow'))}</button></div></div>`;
}
/** What goes to the Builder besides the words (card.sends: the server's sendsOf, read back from the plan it sends, so
 *  the two never differ). Older cards without it show only the words. */
function sendsHtml(card) {
  const s = card.sends; if (!s) return '';
  const rows = [
    s.topic ? [L('sends.topic'), s.topic, 'auto'] : null,
    s.grade ? ['', gradeText(s.grade)] : null,   // "Grade 4" says what it is
    s.use && OPTIONS.use.includes(s.use) ? [L('sends.where'), L(`short.${s.use}`)] : null,
    s.help && OPTIONS.help.includes(s.help) ? [L('sends.help'), L(`short.${s.help}`)] : null,
  ].filter(Boolean);
  return rows.length ? `<ul class="ocb-sends">${rows.map(([k, v, dir]) => `<li>${k ? `<b>${esc(k)}</b> ` : ''}<span${dir ? ` dir="${dir}"` : ''}>${esc(v)}</span></li>`).join('')}</ul>` : '';
}
function planHtml(x, card) {
  const p = card.pick || {};
  const sub = [L('planKind'), gradeText(card.grade), p.use ? L(`short.${p.use}`) : '', p.help ? L(`short.${p.help}`) : ''].filter(Boolean).join(' · ');
  const head = `<h4>${ic('🎮', 18)} <span dir="auto">${esc(card.title || '')}</span></h4><p class="oc-hsub">${esc(sub)}</p><ul class="ocb-does">${(card.does || []).map(d => `<li dir="auto">${esc(d)}</li>`).join('')}</ul>`;
  if (card.state !== 'plan') {
    const note = card.state === 'built' ? L('sent') : L('redone');
    return `<div class="oc-hand ocb-plan done">${head}<p class="ocb-tl">${esc(L('tell'))}</p>${sendsHtml(card)}<div class="oc-brief" dir="auto">${esc(card.told || card.words || '')}</div><p class="oc-hsub">${ic('✓', 14)} ${esc(note)}</p></div>`;
  }
  const told = S.told.has(card.id) ? S.told.get(card.id) : card.words || '';
  const left = Number(card.left) || 0;
  return `<div class="oc-hand ocb-plan" data-ocb="${esc(card.id)}">${head}
    <label class="ocb-tl" for="ocb-told-${esc(card.id)}">${esc(L('tell'))}</label>${sendsHtml(card)}
    <textarea class="ocb-told" id="ocb-told-${esc(card.id)}" data-ocb-told="${esc(card.id)}" rows="3" maxlength="2000" dir="auto">${esc(told)}</textarea>
    <div class="oc-acts"><button type="button" class="btn btn-sm btn-primary" data-c="act" data-act="buildGo" data-turn="${esc(x.id)}"${left > 0 ? '' : ' disabled'}>${ic('🔨', 16)} ${esc(L('build'))}</button><button type="button" class="btn btn-sm" data-c="act" data-act="buildRedo" data-turn="${esc(x.id)}">${esc(L('change'))}</button></div>
    <p class="ocb-uses">${esc(left > 0 ? L('uses', { left }) : L('noneLeft'))}</p></div>`;
}

// ---------------------------------------------------------------- the game's card
const defaultRows = j => ROWS.map((k, i) => ({ k, state: i === 0 && j.state === 'running' ? 'now' : 'todo' }));
const RANK = { todo: 0, now: 1, done: 2 }, STATE = ['todo', 'now', 'done'];
/** The rows never go back within one build (the server keeps the same high-water mark: companion-build.js steadyRows):
 *  each row is drawn at the furthest state this page has shown for this job, so the bar never shrinks either. A note
 *  ("Fixing something the playtest found, then testing again") goes on the row that is current. */
function steady(jobId, rows) {
  let seen = S.seen.get(jobId); if (!seen) S.seen.set(jobId, seen = {});
  const note = (rows.find(r => r.note) || {}).note;
  const out = rows.map(r => { const s = Math.max(RANK[r.state] || 0, seen[r.k] || 0); seen[r.k] = s; return { k: r.k, state: STATE[s] }; });
  const cur = out.find(r => r.state === 'now');
  if (cur && note === 'fixing') cur.note = note;
  return out;
}
function stepsHtml(rows) {
  const done = rows.filter(r => r.state === 'done').length;
  const li = rows.map(r => `<li class="ocb-s ${r.state}"><span class="ocb-sd" aria-hidden="true">${r.state === 'done' ? '✓' : r.state === 'now' ? '●' : '○'}</span><span>${esc(L(`steps.${r.k}`))}${r.state === 'now' && r.note === 'fixing' ? `<span class="ocb-snote">${esc(L('steps.fixing'))}</span>` : ''}</span>${r.state === 'now' ? `<span class="sr-only">…</span>` : ''}</li>`).join('');
  return `<ol class="ocb-steps">${li}</ol><div class="ocb-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${rows.length}" aria-valuenow="${done}" aria-label="${esc(L('steps.write'))}"><i style="width:${Math.round(done / rows.length * 100)}%"></i></div>`;
}
const pvKey = (gameId, vid, slot = '') => `${gameId}:${vid || ''}${slot ? `:${slot}` : ''}`;
/** The preview's place in the card: an empty box of the right size. The game's frame itself lives in a layer outside
 *  the chat's redrawn HTML (frames() below), laid over this box, so a redraw never reloads a game being played.
 *  The preview is a still picture of the game: never played in the card (too small to play in: the owner, 30 Nov
 *  2026). A playable one is a button that does what Play full screen does, so there is one clear way to play; the
 *  frame over it never takes taps, so a tap reaches this button and a scroll scrolls the chat. */
function previewHtml(gameId, vid, title, { over = '', playable = true, slot = '' } = {}) {
  const key = pvKey(gameId, vid, slot);
  const data = `data-ocb-pv="${esc(key)}" data-game="${esc(gameId)}" data-v="${esc(vid)}" data-title="${esc(title)}" data-over="${esc(over)}"`;
  if (playable && !over) return `<button type="button" class="ocb-pv ocb-pvgo" ${data} data-c="act" data-act="buildPlay" aria-label="${esc(L('playFull', { title }))}" title="${esc(L('btn.play'))}"></button>`;
  return `<div class="ocb-pv" ${data} role="img" aria-label="${esc(L('previewOf', { title }))}"></div>`;
}
const FAILS = ['limit', 'resting', 'tooMany', 'disabled', 'restarting', 'gone', 'notAllowed', 'restart', 'error'];
export function jobHtml(x, j) {
  const head = `<h4>${ic('🎮', 18)} <span dir="auto">${esc(j.title || '')}</span></h4>`;
  if (j.state === 'failed') {
    const again = j.retried ? '' : `<div class="oc-acts"><button type="button" class="btn btn-sm" data-c="act" data-act="jobRetry" data-turn="${esc(x.id)}" data-v="${esc(j.id)}">${esc(L('retry'))}</button></div>`;
    return `<div class="oc-made oc-made-no oc-job ocb-game" role="note">${head}<p>${ic('⚠️', 16)} ${esc(L(`fail.${FAILS.includes(j.error) ? j.error : 'error'}`))}</p>${again}</div>`;
  }
  if (j.state === 'done' && j.game) return doneHtml(x, j, head);
  const live = S.live.get(j.id);
  const rows = steady(j.id, (live && live.rows) || defaultRows(j));
  const base = Number(j.base) || 0;
  const pv = j.mode === 'change' && j.baseId && !inStudio(j.gameId) ? previewHtml(j.gameId, j.baseId, j.title, { over: `${L('vBuilding', { n: base + 1 })}\n${L('vWorks', { n: base || 1 })}`, playable: false, slot: `busy-${j.id}` }) : '';
  return `<div class="oc-made oc-job ocb-game" aria-busy="true" data-ocb-job="${esc(j.id)}">${head}${pv}<div data-ocb-steps="${esc(j.id)}">${stepsHtml(rows)}</div><p class="ocb-usually" data-ocb-eta="${esc(j.id)}">${esc(etaLine(live && live.eta))}</p></div>`;
}
let minutesF = null;
/** 2 -> "2 minutes", (2, 6) -> "2–6 minutes", in the reader's language (the browser's own plurals and ranges). */
function minutes(lo, hi = lo) {
  try {
    const loc = document.documentElement.lang || undefined;
    if (!minutesF) minutesF = new Intl.NumberFormat(loc, { style: 'unit', unit: 'minute', unitDisplay: 'long' });
    if (lo === hi) return minutesF.format(hi);
    return typeof minutesF.formatRange === 'function' ? minutesF.formatRange(lo, hi) : `${new Intl.NumberFormat(loc).format(lo)}-${minutesF.format(hi)}`;
  } catch { return lo === hi ? `${hi} min` : `${lo}-${hi} min`; }
}
/** The card's time line from the build's own estimate (GET /api/companion/build/:gameId eta: recent real builds of this
 *  kind, or a first guess that says "About"); before the first answer, no number at all. */
function etaLine(e) {
  if (!e) return L('usually');
  if (e.show === 'under') return L('etaUnder');
  const time = e.show === 'range' ? minutes(e.lo, e.hi) : minutes(e.hi);
  return L(e.guess ? 'etaGuess' : 'etaRange', { time });
}
function lineOf(g) {
  const parts = [L('line.version', { n: g.number })];
  if (g.played === 'pass') parts.push(g.views && g.views.length ? L('line.sizes', { count: g.views.length }) : L('line.played'));
  else parts.push(L(g.played === 'fail' ? 'line.playFail' : 'line.noPlay'));
  parts.push(L(g.scan === 'pass' ? 'line.scanPass' : 'line.scanFail'));
  return parts.join(' · ');
}
/** Host live, only for a game that can be played live: live play for games made in the Builder stays hidden for now
 *  (the server's card says live: true only when it can be; docs/decisions.md "Builder in the chat and Studio: audit 6"). */
// (live games start in the class's Hub: /live?game= takes the teacher there with it ready; docs/decisions.md "Live games
// start in the Hub")
const hostBtn = j => (j.game && j.game.live === true ? `<a class="btn btn-sm" href="/live?game=${encodeURIComponent(j.gameId)}" title="${esc(L('btn.hostHubHint'))}">${ic('📡', 16)} ${esc(L('btn.hostHub'))}</a>` : '');
/** The done card's buttons: the one main action across the card, then the others in an even grid (2 side by side, 3 as
 *  three tiles, 4 as two rows of two, or one row of four on a wide chat), so no button is ever left alone on a row
 *  (the owner, 30 Nov 2026: "Open big" wrapped alone onto a second row). */
function actsHtml(main, rest) {
  const more = rest.filter(Boolean);
  return `<div class="oc-acts ocb-acts">${main ? main.replace('class="btn btn-sm', 'class="btn btn-sm ocb-main') : ''}${more.length ? `<div class="ocb-more ocb-n${more.length}">${more.join('')}</div>` : ''}</div>`;
}
function doneHtml(x, j, head) {
  const g = j.game;
  if (g.versionId && inStudio(j.gameId)) return compactHtml(x, j, head);
  const say = `<p class="ocb-say" dir="auto">${esc(g.say || '')}</p>`;
  // On a narrow card (three or four tiles across) the label is the short "Studio" (btn.bigShort), so it stays on one line;
  // the full "Open in Studio" stays the button's name for a screen reader (companion-build.css .ocb-lbl).
  const big = `<a class="btn btn-sm ocb-studio" href="/studio/${encodeURIComponent(j.gameId)}">${ic('↗️', 16)} <span class="ocb-lbl"><span class="ocb-lg">${esc(L('btn.big'))}</span><span class="ocb-sh" aria-hidden="true">${esc(L('btn.bigShort'))}</span></span></a>`;
  const change = `<button type="button" class="btn btn-sm" data-c="act" data-act="buildChange" data-turn="${esc(x.id)}" data-v="${esc(j.id)}">${ic('✏️', 16)} ${esc(L('btn.change'))}</button>`;
  const again = g.why === 'nothing' && !j.again ? `<button type="button" class="btn btn-sm btn-primary" data-c="act" data-act="buildAgain" data-turn="${esc(x.id)}" data-v="${esc(j.id)}">${ic('🔁', 16)} ${esc(L('retry'))}</button>` : '';
  if (!g.versionId) return `<div class="oc-made oc-made-no ocb-game ocb-done" role="note">${say}${head}${actsHtml(again, [change, big])}</div>`;
  // Versions: the card shows the version it made, or an earlier one picked here (S.cardV); the newest is the one a
  // change by message changes.
  const list = S.vers.get(j.gameId) || [];
  const vid = list.some(v => v.id === S.cardV.get(j.id)) ? S.cardV.get(j.id) : g.versionId;
  const shownN = (list.find(v => v.id === vid) || {}).number || g.number;
  const vpick = list.length > 1 ? `<label class="ocb-vers"><span>${ic('🕘', 14)} ${esc(L('versions'))}</span><select class="input" data-ocb-vers="${esc(j.id)}" data-game="${esc(j.gameId)}" aria-label="${esc(L('versions'))}">${list.map(v => `<option value="${esc(v.id)}"${v.id === vid ? ' selected' : ''}>${esc(L('versionOf', { n: v.number, total: list[0].number }))}</option>`).join('')}</select></label>` : '';
  const changed = (g.changed || []).length ? `<div class="ocb-changed"><b>${esc(L('changed'))}</b><ul>${g.changed.map(c => `<li dir="auto">${esc(c)}</li>`).join('')}</ul></div>` : '';
  const playBtn = `<button type="button" class="btn btn-sm btn-primary" data-c="act" data-act="buildPlay" data-turn="${esc(x.id)}" data-v="${esc(pvKey(j.gameId, vid))}">${ic('▶️', 16)} ${esc(L('btn.play'))}</button>`;
  const assign = g.ok ? `<button type="button" class="btn btn-sm" data-c="act" data-act="buildAssign" data-turn="${esc(x.id)}" data-v="${esc(j.id)}">${ic('🎒', 16)} ${esc(L('btn.assign'))}</button>` : '';
  // (Open in Hub: Hand out, and Host live where it can run live, in its choices under the grid: companion-assign.js)
  const key = `${x.id}:${j.id}`;
  const acts = actsHtml(playBtn, [change, assign, g.ok ? hubBtnHtml(key) : '', big]) + (g.ok ? hubMenuHtml(key, { kind: 'game', id: j.gameId, live: !!(j.game && j.game.live === true) }) : '');
  const line = vid === g.versionId ? `<p class="ocb-line">${g.ok ? ic('✓', 14) : ic('⚠️', 14)} ${esc(lineOf(g))}</p>` : `<p class="ocb-line">${ic('🕘', 14)} ${esc(L('olderShown', { n: shownN, newest: g.number }))}</p>`;
  return `<div class="oc-made ocb-game ocb-done${g.ok ? '' : ' ocb-warn'}" data-ocb-done="${esc(j.id)}">${say}${head}${previewHtml(j.gameId, vid, j.title)}${vpick}${line}${changed}${acts}</div>`;
}

/** The done card in Studio: no preview (the big one is beside the chat), "Showing big on the left" for the version on
 *  screen (Show it big for another), the checks' line, what changed, and Change, Assign and (where it can be live) Host live. */
function compactHtml(x, j, head) {
  const g = j.game, st = studio();
  const shown = st && st.shown === g.versionId;
  const where = shown ? `<p class="ocb-big">${ic('🖥️', 16)} ${esc(L(window.matchMedia('(min-width: 961px)').matches ? 'showingBig' : 'showingBigAbove'))}</p>` : `<div class="oc-acts"><button type="button" class="btn btn-sm" data-c="act" data-act="buildShow" data-turn="${esc(x.id)}" data-v="${esc(g.versionId)}">${ic('🖥️', 16)} ${esc(L('btn.showBig'))}</button></div>`;
  const changed = (g.changed || []).length ? `<div class="ocb-changed"><b>${esc(L('changed'))}</b><ul>${g.changed.map(c => `<li dir="auto">${esc(c)}</li>`).join('')}</ul></div>` : '';
  const change = `<button type="button" class="btn btn-sm" data-c="act" data-act="buildChange" data-turn="${esc(x.id)}" data-v="${esc(j.id)}">${ic('✏️', 16)} ${esc(L('btn.change'))}</button>`;
  const acts = actsHtml(g.ok ? `<button type="button" class="btn btn-sm btn-primary" data-c="act" data-act="buildAssign" data-turn="${esc(x.id)}" data-v="${esc(j.id)}">${ic('🎒', 16)} ${esc(L('btn.assign'))}</button>` : '', [g.ok ? hostBtn(j) : '', change]);
  return `<div class="oc-made ocb-game ocb-done ocb-compact${g.ok ? '' : ' ocb-warn'}" data-ocb-done="${esc(j.id)}">${`<p class="ocb-say" dir="auto">${esc(g.say || '')}</p>`}${head}${where}<p class="ocb-line">${g.ok ? ic('✓', 14) : ic('⚠️', 14)} ${esc(lineOf(g))}</p>${changed}${acts}</div>`;
}

// ---------------------------------------------------------------- taps
/** A tap on a build card. -> what companion.js's onAct returns (a result with chat, or null when handled here). */
export async function onAct(act, turn, btn) {
  const chat = S.chat; if (!chat) return null;
  if (act === 'buildPlay') { const key = btn && (btn.dataset.ocbPv || btn.dataset.v); if (key) play(key); return null; }
  if (act === 'buildShow') { const a = BUS.page(); if (a && a.show && btn && btn.dataset.v) a.show(btn.dataset.v); return null; }
  if (!turn) return null;
  if (act === 'buildPick') {
    const [k, o] = String((btn && btn.dataset.v) || '').split(':');
    if (!OPTIONS[k] || !OPTIONS[k].includes(o)) return null;
    S.picks.set(turn.id, { ...(S.picks.get(turn.id) || {}), [k]: o });
    chat.render();
    const again = chat.root.querySelector(`[data-turn="${CSS.escape(turn.id)}"][data-v="${k}:${o}"]`); if (again) again.focus();
    // kept on the card's turn on the server, so a reload shows it picked (and Show me the plan ready); the page's own
    // copy (S.picks) answers at once, and the chat is not redrawn again when the server agrees
    api('/api/companion/build/act', { method: 'POST', body: { turnId: turn.id, act, value: `${k}:${o}` } }).catch(e => chat.showErr(e.message));
    return null;
  }
  const job = (turn.note && turn.note.jobs || []).find(j => j.id === (btn && btn.dataset.v));
  if (act === 'buildChange') {
    const box = chat.root.querySelector('#oc-in') || document.getElementById('oc-in');
    if (box) { box.value = L('changeText', { title: (job && job.title) || '' }); box.dispatchEvent(new Event('input')); box.focus(); try { box.setSelectionRange(box.value.length, box.value.length); } catch { /* not a text box */ } }
    return null;
  }
  const card = turn.note && turn.note.build;
  let value = '';
  // Assign (the game is shared with the class on the assign card's own Assign), Try again, a class picked
  if ((act === 'buildAssign' || act === 'buildAgain') && job) value = job.id;
  if (act === 'buildClass' || act === 'buildGame') value = String((btn && btn.dataset.v) || '');
  if (act === 'buildPlan' && card) {
    const p = picksOf(turn, card);
    const need = card.asked.filter(k => !(k !== 'kind' && p.kind === 'lesson'));
    if (!need.every(k => p[k])) { chat.showErr(L('err.needPick')); return null; }
    value = JSON.stringify(p);
  }
  if (act === 'buildGo' && card) {
    const box = document.getElementById(`ocb-told-${card.id}`);
    value = (box ? box.value : S.told.get(card.id) || card.words || '').slice(0, 2000);
  }
  try {
    const r = await api('/api/companion/build/act', { method: 'POST', body: { turnId: turn.id, act, value } });
    if (act === 'buildGo' && card) S.told.delete(card.id);
    setTimeout(poll, 50);
    return r;
  } catch (e) { chat.showErr(e.message); return null; }
}

// ---------------------------------------------------------------- the live steps and previews
async function poll() {
  if (!S.chat || document.hidden) return;
  const list = gameJobs();
  for (const { j } of list) {
    // a new activity that finished while this page watched it: the Hub's drawer shows it at once (public/js/oomba-made.js)
    if (j.state === 'queued' || j.state === 'running') S.pend.add(j.id);
    else if (j.state === 'done' && S.pend.has(j.id) && !S.made.has(j.id) && j.game && j.game.ok && j.mode !== 'change' && j.gameId) { S.made.add(j.id); noteMade('game', j.gameId); }
    if ((j.state === 'queued' || j.state === 'running') && j.gameId) {
      try {
        const r = await api(`/api/companion/build/${encodeURIComponent(j.gameId)}`, { background: true });
        if (r.rows) S.live.set(j.id, r);   // per job: a later build of the same game starts from its own rows
        const box = S.chat.root.querySelector(`[data-ocb-steps="${CSS.escape(j.id)}"]`);
        if (box && r.rows) box.innerHTML = stepsHtml(steady(j.id, r.rows));
        const line = S.chat.root.querySelector(`[data-ocb-eta="${CSS.escape(j.id)}"]`);
        if (line && r.rows) line.textContent = etaLine(r.eta);
      } catch { /* the next tick asks again */ }
    }
    const vid = j.state === 'done' && j.game ? (S.cardV.get(j.id) || j.game.versionId) : j.mode === 'change' ? j.baseId : null;
    if (vid) await preview(j.gameId, vid);
    if (j.state === 'done' && j.game && j.game.versionId && !inStudio(j.gameId)) await versionsOf(j.gameId, j.game.versionId);
  }
  readyNotice(list);
  frames();
}
/** The game's versions for the done card's Versions (read again when a newer version lands). */
async function versionsOf(gameId, newest) {
  const have = S.vers.get(gameId);
  if (have && have.some(v => v.id === newest)) return;
  const k = `vers:${gameId}:${newest}`;
  if (S.asked.has(k) || !due(k)) return;
  S.asked.add(k);
  try {
    const r = await api(`/api/companion/build/${encodeURIComponent(gameId)}`, { background: true });
    if (Array.isArray(r.versions)) { S.vers.set(gameId, r.versions); if (r.versions.length > 1 && S.chat) S.chat.render(); }
  } catch (e) { S.asked.delete(k); failed(k, e); }
}
/** "Your game is ready" (the layout's own notice), when a game's card is done (first seen done on this page, or turned
 *  done while it is open): the build ended while the teacher was here, on any page, or just before. The server tells
 *  each build once (the layout marks what it showed when the page opened), so asking again never repeats it. */
function readyNotice(list) {
  let fresh = false;
  for (const { j } of list) {
    const was = S.states.get(j.id);
    S.states.set(j.id, j.state);
    if (was !== 'done' && j.state === 'done') fresh = true;
  }
  if (!fresh || Date.now() - S.newsAt < 3000) return;
  S.newsAt = Date.now();
  const g = studio();
  api(`/api/companion/build/news${g ? `?not=${encodeURIComponent(g.id)}` : ''}`, { background: true }).then(r => {
    if (!r || !r.html) return;
    const main = document.getElementById('main'); if (!main) return;
    const p = document.createElement('p');
    p.className = `notice ${r.kind === 'stopped' ? 'warn' : 'good'} pagenote ocb-news`;
    p.setAttribute('role', 'status');
    p.innerHTML = `${ic({ ready: '✨', question: '💬', stopped: '⚠️' }[r.kind] || '✨', 20)} ${r.html}`;
    main.prepend(p);
  }).catch(() => { /* the next page's layout says it */ });
}
// A version picked on a done card: that version in the card's preview (this viewer's own address, made once).
document.addEventListener('change', e => {
  const sel = e.target && e.target.closest && e.target.closest('select[data-ocb-vers]');
  if (!sel || !S.chat) return;
  S.cardV.set(sel.dataset.ocbVers, sel.value);
  preview(sel.dataset.game, sel.value).then(() => { if (S.chat) S.chat.render(); });
  S.chat.render();
  const again = S.chat.root.querySelector(`select[data-ocb-vers="${CSS.escape(sel.dataset.ocbVers)}"]`); if (again) again.focus();
});
/** This viewer's own preview address for one version (once). */
async function preview(gameId, vid) {
  const key = pvKey(gameId, vid);
  if (S.pv.has(key) || S.asked.has(key) || !due(key)) return;
  S.asked.add(key);
  try {
    const r = await api(`/api/companion/build/${encodeURIComponent(gameId)}?v=${encodeURIComponent(vid)}`, { background: true });
    if (r.preview) { S.pv.set(key, r.preview); frames(); }
  } catch (e) { S.asked.delete(key); failed(key, e); }
}

// ---------------------------------------------------------------- the frames, kept alive across redraws
// The chat redraws its whole log (a new message, a job ending, polling), which would reload any frame inside it and
// restart a game mid-play. So each game frame lives in one layer outside the log (on <body>, fixed, clipped to the
// log), one frame per preview place (game + version, plus a slot for a change's "building" card), and is laid over
// its box after every redraw, scroll and resize. A frame is made once and loads again only for a new version.
// The card's picture is the game's whole first screen: the frame is laid out at THUMB_W x THUMB_H (16:10, like the box)
// and scaled down to the box, so nothing looks cut off mid-sentence; full screen plays it at the screen's own size.
const THUMB_W = 800;
const F = new Map();   // key -> { wrap, frame, close? }
let layer = null;
const logEl = () => (S.chat && (S.chat.root.querySelector('.oc-log') || document.getElementById('oc-log'))) || null;
function ensureLayer() {
  if (layer && layer.isConnected) return layer;
  layer = document.createElement('div');
  layer.className = 'ocb-layer';
  document.body.append(layer);
  const log = logEl();
  if (log) {
    log.addEventListener('scroll', () => sync(), { passive: true });
    new MutationObserver(() => frames()).observe(log, { childList: true, subtree: true });
    if (window.ResizeObserver) new ResizeObserver(() => sync()).observe(log);
    const panel = log.closest('.oc') || log.parentElement;
    if (panel) new MutationObserver(() => sync()).observe(panel, { attributes: true, subtree: true, attributeFilter: ['hidden', 'class', 'style', 'aria-expanded'] });
  }
  window.addEventListener('resize', () => sync());
  window.addEventListener('scroll', () => sync(), { passive: true });   // the chat docked in a page (Studio) scrolls with it
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) for (const f of F.values()) still(f); sync(); });
  return layer;
}
// A box can move without the log changing size or its children changing (a card's text wrapping again, a picture
// loading above it): each turn and box is watched for its size too, so its frame never sits off its box.
const watched = new WeakSet();
let sizes = null;
function watch(el) {
  if (!window.ResizeObserver || watched.has(el)) return;
  if (!sizes) sizes = new ResizeObserver(() => sync());
  watched.add(el); sizes.observe(el);
}
/** A frame for every preview box now in the log (made once per key), then each laid over its box. */
function frames() {
  const log = logEl(); if (!log) return;
  ensureLayer();
  for (const el of [...log.children, ...log.querySelectorAll('.oc-turn, [data-ocb-pv]')]) watch(el);
  for (const box of log.querySelectorAll('[data-ocb-pv]')) {
    const key = box.dataset.ocbPv;
    const pv = S.pv.get(pvKey(box.dataset.game, box.dataset.v));
    if (!pv) { preview(box.dataset.game, box.dataset.v); continue; }
    if (!F.has(key)) F.set(key, makeFrame(key, pv, box));
  }
  sync();
}
function makeFrame(key, pv, box) {
  const wrap = document.createElement('div');
  wrap.className = 'ocb-pvl'; wrap.dataset.key = key;
  const frame = document.createElement('iframe');
  frame.title = L('previewOf', { title: box.dataset.title || '' });
  frame.setAttribute('sandbox', pv.sandbox); frame.setAttribute('allow', 'fullscreen; autoplay'); frame.setAttribute('allowfullscreen', ''); frame.setAttribute('referrerpolicy', 'no-referrer');
  frame.tabIndex = -1;
  frame.dataset.loads = '0';
  frame.addEventListener('load', () => { frame.dataset.loads = String(Number(frame.dataset.loads) + 1); });
  frame.src = pv.url;
  wrap.append(frame);
  if (box.dataset.over) {
    const over = document.createElement('div'); over.className = 'ocb-over';
    const [a, b] = box.dataset.over.split('\n');
    const strong = document.createElement('b'); strong.textContent = a || '';
    const span = document.createElement('span'); span.textContent = b || '';
    over.append(strong, span); wrap.append(over);
  }
  // The frame never takes taps in the card (CSS: only full screen does), so a tap or a scroll over it reaches the
  // card's own box below: a tap plays it full screen, a scroll scrolls the chat.
  layer.append(wrap);
  return { wrap, frame };
}
/** Play full screen (the Play button, or a tap on the preview): the game over the whole screen, taking taps and keys;
 *  where a page cannot ask for that (an iPhone), over the whole window with a Close button. Back in the card it is a
 *  still picture again. */
function play(key) {
  frames();
  const f = F.get(key); if (!f) return;
  const whole = () => fill(key, true);
  if (f.wrap.requestFullscreen && document.fullscreenEnabled !== false) f.wrap.requestFullscreen().then(() => { f.frame.removeAttribute('tabindex'); f.frame.focus(); }).catch(whole);
  else whole();
}
/** Back in the card (full screen ended): the frame is out of the tab order again. */
function still(f) { f.frame.tabIndex = -1; }
/** The game over the whole window (where full screen is not possible), with a Close button; on: false puts it back. */
function fill(key, on) {
  const f = F.get(key); if (!f) return;
  if (on && S.fill && S.fill !== key) fill(S.fill, false);
  S.fill = on ? key : null;
  f.wrap.classList.toggle('fill', on);
  if (on && !f.close) {
    f.close = document.createElement('button'); f.close.type = 'button'; f.close.className = 'ocb-close';
    f.close.setAttribute('aria-label', t('js.app.close')); f.close.title = t('js.app.close');
    f.close.innerHTML = ic('✖️', 18);
    f.close.addEventListener('click', () => fill(key, false));
    f.wrap.append(f.close);
  } else if (!on && f.close) { f.close.remove(); f.close = null; }
  sync();
  if (on) { f.frame.removeAttribute('tabindex'); f.frame.focus(); return; }
  still(f);
  const log = logEl(), box = log && log.querySelector(`[data-ocb-pv="${CSS.escape(key)}"]`);
  if (box && box.focus) box.focus({ preventScroll: true });
}
/** Each frame over its box, clipped to the log's visible part; a frame whose box is not in the log is hidden, kept. */
function sync() {
  const log = logEl(); if (!layer || !log) return;
  const lr = log.getBoundingClientRect();
  const z = Number(getComputedStyle(log.closest('.oc') || log).zIndex) || 45;
  const big = S.fill && F.get(S.fill);
  layer.classList.toggle('fill', !!big);
  if (big) {   // one game over the whole window: the layer covers it, every other frame waits hidden
    Object.assign(layer.style, { left: '0px', top: '0px', width: '100%', height: '100%', zIndex: '2147483000' });
    for (const [, f] of F) { f.wrap.hidden = f !== big; if (f === big) Object.assign(f.wrap.style, { left: '0px', top: '0px', width: '100%', height: '100%' }); }
    return;
  }
  Object.assign(layer.style, { left: `${lr.left}px`, top: `${lr.top}px`, width: `${lr.width}px`, height: `${lr.height}px`, zIndex: String(z + 1) });
  const hist = document.getElementById('oc-hist');   // the chat history list covers the log while it is open
  const shown = lr.width > 0 && lr.height > 0 && getComputedStyle(log).visibility !== 'hidden' && !(hist && !hist.hidden && hist.getBoundingClientRect().height > 0);
  for (const [key, f] of F) {
    if (document.fullscreenElement === f.wrap) { f.wrap.hidden = false; continue; }
    const box = shown ? log.querySelector(`[data-ocb-pv="${CSS.escape(key)}"]`) : null;
    if (!box) { f.wrap.hidden = true; continue; }
    const r = box.getBoundingClientRect();
    f.wrap.hidden = false;
    Object.assign(f.wrap.style, { left: `${r.left - lr.left}px`, top: `${r.top - lr.top}px`, width: `${r.width}px`, height: `${r.height}px` });
    f.wrap.style.setProperty('--k', (r.width / THUMB_W).toFixed(4));
  }
}
