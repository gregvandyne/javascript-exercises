// Manipulatives and Figures AI in the Oomba chat (docs/decisions.md "Manipulatives and Figures AI in the chat (29 Nov)"),
// in the pattern of the Builder in the chat (services/companion-build.js): a board, a worksheet or a test is drafted by
// the tool's own drafter, in a background job, with the tool's own checks. Making things by hand stays free for every
// teacher; drafting with AI is the Teacher plan's (manipulatives.js / figures.js canDraft) and lives only here now.
//
//   1. ASK. makeBoard / makeWorksheet (the AI decides it is one): a card with only what the request left out (a board:
//      the tool, the grade, the topic, how many practice tasks; Figures: worksheet or test, the grade, the topic, how many
//      questions, the units when the topic measures something). The tool page's AI button starts the same card without
//      the AI (POST /api/companion/tools/start). Nothing is made.
//   2. PLAN. What students will do, from the choices only; the teacher's own words in a box they may edit; Make it and
//      Change.
//   3. MAKING. Make it queues a job of its own kind ('board-draft', 'sheet-draft': services/oomba-jobs.js). The chat is
//      never blocked; the card follows the job's real steps (checked for safety, drafting, checking every item, saving),
//      its time so far and the estimate from real timed drafts (GET /api/companion/tools/job/:id).
//   4. DONE. The board or the sheet, read back (GET /api/companion/tools/item/:kind/:id), Open, Assign, Change and Undo.
//      Oomba's words say only what was checked: answer keys worked out by the app, questions replaced, the safety checks.
//   5. CHANGE, from any page (changeItem, or Change on a done card): one of the teacher's own boards, worksheets or tests,
//      found by its title (a pick card when several fit), a plan card with the change, then a job that makes a NEW
//      VERSION of the same item (never a second item), with Undo.
// The checks are the tools' own: a board through sanitizeDraft (manip-practice.js buildPractice) and cleanState; a
// worksheet or test through repairDraft / repairTestDraft (OF.check, OF.solve keys, options, word rules; a bad question
// replaced by its kind's generator and logged); units applied by the app (figures-chat.js applyPlan). The request and the
// drafter's words are screened like a Builder message (builder/screen.js: the word rules and the classifier). Names: the
// chat's scrubber already took students' names out of the teacher's words, and they are scrubbed again here; item titles
// go to the AI through the whole-name rule (titleText: class and school names kept whole). Boards' sticky notes, pen
// marks and typed answers never go (manip-chat.js boardContext).
import { uid, now, audit, qa } from '../db.js';
import { config } from '../config.js';
import * as J from './oomba-jobs.js';
import * as C from './oomba-chat.js';
import { companionFor } from './companion-settings.js';
import { tFor } from '../i18n/index.js';
import * as M from './manipulatives.js';
import * as MC from './manip-chat.js';
import * as D from './manip-drafts.js';
import * as MT from './manip-tasks.js';
import * as F from './figures.js';
import * as FC from './figures-chat.js';
import * as S from './schools.js';
import * as GF from './game-folders.js';
import * as AC from './companion-actions/index.js';
import { fold, fitsWords } from './companion-actions/shared.js';
import * as aiBudget from './ai-budget.js';
import { screenInput } from '../builder/screen.js';
import { studentNames, scrub, wholeNames } from '../builder/lesson.js';
import { TOOLS as MANIP_TOOLS, toolOf } from '../../public/js/manip-data.js';
import { gradeIn, topicIn } from './companion-build.js';
import { log } from './log.js';
import { filterAsync } from '../db/each.js';

const SURFACE = 'companion', KEY = 'main';
const parse = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const clip = (s, n) => C.clip(s, n);
/** Test hooks: screen(text) replaces builder/screen.js screenInput (for the request and for the drafter's words). */
export const hooks = { screen: null };

export const KINDS = Object.freeze(['board', 'sheet']);
export const JOB = Object.freeze({ board: 'board-draft', sheet: 'sheet-draft' });
const kindOfJob = k => (k === JOB.board ? 'board' : k === JOB.sheet ? 'sheet' : null);
/** May this teacher draft this kind in the chat? The companion (Teacher plan staff), the tool's own AI drafting rule
 *  (canDraft: the tool on and the plan) and COMPANION_TOOLS on. */
export const on = async (u, kind) => !!u && !u.banned && config.companionTools !== false && (await companionFor(u)) && (kind === 'board' ? await M.canDraft(u) : kind === 'sheet' ? await F.canDraft(u) : false);
const chatRow = async u => (await qa.get('SELECT * FROM oomba_chats WHERE owner_id=? AND surface=? AND ctx_key=?', u.id, SURFACE, KEY)) || null;
const busyChat = async row => !!(await qa.get("SELECT 1 FROM oomba_turns WHERE chat_id=? AND status IN ('queued','running','interrupted')", row.id));
const words = async (u, s, names) => {
  if (names === undefined)
    names = await studentNames(u);

  return scrub(String(s || ''), names).text;
};
/** A title of the teacher's own board or worksheet as the AI may read it: only a student's whole name is taken out
 *  (class and school names are kept whole: builder/lesson.js keep), as companion.js titleText. */
export const titleText = async (u, s, names) => {
  if (names === undefined)
    names = await studentNames(u);

  return scrub(String(s || ''), wholeNames(names), { contacts: false }).text;
};

// ---------------------------------------------------------------- the choices
export const QUESTIONS = Object.freeze({ board: ['tool', 'grade', 'topic', 'count'], sheet: ['purpose', 'grade', 'topic', 'count', 'units'] });
export const COUNTS = Object.freeze({ board: [3, 4, 6, 8], sheet: [4, 6, 8, 10, 12] });
export const GRADES = Object.freeze({ board: ['K', '1', '2', '3', '4', '5', '6', '7', '8'], sheet: ['K', ...Array.from({ length: 12 }, (_, i) => String(i + 1))] });
export const UNITS = Object.freeze(['none', 'cm', 'm', 'in', 'ft']);
const ALL_UNITS = ['none', ...FC.UNITS];
export const BOARD_TOOLS = MANIP_TOOLS.map(x => x.slug);
const MAX = { board: 12, sheet: F.LIMITS.draftMax };
// The tool a request names (English; the AI's own tool field fills in other languages). Most specific first.
const TOOL_WORDS = [
  [/place[- ]value dis[ck]s?/, 'place-value-disks'], [/rekenreks?|bead racks?/, 'rekenreks'], [/two[- ]colou?r counters?|counters?/, 'two-color-counters'],
  [/linking cubes?|unifix/, 'linking-cubes'], [/colou?r tiles?/, 'color-tiles'], [/hundreds? (?:board|chart)/, 'hundred-board'],
  [/base[- ]ten|place[- ]value/, 'base-ten-blocks'], [/number rods?|cuisenaire/, 'number-rods'], [/fraction circles?/, 'fraction-circles'],
  [/fraction (?:tiles?|bars?|strips?)/, 'fraction-tiles'], [/number lines?/, 'number-lines'], [/bar models?|tape diagrams?/, 'bar-models'],
  [/\bmoney\b|\bcoins?\b|\bcents?\b|\bdollars?\b/, 'money'], [/algebra tiles?/, 'algebra-tiles'], [/coordinate|\bxy\b/, 'xy-coordinate-board'],
  [/geoboards?/, 'geoboard'], [/pattern blocks?/, 'pattern-blocks'], [/\bclocks?\b|tell(?:ing)? (?:the )?time/, 'clock'],
];
const UNIT_WORDS = [[/\bno units?\b|\bwithout units?\b/, 'none'], [/\bmillimet(?:er|re)s?\b|\bmm\b/, 'mm'], [/\bcentimet(?:er|re)s?\b|\bcm\b/, 'cm'], [/\bkilomet(?:er|re)s?\b|\bkm\b/, 'km'],
  [/\bmet(?:er|re)s?\b/, 'm'], [/\binch(?:es)?\b/, 'in'], [/\bfeet\b|\bfoot\b|\bft\b/, 'ft'], [/\byards?\b|\byd\b/, 'yd'], [/\bmiles?\b/, 'mi']];
/** Does a worksheet's topic measure something (so it asks for units)? */
const MEASURE = /area|perimeter|length|volume|distance|measur|rectangle|triangle|circle|square|prism|cylinder|cone|sphere|ruler|surface|pythag|polygon|shape/i;
// What is left of a request once its grade, count, kind and the words around them are out ("grade 4 area of rectangles,
// 8 questions" -> "area of rectangles"), when no "about ..." / "on ..." names the topic. English only.
const EDGE = new Set(['a', 'an', 'the', 'me', 'my', 'our', 'for', 'with', 'and', 'in', 'of', 'on', 'about', 'some', 'new', 'please', 'something', 'to', 'that', 'can', 'you', 'i', 'need', 'want', 'us', 'class', 'students', 'kids', 'practice', 'printable', 'quick', 'short']);
export function restTopic(text) {
  let s = ` ${String(text || '')} `.replace(/[\u2013\u2014]/g, '-').replace(/\[student(?: \d+)?\]/gi, ' ');
  s = s.replace(/\b(?:grade|gr\.?)\s*(?:k|\d{1,2})\b|\b\d{1,2}(?:st|nd|rd|th)[ -]grade(?:rs)?\b|\bkindergarten\b/gi, ' ')
    .replace(/\b\d{1,2}[- ]?(?:practice )?(?:questions?|problems?|items?|tasks?|exercises?)\b/gi, ' ')
    .replace(/\b(?:worksheets?|tests?|quiz(?:zes)?|assessments?|boards?|manipulatives?|figures|with (?:the )?ai)\b/gi, ' ')
    .replace(/\b(?:please|can you|could you|make|create|draft|build|write|give me|i need|prepare|set up)\b/gi, ' ')
    .replace(/\b(?:in|using) (?:centimet(?:er|re)s|met(?:er|re)s|inches|feet|cm|m|in|ft)\b/gi, ' ')
    .replace(/[^\p{L}\p{N}' -]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const w = s.split(' ').filter(Boolean);
  while (w.length && EDGE.has(w[0].toLowerCase())) w.shift();
  while (w.length && EDGE.has(w.at(-1).toLowerCase())) w.pop();
  const out = w.join(' ');
  return out.length >= 3 && out.length <= 80 && /\p{L}{3}/u.test(out) ? out : '';
}
/** What the teacher's words already answered (English words; the AI's own fields fill in other languages). */
export function answered(kind, text) {
  const s = ` ${String(text || '').toLowerCase()} `, out = {};
  const g = gradeIn(text); if (g) out.grade = g;
  const m = /\b(\d{1,2})[- ]?(?:practice )?(?:questions?|problems?|items?|tasks?|exercises?)\b/.exec(s);
  if (m && +m[1] >= 1) out.count = Math.min(MAX[kind], +m[1]);
  const tp = topicIn(text) || restTopic(text); if (tp && tp.length >= 3) out.topic = tp;
  if (kind === 'board') { const tw = TOOL_WORDS.find(([re]) => re.test(s)); if (tw) out.tool = tw[1]; }
  else {
    if (/\b(?:test|quiz|assessment|exam)\b/.test(s)) out.purpose = 'test'; else if (/\bworksheets?\b/.test(s)) out.purpose = 'worksheet';
    const uw = UNIT_WORDS.find(([re]) => re.test(s)); if (uw) out.units = uw[1];
  }
  return out;
}
const gradeOf = (kind, g) => { const v = String(g ?? '').trim().toUpperCase().replace(/^GRADE\s*/, ''); const x = v === '0' ? 'K' : /^\d{1,2}$/.test(v) ? String(+v) : v; return GRADES[kind].includes(x) ? x : ''; };
const countOf = (kind, n) => { const v = Math.floor(Number(n)); return Number.isFinite(v) && v >= 1 ? Math.min(MAX[kind], v) : null; };
const topicOk = async (u, s) => { const v = clip(await words(u, s), 80).replace(/\s+/g, ' ').trim(); return v.length >= 2 && !M.textProblem(v) ? v : ''; };
const toolName = slug => (toolOf(slug) || {}).name || slug;

// ---------------------------------------------------------------- the ask and plan cards
/**
 * makeBoard / makeWorksheet, when this teacher may draft in the chat: an ask card (only what is missing) or, with
 * nothing missing, the plan card. Nothing is made. -> a runTool result; sets ctx.out.make and ctx.out.buildReply.
 */
export async function startTool(kind, i, ctx) {
  const u = ctx.user, t = tFor(ctx.lang);
  if (!(await on(u, kind))) return { result: { error: 'Drafting this with AI is not available for this account. Nothing was made.' }, step: { k: 'briefNo' } };
  if (ctx.out.make) return { result: { error: 'One card per answer: say the next one comes after this one. Nothing was made.' }, step: { k: 'briefNo' } };
  const said = clip(String(ctx.text || ''), 1000).trim();
  if (said.length < 3) return { result: { error: 'Ask the teacher in one short question what it should practice. Nothing was made.' }, step: { k: 'briefNo' } };
  const card = await askCard(u, kind, { ...i, words: said }, ctx.lang || 'en');
  ctx.out.make = card;
  ctx.out.buildReply = t(card.state === 'plan' ? 'js.companion-tools.reply.plan' : 'js.companion-tools.reply.ask');
  return { result: { askedFirst: card.state === 'ask', made: false, questions: card.asked, note: 'Nothing is made yet: the card asks the teacher what is missing, then shows a plan; only their Make it tap makes it, in the background. The app says so in its own words.' }, step: { k: 'brief', q: kind === 'board' ? 'manipulatives' : 'figures' } };
}
/** The card from what is known: i { tool, grade, topic, count, purpose, units, title, words }. */
export async function askCard(u, kind, i, lang = 'en') {
  const names = await studentNames(u), w = clip(await words(u, i.words || '', names), 1000).trim();
  const said = answered(kind, w);
  const pick = kind === 'board'
    ? { tool: said.tool || (BOARD_TOOLS.includes(i.tool) ? i.tool : null), grade: said.grade || gradeOf(kind, i.grade) || null, topic: (await topicOk(u, said.topic || i.topic)) || null, count: said.count || countOf(kind, i.count) }
    : { purpose: said.purpose || (['worksheet', 'test'].includes(i.purpose) ? i.purpose : null), grade: said.grade || gradeOf(kind, i.grade) || null, topic: (await topicOk(u, said.topic || i.topic)) || null, count: said.count || countOf(kind, i.count), units: said.units || (ALL_UNITS.includes(i.units) ? i.units : null) };
  // Units only for a topic that measures something (known now), else none.
  if (kind === 'sheet' && !pick.units && pick.topic && !MEASURE.test(`${pick.topic} ${w}`)) pick.units = 'none';
  const card = { id: uid(10), kind, state: 'ask', lang, mode: 'new', words: w, title: clip(await titleText(u, i.title || '', names), 80).trim(), pick, asked: QUESTIONS[kind].filter(k => pick[k] === null || pick[k] === undefined || pick[k] === '') };
  return card.asked.length ? card : { ...card, ...planOf(card) };
}
const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
/** The plan card's own fields: a title and what students will do, from the choices only. */
function planOf(card) {
  const t = tFor(card.lang), p = card.pick, L = (k, v) => t(`js.companion-tools.${k}`, v);
  const g = p.grade ? (p.grade === 'K' ? L('gradeK') : L('grade', { g: p.grade })) : '';
  if (card.kind === 'board') {
    const does = [L('does.board.tool', { tool: toolName(p.tool) }), L('does.board.topic', { topic: p.topic }), L('does.board.tasks', { count: p.count }), L('does.board.keys'), L('does.board.steps')];
    return { state: 'plan', asked: [], title: card.title || clip(cap(p.topic), 80), sub: [L('kind.board'), toolName(p.tool), g].filter(Boolean).join(' · '), does };
  }
  const test = p.purpose === 'test';
  const does = [L(test ? 'does.sheet.test' : 'does.sheet.sheet', { count: p.count, topic: p.topic }), L('does.sheet.figures'), L('does.sheet.keys'), ...(p.units && p.units !== 'none' ? [L('does.sheet.units', { units: p.units })] : []), L('does.sheet.after')];
  return { state: 'plan', asked: [], title: card.title || clip(cap(p.topic), 80), sub: [L(test ? 'kind.test' : 'kind.sheet'), g].filter(Boolean).join(' · '), does };
}

/**
 * A tool page's AI button (the board's Draft with AI, Figures' "Describe what you need"): the teacher's request in the
 * chat and its ask (or plan) card, without the AI. words: what they typed (scrubbed of names here), or none: the tool's
 * own line ("Draft a Clock board with AI"). -> the conversation | { ok: false, code }
 */
export async function startFromPage(
  u,
  { kind, tool = '', words: typed = '', purpose = '', grade = '', lang = 'en', t = tFor(lang) } = {}
) {
  if (!KINDS.includes(kind) || !(await on(u, kind))) return { ok: false, code: 'notFound' };
  const said0 = clip(await words(u, typed), 1000).replace(/\s+/g, ' ').trim();
  if (said0 && M.textProblem(said0)) return { ok: false, code: 'words' };
  const tl = kind === 'board' ? toolOf(String(tool || '')) : null;
  const said = said0 || (kind === 'board' ? (tl ? t('js.companion-tools.start.boardTool', { tool: tl.name }) : t('js.companion-tools.start.board')) : t(purpose === 'test' ? 'js.companion-tools.start.test' : 'js.companion-tools.start.sheet'));
  if (!(await chatRow(u))) { try { await qa.run("INSERT INTO oomba_chats(id, owner_id, surface, ctx_key, turns, updated_at) VALUES (?,?,?,?,'[]',?)", uid(14), u.id, SURFACE, KEY, now()); } catch { /* made meanwhile */ } }
  const card = await askCard(u, kind, { tool: tl ? tl.slug : null, grade, purpose: purpose || (said0 ? null : kind === 'sheet' ? 'worksheet' : null), words: said0 }, lang);
  return await C.addTurn(u, SURFACE, KEY, {
    me: { text: said, meta: { page: { type: kind === 'board' ? 'manip' : 'figures' }, lang } },
    text: t(card.state === 'plan' ? 'js.companion-tools.reply.plan' : 'js.companion-tools.reply.ask'),
    apply: async () => { await audit(u.id, `companion.${kind}.start`, '', { from: 'page' }); return { note: { make: card } }; },
  });
}

// ---------------------------------------------------------------- the teacher's own items, found by name
/** The teacher's own boards (My boards and saved templates) or worksheets and tests: [{ id, title, tool?, purpose? }]. */
export async function itemsOf(u, kind) {
  if (kind === 'board') {
    if (!(await M.canHost(u))) return [];
    const seen = new Set(), out = [];
    for (const b of [...(await M.listRecent(u)), ...(await M.listBoards(u, { all: true }))]) if (b && !seen.has(b.id)) { seen.add(b.id); out.push({ id: b.id, title: b.title || toolName(b.tool), tool: b.tool, at: b.updated_at || b.created_at || 0 }); }
    return out.sort((a, b) => b.at - a.at);
  }
  if (!(await F.canMake(u))) return [];
  return (await F.listWorksheets(u)).map(w => ({ id: w.id, title: w.title, purpose: w.purpose, at: w.updated_at || 0 }));
}
/** The items made or changed in this chat, newest first: [{ kind, id }]. */
export async function chatItems(u, row) {
  if (row === undefined)
    row = await chatRow(u);

  const seen = new Set(), out = [];
  for (const x of [...parse(row && row.turns, [])].reverse()) for (const j of (x.note && x.note.jobs) || []) {
    const k = kindOfJob(j.kind); if (!k || !j.item || !j.item.id || j.item.undone || seen.has(j.item.id)) continue;
    seen.add(j.item.id); out.push({ kind: k, id: j.item.id });
  }
  return out;
}
/** Which of the teacher's items the words name: { it } | { several: [...] } | { none: [...] }. */
export async function findItem(u, kind, ref, { here = '', recent = [] } = {}) {
  const all = await itemsOf(u, kind), r = String(ref || '').trim();
  if (!all.length) return { none: [] };
  if (!r || /^(last|it|this|that|the last one|newest)$/i.test(r)) {
    const h = here && all.find(x => x.id === here); if (h) return { it: h };
    const m = recent.map(x => all.find(y => y.id === x.id)).find(Boolean); if (m) return { it: m };
    return all.length === 1 ? { it: all[0] } : { several: all.slice(0, 6) };
  }
  let hit = all.filter(x => x.id === r);
  if (!hit.length) hit = all.filter(x => fold(x.title) === fold(r));
  if (!hit.length) hit = all.filter(x => fold(x.title).includes(fold(r)) || (fold(x.title).length >= 4 && fold(r).includes(fold(x.title))));
  if (!hit.length) hit = all.filter(x => fitsWords(x.title, r));
  if (hit.length > 1 && here && hit.some(x => x.id === here)) return { it: hit.find(x => x.id === here) };
  if (hit.length === 1) return { it: hit[0] };
  return hit.length ? { several: hit.slice(0, 6) } : { none: all.slice(0, 12) };
}
/** The version an item is at (0: never made or changed in the chat). */
export const versionOf = async (kind, id) => ((await qa.get('SELECT MAX(n) n FROM chat_item_versions WHERE kind=? AND item_id=?', kind, id)) || {}).n || 0;
/** A change card for one item: the plan card in change mode. */
async function changeCard(u, kind, it, said, lang) {
  const t = tFor(lang), L = (k, v) => t(`js.companion-tools.${k}`, v), names = await studentNames(u);
  const title = clip(await titleText(u, it.title, names), 80);
  const v = await versionOf(kind, it.id), next = (v || 1) + 1;
  return {
    id: uid(10), kind, state: 'plan', mode: 'change', lang, itemId: it.id, title, words: clip(await words(u, said, names), 1000).trim(),
    sub: [L(kind === 'board' ? 'kind.board' : it.purpose === 'test' ? 'kind.test' : 'kind.sheet'), kind === 'board' ? toolName(it.tool) : ''].filter(Boolean).join(' · '),
    pick: kind === 'board' ? { tool: it.tool } : { purpose: it.purpose === 'test' ? 'test' : 'worksheet' },
    does: [L('does.change.what', { title }), L('does.change.keep'), L('does.change.version', { n: next, prev: next - 1 })],
  };
}
/**
 * changeItem: one of the teacher's own boards, worksheets or tests, changed from any page. The teacher's words go to the
 * drafter as they are (after the chat's scrubber). Several fit: a pick card; one: the plan card with the change. Nothing
 * changes until Make it.
 */
export async function changeTool(i, ctx) {
  const u = ctx.user, t = tFor(ctx.lang);
  const kind = i.kind === 'board' ? 'board' : 'sheet';
  if (!(await on(u, kind))) return { result: { error: 'Changing this with AI is not available for this account. Nothing was changed.' }, step: { k: 'briefNo' } };
  if (ctx.out.make) return { result: { error: 'One card per answer. Nothing was changed.' }, step: { k: 'briefNo' } };
  const said = clip(String(ctx.text || ''), 1000).trim();
  if (said.length < 3) return { result: { error: 'Ask what to change. Nothing was changed.' }, step: { k: 'briefNo' } };
  const here = kind === 'board' ? (ctx.page && ctx.page.boardId) || '' : (ctx.page && ctx.page.sheetId) || '';
  const f = await findItem(u, kind, i.item, { here, recent: (await chatItems(u)).filter(x => x.kind === kind) });
  const names = await studentNames(u);
  if (f.none) return { result: { error: `None of the teacher's ${kind === 'board' ? 'boards' : 'worksheets or tests'} has that name.${f.none.length ? ` Theirs: ${(await Promise.all(f.none.map(async x => `"${clip(await titleText(u, x.title, names), 60)}"`))).join(', ')}.` : ' They have none yet: offer to make one.'} Nothing was changed.` }, step: { k: 'briefNo' } };
  if (f.several) {
    ctx.out.make = { id: uid(10), kind, state: 'itemPick', lang: ctx.lang || 'en', words: clip(await words(u, said, names), 1000).trim(), items: await Promise.all(f.several.map(async x => ({
      id: x.id,
      title: clip(await titleText(u, x.title, names), 80),
      sub: kind === 'board' ? toolName(x.tool) : x.purpose === 'test' ? t('js.companion-tools.kind.test') : t('js.companion-tools.kind.sheet')
    }))) };
    ctx.out.buildReply = t('js.companion-tools.reply.which');
    return { result: { askedWhich: true, changed: false, fits: await Promise.all(f.several.map(async x => clip(await titleText(u, x.title, names), 60))), note: 'Several fit: the teacher picks one on the card. Nothing is changed yet.' }, step: { k: 'which' } };
  }
  ctx.out.make = await changeCard(u, kind, f.it, said, ctx.lang || 'en');
  ctx.out.buildReply = t('js.companion-tools.reply.change', { title: ctx.out.make.title });
  return { result: { planShown: true, changed: false, item: ctx.out.make.title, note: 'Nothing is changed yet: the card shows the change and the teacher taps Make it. A new version is made then, with Undo.' }, step: { k: 'brief', q: kind === 'board' ? 'manipulatives' : 'figures' } };
}

// ---------------------------------------------------------------- taps
async function turnOf(u, turnId) {
  const row = await chatRow(u); if (!row) return null;
  const turn = parse(row.turns, []).find(x => x.id === String(turnId || '') && x.role === 'oomba' && x.note);
  return turn ? { row, turn } : null;
}
const markCard = (turn, card) => ({ id: turn.id, fields: { note: { ...turn.note, make: card } } });
/**
 * A tap on a card: mkPlan (value: the picks as JSON), mkRedo (Change on the plan card), mkGo (value: the teacher's
 * words: Make it), mkItem (value: an item id on a pick card), mkAssign (value: a done job's id), mkClass (value: a
 * class id), mkUndo (value: a done job's id). -> the conversation | { ok: false, code }
 */
export async function act(u, turnId, a, value = '', lang = '') {
  if (!(await companionFor(u))) return { ok: false, code: 'notFound' };
  const got = await turnOf(u, turnId); if (!got) return { ok: false, code: 'notFound' };
  const { row, turn } = got, card = turn.note.make;
  if (await busyChat(row)) return { ok: false, code: 'chatBusy' };
  if (a === 'mkAssign') return await assignStart(u, row, turn, String(value || ''), lang || u.lang || 'en');
  if (a === 'mkUndo') return await undoJob(u, turn, String(value || ''), lang || u.lang || 'en');
  if (!card) return { ok: false, code: 'notFound' };
  const t = tFor(card.lang || 'en');
  if (a === 'mkClass') return await classPicked(u, turn, card, String(value || ''));
  if (!(await on(u, card.kind))) return { ok: false, code: 'off' };
  if (a === 'mkPlan') {
    if (card.state !== 'ask') return { ok: false, code: 'notFound' };
    const v = parse(String(value || ''), {}) || {};
    const pick = { ...card.pick };
    for (const k of card.asked) {
      const x = k === 'tool' ? (BOARD_TOOLS.includes(v.tool) ? v.tool : null) : k === 'grade' ? gradeOf(card.kind, v.grade) || null : k === 'topic' ? (await topicOk(u, v.topic)) || null
        : k === 'count' ? countOf(card.kind, v.count) : k === 'purpose' ? (['worksheet', 'test'].includes(v.purpose) ? v.purpose : null) : k === 'units' ? (ALL_UNITS.includes(v.units) ? v.units : null) : null;
      if (!x) return { ok: false, code: 'needPick' };
      pick[k] = x;
    }
    const next = { ...card, id: uid(10), pick, ...planOf({ ...card, pick }) };
    return await C.addTurn(u, SURFACE, KEY, { mark: markCard(turn, { ...card, state: 'answered', pick }), text: t('js.companion-tools.reply.plan'), apply: () => ({ note: { make: next } }) });
  }
  if (a === 'mkRedo') {
    if (card.state !== 'plan' || card.mode !== 'new') return { ok: false, code: 'notFound' };
    const again = { ...card, id: uid(10), state: 'ask', asked: [...QUESTIONS[card.kind]] };
    return await C.addTurn(u, SURFACE, KEY, { mark: markCard(turn, { ...card, state: 'redone' }), text: t('js.companion-tools.reply.ask'), apply: () => ({ note: { make: again } }) });
  }
  if (a === 'mkItem') {
    if (card.state !== 'itemPick' || !(card.items || []).some(x => x.id === value)) return { ok: false, code: 'notFound' };
    const it = (await itemsOf(u, card.kind)).find(x => x.id === value); if (!it) return { ok: false, code: 'notFound' };
    const next = await changeCard(u, card.kind, it, card.words, card.lang || 'en');
    return await C.addTurn(u, SURFACE, KEY, { mark: markCard(turn, { ...card, state: 'picked', picked: value }), text: t('js.companion-tools.reply.change', { title: next.title }), apply: () => ({ note: { make: next } }) });
  }
  if (a === 'mkGo') return await makeGo(u, row, turn, card, String(value || ''), t);
  return { ok: false, code: 'notFound' };
}
/** Make it: one tap, one job (a new item, or a new version of the item a change card names). */
async function makeGo(u, row, turn, card, told, t) {
  if (card.state !== 'plan') return { ok: false, code: 'notFound' };
  if ((await J.liveCount(u.id)) >= J.LIMITS.QUEUE_MAX) return { ok: false, code: 'cap' };
  const w = clip(await words(u, String(told || card.words).replace(/\r\n/g, '\n')), 1000).trim() || card.words;
  if (card.mode === 'change' && !(await itemsOf(u, card.kind)).some(x => x.id === card.itemId)) return { ok: false, code: 'gone' };
  const id = uid(14), title = card.title || t(card.kind === 'board' ? 'js.companion-tools.kind.board' : 'js.companion-tools.kind.sheet');
  const base = card.mode === 'change' ? (await versionOf(card.kind, card.itemId)) || 1 : 0;
  const input = { kind: card.kind, mode: card.mode, itemId: card.itemId || null, words: w, lang: card.lang || 'en', base, ...card.pick };
  const spec = { ...J.cardOf(id, JOB[card.kind], title), input };
  const shown = { ...J.cardOf(id, JOB[card.kind], title), mk: { kind: card.kind, mode: card.mode, itemId: card.itemId || null, base, tool: card.pick.tool || null, purpose: card.pick.purpose || null } };
  return await C.addTurn(u, SURFACE, KEY, {
    mark: markCard(turn, { ...card, state: 'made', told: w }),
    text: t(card.mode === 'change' ? 'js.companion-tools.reply.changing' : 'js.companion-tools.reply.making', { n: base + 1 }),
    apply: async () => { await J.enqueue(u.id, row.id, null, [spec]); await audit(u.id, `companion.${card.kind}.${card.mode === 'change' ? 'change' : 'make'}`, card.itemId || '', {}); return { note: { jobs: [shown] } }; },
  });
}

// ---------------------------------------------------------------- the jobs
const steps = new Map();   // job id -> the step running now (this process)
export const STEPS = Object.freeze(['safe', 'draft', 'check', 'save']);
const setStep = (id, k) => steps.set(id, k);
/** Screen words like a Builder message (the word rules, then the classifier while the AI budget allows). */
async function screen(text, t) {
  const s = String(text || '').trim(); if (!s) return { ok: true };
  try { return hooks.screen ? await hooks.screen(s) : await screenInput(s, { model: !!config.anthropicKey && (await aiBudget.ok()), t }); } catch { return { ok: true, by: 'rules' }; }
}
const refusedCard = (r, out = false) => ({ ok: false, why: out ? 'refusedOut' : 'refused', message: clip(`${r.message || ''} ${r.suggestion || ''}`.trim(), 400) });
const FAIL_CODES = { names: 'names', words: 'words', personal: 'words', brief: 'brief', teacherPlan: 'notAllowed', notFound: 'gone', badTool: 'gone', resting: 'ai', ai: 'ai', empty: 'empty' };
/** The brief the drafter gets: the teacher's words, and the plan's choices as plain facts. */
function briefOf(input) {
  const facts = input.mode === 'change' ? [] : [
    input.topic ? `Topic: ${input.topic}.` : '', input.grade ? `Grade: ${input.grade}.` : '',
    input.count ? (input.kind === 'board' ? `Make ${input.count} practice items.` : `${input.count} questions.`) : '',
  ].filter(Boolean);
  return clip([input.words, ...facts].join('\n'), 1000);
}
J.defineKind(JOB.board, {
  async run(user, input, row) {
    if (!(await on(user, 'board'))) return { failed: 'notAllowed' };
    const b = await aiBudget.status(); if (!b.ok) return { failed: b.reason === 'daily' ? 'budgetDay' : 'budgetMonth' };
    const lang = input.lang || 'en', t = tFor(lang);
    setStep(row.id, 'safe');
    const s1 = await screen(input.words, t); if (!s1.ok) return { apply: () => doneCard(refusedCard(s1), lang) };
    let cur = null;
    if (input.mode === 'change') { cur = await M.ownBoard(user, input.itemId); if (!cur) return { failed: 'gone' }; }
    const tool = cur ? cur.tool : input.tool;
    const req = await M.draftRequest(user, { tool, brief: briefOf(input), grade: input.grade || '' });
    if (!req.ok) return { failed: FAIL_CODES[req.code] || 'error' };
    // The board now, as the AI may see it (manip-chat.js boardContext: never sticky notes, pen marks or typed answers).
    let current = '';
    if (cur) { const st = M.cleanState(cur.state, null, tool); const names = await studentNames(user); const ctx = MC.boardContext(tool, st.ok ? parse(st.state, {}) : {}); ctx.steps = await Promise.all(ctx.steps.map(async x => await words(user, x, names))); current = JSON.stringify({ title: await titleText(user, cur.title, names), ...ctx }); }
    setStep(row.id, 'draft');
    const res = await M.runDraft(user, { ...req, current }, { draft: row.id });
    if (!res.ok) return { failed: FAIL_CODES[res.code] || 'error' };
    if (!res.ai) return { failed: 'ai' };
    setStep(row.id, 'check');
    const d = res.draft;
    if (!d.n) return { failed: 'empty' };
    const state = { ...d.board, __steps: (d.steps || []).map((text, i) => ({ id: `c${row.id.slice(0, 6)}${i}`, text })) };
    const c = M.cleanState(state, null, tool); if (!c.ok) return { failed: 'empty' };
    const back = MC.readBack(tool, { title: d.title, state: c.state });
    const s2 = await screen([d.title, ...(d.steps || []), ...back.items.map(x => x.label || '')].filter(Boolean).join('\n'), t);
    if (!s2.ok) return { apply: () => doneCard(refusedCard(s2, true), lang) };
    setStep(row.id, 'save');
    const keyed = back.items.filter(x => x.answerKey).length;
    return { apply: async () => await saveBoard(user, { ...input, jobId: row.id }, { tool, title: d.title, state: c.state, n: d.n, dropped: Math.max(0, (d.asked || 0) - d.n), keyed, capped: !!d.capped }, lang) };
  },
});
async function saveBoard(u, input, b, lang) {
  let id, undo, title = b.title;
  if (input.mode === 'change') {
    const cur = await M.ownBoard(u, input.itemId); if (!cur) return { ok: false, code: 'gone' };
    await ensureBase(u, 'board', cur.id, cur.title);
    await qa.run('UPDATE manip_boards SET state=?, title=?, updated_at=? WHERE id=? AND owner_id=?', b.state, clip(title || cur.title, 80) || cur.title, now(), cur.id, u.id);
    id = cur.id; undo = { before: cur.state, beforeTitle: cur.title, after: b.state };
  } else {
    const made = await M.addRecent(u, b.tool, title, b.state);
    id = made.id; undo = { made: true, after: b.state };
  }
  const back = await M.ownBoard(u, id);
  if (!back || back.state !== b.state) return { ok: false, code: 'gone' };
  const n = await addVersion(u, 'board', id, back.title, input);
  await audit(u.id, 'companion.board.draft', id, { mode: input.mode, items: b.n, version: n });
  const item = { ok: true, kind: 'board', id, title: back.title, tool: back.tool, toolName: toolName(back.tool), n: b.n, keyed: b.keyed, dropped: b.dropped, capped: b.capped, version: n, mode: input.mode, href: `/manipulatives#board/${encodeURIComponent(id)}` };
  return doneCard(item, lang, { undo: { kind: 'board', id, ...undo } });
}
J.defineKind(JOB.sheet, {
  async run(user, input, row) {
    if (!(await on(user, 'sheet'))) return { failed: 'notAllowed' };
    const b = await aiBudget.status(); if (!b.ok) return { failed: b.reason === 'daily' ? 'budgetDay' : 'budgetMonth' };
    const lang = input.lang || 'en', t = tFor(lang);
    setStep(row.id, 'safe');
    const s1 = await screen(input.words, t); if (!s1.ok) return { apply: () => doneCard(refusedCard(s1), lang) };
    let w = null, current = '';
    if (input.mode === 'change') {
      w = await F.ownWorksheet(user, input.itemId); if (!w) return { failed: 'gone' };
      current = await words(user, F.currentLines(await F.itemsOf(w.id)));
    }
    setStep(row.id, 'draft');
    const purpose = w ? w.purpose : input.purpose === 'test' ? 'test' : 'worksheet';
    const have = w ? (await F.itemsOf(w.id)).length : 0;
    const count = input.mode === 'change' ? (answered('sheet', input.words).count || have || 6) : input.count;
    const r = await F.draftItems(user, { purpose, brief: briefOf(input), grade: w ? w.grade : input.grade, count, lang: w ? w.lang : lang, current });
    if (!r.ok) return { failed: FAIL_CODES[r.code] || 'error' };
    setStep(row.id, 'check');
    const text = [r.title, ...r.items.flatMap(it => [it.question, ...(it.choices || [])])].filter(Boolean).join('\n');
    const s2 = await screen(text, t);
    if (!s2.ok) return { apply: () => doneCard(refusedCard(s2, true), lang) };
    // Where each question the drafter sent ended up: replaced ones by their place on the sheet (repairDraft's notes).
    const replaced = [];
    let at = 0;
    for (const nt of r.notes) { if (nt.action === 'dropped') continue; at++; if (nt.action === 'replaced') replaced.push(at); }
    setStep(row.id, 'save');
    return { apply: async () => await saveSheet(user, { ...input, jobId: row.id }, { purpose, items: r.items, title: r.title, replaced, dropped: r.dropped, fixed: r.fixed }, lang) };
  },
});
async function saveSheet(u, input, s, lang) {
  let w, units = input.units && input.units !== 'none' ? input.units : '';
  if (input.mode === 'change') {
    w = await F.ownWorksheet(u, input.itemId); if (!w) return { ok: false, code: 'gone' };
    await ensureBase(u, 'sheet', w.id, w.title);
    const uw = answered('sheet', input.words).units; units = uw && uw !== 'none' ? uw : '';
  } else {
    const made = await F.createWorksheet(u, { purpose: s.purpose, grade: input.grade || '', lang });
    if (!made.ok) return { ok: false, code: made.code === 'tooMany' ? 'tooMany' : 'gone' };
    w = await F.ownWorksheet(u, made.id);
  }
  const ops = [...(input.mode === 'change' ? (await F.itemsOf(w.id)).map(it => ({ op: 'remove', id: it.id })) : []), ...s.items.map(item => ({ op: 'add', after: 'end', item }))];
  const title = input.mode === 'change' ? '' : s.title || clip(cap(input.topic || ''), 80);
  const a = await FC.applyPlan(u, w, { ops, title, grade: input.mode === 'change' ? '' : input.grade || '', units, repaired: s.replaced.length, dropped: s.dropped });
  const back = await F.ownWorksheet(u, w.id), items = await F.itemsOf(w.id);
  if (!back || !items.length) return { ok: false, code: 'gone' };
  const keyed = items.filter(it => F.answerOf(it, back.of_version)).length;
  const n = await addVersion(u, 'sheet', w.id, back.title, input);
  await audit(u.id, 'companion.sheet.draft', w.id, { mode: input.mode, questions: items.length, replaced: s.replaced.length, version: n });
  const item = { ok: true, kind: 'sheet', id: w.id, title: back.title, purpose: back.purpose, n: items.length, keyed, replaced: s.replaced, dropped: s.dropped, units: a.change && a.change.unitsOn ? units : '', version: n, mode: input.mode, href: `/figures/worksheets/${encodeURIComponent(w.id)}` };
  return doneCard(item, lang, { undo: { kind: 'sheet', id: w.id, made: input.mode !== 'change', plan: a.undo || null } });
}
/** The version rows: a change to an item that has none keeps it as it was as version 1 first. */
async function ensureBase(u, kind, id, title) {
  if (await versionOf(kind, id)) return;
  await qa.run('INSERT INTO chat_item_versions(id, owner_id, kind, item_id, n, job_id, title, created_at) VALUES (?,?,?,?,1,NULL,?,?)', uid(12), u.id, kind, id, clip(title, 120), now());
}
async function addVersion(u, kind, id, title, input) {
  const n = (await versionOf(kind, id)) + 1;
  await qa.run('INSERT INTO chat_item_versions(id, owner_id, kind, item_id, n, job_id, title, created_at) VALUES (?,?,?,?,?,?,?,?)', uid(12), u.id, kind, id, n, input.jobId || null, clip(title, 120), now());
  return n;
}
/** A board or a worksheet deleted elsewhere: its versions go with it. */
export async function forgetItem(kind, id) { await qa.run('DELETE FROM chat_item_versions WHERE kind=? AND item_id=?', kind, String(id || '')); }
function doneCard(item, lang, { undo = null } = {}) {
  const card = { ...item, say: sayOf(item, lang) };
  return { ok: true, result: { id: item.id || null, kind: item.kind || null, version: item.version || 0, ...(undo ? { undo } : {}) }, card: { item: card, ...(item.id ? { result: { id: item.id } } : {}) } };
}
/** Oomba's words on the done card: only what was really checked. */
export function sayOf(c, lang = 'en') {
  const t = tFor(lang), L = (k, v) => t(`js.companion-tools.say.${k}`, v);
  if (c.why === 'refused') return L('refused', { why: c.message || '' }).trim();
  if (c.why === 'refusedOut') return L('refusedOut');
  const parts = [];
  if (c.kind === 'board') {
    parts.push(L(c.mode === 'change' ? 'boardChanged' : 'boardMade', { count: c.n, tool: c.toolName, n: c.version }));
    parts.push(L('boardKeys', { count: c.keyed, total: c.n }));
    if (c.dropped) parts.push(L('boardDropped', { count: c.dropped }));
  } else {
    parts.push(L(c.mode === 'change' ? 'sheetChanged' : c.purpose === 'test' ? 'testMade' : 'sheetMade', { count: c.n, n: c.version }));
    parts.push(L('sheetKeys', { count: c.keyed, total: c.n }));
    if ((c.replaced || []).length) parts.push(L('sheetReplaced', { count: c.replaced.length, list: c.replaced.join(', ') }));
    if (c.units) parts.push(L('sheetUnits', { units: c.units }));
  }
  parts.push(L('safe'));
  parts.push(L('students'));
  return parts.join(' ');
}

// ---------------------------------------------------------------- Undo (a version taken back)
async function undoJob(u, turn, jobId, lang) {
  const t = tFor(lang);
  const j = ((turn.note && turn.note.jobs) || []).find(x => x.id === jobId && kindOfJob(x.kind) && x.state === 'done' && x.item && x.item.ok && !x.item.undone);
  if (!j) return { ok: false, code: 'notFound' };
  const r = await J.get(jobId), res = parse(r && r.result, {}), d = res && res.undo;
  if (!d || r.owner_id !== u.id) return { ok: false, code: 'notFound' };
  // Only what is still as Oomba left it goes back (the teacher may have changed it since, or a newer version came).
  const newest = (await versionOf(d.kind, d.id)) === j.item.version;
  const still = d.kind === 'board' ? await (async () => { const cur = await M.ownBoard(u, d.id); return !!cur && cur.state === d.after; })() : !!(await F.ownWorksheet(u, d.id));
  if (!newest || !still) return await C.addTurn(u, SURFACE, KEY, { text: t('js.companion-tools.reply.undoKept'), apply: () => ({}) });
  const jobs = turn.note.jobs.map(x => (x.id === jobId ? { ...x, item: { ...x.item, undone: true } } : x));
  return await C.addTurn(u, SURFACE, KEY, {
    mark: { id: turn.id, fields: { note: { ...turn.note, jobs } } },
    text: t(d.made ? 'js.companion-tools.reply.undoneNew' : 'js.companion-tools.reply.undone', { n: Math.max(1, j.item.version - 1) }),
    apply: async () => {
      if (d.kind === 'board') {
        if (d.made) await M.deleteBoard(u, d.id);
        else await qa.run('UPDATE manip_boards SET state=?, title=?, updated_at=? WHERE id=? AND owner_id=?', d.before, d.beforeTitle, now(), d.id, u.id);
      } else {
        const w = await F.ownWorksheet(u, d.id);
        const x = d.plan ? await FC.undoPlan(u, w, d.plan) : { ok: true, skipped: 0 };
        if (!x.ok || x.skipped) return { code: 'changedSince' };
        if (d.made && !(await F.itemsOf(w.id)).length) await F.deleteWorksheet(u, w.id);
      }
      await qa.run('DELETE FROM chat_item_versions WHERE kind=? AND item_id=? AND n=?', d.kind, d.id, j.item.version);
      if (d.made) await forgetItem(d.kind, d.id);
      await audit(u.id, `companion.${d.kind}.undo`, d.id, {});
      return {};
    },
  });
}

// ---------------------------------------------------------------- Assign (the class picker, then the confirm card)
/** The done card's job (a board or a worksheet the teacher owns, still there). */
async function doneJob(u, turn, jobId) {
  const j = ((turn.note && turn.note.jobs) || []).find(x => x.id === jobId && kindOfJob(x.kind) && x.state === 'done' && x.item && x.item.ok && !x.item.undone);
  if (!j) return null;
  const it = (await itemsOf(u, j.item.kind)).find(x => x.id === j.item.id);
  return it ? { j, it } : null;
}
const fitOf = (u, kind) => (kind === 'board' ? async c => await MT.canAssignTo(u, c) : async c => !c.archived_at && (await S.teaches(u, c.id))); // db-async: awaited (whichClass awaits fit)
async function assignStart(u, row, turn, jobId, lang) {
  const got = await doneJob(u, turn, jobId); if (!got) return { ok: false, code: 'notFound' };
  const t = tFor(lang), kind = got.j.item.kind;
  if (kind === 'board' && !MT.practiceOf(got.it.tool).length) return await C.addTurn(u, SURFACE, KEY, { text: t('js.companion-tools.asg.noTasks', { tool: toolName(got.it.tool) }), apply: () => ({}) });
  const list = await filterAsync(await GF.assignClasses(u), fitOf(u, kind));
  if (!list.length) return await C.addTurn(u, SURFACE, KEY, { text: t('js.companion-tools.asg.noClass'), apply: () => ({}) });
  return await actionTurn(u, row, kind, got.it, list, lang);
}
/** A class picked on an older card ("Which class?", before the Assign card had its class menu): its Assign card. */
async function classPicked(u, turn, card, classId) {
  if (card.state !== 'classPick' || !(card.classes || []).some(c => c.id === classId)) return { ok: false, code: 'notFound' };
  const it = (await itemsOf(u, card.kind)).find(x => x.id === card.itemId), c = (await filterAsync(await GF.assignClasses(u), fitOf(u, card.kind))).find(x => x.id === classId);
  if (!it || !c) return { ok: false, code: 'notFound' };
  return await actionTurn(u, await chatRow(u), card.kind, it, [c], card.lang || 'en', markCard(turn, { ...card, state: 'classPicked', picked: classId }));
}
/** The Assign card (docs/decisions.md "Chat: one Assign card, Open in Hub (1 Dec 2026)"): the doAction card of
 *  assignWorksheet / assignBoard (companion-actions/assignments.js), checked in a dry run as any action card, shown as
 *  the chat's one Assign card: who gets it, a due day, Assign and Cancel, with no message of its own. Several classes:
 *  the card's class menu (classes), the first one picked. A board assigns its tool's practice tasks (the card lists
 *  them). */
async function actionTurn(u, row, kind, it, list, lang, mark = null) {
  const t = tFor(lang), c = list[0];
  const ctx = { user: u, lang, names: await studentNames(u), page: { type: 'other' }, history: parse(row && row.turns, []) };
  const tasks = kind === 'board' ? MT.practiceOf(it.tool).slice(0, 3).map(x => x.title) : null;
  const r = kind === 'board' ? await AC.planAction(u, ctx, 'assignBoard', { classRef: c.id, board: it.id, tasks }) : await AC.planAction(u, ctx, 'assignWorksheet', { classRef: c.id, worksheet: it.id });
  if (r.error || r.ask) return await C.addTurn(u, SURFACE, KEY, { mark, text: t('js.companion-tools.asg.cannot', { why: String(r.error || '').replace(/ Nothing was changed\.$/, '') }), apply: () => ({}) });
  const classes = list.length > 1 ? list.slice(0, 12).map(x => ({ id: x.id, name: clip(x.name, 80) })) : [];
  return await C.addTurn(u, SURFACE, KEY, { mark, text: '', apply: () => ({ note: { action: { ...r.plan, ...(classes.length ? { classes } : {}) } } }) });
}

// ---------------------------------------------------------------- the card's live view
/** How long drafts of this kind take here: the newest timed jobs (p50, p75 in ms), else the Manipulatives drafts' own
 *  timings (manip-drafts.js eta) for a board, else first guesses (src 'default'). */
export async function etaOf(kind) {
  const rows = (await qa.all("SELECT ended_at - started_at ms FROM oomba_jobs WHERE kind=? AND state='done' AND started_at IS NOT NULL AND attempt=1 ORDER BY ended_at DESC LIMIT 40", JOB[kind])).map(r => r.ms).filter(x => x >= 0).sort((a, b) => a - b);
  if (rows.length >= 10) { const at = p => rows[Math.min(rows.length - 1, Math.max(0, Math.ceil(p * rows.length) - 1))]; return { src: 'data', p50: at(0.5), p75: at(0.75) }; }
  if (kind === 'board') { const e = await D.eta(); return { src: e.src, p50: e.p50, p75: e.p75 }; }
  return { src: 'default', p50: 25e3, p75: 45e3 };
}
/** GET /api/companion/tools/job/:id: the job's step rows, its time so far and the estimate. */
export async function jobView(u, jobId) {
  if (!(await companionFor(u))) return { ok: false, code: 'notFound' };
  const r = await J.get(jobId); const kind = r && kindOfJob(r.kind);
  if (!r || r.owner_id !== u.id || !kind) return { ok: false, code: 'notFound' };
  const cur = r.state === 'running' ? steps.get(r.id) || 'safe' : null, at = cur ? STEPS.indexOf(cur) : r.state === 'done' ? STEPS.length : -1;
  const rows = STEPS.map((k, i) => ({ k, state: i < at ? 'done' : i === at ? 'now' : 'todo' }));
  return { ok: true, state: r.state, rows, startedAt: r.started_at || null, createdAt: r.created_at, now: now(), eta: await etaOf(kind) };
}
/** GET /api/companion/tools/item/:kind/:id: the done card's preview, read back now. A board: its title, steps and items
 *  in the tool's own words (what each shows, whether it has an answer box and key); a sheet: its questions with their
 *  figures and whether each has an answer key. Only the teacher's own. */
export async function itemView(u, kind, id, { lang = 'en' } = {}) {
  if (!(await companionFor(u)) || !KINDS.includes(kind)) return { ok: false, code: 'notFound' };
  const version = await versionOf(kind, id);
  if (kind === 'board') {
    const b = await M.ownBoard(u, id); if (!b) return { ok: false, code: 'notFound' };
    const back = MC.readBack(b.tool, { title: b.title, state: b.state });
    return { ok: true, kind, title: b.title, tool: toolName(b.tool), steps: back.steps, items: back.items.slice(0, 12).map(x => ({ box: x.box, answerKey: x.answerKey || '', label: x.label || '', facts: factsOf(x) })), version };
  }
  const v = await F.worksheetView(u, id, { lang }); if (!v) return { ok: false, code: 'notFound' };
  const w = await F.ownWorksheet(u, id);
  return { ok: true, kind, title: v.title, purpose: v.purpose, n: v.items.length, items: v.items.slice(0, 4).map(it => ({ question: it.question, svg: it.svg, keyed: !!F.answerOf(it, w.of_version) })), version };
}
// What one task shows, in the tool's own setting words ("23", "7:30", "fractions: 1/2, 1/4"); never sizes or places.
const HIDE = new Set(['box', 'answerKey', 'label', 'w', 'h', 'x', 'y', 'z', 'cell', 'size', 'rot', 'zoom', 'v']);
const valText = v => (Array.isArray(v) ? v.map(y => (y && typeof y === 'object' ? Object.values(y).join(',') : y)).join(', ') : v && typeof v === 'object' ? Object.values(v).join(', ') : String(v));
const factsOf = x => Object.entries(x).filter(([k, v]) => !HIDE.has(k) && v !== null && v !== undefined && v !== '').map(([k, v]) => (['value', 'time'].includes(k) ? valText(v) : `${k}: ${valText(v)}`)).join(' · ').slice(0, 140);

// ---------------------------------------------------------------- what the AI knows
/** One line per board or sheet card of an Oomba turn, as it stands now (for the AI only), or ''. */
export function jobsNote(note) {
  const out = [];
  for (const j of (note && note.jobs) || []) {
    const k = kindOfJob(j && j.kind); if (!k) continue;
    const title = `"${clip(j.title || '', 60)}"`;
    if (j.state === 'done' && j.item && j.item.ok) out.push(`${title}: made, version ${j.item.version}${j.item.undone ? ' (taken back with Undo since)' : ''}.`);
    else if (j.state === 'done' && j.item) out.push(`${title}: the safety check stopped it, so nothing was made.`);
    else if (j.state === 'failed') out.push(`${title}: stopped before it made anything; nothing is being made for it now.`);
    else out.push(`${title}: still being made.`);
  }
  return out.length ? `\n[App note, how it stands now: ${out.join(' ')}]` : '';
}
const str = d => ({ type: 'string', description: d });
export const BOARD_TOOL = Object.freeze({
  name: 'makeBoard',
  description: 'Make a new Manipulatives board for the teacher (a board of practice tasks on one tool, drafted by the board\'s own drafter in the background and checked: every task built by the tool\'s rules, the answer keys worked out by the app, a safety check). Call it when the teacher asks for a board. Nothing is made yet: the card asks only what is missing (the tool, the grade, the topic, how many tasks), then shows a plan; only their Make it tap makes it. Pass only what the teacher said; leave a field out otherwise.',
  input_schema: { type: 'object', properties: { tool: { type: 'string', enum: BOARD_TOOLS, description: 'Only when the teacher named the tool or it is plain (clocks for telling time).' }, grade: str('K or 1 to 8, only when said.'), topic: str('What students practice, in the teacher\'s words.'), count: { type: 'integer', description: 'How many practice tasks, only when said.' }, title: str('A short title, no names.') } },
});
export const SHEET_TOOL = Object.freeze({
  name: 'makeWorksheet',
  description: 'Make a new Figures worksheet or test (questions with drawn figures, drafted by Figures\' own drafter in the background and checked: every figure drawn to scale, the answer keys worked out by the app, a bad question replaced, a safety check). Call it when the teacher asks for a worksheet or a test. Nothing is made yet: the card asks only what is missing (worksheet or test, the grade, the topic, how many questions, the units), then shows a plan; only their Make it tap makes it. Pass only what the teacher said.',
  input_schema: { type: 'object', properties: { purpose: { type: 'string', enum: ['worksheet', 'test'], description: 'Only when said.' }, grade: str('K or 1 to 12, only when said.'), topic: str('What the questions are about, in the teacher\'s words.'), count: { type: 'integer', description: 'How many questions, only when said.' }, units: { type: 'string', enum: ALL_UNITS, description: 'Only when the teacher said the units.' }, title: str('A short title, no names.') } },
});
export const CHANGE_TOOL = Object.freeze({
  name: 'changeItem',
  description: 'Change one of the teacher\'s own Manipulatives boards, Figures worksheets or tests, from any page ("add 3 more tasks to my place value board", "make my area worksheet 8 questions"). The teacher\'s words go to the tool\'s drafter as they are. Nothing changes yet: the card shows which one (a pick card when several fit) and the change; only their Make it tap makes a new version of that same item, with Undo. On the board or worksheet\'s own page, changeBoard or editWorksheet changes it right there instead.',
  input_schema: { type: 'object', required: ['kind'], properties: { kind: { type: 'string', enum: ['board', 'sheet'], description: 'board, or sheet for a worksheet or a test.' }, item: str('Words of its title as the teacher said them, or "last" for the one made or changed last in this chat.') } },
});
export const TOOL_NAMES = Object.freeze(['changeItem']);
/** The tools for this teacher: makeBoard and makeWorksheet start the cards, and changeItem changes their own items. */
export async function toolsFor(u, list) {
  // COMPANION_TOOLS=0: Oomba's own makes as before. Otherwise a board or a worksheet is only ever made through the plan
  // card and Make it: the old tools that saved one with the answer are never offered (audit 7b: a board was made and
  // saved from a free question, Undo only after).
  if (config.companionTools === false) return list;
  const b = await on(u, 'board'), s = await on(u, 'sheet');
  const out = list.filter(x => !(x.name === 'makeBoard' && !b) && !(x.name === 'makeWorksheet' && !s) && x.name !== 'figuresKinds')
    .map(x => (x.name === 'makeBoard' ? BOARD_TOOL : x.name === 'makeWorksheet' ? SHEET_TOOL : x));
  return b || s ? [...out, CHANGE_TOOL] : out;
}
/** Lines for Oomba's system prompt (after the companion's own). */
export async function systemExtra(u) {
  const b = await on(u, 'board'), s = await on(u, 'sheet');
  if (!b && !s) return '';
  const row = await chatRow(u), names = await studentNames(u);
  const made = (await Promise.all(
    (await chatItems(u, row)).slice(0, 6).map(async x => { const it = (await itemsOf(u, x.kind)).find(y => y.id === x.id); return it ? `"${clip(await titleText(u, it.title, names), 60)}" (${x.kind === 'board' ? 'board' : it.purpose === 'test' ? 'test' : 'worksheet'}, version ${await versionOf(x.kind, x.id)})` : null; })
  )).filter(Boolean);
  const running = [];
  for (const x of parse(row && row.turns, [])) for (const j of (x.note && x.note.jobs) || []) if (kindOfJob(j.kind) && j.state !== 'done' && j.state !== 'failed') running.push(`"${clip(j.title, 60)}"`);
  return [
    '',
    'Boards, worksheets and tests in the chat (this overrides the rules above about makeBoard and makeWorksheet): a new one starts with makeBoard or makeWorksheet, whose card asks only what is missing and then shows a plan; nothing is made until the teacher taps Make it, and then the tool\'s own drafter makes it in the background with every check. Never write the tasks or questions yourself, never say it is made, ready or changed (the cards say so), and never say "Open the Manipulatives" or "Open Figures" to make one. To change one of the teacher\'s own boards, worksheets or tests from any page, call changeItem with their words.',
    made.length ? `Made or changed in this chat (newest first): ${made.join('; ')}. A message that asks to change one of them goes to changeItem; to assign one, call doAction assignWorksheet or assignBoard (its card is the Assign card: the teacher picks who and when there). Its done card also has Open in Hub (show a worksheet on the class screen, start a board with the class, hand it out).` : '',
    running.length ? `Being made right now: ${running.join('; ')}.` : '',
  ].filter(Boolean).join('\n');
}
export { now };
