// Progress (schools step 3): students' progress actions on lesson steps, the class gradebook (/class/:id/progress),
// one lesson's progress with written answers and feedback (/class/:cid/progress/:clid), and a CSV download.
// Permissions come from services/progress.js (students: only their own steps) and services/schools.js (teachers).
import { Router } from 'express';
import { html, raw } from '../views/html.js';
import { ico } from '../views/icon.js';
import { page, notFound, VERSION } from '../views/layout.js';
import { lessonWaitPage } from '../views/lesson-wait.js';
import { avatar, emptyState, jumpNav, nameFilter, staffStudentName } from '../views/components.js';
import { requireUser } from '../auth.js';
import { bandName } from '../views/courses.js';
import { rateLimit } from '../services/ratelimit.js';
import * as S from '../services/schools.js';
import * as L from '../services/lessons.js';
import * as P from '../services/progress.js';
import * as C from '../services/courses.js';
import { coursesHidden } from '../services/game-focus.js';
import * as games from '../services/games.js';
import { publish } from '../services/publish.js';
import { classHeader, classBack, studentNotYou } from './schools.js';
import { zoneNote } from './lessons.js';
import { gameLiveReady } from './live.js';
import { canHost as liveCanHost } from '../services/classlive-access.js';
import { liveOn, teamsOn as liveTeamsOn, openForClass as liveOpenFor, roleOf as liveRoleOf } from '../services/classlive-sessions.js';
import { classRuns as liveRuns, classSupport as liveSupport, isEmptyRun } from '../services/classlive-results.js';
import { loadClassTeams, presetsFor } from '../services/classlive-teams.js';
import { shapesSprite, teamText } from '../views/live.js';
import { jsonData } from '../views/html.js';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { onLocales as ttsOnLocales } from '../services/tts.js';
import { config } from '../config.js';
import { markCheck } from '../services/teach-loop.js';
import { liveGameOf } from '../live/live-games.js';
import { templateHtml, templateInfo, TEMPLATE_KEYS } from '../builder/catalog.js';
import { scanVersion } from '../services/scanner.js';
import { sanitizeGameHtml } from '../services/sanitize.js';
import * as R from '../services/rubrics.js';
import { scoreFields, scoreInput, resultView, totalText } from '../views/rubrics.js';
import * as SC from '../services/scores.js';
import * as TY from '../services/typing.js';
import { router as studentRoutes, studentHref } from './student-report.js';
import { storyResults } from './library.js';
import * as LIB from '../services/library.js';
import * as FS from '../services/figures-steps.js';
import { classroomOverview } from './homeroom-overview.js';
import { figuresStepHtml } from '../views/figures-step.js';
import * as PS from '../services/proof-steps.js';
import * as GLA from '../services/grammar-lab-assign.js';
import * as GLV from '../views/grammar-lab-teach.js';
import * as GLAB from '../services/grammar-lab.js';
import * as MT from '../services/manip-tasks.js';
import { taskOf as taskOfId } from '../../public/js/manip-tasks.js';
import { proofStudentHtml, proofTeacherHtml, proofResultsHtml, proofInsightHtml } from '../views/proof-step.js';
import * as PI from '../services/proof-insights.js';
import { plansOn } from '../services/teacher-tools.js';
import * as FP from '../services/flash-progress.js';
import { flashResultsHtml } from '../views/flash-step.js';
import { alsoPlayed } from '../services/also-played.js';
import { alsoPlayedPanel } from '../views/also-played.js';
import { hrFrame } from '../services/hr-embed.js';
import { filterAsync, someAsync } from '../db/each.js';
/** The class teams editor's script (Oomba Live part 3; the page shows the saved state without it). */
const CLASS_TEAMS_JS = fs.existsSync(fileURLToPath(new URL('../../public/js/live-class-teams.js', import.meta.url)));
const liveHostOk = async u => liveOn() && (await liveCanHost(u));

export const router = Router();
router.use(studentRoutes);   // /class/:id/student/:uid: one student's page for the class's staff
const CSS = raw(`<link rel="stylesheet" href="/css/community.css?v=${VERSION}"><link rel="stylesheet" href="/css/schools.css?v=${VERSION}">`);
const b = req => req.body || {};
const nameOf = r => r.roster_name || r.display_name;
/** A Grammar Lab step on the lesson page: where it opens in the course, and (a student) how far along they are. */
async function grammarStepHtml(t, s, student, isDone) {
  const snap = GLA.snapOf(s); if (!snap) return html`<p class="notice warn">${t('lessons.view.notReady')}</p>`;
  const href = snap.what === 'unit' ? `/courses/grammar-lab/${snap.band}/${snap.unit}` : snap.what === 'room' ? GLAB.roomHref(snap.unit, snap.topic, snap.band) : `/courses/grammar-lab/${snap.band}/${snap.unit}/${snap.topic}`;
  const pr = student ? await GLA.progressFor(student, snap) : null;
  return html`<div class="row"><a class="btn${student && !isDone ? ' btn-primary btn-big' : ''}" href="${href}">▶ ${t(snap.what === 'room' ? 'grammarLab.step.openRoom' : 'grammarLab.step.open')}</a></div>
    <p class="small muted">${snap.what === 'room' ? t('grammarLab.step.roomRule') : snap.what === 'unit' ? t('grammarLab.step.unitRule') : t('grammarLab.step.topicRule')}${pr && snap.what !== 'room' ? html` · ${t('grammarLab.ringLabel', { done: pr.done, total: pr.total })}` : ''}</p>`;
}
const KIND_ICON = { game: '🎮', build: '🛠️', text: '📖', question: '✍️', quiz: '🧩', story: '📚', figures: '📐', proofread: '🔎', manip: '🧮', grammar: '🔤' };
/** Official games a class plays only when the teacher hosts them live (the Oomba Live built-in modes, Would You Rather
 *  Live among them): a lesson step on one of them shows "Your teacher hosts this live" instead of Play and "I played it",
 *  and the server refuses the student's own progress calls on it: the live run writes that cell (CS Quest P5;
 *  services/progress.js hostedLive, also used by /play in routes/games.js). */
export const HOSTED_LIVE = P.HOSTED_LIVE;
const hostedLive = P.hostedLive;
/** A game step's Play link: the lesson context for the gradebook, then the step's lesson parameters (lesson_steps.options,
 *  services/play-params.js) so the game opens at the right chapter. */
const playHref = (s, cl) => `/play/${s.game_slug}${cl ? `?lesson=${cl.id}&step=${s.id}${s.options ? `&${s.options}` : ''}` : s.options ? `?${s.options}` : ''}`;
/** QUIZ_STEPS (default on): quiz steps (exit tickets) on the student lesson page and their APIs; off answers 404. */
export const quizStepsOn = (req, res, next) => (config.quizSteps ? next() : res.status(404).json({ error: req.t('progress.errors.notFound'), code: 'quizStepsOff' }));
/** Rubric marks ('23-1') shown as "2 · 3 · – · 1". */
const marksText = marks => [...String(marks || '')].map(ch => (ch === '-' ? '–' : ch)).join(' · ');
const err = (req, res, code, status = 400, field) => res.status(status).json({ error: req.t(`progress.errors.${code}`), ...(field ? { field } : {}) });
const send = (req, res, r, extra = {}) => (r.ok ? res.json({ ok: true, ...extra }) : err(req, res, r.code, r.code === 'notFound' ? 404 : 400, r.code === 'answerEmpty' ? 'answer' : undefined));
const no = async (req, res) => (req.path.startsWith('/api/') ? res.status(404).json({ error: req.t('progress.errors.notFound') }) : await notFound(req, res, req.t('progress.errors.notFound')));

// ================================================================ student actions
router.post('/api/progress/:clid/:sid/done', requireUser, rateLimit('progress', 240, 60e3), async (req, res) => send(req, res, await P.markDone(req.user, req.params.clid, req.params.sid, b(req).done !== false && b(req).done !== '0')));
router.post('/api/progress/:clid/:sid/answer', requireUser, rateLimit('progress', 240, 60e3), async (req, res) => send(req, res, await P.answer(req.user, req.params.clid, req.params.sid, b(req).answer)));
/** From the play page: { event: 'start' | 'time' | 'score' | 'end' | 'progress', seconds, score, label, helped, done, total }
 *  ('progress': BRB.setProgress, a set game's questions answered so far). Never for a hosted-live
 *  step (Quest Race, Would You Rather Live…): only the teacher's live run writes that cell (services/progress.js). */
router.post('/api/progress/:clid/:sid/game', requireUser, rateLimit('progress', 240, 60e3), async (req, res) => {
  const { event, seconds, score, label } = b(req), helped = b(req).helped === true;
  const u = req.user, { clid, sid } = req.params;
  const c = await P.context(u, clid, sid);
  if (!c.ok || (await hostedLive(c.step))) return await no(req, res);
  const r = event === 'start' ? await P.gameStarted(u, clid, sid) : event === 'time' ? await P.gameTime(u, clid, sid, seconds)
    : event === 'score' ? await P.gameScore(u, clid, sid, score, label, helped)
    : event === 'progress' ? await P.gameProgress(u, clid, sid, { done: b(req).done, total: b(req).total, score, label: typeof label === 'string' ? label : '' }) : event === 'end' ? await P.gameScore(u, clid, sid, Number.isFinite(+score) && score !== null ? score : null, b(req).won === true ? 'won' : '', helped) : { ok: false, code: 'notFound' };
  send(req, res, r);
});
/** Flashcards (services/flash-progress.js): each card's state on the student's own assigned set, from Learn and Test:
 *  { cards: [[level -1..3, misses]] } in the set's order. -> { ok, mastered, n } */
router.post('/api/progress/:clid/:sid/flash', requireUser, rateLimit('progress', 240, 60e3), async (req, res) => {
  const r = await FP.record(req.user, req.params.clid, req.params.sid, b(req).cards);
  if (!r.ok) return r.code === 'notFound' ? await no(req, res) : res.status(400).json({ error: req.t('errors.api.badRequest'), code: r.code });
  res.json({ ok: true, mastered: r.mastered, n: r.n });
});
/** Hand in a build step: the game is shared with the lesson's class (so the teacher and the class can play it) and the
 *  step is done. A game the class can already open (school, public, or a class game live in this class) is left as it
 *  is; a class game gets this class added to its list. It never widens a game beyond the class. */
router.post('/api/progress/:clid/:sid/hand-in', requireUser, rateLimit('progress', 60, 60e3), async (req, res) => {
  const c = await P.context(req.user, req.params.clid, req.params.sid);
  if (!c.ok || c.step.kind !== 'build') return await no(req, res);
  const row = await P.get(req.params.clid, req.params.sid, req.user.id);
  const g = row && row.game_id && (await games.getGame(row.game_id));
  if (!g || g.owner_id !== req.user.id || g.status === 'deleted') return err(req, res, 'noGame');
  if (!g.current_version_id) return err(req, res, 'emptyGame');
  const classId = c.cl.class_id;
  const reaches = g.status === 'published' && ((g.visibility === 'school' && !games.legacySchool(g)) || ((g.visibility === 'public' || g.visibility === 'school') && (await games.publicReachesClass(g, classId))) || (g.visibility === 'class' && (await games.gameLiveInClass(g.id, classId))));
  if (!reaches) {
    const mine = new Set((await S.shareableClasses(req.user.id)).map(x => x.id));
    const keep = g.visibility === 'class' ? (await S.gameClassIds(g.id)).filter(id => mine.has(id)) : [];
    const r = await publish(req.user, g.id, 'class', { t: req.t, classIds: [...keep, classId] });
    if (!r.ok) return res.status(400).json({ error: r.message });
  }
  send(req, res, await P.markDone(req.user, req.params.clid, req.params.sid, true));
});

// ================================================================ teachers
const loadClass = async (req, res) => { const c = await S.getClass(req.params.id || req.params.cid); if (!c || !(await S.canManageClass(req.user, c))) { await no(req, res); return null; } return c; };
/** A teacher's Check pages (the gradebook, its CSV, one lesson's progress): the class is theirs, so the teaching loop's
 *  Check step ticks itself off (services/teach-loop.js). */
const checkPage = async (req, res) => { const c = await loadClass(req, res); if (c) await markCheck(req.user); return c; };
const pct = (d, t) => (t ? Math.round((100 * d) / t) : 0);
function bar(d, t) {
  const p = pct(d, t);
  return html`<span class="pbar" aria-hidden="true"><span style="width:${p}%"></span></span>`;
}
const SHORT = { month: 'short', day: 'numeric' };
/** An assigned lesson's dates as chips: '🔒 Opens {date}' before it opens, '📅 Due today' (amber) on the due day, else
 *  '📅 Due {date}' ('📅 {date}' when short, for gradebook columns), and '⏰ Late' when late is set. Stored dates are
 *  calendar days, so always f.day (the same date whatever zone the server runs in). */
function dateChips(t, f, cl, { late = false, short = false } = {}) {
  const open = L.isOpen(cl), due = L.dueState(cl);
  return [
    !open ? html`<span class="chip-s">${ico('🔒', { size: 18 })} ${t('lessons.class.opensOn', { date: f.day(cl.opens_at, SHORT) })}</span>` : '',
    open && due === 'today' ? html`<span class="chip-s warn">${ico('📅', { size: 18 })} ${t('lessons.class.dueToday')}</span>`
      : cl.due_at ? html`<span class="nw">${ico('📅', { size: 18 })} ${short ? f.day(cl.due_at, SHORT) : t('lessons.class.dueOn', { date: f.day(cl.due_at) })}</span>` : '',
    late ? html`<span class="chip-s bad">${ico('⏰', { size: 18 })} ${t('lessons.class.late')}</span>` : '',
  ].filter(Boolean);
}
/** How a column is graded when the teacher chose (a Homeroom handout): a chip under its title. '' for every other lesson. */
const gradeChip = (t, grade) => (grade === 'none' ? html`<span class="gb-dates"><span class="chip-s gb-grade">${ico('🌱', { size: 18 })} ${t('gradebook.grade.notGraded')}</span></span>`
  : grade === 'completion' ? html`<span class="gb-dates"><span class="chip-s gb-grade">${ico('✅', { size: 18 })} ${t('gradebook.grade.completion')}</span></span>`
  : grade === 'score' ? html`<span class="gb-dates"><span class="chip-s gb-grade">${ico('🎯', { size: 18 })} ${t('gradebook.grade.score')}</span></span>` : '');
/** Overall for a gradebook row: '–' while none of the class's lessons has opened (nothing to count yet). */
const overallOf = p => (P.hasOpenWork(p) ? `${p.overall}%` : null);

/** A Score cell: the percent with the points under it, linked to what made it up (the student's page, #score); '–' with
 *  nothing scored yet. sc: { earned, possible, pct } | null. */
export const scoreCell = (t, sc, href = null) => {
  if (!sc) return html`<span class="muted" aria-hidden="true">–</span><span class="sr-only">${t('gradebook.noScore')}</span>`;
  const inner = html`<b class="gb-num" dir="ltr">${sc.pct}%</b><span class="gb-pts" aria-hidden="true" dir="ltr">${SC.pointsText(sc.earned, sc.possible)}</span><span class="sr-only"> ${t('gradebook.scoreTitle', { earned: +sc.earned.toFixed(1), possible: +sc.possible.toFixed(1) })}</span>`;
  return href ? html`<a class="gb-cell gb-score" href="${href}" title="${t('gradebook.scoreWhy')}">${inner}</a>` : html`<span class="gb-cell gb-score">${inner}</span>`;
};
/** One student's result in one live game: right/asked, ✓ played (nothing to mark), – not there. */
export const liveCell = (t, by, r, p) => {
  const k = `${r.id}:${p.id}`;
  if (!by.has(k)) return html`<span class="muted" aria-hidden="true">–</span><span class="sr-only">${t('gradebook.live.keyAbsent')}</span>`;
  const x = by.get(k);
  return x ? html`<span class="gb-num" dir="ltr">${x.right}/${x.total}</span>` : html`<span aria-hidden="true">✓</span><span class="sr-only">${t('gradebook.live.keyPlayed')}</span>`;
};
/** How a lesson cell is late, for the CSV and the student's page: 'late' (work still missing after the due day),
 *  'doneLate' (finished after it) or ''. */
export const lateKind = x => (x.late ? 'late' : x.lateDone ? 'doneLate' : '');

/** The gradebook: students down the side, assigned lessons across the top. Lessons that haven't opened are greyed out
 *  and left out of Overall; cells with answers to review go straight to the student's first one. */
router.get('/class/:id/progress', requireUser, async (req, res) => {
  const c = await checkPage(req, res); if (!c) return;
  const t = req.t, f = req.fmt;
  const gb = await P.classProgress(c.id);
  const firstNew = await P.firstNewAnswers(c.id);
  const col = new Map(gb.lessons.map((l, i) => [l.id, i]));
  const toReview = (await P.toReadByLesson(c.id)).filter(r => col.has(r.cl)).sort((a, b) => col.get(a.cl) - col.get(b.cl));
  const anyLate = gb.lessons.map((l, i) => gb.students.some(p => p.cells[i].late));
  const table = html`<div class="gbwrap" tabindex="0" role="region" aria-label="${t('progress.gradebook.title')}"><table class="tbl gradebook" id="gb-lessons">
    <thead><tr><th scope="col" class="gb-name">${t('school.people.name')}</th>
      ${gb.lessons.map((l, i) => { const chips = dateChips(t, f, l, { late: anyLate[i], short: true });
        return html`<th scope="col" class="${l.locked ? 'gb-locked' : ''}"><a href="/class/${c.id}/progress/${l.id}" dir="auto">${l.title}</a>${chips.length ? html`<span class="gb-dates">${chips}</span>` : ''}${l.some ? html`<span class="gb-dates"><span class="chip-s gb-some">${ico('👥', { size: 18 })} ${t('lessons.class.someStudents', { count: l.picked })}</span></span>` : ''}${gradeChip(t, l.grade)}</th>`; })}
      <th scope="col" class="gb-sum">${t('gradebook.workDone')}</th><th scope="col" class="gb-sum">${t('gradebook.score')}</th></tr></thead>
    <tbody>${gb.students.map(p => {
      const all = overallOf(p);
      return html`<tr><th scope="row" class="gb-name"><span class="pp">${avatar(p, 28)}${staffStudentName(p, { href: studentHref(c, p) })}</span></th>
        ${p.cells.map((x, i) => {
          const l = gb.lessons[i];
          // Assigned to some students, not this one: a neutral dash, counted nowhere (services/progress.js classProgress).
          if (x.na) return html`<td class="gb-na"><span aria-hidden="true">–</span><span class="sr-only">${t('gradebook.notAssigned')}</span></td>`;
          if (x.locked) return html`<td class="gb-locked"><span aria-hidden="true">–</span><span class="sr-only">${t('lessons.class.opensOn', { date: f.day(l.opens_at, SHORT) })}</span></td>`;
          const full = x.total && x.done >= x.total;
          // A Homeroom handout graded by completion: done or not done; not graded: practice, shown but never a grade.
          if (x.practice || x.completion) return html`<td class="${full ? 'gb-done' : x.late ? 'gb-late' : ''}${x.practice ? ' gb-practice' : ''}"><a class="gb-cell" href="/class/${c.id}/progress/${l.id}#s-${p.id}">
            <span class="gb-num">${full ? '✅' : x.practice ? (x.last ? '◐' : '–') : '○'}</span><span class="gb-pts">${t(x.practice ? (full ? 'gradebook.grade.practiced' : 'gradebook.grade.practice') : full ? 'gradebook.grade.done' : 'gradebook.grade.notDone')}</span>
            ${x.late ? html`<span class="sr-only">${t('lessons.class.late')}</span>` : ''}${x.lateDone ? html`<span class="chip-s bad gb-latedone">${ico('⏰', { size: 18 })} ${t('gradebook.doneLate')}</span>` : ''}</a></td>`;
          const first = x.toRead ? firstNew[`${p.id}:${l.id}`] : null;
          return html`<td class="${full ? 'gb-done' : x.late ? 'gb-late' : ''}"><a class="gb-cell" href="/class/${c.id}/progress/${l.id}#${first ? `a-${first}-${p.id}` : `s-${p.id}`}">
          <span class="gb-num">${full ? '✅' : `${x.done}/${x.total}`}</span>${bar(x.done, x.total)}
          ${x.toRead ? html`<span class="chip-s warn">${ico('✍️', { size: 18 })} ${x.toRead}</span>` : ''}${x.late ? html`<span class="sr-only">${t('lessons.class.late')}</span>` : ''}${x.lateDone ? html`<span class="chip-s bad gb-latedone">${ico('⏰', { size: 18 })} ${t('gradebook.doneLate')}</span>` : ''}
          ${x.quiz !== null ? html`<span class="gb-pts gb-quiz" title="${t('progress.gradebook.quizTitle', { pct: x.quiz, count: x.quizzes })}">${ico('🧩', { size: 18 })} <span dir="ltr">${x.quiz}%</span><span class="sr-only"> ${t('progress.gradebook.quizTitle', { pct: x.quiz, count: x.quizzes })}</span></span>` : ''}
          ${x.maxPoints > 0 ? html`<span class="gb-pts" title="${t('rubrics.gradebook.cellTitle', { points: R.pointsText(x.points, x.maxPoints), pct: R.percent(x.points, x.maxPoints) })}">${ico('📏', { size: 18 })} ${R.pointsText(x.points, x.maxPoints)} <span class="muted">${R.percent(x.points, x.maxPoints)}%</span></span>${x.scored < x.criteria ? html`<span class="gb-part small muted">${t('rubrics.score.partial', { n: x.scored, total: x.criteria })}</span>` : ''}` : ''}</a></td>`;
        })}
        <td class="gb-all">${all ? html`<b>${all}</b>` : html`<span class="muted">–</span>`}${p.lateCount ? html`<span class="gb-pts gb-latecount">${ico('⏰', { size: 18 })} ${t('gradebook.lateN', { count: p.lateCount })}</span>` : ''}</td>
        <td class="gb-all gb-scorecell">${scoreCell(t, p.score, `${studentHref(c, p)}#score`)}${p.quiz !== null ? html`<span class="gb-pts gb-quiz" title="${t('progress.gradebook.quizOverall', { pct: p.quiz })}">${ico('🧩', { size: 18 })} <span dir="ltr">${p.quiz}%</span></span>` : ''}${p.rubric ? html`<span class="gb-pts">${ico('📏', { size: 18 })} ${p.rubric.pct}%</span>` : ''}</td></tr>`;
    })}</tbody></table></div>`;
  // Nothing assigned, or no students yet: a faded sample row under the empty state (as a lesson's progress page has),
  // so the teacher sees what each student's row will show. Its own table, never the gradebook's (#gb-lessons): it is
  // not a student, never counted, filtered or sorted, and the CSV is built from the class's data, never from this page.
  // The columns are the class's own assignments, or two sample ones when nothing is assigned yet.
  const sampleTable = () => {
    const cols = gb.lessons.length ? gb.lessons.map(l => ({ title: l.title, steps: Math.max(1, l.steps || 0) }))
      : [{ title: t('progress.gradebook.sampleLesson'), steps: 5 }, { title: t('progress.gradebook.sampleGame'), steps: 1 }];
    const cell = (s, i) => { const done = i % 2 === 0 && s.steps > 1 ? Math.ceil(s.steps / 2) : s.steps, full = done >= s.steps;
      return html`<td class="${full ? 'gb-done' : ''}"><span class="gb-cell"><span class="gb-num">${full ? '✅' : `${done}/${s.steps}`}</span>${bar(done, s.steps)}${!full ? html`<span class="chip-s warn">${ico('✍️', { size: 18 })} 1</span>` : ''}</span></td>`; };
    return html`<p class="small gb-sample-cap"><b>${t('progress.gradebook.sampleCap')}</b></p><div class="gbwrap" tabindex="0" role="region" aria-label="${t('progress.gradebook.sampleCap')}"><table class="tbl gradebook gb-sample-tbl">
      <thead><tr><th scope="col" class="gb-name">${t('school.people.name')}</th>${cols.map(s => html`<th scope="col"><span dir="auto">${s.title}</span></th>`)}<th scope="col" class="gb-sum">${t('gradebook.workDone')}</th><th scope="col" class="gb-sum">${t('gradebook.score')}</th></tr></thead>
      <tbody><tr class="gb-sample"><th scope="row" class="gb-name"><i>${t('progress.lesson.sampleName')}</i></th>${cols.map(cell)}<td class="gb-all"><b>80%</b></td><td class="gb-all gb-scorecell">${scoreCell(t, { earned: 9, possible: 10, pct: 90 })}</td></tr></tbody></table></div>`;
  };
  const body = html`
  ${gb.lessons.length && gb.students.length ? html`<div class="row gb-tools" id="gb"><details class="gbhelp" data-open-wide><summary>ⓘ ${t('cs.standards.legend.h')}</summary><div class="small muted gbhelp-text"><p>${t('progress.gradebook.text')}</p><p><b>${t('gradebook.workDone')}:</b> ${t('gradebook.help.workDone')}</p><p><b>${t('gradebook.score')}:</b> ${t('gradebook.help.score')} ${t('gradebook.help.scoreGames')}</p><p><b>${ico('⏰', { size: 18 })} ${t('lessons.class.late')}:</b> ${t('gradebook.help.late')} ${await zoneNote(t, c.school_id)}</p><p>${t('gradebook.help.names')}</p></div></details><a class="btn btn-sm" href="/class/${c.id}/progress.csv" download>${ico('⬇️', { size: 18 })} ${t('progress.gradebook.csv')}</a></div>` : ''}
  ${toReview.length ? html`<p class="notice gb-review" id="to-review">${ico('✍️', { size: 18 })} <b>${t('progress.gradebook.toReviewList')}</b> ${toReview.map((r, i) => html`${i ? ' · ' : ''}<a href="/class/${c.id}/progress/${r.cl}#answers" dir="auto">${t('progress.gradebook.reviewLink', { title: r.title, count: r.n })}</a>`)}</p>` : ''}
  ${!gb.lessons.length ? html`<section class="panel">${emptyState({ emoji: '🎮', title: t('folders.classEmpty'), text: t('folders.progressEmptyText') })}${await sampleTable()}<p class="small muted gb-empty-what">${t('progress.gradebook.emptyWhat')}</p></section>`
    : !gb.students.length ? html`<section class="panel">${emptyState({ emoji: '👩‍🎓', title: t('progress.gradebook.noStudents'), text: t('progress.gradebook.noStudentsText') })}${await sampleTable()}<p class="small muted gb-empty-what">${t('progress.gradebook.emptyWhat')}</p></section>`
    : html`<section class="panel">${gb.students.length > 8 ? nameFilter(t, 'gb-lessons') : ''}${table}<p class="small muted gb-key"><span>${ico('✅', { size: 18 })} ${t('progress.key.done')}</span><span><span class="pbar"><span style="width:60%"></span></span> ${t('progress.key.steps')}</span><span class="gb-late-key">${ico('⏰', { size: 18 })} ${t('progress.key.late')}</span><span>${ico('🎯', { size: 18 })} ${t('gradebook.key.score')}</span><span>${ico('✍️', { size: 18 })} ${t('progress.key.toRead')}</span>${gb.anyRubric ? html`<span>${ico('📏', { size: 18 })} ${t('rubrics.gradebook.key')}</span>` : ''}</p></section>`}`;
  // Courses: per-student completion status, step progress and recorded check scores for every registered
  // course, for this class's students only (the same roster the gradebook above is built from, and the
  // route's own class gate decides who may look). One panel per course in the shared registry, so a
  // course that joins it later (Number Quest) appears here with no extra plumbing.
  // While the courses are hidden (COURSES off, services/game-focus.js) only a course this class has begun keeps its panel.
  const courseRows = new Map(gb.students.length ? await Promise.all(
    C.COURSES.map(async course => [course.slug, await C.classCourseProgress(gb.students, C.getCourse(course.slug))])
  ) : []);
  const shownCourses = C.COURSES.filter(course => courseRows.has(course.slug) && (!coursesHidden() || courseRows.get(course.slug).some(r => r.status !== 'not-started')));
  const coursePanels = gb.students.length ? shownCourses.map(course => {
    const rows = courseRows.get(course.slug);
    const dot = s => (s.complete ? '✅' : s.row ? '🟡' : '⚪');
    const started = rows.filter(r => r.status !== 'not-started').length;
    // Each band a student worked in has its own status and count, named (a finished Explorer stays "Completed ·
    // Explorer" after the student moves on to Pro, and Pro's own count starts at 0): never one status for the course.
    const bandOf = b => { try { return bandName(t, b); } catch { return String(b); } };
    const bandStatus = r => (r.bands && r.bands.length ? html`${r.bands.map((b, i) => html`${i ? html`<br>` : ''}${statusChip(b)} <span class="small">· ${bandOf(b.band)}</span>`)}` : statusChip(r));
    const bandCounts = r => (r.bands && r.bands.length ? html`${r.bands.map(b => html`<span class="small muted cp-band">${t('courses.band.stepsDone', { band: bandOf(b.band), n: b.done, total: b.total })}</span>`)}` : '');
    const statusChip = r => (r.status === 'completed' ? html`<span class="chip-s">${ico('✅', { size: 18 })} ${t('progress.courses.completed')}</span>` : r.status === 'in-progress' ? html`<span class="chip-s warn">${t('progress.courses.inProgress')}</span>` : html`<span class="muted">${t('progress.status.none')}</span>`);
    return html`<details class="panel coursepanel" id="course-${course.slug}" ${started ? raw('open') : ''}><summary><h2>${course.emoji} ${t(`${course.key}.title`)}</h2><span class="small muted">${t('progress.courses.started', { started, total: rows.length })}</span></summary>
    <div class="gbwrap" tabindex="0" role="region" aria-label="${t(`${course.key}.title`)}"><table class="tbl gradebook cptable">
      <thead><tr><th scope="col" class="gb-name">${t('school.people.name')}</th><th scope="col">${t('progress.courses.status')}</th><th scope="col">${t('progress.courses.steps')}</th><th scope="col">${t('progress.courses.checks')}</th><th scope="col">${t('progress.courses.perStep')}</th></tr></thead>
      <tbody>${rows.map(r => html`<tr><th scope="row" class="gb-name"><span class="pp">${avatar(r.user, 28)}${staffStudentName(r.user)}</span></th>
        <td data-label="${t('progress.courses.status')}">${bandStatus(r)}</td>
        <td data-label="${t('progress.courses.steps')}"><span class="gb-num">${r.done}/${r.total}</span>${bar(r.done, r.total)}${bandCounts(r)}</td>
        <td data-label="${t('progress.courses.checks')}">${r.maxScore ? html`<span class="gb-num">${r.score}/${r.maxScore}</span>` : html`<span class="muted">–</span>`}</td>
        <td class="cp-steps" data-label="${t('progress.courses.perStep')}">${r.list.length ? html`<span>${r.list.map(s => html`<span title="${s.step.n} ${s.step.title} — ${s.complete ? t('progress.courses.stepDone') : s.row ? t('progress.courses.stepStarted') : t('progress.status.none')}">${dot(s)}</span>`)}</span>` : html`<span class="muted">–</span>`}</td></tr>`)}</tbody></table></div>
    <p class="small muted">${t('progress.courses.note')}</p></details>`;
  }) : '';
  // Grammar Lab (behind GRAMMAR_LAB, for a teacher it lets in): once the class has been given Grammar Lab work, a panel
  // with how many started and the way to its grid (routes/grammar-lab-teach.js).
  let glPanel = '';
  if (await GLA.canView(req.user, c)) { const g = await GLA.classGrid(c); if (g.assignments) glPanel = GLV.progressPanel({ t, c, g }); }
  // Typing Zoo: each student's typing progress from the game's own save (services/typing.js), so practice at home and in
  // free play counts too. Shown once a student in this class has finished a typing lesson.
  const typing = gb.students.length ? await TY.classTyping(gb.students) : null;
  const typingStarted = typing ? typing.rows.filter(r => r.typing).length : 0;
  const typingGoal = typingStarted ? await TY.getGoal(c.id) : null;
  const canGoal = typingStarted && !c.archived_at && (await S.canManageClass(req.user, c));
  const metGoal = typingGoal && typingGoal.wpm ? typing.rows.filter(r => TY.meetsGoal(r.typing, typingGoal)).length : 0;
  // A student's best timed test (speed, accuracy, length) and, with a class goal, whether a test has met it.
  const testCell = x => {
    if (!x.bestTest) return html`<span class="muted" title="${t('progress.typing.noTest')}">–</span>`;
    const met = TY.meetsGoal(x, typingGoal);
    return html`<span class="ty-test" dir="ltr"><b>${t('progress.typing.wpm', { n: x.bestTest.wpm })}</b> <span class="small muted">${x.bestTest.acc}% · ${t('progress.typing.minutes', { n: x.bestTest.min })}</span></span>${met === true ? html`<span class="chip-s ty-goal">${ico('✅', { size: 18 })} ${t('progress.typing.goalMet')}</span>` : met === false ? html`<span class="chip-s warn ty-goal">${t('progress.typing.goalNotYet')}</span>` : ''}`;
  };
  const goalForm = canGoal ? html`<form class="ty-goalform" data-api="/api/class/${c.id}/typing-goal" data-reload novalidate>
      <b>${t('progress.typing.goalH')}</b>
      <label>${t('progress.typing.goalWpm')} <input class="input" type="number" name="wpm" min="${TY.GOAL_LIMITS.wpm[0]}" max="${TY.GOAL_LIMITS.wpm[1]}" inputmode="numeric" value="${typingGoal && typingGoal.wpm ? typingGoal.wpm : ''}"></label>
      <label>${t('progress.typing.goalAcc')} <input class="input" type="number" name="acc" min="${TY.GOAL_LIMITS.acc[0]}" max="${TY.GOAL_LIMITS.acc[1]}" inputmode="numeric" value="${typingGoal ? typingGoal.acc : 90}"></label>
      <label>${t('progress.typing.goalMins')} <input class="input" type="number" name="mins" min="${TY.GOAL_LIMITS.mins[0]}" max="${TY.GOAL_LIMITS.mins[1]}" inputmode="numeric" value="${typingGoal && typingGoal.mins ? typingGoal.mins : ''}"></label>
      <span class="ty-unlock"><b>${t('progress.typing.unlockH')}</b>
        <label>${t('progress.typing.goalAcc')} <input class="input" type="number" name="unlockAcc" min="0" max="100" inputmode="numeric" value="${typingGoal && typingGoal.unlockAcc ? typingGoal.unlockAcc : ''}"></label>
        <label>${t('progress.typing.goalWpm')} <input class="input" type="number" name="unlockWpm" min="0" max="120" inputmode="numeric" value="${typingGoal && typingGoal.unlockWpm ? typingGoal.unlockWpm : ''}"></label></span>
      <button class="btn btn-sm" type="submit">${t('progress.typing.goalSave')}</button>
      <span class="small muted">${t('progress.typing.goalHint')}</span><p class="err form-err" aria-live="polite"></p></form>` : '';
  const typingPanel = typingStarted ? html`<details class="panel coursepanel" id="typing" open><summary><h2>${ico('⌨️', { size: 28 })} ${t('progress.typing.title')}</h2><span class="small muted">${t('progress.typing.started', { started: typingStarted, total: typing.rows.length })}${typingGoal && typingGoal.wpm ? html` · ${t('progress.typing.goalSummary', { wpm: typingGoal.wpm, acc: typingGoal.acc, met: metGoal, total: typing.rows.length })}` : ''}${typingGoal && typingGoal.mins ? html` · ${t('progress.typing.dailySummary', { n: typingGoal.mins })}` : ''}${typingGoal && (typingGoal.unlockAcc || typingGoal.unlockWpm) ? html` · ${t('progress.typing.unlockSummary', { what: [typingGoal.unlockAcc ? `${typingGoal.unlockAcc}%` : '', typingGoal.unlockWpm ? t('progress.typing.wpm', { n: typingGoal.unlockWpm }) : ''].filter(Boolean).join(', ') })}` : ''}</span></summary>
    ${goalForm}
    <div class="gbwrap" tabindex="0" role="region" aria-label="${t('progress.typing.title')}"><table class="tbl gradebook cptable" id="typing-table">
      <thead><tr><th scope="col" class="gb-name">${t('school.people.name')}</th><th scope="col">${t('progress.typing.lessons')}</th><th scope="col">${t('progress.typing.next')}</th><th scope="col">${t('progress.typing.bestTest')}</th><th scope="col">${t('progress.typing.acc')}</th><th scope="col">${t('progress.typing.tricky')}</th><th scope="col">${t('progress.typing.pets')}</th><th scope="col">${t('progress.typing.last')}</th></tr></thead>
      <tbody>${typing.rows.map(({ user, typing: x }) => html`<tr><th scope="row" class="gb-name"><span class="pp">${avatar(user, 28)}${staffStudentName(user, { href: studentHref(c, user) })}</span></th>
        ${x ? html`<td data-label="${t('progress.typing.lessons')}"><span class="ty-lessons" dir="ltr"><span class="ty-lessons-top"><b>${x.done}/${x.total}</b><span class="ty-stars" title="${t('progress.typing.stars', { n: x.stars, max: x.done * 3 })}">★ ${x.stars}/${x.done * 3}</span></span>${bar(x.done, x.total)}</span></td>
          <td data-label="${t('progress.typing.next')}">${x.next ? t('progress.typing.lessonN', { n: x.next }) : html`${ico('✅', { size: 18 })} ${t('progress.typing.allDone')}`}</td>
          <td data-label="${t('progress.typing.bestTest')}">${testCell(x)}</td>
          <td data-label="${t('progress.typing.acc')}"><span dir="ltr">${x.acc}%</span></td>
          <td data-label="${t('progress.typing.tricky')}">${x.tricky.length ? html`<span dir="ltr">${x.tricky.map((k, i) => html`${i ? ' ' : ''}<kbd class="ty-key" title="${t('progress.typing.missed', { pct: k.pct })}">${k.key}</kbd>`)}</span>` : html`<span class="muted">–</span>`}</td>
          <td data-label="${t('progress.typing.pets')}"><span dir="ltr">${x.pets}</span></td>
          <td data-label="${t('progress.typing.last')}">${x.last ? f.day(x.last, SHORT) : '–'}<span class="small muted ty-time" title="${t('progress.typing.time')}">${t('progress.typing.thisWeek', { n: x.week })} · ${t('progress.typing.minutes', { n: x.minutes })} ${t('progress.typing.inAll')}</span>${TY.daysMet(x, typingGoal) === null ? '' : html`<span class="chip-s ty-goal${TY.daysMet(x, typingGoal) >= 3 ? '' : ' warn'}" title="${t('progress.typing.daysTitle', { n: typingGoal.mins })}">${t('progress.typing.daysMet', { n: TY.daysMet(x, typingGoal) })}</span>`}</td>`
          : html`<td colspan="7" class="muted">${t('progress.typing.notYet')}</td>`}</tr>`)}</tbody></table></div>
    <p class="small muted">${t('progress.typing.note')}${!c.archived_at && (await S.teaches(req.user, c.id)) ? html` <a href="/teach/assign?id=${typing.game.id}&amp;class=${c.id}">${t('progress.typing.assign')}</a>` : ''}</p></details>` : '';
  // Oomba Live: the class's recent live games (results open from here; students' scores are in the saved run).
  // Part 3: a team row for team runs, "Teams for live games" (the class teams editor: live-class-teams.js) and, with
  // LIVE_SAVE_SUPPORT, how many students have saved support (counts only here) with Clear.
  const runs = liveOn() ? await liveRuns(c.id, 8) : [];
  // Each student's result in those games (services/scores.js classLive: the class's own signed-in students, never a guest).
  const live = runs.length && gb.students.length ? await SC.classLive(c.id, 8) : { runs: [], by: new Map() };
  const liveTable = live.runs.length ? html`<h3 id="gb-live-h">${t('gradebook.live.title')}</h3><p class="small muted">${t('gradebook.live.hint')}</p>
    <div class="gbwrap" tabindex="0" role="region" aria-labelledby="gb-live-h"><table class="tbl gradebook gb-livetbl" id="gb-live">
    <thead><tr><th scope="col" class="gb-name">${t('school.people.name')}</th>${live.runs.map(r => html`<th scope="col"><a href="/live/results/${r.id}" dir="auto">${r.title || t('live.results.title')}</a><span class="gb-dates"><span class="nw">${f.day(r.ended_at, SHORT)}</span>${r.linked ? html`<span class="chip-s" title="${t('gradebook.live.linked')}">${ico('📚', { size: 18 })}<span class="sr-only"> ${t('gradebook.live.linked')}</span></span>` : ''}</span></th>`)}</tr></thead>
    <tbody>${gb.students.map(p => html`<tr><th scope="row" class="gb-name"><span class="pp">${avatar(p, 28)}${staffStudentName(p, { href: studentHref(c, p) })}</span></th>${live.runs.map(r => html`<td>${liveCell(t, live.by, r, p)}</td>`)}</tr>`)}</tbody></table></div>
    <p class="small muted gb-key"><span><b dir="ltr">7/10</b> ${t('gradebook.live.keyRight')}</span><span>${ico('✓', { size: 18 })} ${t('gradebook.live.keyPlayed')}</span><span>– ${t('gradebook.live.keyAbsent')}</span><span>${ico('📚', { size: 18 })} ${t('gradebook.live.linked')}</span></p>` : '';
  // Live games history (owner, 18 Nov 2026): the class's past live games, their results table and saved support data.
  // The teams editor is on the Students tab (classTeamsSection).
  const presets = runs.some(r => r.teams) ? presetsFor(t) : [];
  const runTeams = r => { try { const x = r.teams ? JSON.parse(r.teams) : null; return x && Array.isArray(x.list) ? x.list : []; } catch { return []; } };
  const teacher = await S.teaches(req.user, c.id);
  const sup = teacher ? await liveSupport(c.id) : [];
  // A live game open for this class right now (hosted from the class, Live or Oomba's chat): its trace here before it
  // ends; its results join the list once it is played and ended (chat audit 3: "No live games" while one was open).
  const openRun = liveOn() && teacher ? liveOpenFor(c.id) : null;
  const openLine = openRun ? html`<p class="notice" id="live-open">${ico('🟢', { size: 18 })} <span dir="auto">${t('folders.liveOpenNow', { title: openRun.title || t('live.results.title') })}</span>${liveRoleOf(openRun, req.user.id) ? html` <a href="/live/host/${encodeURIComponent(openRun.id)}">${t('folders.liveOpenHost')}</a>` : ''}</p>` : '';
  const livePanel = runs.length || sup.length || openRun || (teacher && liveOn()) ? html`<section class="panel" id="live-games" aria-labelledby="live-games-h"><h2 id="live-games-h">${ico('📡', { size: 28 })} ${t('folders.liveHistory')}</h2>
    ${openLine}${runs.length ? html`<ul class="plain">${runs.map(r => isEmptyRun(r) ? html`<li class="lv-run-empty"><span dir="auto">${r.title || t('live.results.title')}</span> <span class="small muted">${f.day(r.ended_at)} · ${t('folders.liveEndedEmpty')}</span></li>` : html`<li><a href="/live/results/${r.id}" dir="auto">${r.title || t('live.results.title')}</a> <span class="small muted">${f.day(r.ended_at)} · ${t('live.results.playersCount', { count: r.players })}</span>${runTeams(r).length ? html` <span class="lv-run-teams" aria-label="${t('live.team.heading')}">${runTeams(r).sort((a, b) => (a.rank || 99) - (b.rank || 99)).map(x => presets[x.p] ? html`<span class="lv-team-chip lv-team-chip-sm" style="--team:${presets[x.p].color};--team-ink:${presets[x.p].ink}" title="${presets[x.p].name}"><span aria-hidden="true">${presets[x.p].icon}</span><span class="sr-only">${presets[x.p].name}</span></span>` : '')}</span>` : ''}</li>`)}</ul>`
      : openRun ? '' : html`<p class="muted">${t('folders.liveHistoryNone')}</p>${liveOn() && (await liveCanHost(req.user)) && !c.archived_at ? html`<p><a class="btn" href="/live?class=${c.id}">${ico('📡', { size: 18 })} ${t('live.entry.host')}</a></p>` : ''}`}
    ${liveTable}
    ${sup.length ? html`<section class="lv-class-support" id="lv-class-support"><h3>${t('live.dash.support')}</h3><p class="small">${t('live.support.count', { count: sup.length })}</p>
      <form class="lv-inline" data-api="/api/live/classes/${c.id}/support" data-method="DELETE" data-reload data-confirm="${t('live.support.clearConfirm')}"><button class="btn btn-sm" type="submit">${t('live.support.clear')}</button><p class="err form-err" aria-live="polite"></p></form></section>` : ''}
  </section>` : '';
  // Also played (services/also-played.js): the Learn games each student played on their own while in this class (this
  // page is the class's staff's only: loadClass).
  const alsoPanel = gb.students.length ? alsoPlayedPanel({ t, f, students: gb.students, played: await alsoPlayed(c.id), hrefOf: p => studentHref(c, p) }) : '';
  // Jump chips to the sections below the gradebook (only the ones on this page).
  const nav = gb.students.length ? jumpNav(t, [gb.lessons.length ? ['gb', `🎮 ${t('school.classTabs.games')}`] : null, ...shownCourses.map(course => [`course-${course.slug}`, `${course.emoji} ${t(`${course.key}.title`)}`]), typingPanel ? ['typing', `⌨️ ${t('progress.typing.title')}`] : null, alsoPanel ? ['also-played', `🎮 ${t('progress.alsoPlayed.title')}`] : null, livePanel ? ['live-games', `📡 ${t('folders.liveHistory')}`] : null]) : '';
  // Homeroom teachers (step 2c): the Classroom tab's calm overview of the last weeks, above everything that was here.
  const overview = await classroomOverview(req, c);
  await page(req, res, { title: `${t('progress.gradebook.title')} · ${c.name}`, active: 'classes', body: html`${await classHeader(req, c, 'progress')}${overview}${nav}${body}${coursePanels}${glPanel}${typingPanel}${alsoPanel}${livePanel}`,
    head: overview ? raw(`${CSS}<link rel="stylesheet" href="/css/homeroom-overview.css?v=${VERSION}">`) : CSS, ...(await classBack(req, c)), scripts: ['/js/schools.js', ...(overview ? ['/js/homeroom-overview.js'] : [])] });
});

/** Typing Zoo class goal (services/typing.js): { wpm, acc }; an empty speed clears it. The class's own teachers and school
 *  admins (canManageClass) only, never an archived class. */
router.post('/api/class/:id/typing-goal', requireUser, rateLimit('typing-goal', 60, 3600e3), async (req, res) => {
  const c = await S.getClass(String(req.params.id));
  if (!c || !(await S.canManageClass(req.user, c))) return res.status(404).json({ error: req.t('lessons.errors.notFound') });
  if (c.archived_at) return res.status(400).json({ error: req.t('progress.typing.goalArchived') });
  const x = req.body || {};
  const goal = await TY.setGoal(c.id, { wpm: x.wpm, acc: x.acc, mins: x.mins, unlockAcc: x.unlockAcc, unlockWpm: x.unlockWpm });
  res.json({ ok: true, goal, toast: req.t(goal ? 'progress.typing.goalSaved' : 'progress.typing.goalCleared') });
});

/** CSV: one row per student, one column per lesson (steps done of total, '–' before it opens, "Not assigned" for a student
 *  a lesson assigned to some students leaves out: their other columns for it stay empty), then Work done (the same
 *  figure as the page: lessons that haven't opened are left out). The name columns are the roster name and the student's
 *  Oomba Academy name (the one shown in games). */
router.get('/class/:id/progress.csv', requireUser, async (req, res) => {
  const c = await checkPage(req, res); if (!c) return;
  const t = req.t;
  const gb = await P.classProgress(c.id);
  const cell = v => { const s = String(v == null ? '' : v); return /[",\n;]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };
  // Rubric points (services/rubrics.js): for each lesson with a rubric, "points/most" and the percentage; then the total.
  const rb = gb.lessons.map(l => !!l.hasRubric || gb.students.some(p => p.cells[gb.lessons.indexOf(l)].maxPoints > 0));
  const anyRb = rb.some(Boolean);
  // Quiz scores (% right, checked by the site): a column after each lesson that has a quiz step, then the mean of all.
  const qz = gb.lessons.map((l, i) => !!l.hasQuiz || gb.students.some(p => p.cells[i].quiz !== null));
  const anyQz = qz.some(Boolean);
  const head = gb.lessons.flatMap((l, i) => [l.title, ...(qz[i] ? [t('progress.csv.quiz', { title: l.title })] : []), ...(rb[i] ? [t('rubrics.csv.points', { title: l.title }), t('rubrics.csv.percent', { title: l.title })] : [])]);
  // New columns go at the end, so a spreadsheet built on the older ones keeps working: the Score (percent, then points),
  // each lesson's score and whether it was late, then each live game (right/asked; "played" when there was nothing to mark).
  const scored = gb.lessons.map((l, i) => gb.students.some(p => p.cells[i].score)), dated = gb.lessons.map(l => !!l.due_at);
  // how many of a lesson's game scores came after the teacher showed an answer: only for lessons where that happened
  const helped = gb.lessons.map((l, i) => gb.students.some(p => p.cells[i].helped > 0));
  const live = liveOn() ? await SC.classLive(c.id, 8) : { runs: [], by: new Map() };
  const tail = [t('gradebook.score'), t('gradebook.csv.points'), t('gradebook.csv.lateCount'),
    ...gb.lessons.flatMap((l, i) => [...(scored[i] ? [t('gradebook.csv.scoreCol', { title: l.title })] : []), ...(dated[i] ? [t('gradebook.csv.lateCol', { title: l.title })] : [])]),
    ...live.runs.map(r => t('gradebook.csv.live', { title: r.title || t('live.results.title'), date: req.fmt.day(r.ended_at, SHORT) })),
    ...gb.lessons.flatMap((l, i) => (helped[i] ? [t('gradebook.csv.helpedCol', { title: l.title })] : []))];
  const tailOf = p => [p.score ? `${p.score.pct}%` : '–', p.score ? SC.pointsText(p.score.earned, p.score.possible) : '', p.lateCount,
    ...p.cells.flatMap((x, i) => [...(scored[i] ? [x.score ? `${x.score.pct}%` : ''] : []), ...(dated[i] ? [lateKind(x) ? t(`gradebook.csv.${lateKind(x)}`) : ''] : [])]),
    ...live.runs.map(r => { const k = `${r.id}:${p.id}`; if (!live.by.has(k)) return ''; const x = live.by.get(k); return x ? `${x.right}/${x.total}` : t('gradebook.live.keyPlayed'); }),
    ...p.cells.flatMap((x, i) => (helped[i] ? [x.helped || ''] : []))];
  const lines = [[t('school.people.name'), t('school.people.username'), ...head, t('gradebook.workDone'), ...(anyQz ? [t('progress.csv.quizAll')] : []), ...(anyRb ? [t('rubrics.csv.totalPoints'), t('rubrics.csv.totalPercent')] : []), ...tail].map(cell).join(',')];
  for (const p of gb.students) {
    const cols = p.cells.flatMap((x, i) => [x.na ? t('gradebook.notAssigned') : x.locked ? '–' : x.practice ? t('gradebook.grade.practiceCsv', { done: x.done, total: x.total }) : x.completion ? t(x.total && x.done >= x.total ? 'gradebook.grade.done' : 'gradebook.grade.notDone') : `${x.done}/${x.total}`, ...(qz[i] ? [x.quiz !== null ? `${x.quiz}%` : ''] : []), ...(rb[i] ? (x.maxPoints > 0 ? [R.pointsText(x.points, x.maxPoints), `${R.percent(x.points, x.maxPoints)}%`] : ['', '']) : [])]);
    lines.push([nameOf(p), p.username, ...cols, overallOf(p) || '', ...(anyQz ? [p.quiz !== null ? `${p.quiz}%` : ''] : []), ...(anyRb ? (p.rubric ? [R.pointsText(p.rubric.points, p.rubric.max), `${p.rubric.pct}%`] : ['', '']) : []), ...tailOf(p)].map(cell).join(','));
  }
  const file = `${c.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'class'}-progress.csv`;
  res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="progress.csv"; filename*=UTF-8''${encodeURIComponent(file)}`).send(`﻿${lines.join('\r\n')}\r\n`);
});

/** One lesson, under the class tabs: every student × every step, then the written answers with feedback forms. */
router.get('/class/:cid/progress/:clid', requireUser, async (req, res) => {
  const c = await checkPage(req, res); if (!c) return;
  const lp = await P.lessonProgress(req.params.clid);
  if (!lp || lp.cl.class_id !== c.id) return await no(req, res);
  const t = req.t, f = req.fmt;
  const l = await L.getLesson(lp.cl.lesson_id);
  // A Story Library book (routes/library.js): who read it, Read to me or on their own, the score, the hardest question.
  if (l.kind === 'story') { if (await L.storyResults(req, res, c, lp.cl)) return; return await storyResults(req, res, c, lp.cl, l); }
  const doneN = lp.students.filter(p => p.total && p.done >= p.total).length;
  const toRead = lp.students.reduce((n, p) => n + p.toRead, 0);
  const lateFor = L.isOpen(lp.cl) && L.dueState(lp.cl) === 'late' ? p => p.done < p.total : () => false;
  // Finished, but with a step first done after the due day ended (the school's time zone): "Done late".
  const doneLate = p => p.total > 0 && p.done >= p.total && p.lateSteps > 0;
  const lateStep = x => !!(x && x.status === 'done' && lp.lateFrom !== null && x.done_at >= lp.lateFrom);
  // Rubric marks (CS Quest P11): question and build steps may carry a rubric (lesson_steps.rubric); the teacher gives 0-3
  // per line, kept one character per line in step_progress.marks.
  const rubricOf = s => (L.RUBRIC_KINDS.includes(s.kind) ? L.rubricOf(s) : []);
  // Library rubrics (services/rubrics.js): on a question or build step (rubric_id) and on the whole lesson (lessons.rubric_id).
  const libCache = new Map();
  const libRubric = async id => { if (!id) return null; if (!libCache.has(id)) libCache.set(id, await R.getRubric(id)); return libCache.get(id); };
  const stepRubric = async s => (R.STEP_KINDS.includes(s.kind) ? await libRubric(s.rubric_id) : null);
  const scores = await R.scoresIn(lp.cl.id);
  const scoreOf = (p, stepId) => scores.get(`${p.id}:${stepId}`) || null;
  // A score shows its points only while it counts (the step still has the rubric it was given with) and has a level picked.
  const shown = (sc, stepOrNull) => (sc && R.scoreCounts(sc, R.rubricIdFor(l, stepOrNull)) && R.scoredOf(sc).n ? sc : null);
  const pointsChip = (sc, stepOrNull = null) => { const x = shown(sc, stepOrNull); return x ? html`<span class="chip-s st-pts" dir="ltr" title="${totalText(t, x)}">${ico('📏', { size: 18 })} ${R.pointsText(x.points, x.max_points)}</span>` : ''; };
  const marksChip = x => html`<span class="chip-s st-marks" title="${t('cs.review.marksTitle', { marks: marksText(x.marks) })}" dir="ltr">${ico('📏', { size: 18 })} ${marksText(x.marks)}</span>`;
  const icon = async (s, x) => {
    if (!x) return html`<span class="st-none" title="${t('progress.status.none')}">–</span><span class="sr-only">${t('progress.status.none')}</span>`;
    const isDone = x.status === 'done';
    const reviewed = x.reviewed_at ? t('progress.lesson.read') : t('progress.lesson.new');
    // A quiz the site checked: how many were right and the % (the same figure the student saw).
    const qz = s.kind === L.QUIZ_KIND || s.kind === L.MANIP_KIND || L.HANDIN_KINDS.includes(s.kind) ? P.quizResult(x) : null;
    const extra = qz ? html`<span class="st-score st-quiz" title="${t('progress.lesson.quizScore', qz)}"><span dir="ltr" aria-hidden="true">${qz.right}/${qz.total} · ${qz.pct}%</span><span class="sr-only">${t('progress.lesson.quizScore', qz)}</span></span>`
      : s.kind === 'game' && x.score !== null ? html`<span class="st-score" dir="ltr">${f.int(x.score)}${x.status === 'done' && x.outof > 0 ? `/${f.int(x.outof)}` : ''}${x.label && x.label !== 'won' && !P.codedLabel(x.label) ? ` ${x.label}` : ''}</span>${P.codedLabel(x.label) ? html`<span class="st-fixes small muted" dir="auto">${P.scoreLabel(t, x.label)}</span>` : ''}${x.helped ? html`<span class="st-helped" title="${t('progress.lesson.helped')}">${ico('👀', { size: 18 })}<span class="sr-only">${t('progress.lesson.helped')}</span></span>` : ''}`
      : s.kind === 'question' && x.answer ? html`<span class="${x.reviewed_at ? 'st-read' : 'chip-s warn'}" title="${reviewed}"><span aria-hidden="true">${x.reviewed_at ? '✔️' : '✍️'}</span><span class="sr-only">${reviewed}</span></span>` : '';
    const marks = x.marks && rubricOf(s).length ? html`<span class="st-marks" title="${t('cs.review.marksTitle', { marks: marksText(x.marks) })}" dir="ltr">${marksText(x.marks)}</span>` : '';
    // A game step ticked "I've played it" with no play recorded here (no time, no score): ☑️ "marked done", never the
    // same ✅ as real play. Real play shows how long ("4 min").
    const selfMarked = isDone && s.kind === 'game' && !(await P.hostedLive(s)) && x.score === null && !(x.seconds > 0);
    const played = s.kind === 'game' && x.seconds >= 60 ? html`<span class="st-time small muted">${t('progress.lesson.minutes', { count: Math.round(x.seconds / 60) })}</span>` : '';
    if (selfMarked) return html`<span class="st-done st-self" title="${t('progress.lesson.selfMarked')}">${ico('☑️', { size: 18 })}</span><span class="sr-only">${t('progress.lesson.selfMarked')}</span>${marks}`;
    const sc = (await stepRubric(s)) ? shown(scoreOf({ id: x.user_id }, s.id), s) : null;
    return html`<span class="${isDone ? 'st-done' : 'st-started'}" title="${isDone ? t('progress.status.done') : t('progress.status.started')}">${isDone ? '✅' : '◐'}</span><span class="sr-only">${isDone ? t('progress.status.done') : t('progress.status.started')}</span>${extra}${played}${marks}${sc ? html`<span class="st-marks" dir="ltr">${R.pointsText(sc.points, sc.max_points)}</span>` : ''}`;
  };
  const hasGame = await someAsync(lp.steps, async s => s.kind === 'game' && !(await P.hostedLive(s)));
  const anyHelped = lp.students.some(p => p.cells.some(x => x && x.helped));
  const games_ = new Map(await Promise.all(
    lp.steps.filter(s => s.kind === 'build').flatMap(s => lp.students.map(p => p.cells[lp.steps.indexOf(s)])).filter(x => x && x.game_id).map(async x => [x.game_id, await games.getGame(x.game_id)])
  ));
  const questions = lp.steps.map((s, i) => ({ s, i })).filter(({ s }) => s.kind === 'question');
  const fullSteps = await L.steps(l.id);
  /** Is p the first student in a step's sorted list whose work still needs reviewing? (Their rubric fields start open.) */
  const firstOpen = (list, p) => { const f0 = list.find(({ x }) => !x.reviewed_at); return !!f0 && f0.p.id === p.id; };
  const byReview = (a, b) => (!!a.x.reviewed_at - !!b.x.reviewed_at) || (b.x.updated_at - a.x.updated_at);
  // The rubric's radios (one row per line, '–' = not marked) and "Also mark these teammates" (the other students of the class).
  const rubricFields = (s, x, p) => {
    const rub = rubricOf(s); if (!rub.length) return '';
    const mates = lp.students.filter(o => o.id !== p.id);
    return html`<div class="rubric" role="group" aria-label="${t('cs.review.rubric')}">
      ${rub.map((line, i) => { const cur = (x && x.marks && x.marks[i]) || '-'; return html`<fieldset class="rubric-line"><legend><b dir="auto">${line.line}</b>${line.ids && line.ids.length ? html` <span class="small muted" lang="en" dir="ltr">${line.ids.join(', ')}</span>` : ''}</legend>
        <div class="rubric-opts">${['-', '0', '1', '2', '3'].map(v => html`<label class="${cur === v ? 'on' : ''}" title="${v === '-' ? t('cs.review.notMarked') : (line.levels && line.levels[+v]) || v}"><input type="radio" name="mark-${i}" value="${v}" ${cur === v ? raw('checked') : ''}><span>${v === '-' ? '–' : v}</span></label>`)}</div>
        ${line.levels && line.levels.length ? html`<p class="small muted rubric-levels" dir="auto">${line.levels.map((d, k) => html`${k ? ' · ' : ''}<b>${k}</b> ${d}`)}</p>` : ''}</fieldset>`; })}
      ${mates.length ? html`<details class="rubric-also"><summary class="small">${ico('👥', { size: 18 })} ${t('cs.review.alsoMark')}</summary><p class="small muted">${t('cs.review.alsoMarkHint')}</p>
        <div class="rubric-mates">${mates.map(o => html`<label class="chk"><input type="checkbox" name="alsoMark" value="${o.id}"> ${nameOf(o)}</label>`)}</div></details>` : ''}</div>`;
  };
  // A library rubric's scoring fields fold away per card (a class of 30 × criteria × levels is very long on a phone): open
  // on the first card of the step that still needs review (open), and on a score from an older or other rubric.
  const stepScore = async (s, p, open) => {
    const rb = await stepRubric(s); if (!rb) return '';
    const sc = scoreOf(p, s.id), stale = sc && !R.sameRubric(sc, rb);
    return html`<details class="rb-fold" ${open || stale ? raw('open') : ''}><summary class="small"><b>${ico('📏', { size: 18 })} ${t('rubrics.score.label', { title: rb.title })}</b>${R.sameRubric(sc, rb) ? html` <span class="chip-s">${totalText(t, sc)}</span>` : ''}</summary>
      ${scoreFields(t, rb, sc, `rs-${s.id}-${p.id}`)}</details>`;
  };
  const reviewForm = async (s, x, p, open = false) => html`<form class="ac-form" data-api="/api/progress/${lp.cl.id}/${s.id}/${p.id}/review" data-reload novalidate>
    ${rubricFields(s, x, p)}
    ${await stepScore(s, p, open)}
    <label class="sr-only" for="fb-${s.id}-${p.id}">${t('progress.lesson.feedback')}</label>
    <textarea class="input" id="fb-${s.id}-${p.id}" name="feedback" rows="2" maxlength="2000" placeholder="${t('progress.lesson.feedbackPlaceholder')}">${x.feedback}</textarea>
    <div class="row"><button class="btn btn-primary btn-sm" type="submit">${x.reviewed_at ? `💬 ${t('progress.lesson.update')}` : `✔️ ${t('progress.lesson.send')}`}</button></div>
  </form>`;
  const answers = await Promise.all(questions.map(async ({ s, i }) => {
    const list = lp.students.map(p => ({ p, x: p.cells[i] })).filter(({ x }) => x && x.answer).sort(byReview);
    const q = fullSteps.find(x => x.id === s.id);
    return html`<section class="panel answers" aria-labelledby="q-${s.id}"><h2 id="q-${s.id}">${ico('✍️', { size: 28 })} ${t('progress.lesson.question', { n: i + 1 })}</h2>
      <p class="q-text" dir="auto">${q ? q.body : ''}</p>
      ${list.length ? html`<ul class="plain answerlist">${await Promise.all(
      list.map(async ({ p, x }) => html`<li class="answercard ${x.reviewed_at ? 'is-read' : ''}" id="a-${s.id}-${p.id}">
          <div class="ac-head"><span class="pp">${avatar(p, 28)}${staffStudentName(p)}</span><span class="small muted">${f.ago(x.updated_at)}</span>${x.reviewed_at ? html`<span class="chip-s">${ico('✔️', { size: 18 })} ${t('progress.lesson.read')}</span>` : html`<span class="chip-s warn">${ico('✍️', { size: 18 })} ${t('progress.lesson.new')}</span>`}${x.marks && rubricOf(s).length ? marksChip(x) : ''}${pointsChip((await stepRubric(s)) && scoreOf(p, s.id), s)}</div>
          <p class="ac-answer" dir="auto">${x.answer}</p>
          ${await reviewForm(s, x, p, firstOpen(list, p))}</li>`)
    )}</ul>` : html`<p class="muted">${t('progress.lesson.noAnswers')}</p>`}
    </section>`;
  }));
  // Build steps with a rubric (the capstone): every student with a row (started, handed in, or marked as a teammate).
  const builds = await Promise.all((await filterAsync(
    lp.steps.map((s, i) => ({ s, i })),
    async ({ s }) => s.kind === 'build' && (rubricOf(s).length || (await stepRubric(s)))
  )).map(async ({ s, i }) => {
    const list = lp.students.map(p => ({ p, x: p.cells[i] })).filter(({ x }) => x).sort(byReview);
    return html`<section class="panel answers" aria-labelledby="b-${s.id}"><h2 id="b-${s.id}">${ico('🛠️', { size: 28 })} ${s.title || t('lessons.kinds.build')}</h2>
      ${list.length ? html`<ul class="plain answerlist">${await Promise.all(
      list.map(async ({ p, x }) => { const g = x.game_id ? games_.get(x.game_id) : null; return html`<li class="answercard ${x.reviewed_at ? 'is-read' : ''}" id="a-${s.id}-${p.id}">
          <div class="ac-head"><span class="pp">${avatar(p, 28)}${staffStudentName(p)}</span>${x.updated_at ? html`<span class="small muted">${f.ago(x.updated_at)}</span>` : ''}${x.status === 'done' ? html`<span class="chip-s">${ico('📤', { size: 18 })} ${t('progress.student.handedInText')}</span>` : ''}${x.marks ? marksChip(x) : ''}${pointsChip((await stepRubric(s)) && scoreOf(p, s.id), s)}</div>
          ${g && g.status === 'published' && (await games.canView(req.user, g)) ? html`<p><a href="/g/${g.slug}">${ico('🎮', { size: 18 })} ${t('progress.lesson.openGame')}</a></p>` : ''}
          ${await reviewForm(s, x, p, firstOpen(list, p))}</li>`; })
    )}</ul>` : html`<p class="muted">${t('cs.review.noHandIns')}</p>`}
    </section>`;
  }));
  // Figures worksheets (services/figures-steps.js): how many got each question right (counts, never a ranking), each
  // student's answers in roster order, and "Show answers after the due date".
  const figs = lp.steps.map((s, i) => ({ s, i })).filter(({ s }) => s.kind === L.FIGURES_KIND).map(({ s, i }) => {
    const full = fullSteps.find(x => x.id === s.id) || s;
    const items = FS.itemsOf(full), rows = lp.students.map(p => p.cells[i]).filter(Boolean);
    const totals = FS.questionTotals(full, rows), handed = rows.filter(FS.handedIn).length;
    const cell = (p, k) => { const x = p.cells[i]; if (!FS.handedIn(x)) return html`<td><span class="muted" aria-hidden="true">–</span><span class="sr-only">${t('progress.status.none')}</span></td>`;
      const a = FS.answersOf(x, items.length)[k], right = x.marks[k] === '1';
      // A choice question's answer is the option's letter (its words as a tooltip and for screen readers).
      const pk = FS.isChoice(items[k]) ? FS.pickedOf(a, items[k]) : null;
      const shown = pk !== null ? html`<span dir="ltr" title="${items[k].choices[pk]}"><span aria-hidden="true">${String.fromCharCode(65 + pk)}</span><span class="sr-only">${String.fromCharCode(65 + pk)}) ${items[k].choices[pk]}</span></span>` : html`<span dir="ltr">${a || '–'}</span>`;
      return html`<td class="${right ? 'fs-ok' : 'fs-bad'}"><span aria-hidden="true">${right ? '✓' : '✗'}</span><span class="sr-only">${right ? t('figures.step.right') : t('figures.step.notRight')}</span> ${shown}</td>`; };
    return html`<section class="panel answers fs-results" id="fr-${s.id}" aria-labelledby="fr-h-${s.id}"><h2 id="fr-h-${s.id}">${ico('📐', { size: 28 })} ${s.title || t('lessons.kinds.figures')}</h2>
      <form class="fs-show" data-api="/api/progress/${lp.cl.id}/${s.id}/show-answers" data-reload novalidate>
        <label class="chk"><input type="checkbox" name="on" value="1" ${full.show_answers ? raw('checked') : ''} ${lp.cl.due_at ? '' : raw('disabled')}> <b>${t('figures.step.showAnswers')}</b></label>
        <p class="small muted">${lp.cl.due_at ? t('figures.step.showAnswersHint') : t('figures.step.showNeedsDue')}</p>
        ${lp.cl.due_at ? html`<div class="row"><button class="btn btn-sm" type="submit">${t('school.save')}</button></div>` : ''}<p class="err form-err" aria-live="polite"></p></form>
      <p class="small muted">${t('figures.step.handedInCount', { done: handed, total: lp.students.length })}</p>
      ${handed ? html`<ul class="plain fs-totals">${totals.map((x, k) => html`<li><b>${t('figures.step.questionN', { n: k + 1 })}</b> <span>${t('figures.step.rightOf', { right: x.right, total: x.handedIn })}</span> <span class="small muted" dir="auto">${items[k] ? items[k].answer : ''}</span></li>`)}</ul>
        <div class="gbwrap" tabindex="0" role="region" aria-label="${t('figures.step.answersTable')}"><table class="tbl gradebook fs-table"><thead><tr><th scope="col" class="gb-name">${t('school.people.name')}</th>${items.map((_, k) => html`<th scope="col">${k + 1}</th>`)}<th scope="col">${t('gradebook.score')}</th></tr></thead>
        <tbody>${lp.students.map(p => html`<tr><th scope="row" class="gb-name"><span class="pp">${avatar(p, 28)}${staffStudentName(p)}</span></th>${items.map((_, k) => cell(p, k))}<td>${FS.handedIn(p.cells[i]) ? html`<b dir="ltr">${p.cells[i].score}%</b>` : html`<span class="muted">–</span>`}</td></tr>`)}</tbody></table></div>`
        : html`<p class="muted">${t('figures.step.noneYet')}</p>`}
    </section>`;
  });
  // Graded Mistake Hunt sets (services/proof-steps.js): counts per kind of mistake, each student's result in roster order.
  const proofs = await Promise.all(
    lp.steps.map((s, i) => ({ s, i })).filter(({ s }) => s.kind === L.PROOF_KIND).map(async ({ s, i }) => {
      const full = fullSteps.find(x => x.id === s.id) || s, cells = lp.students.map(p => p.cells[i]);
      return proofResultsHtml(t, { step: full, cl: lp.cl, totals: PS.typeTotals(full, cells.filter(Boolean)), rows: lp.students.map((p, k) => ({ p, result: PS.resultOf(full, cells[k]) })),
        studentsN: lp.students.length, lang: req.locale || 'en', hints: PS.hintsOn(full), nameOf: p => html`<span class="pp">${avatar(p, 28)}${staffStudentName(p)}</span>`,
        // Oomba's read (Phase 3): counts only to the AI, the code's own read as the fallback; Teacher plan.
        insight: await (async () => { const c = await PI.card(req.user, lp.cl.id, s.id, { t, lang: req.locale || 'en' }); return c.ok ? proofInsightHtml(t, c, { cl: lp.cl, step: s, plans: plansOn() }) : ''; })() });
    })
  );
  // Flashcards sets (services/flash-progress.js): each student's cards (mastered, learning, missed, not studied) and the
  // cards the class missed most.
  const flashes = await Promise.all(
    lp.steps.map((s, i) => ({ s, i })).filter(({ s }) => s.kind === 'game').map(async ({ s, i }) => {
      const full = fullSteps.find(x => x.id === s.id) || (await L.getStep(s.id)), set = await FP.setOfStep(full);
      if (!set) return '';
      const sum = FP.summary(set, lp.students.map(p => p.cells[i]));
      return flashResultsHtml(t, { step: full, sum, studentsN: lp.students.length, rows: lp.students.map((p, k) => ({ p, r: sum.rows[k] })), nameOf: p => html`<span class="pp">${avatar(p, 28)}${staffStudentName(p)}</span>` });
    })
  );
  // The whole lesson's rubric: one card per student, scored with the levels, a comment per criterion and feedback.
  const lessonRb = await libRubric(l.rubric_id);
  const whole = lessonRb && lp.students.length ? html`<section class="panel answers" id="lesson-rubric" aria-labelledby="lr-h"><h2 id="lr-h">${ico('📏', { size: 28 })} ${t('rubrics.attach.lessonTitle')}</h2>
    <p class="small muted">${t('rubrics.score.lessonHint')}</p>
    <ul class="plain answerlist">${lp.students.map(p => { const sc = scoreOf(p, ''); return html`<li class="answercard ${sc ? 'is-read' : ''}" id="lr-${p.id}"><details class="lr-det">
      <summary class="ac-head"><span class="pp">${avatar(p, 28)}${staffStudentName(p)}</span><span class="small muted">${t('progress.student.doneOf', { done: p.done, total: p.total })}</span>${sc ? html`<span class="chip-s">${ico('✔️', { size: 18 })} ${t('rubrics.score.scored')}</span>` : ''}${pointsChip(sc, null)}</summary>
      <form class="ac-form" data-api="/api/rubric-scores/${lp.cl.id}/${p.id}" data-reload novalidate>
        ${scoreFields(t, lessonRb, sc, `lr-${p.id}`)}
        <label class="sr-only" for="lrf-${p.id}">${t('progress.lesson.feedback')}</label>
        <textarea class="input" id="lrf-${p.id}" name="feedback" rows="2" maxlength="${R.LIMITS.feedback}" placeholder="${t('progress.lesson.feedbackPlaceholder')}" dir="auto">${sc ? sc.feedback : ''}</textarea>
        <div class="row"><button class="btn btn-primary btn-sm" type="submit">${sc ? `💬 ${t('progress.lesson.update')}` : `✔️ ${t('progress.lesson.send')}`}</button></div>
      </form></details></li>`; })}</ul></section>` : '';
  const lateN = lp.students.filter(lateFor).length;
  // No students yet: a faded sample row under the empty state, so the teacher sees what each student's row will show
  // (each step done; a game's score, and Arithmetic Lab's step fixes).
  const sampleTable = async () => {
    if (!lp.steps.length) return '';
    const fake = async s => (s.kind === 'game' ? { status: 'done', score: 4, label: (s.game_slug || (s.game_id && (await games.getGame(s.game_id)) || {}).slug) === 'arithmetic-lab' ? 'fixes:2' : '', seconds: 240, helped: 0, answer: '', marks: '' } : { status: 'done', score: null, label: '', seconds: 0, helped: 0, answer: '', marks: '' });
    return html`<div class="gbwrap" tabindex="0" role="region" aria-label="${t('progress.lesson.sampleName')}"><table class="tbl gradebook steps">
      <thead><tr><th scope="col" class="gb-name">${t('school.people.name')}</th>${lp.steps.map((s, i) => html`<th scope="col"><span aria-hidden="true">${KIND_ICON[s.kind]}</span> ${i + 1}<span class="gb-step">${s.title || t(`lessons.kinds.${s.kind}`)}</span></th>`)}<th scope="col">${t('progress.lesson.lastActive')}</th></tr></thead>
      <tbody><tr class="gb-sample"><th scope="row" class="gb-name"><i>${t('progress.lesson.sampleName')}</i></th>${await Promise.all(
      lp.steps.map(async s => html`<td><span class="st">${await icon(s, await fake(s))}</span></td>`)
    )}<td class="small muted"></td></tr></tbody></table></div>
      <p class="small muted gb-sample-note">${t('progress.lesson.sampleNote')}</p>`;
  };
  const body = html`${await classHeader(req, c, 'progress')}
  <div class="lphead"><div><h2 dir="auto">${l.title}</h2>${l.kind === 'game' && l.summary && l.summary.length <= 200 ? html`<p class="lp-sub muted" dir="auto">${l.summary}</p>` : ''}
    <p class="muted lp-meta"><span>${t('progress.lesson.finished', { done: doneN, total: lp.students.length })}</span>${dateChips(t, f, lp.cl, { late: lateN > 0 })}${lp.cl.some ? html`<span class="chip-s">${ico('👥', { size: 18 })} ${t('lessons.class.someStudents', { count: lp.cl.picked })}</span>` : ''}</p></div>
    <div class="row"><a class="btn" href="/class/${c.id}/lessons/${lp.cl.id}">${ico('👀', { size: 18 })} ${t('progress.lesson.studentView')}</a>${(await L.canEditLesson(req.user, l)) ? html`<a class="btn" href="/teach/lessons/${l.id}?from=${c.id}">${ico('✏️', { size: 18 })} ${t('lessons.class.editLesson')}</a>` : ''}</div></div>
  ${toRead ? html`<p class="notice" id="to-review">${ico('✍️', { size: 18 })} ${t('progress.gradebook.toRead', { count: toRead })} · <a href="#answers">${t('progress.lesson.jump')}</a></p>` : ''}
  ${!lp.students.length ? html`<section class="panel">${emptyState({ emoji: '👩‍🎓', title: t('progress.gradebook.noStudents'), text: t('progress.gradebook.noStudentsText') })}${await sampleTable()}</section>`
    : !lp.steps.length ? html`<section class="panel"><p class="muted">${t('lessons.lesson.noSteps')}</p></section>`
    : html`<section class="panel"><div class="row gb-sort" id="needs-attention" hidden><button class="chip" type="button" aria-pressed="false" data-sort="lp-steps">${ico('⚠️', { size: 18 })} ${t('progress.lesson.attention')}</button></div><p class="small muted gb-swipe" aria-hidden="true">${t('progress.lesson.swipe')} →</p><div class="gbwrap" tabindex="0" role="region" aria-label="${l.title}"><table class="tbl gradebook steps" id="lp-steps">
      <thead><tr><th scope="col" class="gb-name">${t('school.people.name')}</th>${lp.steps.map((s, i) => html`<th scope="col" title="${s.title || t(`lessons.kinds.${s.kind}`)}"><span aria-hidden="true">${KIND_ICON[s.kind]}</span> ${i + 1}<span class="gb-step">${s.title || t(`lessons.kinds.${s.kind}`)}</span></th>`)}<th scope="col">${t('gradebook.score')}</th><th scope="col">${t('progress.lesson.lastActive')}</th></tr></thead>
      <tbody>${await Promise.all(
    lp.students.map(async p => html`<tr id="s-${p.id}" data-attn="${(p.toRead ? 4 : 0) + (lateFor(p) ? 2 : 0) + (p.done && p.done < p.total ? 1 : 0)}"><th scope="row" class="gb-name"><span class="pp">${avatar(p, 28)}${staffStudentName(p, { href: studentHref(c, p) })}</span><span class="small muted gb-sub"><span>${p.done}/${p.total}</span>${doneLate(p) ? html`<span class="chip-s bad gb-latedone">${ico('⏰', { size: 18 })} ${t('gradebook.doneLate')}</span>` : ''}${lateFor(p) ? html`<span class="gb-late-mark" title="${t('lessons.class.late')}">${ico('⏰', { size: 18 })}<span class="sr-only">${t('lessons.class.late')}</span></span>` : ''}${p.toRead && p.firstNew ? html`<a class="chip-s warn" href="#a-${p.firstNew}-${p.id}" title="${t('progress.gradebook.toRead', { count: p.toRead })}">${ico('✍️', { size: 18 })} ${p.toRead}<span class="sr-only"> ${t('progress.gradebook.toRead', { count: p.toRead })}</span></a>` : ''}</span></th>
          ${await Promise.all(
      lp.steps.map(async (s, i) => { const x = p.cells[i]; const g = s.kind === 'build' && x && x.game_id ? games_.get(x.game_id) : null;
              return html`<td><span class="st">${await icon(s, x)}${lateStep(x) ? html`<span class="st-late" title="${t('gradebook.stepLate')}">${ico('⏰', { size: 18 })}<span class="sr-only">${t('gradebook.stepLate')}</span></span>` : ''}</span>${g && g.status === 'published' && (await games.canView(req.user, g)) ? html`<a class="small" href="/g/${g.slug}">${t('progress.lesson.openGame')}</a>` : ''}${s.kind === 'question' && x && x.answer ? html`<a class="small" href="#a-${s.id}-${p.id}">${t('progress.lesson.readAnswer')}</a>` : ''}</td>`; })
    )}
          <td class="gb-all gb-scorecell">${scoreCell(t, p.score, `${studentHref(c, p)}#score`)}</td>
          <td class="small muted">${p.last ? f.ago(p.last) : '–'}</td></tr>`)
  )}</tbody></table></div>
      <p class="small muted gb-key"><span>${ico('✅', { size: 18 })} ${t('progress.key.done')}</span><span>◐ ${t('progress.status.started')}</span>${lp.lateFrom !== null ? html`<span>${ico('⏰', { size: 18 })} ${t('gradebook.stepLate')}</span>` : ''}${hasGame ? html`<span id="key-self">${ico('☑️', { size: 18 })} ${t('progress.lesson.selfMarked')}</span>` : ''}${anyHelped ? html`<span>${ico('👀', { size: 18 })} ${t('progress.lesson.helped')}</span>` : ''}</p></section>`}
  ${questions.length || builds.length ? html`<div id="answers">${answers}${builds}</div>` : ''}
  ${figs}
  ${proofs}
  ${flashes}
  ${whole}`;
  await page(req, res, { title: `${l.title} · ${c.name}`, active: 'classes', body, head: CSS, scripts: ['/js/schools.js'], back: `/class/${c.id}/progress`, backLabel: t('progress.gradebook.title') });
});

/** Feedback and, on question / build steps with a rubric, marks: { feedback?, marks?: [2, 3, '-', 1] | '23-1' } or the
 *  form's mark-<i> fields; alsoMark?: classmates who get the same marks (CS Quest P11). A field left out is left as it
 *  is: no feedback key keeps the feedback, a line with no mark keeps its mark; '-' un-marks a line, '' clears the feedback
 *  (the form always sends both, so the page behaves as it always did). See services/progress.js review(). */
router.post('/api/progress/:clid/:sid/:uid/review', requireUser, async (req, res) => {
  const body = b(req);
  let marks = body.marks;
  if (marks === undefined) {
    const idx = Object.keys(body).map(k => /^mark-(\d{1,2})$/.exec(k)).filter(Boolean).map(m => +m[1]);
    if (idx.length) { marks = []; for (let i = 0; i <= Math.max(...idx); i++) marks.push(body[`mark-${i}`] === undefined ? undefined : String(body[`mark-${i}`])); }
  }
  const alsoMark = body.alsoMark === undefined ? [] : [].concat(body.alsoMark).map(String);
  // A library rubric on the step (services/rubrics.js): lvl-<i> / cmt-<i> (or picks / comments), checked before anything is saved.
  const sc = scoreInput(body);
  if (sc) {
    const x = await R.scoreContext(req.user, req.params.clid, req.params.sid, req.params.uid);
    if (!x.ok) return await no(req, res);
    if (!R.cleanScore(x.rubric, sc, await R.getScore(req.params.clid, req.params.sid, req.params.uid)).ok) return res.status(400).json({ error: req.t('errors.api.badRequest'), code: 'badScore' });
  }
  const r = await P.review(req.user, req.params.clid, req.params.sid, req.params.uid, body.feedback, { marks, alsoMark });
  if (!r.ok && r.code === 'badMarks') return res.status(400).json({ error: req.t('errors.api.badRequest'), code: r.code });
  if (!r.ok) return send(req, res, r);
  const saved = sc ? await R.saveScore(req.user, req.params.clid, req.params.sid, req.params.uid, sc) : null;
  send(req, res, r, { marks: r.marks, alsoMarked: r.alsoMarked, ...(saved && saved.ok ? { points: saved.score ? saved.score.points : null } : {}) });
});
/** The whole lesson's rubric for one student: { lvl-<i> | picks, cmt-<i> | comments, feedback } (teachers of the class). */
router.post('/api/rubric-scores/:clid/:uid', requireUser, async (req, res) => {
  const body = b(req), sc = scoreInput(body) || {};
  const r = await R.saveScore(req.user, req.params.clid, R.LESSON, req.params.uid, { ...sc, feedback: body.feedback });
  if (!r.ok) return r.code === 'badScore' ? res.status(400).json({ error: req.t('errors.api.badRequest'), code: r.code }) : await no(req, res);
  res.json({ ok: true, points: r.score ? r.score.points : null });
});

// ================================================================ the lesson as the class sees it (with each student's progress)
const paras = text => String(text || '').split(/\n{2,}/).filter(Boolean).map(p => html`<p dir="auto">${p.split('\n').map((line, i) => html`${i ? raw('<br>') : ''}${line}`)}</p>`);
router.get('/class/:cid/lessons/:clid', requireUser, async (req, res) => {
  const t = req.t, f = req.fmt, u = req.user;
  const cl = await L.getClassLesson(req.params.clid);
  if (!cl || cl.class_id !== req.params.cid || !(await L.canViewClassLesson(u, cl))) return await no(req, res);
  // QUIZ_STEPS off: quiz steps are left off the page (an emergency switch; the gradebook still counts them).
  const c = await S.getClass(cl.class_id), l = await L.getLesson(cl.lesson_id), st = (await L.steps(l.id)).filter(s => config.quizSteps || s.kind !== 'quiz');
  // A Story Library book opens in the reader: for a student with the assignment (so the class sees the progress), for
  // the class's staff as it is (nothing is saved for the class).
  if (l.kind === 'story') {
    // (Homeroom's Reading handouts run on the desk: services/homeroom-reading.js)
    const go = await L.storyOpen(u, cl); if (go) return res.redirect(302, go);
    const s = st.find(x => x.kind === 'story'), bk = s && LIB.getBook(s.story_id);
    if (!bk) return await no(req, res);
    const student = !(await S.canManageClass(u, c)) && (await S.classMember(c.id, u.id))?.role === 'student';
    return res.redirect(302, `/library/${bk.id}/read${student ? `?cl=${encodeURIComponent(cl.id)}&step=${encodeURIComponent(s.id)}` : ''}`);
  }
  const teacher = await S.canManageClass(u, c);
  // (the class's teachers may open it in a Hub window, ?in=hr: a Teacher Area card; services/hr-embed.js)
  if (teacher) hrFrame(req, res);
  const student = !teacher && (await S.classMember(c.id, u.id))?.role === 'student';
  // Not open to them yet (Homeroom: an In order handout waiting on their desk; services/lessons.js lessonWait).
  const wait = student ? await L.lessonWait(u, cl, t) : null;
  if (wait) return await lessonWaitPage(req, res, wait);
  const mine = student ? await P.forStudent(cl.id, u.id) : {};
  // Rubric results (services/rubrics.js): this student's own, never anyone else's.
  // A score left behind when the step or lesson was switched to another rubric is not shown (R.scoreCounts).
  const myScores = student ? Object.fromEntries(Object.entries(await R.scoresFor(cl.id, u.id)).filter(([sid, sc]) => R.scoreCounts(sc, R.rubricIdFor(l, sid ? st.find(s => s.id === sid) || { kind: '' } : null)))) : {};
  /** "From your teacher": the written feedback and, when the work was scored with a rubric, the result. */
  const fromTeacher = (s, x, { feedback, none = '' }) => {
    const sc = myScores[s.id] || null;
    if (!sc) return feedback;
    return html`<div class="feedback fromteacher"><b>${ico('💬', { size: 18 })} ${t('progress.student.feedback')}</b>${x && x.reviewed_at && x.feedback ? html`<p dir="auto">${x.feedback}</p>` : none}${resultView(t, sc)}</div>`;
  };
  const doneN = st.filter(s => mine[s.id] && mine[s.id].status === 'done').length;
  const api = s => `/api/progress/${cl.id}/${s.id}`;
  const status = x => (!x ? '' : x.status === 'done' ? html`<span class="stepstate is-done">${ico('✅', { size: 18 })} ${t('progress.status.done')}</span>` : html`<span class="stepstate">◐ ${t('progress.status.started')}</span>`);
  const actions = async (s, x) => {
    if (!student) return '';
    const isDone = x && x.status === 'done';
    if (s.kind === 'text') return isDone
      ? html`<form data-api="${api(s)}/done" data-reload><input type="hidden" name="done" value="0"><button class="btn btn-sm btn-ghost" type="submit">${ico('↩️', { size: 18 })} ${t('progress.student.undo')}</button></form>`
      : html`<form data-api="${api(s)}/done" data-reload><input type="hidden" name="done" value="1"><button class="btn btn-primary" type="submit">${ico('✅', { size: 18 })} ${t('progress.student.markDone')}</button></form>`;
    if (s.kind === 'game') {
      if (!(await L.playableBy(s, c.school_id, c.id))) return html`<p class="notice warn">${t('lessons.view.notReady')}</p>`;
      // A live-only game (Quest Race, Would You Rather Live…): the teacher hosts it; the live run writes the score here.
      if (await hostedLive(s)) return html`<p class="notice sc-hosted">${ico('📡', { size: 18 })} ${t('cs.step.hostedLive')}</p>
        ${x && x.score !== null ? html`<p class="sc-score">${ico('🏆', { size: 18 })} ${t('progress.student.best', { score: f.int(x.score) })}</p>` : ''}`;
      return html`<div class="row"><a class="btn btn-primary btn-big" href="${playHref(s, cl)}">▶ ${t('lessons.view.play', { title: s.game_title })}</a></div>
        ${x && x.score !== null ? html`<p class="sc-score">${ico('🏆', { size: 18 })} ${t('progress.student.best', { score: f.int(x.score) })}</p>` : ''}
        ${isDone ? '' : html`<p class="small muted">${t('progress.student.gameHint')}</p><form data-api="${api(s)}/done" data-reload><input type="hidden" name="done" value="1"><button class="btn btn-sm" type="submit">${ico('✅', { size: 18 })} ${t('progress.student.played')}</button></form>`}`;
    }
    if (s.kind === 'build') {
      const g = x && x.game_id ? await games.getGame(x.game_id) : null;
      if (!g || g.status === 'deleted') return html`<form data-api="${api(s)}/build"><button class="btn btn-primary btn-big" type="submit">${ico('🛠️', { size: 18 })} ${t('lessons.view.build')}</button></form>`;
      // The teacher's written feedback on the build (the rubric marks themselves stay with the teacher).
      const fb = fromTeacher(s, x, { feedback: x.reviewed_at && x.feedback ? html`<div class="feedback"><b>${ico('💬', { size: 18 })} ${t('progress.student.feedback')}</b><p dir="auto">${x.feedback}</p></div>` : '' });
      if (isDone) return html`<p class="sc-score">${ico('📤', { size: 18 })} ${t('progress.student.handedInText')}</p><div class="row">${g.status === 'published' ? html`<a class="btn" href="/g/${g.slug}">${ico('🎮', { size: 18 })} ${t('progress.student.seeGame')}</a>` : ''}<a class="btn" href="/studio/${g.id}">${ico('🛠️', { size: 18 })} ${t('progress.student.keepBuilding')}</a></div>${fb}`;
      return html`<div class="row"><a class="btn btn-primary" href="/studio/${g.id}">${ico('🛠️', { size: 18 })} ${t('progress.student.keepBuilding')}</a>
        <form data-api="${api(s)}/hand-in" data-reload data-confirm="${t('progress.student.handInConfirm')}"><button class="btn" type="submit">${ico('📤', { size: 18 })} ${t('progress.student.handIn')}</button></form></div>
        <p class="small muted">${t('progress.student.handInHint')}</p>${fb}`;
    }
    // A quiz step (an exit ticket, or homework from a live question set): one question at a time, big buttons with
    // shapes, Read aloud, no timer; the server checks each answer once (public/js/live-quiz-step.js; QUIZ_STEPS).
    if (s.kind === 'quiz') return html`<section class="lv-qstep" data-api="/api/progress/${cl.id}/${s.id}/quiz" data-cl="${cl.id}" data-step="${s.id}" data-lang="${req.locale}" data-tts="${(await ttsOnLocales()).join(',')}" aria-live="polite">
      ${isDone ? html`<p class="sc-score">${ico('🏆', { size: 18 })} ${t('lessons.quiz.done', { score: x.score ?? 0 })}</p>` : html`<button class="btn btn-primary btn-big lv-qstep-go" type="button">▶ ${t('lessons.quiz.start')}</button>`}
      ${jsonData(`lv-qstep-${s.id}`, { right: t('lessons.quiz.right'), wrong: t('lessons.quiz.wrong'), next: t('lessons.quiz.next'), of: t('lessons.quiz.of'), done: t('lessons.quiz.done'), read: t('live.play.read'), aiVoice: t('live.play.aiVoice', { provider: 'OpenAI' }) })}
    </section>`;
    // A Figures worksheet (services/figures-steps.js): the figures drawn here, a blank under each, Save and Hand in.
    if (s.kind === L.FIGURES_KIND) return figuresStepHtml(t, FS.viewFor(s, cl, x, { lang: req.locale || 'en' }), { student: { api: `${api(s)}/figures` }, stepId: s.id, showAnswers: !!s.show_answers, dueSet: !!cl.due_at, dueOver: FS.dueOver(cl) });
    // A graded Mistake Hunt set (services/proof-steps.js): played in the game, handed in there; the score shows here.
    if (s.kind === L.PROOF_KIND) return proofStudentHtml(t, PS.viewFor(s, cl, x), { href: `/play/${PS.SLUG}?lesson=${cl.id}&step=${s.id}`, showAnswers: !!s.show_answers, dueSet: !!cl.due_at, dueOver: PS.dueOver(cl) });
    // A Manipulatives practice set (services/manip-tasks.js): done on the Manipulatives page, one question at a time.
    if (s.kind === L.MANIP_KIND) {
      const n = MT.countOf(s), m = String((x && x.marks) || ''), answered = [...m].filter(ch => ch === '1' || ch === '0').length, qz = P.quizResult(x);
      return isDone ? html`<p class="sc-score">${ico('🏆', { size: 18 })} ${t('manip.set.doneScore', { right: qz ? qz.right : 0, total: n })}</p><div class="row"><a class="btn" href="${MT.hrefOf(cl.id, s.id)}">${ico('🧮', { size: 18 })} ${t('manip.set.review')}</a></div>`
        : html`<div class="row"><a class="btn btn-primary btn-big" href="${MT.hrefOf(cl.id, s.id)}">▶ ${t(answered ? 'manip.set.continue' : 'manip.set.start')}</a></div><p class="small muted">${t('manip.set.progress', { done: answered, total: n })}</p>`;
    }
    // Grammar Lab work (services/grammar-lab-assign.js): done in the course (mastery, or a passed room); the count here.
    if (s.kind === L.GRAMMAR_KIND) return await grammarStepHtml(t, s, u, isDone);
    if (s.kind === 'question') return html`
      <form class="answerform" data-api="${api(s)}/answer" data-reload novalidate>
        <label class="sr-only" for="ans-${s.id}">${t('progress.student.yourAnswer')}</label>
        <textarea class="input" id="ans-${s.id}" name="answer" rows="4" maxlength="3000" placeholder="${t('progress.student.answerPlaceholder')}" required>${x ? x.answer : ''}</textarea><span class="err" id="ans-${s.id}-err"></span>
        <div class="row"><button class="btn btn-primary" type="submit">${x && x.answer ? `✏️ ${t('progress.student.updateAnswer')}` : `📨 ${t('progress.student.sendAnswer')}`}</button>${x && x.answer ? html`<span class="small muted">${t('progress.student.sentAgo', { when: f.ago(x.updated_at) })}</span>` : ''}</div>
      </form>
      ${fromTeacher(s, x, { feedback: x && x.answer && x.reviewed_at ? html`<div class="feedback"><b>${ico('💬', { size: 18 })} ${t('progress.student.feedback')}</b>${x.feedback ? html`<p dir="auto">${x.feedback}</p>` : html`<p class="muted">${t('progress.student.readNoFeedback')}</p>`}</div>` : '' })}`;
    return '';
  };
  // Teachers see the lesson as students do, with nothing that saves work; a game step gets a plain Play link (no lesson
  // tracking), so they can try the game.
  // A live-ready game step can also be hosted live for the class (Oomba Live): its scores count for this step.
  // A built-in live mode (Quest Race, Would You Rather Live…) has no game card on /live: its link picks the mode instead
  // (server/live/live-games.js), and the run still binds to this step (classlive-sessions resolves the mode's game).
  const hostLive = async s => {
    if (!s.game_id || !(await liveHostOk(u))) return '';
    const g = await games.getGame(s.game_id), lg = liveGameOf(g);
    if (!lg && !(await gameLiveReady(g))) return '';
    return html`<a class="btn" href="/live?cl=${cl.id}&step=${s.id}&${lg ? `mode=${lg.mode}` : `game=${s.game_id}`}">${ico('📡', { size: 18 })} ${t('live.entry.hostLive')}</a>`;
  };
  const preview = async s => (s.kind === L.FIGURES_KIND ? figuresStepHtml(t, FS.viewFor(s, cl, null, { lang: req.locale || 'en', teacher: true }), { stepId: s.id, showAnswers: !!s.show_answers, dueSet: !!cl.due_at }) : s.kind === L.PROOF_KIND ? proofTeacherHtml(t, PS.viewFor(s, cl, null, { teacher: true }), { showAnswers: !!s.show_answers, lang: req.locale || 'en' })
    // A Manipulatives practice set: the teacher tries each task on the Manipulatives page (Preview)
    : s.kind === L.GRAMMAR_KIND ? await grammarStepHtml(t, s, null, false)
    : s.kind === L.MANIP_KIND ? html`<div class="row">${(MT.snapOf(s) || { tasks: [] }).tasks.map(id => html`<a class="btn" href="/manipulatives#practice/${id}">${ico('🧮', { size: 18 })} ${t('manip.set.preview', { title: (taskOfId(id) || { task: { title: id } }).task.title })}</a>`)}</div><p class="small muted">${t('manip.set.teacherNote', { count: MT.countOf(s) })}</p>`
    : s.kind !== 'game' ? '' : !(await L.playableBy(s, c.school_id, c.id)) ? html`<p class="notice warn">${t('lessons.view.notReady')}</p>`
    : s.game_slug ? html`<div class="row"><a class="btn" href="${playHref(s, null)}">▶ ${t('lessons.view.play', { title: s.game_title })}</a>${await hostLive(s)}</div>` : '');
  const quizLive = teacher && (await liveHostOk(u)) && st.some(s => s.kind === 'question')
    ? html`<form data-api="/api/live/sets/from-lesson/${l.id}"><button class="btn" type="submit">${ico('📡', { size: 18 })} ${t('live.entry.quizLesson')}</button></form>` : '';
  const late = student && L.isOpen(cl) && L.dueState(cl) === 'late' && doneN < st.length;
  // Homeroom (step 2c): the teacher's comment and sticker on this student's own finished handout.
  const note = student ? await L.lessonNote(u, cl) : null;
  const body = html`
  <div class="pagehead"><div><h1 dir="auto">${l.title}</h1>
    <p class="muted lp-meta"><span>${t('lessons.stepsN', { count: st.length })}</span>${dateChips(t, f, cl, { late })}</p></div>
    ${student ? await studentNotYou(req, true) : ''}
    ${teacher ? html`<div class="row">${quizLive}<a class="btn" href="/class/${c.id}/progress/${cl.id}">${ico('📊', { size: 18 })} ${t('progress.lesson.seeProgress')}</a>${(await L.canEditLesson(u, l)) ? html`<a class="btn" href="/teach/lessons/${l.id}?from=${c.id}">${ico('✏️', { size: 18 })} ${t('lessons.class.editLesson')}</a>` : ''}</div>` : ''}</div>
  ${teacher ? html`<p class="notice">${ico('👀', { size: 18 })} ${t('lessons.view.teacherPreview')}</p>` : ''}
  ${student && st.length ? html`<div class="lessonprogress ${doneN >= st.length ? 'all' : ''}" role="status"><span>${doneN >= st.length ? `🎉 ${t('progress.student.allDone')}` : t('progress.student.doneOf', { done: doneN, total: st.length })}</span>${bar(doneN, st.length)}</div>` : ''}
  ${l.summary ? html`<div class="panel">${student ? html`<h2 class="lp-about">${ico('📝', { size: 28 })} ${t('progress.student.about')}</h2>` : ''}${paras(l.summary)}</div>` : ''}
  <ol class="plain steplist">${await Promise.all(
    st.map(async (s, i) => { const x = mine[s.id]; return html`<li class="panel stepcard ${x && x.status === 'done' ? 'is-done' : ''}" id="step-${s.id}">
      <div class="sc-head"><span class="sc-num">${x && x.status === 'done' ? '✓' : i + 1}</span><span class="sc-kind" aria-hidden="true">${KIND_ICON[s.kind]}</span>
        <div class="sc-title"><b dir="auto">${s.title || t(`lessons.kinds.${s.kind}`)}</b>${s.minutes ? html`<span class="small muted">${t('lessons.minutesN', { count: s.minutes })}</span>` : ''}</div>${status(x)}
        ${student && s.body ? html`<button class="btn btn-sm sc-read" type="button" data-read-step="step-${s.id}" hidden>${ico('🔊', { size: 18 })} ${t('progress.student.readToMe')}</button>` : ''}</div>
      ${s.kind === 'build' ? html`<p class="sc-build" dir="auto">${ico('💬', { size: 18 })} “${s.body}”</p>` : s.kind === 'question' ? html`<div class="sc-body q-text">${paras(s.body)}</div>` : s.body ? html`<div class="sc-body">${paras(s.body)}</div>` : ''}
      ${student ? await actions(s, x) : teacher ? await preview(s) : s.kind === 'game' && !(await L.playableBy(s, c.school_id, c.id)) ? html`<p class="notice warn">${t('lessons.view.notReady')}</p>` : ''}
    </li>`; })
  )}</ol>
  ${note ? html`<section class="panel hr-note" id="teacher-note"><h2>${ico('💬', { size: 28 })} ${t('homeroom.desk.fromTeacher')}</h2><div class="hr-notein">${note.src ? html`<img class="hr-notesticker" src="${note.src}" alt="${t(`homeroom.stickers.${note.sticker}`)}" width="88" height="88">` : ''}${note.comment ? html`<p dir="auto">${note.comment}</p>` : ''}</div></section>` : ''}
  ${myScores[R.LESSON] ? html`<section class="panel" id="from-teacher"><h2>${ico('💬', { size: 28 })} ${t('rubrics.student.fromTeacherLesson')}</h2>${myScores[R.LESSON].feedback ? html`<div class="feedback"><p dir="auto">${myScores[R.LESSON].feedback}</p></div>` : ''}${resultView(t, myScores[R.LESSON])}</section>` : ''}`;
  await page(req, res, { title: l.title, active: 'classes', mid: true, body, head: CSS, back: `/class/${c.id}`, backLabel: c.name, ...(student ? { scripts: ['/js/lesson-read.js', ...(st.some(s => s.kind === 'quiz') ? ['/js/live-quiz-step.js'] : [])] } : {}) });
});
/** A quiz step's questions for the student (never the answers) and their marks so far; one answer at a time, checked
 *  here once (public/js/live-quiz-step.js). QUIZ_STEPS gates both. */
router.get('/api/progress/:clid/:sid/quiz', requireUser, quizStepsOn, async (req, res) => {
  const r = await P.quizFor(req.user, req.params.clid, req.params.sid);
  if (!r.ok) return await no(req, res);
  res.set('Cache-Control', 'no-store');
  res.json({ items: r.items, marks: r.marks });
});
/** A whole number as the quiz script sends it (a number or a digit string); anything else is NaN, which quizAnswer refuses. */
const whole = v => (typeof v === 'number' || (typeof v === 'string' && /^\d{1,6}$/.test(v)) ? +v : NaN);
router.post('/api/progress/:clid/:sid/quiz', requireUser, quizStepsOn, rateLimit('progress', 240, 60e3), async (req, res) => {
  const r = await P.quizAnswer(req.user, req.params.clid, req.params.sid, whole(b(req).i), whole(b(req).c));
  if (!r.ok) return r.code === 'notFound' ? await no(req, res) : res.status(400).json({ error: req.t('errors.api.badRequest'), code: r.code });
  res.json({ ok: r.right, answer: r.answer, next: r.next, score: r.score });
});
/** A figures step for the student as JSON: questions, units, figures (SVG) and what they typed; never the answers or the
 *  worked lines before they are allowed (services/figures-steps.js reveals). */
router.get('/api/progress/:clid/:sid/figures', requireUser, async (req, res) => {
  const r = await P.figuresFor(req.user, req.params.clid, req.params.sid, { lang: req.locale || 'en' });
  if (!r.ok) return await no(req, res);
  res.set('Cache-Control', 'no-store');
  res.json(r.view);
});
/** Save or hand in a figures step: { answers: ['5', ...], handIn } or the page's form (a0, a1, ..., hand '0' | '1'). */
router.post('/api/progress/:clid/:sid/figures', requireUser, rateLimit('progress', 240, 60e3), async (req, res) => {
  const body = b(req);
  let answers = Array.isArray(body.answers) ? body.answers : null;
  if (!answers) {
    const idx = Object.keys(body).map(k => /^a(\d{1,2})$/.exec(k)).filter(Boolean).map(m => +m[1]);
    answers = idx.length ? Array.from({ length: Math.max(...idx) + 1 }, (_, i) => (typeof body[`a${i}`] === 'string' ? body[`a${i}`] : '')) : [];
  }
  const handIn = body.handIn === true || body.hand === '1' || body.hand === 1;
  const r = await P.figuresAnswer(req.user, req.params.clid, req.params.sid, answers, { handIn });
  if (!r.ok) return r.code === 'notFound' ? await no(req, res) : res.status(400).json({ error: req.t(r.code === 'handedIn' ? 'figures.step.errors.handedIn' : r.code === 'answerEmpty' ? 'figures.step.errors.empty' : 'errors.api.badRequest'), code: r.code });
  res.json({ ok: true, handedIn: r.handedIn, score: r.score, toast: req.t(r.handedIn ? 'figures.step.handedIn' : 'figures.step.saved') });
});
/** A proofread step for the student as JSON (services/proof-steps.js viewFor): never the key or why lines before they
 *  are allowed. */
router.get('/api/progress/:clid/:sid/proofread', requireUser, async (req, res) => {
  const r = await P.proofFor(req.user, req.params.clid, req.params.sid);
  if (!r.ok) return await no(req, res);
  res.set('Cache-Control', 'no-store');
  res.json(r.view);
});
/** Save or hand in a proofread step's fixes: { edits: [[{ a, b, s }], ...], handIn }. -> { ok, handedIn, score, view }
 *  With hint: i (a passage index; only when the teacher allowed hints): the fixes are saved and the server's hint comes
 *  back. -> { ok, handedIn: false, hint: { i, a, b, k, g } | null, view } */
router.post('/api/progress/:clid/:sid/proofread', requireUser, rateLimit('progress', 240, 60e3), async (req, res) => {
  const body = b(req);
  if (body.hint !== undefined && body.hint !== null) {
    if (!Number.isInteger(body.hint) || body.hint < 0 || body.hint > 99) return res.status(400).json({ error: req.t('errors.api.badRequest'), code: 'badRequest' });
    const h = await P.proofHint(req.user, req.params.clid, req.params.sid, body.edits, body.hint);
    if (!h.ok) return h.code === 'notFound' ? await no(req, res) : res.status(400).json({ error: req.t(h.code === 'handedIn' ? 'figures.step.errors.handedIn' : h.code === 'words' ? 'proof.step.errors.words' : 'errors.api.badRequest'), code: h.code });
    res.set('Cache-Control', 'no-store');
    return res.json({ ok: true, handedIn: false, hint: h.hint, view: h.view });
  }
  const r = await P.proofAnswer(req.user, req.params.clid, req.params.sid, body.edits, { handIn: body.handIn === true });
  if (!r.ok) return r.code === 'notFound' ? await no(req, res) : res.status(400).json({ error: req.t(r.code === 'handedIn' ? 'figures.step.errors.handedIn' : r.code === 'words' ? 'proof.step.errors.words' : 'errors.api.badRequest'), code: r.code });
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, handedIn: r.handedIn, score: r.score, view: r.view });
});
/** Oomba's read of a graded Mistake Hunt step (services/proof-insights.js; docs/decisions.md "Mistake Hunt, Phase 3"):
 *  the class's teachers with the Teacher plan. GET -> { facts (counts only), summary (the code's read), insight (Oomba's
 *  fresh read or null), stale }; POST asks Oomba (counts only go to the AI) and caches it until a new hand-in. */
router.get('/api/proof/insights/:clid/:sid', requireUser, async (req, res) => {
  const r = await PI.card(req.user, req.params.clid, req.params.sid, { t: req.t, lang: req.locale || 'en' });
  if (!r.ok) return r.code === 'notFound' ? await no(req, res) : res.status(403).json({ error: req.t('errors.api.badRequest'), code: r.code });
  res.set('Cache-Control', 'no-store');
  res.json({ access: r.access, ...(r.access === 'yes' ? { facts: r.facts, summary: r.summary, insight: r.insight, stale: r.stale } : {}) });
});
router.post('/api/proof/insights/:clid/:sid', requireUser, rateLimit('proof-ai', 30, 3600e3), async (req, res) => {
  const r = await PI.ask(req.user, req.params.clid, req.params.sid, { lang: req.locale || 'en' });
  if (!r.ok) return r.code === 'notFound' ? await no(req, res) : res.status(r.code === 'noneYet' ? 400 : 403).json({ error: req.t(r.code === 'teacherPlan' ? 'proof.insight.planNote' : 'errors.api.badRequest'), code: r.code });
  res.json({ ok: true, ai: r.ai, insight: r.insight, ...(r.reason ? { reason: r.reason } : {}), toast: req.t(r.ai ? 'proof.insight.ready' : r.reason === 'resting' ? 'proof.insight.resting' : 'proof.insight.failed') });
});
/** "Show answers after the due date" for one assigned worksheet (the class's teachers and school admins): { on }. */
router.post('/api/progress/:clid/:sid/show-answers', requireUser, async (req, res) => {
  const on = b(req).on === true || b(req).on === '1' || b(req).on === 'on';
  const r = await FS.setShowAnswers(req.user, req.params.clid, req.params.sid, on);
  if (!r.ok) return r.code === 'notFound' ? await no(req, res) : res.status(400).json({ error: req.t('figures.assign.errors.needsDue'), code: r.code });
  res.json({ ok: true, on: r.on, toast: req.t(r.on ? 'figures.step.showIsOn' : 'figures.step.showIsOff') });
});
/** A build step: the student's own Studio game for it (made the first time, reopened after), with the teacher's idea in
 *  the Builder box. A step with a Studio template (lesson_steps.template, e.g. the capstone's Quiz Show) starts from that
 *  template's game, exactly as "Start from" in the Studio does (routes/studio.js). */
router.post('/api/progress/:clid/:sid/build', requireUser, rateLimit('studio-new', 30, 3600e3, 'studio.api.tooManyGames'), async (req, res) => {
  const c = await P.context(req.user, req.params.clid, req.params.sid);
  if (!c.ok || c.step.kind !== 'build') return await no(req, res);
  if (req.user.is_guest) return await no(req, res);
  const row = await P.get(c.cl.id, c.step.id, req.user.id);
  const old = row && row.game_id && (await games.getGame(row.game_id));
  if (old && old.owner_id === req.user.id && old.status !== 'deleted') return res.json({ ok: true, redirect: `/studio/${old.id}` });
  if (!req.user.builder_enabled) return res.status(403).json({ error: req.t('studio.api.buildingOff') });
  const l = await L.getLesson(c.cl.lesson_id);
  const key = TEMPLATE_KEYS.includes(c.step.template) ? c.step.template : '';
  const info = key ? await templateInfo(key) : null;
  const g = await games.createGame(req.user.id, { title: (c.step.title || l.title).slice(0, 60), icon: '🎓', category: 'learning', ...(info ? { cover: info.cover, players_max: info.players || 1, tags: key } : {}) });
  if (key) {
    const { html: tpl } = await templateHtml(key);
    const { html: clean } = sanitizeGameHtml(tpl);
    const report = scanVersion(clean);
    await games.addVersion(g.id, clean, { notes: req.t('studio.startedFrom', { title: info.title }), createdBy: req.user.id, safetyStatus: report.status, safetyReport: report });
  }
  await P.buildGame(req.user, c.cl.id, c.step.id, g.id);
  res.json({ ok: true, redirect: `/studio/${g.id}?ask=${encodeURIComponent(c.step.body.slice(0, 300))}` });
});

/** Teams for live games (the Students tab): the class's saved teams, made before a lesson and used by "Use last teams"
 *  in a live game. Its teachers only, while live teams are on; with them off, saved teams can still be forgotten.
 *  -> { html, scripts } */
export async function classTeamsSection(req, c) {
  const t = req.t, teacher = await S.teaches(req.user, c.id);
  if (!teacher) return { html: '', scripts: [] };
  const on = liveOn() && liveTeamsOn();
  if (on) {
    const saved = await loadClassTeams(c.id);
    return { scripts: CLASS_TEAMS_JS ? ['/js/live-class-teams.js'] : [], html: html`<section class="panel lv-class-teams" id="lv-class-teams" aria-labelledby="lv-class-teams-h" data-api="/api/live/classes/${c.id}/teams">
      <h2 id="lv-class-teams-h">${ico('👥', { size: 28 })} ${t('live.team.editor')}</h2>
      <p class="small muted">${t('live.team.editorHint')}</p>
      <p class="small" id="lv-class-teams-state">${saved ? t('live.team.savedCount', { count: saved.plan.size }) : t('live.team.notSaved')}</p>
      <button class="btn" type="button" id="lv-class-teams-open">${t('live.team.edit')}</button>
      <div class="lv-class-teams-board" id="lv-class-teams-board" hidden></div>
      ${shapesSprite()}
      ${jsonData('lv-class-teams-data', { classId: c.id, api: `/api/live/classes/${c.id}/teams`, presets: presetsFor(t), text: { ...teamText(t), save: t('live.settings.save'), cancel: t('live.play.cancel') } })}
    </section>` };
  }
  const savedOff = await loadClassTeams(c.id);
  return { scripts: [], html: savedOff ? html`<section class="panel lv-class-teams" id="lv-class-teams-off"><h2>${ico('👥', { size: 28 })} ${t('live.team.heading')}</h2><p class="small">${t('live.team.savedCount', { count: savedOff.plan.size })}</p>
    <form class="lv-inline" data-api="/api/live/classes/${c.id}/teams" data-method="DELETE" data-reload data-confirm="${t('live.team.forgetConfirm')}"><button class="btn btn-sm" type="submit">${t('live.team.forgetLast')}</button><p class="err form-err" aria-live="polite"></p></form></section>` : '' };
}
