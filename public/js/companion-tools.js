// Boards, worksheets and tests made in the Oomba chat (docs/decisions.md "Manipulatives and Figures AI in the chat (29
// Nov)"; services/companion-tools.js): the cards public/js/companion.js draws for them.
//   - the ask card: only what the request left out (a board: the tool, the grade, the topic, how many tasks; Figures:
//     worksheet or test, the grade, the topic, how many questions, the units); the picks stay in this page until "Show
//     me the plan";
//   - the plan card: what students will do, the teacher's own words in a box they may edit, Make it and Change; a change
//     card names the item and the version it makes;
//   - the pick cards: which of the teacher's items a change means, which class to assign to;
//   - the job card: the job's real steps, its time so far and the estimate (GET /api/companion/tools/job/:id every
//     1.5 s); when it is done, Oomba's words about what was checked, the board or the sheet read back (GET
//     /api/companion/tools/item/:kind/:id), the version, and Open, Assign, Change and Undo.
import { t, api, esc } from '/js/app.js';
import { iconHtml } from '/js/icons.js';
import { TOOLS as MANIP_TOOLS } from '/js/manip-data.js';
import { hubBtnHtml, hubMenuHtml } from '/js/companion-assign.js';
import { noteMade } from '/js/oomba-made.js';

const L = (k, v) => t(`js.companion-tools.${k}`, v);
const ic = (e, size = 18) => iconHtml(e, { size });
const POLL_MS = 1500;
const KINDS = { 'board-draft': 'board', 'sheet-draft': 'sheet' };
const QUESTIONS = { board: ['tool', 'grade', 'topic', 'count'], sheet: ['purpose', 'grade', 'topic', 'count', 'units'] };
const COUNTS = { board: [3, 4, 6, 8], sheet: [4, 6, 8, 10, 12] };
const GRADES = { board: ['K', '1', '2', '3', '4', '5', '6', '7', '8'], sheet: ['K', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'] };
const UNITS = ['none', 'cm', 'm', 'in', 'ft'];
const TOOLS = MANIP_TOOLS.map(x => x.slug);
const toolName = slug => (MANIP_TOOLS.find(x => x.slug === slug) || {}).name || slug;
const ICON = { board: '🧮', sheet: '📐', test: '📝' };

const S = { chat: null, picks: new Map(), told: new Map(), live: new Map(), items: new Map(), asked: new Set(), timer: null, skew: 0, pend: new Set(), made: new Set(), gone: new Set(), wait: new Map() };
// A read that failed is asked again later, each time twice as long (3 s up to a minute), never every tick; a board or a
// sheet that is gone (404: deleted since) is never asked for again and its card says so (staging recheck).
const BACKOFF = [3e3, 60e3];
/** May key be asked now? (not while it waits after a failure) */
const due = key => { const w = S.wait.get(key); return !w || Date.now() >= w.at; };
function failed(key) { const n = ((S.wait.get(key) || {}).n || 0) + 1; S.wait.set(key, { n, at: Date.now() + Math.min(BACKOFF[1], BACKOFF[0] * 2 ** (n - 1)) }); }
/** The board or the sheet this card made was deleted (its read came back 404). */
export const isGone = (kind, id) => S.gone.has(`${kind}:${id}`);
export const isKind = k => !!KINDS[k];
/** The chat panel (oomba-chat.js mountChat), once mounted. */
export function setChat(chat) {
  S.chat = chat;
  // What the teacher types in a plan's box or an ask card's topic stays while the panel redraws.
  chat.root.addEventListener('input', e => {
    const el = e.target;
    if (el.matches && el.matches('textarea[data-mk-told]')) S.told.set(el.dataset.mkTold, el.value);
    if (el.matches && el.matches('[data-mk-q]')) S.picks.set(el.dataset.turn, { ...(S.picks.get(el.dataset.turn) || {}), [el.dataset.mkQ]: el.value });
  });
  chat.root.addEventListener('change', e => {
    const el = e.target;
    if (el.matches && el.matches('select[data-mk-q]')) S.picks.set(el.dataset.turn, { ...(S.picks.get(el.dataset.turn) || {}), [el.dataset.mkQ]: el.value });
  });
  if (!S.timer) S.timer = setInterval(poll, POLL_MS);
  setTimeout(poll, 0);
}
const turns = () => ((S.chat && S.chat.state().chat && S.chat.state().chat.turns) || []);
const myJobs = () => turns().flatMap(x => ((x.note && x.note.jobs) || []).filter(j => KINDS[j.kind]).map(j => ({ x, j })));

// ---------------------------------------------------------------- the ask, plan and pick cards
const gradeText = g => (!g ? '' : g === 'K' ? L('gradeK') : L('grade', { g }));
const optLabel = (k, v) => (k === 'count' ? String(v) : k === 'grade' ? gradeText(v) : L(`opt.${k}.${v}`));
const picksOf = (x, card) => ({ ...(card.pick || {}), ...(S.picks.get(x.id) || {}) });
export function cardHtml(x, card) {
  if (card.state === 'ask' || card.state === 'answered' || card.state === 'redone' && !card.does) return askHtml(x, card);
  if (card.state === 'itemPick' || card.state === 'picked') return itemHtml(x, card);
  if (card.state === 'classPick' || card.state === 'classPicked') return classHtml(x, card);
  return planHtml(x, card);
}
function askHtml(x, card) {
  const p = picksOf(x, card);
  if (card.state !== 'ask') {
    const list = QUESTIONS[card.kind].filter(k => card.pick && card.pick[k] && card.pick[k] !== 'none').map(k => (k === 'topic' ? card.pick[k] : k === 'tool' ? toolName(card.pick[k]) : optLabel(k, card.pick[k])));
    return `<div class="oc-ask done ocb-ask"><p class="oc-hsub">${ic('✓', 14)} <span dir="auto">${esc(L('answered', { list: list.join(' · ') }))}</span></p></div>`;
  }
  const one = k => {
    const id = `mk-${k}-${esc(card.id)}`;
    const legend = esc(L(`q.${k}${k === 'count' ? `.${card.kind}` : ''}`));
    if (k === 'topic') return `<div class="ocb-q mk-q"><label class="mk-l" for="${id}">${legend}</label><input class="input mk-in" id="${id}" type="text" maxlength="80" dir="auto" data-mk-q="topic" data-turn="${esc(x.id)}" value="${esc(p.topic || '')}" placeholder="${esc(L(`hint.${card.kind}`))}"></div>`;
    if (k === 'tool' || k === 'grade') {
      const list = k === 'tool' ? TOOLS : GRADES[card.kind];
      return `<div class="ocb-q mk-q"><label class="mk-l" for="${id}">${legend}</label><select class="input mk-in" id="${id}" data-mk-q="${k}" data-turn="${esc(x.id)}"><option value="">${esc(L('choose'))}</option>${list.map(v => `<option value="${esc(v)}"${String(p[k] || '') === v ? ' selected' : ''}>${esc(k === 'tool' ? toolName(v) : gradeText(v))}</option>`).join('')}</select></div>`;
    }
    const list = k === 'count' ? COUNTS[card.kind] : k === 'purpose' ? ['worksheet', 'test'] : UNITS;
    return `<fieldset class="ocb-q mk-q"><legend>${legend}</legend><div class="mk-chips" role="radiogroup" aria-label="${legend}">${list.map(v => {
      const on = String(p[k] ?? '') === String(v);
      return `<button type="button" class="mk-chip${on ? ' on' : ''}" role="radio" aria-checked="${on}" data-c="act" data-act="mkPick" data-turn="${esc(x.id)}" data-v="${k}:${esc(v)}">${k === 'purpose' ? `${ic(v === 'test' ? ICON.test : ICON.sheet, 16)} ` : ''}${esc(optLabel(k, v))}</button>`;
    }).join('')}</div></fieldset>`;
  };
  // What the request already said, so the teacher sees what the card will use (and is asked only the rest).
  const known = QUESTIONS[card.kind].filter(k => !card.asked.includes(k) && card.pick && card.pick[k] && card.pick[k] !== 'none').map(k => (k === 'topic' ? card.pick[k] : k === 'tool' ? toolName(card.pick[k]) : optLabel(k, card.pick[k])));
  const knownLine = known.length ? `<p class="oc-hsub" dir="auto">${ic('✓', 14)} ${esc(known.join(' · '))}</p>` : '';
  return `<div class="oc-hand ocb-ask mk-ask" data-mk="${esc(card.id)}"><h4>${ic(ICON[card.kind], 18)} ${esc(L(`askTitle.${card.kind}`))}</h4>${knownLine}${card.asked.map(one).join('')}<div class="oc-acts"><button type="button" class="btn btn-sm btn-primary" data-c="act" data-act="mkPlan" data-turn="${esc(x.id)}">${esc(L('showPlan'))}</button></div></div>`;
}
function itemHtml(x, card) {
  const list = card.items || [];
  if (card.state !== 'itemPick') { const it = list.find(y => y.id === card.picked); return `<div class="oc-ask done ocb-ask"><p class="oc-hsub">${ic('✓', 14)} <span dir="auto">${esc(it ? it.title : '')}</span></p></div>`; }
  return `<div class="oc-hand ocb-ask" data-mk="${esc(card.id)}"><fieldset class="ocb-q"><legend>${esc(L(`pick.${card.kind}`))}</legend><div class="ocb-opts">${list.map(it => `<button type="button" class="ocb-opt" data-c="act" data-act="mkItem" data-turn="${esc(x.id)}" data-v="${esc(it.id)}"><span class="ocb-oi" aria-hidden="true">${ic(ICON[card.kind], 22)}</span><span class="ocb-ot"><b dir="auto">${esc(it.title)}</b><span dir="auto">${esc(it.sub || '')}</span></span></button>`).join('')}</div></fieldset></div>`;
}
function classHtml(x, card) {
  const list = card.classes || [];
  if (card.state !== 'classPick') { const c = list.find(y => y.id === card.picked); return `<div class="oc-ask done ocb-ask"><p class="oc-hsub">${ic('✓', 14)} <span dir="auto">${esc(c ? c.name : '')}</span></p></div>`; }
  return `<div class="oc-hand ocb-ask" data-mk="${esc(card.id)}"><fieldset class="ocb-q"><legend dir="auto">${esc(L('asg.pick', { title: card.title || '' }))}</legend><div class="ocb-opts">${list.map(c => `<button type="button" class="ocb-opt" data-c="act" data-act="mkClass" data-turn="${esc(x.id)}" data-v="${esc(c.id)}"><span class="ocb-oi" aria-hidden="true">${ic('🎒', 22)}</span><span class="ocb-ot"><b dir="auto">${esc(c.name)}</b></span></button>`).join('')}</div></fieldset></div>`;
}
function planHtml(x, card) {
  const icon = card.kind === 'sheet' && card.pick && card.pick.purpose === 'test' ? ICON.test : ICON[card.kind];
  const head = `<h4>${ic(icon, 18)} <span dir="auto">${esc(card.title || '')}</span></h4><p class="oc-hsub" dir="auto">${esc(card.sub || '')}</p><ul class="ocb-does">${(card.does || []).map(d => `<li dir="auto">${esc(d)}</li>`).join('')}</ul>`;
  const label = L(card.mode === 'change' ? 'tellChange' : 'tell');
  if (card.state !== 'plan') return `<div class="oc-hand ocb-plan done mk-plan">${head}<p class="ocb-tl">${esc(label)}</p><div class="oc-brief" dir="auto">${esc(card.told || card.words || '')}</div><p class="oc-hsub">${ic('✓', 14)} ${esc(L(card.state === 'made' ? 'sent' : 'redone'))}</p></div>`;
  const told = S.told.has(card.id) ? S.told.get(card.id) : card.words || '';
  return `<div class="oc-hand ocb-plan mk-plan" data-mk="${esc(card.id)}">${head}
    <label class="ocb-tl" for="mk-told-${esc(card.id)}">${esc(label)}</label>
    <textarea class="ocb-told" id="mk-told-${esc(card.id)}" data-mk-told="${esc(card.id)}" rows="3" maxlength="1000" dir="auto">${esc(told)}</textarea>
    <div class="oc-acts"><button type="button" class="btn btn-sm btn-primary" data-c="act" data-act="mkGo" data-turn="${esc(x.id)}">${ic('✨', 16)} ${esc(L('make'))}</button>${card.mode === 'change' ? '' : `<button type="button" class="btn btn-sm" data-c="act" data-act="mkRedo" data-turn="${esc(x.id)}">${esc(L('change'))}</button>`}</div>
    <p class="ocb-uses">${esc(L('privacy'))}</p></div>`;
}

// ---------------------------------------------------------------- the job's card
const FAILS = ['budgetDay', 'budgetMonth', 'ai', 'empty', 'names', 'words', 'brief', 'gone', 'notAllowed', 'restart', 'tooMany'];
const ROWS = ['safe', 'draft', 'check', 'save'];
const mmss = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function stepsHtml(rows) {
  const done = rows.filter(r => r.state === 'done').length;
  return `<ol class="ocb-steps">${rows.map(r => `<li class="ocb-s ${r.state}"><span class="ocb-sd" aria-hidden="true">${r.state === 'done' ? '✓' : r.state === 'now' ? '●' : '○'}</span><span>${esc(L(`steps.${r.k}`))}</span></li>`).join('')}</ol><div class="ocb-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${rows.length}" aria-valuenow="${done}" aria-label="${esc(L('making'))}"><i style="width:${Math.round(done / rows.length * 100)}%"></i></div>`;
}
/** "Usually about 30 seconds" from real timed drafts; "About ... (a first guess)" before there are enough; past the
 *  usual time, "Taking a little longer than usual". Always with the time so far. */
function etaLine(j, live) {
  if (!live) return L('eta.waiting');
  const e = live.eta || { src: 'default', p50: 25e3, p75: 45e3 };
  const so = live.startedAt ? Date.now() + S.skew - live.startedAt : 0;
  const secs = Math.max(10, Math.round(e.p75 / 10e3) * 10);
  const usual = so > e.p75 * 1.3 ? L('eta.longer') : e.p75 < 60e3 ? L(e.src === 'data' ? 'eta.secs' : 'eta.secsGuess', { n: secs }) : L(e.src === 'data' ? 'eta.mins' : 'eta.minsGuess', { n: Math.ceil(e.p75 / 60e3) });
  return `${usual} · ${L('eta.soFar', { time: mmss(so) })}`;
}
export function jobHtml(x, j) {
  const kind = KINDS[j.kind], mk = j.mk || {};
  const icon = kind === 'sheet' && mk.purpose === 'test' ? ICON.test : ICON[kind];
  const head = `<h4>${ic(icon, 18)} <span dir="auto">${esc(j.title || '')}</span></h4>`;
  if (j.state === 'failed') {
    const again = j.retried ? '' : `<div class="oc-acts"><button type="button" class="btn btn-sm" data-c="act" data-act="jobRetry" data-turn="${esc(x.id)}" data-v="${esc(j.id)}">${esc(L('retry'))}</button></div>`;
    return `<div class="oc-made oc-made-no oc-job mk-job" role="note">${head}<p>${ic('⚠️', 16)} ${esc(L(`fail.${FAILS.includes(j.error) ? j.error : 'error'}`))}</p>${again}</div>`;
  }
  if (j.state === 'done' && j.item) return doneHtml(x, j, head);
  const live = S.live.get(j.id);
  const rows = (live && live.rows) || ROWS.map((k, i) => ({ k, state: i === 0 && j.state === 'running' ? 'now' : 'todo' }));
  const what = mk.mode === 'change' ? L('changingV', { n: (Number(mk.base) || 0) + 1 }) : L(`making.${kind}`);
  return `<div class="oc-made oc-job ocb-game mk-job" aria-busy="true" data-mk-job="${esc(j.id)}">${head}<p class="oc-hsub"><span class="oc-pulse" aria-hidden="true"></span> <span role="status">${esc(what)}</span></p><div data-mk-steps="${esc(j.id)}">${stepsHtml(rows)}</div><p class="ocb-usually" data-mk-eta="${esc(j.id)}">${esc(etaLine(j, live))}</p><p class="ocb-uses">${esc(L('leave'))}</p></div>`;
}
function previewHtml(it) {
  const v = S.items.get(`${it.kind}:${it.id}:${it.version}`);
  if (!v) return `<div class="mk-pv mk-pv-wait" data-mk-pv="${esc(it.kind)}:${esc(it.id)}:${esc(it.version)}" aria-busy="true"><span class="oc-pulse" aria-hidden="true"></span></div>`;
  if (v.kind === 'board') {
    const steps = (v.steps || []).length ? `<ol class="mk-bsteps">${v.steps.map(s => `<li dir="auto">${esc(s)}</li>`).join('')}</ol>` : '';
    const items = (v.items || []).map((x, i) => `<li class="mk-bi"><b>${i + 1}</b><span dir="auto">${esc(x.label ? `${x.label} · ` : '')}${esc(x.facts || '')}</span>${x.box === 'answer' ? `<span class="mk-key">${ic('🔑', 12)} ${esc(x.answerKey ? L('pv.key', { key: x.answerKey }) : L('pv.box'))}</span>` : x.box === 'build' ? `<span class="mk-key">${esc(L('pv.build'))}</span>` : ''}</li>`).join('');
    return `<div class="mk-pv" data-mk-shown="${esc(it.id)}"><p class="mk-pvh">${ic('🧮', 14)} ${esc(v.tool || '')}</p>${steps}<ul class="mk-bitems">${items}</ul></div>`;
  }
  const qs = (v.items || []).map((q, i) => `<li class="mk-sq"><div class="mk-fig" aria-hidden="true">${q.svg || ''}</div><div><p dir="auto"><b>${i + 1}.</b> ${esc(q.question || '')}</p>${q.keyed ? `<span class="mk-key">${ic('🔑', 12)} ${esc(L('pv.keyed'))}</span>` : ''}</div></li>`).join('');
  const more = v.n > (v.items || []).length ? `<p class="oc-hsub">${esc(L('pv.more', { count: v.n - v.items.length }))}</p>` : '';
  return `<div class="mk-pv" data-mk-shown="${esc(it.id)}"><ol class="mk-sqs">${qs}</ol>${more}</div>`;
}
function doneHtml(x, j, head) {
  const it = j.item;
  const say = `<p class="ocb-say" dir="auto">${esc(it.say || '')}</p>`;
  // (deleted since: the card says so, its buttons kept in place but off)
  if (it.ok && !it.undone && isGone(it.kind, it.id)) {
    const off = (icon, label) => `<button type="button" class="btn btn-sm" disabled>${ic(icon, 16)} ${esc(label)}</button>`;
    return `<div class="oc-made ocb-game ocb-done mk-job mk-done mk-gone" data-mk-done="${esc(j.id)}" data-mk-gone="${esc(it.kind)}:${esc(it.id)}">${head}<p class="oc-hsub" role="status">${ic('🗑️', 14)} ${esc(L('deleted'))}</p><div class="oc-acts ocb-acts">${off('↗️', L(`btn.open.${it.kind}`)).replace('class="btn btn-sm', 'class="btn btn-sm ocb-main')}<div class="ocb-more ocb-n3">${off('🏫', t('js.companion-assign.hub.btn'))}${off('🎒', L('btn.assign'))}${off('✏️', L('btn.change'))}</div></div></div>`;
  }
  const change = `<button type="button" class="btn btn-sm" data-c="act" data-act="mkChange" data-turn="${esc(x.id)}" data-v="${esc(j.id)}">${ic('✏️', 16)} ${esc(L('btn.change'))}</button>`;
  if (!it.ok) return `<div class="oc-made oc-made-no mk-job mk-done" role="note">${say}${head}<div class="oc-acts">${change}</div></div>`;
  if (it.undone) return `<div class="oc-made mk-job mk-done mk-undone" role="note">${head}<p class="oc-hsub">${ic('↩️', 14)} ${esc(L('undoneLine', { n: it.version }))}</p></div>`;
  const open = `<a class="btn btn-sm btn-primary" href="${esc(it.href)}" data-mk-open="${esc(it.id)}">${ic('↗️', 16)} ${esc(L(`btn.open.${it.kind}`))}</a>`;
  const assign = `<button type="button" class="btn btn-sm" data-c="act" data-act="mkAssign" data-turn="${esc(x.id)}" data-v="${esc(j.id)}">${ic('🎒', 16)} ${esc(L('btn.assign'))}</button>`;
  const undo = `<button type="button" class="btn btn-sm btn-ghost" data-c="act" data-act="mkUndo" data-turn="${esc(x.id)}" data-v="${esc(j.id)}">↩ ${esc(L('btn.undo'))}</button>`;
  const line = `<p class="ocb-line">${ic('✓', 14)} ${esc(L('line', { n: it.version, count: it.n, keyed: it.keyed }))}</p>`;
  // The build card's grid (as an activity's, public/js/companion-build.js actsHtml): Open it across, then Open in Hub,
  // Assign and Change as three tiles; Undo under them. Open in Hub's choices open under the grid (companion-assign.js).
  const key = `${x.id}:${j.id}`;
  const acts = `<div class="oc-acts ocb-acts">${open.replace('class="btn btn-sm', 'class="btn btn-sm ocb-main')}<div class="ocb-more ocb-n3">${hubBtnHtml(key)}${assign}${change}</div>${hubMenuHtml(key, { kind: it.kind, id: it.id })}<div class="mk-undo">${undo}</div></div>`;
  return `<div class="oc-made ocb-game ocb-done mk-job mk-done" data-mk-done="${esc(j.id)}">${say}${head}${previewHtml(it)}${line}${acts}</div>`;
}

// ---------------------------------------------------------------- taps
/** A tap on one of these cards. -> what companion.js's onAct returns (a result with chat, or null when handled here). */
export async function onAct(act, turn, btn) {
  const chat = S.chat; if (!chat || !turn) return null;
  const card = turn.note && turn.note.make;
  if (act === 'mkPick' && card) {
    const [k, ...rest] = String((btn && btn.dataset.v) || '').split(':'); const v = rest.join(':');
    S.picks.set(turn.id, { ...(S.picks.get(turn.id) || {}), [k]: k === 'count' ? Number(v) : v });
    chat.render();
    const again = chat.root.querySelector(`[data-turn="${CSS.escape(turn.id)}"][data-v="${CSS.escape(`${k}:${v}`)}"]`); if (again) again.focus();
    return null;
  }
  const job = ((turn.note && turn.note.jobs) || []).find(j => j.id === (btn && btn.dataset.v));
  if (act === 'mkChange') {
    const box = document.getElementById('oc-in');
    if (box) { box.value = L('changeText', { title: (job && job.title) || '' }); box.dispatchEvent(new Event('input')); box.focus(); try { box.setSelectionRange(box.value.length, box.value.length); } catch { /* not a text box */ } }
    return null;
  }
  let value = '';
  if ((act === 'mkAssign' || act === 'mkUndo') && job) value = job.id;
  if (act === 'mkItem' || act === 'mkClass') value = String((btn && btn.dataset.v) || '');
  if (act === 'mkPlan' && card) {
    const p = picksOf(turn, card);
    if (!card.asked.every(k => p[k] !== undefined && p[k] !== null && String(p[k]).trim() !== '')) { chat.showErr(L('err.needPick')); return null; }
    value = JSON.stringify(p);
  }
  if (act === 'mkGo' && card) {
    const box = document.getElementById(`mk-told-${card.id}`);
    value = (box ? box.value : S.told.get(card.id) || card.words || '').slice(0, 1000);
  }
  try {
    const r = await api('/api/companion/tools/act', { method: 'POST', body: { turnId: turn.id, act, value } });
    if (act === 'mkGo' && card) S.told.delete(card.id);
    setTimeout(poll, 50);
    return r;
  } catch (e) { chat.showErr(e.message); return null; }
}

// ---------------------------------------------------------------- polling: the steps, and the previews
async function poll() {
  if (!S.chat || document.hidden) return;
  for (const { j } of myJobs()) {
    // a build that finished while this page watched it: the Hub's drawer shows it at once, New (public/js/oomba-made.js)
    if (j.state === 'queued' || j.state === 'running') S.pend.add(j.id);
    else if (j.state === 'done' && S.pend.has(j.id) && !S.made.has(j.id) && j.item && j.item.ok && j.item.id && (!j.mk || j.mk.mode !== 'change')) { S.made.add(j.id); noteMade(j.item.kind === 'board' ? 'board' : 'worksheet', j.item.id); }
    if ((j.state === 'queued' || j.state === 'running') && due(`job:${j.id}`)) {
      try {
        const r = await api(`/api/companion/tools/job/${encodeURIComponent(j.id)}`, { background: true });
        if (r.now) S.skew = r.now - Date.now();
        S.live.set(j.id, r);
        const box = S.chat.root.querySelector(`[data-mk-steps="${CSS.escape(j.id)}"]`); if (box) box.innerHTML = stepsHtml(r.rows);
        const line = S.chat.root.querySelector(`[data-mk-eta="${CSS.escape(j.id)}"]`); if (line) line.textContent = etaLine(j, r);
        S.wait.delete(`job:${j.id}`);
      } catch { failed(`job:${j.id}`); }
    }
    if (j.state === 'done' && j.item && j.item.ok && !j.item.undone) await item(j.item);
  }
}
async function item(it) {
  const key = `${it.kind}:${it.id}:${it.version}`;
  if (S.items.has(key) || S.asked.has(key) || isGone(it.kind, it.id) || !due(key)) return;
  S.asked.add(key);
  try {
    const r = await api(`/api/companion/tools/item/${encodeURIComponent(it.kind)}/${encodeURIComponent(it.id)}`, { background: true });
    S.items.set(key, r); S.wait.delete(key);
    if (S.chat) S.chat.render();
  } catch (e) {
    S.asked.delete(key);
    if (e && e.status === 404) { S.gone.add(`${it.kind}:${it.id}`); if (S.chat) S.chat.render(); } else failed(key);
  }
}
