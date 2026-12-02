// The Oomba chat's live setup (docs/decisions.md "Chat: live setup in the chat (1 Dec 2026)"; server:
// services/companion-actions/live.js hostLive, services/live-setup.js). The owner: "When I press host live, it takes me
// to the hub but the process for getting started is super wonky. Maybe we can just answer these questions in the chat?"
// So the chat asks the Hub's setup questions itself, on its own card, as a few short steps of chips:
//   1. Which live activity? (only when the teacher named none)
//   2. Which questions? (only for an activity that asks a set: the question bank's subject, level and number, or one of
//      the teacher's question sets)
//   3. Who is playing? (the class when the teacher has several, the class only or also anyone with the code, Most
//      players up to the activity's own cap)
//   4. Teams (Off, 2, 3 or 4, and how teams score; only where the activity has teams)
//   then Ready: the answers, Open the room and Cancel.
// Every word and option comes from the server (the card's form, in the teacher's language); the tap sends the answers
// as JSON with Do it (public/js/companion.js onAct) and the server checks them all again against the same menu and the
// form's own limits. Nothing slides over the chat: the room opens in the class's Hub, already set up.
import { esc } from '/js/app.js';
import { iconHtml } from '/js/icons.js';

const ic = (e, size = 18) => iconHtml(e, { size });
const sel = new Map();   // the card's id -> { step, a: the answers so far }
const keyOf = new Map(); // turn id -> the card's id
let redraw = () => {};

// The answers are kept by the card's own id (the action's plan id, p.id: the same card however the chat is drawn
// again), and for this tab in sessionStorage, so a redraw or a reload never puts the card's defaults back in place of
// what the teacher picked (the staging recheck, 1 Dec 2026: the Ready summary read the defaults, not the picks).
const KEYS = ['classId', 'pick', 'set', 'subject', 'level', 'count', 'max', 'teams', 'scoring', 'share'];
const saved = key => { try { const v = JSON.parse(sessionStorage.getItem(`oc-lv:${key}`) || 'null'); return v && typeof v === 'object' && v.a ? v : null; } catch { return null; } };
const save = (key, s) => { try { sessionStorage.setItem(`oc-lv:${key}`, JSON.stringify(s)); } catch { /* this page only */ } };
/** The card's answers, made once from its defaults (what the AI or the activity card filled in). */
function stateOf(key, f) {
  if (!sel.has(key)) {
    const d = f.def || {}, back = saved(key);
    const a = { classId: (f.classes || [])[0] ? f.classes[0].v : '', pick: d.pick, set: d.set || 'bank', subject: d.subject || 'mixed', level: d.level, count: d.count || 10, max: d.max, teams: d.teams || 0, scoring: d.scoring || 'avg', share: d.share ? 1 : 0 };
    if (back) for (const k of KEYS) if (back.a[k] !== undefined) a[k] = back.a[k];
    sel.set(key, { step: back && Number.isInteger(back.step) ? back.step : 0, a });
  }
  return sel.get(key);
}
/** The answers as sent with Open the room: the Ready summary is drawn from exactly these. */
const answers = (f, a) => {
  const p = pickOf(f, a);
  return { ...(a.classId ? { classId: a.classId } : {}), pick: p ? p.v : a.pick, set: a.set, subject: a.subject, level: a.level, count: +a.count, max: +a.max, teams: p && p.teams ? +a.teams : 0, scoring: a.scoring, share: +a.share === 1 };
};
const pickOf = (f, a) => (f.picks || []).find(p => p.v === a.pick) || (f.picks || [])[0] || null;
/** The steps this card asks now (they follow the activity picked). */
function stepsOf(f, a) {
  const p = pickOf(f, a);
  return [
    ...(!f.named && (f.picks || []).length > 1 ? ['play'] : []),
    ...(p && p.ask ? ['questions'] : []),
    'who',
    ...(p && p.teams ? ['teams'] : []),
    'ready',
  ];
}
const chips = (id, key, list, on, label) => `<p class="oc-asgq">${esc(label)}</p><div class="oc-asgdue oc-lvchips" role="group" aria-label="${esc(label)}">${list.map(o => `<button type="button" class="oc-asgchip${String(o.v) === String(on) ? ' on' : ''}" data-olv="${key}" data-turn="${esc(id)}" data-v="${esc(String(o.v))}" aria-pressed="${String(o.v) === String(on)}">${o.icon ? `${ic(o.icon, 16)} ` : ''}<span dir="auto">${esc(o.label)}</span></button>`).join('')}</div>`;
const nameOf = (list, v) => ((list || []).find(o => String(o.v) === String(v)) || {}).label || '';

/** The card (x: the turn; p: the dressed action card with p.form). */
export function cardHtml(x, p) {
  const f = p.form, id = x.id, key = p.id || id, s = stateOf(key, f), a = s.a, w = f.words || {};
  keyOf.set(id, key);
  const steps = stepsOf(f, a);
  if (s.step >= steps.length) s.step = steps.length - 1;
  const k = steps[s.step], pick = pickOf(f, a);
  if (pick && !(a.max >= 2 && a.max <= pick.cap)) a.max = pick.cap;
  let body = '';
  if (k === 'play') body = chips(id, 'pick', f.picks.map(o => ({ v: o.v, label: o.label, icon: o.icon })), a.pick, w.play);
  else if (k === 'questions') {
    body = chips(id, 'set', f.sets, a.set, w.source);
    if (a.set === 'bank') {
      body += chips(id, 'subject', f.subjects, a.subject, w.subject) + chips(id, 'level', f.levels, a.level, w.level);
      if (!(pick && pick.v === 'mode:board')) body += chips(id, 'count', f.counts, a.count, w.count);
    }
  } else if (k === 'who') {
    if ((f.classes || []).length) body += chips(id, 'classId', f.classes, a.classId, w.cls);
    body += chips(id, 'share', f.join, a.share, w.join);
    body += chips(id, 'max', (pick ? pick.players : []).map(n => ({ v: n, label: String(n) })), a.max, w.max);
  } else if (k === 'teams') {
    body = chips(id, 'teams', f.teams, a.teams, w.teams);
    if (+a.teams) body += chips(id, 'scoring', f.scoring, a.scoring, w.scoring);
  } else {
    // Ready: the answers exactly as Open the room sends them (answers()).
    const v = answers(f, a);
    const rows = [[w.play, pick ? pick.label : ''],
      ...(pick && pick.ask ? [[w.source, v.set === 'bank' ? [nameOf(f.subjects, v.subject), nameOf(f.levels, v.level), ...(pick.v === 'mode:board' ? [] : [String(v.count)])].filter(Boolean).join(' · ') : nameOf(f.sets, v.set)]] : pick ? [[w.source, w.own]] : []),
      ...((f.classes || []).length ? [[w.cls, nameOf(f.classes, v.classId)]] : []),
      [w.join, nameOf(f.join, v.share ? 1 : 0)], [w.max, String(v.max || '')],
      ...(pick && pick.teams ? [[w.teams, v.teams ? `${v.teams} · ${nameOf(f.scoring, v.scoring)}` : nameOf(f.teams, 0)]] : [])];
    body = `<p class="oc-asgq">${esc(w.ready)}</p><dl class="oc-lvrows">${rows.map(([dt, dd]) => `<div><dt>${esc(dt)}</dt><dd dir="auto">${esc(dd)}</dd></div>`).join('')}</dl>`;
  }
  const n = s.step + 1, total = steps.length;
  const back = s.step ? `<button type="button" class="btn btn-sm" data-olv="back" data-turn="${esc(id)}">${esc(w.back)}</button>` : '';
  const go = k === 'ready'
    ? `<button type="button" class="btn btn-sm btn-primary" data-c="act" data-act="actionDo" data-turn="${esc(id)}">${ic('📡', 16)} ${esc(w.open)}</button>`
    : `<button type="button" class="btn btn-sm btn-primary" data-olv="next" data-turn="${esc(id)}">${esc(w.next)}</button>`;
  return `<div class="oc-change oc-cls oc-act oc-asg oc-lv" data-lvcard="${esc(id)}" data-lvstep="${esc(k)}"><p class="oc-asgh">${ic('📡', 20)} <b dir="auto">${esc(p.title)}</b></p>
    ${(p.lines || []).length && !s.step ? `<p class="oc-hsub" dir="auto">${esc(p.lines[0])}</p>` : ''}
    <p class="oc-hsub oc-lvstep">${esc(String(w.step || '').replace('{n}', n).replace('{total}', total))}</p>
    ${body}
    ${k === 'ready' && p.warn ? `<p class="oc-hsub oc-actwarn">${ic('⚠️', 14)} ${esc(p.warn)}</p>` : ''}
    <p class="oc-asgerr oc-lverr" role="alert"></p>
    <div class="oc-acts">${back}${go}<button type="button" class="btn btn-sm" data-c="act" data-act="actionNo" data-turn="${esc(id)}">${esc(p.cancel || '')}</button></div></div>`;
}

/** The tap's value: the answers as JSON (the server checks every one); '' when the card was never drawn here. */
export function tapValue(turnId, form) {
  const key = keyOf.get(turnId) || turnId, s = sel.get(key); if (!s || !form) return '';
  return JSON.stringify(answers(form, s.a));
}
/** The card's own error line. -> whether the card is there */
export function cardErr(turnId, msg) {
  const el = document.querySelector(`[data-lvcard="${CSS.escape(turnId)}"] .oc-lverr`);
  if (el) el.textContent = msg || '';
  return !!el;
}

/** The card's own chips and Back / Next (taps that never reach the server). */
export function wire(root, draw) {
  redraw = draw;
  root.addEventListener('click', e => {
    const b = e.target.closest('button[data-olv]'); if (!b) return;
    const key = keyOf.get(b.dataset.turn) || b.dataset.turn, s = sel.get(key); if (!s) return;
    const k = b.dataset.olv;
    if (k === 'next') s.step += 1;
    else if (k === 'back') s.step = Math.max(0, s.step - 1);
    else if (['pick', 'set', 'subject', 'level', 'count', 'classId', 'share', 'max', 'teams', 'scoring'].includes(k)) s.a[k] = ['count', 'max', 'teams', 'share'].includes(k) ? +b.dataset.v : b.dataset.v;
    else return;
    save(key, s);
    redraw();
    // (keyboard and screen readers: the focus stays on the card)
    const card = root.querySelector(`[data-lvcard="${CSS.escape(b.dataset.turn)}"]`);
    // (the card drawn again: its top in view, so the step's question is what shows first on a phone)
    if (card) card.scrollIntoView({ block: 'start' });
    const again = card && (card.querySelector(`button[data-olv="${CSS.escape(k)}"][aria-pressed="true"]`) || card.querySelector('[data-olv="next"], [data-act="actionDo"]'));
    if (again) again.focus({ preventScroll: true });
  });
}
