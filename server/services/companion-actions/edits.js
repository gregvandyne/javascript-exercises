// Oomba's action cards for changing what a teacher made, from any page (docs/decisions.md "Chat edits from anywhere (29
// Nov)"; registry: ./index.js; helpers: ./shared.js; strings: js.companion.act.edits.*). The owner: "You should be able
// to edit a lesson or game or manipulative or figure from anywhere in the app." This area is the saved activities of the
// set games (Arithmetic Lab, Time Master, Crossword, Word Hunt, Flashcards, Typing Zoo, Atlas Quest, Mistake Hunt,
// Algebra Builder: game-sets.js SET_GAMES) and the lesson plans; a game built in the Builder is changed by its own
// Builder (companion-build.js changeTool), and boards and worksheets by their own workflows.
//
// - Find it: only the teacher's own sets (a set is its owner's alone), and the lesson plans their role may edit (their
//   own, and every one of a school they run: lessons.js canEditLesson). By id or the words of its title; several fit: a
//   pick card (note.ask, each option with `edit`: its id), and the tap plans the same change for that one
//   (companion.js askPick). A "[student N]" in the words (a title word that is also a part of a student's name, written
//   with its capital) is matched against that student's name parts here, on the server only.
// - Confirm: the card says each change in the teacher's language, from what they asked (problems 1 to 8, the mode, a new
//   set for each student, the name; a lesson plan's title, grade, subject or a step's minutes): never more.
// - Apply: the same code as the item's own editor. Arithmetic Lab: the game's own generator and checks
//   (services/arithmetic-lab-edit.js, tools/box-by-box/src/lib/logic.ts) and its server cleaner; Time Master: its
//   editor's counts (4, 5, 6, 8, 10 or 12 problems in each part, or each part's own) and cleanTimeItems; every set:
//   game-sets.js save and rename, as POST /api/games/:id/sets and My worksheets' Rename; a lesson plan: lessons.js
//   updateLesson and updateStep, as the lesson page's own forms. The same set or lesson plan is changed (never a copy);
//   neither keeps versions, so Undo puts the one before back, while it is still as Oomba left it.
// - What an item cannot do is said plainly, with the closest real option (a crossword's words are the teacher's own:
//   the chat does not add questions to it; it offers its editor).
import { uid, qa } from '../../db.js';
import * as games from '../games.js';
import * as GSETS from '../game-sets.js';
import * as SA from '../set-assign.js';
import * as L from '../lessons.js';
import * as S from '../schools.js';
import * as AL from '../arithmetic-lab-edit.js';
import { unlisted } from '../game-focus.js';
import { namesFrom } from '../../builder/lesson.js';
import { tFor } from '../../i18n/index.js';
import { no, fold, titleOf, termsOf, fitsWords, madeIn, ownPlans, idsOfToken, P, sameTitle, titleHas, titleFits } from './shared.js';

const AREA = 'edits';
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ACTIVITY = P('Words of the saved activity\'s title as the teacher wrote them (findLesson yourActivities), or its set id.');
const GAME = P('The activity it is a saved set of ("Arithmetic Lab", "Time Master"), only when the teacher said it.');
const PROBLEMS = { type: 'integer', description: 'How many problems or questions it should have, only when the teacher asked for a number.' };
const LEVEL = { type: 'string', enum: AL.LEVELS, description: 'Arithmetic Lab\'s mode, only when the teacher asked: watch (Watch), countUp (Count up), guided (Guided: a right digit moves on by itself, a wrong one is only marked and never counts), onMyOwn (On my own: judged only on Check, each problem counted once).' };
const PER_STUDENT = { type: 'boolean', description: 'true: a new set of problems for each student; false: everyone gets the same problems. Only when the teacher asked.' };
const NEW_NAME = P('The new title, only when the teacher asked to rename it (never a student\'s name).');
const LESSON = P('Words of the lesson plan\'s title as the teacher wrote them (findLesson lessonPlans).');
const GRADE = P('The new grade, K or 1 to 12, only when the teacher asked.');
const SUBJECT = P('The new subject (math, ela, science...), only when the teacher asked.');
const STEP = { type: 'integer', description: 'The step\'s number in the lesson plan (1 is the first), for a change to one step.' };
const MINUTES = { type: 'integer', description: 'The step\'s new minutes (1 to 240), only when the teacher asked.' };
const STEP_TITLE = P('The step\'s new title, only when the teacher asked.');

// ---------------------------------------------------------------- finding the teacher's own thing
/** "[student N]" in the teacher's words: the same words with each placeholder as one of that student's name parts
 *  (server only: these never go to the AI or into a result). */
async function variantsOf(ctx, ref) {
  const out = [];
  const m = [...String(ref || '').matchAll(/\[student (\d{1,3})\]/gi)];
  if (!m.length) return out;
  let list = [String(ref)];
  for (const x of m.slice(0, 2)) {
    const ids = idsOfToken(ctx, `[student ${x[1]}]`) || [];
    const raw = [];
    for (const id of ids.slice(0, 4)) {
      const u = (await qa.get('SELECT username, display_name FROM users WHERE id=?', id)) || {};
      raw.push(u.username, u.display_name, ...(await qa.all('SELECT roster_name FROM school_members WHERE user_id=?', id)).map(r => r.roster_name));
    }
    const pieces = [...new Set(namesFrom(raw.filter(Boolean)).map(n => n.name))].slice(0, 8);
    list = list.flatMap(s => pieces.map(p => s.replace(x[0], p))).slice(0, 16);
  }
  return list;
}
/** Which of the teacher's things the words name. all: [{ id, title }]. -> [hits] (none: []) */
async function matches(ctx, all, ref) {
  const r = String(ref || '').trim();
  if (!r) return [];
  const byId = all.filter(x => x.id === r);
  if (byId.length) return byId;
  // "division warm up" for "Division warm-up": a hyphen reads as a space
  const flat = s => fold(String(s || '').replace(/-/g, ' '));
  // (each title as written or as the AI saw it: titles go to the AI filtered, sameTitle and the rest in shared.js)
  const dash = s => String(s || '').replace(/-/g, ' ');
  for (const w of [r, ...(await variantsOf(ctx, r))]) {
    let hit = all.filter(x => flat(x.title) === flat(w) || sameTitle(ctx, dash(x.title), dash(w)));
    if (!hit.length) hit = all.filter(x => flat(w).length >= 3 && (flat(x.title).includes(flat(w)) || titleHas(ctx, dash(x.title), dash(w), 3)));
    if (!hit.length) hit = all.filter(x => fitsWords(flat(x.title), flat(w)) || titleFits(ctx, dash(x.title), dash(w)));
    if (hit.length > 1) { const made = madeIn(ctx), mine = hit.filter(x => made.includes(x.id)); if (mine.length === 1) hit = mine; }
    if (hit.length) return hit;
  }
  return [];
}
/** The pick card: several of the teacher's things fit. The tap plans the same change for the one picked
 *  (companion.js askPick: option.edit is its id, put in params[key]). */
async function pickCard(ctx, action, key, params, hits, kindText) {
  const kinds = new Map();
  for (const x of hits.slice(0, 5)) kinds.set(x, await kindText(x));
  return {
    ask: {
      id: uid(10), question: tFor(ctx.lang)('js.companion.act.edits.which'), page: ctx.page, lang: ctx.lang || 'en',
      edit: { action, key, params: { ...params } },
      options: hits.slice(0, 5).map(x => ({ label: String(x.title || '').replace(/\s+/g, ' ').trim().slice(0, 60), ...(kinds.get(x) ? { kindText: kinds.get(x) } : {}), edit: x.id })),
      state: 'open',
    },
  };
}
const listOf = (ctx, xs) => xs.slice(0, 10).map(x => `"${titleOf(ctx, x.title, 60)}"`).join(', ');

// ---------------------------------------------------------------- saved activities (game-sets.js)
/** The teacher's own saved activities and sets in every set game they may open: [{ id, title, slug, gameId, game, items }]. */
async function activities(u) {
  const out = [];
  for (const slug of GSETS.SET_GAMES.keys()) {
    const g = await games.getGameBySlug(slug);
    if (!g || !SA.setGameOf(g) || g.status !== 'published' || (await unlisted(u, g))) continue;
    for (const x of await GSETS.listMine(g.id, u.id, slug)) out.push({ id: x.id, title: x.title || x.label, named: x.title || '', slug, gameId: g.id, game: g.title, items: x.items });
  }
  return out;
}
const gameName = async (x, lang) => (games.localizeGame(await games.getGame(x.gameId), lang) || {}).title || x.game;
const openHref = x => `/play/${x.slug}?chapter=${encodeURIComponent(x.setId || x.id)}`;
const assignHref = x => `/teach/assign?id=${encodeURIComponent(x.gameId)}&opts=${encodeURIComponent(SA.setOptions(x.setId || x.id))}`;
/** How many classes have this set assigned now (its link carries the set's code): they see the change when they open it. */
const setClasses = async (gameId, setId) => (await qa.get(`SELECT COUNT(DISTINCT cl.class_id) n FROM class_lessons cl JOIN lesson_steps s ON s.lesson_id=cl.lesson_id
  WHERE cl.removed_at IS NULL AND s.game_id=? AND s.options LIKE ?`, gameId, `%chapter=${setId}%`)).n;
const TM_COUNTS = [4, 5, 6, 8, 10, 12];
/** Time Master's editor (tools/time-master/src/app.js: "Problems in each part" 4, 5, 6, 8, 10, 12 or each part's own,
 *  and "A new set for each student"), the set checked by cleanTimeItems. -> { items, changes } | { why, can? } */
function timeEdit(items, ch) {
  const it = items[0], k = it.p.length, own = it.p.reduce((n, x) => n + GSETS.TIME_PARTS[it.b][x], 0);
  const next = { ...it }, changes = [];
  if (ch.level !== undefined) return { why: 'noLevel' };
  if (ch.problems !== undefined) {
    const n = ch.problems, was = GSETS.timeTotal(it);
    if (!Number.isInteger(n) || n < 1) return { why: 'problems' };
    if (n !== was) {
      const per = n === own ? 0 : n % k === 0 && TM_COUNTS.includes(n / k) ? n / k : null;
      if (per === null) return { why: 'timeCount', can: [...new Set([own, ...TM_COUNTS.map(x => x * k)])].sort((a, b) => a - b), parts: k };
      next.n = per; changes.push({ k: 'problems', from: was, to: n });
    }
  }
  if (ch.perStudent !== undefined && (ch.perStudent === true) !== (it.d === 1)) {
    changes.push({ k: 'perStudent', from: it.d === 1, to: ch.perStudent === true });
    if (ch.perStudent === true) next.d = 1; else delete next.d;
  }
  if (!changes.length) return { why: 'same' };
  const clean = GSETS.cleanTimeItems([next]);
  return clean ? { items: clean, changes } : { why: 'problems' };
}
/** The change the editor of this game makes. -> { items, changes, kept?, more? } | { why, can?, parts? } */
function itemsEdit(x, ch) {
  if (x.slug === 'arithmetic-lab') {
    if (!AL.ready()) return { why: 'unreadable' };
    const r = AL.edit(x.items[0], ch);
    if (r.why) return r;
    const clean = GSETS.cleanBoxItems([r.item]);
    return clean ? { items: clean, changes: r.changes, kept: r.kept, more: r.more } : { why: 'problems' };
  }
  if (x.slug === 'time-master') return timeEdit(x.items, ch);
  return { why: ch.level !== undefined || ch.perStudent !== undefined ? 'noSetting' : 'ownWords' };
}
/** What the AI is told when the change cannot be made (plain words; the reason and the closest real option). */
function whyText(ctx, x, r, ch) {
  const name = `"${titleOf(ctx, x.title, 60)}"`, game = x.game, href = openHref(x);
  if (ctx.links) ctx.links.add(href);
  switch (r.why) {
    case 'same': return `${name} is already like that.`;
    case 'problems': return `${game} cannot have ${ch.problems} problems in one activity (1 to ${AL.MAX}).`;
    case 'level': return `${game}'s modes are Watch, Count up, Guided and On my own; ${name} cannot use that one.`;
    case 'short': return `Only ${r.can} different problems fit ${name}'s numbers, so it cannot have ${ch.problems}. Offer ${r.can}, or wider numbers in its editor: [Open it](${href}).`;
    case 'timeCount': return `Time Master asks the same number of problems in every part of a set (4, 5, 6, 8, 10 or 12 each, or each part's own); ${name} has ${r.parts} part${r.parts === 1 ? '' : 's'}, so it can have ${r.can.join(', ')} problems. Offer the closest of these.`;
    case 'noLevel': return `Time Master has no mode to change; ${name} can change its number of problems, a new set for each student, or its name.`;
    case 'noSetting': return `${name} is a ${game} activity: it has no such setting. It can be renamed here, or changed in ${game}: [Open it](${href}).`;
    case 'ownWords': return `${name} is a ${game} activity made of the teacher's own words and questions, so the chat cannot add or take away questions in it. It can be renamed here, or its questions changed in ${game}: [Open it](${href}).`;
    default: return `${name} could not be read, so it cannot be changed here. Offer to open it: [Open it](${href}).`;
  }
}
/** A new title, checked with the set's own rule (game-sets.js cleanTitle: the site's text filter). -> { title } | { error } */
function newTitle(ctx, raw, old) {
  const v = titleOf(ctx, raw, GSETS.TITLE_MAX);
  if (!v) return no('Say the new title.');
  if (/\[student/i.test(v)) return no('A title cannot be a student.');
  const c = GSETS.cleanTitle(v);
  if (!c.ok || !c.value) return no('That title cannot be used.');
  if (c.value === old) return no('It already has that title.');
  return { title: c.value };
}

// ---------------------------------------------------------------- lesson plans (lessons.js)
/** The lesson plans this teacher may edit: their own, and (a school they run) every teacher's of that school. */
async function plans(u) {
  const out = new Map((await ownPlans(u)).map(l => [l.id, l]));
  for (const s of await S.schoolsOf(u.id)) {
    if (!(await S.canManageSchool(u, s.id))) continue;
    for (const l of await qa.all("SELECT * FROM lessons WHERE school_id=? AND archived_at IS NULL AND (kind IS NULL OR kind IN ('lesson','course')) ORDER BY updated_at DESC LIMIT 400", s.id)) if (!out.has(l.id) && (await L.canEditLesson(u, l))) out.set(l.id, l);
  }
  return [...out.values()];
}
const GRADE_RE = /^(?:grade\s*)?(k|kindergarten|\d{1,2})$/i;
const gradeOf = v => { const m = GRADE_RE.exec(String(v || '').trim()); if (!m) return null; const g = /^k/i.test(m[1]) ? 'K' : String(+m[1]); return g === 'K' || (+g >= 1 && +g <= 12) ? g : null; };
const lessonHref = id => `/teach/lessons/${encodeURIComponent(id)}`;

// ---------------------------------------------------------------- the card's lines (the teacher's own page)
function lineOf(c, t) {
  const lang = t.locale || 'en';
  if (c.k === 'problems') return t('js.companion.act.edits.line.problems', { from: c.from, to: c.to });
  if (c.k === 'level') return t('js.companion.act.edits.line.level', { from: AL.levelName(c.from, lang), to: AL.levelName(c.to, lang) });
  if (c.k === 'perStudent') return t(c.to ? 'js.companion.act.edits.line.perStudentOn' : 'js.companion.act.edits.line.perStudentOff');
  if (c.k === 'title') return t('js.companion.act.edits.line.title', { from: c.from, to: c.to });
  if (c.k === 'grade') return t('js.companion.act.edits.line.grade', { from: c.from || '–', to: c.to });
  if (c.k === 'subject') return t('js.companion.act.edits.line.subject', { from: c.from || '–', to: c.to });
  if (c.k === 'minutes') return t('js.companion.act.edits.line.minutes', { n: c.n, from: c.from, to: c.to });
  if (c.k === 'stepTitle') return t('js.companion.act.edits.line.stepTitle', { n: c.n, from: c.from, to: c.to });
  return '';
}
// (a title, a step title or a subject goes to the AI filtered like every title: shared.js titleOf)
const aiLine = ctx => c => { const v = x => (typeof x === 'string' ? titleOf(ctx, x, 100) : x); return c.k === 'perStudent' ? `a new set for each student ${c.to ? 'on' : 'off'}` : c.k === 'minutes' || c.k === 'stepTitle' ? `step ${c.n} ${c.k === 'minutes' ? 'minutes' : 'title'} ${v(c.from)} to ${v(c.to)}` : `${c.k} ${v(c.from) || '(none)'} to ${v(c.to)}`; };
const assignedLine = (n, t) => (n ? [t('js.companion.act.edits.assigned', { count: n })] : []);

export default [
  // The editor of the activity's game: its Save (POST /api/games/:id/sets: game-sets.js save) and My worksheets' Rename
  // (game-sets.js rename). Undo: the set as it was, while it is still as Oomba left it.
  {
    id: 'editActivity', area: AREA, risk: 'normal', undoable: true,
    label: 'Change one of the teacher\'s saved sets in an activity like Arithmetic Lab or Time Master (from any page): how many problems, Arithmetic Lab\'s mode, a new set for each student, or its name. Pass only what the teacher asked to change.',
    params: { activity: ACTIVITY, game: GAME, problems: PROBLEMS, level: LEVEL, perStudent: PER_STUDENT, newTitle: NEW_NAME },
    async plan(u, ctx, p) {
      let all = await activities(u);
      const gw = fold(p.game || '');
      if (gw) { const of = all.filter(x => fold(x.game).includes(gw) || gw.includes(fold(x.game)) || fold(x.slug.replace(/-/g, ' ')).includes(gw)); if (of.length) all = of; }
      if (!all.length) return no('The teacher has no saved sets of their own (a set of another teacher is theirs only). Offer to make one, or to look for an activity.');
      let hits = await matches(ctx, all, p.activity);
      if (!hits.length && !String(p.activity || '').trim() && all.length === 1) hits = all;
      if (!hits.length) return no(`None of the teacher's saved activities has that name (only their own can be changed). Theirs: ${listOf(ctx, all)}.`);
      if (hits.length > 1) return pickCard(ctx, 'editActivity', 'activity', p, hits, async x => await gameName(x, ctx.lang));
      const x = hits[0];
      const ch = {};
      if (p.problems !== undefined && p.problems !== null && p.problems !== '') ch.problems = Number(p.problems);
      if (p.level) ch.level = String(p.level);
      if (typeof p.perStudent === 'boolean') ch.perStudent = p.perStudent;
      let items = null, changes = [], kept = 0, more = 0;
      if (Object.keys(ch).length) {
        const r = itemsEdit(x, ch);
        if (r.why) return no(whyText(ctx, x, r, ch));
        ({ items, changes } = r); kept = r.kept || 0; more = r.more || 0;
      }
      let title = null;
      if (p.newTitle) { const n = newTitle(ctx, p.newTitle, x.named); if (n.error) return n; title = n.title; changes = [...changes, { k: 'title', from: x.title, to: title }]; }
      if (!changes.length) return no('Say what to change: how many problems, the mode, a new set for each student, or the name.');
      const data = { slug: x.slug, gameId: x.gameId, setId: x.id, title: x.title, from: x.items, items, newTitle: title, changes, kept, more, classes: await setClasses(x.gameId, x.id) };
      return { data, ai: `Change the teacher's saved ${x.game} activity "${titleOf(ctx, x.title, 60)}": ${changes.map(aiLine(ctx)).join('; ')}.${data.classes ? ` It is assigned to ${data.classes} class${data.classes === 1 ? '' : 'es'}: they get the change when they open it.` : ''}` };
    },
    async view(u, d, t) {
      const lines = d.changes.map(c => lineOf(c, t));
      if (d.more) lines.push(t('js.companion.act.edits.keepsAdds', { kept: d.kept, more: d.more }));
      return { title: t('js.companion.act.edits.activity', { title: d.title, game: await gameName(d, t.locale) }), lines: [...lines, ...assignedLine(d.classes, t)] };
    },
    async run(u, d) {
      const now = await GSETS.oneMine(d.gameId, u.id, d.setId, d.slug);
      if (!now || !same(now.items, d.from)) return { ok: false, code: 'notFound' };
      if (d.items) { const r = await GSETS.save(d.gameId, u.id, d.items, d.setId, d.slug); if (r.error) return { ok: false, code: 'notFound' }; }
      if (d.newTitle !== null) { const r = await GSETS.rename(d.gameId, u.id, d.setId, d.newTitle, d.slug); if (r.error) return { ok: false, code: 'notFound' }; }
      const back = await GSETS.oneMine(d.gameId, u.id, d.setId, d.slug);
      if (d.slug === 'arithmetic-lab' && back) await AL.syncSave(d.gameId, u.id, d.setId, d.from[0], back.items[0], d.newTitle);
      const landed = !!back && (!d.items || same(back.items, d.items)) && (d.newTitle === null || back.title === d.newTitle);
      return { ok: true, landed, done: { slug: d.slug, gameId: d.gameId, setId: d.setId, title: (back && (back.title || back.label)) || d.title, changes: d.changes }, undo: { slug: d.slug, gameId: d.gameId, setId: d.setId, from: d.from, to: back ? back.items : d.items, oldTitle: now.title, newTitle: d.newTitle } };
    },
    doneView: (u, d, t) => ({
      lines: [t('js.companion.act.edits.changed', { title: d.title }), ...d.changes.map(c => lineOf(c, t))],
      links: [{ href: openHref(d), label: t('js.companion.act.edits.openActivity'), primary: true }, { href: assignHref(d), label: t('js.companion.act.edits.assign') }],
    }),
    async undo(u, d) {
      const cur = await GSETS.oneMine(d.gameId, u.id, d.setId, d.slug);
      if (!cur || !same(cur.items, d.to) || (d.newTitle !== null && cur.title !== d.newTitle)) return { ok: true, skipped: 1 };
      if (!same(d.to, d.from)) { const r = await GSETS.save(d.gameId, u.id, d.from, d.setId, d.slug); if (r.error) return { ok: false, code: 'notFound' }; }
      if (d.newTitle !== null) await GSETS.rename(d.gameId, u.id, d.setId, d.oldTitle, d.slug);
      const back = await GSETS.oneMine(d.gameId, u.id, d.setId, d.slug);
      if (d.slug === 'arithmetic-lab' && back) await AL.syncSave(d.gameId, u.id, d.setId, d.to[0], back.items[0], d.newTitle !== null ? d.oldTitle : null);
      return { ok: true, skipped: 0 };
    },
  },

  // The lesson page's own forms: its details (POST /api/lessons/:id: lessons.js updateLesson) and a step's (lessons.js
  // updateStep). Undo: what it was, while it is still as Oomba left it.
  {
    id: 'editLessonPlan', area: AREA, risk: 'normal', undoable: true,
    label: 'Change one of the teacher\'s lesson plans (from any page): its title, grade or subject, or one step\'s minutes or title. Pass only what the teacher asked to change.',
    params: { lesson: LESSON, newTitle: NEW_NAME, grade: GRADE, subject: SUBJECT, step: STEP, minutes: MINUTES, stepTitle: STEP_TITLE },
    async plan(u, ctx, p) {
      const all = await plans(u);
      if (!all.length) return no('The teacher has no lesson plans they may change.');
      let hits = await matches(ctx, all, p.lesson);
      if (!hits.length && !termsOf(p.lesson || '').length) { const made = madeIn(ctx); hits = made.map(id => all.find(l => l.id === id)).filter(Boolean).slice(0, 1); }
      if (!hits.length) return no(`None of the lesson plans the teacher may change has that name. Theirs: ${listOf(ctx, all)}.`);
      if (hits.length > 1) return pickCard(ctx, 'editLessonPlan', 'lesson', p, hits, x => (x.grade ? tFor(ctx.lang)('js.companion.act.edits.gradeShort', { g: x.grade }) : ''));
      const l = await L.getLesson(hits[0].id);
      if (!l || !(await L.canEditLesson(u, l))) return no('That lesson plan cannot be changed by this teacher.');
      const changes = [], to = {};
      if (p.newTitle) {
        const v = titleOf(ctx, p.newTitle, 100);
        if (!v || /\[student/i.test(v)) return no('That title cannot be used.');
        if (v === l.title) return no('It already has that title.');
        to.title = v; changes.push({ k: 'title', from: l.title, to: v });
      }
      if (p.grade) {
        const g = gradeOf(p.grade); if (!g) return no('A grade is K or 1 to 12.');
        if (g !== (l.grade || '')) { to.grade = g; changes.push({ k: 'grade', from: l.grade || '', to: g }); }
      }
      if (p.subject) {
        const v = titleOf(ctx, p.subject, 40);
        if (!v || /\[student/i.test(v)) return no('That subject cannot be used.');
        if (v !== (l.subject || '')) { to.subject = v; changes.push({ k: 'subject', from: l.subject || '', to: v }); }
      }
      let step = null;
      if (p.step !== undefined && p.step !== null && p.step !== '' && (p.minutes !== undefined || p.stepTitle)) {
        const st = await L.steps(l.id), n = Number(p.step);
        if (!Number.isInteger(n) || n < 1 || n > st.length) return no(`That lesson plan has ${st.length} step${st.length === 1 ? '' : 's'}.`);
        const s = st[n - 1];
        step = { id: s.id, n, from: { minutes: s.minutes || 0, title: s.title || '' }, to: {} };
        if (p.minutes !== undefined && p.minutes !== null && p.minutes !== '') {
          const m = Number(p.minutes);
          if (!Number.isInteger(m) || m < 1 || m > 240) return no('A step takes 1 to 240 minutes.');
          if (m !== (s.minutes || 0)) { step.to.minutes = m; changes.push({ k: 'minutes', n, from: s.minutes || 0, to: m }); }
        }
        if (p.stepTitle) {
          const v = titleOf(ctx, p.stepTitle, 100);
          if (!v || /\[student/i.test(v)) return no('That step title cannot be used.');
          if (v !== (s.title || '')) { step.to.title = v; changes.push({ k: 'stepTitle', n, from: s.title || '', to: v }); }
        }
        if (!Object.keys(step.to).length) step = null;
      } else if (p.minutes !== undefined || p.stepTitle) return no('Say which step (its number) to change.');
      if (!changes.length) return no('Say what to change: the title, grade or subject, or a step\'s minutes or title. Anything else (its steps\' activities or questions) is changed on the lesson plan\'s own page.');
      const data = { lessonId: l.id, title: l.title, from: { title: l.title, grade: l.grade || '', subject: l.subject || '' }, to, step, changes, classes: (await L.assignedClasses(l.id)).filter(a => !a.archived_at).length };
      return { data, ai: `Change the lesson plan "${titleOf(ctx, l.title, 60)}": ${changes.map(aiLine(ctx)).join('; ')}.` };
    },
    view: (u, d, t) => ({ title: t('js.companion.act.edits.lessonPlan', { title: d.title }), lines: [...d.changes.map(c => lineOf(c, t)), ...assignedLine(d.classes, t)] }),
    async run(u, d) {
      const l = await L.getLesson(d.lessonId);
      if (!l || !(await L.canEditLesson(u, l)) || l.title !== d.from.title || (l.grade || '') !== d.from.grade || (l.subject || '') !== d.from.subject) return { ok: false, code: 'notFound' };
      if (Object.keys(d.to).length) { const r = await L.updateLesson(u, l.id, d.to); if (!r.ok) return { ok: false, code: 'notFound' }; }
      if (d.step) {
        const s = await L.getStep(d.step.id);
        if (!s || s.lesson_id !== l.id || (s.minutes || 0) !== d.step.from.minutes || (s.title || '') !== d.step.from.title) return { ok: false, code: 'notFound' };
        const r = await L.updateStep(u, s.id, d.step.to); if (!r.ok) return { ok: false, code: 'notFound' };
      }
      const back = await L.getLesson(l.id), bs = d.step ? await L.getStep(d.step.id) : null;
      const landed = !!back && Object.entries(d.to).every(([k, v]) => (back[k] || '') === v) && (!d.step || (!!bs && Object.entries(d.step.to).every(([k, v]) => (bs[k] || (k === 'minutes' ? 0 : '')) === v)));
      return { ok: true, landed, done: { lessonId: l.id, title: back ? back.title : d.title, changes: d.changes }, undo: { lessonId: l.id, from: d.from, to: d.to, step: d.step } };
    },
    doneView: (u, d, t) => ({
      lines: [t('js.companion.act.edits.changedLesson', { title: d.title }), ...d.changes.map(c => lineOf(c, t))],
      links: [{ href: lessonHref(d.lessonId), label: t('js.companion.act.assignments.made.openLesson'), primary: true }, { href: `${lessonHref(d.lessonId)}#assign`, label: t('js.companion.act.edits.assign') }],
    }),
    async undo(u, d) {
      const l = await L.getLesson(d.lessonId);
      if (!l || !(await L.canEditLesson(u, l)) || !Object.entries(d.to).every(([k, v]) => (l[k] || '') === v)) return { ok: true, skipped: 1 };
      const s = d.step ? await L.getStep(d.step.id) : null;
      if (d.step && (!s || !Object.entries(d.step.to).every(([k, v]) => (s[k] || (k === 'minutes' ? 0 : '')) === v))) return { ok: true, skipped: 1 };
      const back = Object.fromEntries(Object.keys(d.to).map(k => [k, d.from[k]]));
      if (Object.keys(back).length) { const r = await L.updateLesson(u, l.id, back); if (!r.ok) return { ok: false, code: 'notFound' }; }
      if (d.step) { const r = await L.updateStep(u, d.step.id, Object.fromEntries(Object.keys(d.step.to).map(k => [k, d.step.from[k]]))); if (!r.ok) return { ok: false, code: 'notFound' }; }
      return { ok: true, skipped: 0 };
    },
  },
];
