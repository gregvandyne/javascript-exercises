// The Builder in the Oomba chat, phase 2 (docs/decisions.md "Builder in the chat (phase 2)"): a teacher builds a game
// entirely in the companion chat. ONE Builder engine (builder/runner.js, agent.js: screen.js, the scanner, the playtest
// and the publish rules all run exactly as for a Studio message), two doors: teachers build here, kids keep the Studio.
//
//   1. ASK. "Make a grade 4 game about regrouping": Oomba's startBuild (the AI decides it is a build) makes an ask card
//      with only the questions the message did not answer (what to make, where they play, how much help). Nothing is
//      built. A lesson plan goes to the existing lesson maker (the 'lesson' job of services/companion.js, makeLesson's
//      own draft and save).
//   2. PLAN. The plan card: what students do (from the choices, never invented), the teacher's own words in an editable
//      box (sent to the Builder as they are), Build it (one tap: it spends one of today's builds) and Change.
//   3. BUILDING. Build it makes the game the way POST /api/studio/new does (an empty game), and a background job of kind
//      'game' (services/oomba-jobs.js) sends the first Builder message with the plan (POST /api/studio/:id/chat's
//      runner.submit). The card follows the Builder's own live steps (runner.jobFor: the steps /api/studio/:id/live
//      replays), read by the page from GET /api/companion/build/:gameId. The chat is never blocked.
//   4. DONE. When the build ends the job reads the version back: the safety scan (game_versions.safety_status), the
//      playthrough the publish rules need (services/playthrough.js ensure: run now when the build did not) and the
//      sizes the automatic playtest checked ('playtest' event). Oomba's words on the card say only what was really
//      checked. The preview is the Builder's own sandboxed frame, its address minted per viewer.
//   5. CHANGE BY MESSAGE. A message about a game made in this chat (changeGame) goes to that game's Builder VERBATIM:
//      no AI rewrite, no tap (Studio does not ask either), screened by the Builder like any message. A new version;
//      the old one stays in Versions.
// Students' names never reach any AI: the chat's own scrubber already put placeholders in the teacher's words, and the
// runner scrubs a plan's words again (runner.submit, builder/lesson.js). Only teachers have the companion; kids and
// everyone else are untouched (the Studio and /build/new stay as they are).
import { uid, now, audit, q, tx } from '../db.js';
import { config } from '../config.js';
import * as games from './games.js';
import * as J from './oomba-jobs.js';
import * as C from './oomba-chat.js';
import { companionFor } from './companion-settings.js';
import { tFor } from '../i18n/index.js';
import * as runner from '../builder/runner.js';
import * as turns from '../builder/turns.js';
import { loadChat } from '../builder/chat.js';
import { turnsLeft } from '../builder/usage.js';
import { previewUrl } from '../builder/tools.js';
import { usesPlan, liveNotOfPage } from '../builder/plan.js';
import { asksForLive } from '../builder/prompt.js';
import { liveOn } from './classlive-sessions.js';
import { canHost as liveCanHost } from './classlive-access.js';
import { quickModes } from './quick-live.js';
import { lookup, CODES } from '../i18n/index.js';
import { studentNames, scrub } from '../builder/lesson.js';
import { fitsWords, aiTitle, sameTitle, titleHas, titleFits } from './companion-actions/shared.js';
import { SANDBOX } from './frame.js';
import * as PT from './playthrough.js';
import * as S from './schools.js';
import * as CM from './companion-make.js';
import * as GF from './game-folders.js';
import { publish } from './publish.js';
import { log } from './log.js';

import { findAsync, someAsync } from '../db/each.js';

const SURFACE = 'companion', KEY = 'main';
const parse = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const clip = (s, n) => C.clip(s, n);
/** A title of the teacher's own game for the AI (and Oomba's words, which go back to it): filtered like a message
 *  (companion-actions/shared.js aiTitle, audit 7b follow-up). A card shows the title as written. */
const titleOf = async (u, s, names) => {
  if (names === undefined)
    names = await studentNames(u);

  return aiTitle(names, s);
};
const fold = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}\s]+/gu, ' ').replace(/\s+/g, ' ').trim();
/** Test hooks: provider forces the Builder's provider (a test's held build), like runner.submit's own. */
export const hooks = { provider: null };

/** May this teacher build in the chat? The companion (Teacher plan staff), their Builder on, and COMPANION_BUILD on. */
export const on = async u => !!u && config.companionBuild !== false && !!u.builder_enabled && !u.banned && (await companionFor(u));
const chatRow = async u => (await q.get('SELECT * FROM oomba_chats WHERE owner_id=? AND surface=? AND ctx_key=?', u.id, SURFACE, KEY)) || null;

// ---------------------------------------------------------------- the choices
export const QUESTIONS = Object.freeze(['kind', 'use', 'help']);
export const OPTIONS = Object.freeze({ kind: ['game', 'lesson'], use: ['devices', 'board'], help: ['show', 'hints', 'own'] });
export const ICONS = Object.freeze({ game: '🎮', lesson: '📋', devices: '💻', board: '🖥️', show: '👀', hints: '💡', own: '🎯' });
/** "How much help?" -> the Builder's SUPPORTS levels (builder/plan.js): a worked example first (Watch), Guided (a right
 *  step moves on by itself; a wrong try gets a tip, is only shown as not right yet and never counts), no hints and
 *  judged only on Check (On my own). */
export const HELP = Object.freeze({ show: ['watch'], hints: ['guided'], own: ['own'] });
/** What the teacher's words already answered (English words; the AI's own fields fill in other languages). */
export function answered(text) {
  const w = ` ${String(text || '').toLowerCase()} `;
  const out = {};
  if (/\blesson plans?\b/.test(w)) out.kind = 'lesson';
  else if (/\b(game|games|activity|quiz|practice)\b/.test(w)) out.kind = 'game';
  if (/\b(on (the|a|our|my) (board|whiteboard|smartboard|smart board|screen|projector)|whole class|all together|together on|projector)\b/.test(w)) out.use = 'board';
  else if (/\b(devices?|ipads?|tablets?|chromebooks?|laptops?|computers?|own pace|each student|every student)\b/.test(w)) out.use = 'devices';
  const w2 = w.replace(/on their own (devices?|ipads?|tablets?|chromebooks?|laptops?|computers?)/g, ' ');
  if (/\b(no hints?|without hints?|on their own|independent(ly)?|quick check)\b/.test(w2)) out.help = 'own';
  else if (/\b(hints?|tips?|when (they are |they're )?stuck)\b/.test(w2)) out.help = 'hints';
  else if (/\b(worked examples?|show (them|me|it) (first|how)|model (it|how)|example first)\b/.test(w2)) out.help = 'show';
  return out;
}
const GRADE = /\b(?:grade|gr\.?)\s*(k|\d{1,2})\b|\b(\d{1,2})(?:st|nd|rd|th)[ -]grade\b|\b(kindergarten)\b/i;
export function gradeIn(text) {
  const m = GRADE.exec(String(text || '')); if (!m) return '';
  const g = (m[1] || m[2] || (m[3] ? 'K' : '')).toUpperCase();
  return g === 'K' || (Number(g) >= 1 && Number(g) <= 12) ? g : '';
}
const gradeOf = g => { const s = String(g ?? '').trim().toUpperCase().replace(/^GRADE\s*/, ''); return s === 'K' || s === '0' ? 'K' : /^\d{1,2}$/.test(s) && +s >= 1 && +s <= 12 ? String(+s) : ''; };
const TOPIC = /\b(?:about|on|for practicing|to practice|practicing|practising|that practices|covering)\s+([^.!?\n]{2,80})/i;
/** The topic in the teacher's words ("regrouping", "adding fractions"), or ''. */
export function topicIn(text) {
  const m = TOPIC.exec(String(text || '')); if (!m) return '';
  return m[1].replace(/[,;:].*$/, '').replace(/\s+(?:with|using|on (?:their|the|a|our|my|its)|for (?:the|a|our|my|grade|gr\.?|\[student)|in (?:grade|class)|so|that|where|and (?:hints?|no hints?|a worked)|without)\b.*$/i, '').trim().slice(0, 80);
}

// ---------------------------------------------------------------- the ask and plan cards
const fromAi = (v, list) => (typeof v === 'string' && list.includes(v) ? v : null);
/**
 * startBuild, when the teacher may build in the chat: an ask card (only what is missing) or, with nothing missing, the
 * plan card at once. Nothing is built. i: the tool's input (title, grade, topic, what, where, help).
 * -> a runTool result; sets ctx.out.build (the card) and ctx.out.buildReply (the app's own words).
 */
export async function startTool(i, ctx) {
  const u = ctx.user, t = tFor(ctx.lang), names = ctx.names || (await studentNames(u));
  // A worksheet and a board are made in the chat by their own tools (companion-make.js), never by the Builder.
  if (i.tool === 'figures') return { result: { error: 'Make the worksheet yourself with makeWorksheet (figuresKinds first): it is made now, checked and opened from the card.' }, step: { k: 'briefNo' } };
  if (i.tool === 'manipulatives') return { result: { error: 'Make the board yourself with makeBoard: it is made now, checked and opened from the card.' }, step: { k: 'briefNo' } };
  const words = clip(String(ctx.text || ''), 2000).trim();
  if (words.length < 6) return { result: { error: 'Ask the teacher in one short question what the activity should practice. Nothing was built.' }, step: { k: 'briefNo' } };
  const said = answered(words);
  const kind = said.kind || (i.what === 'lessonPlan' ? 'lesson' : i.what === 'game' ? 'game' : null);
  if (kind === 'lesson' && said.kind === 'lesson') return { result: { error: 'The teacher asked for a lesson plan: make it with makeLesson. Nothing was built.' }, step: { k: 'briefNo' } };
  const pick = {
    kind,
    use: said.use || fromAi(i.where, OPTIONS.use),
    help: said.help || fromAi(i.help, OPTIONS.help),
  };
  const topic = clip(scrub(String(i.topic || topicIn(words) || ''), names).text, 80).trim();
  const card = {
    id: uid(10), state: 'ask', lang: ctx.lang || 'en',
    title: clip(scrub(String(i.title || ''), names).text, 80).trim(),
    grade: gradeOf(i.grade) || gradeIn(words), topic, words,
    // a lesson plan needs only that answer (the card asks nothing else once it is picked)
    pick, asked: QUESTIONS.filter(k => !pick[k] && !(k !== 'kind' && pick.kind === 'lesson')),
  };
  if (!card.asked.length) {
    if (pick.kind === 'lesson') return { result: { error: 'The teacher asked for a lesson plan: make it with makeLesson. Nothing was built.' }, step: { k: 'briefNo' } };
    Object.assign(card, await planOf(u, card));
    ctx.out.build = card;
    ctx.out.buildReply = t('js.companion-build.reply.plan');
    return { result: { planShown: true, built: false, note: 'Nothing is built yet: the plan card is shown and the teacher taps Build it. The app says so in its own words.' }, step: { k: 'brief', q: 'builder' } };
  }
  ctx.out.build = card;
  const n = shownCount(card);
  ctx.out.buildReply = t('js.companion-build.reply.ask', { n });
  return { result: { askedFirst: true, built: false, questions: card.asked, note: `Nothing is built yet: the card asks the teacher ${n === 1 ? 'one quick question' : `${n} quick questions`} (only what their words did not say), then shows the plan. The app says so in its own words.` }, step: { k: 'brief', q: 'builder' } };
}
/** How many questions an ask card shows (public/js/companion-build.js askHtml draws the same ones): those the teacher's
 *  words did not answer; once a lesson plan is picked, only that one. Its count is the one the reply says ("One quick
 *  tap", "Two quick taps"...), so the words always match the card (docs/decisions.md "Builder in the chat: the plan
 *  card says what it sends"). */
export const shownQuestions = card => (card.asked || []).filter(k => !(k !== 'kind' && card.pick && card.pick.kind === 'lesson'));
export const shownCount = card => shownQuestions(card).length;
/** What goes to the Builder with the teacher's words, read back from the very plan builderPlan makes (so the plan card's
 *  "What I'll tell the Builder" can never say something else): the topic (scrubbed of names on the card), the grade,
 *  where they play and the help, as the card's own keys. */
export function sendsOf(card) {
  const plan = builderPlan(card, card.words || '');
  const topic = plan.kind === 'activity' ? (plan.topic && plan.topic.text) || '' : ((plan.learn || [])[0] || {}).text || '';
  const help = Object.keys(HELP).find(k => HELP[k][0] === (plan.help || [])[0]) || '';
  return { topic, grade: plan.grade || '', use: plan.played === 'board' ? 'board' : 'devices', help };
}
/** The plan card's own fields: a title, what students do (from the choices only), what goes to the Builder with the
 *  words (sendsOf) and the builds left today. */
async function planOf(u, card) {
  const t = tFor(card.lang), p = card.pick;
  const does = [
    t(`js.companion-build.does.${p.use}`),
    ...(card.topic ? [t('js.companion-build.does.topic', { topic: card.topic })] : []),
    t(`js.companion-build.does.${p.help}`),
    t(p.use === 'board' ? 'js.companion-build.does.boardRun' : 'js.companion-build.does.feedback'),
    t('js.companion-build.does.fresh'),
  ].slice(0, 5);
  return { state: 'plan', title: card.title || (card.topic ? clip(card.topic.charAt(0).toUpperCase() + card.topic.slice(1), 80) : t('studio.newGameTitle')), does, sends: sendsOf(card), left: await turnsLeft(u.id) };
}
/** The Builder's plan for a card (builder/plan.js), with the teacher's words as the first message (told, sent as they
 *  are) and chat: true (the starter is not a saved version, so the first build is Version 1: tools.js draft).
 *  On their own devices: the class game kind (a game plan, as /build/new's Classroom game makes it: played on each
 *  device, never a Canvas activity, so Studio calls it a game and "Make it a live game" works where a game can be
 *  live), its topic as what it teaches, with the grade and the help (planNote says them), the words as a brief (brief:
 *  true: runner.submit sends them word for word). On the board: the classroom activity kind, played on the board.
 *  (docs/decisions.md "Builder in the chat: audit 4 fixes": devices had been the activity kind too, so a game for
 *  devices was labelled "Classroom activity" and could not be made live.)
 *  Column arithmetic on their own devices (regrouping addition, subtracting in columns: plan.js columnGame, when the
 *  runner reads the plan) becomes the canvas activity labelled a class game (game: true): the kit's column tool with
 *  its steps, hints, stars and sound, never a quiz the Builder writes (docs/decisions.md "Builder: audit 5 fixes"). */
export function builderPlan(card, told) {
  const help = HELP[card.pick.help] || ['guided'];
  if (card.pick.use === 'board') {
    const use = usesPlan(['screen']);
    return { kind: 'activity', topic: card.topic ? { text: card.topic } : null, grade: card.grade || '', help, purpose: use.purpose, played: 'board', told, chat: true };
  }
  return { type: null, look: null, world: null, characters: [], learn: card.topic ? [{ text: card.topic }] : [], notes: '', play: 'solo', grade: card.grade || '', help, told, brief: true, chat: true };
}

// ---------------------------------------------------------------- taps
/** A turn's card in this chat (the teacher's own). */
async function turnOf(u, turnId) {
  const row = await chatRow(u); if (!row) return null;
  const turn = parse(row.turns, []).find(x => x.id === String(turnId || '') && x.role === 'oomba' && x.note);
  return turn ? { row, turn } : null;
}
async function markNote(u, row, turnId, note) {
  await tx(async () => {
    const list = parse((await q.getForUpdate('SELECT turns FROM oomba_chats WHERE id=?', row.id)).turns, []);
    const x = list.find(y => y.id === turnId); if (x) x.note = note;
    await q.run('UPDATE oomba_chats SET turns=? WHERE id=?', JSON.stringify(list), row.id);
  });
  return await C.current(u, SURFACE, KEY);
}
const busyChat = async row => !!(await q.get("SELECT 1 FROM oomba_turns WHERE chat_id=? AND status IN ('queued','running','interrupted')", row.id));
/** A pick on an open ask card (value "use:devices"), kept on the card's own turn so it survives a reload; no new turn. */
async function pickSave(u, row, turn, card, value) {
  const [k, o] = String(value || '').split(':');
  if (!card.asked || !card.asked.includes(k) || !OPTIONS[k].includes(o)) return { ok: false, code: 'notFound' };
  // a pick that lands after Show me the plan (a quick tap, then the plan) changes nothing: the plan already has it
  if (card.state !== 'ask') return await C.current(u, SURFACE, KEY);
  return await markNote(u, row, turn.id, { ...turn.note, build: { ...card, pick: { ...card.pick, [k]: o } } });
}
/**
 * A tap on a build card. act: buildPick (value: "question:option", kept on the card), buildPlan (value: JSON { kind,
 * use, help }: Show me the plan), buildGo (value: the words for the Builder: Build it), buildRedo (Change on the plan
 * card: the choices again). -> the conversation | fail.
 */
export async function act(u, turnId, a, value = '', lang = '') {
  if (!(await companionFor(u))) return { ok: false, code: 'notFound' };
  const got = await turnOf(u, turnId); if (!got) return { ok: false, code: 'notFound' };
  const { row, turn } = got, card = turn.note.build;
  if ((a === 'buildAssign' || a === 'buildAgain') && !card) {
    if (await busyChat(row)) return { ok: false, code: 'chatBusy' };
    return a === 'buildAssign' ? await assignStart(u, row, turn, String(value || ''), lang) : await againAct(u, row, turn, String(value || ''));
  }
  if (!card) return { ok: false, code: 'notFound' };
  // a pick only changes its own card (in one transaction, like every write to the turns), so it may land while Oomba answers
  if (a === 'buildPick') return await pickSave(u, row, turn, card, value);
  if (await busyChat(row)) return { ok: false, code: 'chatBusy' };
  const t = tFor(card.lang || 'en');
  if (a === 'buildClass') return await classPicked(u, turn, card, String(value || ''));
  if (a === 'buildGame') return await gamePicked(u, row, turn, card, String(value || ''));
  if (a === 'buildSend' || a === 'buildSkip') return await changeSend(u, row, turn, card, a === 'buildSend');
  if (a === 'buildPlan') {
    if (card.state !== 'ask') return { ok: false, code: 'notFound' };
    const v = parse(String(value || ''), {}) || {};
    const pick = { ...card.pick };
    const kindNow = card.asked.includes('kind') ? v.kind : card.pick.kind;
    for (const k of card.asked) {
      if (k !== 'kind' && kindNow === 'lesson') continue;   // a lesson plan needs only that answer
      if (!OPTIONS[k].includes(v[k])) return { ok: false, code: 'needPick' };
      pick[k] = v[k];
    }
    const mark = { id: turn.id, fields: { note: { ...turn.note, build: { ...card, state: 'answered', pick } } } };
    if (pick.kind === 'lesson') return await lessonTurn(u, row, card, mark, t);
    if (!(await on(u))) return { ok: false, code: 'buildOff' };
    const next = { ...card, id: uid(10), pick, asked: [], ...(await planOf(u, { ...card, pick })) };
    return await C.addTurn(u, SURFACE, KEY, { mark, text: t('js.companion-build.reply.plan'), apply: () => ({ note: { build: next } }) });
  }
  if (a === 'buildRedo') {
    if (card.state !== 'plan') return { ok: false, code: 'notFound' };
    const again = { ...card, id: uid(10), state: 'ask', asked: [...QUESTIONS] };
    delete again.sends;
    return await C.addTurn(u, SURFACE, KEY, { mark: { id: turn.id, fields: { note: { ...turn.note, build: { ...card, state: 'redone' } } } }, text: t('js.companion-build.reply.ask', { n: shownCount(again) }), apply: () => ({ note: { build: again } }) });
  }
  if (a === 'buildGo') return await buildGo(u, row, turn, card, String(value || ''), t);
  return { ok: false, code: 'notFound' };
}
/** A lesson plan picked on the ask card: the companion's own lesson job (makeLesson's draft and save). */
async function lessonTurn(u, row, card, mark, t) {
  const schools = (await S.schoolsOf(u.id)).filter(x => x.role === 'admin' || x.role === 'teacher');
  if (!schools.length) return await C.addTurn(u, SURFACE, KEY, { mark, text: t('js.companion-build.reply.noSchool'), apply: () => ({}) });
  const topic = (card.topic && CM.topicInWords(card.topic, card.words) ? card.topic : clip(card.words, 120)).trim();
  const args = { topic, grade: card.grade || '', subject: '', minutes: 40 };
  const job = { ...J.cardOf(uid(14), 'lesson', topic), input: { schoolId: schools[0].id, args, lang: card.lang || 'en' } };
  return await C.addTurn(u, SURFACE, KEY, {
    mark, text: t('js.companion-build.reply.lesson'),
    apply: async () => { await J.enqueue(u.id, row.id, null, [job]); await audit(u.id, 'companion.build.lesson', '', {}); return { note: { jobs: [{ ...J.cardOf(job.id, 'lesson', topic) }] } }; },
  });
}
/** Build it: one tap, one build. The game is made as POST /api/studio/new makes it; the first Builder message (the
 *  plan, with the teacher's words as they are) runs in a 'game' job, so the chat stays free. */
async function buildGo(u, row, turn, card, told, t) {
  if (card.state !== 'plan') return { ok: false, code: 'notFound' };
  if (!(await on(u))) return { ok: false, code: 'buildOff' };
  if ((await turnsLeft(u.id)) <= 0) return { ok: false, code: 'noBuilds' };
  if ((await J.liveCount(u.id)) >= J.LIMITS.QUEUE_MAX) return { ok: false, code: 'cap' };
  const names = await studentNames(u);
  const words = clip(scrub(String(told || card.words).replace(/\r\n/g, '\n'), names).text, 2000).trim() || card.words;
  let out = { ok: false, code: 'error' };
  try {
    await tx(async () => {
    const g = await games.createGame(u.id, { title: card.title || t('studio.newGameTitle'), icon: '🎮', cover: games.COVERS[Math.floor(Math.random() * games.COVERS.length)] });
    await audit(u.id, 'game.create', g.id, { from: 'companion' });
    const id = uid(14);
    const spec = { ...J.cardOf(id, 'game', g.title), input: { gameId: g.id, text: words, plan: builderPlan(card, words), lang: card.lang || 'en', mode: 'new', base: 0, cid: uid(16) } };
    const shown = { ...J.cardOf(id, 'game', g.title), gameId: g.id, mode: 'new', base: 0 };
    out = await C.addTurn(u, SURFACE, KEY, {
      mark: { id: turn.id, fields: { note: { ...turn.note, build: { ...card, state: 'built', gameId: g.id, told: words } } } }, text: t('js.companion-build.reply.building'),
      apply: async () => { await J.enqueue(u.id, row.id, null, [spec]); return { note: { jobs: [shown] } }; },
    });
    if (!out.ok) throw Object.assign(new Error('rollback'), { rollback: true });
    });
  } catch (e) { if (!e.rollback) throw e; }
  return out;
}

// ---------------------------------------------------------------- assign (docs/decisions.md "Builder in the chat: audit 4 fixes")
// Assign on a done card: a game just built is a draft, and a class only plays a game shared with it, so the assign card
// (companion.js's own, with its Assign / Not now) shares it with that class first, on the teacher's Assign tap: visibility
// 'class' for that one class, through publish.js's publish (the same checks as Studio's Publish: the safety scan, the
// playthrough, a person's look for a flagged version), never public. Several classes: which one first (a choice card).
/** The done card's job in this turn (a game the teacher owns, still there). */
async function doneJob(u, turn, jobId) {
  const j = ((turn.note && turn.note.jobs) || []).find(x => x.id === jobId && x.kind === 'game' && x.state === 'done' && x.game);
  if (!j) return null;
  const g = await games.getGame(j.gameId);
  return g && g.owner_id === u.id && g.status !== 'deleted' ? { j, g } : null;
}
/** Would assigning this game to this class share it with the class first? A draft (or a private game) of the teacher's
 *  own, built while they may build in the chat. A game already shared at any other level is never changed here.
 *  anyTeacher: the /build page's Assign (routes/game-shelf.js, /teach/assign; docs/decisions.md "Builder in the chat and
 *  Studio: audit 5 fixes"): any school staff member's own game with a saved version, chat or not. */
export const mayShare = async (u, { anyTeacher = false } = {}) => (anyTeacher ? !!u && !u.banned && (await S.isSchoolStaff(u)) : await on(u));
export async function needsShare(u, gameId, classId, { anyTeacher = false } = {}) {
  if (!(await mayShare(u, { anyTeacher }))) return false;
  const g = await games.getGame(String(gameId || '')), c = await S.getClass(String(classId || ''));
  if (!g || !c || g.owner_id !== u.id || g.status === 'deleted' || g.source === 'seed' || !g.current_version_id) return false;
  if (g.status === 'published' && g.visibility !== 'private') return false;
  return (await S.shareableClasses(u.id)).some(x => x.id === c.id) && (await GF.assignable(u, g, c)).code === 'publishFirst';
}
/** The classes a done card's game may be assigned to (shared with first when it needs it). */
async function classesFor(u, g) {
  const all = await GF.assignClasses(u);
  if (g.status === 'published' && g.visibility !== 'private') return all;
  const mine = new Set((await S.shareableClasses(u.id)).map(c => c.id));
  return all.filter(c => mine.has(c.id));
}
async function assignCard(u, g, c, lang, list = []) {
  // (the card shows the game's and the class's names as written: audit 7b follow-up; several classes: its class menu)
  const classes = list.length > 1 ? await Promise.all(list.slice(0, 12).map(async x => ({
    id: x.id,
    name: clip(x.name, 80),
    ...((await needsShare(u, g.id, x.id)) ? { share: true } : {})
  }))) : [];
  return { id: uid(10), kind: 'game', itemId: g.id, title: clip(g.title, 120), classId: c.id, className: clip(c.name, 80), students: [], due: '', state: 'open', lang, ...((await needsShare(u, g.id, c.id)) ? { share: true } : {}), ...(classes.length ? { classes } : {}) };
}
async function assignStart(u, row, turn, jobId, pageLang = '') {
  const got = await doneJob(u, turn, jobId); if (!got || !got.j.game.ok) return { ok: false, code: 'notFound' };
  const lang = pageLang || u.lang || 'en', t = tFor(lang);
  const list = await classesFor(u, got.g);
  if (!list.length) return await C.addTurn(u, SURFACE, KEY, { text: t('js.companion-build.asg.noClass'), apply: () => ({}) });
  return await assignTurn(u, got.g, list[0], lang, null, list);
}
/** The Assign card (docs/decisions.md "Chat: one Assign card, Open in Hub (1 Dec 2026)"), with no message of its own:
 *  a game that isn't shared with the class yet says so on the card itself (share). */
async function assignTurn(u, g, c, lang, mark = null, list = []) {
  const p = await assignCard(u, g, c, lang, list);
  return await C.addTurn(u, SURFACE, KEY, { mark, text: '', apply: () => ({ note: { assign: p } }) });
}
async function classPicked(u, turn, card, classId) {
  if (card.state !== 'classPick' || !(card.classes || []).some(c => c.id === classId)) return { ok: false, code: 'notFound' };
  const g = await games.getGame(card.gameId), c = (await GF.assignClasses(u)).find(x => x.id === classId);
  if (!g || g.owner_id !== u.id || g.status === 'deleted' || !c) return { ok: false, code: 'notFound' };
  return await assignTurn(u, g, c, card.lang || 'en', { id: turn.id, fields: { note: { ...turn.note, build: { ...card, state: 'classPicked', picked: classId } } } });
}
/**
 * The assign card's Assign, for a game that needs sharing first (companion.js assignAct): the game published at 'class'
 * for that class (publish.js, with every check it runs), then the assignment. -> { ok } | { ok: false, message } (the
 * plain reason, in the teacher's language: the scan, the playthrough, a person's look, a class that cannot be picked).
 */
export async function shareForAssign(u, p, { anyTeacher = false } = {}) {
  const t = tFor(p.lang || u.lang || 'en');
  if (!(await needsShare(u, p.itemId, p.classId, { anyTeacher }))) return { ok: true };
  let r;
  try { r = await publish(u, p.itemId, 'class', { t, classIds: [p.classId] }); } catch (e) { log('error', 'companion share failed', { game: p.itemId, error: e.message }); r = { ok: false, message: t('js.companion-build.err.other') }; }
  const g = await games.getGame(p.itemId);
  if (r.ok && r.state === 'live' && g && g.visibility === 'class' && (await games.gameLiveInClass(g.id, p.classId))) {
    await audit(u.id, 'companion.build.share', g.id, { classes: 1 });
    return { ok: true };
  }
  const why = String(r.message || '').trim();
  return { ok: false, message: t(r.ok ? 'js.companion-build.asg.waiting' : 'js.companion-build.asg.notShared', { why }).trim() };
}

// ---------------------------------------------------------------- Try again (a change the Builder saved nothing for)
async function againAct(u, row, turn, jobId) {
  const got = await doneJob(u, turn, jobId);
  if (!got || got.j.game.versionId || got.j.game.why !== 'nothing' || got.j.again) return { ok: false, code: 'notFound' };
  const g = await pageGame(u, got.g.id); if (!g) return { ok: false, code: 'notFound' };
  if ((await J.liveCount(u.id)) >= J.LIMITS.QUEUE_MAX) return { ok: false, code: 'cap' };
  const r0 = await J.get(jobId), input = parse(r0 && r0.input, {});
  const words = clip(String(input.text || ''), 2000).trim(); if (!words) return { ok: false, code: 'notFound' };
  const lang = input.lang || 'en', t = tFor(lang);
  const job = await changeJob(g, words, lang);
  const { input: _in, ...shown } = job;
  const jobs = turn.note.jobs.map(x => (x.id === jobId ? { ...x, again: true } : x));
  return await C.addTurn(u, SURFACE, KEY, {
    mark: { id: turn.id, fields: { note: { ...turn.note, jobs } } },
    text: t('js.companion-build.reply.change', { n: job.base + 1, prev: job.base || 1 }),
    apply: async () => { await J.enqueue(u.id, row.id, null, [job]); await audit(u.id, 'companion.build.again', g.gameId, {}); return { note: { jobs: [shown] } }; },
  });
}

// ---------------------------------------------------------------- change by message
/** The games made in this chat, newest first: [{ gameId, title }] (still the teacher's, not deleted). */
export async function chatGames(u, row) {
  if (row === undefined) row = await chatRow(u);
  const seen = new Set(), out = [];
  for (const x of [...parse(row && row.turns, [])].reverse()) {
    for (const j of (x.note && x.note.jobs) || []) {
      if (j.kind !== 'game' || !j.gameId || seen.has(j.gameId)) continue;
      seen.add(j.gameId);
      const g = await games.getGame(j.gameId);
      if (g && g.owner_id === u.id && g.status !== 'deleted') out.push({ gameId: g.id, title: g.title, version: (await turns.newestVersion(g.id)) || 0 });
    }
  }
  return out.slice(0, 8);
}
// ---------------------------------------------------------------- Studio (phase 3: Oomba in Studio)
/** The game a teacher has open in Studio, when the chat docks there (docs/decisions.md "Builder in the chat (phase 3):
 *  Oomba in Studio"): only their own, not deleted, and only while they may build in the chat. -> { gameId, title,
 *  version, versions, currentId } | null. Used by the page check (companion.js pageOf), the Studio route and changeGame. */
export async function pageGame(u, gameId) {
  if (!(await on(u))) return null;
  const g = await games.getGame(String(gameId || ''));
  if (!g || g.owner_id !== u.id || g.status === 'deleted') return null;
  const cur = g.current_version_id ? await games.getVersion(g.current_version_id) : null;
  return { gameId: g.id, title: g.title, version: (cur && cur.number) || 0, versions: (await turns.newestVersion(g.id)) || 0, currentId: g.current_version_id || null };
}
/** Does Studio show the docked Oomba chat instead of its own Builder column, for this viewer and game? */
export const docksIn = async (u, g) => !!(u && g && g.owner_id === u.id && (await pageGame(u, g.id)));
/** A change job for one game: the teacher's words as they are (the Builder screens them). */
async function changeJob(g, words, lang) {
  const card = J.cardOf(uid(14), 'game', g.title);
  const cur = await games.getGame(g.gameId);
  const base = (await turns.newestVersion(g.gameId)) || 0;
  return { ...card, gameId: g.gameId, mode: 'change', base, baseId: cur.current_version_id || null, input: { gameId: g.gameId, text: words, lang: lang || 'en', mode: 'change', base, cid: uid(16) } };
}
// ---------------------------------------------------------------- live play (docs/decisions.md "Builder in the chat and Studio: audit 6")
// The owner (28 Nov 2026): live play for classroom games made in the Builder stays hidden for now. So nothing in the
// chat offers it (the done card has no Host live, Oomba's prompt says so), and a request to make such a game live is
// never sent to its Builder (its safety check took "Make it a live game" for chat between players and stopped it): the
// app answers in its own words and points to Oomba Live (Brain Board) for whole-class play.
/** Is live play hidden for this game? Yes unless its page can be live (it loads the live pack, or plan.js liveNotOfPage
 *  finds no reason it cannot: a game on the Oomba Kit with the arcade side on), and live games are on at all. */
export async function liveHidden(gameId) {
  if (!liveOn()) return true;
  const g = await games.getGame(String(gameId || '')); if (!g) return true;
  const cur = g.current_version_id ? await games.getVersion(g.current_version_id) : null;
  if (!cur) return !config.arcade;
  if (/\/packs\/live\.js/.test(cur.html)) return false;
  return !!liveNotOfPage(cur.html, (await loadChat(g.id)).state);
}
// "Make it a live game", "turn this into a live class game", "host it live", "multiplayer", Oomba Live; and the app's
// own live words in every language (Studio's button and its fixed message). Never "where penguins live" or "3 lives".
const LIVE_ASK = /\b(?:make|turn|change)\s+(?:it|this|that|the game|this game|that game)\s+(?:into\s+)?(?:an?\s+)?live\b|\blive[- ](?:class |classroom |multiplayer )?(?:game|version|mode|play|session|quiz)s?\b|\b(?:host|play|run)\s+(?:it\s+|this\s+|the game\s+|this game\s+)?live\b|\bmulti-?player\b|\bplay(?:ed)? (?:it )?together\b/i;
let liveWords = null;
const fixedLive = () => liveWords || (liveWords = new Set(CODES.flatMap(c => ['js.studio.liveLine.make', 'live.entry.studioAskText'].map(k => fold(lookup(c, k) || ''))).filter(Boolean)));
/** Does this message ask for live play? The AI's own reading (the tool's live field, any language) or the words. */
export const asksLive = (words, flagged = false) => flagged === true || asksForLive(words) || LIVE_ASK.test(String(words || '')) || fixedLive().has(fold(words));
/** The app's answer to a live request for such a game: nothing goes to the Builder, the game stays as it is, and Oomba
 *  Live's Brain Board is suggested for whole-class play when this teacher can host it. */
async function noLiveText(u, title, t) {
  const board = liveOn() && (await liveCanHost(u)) && quickModes().includes('board');
  return t(board ? 'js.companion-build.reply.noLiveBoard' : 'js.companion-build.reply.noLive', { title });
}
/** The teacher's own games built in the Builder that the words name (made in this chat or not), newest first. */
async function ownGames(u, words) {
  const w = fold(words); if (!w) return [];
  const all = (await games.myGames(u.id, 200, { started: true })).filter(g => g.source !== 'seed' && g.status !== 'deleted');
  // (each title as written or as the AI saw it: shared.js sameTitle)
  const cx = { names: await studentNames(u) };
  let hit = all.filter(g => sameTitle(cx, g.title, words));
  if (!hit.length) hit = all.filter(g => w.length >= 3 && titleHas(cx, g.title, words, 3));
  if (!hit.length) hit = all.filter(g => titleFits(cx, g.title, words));
  return hit.slice(0, 5);
}
/** changeGame: the teacher's message, exactly as they wrote it (after the chat's own scrubber), to that game's
 *  Builder. No tap, no rewrite; the Builder screens it like any message. A job follows it (the card above).
 *  In Studio (page 'game', checked by pageOf) the message goes to the game on screen, unless the AI named another
 *  game made in this chat by its exact title.
 *  From anywhere (docs/decisions.md "Chat edits from anywhere (29 Nov)"): a game of the teacher's own that is neither
 *  open in Studio nor made in this chat is found by the words of its title; the card shows the game and their words
 *  first (Send to the Builder / Not now), or a pick card when several fit. The tap sends the same change job. */
export async function changeTool(i, ctx) {
  const u = ctx.user, t = tFor(ctx.lang);
  if (!(await on(u))) return { result: { error: 'Building in the chat is off for this account. Nothing was sent.' }, step: { k: 'briefNo' } };
  const names = ctx.names || (await studentNames(u));
  const list = await chatGames(u);
  const here = ctx.page && ctx.page.type === 'game' && ctx.page.gameId ? await pageGame(u, ctx.page.gameId) : null;
  const want = fold(i.game), asked = !!want && want !== 'last';
  const fits = x => sameTitle({ names }, x.title, String(i.game || '')) || titleFits({ names }, x.title, String(i.game || ''));
  const named = asked ? list.find(x => sameTitle({ names }, x.title, String(i.game || ''))) : null;
  let g = null;
  if (here) g = !asked || fits(here) ? here : named || null;
  else if (!asked) g = list[0] || null;
  else g = named || (await findAsync(
    list,
    async x => titleHas({ names }, x.title, String(i.game || '')) || want.includes(fold(x.title)) || want.includes(fold(await titleOf(u, x.title, names)))
  )) || null;
  const words = clip(String(ctx.text || ''), 2000).trim();
  if (!words) return { result: { error: 'Nothing to send.' }, step: { k: 'briefNo' } };
  if (!g) {
    const hits = asked ? await ownGames(u, i.game) : [];
    const inChat = hits.length === 1 ? list.find(x => x.gameId === hits[0].id) || (here && here.gameId === hits[0].id ? here : null) : null;
    if (inChat) g = inChat;
    else if (hits.length) return await anywhere(u, ctx, hits, words, i, t, names);
    else if (here) g = here;
    else {
      const mine = (await games.myGames(u.id, 8, { started: true })).filter(x => x.source !== 'seed');
      const theirs = mine.length ? ` Their activities: ${(await Promise.all(mine.map(async x => `"${await titleOf(u, x.title, names)}"`))).join(', ')}.` : ' They have no activities built in the Builder yet: offer to make one with startBuild.';
      return { result: { error: `${asked ? 'None of the teacher\'s own activities built in the Builder has that name.' : 'Say which activity.'}${theirs} A saved set in an activity like Arithmetic Lab is changed with doAction editActivity, a lesson plan with doAction editLessonPlan. Nothing was sent.` }, step: { k: 'briefNo' } };
    }
  }
  if (asksLive(words, i.live) && (await liveHidden(g.gameId))) {
    ctx.out.buildReply = await noLiveText(u, await titleOf(u, g.title, names), t);
    return { result: { sent: false, liveUnavailable: true, game: await titleOf(u, g.title, names), note: 'Live play is not available yet for activities made in the Builder, so nothing was sent to its Builder and the activity is unchanged. The app says so in its own words and suggests Oomba Live (Brain Board) for whole-class play. Never say it is being made live.' }, step: { k: 'briefNo' } };
  }
  const jobs = (ctx.out.jobs ||= []);
  if (jobs.some(j => j.kind === 'game' && j.gameId === g.gameId)) return { result: { error: 'This message already went to that activity.' }, step: { k: 'briefNo' } };
  if (jobs.length >= J.LIMITS.PER_ANSWER || (await J.liveCount(u.id)) + jobs.length >= J.LIMITS.QUEUE_MAX) return { result: { error: 'The teacher already has many things being made: ask them to send this again once some cards are done. Nothing was sent.' }, step: { k: 'briefNo' } };
  const job = await changeJob(g, words, ctx.lang);
  jobs.push(job);
  ctx.out.buildReply = t('js.companion-build.reply.change', { n: job.base + 1, prev: job.base || 1 });
  return { result: { sent: true, game: await titleOf(u, g.title, names), note: 'The teacher\'s words went to that activity\'s Builder exactly as written. A new version is being built; the card shows it. Say it in one short sentence, never that it is done.' }, step: { k: 'job', q: clip(await titleOf(u, g.title, names), 40) } };
}
/** A game found from another page: the confirm card (one) or the pick card (several). Nothing is sent yet. */
async function anywhere(u, ctx, hits, words, i, t, names) {
  if (ctx.out.build) return { result: { error: 'One activity card per answer. Nothing was sent.' }, step: { k: 'briefNo' } };
  const lang = ctx.lang || 'en';
  if (hits.length > 1) {
    ctx.out.build = { id: uid(10), state: 'gamePick', lang, words, live: i.live === true, games: await Promise.all(hits.map(async g => ({
      id: g.id,
      title: clip(g.title, 120),
      version: (await turns.newestVersion(g.id)) || 0
    }))) };
    ctx.out.buildReply = t('js.companion-build.reply.pickGame');
    return { result: { sent: false, askedWhich: true, games: await Promise.all(
      ctx.out.build.games.map(async x => clip(await titleOf(u, x.title, names), 120))
    ), note: 'Several of the teacher\'s activities fit: the card asks which one, then shows the change before anything is sent. The app says so in its own words.' }, step: { k: 'which' } };
  }
  const g = hits[0];
  if (asksLive(words, i.live) && (await liveHidden(g.id))) {
    ctx.out.buildReply = await noLiveText(u, await titleOf(u, g.title, names), t);
    return { result: { sent: false, liveUnavailable: true, game: await titleOf(u, g.title, names), note: 'Live play is not available yet for activities made in the Builder, so nothing was sent and the activity is unchanged. Never say it is being made live.' }, step: { k: 'briefNo' } };
  }
  ctx.out.build = await confirmCard(u, g, words, lang);
  // (Oomba's words go back to the AI with the history: the title filtered there; the card has it as written)
  const aiName = clip(await titleOf(u, g.title, names), 120);
  ctx.out.buildReply = t('js.companion-build.reply.confirm', { title: aiName });
  return { result: { sent: false, confirm: true, game: aiName, version: ctx.out.build.version, note: 'Nothing is sent yet: the card shows the activity and the teacher\'s words, and their tap on Send to the Builder sends them, as written, for a new version. The app says so in its own words; never say it is changed.' }, step: { k: 'brief', q: 'builder' } };
}
const confirmCard = async (u, g, words, lang) => ({
  id: uid(10),
  state: 'change',
  lang,
  gameId: g.id,
  title: clip(g.title, 120),
  words,
  version: (await turns.newestVersion(g.id)) || 0
});
/** A game picked on the pick card: its confirm card (nothing is sent yet). */
async function gamePicked(u, row, turn, card, gameId) {
  if (card.state !== 'gamePick' || !(card.games || []).some(x => x.id === gameId)) return { ok: false, code: 'notFound' };
  const g = await games.getGame(gameId);
  if (!g || g.owner_id !== u.id || g.status === 'deleted') return { ok: false, code: 'notFound' };
  const t = tFor(card.lang || 'en'), mark = { id: turn.id, fields: { note: { ...turn.note, build: { ...card, state: 'gamePicked', picked: gameId } } } };
  if (asksLive(card.words, card.live) && (await liveHidden(g.id))) return await C.addTurn(u, SURFACE, KEY, { mark, text: await noLiveText(u, await titleOf(u, g.title), t), apply: () => ({}) });
  const next = await confirmCard(u, g, card.words, card.lang || 'en');
  return await C.addTurn(u, SURFACE, KEY, { mark, text: t('js.companion-build.reply.confirm', { title: clip(await titleOf(u, g.title), 120) }), apply: () => ({ note: { build: next } }) });
}
/** Send to the Builder (or Not now) on the confirm card: the same change job as a change by message (changeJob), its
 *  card the same building card, which resumes after a reload. */
async function changeSend(u, row, turn, card, yes) {
  if (card.state !== 'change') return { ok: false, code: 'notFound' };
  if (!yes) return await markNote(u, row, turn.id, { ...turn.note, build: { ...card, state: 'changeNo' } });
  const g = await pageGame(u, card.gameId); if (!g) return { ok: false, code: 'notFound' };
  if ((await J.liveCount(u.id)) >= J.LIMITS.QUEUE_MAX) return { ok: false, code: 'cap' };
  const t = tFor(card.lang || 'en');
  const job = await changeJob(g, card.words, card.lang || 'en');
  const { input, ...shown } = job;
  return await C.addTurn(u, SURFACE, KEY, {
    mark: { id: turn.id, fields: { note: { ...turn.note, build: { ...card, state: 'changeSent' } } } },
    text: t('js.companion-build.reply.change', { n: job.base + 1, prev: job.base || 1 }),
    apply: async () => { await J.enqueue(u.id, row.id, null, [job]); await audit(u.id, 'companion.build.anywhere', g.gameId, {}); return { note: { jobs: [shown] } }; },
  });
}
/**
 * A Studio button's fixed Builder message (Fix it, Make it a live game, Make it a classroom lesson, Carry on
 * building), with the chat docked in Studio: it goes into the one chat as the teacher's message and straight to this
 * game's Builder as a change job, without the AI in between (the same words Studio sends; the Builder screens them).
 * -> the conversation | fail.
 */
export async function studioSend(u, gameId, text, lang = 'en') {
  const g = await pageGame(u, gameId); if (!g) return { ok: false, code: 'notFound' };
  const row = await chatRow(u);   // made by the route first (companion.js ensureChat)
  if (!row) return { ok: false, code: 'notFound' };
  if (await busyChat(row)) return { ok: false, code: 'chatBusy' };
  if ((await J.liveCount(u.id)) >= J.LIMITS.QUEUE_MAX) return { ok: false, code: 'cap' };
  const words = clip(scrub(String(text || '').replace(/\r\n/g, '\n'), await studentNames(u)).text, 2000).trim();
  if (!words) return { ok: false, code: 'notFound' };
  const t = tFor(lang);
  // Studio offers no live button for such a game (routes/studio.js liveClassState offer); a page loaded before says so too.
  if (asksLive(words) && (await liveHidden(g.gameId))) {
    return await C.addTurn(u, SURFACE, KEY, { me: { text: words, meta: { page: { type: 'game', gameId: g.gameId, version: g.version }, lang } }, text: await noLiveText(u, scrub(g.title, await studentNames(u)).text, t), apply: () => ({}) });
  }
  const job = await changeJob(g, words, lang);
  const { input, ...shown } = job;
  return await C.addTurn(u, SURFACE, KEY, {
    me: { text: words, meta: { page: { type: 'game', gameId: g.gameId, version: g.version }, lang } },
    text: t('js.companion-build.reply.change', { n: job.base + 1, prev: job.base || 1 }),
    apply: async () => { await J.enqueue(u.id, row.id, null, [job]); await audit(u.id, 'companion.build.studio', g.gameId, {}); return { note: { jobs: [shown] } }; },
  });
}

/**
 * A build started the traditional way, for a teacher whose chat docks in Studio (docs/decisions.md "Studio builds in the
 * Oomba chat; one version for a first build (3 Dec 2026)"): /build/new's Open the Builder sends the game's first message
 * straight to the Builder (POST /api/studio/:id/chat: runner.submit, which answers the page as it always did). The
 * route has just started a new conversation for it (companion.js reset: the open one goes to the chat history); this
 * puts the teacher's first message in it, as the Builder got it (names already taken out, taken out again here), and a
 * 'game' job card that FOLLOWS the build already running (input.follow: the job never sends the message again; it waits
 * for the build and reads the result, as after a restart). The card's steps and the done card are the chat's own.
 * buildJob: the runner's job (its row's request text). -> the conversation | fail (Studio keeps its own progress then).
 */
export async function followBuild(u, gameId, buildJob, lang = 'en') {
  const g = await pageGame(u, gameId); if (!g || !buildJob) return { ok: false, code: 'notFound' };
  const row = await chatRow(u); if (!row) return { ok: false, code: 'notFound' };
  if (await busyChat(row)) return { ok: false, code: 'chatBusy' };
  if ((await J.liveCount(u.id)) >= J.LIMITS.QUEUE_MAX) return { ok: false, code: 'cap' };
  const words = clip(scrub(String((buildJob.request && buildJob.request.text) || '').replace(/\r\n/g, '\n'), await studentNames(u)).text, 2000).trim();
  const t = tFor(lang), id = uid(14);
  const spec = { ...J.cardOf(id, 'game', g.title), input: { gameId: g.gameId, text: words, lang, mode: 'new', base: 0, follow: true } };
  const shown = { ...J.cardOf(id, 'game', g.title), gameId: g.gameId, mode: 'new', base: 0 };
  return await C.addTurn(u, SURFACE, KEY, {
    ...(words ? { me: { text: words, meta: { page: { type: 'game', gameId: g.gameId, version: 0 }, lang } } } : {}),
    text: t('js.companion-build.reply.building'),
    apply: async () => { await J.enqueue(u.id, row.id, null, [spec]); await audit(u.id, 'companion.build.studioStart', g.gameId, {}); return { note: { jobs: [shown] } }; },
  });
}

// ---------------------------------------------------------------- the 'game' job
const DEVICE = k => (/^phone/.test(k) ? 'phone' : /^tablet/.test(k) ? 'tablet' : k === 'desktop' ? 'laptop' : null);
/** The devices the automatic playtest of this version checked (its 'playtest' event in the Builder's transcript). */
async function checkedOn(gameId, number) {
  let ev = null;
  for (const m of (await loadChat(gameId)).messages) for (const e of (m && m.events) || []) if (Array.isArray(e) && e[0] === 'playtest' && e[1] && e[1].auto && e[1].version === number) ev = e[1];
  if (!ev) return { views: [], probs: null };
  const views = [...new Set((ev.views || []).map(DEVICE).filter(Boolean))];
  return { views: ['phone', 'tablet', 'laptop'].filter(d => views.includes(d)), probs: typeof ev.problems === 'number' ? ev.problems : null };
}
const notesOf = v => String((v && v.notes) || '').split(/(?<=[.!?])\s+|;\s*|\n+/).map(s => s.replace(/[.\s]+$/, '').trim()).filter(s => s.length > 2 && s !== 'New version').slice(0, 4);
/** Oomba's words on the done card, from what was really checked. */
export function sayOf(c, lang = 'en') {
  const t = tFor(lang);
  if (c.why === 'refused') return t('js.companion-build.say.refused', { why: c.message || '' }).trim();
  if (c.why === 'nothing') return c.message ? t('js.companion-build.say.nothingSaid', { said: c.message }) : t('js.companion-build.say.nothing');
  if (c.scan !== 'pass') return t('js.companion-build.say.scanFail');
  if (c.played === 'fail') return t('js.companion-build.say.playFail', { why: c.reason || t('js.companion-build.say.noEnd') });
  if (c.played === 'skipped') return t('js.companion-build.say.noPlay');
  const list = c.views.map(d => t(`js.companion-build.dev.${d}`));
  let joined = list.join(', ');
  try { joined = new Intl.ListFormat(lang, { style: 'long', type: 'conjunction' }).format(list); } catch { /* the plain list */ }
  return `${list.length ? t('js.companion-build.say.devices', { devices: joined }) : t('js.companion-build.say.played')} ${t(c.live ? 'js.companion-build.say.students' : 'js.companion-build.say.studentsAssign')}`;
}
/** What the Builder said in one build (its reply and any question it asked), for the card: plain text, short. */
export async function builderSaid(gameId, turnId) {
  const parts = [];
  for (const m of (await loadChat(gameId)).messages) {
    if (!m || m.role !== 'assistant' || m.turn !== turnId) continue;
    if (m.text) parts.push(String(m.text));
    for (const e of m.events || []) if (Array.isArray(e) && e[0] === 'ask' && e[1] && e[1].question) parts.push(String(e[1].question));
  }
  const text = parts.join(' ').replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();
  return text.length > 300 ? `${text.slice(0, 297).replace(/\s+\S*$/, '')}…` : text;
}
/** What the job knows once the build is over: the version it made and every check, read back. */
export async function resultFor(user, input, base) {
  const g = await games.getGame(input.gameId);
  if (!g || g.status === 'deleted') return { failed: 'gone' };
  const v = g.current_version_id ? await games.getVersion(g.current_version_id) : null;
  if (!v || v.number <= base) {
    const last = await turns.lastEnded(g.id);
    if (last && last.end_reason === 'refused') {
      const said = [...(await loadChat(g.id)).messages].reverse().find(m => m.role === 'assistant' && m.refused);
      return { card: { ok: false, why: 'refused', message: clip((said && said.text) || '', 400) } };
    }
    if (last && last.end_reason === 'limit') return { failed: 'limit' };
    // Nothing saved (it asked a question, or said it could not make that change): the card says what the Builder said.
    return { card: { ok: false, why: 'nothing', message: last ? await builderSaid(g.id, last.id) : '' } };
  }
  let played = PT.resultOf(v).status;
  let report = PT.resultOf(v).report || null;
  if (!played) {
    const e = await PT.ensure(v, g, { lang: input.lang || 'en' });
    played = e.skipped ? 'skipped' : e.ok ? 'pass' : e.code === 'busy' ? 'skipped' : 'fail';
    report = e;
  }
  const scan = v.safety_status === 'pass' ? 'pass' : v.safety_status || 'pass';
  const { views, probs } = await checkedOn(g.id, v.number);
  const reason = played === 'fail' && report ? PT.reasonText(report, tFor(input.lang || 'en')) : '';
  const ok = scan === 'pass' && played === 'pass';
  return { card: { ok, versionId: v.id, number: v.number, title: g.title, scan, played, views, probs, reason: clip(reason, 160), changed: input.mode === 'change' ? notesOf(v) : [], live: !(await liveHidden(g.id)) } };
}
J.defineKind('game', {
  async run(user, input, row) {
    if (!(await on(user))) return { failed: 'notAllowed' };
    const g = await games.getGame(input.gameId);
    if (!g || g.owner_id !== user.id || g.status === 'deleted') return { failed: 'gone' };
    const lang = input.lang || 'en', t = tFor(lang);
    // Carried on after a restart (oomba-jobs recover): the message was sent then, and the Builder carries its own build on
    // (runner.recover), so it is never sent twice: only its end is waited for. The same for a build Studio started
    // (input.follow, followBuild): the message went to the Builder from the page; this card only follows it.
    if (input.follow || (row && row.attempt > 0)) {
      await runner.idle(g.id);
      const again = await resultFor(user, input, Number(input.base) || 0);
      return again.failed ? again : { apply: () => done(again.card, lang) };
    }
    const base = (await turns.newestVersion(g.id)) || 0;
    let r;
    try {
      // one: every save of this build is one version (builder/tools.js buildVersion): a first build is Version 1, each
      // change adds exactly one (docs/decisions.md "Builder in the chat and Studio: audit 5 fixes").
      r = await runner.submit({ user, game: g, text: input.text, plan: input.mode === 'new' ? input.plan : null, t, cid: input.cid, one: true, ...(hooks.provider ? { provider: hooks.provider } : {}) });
    } catch (e) { log('error', 'companion build could not start', { game: g.id, error: e.message }); return { failed: 'error' }; }
    if (!r.job && !(r.body && (r.body.followUp || r.body.refused))) return { failed: ['limit', 'resting', 'tooMany', 'disabled', 'restarting'].includes(r.code) ? r.code : 'error' };
    if (r.body && r.body.refused) {
      const card = { ok: false, why: 'refused', message: clip(`${r.body.refused.message || ''} ${r.body.refused.suggestion || ''}`.trim(), 400) };
      return { apply: () => done(card, lang) };
    }
    await runner.idle(g.id);
    const out = await resultFor(user, input, base);
    if (out.failed) return out;
    log('info', 'companion build ended', { game: g.id, mode: input.mode, ok: !!out.card.ok });
    return { apply: () => done(out.card, lang) };
  },
});
function done(card, lang) {
  const game = { ...card, say: sayOf(card, lang) };
  return { ok: true, result: { gameId: card.versionId || null, ok: !!card.ok }, card: { game } };
}

// ---------------------------------------------------------------- the card's live view
const NOW_KEYS = { plan: ['think', 'ask', 'search', 'name', 'resume', 'read'], write: ['write', 'edit', 'fix', 'template', 'blocks', 'notes'], play: ['autotest', 'playtest'] };
/**
 * The card's five rows from the Builder's live steps (runner.jobFor: the replay buffer the Studio's /live sends):
 * safe (screening), plan, write, play (the automatic playtest), scan (finishing up; the safety program itself runs on
 * every saved version, before each playtest, and its result is on the done card).
 * steps: [{ key, facts }] in order; phase: the build's phase; ended: the build is over.
 * -> [{ k, state, note? }]: one row is 'now' while the build runs; note 'fixing' on it while the Builder fixes something
 * a playtest found and tests again (docs/decisions.md "Builder in the chat: the build card never goes back").
 * A row is done only once every row before it is; a repair loop (a playtest found something: fix, check, playtest
 * again) keeps Playtesting current with that note, and only a clean playtest makes the last row current. Never a safety
 * result: a scan that fails is fixed inside Writing (or inside the repair loop) and is told on the done card.
 */
export const ROWS = Object.freeze(['safe', 'plan', 'write', 'play', 'scan']);
export function rowsOf(steps, { phase = 'screening', ended = false } = {}) {
  const keys = steps.map(s => s.key), has = list => keys.some(k => list.includes(k));
  const checks = keys.flatMap((k, i) => (k === 'check' ? [i] : []));
  const plays = keys.flatMap((k, i) => (NOW_KEYS.play.includes(k) ? [i] : []));
  const over = s => !!s.facts && (typeof s.facts.probs === 'number' || s.facts.ok === false);
  const found = s => !!s.facts && typeof s.facts.probs === 'number' && s.facts.probs > 0;
  const lastP = plays.length ? plays[plays.length - 1] : -1, last = steps[lastP];
  const lastCheck = checks.length ? checks[checks.length - 1] : -1;
  // The repair loop: the newest playtest found something and the Builder went on (fixing it), or the playtest right
  // after one that found something is still running (testing again). A change after a clean playtest is not a fix.
  const before = plays.length > 1 ? steps[plays[plays.length - 2]] : null;
  const fixing = !ended && !!last && ((found(last) && lastP < steps.length - 1) || (!over(last) && !!before && found(before)));
  const done = {};
  done.safe = phase !== 'screening' || keys.some(k => k !== 'screen');
  done.plan = done.safe && (has(NOW_KEYS.write) || checks.length > 0 || plays.length > 0);
  done.write = done.plan && checks.length > 0 && plays.some(i => i > checks[0]);
  done.play = done.write && lastP > lastCheck && over(last) && !found(last);
  done.scan = false;
  const now = ended ? null : ROWS.find(k => !done[k]) || null;
  return ROWS.map(k => ({ k, state: ended || done[k] ? 'done' : k === now ? 'now' : 'todo', ...(k === now && fixing && (k === 'play' || k === 'scan') ? { note: 'fixing' } : {}) }));
}
const RANK = { todo: 0, now: 1, done: 2 }, STATE = ['todo', 'now', 'done'];
/**
 * The rows never go back within one build: seen (one object per build, kept by the caller: the runner's job here, the
 * page per job id) holds the furthest state each row has shown, and a row is never drawn below it. Every rows list has
 * its done rows first, then one 'now', so the merge keeps that shape. A note goes on the row that is current.
 */
export function steadyRows(rows, seen) {
  const note = (rows.find(r => r.note) || {}).note;
  const out = rows.map(r => { const s = Math.max(RANK[r.state] || 0, seen[r.k] || 0); seen[r.k] = s; return { k: r.k, state: STATE[s] }; });
  const cur = out.find(r => r.state === 'now');
  if (cur && note) cur.note = note;
  return out;
}
/** The steps of a game's running build, as /live replays them (step rows with their facts so far). */
function liveSteps(gameId) {
  const job = runner.jobFor(gameId); if (!job) return null;
  const rows = new Map();
  for (const [name, d] of job.buf) {
    if (name === 'step') rows.set(d.i, { key: d.key, facts: { ...d } });
    else if (name === 'stepinfo' && rows.has(d.i)) Object.assign(rows.get(d.i).facts, d);
  }
  return { job, steps: [...rows.values()], phase: job.phase, ended: !!job.ended, eta: job.est && job.est.start ? etaOf(job.est.start) : null };
}
/** The card's time line, from the build's own estimate (builder/eta.js: recent timed builds of this kind, else its first
 *  guess): { show: 'under' | 'about' | 'range', lo?, hi?, guess } (whole minutes), or null (a quick build: no line).
 *  The page words it ("Usually 2-4 minutes", "About 2-6 minutes"); it was always "Usually 1-2 minutes", whatever the
 *  build (docs/decisions.md "Builder: audit 5 fixes"). */
export function etaOf(start) {
  if (!start || !['under', 'about', 'range'].includes(start.show)) return null;
  return { show: start.show, ...(start.show !== 'under' ? { lo: start.lo || start.hi || 1, hi: start.hi || 1 } : {}), guess: start.src !== 'data' };
}
/** GET /api/companion/build/:gameId: the live rows, the preview (this viewer's own frame address) and builds left. */
export async function view(u, gameId, { versionId = '', lang = 'en' } = {}) {
  if (!(await companionFor(u))) return { ok: false, code: 'notFound' };
  const g = await games.getGame(String(gameId || ''));
  if (!g || g.owner_id !== u.id || g.status === 'deleted') return { ok: false, code: 'notFound' };
  const ls = liveSteps(g.id);
  const v = versionId ? await games.getVersion(String(versionId)) : g.current_version_id ? await games.getVersion(g.current_version_id) : null;
  const ver = v && v.game_id === g.id ? v : null;
  return {
    ok: true, busy: await runner.isBusy(g.id), title: g.title,
    // the furthest each row has shown in this build (the runner's job): a row shown done never shows as not done again
    rows: ls ? steadyRows(rowsOf(ls.steps, { phase: ls.phase, ended: ls.ended }), ls.job.cardSeen || (ls.job.cardSeen = {})) : null,
    eta: ls ? ls.eta : null,
    preview: ver ? { url: previewUrl(ver, g, u.id, lang), number: ver.number, sandbox: SANDBOX, safety: ver.safety_status || '' } : null,
    // the done card's Versions (newest first): every version of the game, the earlier ones too
    versions: (await games.listVersions(g.id)).map(x => ({ id: x.id, number: x.number })).sort((a, b) => b.number - a.number).slice(0, 60),
    left: await turnsLeft(u.id),
  };
}
/** The layout's "Your game is ready" notice (builder/turns.js notices), for a build that ended while the teacher was on
 *  a page (the chat's own card saw it end): told once (markNotified, as the layout does). not: the game open in Studio
 *  right now (its own page shows it). -> [{ kind, gameId, title }] */
export async function news(u, { not = '' } = {}) {
  if (!(await companionFor(u))) return [];
  const list = (await turns.notices(u.id)).filter(n => n.gameId !== not);
  if (list.length) await turns.markNotified(list.map(n => n.id));
  return list.map(n => ({ kind: n.kind, gameId: n.gameId, title: n.title }));
}

// ---------------------------------------------------------------- what the AI knows about builds
// The chat's own words for a change ("Version 2 is building on the card below") stay in the conversation after the build
// ends, and the AI read only those words: after the Builder's safety check stopped a build, the next answer said
// "Version 2, the live one, is still building" (docs/decisions.md "Builder in the chat and Studio: audit 6"). Each Oomba
// turn with a game card now carries, for the AI only, how that build stands now (from the card itself), and the system
// prompt says what is building right now.
const NOT_BUILT = { refused: 'the Builder\'s safety check stopped that message, so nothing was built', nothing: 'the Builder saved nothing (it answered or asked instead)' };
/** One line per game card of an Oomba turn, as it stands now (for the AI only), or ''. */
export function jobsNote(note) {
  const out = [];
  for (const j of (note && note.jobs) || []) {
    if (!j || j.kind !== 'game') continue;
    const title = `"${clip(j.title || '', 60)}"`;
    if (j.state === 'done' && j.game && j.game.versionId) out.push(`${title}: that build is over; it made version ${j.game.number}.`);
    else if (j.state === 'done' && j.game) out.push(`${title}: that build is over: ${NOT_BUILT[j.game.why] || 'nothing was built'}. No new version; nothing is building for it now.`);
    else if (j.state === 'failed') out.push(`${title}: that build stopped before it made anything. No new version; nothing is building for it now.`);
    else out.push(`${title}: still building (version ${(Number(j.base) || 0) + 1}).`);
  }
  return out.length ? `\n[App note, how it stands now: ${out.join(' ')}]` : '';
}
/** The game builds running now for this teacher's chat: [{ title, n }] (cards not done or failed). */
function buildingNow(row) {
  const out = [];
  for (const x of parse(row && row.turns, [])) for (const j of (x.note && x.note.jobs) || []) if (j && j.kind === 'game' && j.state !== 'done' && j.state !== 'failed') out.push({ title: j.title || '', n: (Number(j.base) || 0) + 1 });
  return out;
}

// ---------------------------------------------------------------- the AI's tools and rules
export const TOOL_NAMES = Object.freeze(['changeGame']);
const str = d => ({ type: 'string', description: d });
export const START_TOOL = Object.freeze({
  name: 'startBuild',
  description: 'Build an activity or classroom activity right here in the chat (the Builder builds it, checked for safety, playtested and safety scanned). Call it when the teacher asks to make, build or create an activity or classroom activity. Nothing is built yet: the card asks the teacher only what they did not say (a quick tap each) and shows a plan; only their Build it tap builds. Pass only what the teacher said; leave a field out when they did not say it. Never for a worksheet (makeWorksheet), a board (makeBoard) or a lesson plan (makeLesson).',
  input_schema: { type: 'object', properties: { title: str('A short title, no names.'), grade: str('K or 1 to 12, only when said.'), topic: str('What students practice, in the teacher\'s words.'), what: { type: 'string', enum: ['game', 'lessonPlan'], description: 'Only when the teacher said it.' }, where: { type: 'string', enum: ['devices', 'board'], description: 'Only when the teacher said it: each student on a device, or the whole class on the board.' }, help: { type: 'string', enum: ['show', 'hints', 'own'], description: 'Only when the teacher said it: a worked example first, hints when stuck, or no hints.' } } },
});
export const CHANGE_TOOL = Object.freeze({
  name: 'changeGame',
  description: 'Send the teacher\'s message, exactly as they wrote it, to the Builder of one of their own activities, to change it ("make it harder", "add a timer to the regrouping activity"), from any page. An activity made in this chat (or open in Studio) gets it at once; any other activity of theirs is found by its title and the teacher confirms on a card first (a pick card when several fit). You never rewrite their words. Not for a new activity (startBuild), and not for a saved set in an activity like Arithmetic Lab (doAction editActivity).',
  input_schema: { type: 'object', required: ['game'], properties: { game: str('The activity\'s title as the teacher wrote it (or as listed under "Activities made in this chat"), or "last" for the newest made in this chat.'), live: { type: 'boolean', description: 'true only when the message asks to make the activity a live activity, played by the whole class at once, or to host it live (in any language). Leave out otherwise.' } } },
});
/** The tools for this teacher: the chat's startBuild and changeGame instead of the hand-off. */
export const toolsFor = async (u, list) => ((await on(u)) ? [...list.map(x => (x.name === 'startBuild' ? START_TOOL : x)), CHANGE_TOOL] : list);
/** Lines for Oomba's system prompt (after the companion's own): the build rule and the games made in this chat. */
export async function systemExtra(u, page = null) {
  if (!(await on(u))) return '';
  const row = await chatRow(u), list = await chatGames(u, row);
  const here = page && page.type === 'game' && page.gameId ? await pageGame(u, page.gameId) : null;
  const running = buildingNow(row);
  const hidden = await someAsync([...(here ? [here.gameId] : []), ...list.map(x => x.gameId)], liveHidden);
  return [
    '',
    'Building in the chat (this overrides the hand-off rule above): an activity or classroom activity is built right here. For a new one call startBuild: the card asks only what the teacher\'s words did not say (one quick tap per question; their picks stay on the card), then shows a plan with what it will tell the Builder (their words, the topic, the grade, where they play and the help), and nothing is built until the teacher taps Build it. Never say "Open the Builder". Call a teacher\'s playable thing an activity here, a lesson with steps a lesson plan, and a printable one a worksheet.',
    // The card as it is (docs/decisions.md "Builder in the chat: the build card never goes back"): so Oomba never
    // describes buttons or a way to play that the card does not have.
    'The build card: while it builds, its steps (Checked your message for safety, Planned the activity, Writing the activity, Playtesting on a phone, a tablet and a laptop, Safety scan) only move forward; when the playtest finds something the Builder fixes it and tests again under Playtesting, which is normal and says nothing about safety. The finished card shows the activity as a still picture: a tap on it, or its Play full screen button, plays it full screen; Open in Studio (on a narrow chat its button reads just Studio) opens it in Studio (Phone, Tablet, Sideways and Laptop views). Never tell the teacher to tap to play inside the card or to "open it big".',
    // (docs/decisions.md "Studio builds in the Oomba chat; one version for a first build (3 Dec 2026)")
    'A build the teacher starts in the Builder\'s own steps (Make an activity, then Open the Builder) starts a new conversation here, with their first message and its build card, like a build started in this chat. A first build is Version 1 however many times the Builder saves while it works; each later change adds one version.',
    here ? `Studio: the teacher has their activity "${await titleOf(u, here.title)}" (id ${here.gameId}, version ${here.version}) open in Studio, its big preview beside this chat. A message that asks to change this activity (its rules, look, questions, levels, sounds, a fix) goes to changeGame, which sends it to this activity's Builder exactly as written: never startBuild for it, and never rewrite it. To assign it, call assign with kind "game" and its id (the Assign card asks who and when). Its done card has Open in Hub (hand it out in a class\'s Hub, or host it live where it can be live).` : '',
    list.length ? `Activities made in this chat (newest first): ${(await Promise.all(
      list.map(async x => `"${await titleOf(u, x.title)}" (id ${x.gameId}, version ${x.version})`)
    )).join('; ')}. A message that asks to change one of them goes to changeGame; to assign one, call assign with kind "game" and its id.` : '',
    'Any other activity the teacher built in the Builder can be changed from this page too: call changeGame with its title words; the app finds it and the teacher confirms on a card.',
    list.length || here ? (running.length ? `Building right now: ${(await Promise.all(running.map(async x => `version ${x.n} of "${await titleOf(u, x.title)}"`))).join('; ')}. Nothing else is building.` : 'Building right now: nothing. Every build in this chat is over (a build the safety check stopped made nothing); never say one is still building.') : '',
    hidden ? 'Live play: activities made in the Builder cannot be played live yet. Never offer to make one live or to host it live, and never say one is being made live. When the teacher asks for it, call changeGame with live: true (the app answers that it is not available yet and sends nothing to the Builder); for the whole class playing together, suggest Oomba Live: Brain Board with questions on the same topic (doAction hostLive when they ask for it).' : '',
  ].filter(x => x !== null).join('\n');
}
