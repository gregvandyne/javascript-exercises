// Homeroom (services/homeroom.js; docs/homeroom.md). Behind the gate every address here answers only a teacher Homeroom
// lets into this class (services/homeroom.js canUseClass); everyone else goes on to the site's normal 404.
//   GET  /class/:id/homeroom                   the page: the top bar (class switcher, Homeroom | Classroom | Dashboard,
//                                              Arrange seats, ⋯), the teacher's desk panel and the board
//                                              (public/js/homeroom.js)
//   POST /api/homeroom/:id/seats               Arrange seats: { preset, seats: { studentId: { x, y } } }
//   POST /api/homeroom/:id/groups              the teacher's groups and who is in which: { groups, members }
//   POST /api/homeroom/:id/area                the teacher's area: { state: { __ann: { notes, texts, strokes }, shapes, ink } }
//   POST /api/homeroom/:id/live                live class: { action: start | bring | back | pause | resume | end }
//   GET  /class/:id/homeroom/projector         the projector view: the teacher's area full screen, the class's name and
//                                              whether it is live; never a student's name, desk or work
//   GET  /api/homeroom/:id/state?v=            the live state, and the teacher's area when it changed (the projector)
//   GET  /api/homeroom/:id/handouts            step 2a: the class's handouts and every desk's cards with progress
//   POST /api/homeroom/:id/handouts            hand out a game: { gameId, to: { kind: all | group | desk, id }, instructions,
//                                              order: in | any, grade: score | completion | none, dueAt, dueTime
//                                              ('HH:MM', optional), tz (the browser's zone) }
//   POST /api/homeroom/:id/handouts/:clid/remove  take it off one desk ({ studentId }) or off every desk ({})
// Step 2c (docs/decisions.md "Homeroom, step 2c"):
//   POST /api/homeroom/:id/handouts            also { gcPost: true }: "Also post to Google Classroom" (routes/gclassroom.js
//                                              gcAfterAssign, as Classroom's Assign does; never twice: GC.postOf)
//   POST /api/homeroom/:id/handouts/:clid/feedback  a comment and a sticker on a finished card: { studentId, comment, sticker }
//   POST /api/homeroom/:id/handouts/:clid/grade     change how it is graded: { grade: score | completion | none } (the
//                                              Classroom tab's overview; every version handed out together)
// The teacher's desk (docs/decisions.md "Homeroom: the teacher's desk"; services/homeroom-staged.js):
//   GET  /api/homeroom/:id/staged              what is on the teacher's own desk (this teacher's view)
//   POST /api/homeroom/:id/staged              { action: add, pick: gameId | L:<lessonId> | T:<tool> } | { action: remove, id }
//   POST /api/homeroom/:id/teams               team desks: { action: make, members, x?, y? } | { action: split | move, id, x?, y? }
// Lessons (step 2b; services/homeroom-lessons.js): the teacher's own, for any of their classes (the class in the address
// is where they are working: its groups make the versions).
//   GET  /api/homeroom/:id/lessons             My lessons
//   POST /api/homeroom/:id/lessons             save one: { id?, slug, title, instructions, base, versions: [{ key, label, s }] }
//   POST /api/homeroom/:id/lessons/preview     the builder's worksheet preview: { slug, title, instructions, settings }
//   POST /api/homeroom/:id/lessons/:lid/duplicate | /delete
//   POST /api/homeroom/:id/lessons/:lid/print  a version's printable worksheet: { version: '' (everyone) | key, key }
//   POST /api/homeroom/:id/handouts            with { lessonId, to, order, grade, dueAt }: hand out a lesson
// The student side (step 1b): only a class's own students, the class having Homeroom (services/homeroom.js canUseDesk);
// everyone else (teachers included) the site's 404.
//   GET  /class/:id/desk                       the student's desk (public/js/homeroom-desk.js)
//   GET  /api/desk/:id/state?v=&hv=            the live state, the teacher's area when it changed, and the student's own
//                                              handout cards when they changed (hv: the cards' version the page has)
//   POST /api/desk/:id/doodle                  their doodle and working-out pad: { strokes }
//   GET  /api/desk/:id/marks?v=                See the room's lines: { on, v, locked, mine?, others? } (no names)
//   POST /api/desk/:id/marks                   their own lines on the room: { strokes } (when the teacher allows it)
//                                              (the desk's Notebook and a handout's Notes: routes/notebook.js)
//   GET  /api/homeroom-live                    the live classes of this student with Homeroom (the prompt on every page)
// Step 3a, live class (services/homeroom-live.js; docs/decisions.md "Homeroom, step 3a"):
//   GET  /api/homeroom/:id/pulse?hv=           the teacher's board while live, every 2 s: each desk's status, current
//                                              handout, hand, pass, settings and cursor samples; the Hands panel; and the
//                                              desks' handouts again when they changed (hv: the fingerprint the page has)
//   POST /api/homeroom/:id/hands               { action: answer | pass | notNow | back, studentId } or { action: minutes, minutes }
//   POST /api/homeroom/:id/desk-flag           { studentId, flag: lock | hide | coming, on }
//   GET  /api/homeroom/:id/look/:sid           look at one student's desk: status, current handout, last pulse, their pad
//   POST /api/desk/:id/pulse                   a desk's or a handout game's pulse: { where, on, idle, step, cur, pad }
//   POST /api/desk/:id/hand                    their own hand: { action: raise, kind } | { action: lower } | { action: back }
// Watching desks and the full catalog (docs/decisions.md "Homeroom: watching desks and the full catalog"):
//   GET  /api/homeroom/:id/pulse?w=&look=&sv=&mv=&pv=  also: the desks on screen (w), the one open large (look) and the
//                                              versions the board has; -> screens (games' pictures), boards (Manipulatives
//                                              squares), bcur (their cursors), pads (doodle pads) of those desks only
//   POST /api/desk/:id/snap                    a game's small picture while watched: { img, w, h, cur, on } (memory only)
//   POST /api/homeroom/:id/see                 { studentId }: ask a student not in the room to share their screen
//   POST /api/desk/:id/see                     { allow }: the student's answer (Allow, Not now, Stop sharing)
//                                              (who may be watched: services/homeroom-watch.js seeOf)
// A student shows their screen to the class (CLASS_SHARE; services/homeroom-share.js; docs/decisions.md "Hub: a student
// shows their screen to the class (3 Dec 2026)"): off, each answers 404 and no poll carries share.
//   POST /api/homeroom/:id/share               { action: ask, studentId } | { action: stop } (teachers and aides only)
//   GET  /api/homeroom/:id/share?sv=           the projector's picture while a student shows theirs (the projector's access),
//                                              or, at their desk, on the pad, reading or in a tool, what it draws (view)
//   POST /api/desk/:id/share                   { action: yes | no | stop }: the student's own answer, or Stop sharing
//   POST /api/homeroom/:id/handouts           with { tool, to, instructions }: a Manipulatives tool (its live room)
// The day plan (docs/decisions.md "Homeroom: the day plan"; services/homeroom-plan.js; planned in the Oomba chat only):
//   GET  /api/homeroom/:id/plan                today's plan of the class with its timer (the plan pill)
//   POST /api/homeroom/:id/plan                { action: start | more | next | finish | clear | use (today's day of a
//                                              week plan on desks) | weekSwap { day, with } | weekClear { day } }
//                                              -> { plan (with week: the pill's week strip), summary?, toast? }
//   The projector's and a desk's state carry only the Now / Next part names and the timer (HP.publicView).
// Reading from the desk (docs/decisions.md "Homeroom: reading from the desk"; services/homeroom-reading.js):
//   POST /api/homeroom/:id/handouts            with { reading: true, bookId ('' for their own choice), to, instructions,
//                                              order, grade, dueAt }: hand out Reading (Read, Quiz, 3 notes)
//   GET  /api/desk/:id/reading/:clid           the student's own routine on a Reading handout (its step, book, page)
//   POST /api/desk/:id/reading/:clid           { action: choose, bookId } | { action: progress, page, aloud }
//                                              | { action: answer, i, c } | { action: notes, notes: { happened, word, think } }
//   GET  /api/desk/:id/reading/:clid/quiz      the quiz's questions (never the answers; written once per book if needed)
// K-2 mode, absent and at home (docs/decisions.md "Homeroom: K-2 mode, absent and at home"; services/homeroom-attendance.js):
//   POST /api/homeroom/:id/parents             the parents' view on or off: { on: true | false } (step 4d)
//   POST /api/homeroom/:id/student-draw        students may draw on the room in See the room: { on: true | false }
//   GET  /api/homeroom/:id/marks?v=            students' lines on the room, with whose: { on, v, marks? }
//   POST /api/homeroom/:id/marks               { action: remove, studentId } | { action: clear }
//   POST /api/homeroom/:id/k2                  the class's K-2 desks: { mode: '' (by grade) | on | off }, or one student's:
//                                              { studentId, mode: '' (as the class) | on | off }
//   POST /api/homeroom/:id/attendance          { studentId, status: absent | home | '' (here), tz } for today (a sub: /api/sub)
//   POST /api/homeroom/:id/asks                { id }: a question from home answered (an aide may too)
//   POST /api/desk/:id/ask                     a student at home asks: { kind: question | help, text }
// Onboarding, Needs a look, Oomba follow-ups (docs/decisions.md "Homeroom: onboarding, Needs a look, Oomba follow-ups"):
//   GET  /api/homeroom/:id/needs               Needs a look (services/homeroom-look.js): the class's teachers and aides
//                                              (the pulse carries it too while live); a sub's page has its own (subView)
//   POST /api/homeroom/:id/needs               { studentId, state: seen | snooze | '' (back), rule, key }: the teachers only
//   POST /api/homeroom/:id/tour                the first-run guide shown ({ done: true }) or to show again ({ done: false })
//   POST /api/homeroom/:id/plan                with action finish: also Oomba's follow-up card in the teacher's chat
//                                              (services/companion.js offerFollowUp) -> { follow: true }
//   POST /api/desk/:id/intro                   the student's intro card shown ({ done: true })
//   (the books: GET /api/library/books, routes/library.js; free reading's "Reading <book>" is the desk's pulse)
import { Router } from 'express';
import { html, raw, jsonData, esc } from '../views/html.js';
import { ico } from '../views/icon.js';
import { page, VERSION, onEveryPage } from '../views/layout.js';
import { rateLimit } from '../services/ratelimit.js';
import * as H from '../services/homeroom.js';
import * as GLA from '../services/grammar-lab-assign.js';
import * as GLAB from '../services/grammar-lab.js';
import * as HO from '../services/homeroom-handouts.js';
import * as HL from '../services/homeroom-lessons.js';
import * as HLIB from '../services/homeroom-library.js';
import * as HV from '../services/homeroom-live.js';
import * as HS from '../services/homeroom-staged.js';
import * as HP from '../services/homeroom-plan.js';
import * as WK from '../services/homeroom-week.js';
import crypto from 'node:crypto';
import { localeInfo } from '../i18n/index.js';
import { hasModel } from '../builder/anthropic.js';
import { canHost as liveCanHost } from '../services/classlive-access.js';
import { liveOn } from '../services/classlive-sessions.js';
import { requestOrigin } from '../services/frame.js';
import { qrSvg } from '../services/qr.js';
import * as SI from '../services/homeroom-signin.js';
import { signinView } from './homeroom-signin.js';
import express from 'express';
import * as blob from '../services/blobstore.js';
import * as S from '../services/schools.js';
import * as games from '../services/games.js';
import { freeToolAccess } from '../services/teacher-tools.js';
import { config } from '../config.js';
import { gcAfterAssign, gcCanPost } from './gclassroom.js';
import { markView } from './homeroom-views.js';
import * as SUP from '../services/homeroom-supports.js';
import * as HA from '../services/homeroom-aides.js';
import * as SB from '../services/homeroom-sub.js';
import { parseCookies } from '../auth.js';
import * as NB from '../services/notebook.js';
import * as HR from '../services/homeroom-reading.js';
import { readingResultsPage } from './homeroom-reading.js';
import * as AT from '../services/homeroom-attendance.js';
import * as PV from '../services/homeroom-parents.js';
import * as MK from '../services/homeroom-marks.js';
import * as HT from '../services/homeroom-tools.js';
import * as HPR from '../services/homeroom-present.js';
import * as HF from '../services/hub-files.js';
import * as DASH from '../services/dash.js';
import * as FG from '../services/figures.js';
import * as HW from '../services/homeroom-watch.js';
import * as SH from '../services/homeroom-share.js';
import * as F from '../services/game-folders.js';
import { SUBJECTS, SHELF_INFO, shelfGrades, CLASS_TOOLS } from '../learn.js';
import { GAMES_META } from '../services/companion-games.js';
import * as LS from '../services/lab-starts.js';
import { MIC_GAMES, MIC_POLICY, micGame } from '../services/mic-games.js';
import { quietGames, quietButton } from '../views/quiet-games.js';
import { openSubjects, slugHidden } from '../services/game-focus.js';
import { liveGameOf } from '../live/live-games.js';
import { TOOLS as MANIP_TOOLS, CATS as MANIP_CATS } from '../../public/js/manip-data.js';
import { practiceTasks } from '../../public/js/manip-tasks.js';
import * as NL from '../services/homeroom-look.js';
import * as IN from '../services/homeroom-intro.js';
import * as SETS from '../services/classlive-sets.js';
import * as M from '../services/manipulatives.js';
import * as LG from '../services/homeroom-livegame.js';
import { offerFollowUp } from '../services/companion.js';
import { companionPlanNote } from '../services/companion-settings.js';
import { hubWindowsFor } from '../services/hub-windows.js';

import { filterAsync } from '../db/each.js';

export const router = Router();
const STATUS = { aideNotYet: 409, noLiveGame: 404, liveFull: 409, liveLocked: 409, notFound: 404, tooBig: 413, forbidden: 403, drawOff: 403, deskLocked: 403, notHere: 403, tooFast: 429 };
const fail = (req, res, code) => res.status(STATUS[code] || 400).json({ error: req.t(`homeroom.errors.${code}`), code });
const send = (req, res, r) => (r.ok ? res.json(r) : fail(req, res, r.code));
const body = req => (req.body && typeof req.body === 'object' ? req.body : {});

// The gate: a class this person may run Homeroom for, else on to the site's 404 (the page's, or the API's JSON one).
// Step 3c (docs/decisions.md "Homeroom: supports, aides and sub links"): a class's aide (services/homeroom-aides.js) and
// a sub with that class's one-day link (services/homeroom-sub.js, the hr_sub cookie) get in too, but only to the
// addresses listed for them here; everything else of the class's Homeroom answers them 403. The services check again.
const HELPER_OK = {
  aide: [['GET', /^\/class\/[^/]+\/(?:homeroom|hub)\/?$/], ['GET', /^\/class\/[^/]+\/(?:homeroom|hub)\/projector\/?$/], ['GET', /^\/api\/homeroom\/[^/]+\/(state|handouts|plan|pulse|supports|marks|needs|share)$/],
    ['GET', /^\/api\/homeroom\/[^/]+\/files\/[^/]+$/],
    ['GET', /^\/api\/homeroom\/[^/]+\/look\/[^/]+$/], ['POST', /^\/api\/homeroom\/[^/]+\/(hands|desk-flag|asks|share)$/], ['POST', /^\/api\/homeroom\/[^/]+\/handouts\/[^/]+\/feedback$/]],
  sub: [['GET', /^\/class\/[^/]+\/(?:homeroom|hub)\/projector\/?$/], ['GET', /^\/api\/homeroom\/[^/]+\/(state|share)$/], ['GET', /^\/api\/homeroom\/[^/]+\/files\/[^/]+$/]],
};
/** The sub this request's hr_sub cookie stands for now ({ link, c, actor }), or null. */
export async function subOf(req) {
  if (req.hrSubOf === undefined) req.hrSubOf = await SB.subFromCookie(parseCookies(req)[SB.COOKIE]);
  return req.hrSubOf;
}
const helperMay = (role, req) => {
  const path = req.originalUrl.split('?')[0], m = req.method === 'HEAD' ? 'GET' : req.method;
  return (HELPER_OK[role] || []).some(([mm, re]) => mm === m && re.test(path));
};
export async function forbidden(req, res) {
  res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' });
  if (req.originalUrl.startsWith('/api/')) return res.status(403).json({ error: req.t('homeroom.errors.forbidden'), code: 'forbidden' });
  return await page(req, res, { title: req.t('homeroom.helpers.forbiddenTitle'), body: html`<div class="empty"><div class="emo">${ico('🔒', { size: 56 })}</div><h1>${req.t('homeroom.helpers.forbiddenTitle')}</h1><p>${req.t('homeroom.helpers.forbiddenText')}</p></div>` }, 403);
}
const gate = async (req, res, next) => {
  const c = await S.getClass(req.params.id);
  let role = (await H.canUseClass(req.user, c)) ? 'teacher' : c ? await H.helperRole(req.user, c) : null, actor = req.user;
  if (!role && c) { const x = await subOf(req); if (x && x.c.id === c.id) { role = 'sub'; actor = x.actor; req.hrSub = x; } }
  if (!role) return next('router');
  if (role !== 'teacher' && !helperMay(role, req)) return await forbidden(req, res);
  res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' });
  req.homeroomClass = c; req.hrRole = role; req.hrActor = actor;
  next();
};
router.use(['/class/:id/hub', '/class/:id/homeroom', '/api/homeroom/:id'], gate);
// The Hub was called Homeroom (docs/decisions.md "Homeroom is now the Hub"): an old address of a page,
// /class/:id/homeroom and everything under it, moves for good to the same place under /class/:id/hub, its query kept.
// Only pages move; the API keeps its /api/homeroom/... addresses.
router.get(/^\/class\/([^/]+)\/homeroom(\/.*)?$/, (req, res) => {
  const [path, ...q] = req.originalUrl.split('?');
  res.redirect(301, path.replace(/^(\/class\/[^/]+\/)homeroom/, '$1hub') + (q.length ? `?${q.join('?')}` : ''));
});

// The desk's gate: one of the class's own students, the class having Homeroom; else on to the site's 404.
// A shared device's desk reloaded after End class (its sign-in just ended: auth.js endedDevice) goes back to the class
// sign-in, /hr, as the open desk itself does (public/js/homeroom-desk.js), never "You were signed out" on a 404.
const deskGate = async (req, res, next) => {
  const c = await S.getClass(req.params.id);
  if (!(await H.canUseDesk(req.user, c))) {
    if (!req.user && c && !c.archived_at && req.sessionEnded && req.endedDevice === c.id && req.method === 'GET' && !req.originalUrl.startsWith('/api/')) {
      res.set('Cache-Control', 'no-store');
      return res.redirect(302, '/hr?ended=1');
    }
    return next('router');
  }
  res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' });
  req.homeroomClass = c;
  next();
};
router.use(['/class/:id/desk', '/api/desk/:id'], deskGate);

// The tabs a Homeroom teacher has on a class (Homeroom | Classroom | Dashboard) and the one page they are views of:
// routes/homeroom-views.js (docs/decisions.md "Homeroom: one page, three views").
export { homeroomTabs } from './homeroom-views.js';

// ---------------------------------------------------------------- the left panel's catalog
// docs/decisions.md "Homeroom: watching desks and the full catalog". The owner: "Let's make sure all of the games/lessons
// are available in the homeroom." Everything a teacher can assign elsewhere, each one a handout (tap it, then a desk, a
// group or Whole class; or drag it there) that plays in the in-desk player:
//   - Lessons I built: every game of their own (Build's All my games), not only the newest;
//   - My folders and Shared with me: each folder's games, the same lists as the class page's shelf (services/game-folders.js);
//   - Favorites: the games they tapped ❤️ on;
//   - Oomba lessons: everything Find Oomba lessons offers (routes/game-shelf.js oombaPane: the official Learn games with
//     a subject, the production Focus flags applied by listVisible and openSubjects), grouped by subject with the grades
//     on each, as Find Oomba lessons groups them; a game that is hosted live only (Quest Race...) is listed with Host live,
//     since a live game can't sit on one desk;
//   - Teaching tools: every Manipulatives tool, by its category (services/homeroom-tools.js: the tool's own live room),
//     and Figures (a teacher's worksheet maker: on My desk to open; its worksheets reach students as a lesson plan);
//   - My lesson plans and Reading as before (public/js/homeroom-lessons.js, the Story Library).
// One search box over all of it (title, subject, grade and kind words; no chips or grade menu); on a phone the bottom
// strip opens the same catalog in a sheet (public/js/homeroom-catalog.js).
const gradeNum = g => (g === 'K' ? 0 : Number(g));
const gradesOf = str => { const m = /^(K|\d)\s*-\s*(K|\d)$/.exec(String(str || '')); return m ? { from: gradeNum(m[1]), to: gradeNum(m[2]) } : null; };
async function deskLists(req) {
  const u = req.user, t = req.t, seen = new Set();
  const title = g => games.localizeGame(g, req.locale).title;
  const gameItem = g => ({ id: g.id, icon: g.icon || '🎮', title: title(g) });
  // An Oomba activity's search words: its tags and the chat's topics too (the pilot playthrough, 5 Dec 2026: "chemistry",
  // "forces" and "algebra" found nothing), so the drawer's one search box finds it by topic as well as by name.
  // a Science or Math Lab activity's parts, for the hand-out sheet's Start at (services/lab-starts.js)
  const startsOf = g => { const c = LS.startChoices(t, g); return c.length ? c.map(({ value, label }) => ({ value, label })) : null; };
  const topicWords = g => { const m = GAMES_META.find(x => x.slug === g.slug); return [String(g.tags || '').replace(/,/g, ' '), m ? m.topics.join(' ') : ''].filter(Boolean).join(' '); };
  const gamesFrom = async list => (await filterAsync(list, async g => await HO.listable(u, g))).map(gameItem);
  const mine = await gamesFrom((await games.myGames(u.id, 200)).filter(g => g.status !== 'deleted'));
  const folders = (await Promise.all((await F.foldersOf(u.id)).map(async f => ({
    name: f.name,
    items: await gamesFrom(await F.gamesIn(u, f.id))
  })))).filter(f => f.items.length);
  const shared = (await Promise.all((await F.sharedWith(u)).map(async f => ({
    name: f.name,
    by: f.owner_name || '',
    items: await gamesFrom(await F.gamesIn(u, f.id))
  })))).filter(f => f.items.length);
  const favorites = await gamesFrom(await games.favorites(u, u.id, 100));
  // Oomba lessons: the same list as Find Oomba lessons (routes/game-shelf.js oombaPane), every one of them
  const host = liveOn() && (await liveCanHost(u)) && !req.homeroomClass.archived_at;
  const cls = encodeURIComponent(req.homeroomClass.id);
  const oomba = [], live = [];
  const learn = await games.listVisible(u, { shelf: 'learn', official: true, order: 'plays', limit: 200 });
  // Atlas Quest has one door (docs/decisions.md "Atlas Quest: one door"): its Live games card opens the game's first
  // screen (Play, Host live, Build a lesson) over the board, named as the game is; with no solo game, the live setup.
  const doors = { 'atlas-quest-live': learn.find(x => x.slug === 'atlas-quest' && x.source === 'seed') || null };
  for (const g of learn) {
    // (an official Learn game with no subject yet is listed too, under More games: a superset of Find Oomba lessons)
    const info = SHELF_INFO[g.slug] || { subject: 'more' }; if (seen.has(g.id)) continue;
    seen.add(g.id);
    const gr = shelfGrades(g.slug), grades = gr ? { from: gradeNum(gr.from), to: gradeNum(gr.to) } : null;
    if (await HO.listable(u, g)) oomba.push({ ...gameItem(g), subject: info.subject, grades, words: topicWords(g), starts: startsOf(g) });
    // a live-only game (Brain Board, Would You Rather Live, Atlas Quest Live, Quest Race...): hosted inside Homeroom
    // (docs/decisions.md "Homeroom: live games inside Homeroom, a simpler Find lessons"), the class already chosen
    else { const lg = liveGameOf(g); if (lg && !lg.play && host && !slugHidden(g.slug)) { const door = doors[g.slug]; live.push({ ...gameItem(g), subject: info.subject, grades, ...(door ? { title: title(door), door: door.slug } : { live: `/live?mode=${lg.mode}&class=${cls}` }) }); } }
  }
  // Oomba's other activities that aren't on the Learn shelf (Arithmetic Lab, Algebra Builder: the owner, 1 Dec 2026, "We
  // should be able to [hand them out] too"): listed and handed out like the Learn games, the student's desk opening
  // the same activity (/play/<slug>). The chat's activity cards offer Hand out for each of them (services/companion.js
  // searchGames handOut). Not the classroom tools (the noise meters are for the teacher's screen) nor live-only ones.
  for (const m of GAMES_META) {
    if (m.live || CLASS_TOOLS.includes(m.slug)) continue;
    const g = await games.getGameBySlug(m.slug);
    if (!g || seen.has(g.id) || g.status !== 'published' || g.source !== 'seed' || !(await HO.listable(u, g))) continue;
    seen.add(g.id);
    oomba.push({ ...gameItem(g), subject: SHELF_INFO[m.slug] ? SHELF_INFO[m.slug].subject : m.subject, grades: { from: m.grades[0], to: m.grades[1] }, words: topicWords(g), starts: startsOf(g) });
  }
  if (host) {
    // the teacher's own live question sets (and the school's shared ones): the landing opens with the set picked
    const sets = await SETS.listFor(u);
    for (const x of [...sets.mine, ...sets.school].filter(x => x.ready).slice(0, 24)) live.push({ icon: '❓', title: x.title, kindKey: 'liveSet', live: `/live?set=${encodeURIComponent(`set:${x.id}`)}&class=${cls}` });
    // and every other kind of live lesson (quizzes from the question bank, memory and word sets, quick live): the landing
    live.push({ icon: '📡', title: t('homeroom.catalog.hostAny'), kindKey: 'liveAny', live: `/live?class=${cls}` });
  }
  const subjects = openSubjects(SUBJECTS, SHELF_INFO).filter(x => oomba.some(g => g.subject === x.key));
  // (a lesson for any subject, a live quiz, or one with a subject that has no chip yet: More games)
  for (const g of oomba) if (!subjects.some(x => x.key === g.subject)) g.subject = 'more';
  for (const g of live) if (g.subject && !subjects.some(x => x.key === g.subject)) g.subject = 'more';
  const more = oomba.some(g => g.subject === 'more');
  const manip = (await freeToolAccess(u, config.manipulatives)) === 'yes';   // free for every teacher (teacher-tools.js)
  // (every Manipulatives tool and its practice is math: manip-data.js CATS; the search finds them by "math" too)
  const tools = manip ? MANIP_TOOLS.map(tl => ({ id: `T:manip:${tl.slug}`, icon: tl.emoji, title: tl.name, cat: tl.cat, grades: gradesOf(tl.grades), gradesText: tl.grades, subject: 'math' })) : [];
  // each tool's practice tasks as lessons (docs/decisions.md "Manipulatives: tasks you can practice and assign"): a task
  // hands out N questions, each student their own variations
  const tasks = manip ? practiceTasks().map(x => ({ id: `T:task:${x.id}`, icon: MANIP_TOOLS.find(tl => tl.slug === x.slug).emoji, title: x.task.title, tool: x.slug, grades: { from: gradeNum(x.task.grade), to: gradeNum(x.task.grade) }, ccss: x.task.ccss, subject: 'math' })) : [];
  const figures = (await freeToolAccess(u, config.figures)) === 'yes' ? [{ id: 'T:figures', icon: '📐', title: t('homeroom.panel.figures'), mineOnly: true }] : [];
  // Grammar Lab's units (behind GRAMMAR_LAB, for a teacher it lets in: services/grammar-lab-assign.js), by band: each
  // hands out like a Manipulatives task, a graded class assignment that is done when every topic in it is mastered.
  const grammar = (await GLA.canAssignTo(u, req.homeroomClass)) ? GLAB.bands().flatMap(b => GLAB.pathwaysOf(b.id).map(p => ({ id: `T:gl:${b.id}/${p.id}`, icon: '🔤', title: p.title, lang: 'en', band: b.id,
    grades: { from: b.id === 'k-2' ? 0 : Number(b.id.split('-')[0]), to: Number(b.id.split('-')[1]) }, sub: `grammar ${t('grammarLab.title')} ${t('grammarLab.band', { grades: b.grades })}`, n: p.topics.length }))) : [];
  const library = await libraryFor(req, { subjects, host });
  // The quiet games (the classroom noise meters: services/mic-games.js MIC_GAMES; the owner, 1 Dec 2026: "Just allow
  // them to open any of the quiet games in the hub"): opened on the teacher's own screen in the Hub's game layer, never
  // handed out. Their play page listens there, as anywhere (the game frame never does).
  const quiet = (await filterAsync(
    await Promise.all([...MIC_GAMES].map(async slug => await games.getGameBySlug(slug))),
    async g => g && (await micGame(g)) && !slugHidden(g.slug)
  )).map(g => ({ id: `Q:${g.slug}`, quiet: g.slug, icon: g.icon || '🤫', title: title(g), sub: `quiet noise meter classroom ${t('homeroom.catalog.quiet')}` }));
  // Upload from your computer (a teacher's own files: services/hub-files.js): the class's teachers, never an aide
  const upload = await H.canUseClass(u, req.homeroomClass);
  return { mine, folders, shared, favorites, oomba, live, subjects, more, tools, tasks, figures, grammar, library, quiet, upload };
}
/**
 * My library's cards (services/homeroom-library.js), newest first, as the catalog shows them: the server's page and
 * GET /api/homeroom/:id/library (a build the chat just made shows at once: docs/decisions.md "Chat: one Assign card,
 * Open in Hub (1 Dec 2026)"). A quiz set ready to host is hosted live with the class; a saved board is picked like a
 * teaching tool (B:<board>, its tool: Start with my class loads it, Hand out, Full page), a worksheet too (W:<sheet>:
 * Show on my screen, Hand out, My desk), each where the teacher may use that tool here; anything else that can't be
 * handed out opens its page (docs/decisions.md "Hub: My library lists everything").
 */
async function libraryFor(req, { subjects = null, host = null } = {}) {
  const u = req.user, t = req.t, c = req.homeroomClass, cls = encodeURIComponent(c.id);
  const library = await HLIB.hubLibrary(u, c, { t, locale: req.locale });
  if (subjects) for (const x of library) if (x.subject && !subjects.some(y => y.key === x.subject)) delete x.subject;
  const live = host === null ? liveOn() && (await liveCanHost(u)) && !c.archived_at : host;
  const ready = live ? new Set((await SETS.listFor(u)).mine.filter(x => x.ready).map(x => x.id)) : new Set();
  const boards = (await freeToolAccess(u, config.manipulatives)) === 'yes' && (await M.canHostClass(u, c)), sheets = (await freeToolAccess(u, config.figures)) === 'yes';
  for (const x of library) {
    if (x.kind === 'quiz' && ready.has(x.ref)) x.live = `/live?set=${encodeURIComponent(`set:${x.ref}`)}&class=${cls}`;
    else if (x.kind === 'board' && boards && x.tool) { x.id = `B:${x.ref}`; x.full = x.openHref; }
    else if (x.kind === 'worksheet' && sheets) { x.id = `W:${x.ref}`; x.full = x.openHref; }
    else if (x.openHref) x.href = x.openHref;
  }
  return library;
}
/** My library's section of the catalog (catalogHtml, and the drawer's refresh: GET /api/homeroom/:id/library). */
function librarySectionHtml(t, library, seeAll) {
  const lib = (library || []).map(x => ({ ...x, lk: x.kind }));
  return lib.length ? html`<section class="hr-csec" data-csec="library"><h2 class="hr-cap">${t('myLibrary.title')}</h2>${catGroup(t, 'library', html`📚 ${t('myLibrary.title')}`, lib, 'lib', x => x.kindLine)}${seeAll}</section>` : '';
}
const catCards = (t, list, k, kind) => html`<ul class="hr-items hr-cgrid">${list.map(x => row(t, x, k, typeof kind === 'function' ? kind(x) : kind))}</ul>`;
const catGroup = (t, key, label, list, k, kind = '', { head = false } = {}) => (list.length ? html`<div class="hr-cgroup" data-cgroup="${key}"${head ? raw(' data-keephead') : ''}><h3 class="hr-csum"><span dir="auto">${label}</span><span class="hr-ccount" data-ccount>${list.length}</span></h3>${catCards(t, list, k, kind)}</div>` : '');
const seeAllHtml = t => html`<button type="button" class="hr-seeall" data-cseeall hidden data-all="${t('homeroom.catalog.seeAll', { count: 2 }).replace('2', '{n}')}" data-fewer="${t('homeroom.catalog.fewer')}"></button>`;
const gradeLabel = (t, g) => (!g ? '' : g.from === g.to ? (g.from ? t('learn.tab.gradeN', { n: g.from }) : t('learn.tab.gradeK')) : t('learn.grades', { from: g.from ? String(g.from) : 'K', to: g.to ? String(g.to) : 'K' }));
const searchText = (...parts) => parts.filter(Boolean).join(' ').toLowerCase();
/**
 * One card of the catalog (docs/decisions.md "Homeroom: live games inside Homeroom, a simpler Find lessons"): its icon
 * big, its name (two lines at most), and a short line saying what it is and for which grades. k: what kind it is (game,
 * live, tool, task, figures, mine, lib, grammar), which the search reads with the card's subject and grades. A card
 * that hands out is a [data-hritem] button (tap it, then a desk; or drag it there; in Select mode, tap several); a live
 * game is a [data-hrlive] button that hosts it in a layer over the board (public/js/homeroom-livegame.js).
 */
const row = (t, x, k, kindLine = '') => {
  const g = x.grades || null, data = raw(` class="hr-cc" data-k="${k}"${x.lk ? ` data-lk="${esc(x.lk)}"` : ''} data-q="${esc(searchText(x.title, x.sub))}"${x.subject ? ` data-subject="${esc(x.subject)}"` : ''}${g ? ` data-gf="${g.from}" data-gt="${g.to}"` : ''}`);
  const line = [kindLine, g ? gradeLabel(t, g) : ''].filter(Boolean).join(' · ');
  const inner = html`<span class="hr-ico" aria-hidden="true">${ico(x.icon, { size: 28 })}</span><span class="hr-ctext"><span class="hr-itemt"${x.lang ? raw(` lang="${x.lang}"`) : ''} dir="auto">${x.title}</span>${line ? html`<span class="hr-ckind">${line}</span>` : ''}</span>`;
  // a quiet game (a classroom noise meter): Show on my screen, in the Hub's game layer (public/js/homeroom.js)
  if (x.quiet) return html`<li${data}><button type="button" class="hr-item hr-ccard hr-opencard" data-hrquiet="${x.quiet}" data-icon="${x.icon}">${inner}<span class="hr-ctag">${ico('📺', { size: 14 })} ${t('homeroom.catalog.quietTag')}</span></button></li>`;
  if (x.door) return html`<li${data}><button type="button" class="hr-item hr-ccard hr-livecard" data-hrdoor="${x.door}" data-icon="${x.icon}">${inner}<span class="hr-ctag">${ico('📡', { size: 14 })} ${t('homeroom.catalog.hostLive')}</span></button></li>`;
  if (x.live) return html`<li${data}><button type="button" class="hr-item hr-ccard hr-livecard" data-hrlive="${x.live}" data-icon="${x.icon}">${inner}<span class="hr-ctag">${ico('📡', { size: 14 })} ${t('homeroom.catalog.hostLive')}</span></button></li>`;
  // a teacher's own file kept in My library (services/hub-files.js): opens over the board (public/js/homeroom-files.js)
  if (x.file) return html`<li${data}><button type="button" class="hr-item hr-ccard hr-opencard" data-hrfile="${x.file.id}" data-kind="${x.file.kind}" data-title="${x.title}">${inner}<span class="hr-ctag">${t('myLibrary.act.open')}</span></button></li>`;
  // a card that opens its own page (My library's saved boards and worksheets). A saved board's tool and id are on it
  // (data-board, data-tool) for a later "Start on my board" beside Open.
  // (a deck: data-hrdeck, its slideshow in a Hub window when the Hub has them: public/js/homeroom.js)
  if (x.href) return html`<li${data}><a class="hr-item hr-ccard hr-opencard" href="${x.href}"${x.kind === 'board' ? raw(` data-board="${esc(x.ref)}" data-tool="${esc(x.tool || '')}"`) : x.kind === 'deck' ? raw(` data-hrdeck="${esc(x.ref)}"`) : ''}>${inner}<span class="hr-ctag">${t('myLibrary.act.open')}</span></a></li>`;
  return html`<li${data}><button type="button" class="hr-item hr-give hr-ccard" data-hritem="${x.id}" data-icon="${x.icon}"${x.tool && x.kind === 'board' ? raw(` data-tool="${esc(x.tool)}"`) : ''}${x.full ? raw(` data-full="${esc(x.full)}"`) : ''}${x.starts ? raw(` data-starts="${esc(JSON.stringify(x.starts))}" data-startl="${esc(t('labStart.label'))}"`) : ''} aria-pressed="false">${inner}${x.mineOnly ? html`<span class="hr-ctag">${t('homeroom.catalog.myDeskOnly')}</span>` : ''}<span class="hr-ccheck" aria-hidden="true"></span></button></li>`;
};
/** A row of the panel's own short lists (Reading, Class flow): an item that hands out, or one that is used right away. */
const plainRow = x => (!x.id ? html`<li class="hr-item hr-later"><span class="hr-ico" aria-hidden="true">${ico(x.icon, { size: 18 })}</span><span class="hr-itemt" dir="auto">${x.title}</span></li>`
  : html`<li><button type="button" class="hr-item hr-give" data-hritem="${x.id}" data-icon="${x.icon}" aria-pressed="false"><span class="hr-ico" aria-hidden="true">${ico(x.icon, { size: 18 })}</span><span class="hr-itemt" dir="auto">${x.title}</span></button></li>`);
/**
 * The catalog's markup: the search box and Select (several at once), then the cards; no filter chips and no grade menu
 * (the search finds by title, subject, grade and kind). With nothing searched, the cards are in parts under plain
 * headers (Activities by subject, Live activities, Teaching tools by category and each tool's practice, then the
 * teacher's own activities and lesson plans at the bottom), each showing its first few with See all; a search shows one
 * grid of what fits. Empty groups are never shown; a Build an activity card ends the list.
 */
function catalogHtml(req, lists) {
  const t = req.t, L = lists;
  const group = (key, label, list, k, kind = '', o = {}) => catGroup(t, key, label, list, k, kind, o);
  const seeAll = seeAllHtml(t);
  const subjName = key => (key === 'more' ? t('homeroom.catalog.moreGames') : t(`learn.tab.subjects.${key}`));
  const gameKind = x => subjName(x.subject);
  const bySubject = [...L.subjects.map(x => group(`s-${x.key}`, html`${x.emoji} ${t(`learn.tab.subjects.${x.key}`)}`, L.oomba.filter(g => g.subject === x.key).map(g => ({ ...g, sub: [t(`learn.tab.subjects.${g.subject}`), g.words].filter(Boolean).join(' ') })), 'game', gameKind)),
    L.more ? group('s-more', html`✨ ${t('homeroom.catalog.moreGames')}`, L.oomba.filter(g => g.subject === 'more').map(g => ({ ...g, sub: g.words || '' })), 'game', gameKind) : ''];
  const liveKind = x => t(x.kindKey === 'liveSet' ? 'homeroom.catalog.kind.liveSet' : x.kindKey === 'liveAny' ? 'homeroom.catalog.kind.liveAny' : 'homeroom.catalog.kind.live');
  const byCat = MANIP_CATS.map((name, i) => group(`m-${i}`, name, L.tools.filter(x => x.cat === i).map(x => ({ ...x, sub: `manipulatives ${name}` })), 'tool', t('homeroom.catalog.kind.tool'), { head: true }));
  // each tool's practice under it: find the tool, then its tasks (they hand out as graded lessons)
  const taskGroups = [...new Set(L.tasks.map(x => x.tool))].map(slug => { const tl = L.tools.find(x => x.id === `T:manip:${slug}`);
    return group(`mt-${slug}`, html`${tl ? tl.icon : '🧮'} ${t('homeroom.catalog.toolLessons', { tool: tl ? tl.title : slug })}`, L.tasks.filter(x => x.tool === slug).map(x => ({ ...x, sub: `manipulatives ${tl ? tl.title : ''} ${x.ccss}` })), 'task', t('homeroom.catalog.kind.practice'), { head: true }); });
  const lessonKind = t('homeroom.catalog.kind.lesson');
  const glBands = [...new Set((L.grammar || []).map(x => x.band))];
  const glGroups = glBands.map(bid => group(`gl-${bid}`, html`🔤 ${t('grammarLab.band', { grades: (GLAB.band(bid) || {}).grades || bid })}`, L.grammar.filter(x => x.band === bid), 'grammar', x => t('homeroom.catalog.kind.grammar', { count: x.n }), { head: true }));
  const lib = (L.library || []).map(x => ({ ...x, lk: x.kind }));
  const total = lib.length + (L.grammar || []).length + L.mine.length + L.oomba.length + L.tools.length + L.tasks.length + L.figures.length + L.favorites.length + L.folders.reduce((n, f) => n + f.items.length, 0) + L.shared.reduce((n, f) => n + f.items.length, 0);
  // The search box is the only filter (docs/decisions.md "Hub: the Lessons drawer is search only"): beside a card's own
  // words (title and data-q), each query word may name what kind it is, its subject or a grade. The words for each
  // kind, in English and the page's language, ride on the catalog (data-ckw); public/js/homeroom-catalog.js reads them.
  const subjWords = Object.fromEntries([['math', `math maths ${t('learn.tab.subjects.math')}`], ...L.subjects.map(x => [x.key, `${x.key} ${t(`learn.tab.subjects.${x.key}`)}`]), ['more', t('homeroom.catalog.moreGames')]]);
  const gameWords = `activity activities game games ${t('homeroom.catalog.games')} ${lessonKind}`;
  const mineWords = `my mine own ${t('homeroom.catalog.mine')} ${t('homeroom.catalog.allMine')} ${t('myLibrary.title')}`;
  const planWords = `lesson plan plans ${t('homeroom.catalog.plans')} ${t('homeroom.panel.myLessons')}`;
  const toolWords = `teaching tools tool manipulatives ${t('homeroom.catalog.tools')} ${t('homeroom.catalog.kind.tool')}`;
  const libWords = { game: `${mineWords} ${gameWords}`, activity: `${mineWords} ${gameWords} set sets ${t('myLibrary.types.activities')}`, plan: `${mineWords} ${planWords}`,
    board: `${mineWords} board boards ${t('myLibrary.types.boards')} manipulatives ${t('homeroom.catalog.kind.tool')}`,
    worksheet: `${mineWords} worksheet worksheets test tests figures ${t('myLibrary.types.worksheets')}`,
    quiz: `${mineWords} quiz quizzes quiz set live ${t('myLibrary.types.quizzes')}` };
  const kw = { subj: subjWords, game: gameWords, mine: mineWords, lib: libWords, plan: planWords,
    live: `live ${t('homeroom.catalog.live')} ${t('homeroom.catalog.kind.live')} ${t('homeroom.catalog.hostLive')}`,
    tool: toolWords, task: `${toolWords} practice ${t('homeroom.catalog.kind.practice')}`, figures: toolWords,
    grammar: `grammar ${t('grammarLab.title')} ${t('homeroom.catalog.kind.grammar', { count: 1 })}`,
    recent: `recent ${t('homeroom.catalog.recent')}` };
  return html`<div class="hr-catalog" data-catalog data-ckw="${JSON.stringify(kw)}" data-cgrade="${t('learn.tab.gradeN', { n: '{n}' })}" data-cgradek="${t('learn.tab.gradeK')}">
    <div class="hr-cfind" role="search">
      <label class="sr-only" for="hr-cq">${t('homeroom.catalog.search')}</label>
      <input class="input hr-cq" id="hr-cq" type="search" data-cq placeholder="${t('homeroom.catalog.search')}" autocomplete="off">
      <div class="hr-cfrow"><button type="button" class="chip hr-cselect" data-cselect aria-pressed="false">${ico('☑️', { size: 14 })} ${t('homeroom.multi.select')}</button></div>
      ${L.upload ? html`<button type="button" class="btn hr-chunk hr-cupload" data-hrupload>${ico('📤', { size: 18 })} <span>${t('homeroom.files.upload')}</span></button><p class="small muted hr-cuploadhint">${t(HF.slidesOpen() ? 'homeroom.files.uploadHintSlides' : 'homeroom.files.uploadHint')}</p>` : ''}
      <p class="small muted hr-cnone" data-cnone hidden>${t('homeroom.catalog.none')}</p>
      <p class="sr-only" aria-live="polite" data-cstatus data-one="${t('homeroom.catalog.found', { count: 1 })}" data-many="${t('homeroom.catalog.found', { count: 2 }).replace('2', '{n}')}"></p>
    </div>
    ${L.oomba.length ? html`<section class="hr-csec" data-csec="games"><h2 class="hr-cap">${t('homeroom.catalog.games')}</h2>${bySubject}${seeAll}</section>` : ''}
    ${L.live.length ? html`<section class="hr-csec" data-csec="live"><h2 class="hr-cap">${t('homeroom.catalog.live')}</h2>${group('live', html`📡 ${t('homeroom.catalog.liveLead')}`, L.live, 'live', liveKind)}${seeAll}</section>` : ''}
    ${L.tools.length || L.figures.length || (L.quiet || []).length ? html`<section class="hr-csec" data-csec="tools"><h2 class="hr-cap" data-ctools>${t('homeroom.catalog.tools')}</h2>${byCat}${taskGroups}${L.figures.length ? group('figures', html`📐 ${t('homeroom.panel.figures')}`, L.figures, 'figures') : ''}${(L.quiet || []).length ? group('quiet', html`🤫 ${t('homeroom.catalog.quiet')}`, L.quiet, 'tool', t('homeroom.catalog.quietKind')) : ''}${seeAll}</section>` : ''}
    ${(L.grammar || []).length ? html`<section class="hr-csec" data-csec="grammar"><h2 class="hr-cap">${t('grammarLab.title')}</h2>${glGroups}${seeAll}</section>` : ''}
    ${librarySectionHtml(t, L.library, seeAll)}
    <section class="hr-csec" data-csec="lessons"><h2 class="hr-cap">${t('homeroom.catalog.lessons')}</h2>
      ${L.mine.length ? group('mine', html`🧑‍🏫 ${t('homeroom.catalog.allMine')}`, L.mine, 'mine', lessonKind) : ''}
      ${L.folders.map((f, i) => group(`f-${i}`, html`📁 ${f.name}`, f.items, 'mine', lessonKind))}
      ${L.shared.map((f, i) => group(`sh-${i}`, html`🤝 ${f.name}${f.by ? html` · ${f.by}` : ''}`, f.items, 'mine', lessonKind))}
      ${L.favorites.length ? group('fav', html`❤️ ${t('homeroom.catalog.favorites')}`, L.favorites, 'mine', lessonKind) : ''}
      <div class="hr-cgroup" data-cgroup="plans" data-plans><h3 class="hr-csum"><span>📄 ${t('homeroom.panel.myLessons')}</span><span class="hr-ccount" data-ccount></span></h3><div id="hr-lessons" class="hr-lessons"></div></div>
      ${seeAll}
      <ul class="hr-items hr-cgrid hr-cend"><li class="hr-cc hr-cbuild" data-k="build" data-q="${searchText(t('homeroom.catalog.buildLesson'), t('homeroom.catalog.buildLessonText'))}"><a class="hr-item hr-ccard hr-buildcard" href="/build/new"><span class="hr-ico hr-buildico" aria-hidden="true">+</span><span class="hr-ctext"><span class="hr-itemt">${t('homeroom.catalog.buildLesson')}</span><span class="hr-ckind">${t('homeroom.catalog.buildLessonText')}</span></span></a></li></ul>
    </section>
    <div class="hr-cselbar" data-cselbar hidden role="status"></div>
    <span hidden data-ctotal="${total}"></span>
  </div>`;
}

router.get('/class/:id/hub', async (req, res) => {
  const t = req.t, c = req.homeroomClass, u = req.user, aide = req.hrRole === 'aide';
  // The class's teachers: this page may pass the microphone to a quiet game's own play page in its game layer ('self',
  // never '*'; the game frame inside keeps microphone=(); docs/decisions.md "Hub: the quiet games on my screen").
  // (an aide too, for the quiet games: the owner, 2 Dec 2026, "Aides and subs should also be able to")
  if (req.hrRole === 'teacher' || req.hrRole === 'aide') res.set('Permissions-Policy', MIC_POLICY);
  const room = await H.roomOf(c.id);
  // Hub windows (services/hub-windows.js, HUB_WINDOWS): a class's teacher only; off, the page is exactly as before
  const win = !aide && hubWindowsFor(u);
  // The shared bar's Hub part (routes/homeroom-views.js; docs/decisions.md "Hub layout: rail, drawers and dock"): only
  // the day plan's Now pill (public/js/homeroom-plan.js) and the live status ("Live · 24 min · 22 of 24 here"). Every
  // tool is on the rail (its drawers) or the dock over the board (public/js/homeroom-hub.js). An aide (step 3c) gets the
  // same bar on its own (no Classroom or Dashboard) with an Aide chip.
  const acts = html`<span class="hr-plan" id="hr-plan"></span>
        <span class="hr-livestat" id="hr-live" role="status"${(await H.liveOf(c.id)) ? '' : raw(' hidden')}><span class="hr-lsdot" aria-hidden="true"></span><b>${t('homeroom.live')}</b></span>`;
  if (!aide) await markView(req, c, 'homeroom', acts);
  const lists = aide ? null : await deskLists(req);
  // a tool handed out yesterday: its room (ended by itself after 12 hours) opens again for its host (services/homeroom-tools.js)
  if (!aide) await HT.keepOpen(u, c);
  const section = (k, items, empty = '') => html`<h2 class="hr-cap">${t(`homeroom.panel.${k}`)}</h2>${items.length ? html`<ul class="hr-items">${items.map(plainRow)}</ul>` : empty ? html`<p class="hr-empty small">${empty}</p>` : ''}`;
  const board = html`<div id="homeroom" class="hr${aide ? ' hr-aide' : ''}">
      <div class="hr-body">
        <nav class="hr-rail" id="hr-rail" aria-label="${t('homeroom.rail')}"></nav>
        <aside class="hr-panel hr-drawer" id="hr-panel" data-drawer="lessons" aria-labelledby="hr-dr-lessons-h" hidden>
          <div class="hr-drhead"><h2 class="hr-drh" id="hr-dr-lessons-h">${t('homeroom.panel.handOut')}</h2><button type="button" class="hr-drx" data-hrdrx aria-label="${t('homeroom.closePanel')}"><span aria-hidden="true">✕</span></button></div>
          <div class="hr-groupchips" id="hr-groupchips"></div>
          <p class="hr-soon small" id="hr-givehint">${ico('👆', { size: 16 })} ${t('homeroom.panel.handOutHint')}</p>
          ${lists ? '' : html`<div id="hr-lessons" class="hr-lessons" hidden></div>`}
          <button type="button" class="hr-item hr-cphone" data-hr="catalog">${ico('🔎', { size: 18 })}<span class="hr-itemt">${t('homeroom.catalog.open')}</span></button>
          ${lists ? catalogHtml(req, lists) : ''}
          ${section('reading', [{ id: 'R:', icon: '📖', title: t('homeroom.panel.readAny') }])}
          <ul class="hr-items hr-readmore"><li><button type="button" class="hr-item hr-pickbook" data-hr="pickbook"><span class="hr-ico" aria-hidden="true">${ico('📚', { size: 18 })}</span><span class="hr-itemt">${t('homeroom.panel.chooseBook')}</span></button></li></ul>
          ${section('flow', [{ icon: '🧠', title: t('homeroom.panel.brainBreak') }, { icon: '🗒️', title: t('homeroom.panel.note') }, { icon: '⏱️', title: t('homeroom.panel.timer') }])}
        </aside>
        <div class="hr-stage" id="hr-stage">
          <div class="rm rm-teacher hr-board" id="hr-board" tabindex="-1" aria-label="${t('homeroom.boardLabel')}"><div class="rm-world" id="hr-world"><p class="muted hr-loading">${t('homeroom.loading')}</p></div></div>
          <div class="hr-seatbar" id="hr-seatbar" hidden></div>
          <div class="rm-float hr-zoom" id="hr-zoom"></div><div class="rm-float hr-mini" id="hr-mini"></div>
          <div class="hr-dock" id="hr-dock" role="toolbar" aria-label="${t('homeroom.dock')}"></div>
          <div class="hr-morewrap"><div id="hr-menu"></div></div>
          <div id="hr-dialog"></div>
        </div>
      </div>
      <noscript><p class="notice warn">${t('homeroom.noscript')}</p></noscript>
    </div>`;
  // An aide's page: the same board and bar, outside the three views (they see neither Classroom nor Dashboard).
  const body = aide ? html`<div class="cv" id="cv-aide" data-view="homeroom">
      <header class="cv-bar" id="cv-bar"><div class="cv-nav"><span class="hr-aidecls" dir="auto">${c.name}</span><span class="hr-aidechip" title="${t('homeroom.helpers.aideChipHint')}">${ico('🧑‍🏫', { size: 18 })} ${t('homeroom.helpers.aideChip')}</span>${quietButton(t, await quietGames(req.locale))}</div>
        <div class="cv-acts cv-acts-homeroom hr" data-cv-acts="homeroom">${acts}</div></header>
      <div class="cv-views"><section class="cv-view cv-view-homeroom" data-cv-view="homeroom" aria-label="${t('homeroom.tabs.homeroom')}">${board}</section></div></div>` : board;
  await page(req, res, {
    title: t('homeroom.pageTitle', { class: c.name }), active: 'classes', bodyClass: aide ? 'hr-page cv-page cv-on-homeroom hr-aidepage' : 'hr-page', scripts: ['/js/homeroom.js'], i18n: ['js.homeroom-use', 'js.manip-room', 'js.manip', 'js.board-ann', 'js.homeroom-watch', 'js.homeroom-shareview', 'js.homeroom-catalog', 'js.homeroom-figscreen', 'js.homeroom-files', 'js.homeroom-classroom', 'js.homeroom-livegame', 'js.homeroom-multi', 'js.homeroom-signin-panel', 'js.homeroom-lessons', 'js.homeroom-live', 'js.homeroom-plan', 'js.homeroom-helpers', 'js.notebook', 'js.homeroom-reading', 'js.homeroom-due', 'js.homeroom-look', ...(win ? ['js.hub-windows'] : [])],
    head: raw(`<link rel="stylesheet" href="/css/manipulatives.css?v=${VERSION}"><link rel="stylesheet" href="/css/homeroom.css?v=${VERSION}">${win ? `<link rel="stylesheet" href="/css/hub-windows.css?v=${VERSION}">` : ''}${aide ? `<link rel="stylesheet" href="/css/class-views.css?v=${VERSION}">` : ''}`),
    body: html`${jsonData('page-data', { classId: c.id, className: c.name, role: aide ? 'aide' : 'teacher', room, libraryGrade: HR.libraryGrade(c.grade), live: await H.liveOf(c.id), handouts: await HO.boardView(c, req.locale), instructionsMax: HO.INSTRUCTIONS_MAX,
      gc: aide ? false : await gcCanPost(req, c), stickers: Object.keys(HO.STICKERS).map(k => ({ k, src: HO.stickerSrc(k), label: t(`homeroom.stickers.${k}`) })), commentMax: HO.COMMENT_MAX,
      // Hub: a Figures worksheet on the class screen (services/homeroom-present.js), shown again after a reload
      present: aide ? null : await HPR.viewOf(c.id, null, { lang: req.locale }), boardFiles: aide ? [] : await HF.boardOf(u, c), slides: !aide && HF.slidesOpen(), figures: !aide && (await FG.canMake(u)),
      lessons: aide ? [] : await HL.listMine(u, req.locale), staged: aide ? [] : await HS.stagedFor(u, c, req.locale, t), stagedMax: HS.STAGED_MAX, lessonGames: aide ? [] : await HL.lessonGames(u, req.locale), lessonsMax: HL.LESSONS_MAX, titleMax: HL.TITLE_MAX, ai: !aide && hasModel() && (await liveCanHost(u)),
      // the ⋯ menu's Host a live game (the Classroom view no longer has one; docs/decisions.md "A calmer Classroom view on phones")
      hostLive: !aide && !c.archived_at && liveOn() && (await liveCanHost(u)) ? `/live?class=${c.id}` : '',
      pulse: { stuckMin: HV.STUCK_MS / 60e3, passMin: HV.PASS_MIN, passMax: HV.PASS_MAX }, plan: await HP.teacherView(c),
      // step 3c: the students' supports, and for the teacher the aides, sub links and "While you were out"
      // K-2 mode: the class's setting and each student's own (step 4c)
      // the parents' view (step 4d): on unless the class's teachers turned it off
      ...(aide ? {} : { parents: await PV.parentsOn(c) }),
      ...(win ? { hubWindows: true } : {}),
      // CLASS_SHARE: look's Ask to show to the class (services/homeroom-share.js), for the class's teachers and aides
      ...(SH.shareOn() ? { classShare: true } : {}),
      // students drawing on the room (docs/decisions.md "Homeroom: touch drag, eraser, resizable area, the whole board")
      studentDraw: await MK.drawOn(c),
      // onboarding and Needs a look (docs/decisions.md "Homeroom: onboarding, Needs a look, Oomba follow-ups"): the first-run
      // guide once per teacher (the empty class's own first step: the join code), the list as it is now
      ...(aide ? {} : { tour: config.homeroomOnboarding && !(await IN.seen(u, 'tour')), joinCode: c.join_code || '', gcLink: `/class/${encodeURIComponent(c.id)}?tab=students` }),
      needs: await needsOut(req, c),
      k2: await AT.classK2(c), k2Students: await AT.studentModes(c.id), supports: await SUP.supportsOf(c.id), simples: aide ? {} : Object.fromEntries(await SUP.simplesOf(c.id)), simpleMax: SUP.SIMPLE_MAX, chat: !aide && hasModel(),
      // staff without the Teacher plan (services/companion-settings.js companionPlanNote): the rail's quiet Oomba note, to /plans
      ...(!aide && (await companionPlanNote(u)) ? { oombaPlan: '/plans' } : {}),
      ...(aide ? {} : { helpers: { aides: await HA.listFor(c), subLinks: await SB.linksOf(c), notes: await SB.notesFor(c), noteMax: SB.NOTE_MAX, aidesMax: HA.AIDES_MAX } }) })}
    ${body}`,
  });
});

// ---------------------------------------------------------------- step 3c: supports, aides, sub links
// Supports (services/homeroom-supports.js): the class's teachers set them; an aide reads them (the gate lets the GET).
router.get('/api/homeroom/:id/supports', rateLimit('homeroom-state', 3000, 3600e3), async (req, res) => res.json({ supports: await SUP.supportsOf(req.homeroomClass.id) }));
router.post('/api/homeroom/:id/supports', rateLimit('homeroom-supports', 600, 3600e3), async (req, res) => {
  const x = body(req), r = await SUP.setSupport(req.user, req.homeroomClass, String(x.studentId || ''), { time: x.time, read: x.read, simple: x.simple, big: x.big });
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, support: r.support, supports: await SUP.supportsOf(req.homeroomClass.id), toast: req.t('homeroom.helpers.supportsSaved') });
});
router.post('/api/homeroom/:id/handouts/:clid/simpler', rateLimit('homeroom-simpler', 300, 3600e3), async (req, res) => {
  const r = await SUP.setSimple(req.user, req.homeroomClass, req.params.clid, typeof body(req).text === 'string' ? body(req).text : '');
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, text: r.text, simples: Object.fromEntries(await SUP.simplesOf(req.homeroomClass.id)), toast: req.t(r.text ? 'homeroom.helpers.simplerSaved' : 'homeroom.helpers.simplerRemoved') });
});
// Aides (services/homeroom-aides.js): the class's teachers only (an aide never sees this list).
const aidesOut = async req => ({
  aides: await HA.listFor(req.homeroomClass),
  staff: await HA.staffToAdd(req.user, req.homeroomClass)
});
router.get('/api/homeroom/:id/aides', rateLimit('homeroom-state', 3000, 3600e3), async (req, res) => res.json(await aidesOut(req)));
router.post('/api/homeroom/:id/aides', rateLimit('homeroom-aides', 120, 3600e3), async (req, res) => {
  const x = body(req), c = req.homeroomClass, a = String(x.action || '');
  const r = a === 'invite' ? await HA.invite(req.user, c, { email: x.email }) : a === 'add' ? await HA.addStaff(req.user, c, x.userId) : a === 'remove' ? await HA.remove(req.user, c, x.id)
    : a === 'renew' ? await HA.renew(req.user, c, x.id) : { ok: false, code: 'badAction' };
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, ...(await aidesOut(req)), ...(r.token ? { url: `${requestOrigin(req).replace(/\/$/, '')}/hr/aide/${r.token}` } : {}),
    toast: req.t({ invite: 'homeroom.helpers.aideInvited', add: 'homeroom.helpers.aideAdded', remove: 'homeroom.helpers.aideRemoved', renew: 'homeroom.helpers.aideRenewed' }[a]) });
});
// Sub links (services/homeroom-sub.js): made, listed and revoked by the class's teachers; "While you were out".
const subOut = async req => ({
  subLinks: await SB.linksOf(req.homeroomClass),
  notes: await SB.notesFor(req.homeroomClass)
});
router.get('/api/homeroom/:id/sub-links', rateLimit('homeroom-state', 3000, 3600e3), async (req, res) => res.json(await subOut(req)));
router.post('/api/homeroom/:id/sub-links', rateLimit('homeroom-sublinks', 120, 3600e3), async (req, res) => {
  const x = body(req), c = req.homeroomClass, a = String(x.action || '');
  const r = a === 'create' ? await SB.createLink(req.user, c, { day: String(x.day || 'today'), until: String(x.until || ''), pin: String(x.pin ?? ''), note: typeof x.note === 'string' ? x.note : '', tz: String(x.tz || '') })
    : a === 'revoke' ? await SB.revoke(req.user, c, x.id) : a === 'seen' ? await SB.markSeen(req.user, c, x.id) : { ok: false, code: 'badAction' };
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, ...(await subOut(req)), ...(r.token ? { url: `${requestOrigin(req).replace(/\/$/, '')}/sub/${r.token}`, link: r.link } : {}),
    ...(a === 'seen' ? {} : { toast: req.t(a === 'create' ? 'homeroom.helpers.subMade' : 'homeroom.helpers.subRevoked') }) });
});

router.post('/api/homeroom/:id/seats', rateLimit('homeroom-seats', 600, 3600e3), async (req, res) => send(req, res, await H.saveSeats(req.user, req.homeroomClass, { preset: body(req).preset, seats: body(req).seats })));
router.post('/api/homeroom/:id/groups', rateLimit('homeroom-groups', 300, 3600e3), async (req, res) => send(req, res, await H.saveGroups(req.user, req.homeroomClass, { groups: body(req).groups, members: body(req).members })));
router.post('/api/homeroom/:id/area', rateLimit('homeroom-area', 1800, 3600e3), async (req, res) => send(req, res, await H.saveArea(req.user, req.homeroomClass, body(req).state)));
router.post('/api/homeroom/:id/live', rateLimit('homeroom-live', 600, 3600e3), async (req, res) => send(req, res, await H.setLive(req.user, req.homeroomClass, String(body(req).action || ''))));

// ---------------------------------------------------------------- K-2 mode, absent and at home (step 4c)
router.post('/api/homeroom/:id/k2', rateLimit('homeroom-k2', 300, 3600e3), async (req, res) => {
  const x = body(req), c = req.homeroomClass, mode = String(x.mode ?? '');
  const r = x.studentId ? await AT.setStudentK2(req.user, c, String(x.studentId), mode) : await AT.setClassK2(req.user, c, mode);
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, k2: await AT.classK2(c), k2Students: await AT.studentModes(c.id), toast: req.t('homeroom.k2.saved') });
});
// The parents' view (step 4d; services/homeroom-parents.js): the class's teachers turn it on or off (never an aide: the
// gate answers them 403).
router.post('/api/homeroom/:id/parents', rateLimit('homeroom-parents-set', 300, 3600e3), async (req, res) => {
  const r = await PV.setParents(req.user, req.homeroomClass, body(req).on);
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, parents: r.parents, toast: req.t(r.parents ? 'homeroom.parents.savedOn' : 'homeroom.parents.savedOff') });
});
// Students drawing on the room (services/homeroom-marks.js): the class's teachers turn it on or off, see every
// student's lines with their name (an aide too: the gate lets the GET), and remove one student's or everyone's.
router.post('/api/homeroom/:id/student-draw', rateLimit('homeroom-draw-set', 300, 3600e3), async (req, res) => {
  const r = await MK.setDraw(req.user, req.homeroomClass, body(req).on);
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, on: r.on, toast: req.t(r.on ? 'homeroom.studentDraw.savedOn' : 'homeroom.studentDraw.savedOff') });
});
router.get('/api/homeroom/:id/marks', rateLimit('homeroom-state', 3000, 3600e3), async (req, res) => res.json(await MK.forBoard(req.homeroomClass, req.query.v)));
router.post('/api/homeroom/:id/marks', rateLimit('homeroom-marks-t', 600, 3600e3), async (req, res) => {
  const x = body(req), a = String(x.action || '');
  if (a !== 'remove' && a !== 'clear') return fail(req, res, 'badAction');
  const r = await MK.removeMarks(req.user, req.homeroomClass, a === 'remove' ? String(x.studentId || '') || null : null);
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, ...(await MK.forBoard(req.homeroomClass)), toast: req.t(a === 'clear' ? 'homeroom.studentDraw.cleared' : 'homeroom.studentDraw.removed') });
});
router.post('/api/homeroom/:id/attendance', rateLimit('homeroom-attendance', 1200, 3600e3), async (req, res) => {
  const x = body(req), c = req.homeroomClass;
  const r = await AT.mark(req.user, c, String(x.studentId || ''), String(x.status ?? ''), { tz: String(x.tz || '') });
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, att: r.att, toast: req.t(`homeroom.attendance.toast.${r.status && r.status !== AT.PRESENT ? r.status : 'here'}`), ...(await HO.boardView(c, req.locale)) });
});
router.post('/api/homeroom/:id/asks', rateLimit('homeroom-hands-t', 1200, 3600e3), async (req, res) => {
  const r = await AT.answerAsk(req.hrActor || req.user, req.homeroomClass, String(body(req).id || ''));
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, asks: r.asks });
});

// ---------------------------------------------------------------- the day plan (services/homeroom-plan.js)
// The pill's timer is the server's (a reload, the projector and the desks see the same); it never moves on by itself.
router.get('/api/homeroom/:id/plan', rateLimit('homeroom-state', 3000, 3600e3), async (req, res) => res.json({ plan: await HP.teacherView(req.homeroomClass) }));
router.post('/api/homeroom/:id/plan', rateLimit('homeroom-plan', 600, 3600e3), async (req, res) => {
  const x = body(req), action = String(x.action || '');
  // the pill's week strip (services/homeroom-week.js): swap two days, clear a day
  const r = /^week[A-Z]/.test(action) ? await WK.dayAction(req.user, req.homeroomClass, action, { day: String(x.day || ''), with: String(x.with || '') })
    : await HP.runAction(req.user, req.homeroomClass, action);
  if (!r.ok) return fail(req, res, r.code);
  const put = r.put ? [req.t('js.companion.plan.used', { count: r.put.given }), r.put.already ? req.t('js.companion.plan.already', { count: r.put.already }) : '', r.put.failed.length ? req.t('js.companion.plan.notGiven', { count: r.put.failed.length }) : ''].filter(Boolean).join(' ') : '';
  // Finish class: Oomba's short follow-up card in the teacher's chat (counts, who might need a look, suggestions to confirm)
  const follow = action === 'finish' && r.summary ? (await offerFollowUp(req.user, req.homeroomClass, { lang: req.locale })).ok : false;
  res.json({ ok: true, plan: await HP.teacherView(req.homeroomClass), ...(r.summary ? { summary: r.summary } : {}), ...(put ? { toast: put } : {}), ...(follow ? { follow: true } : {}) });
});

// ---------------------------------------------------------------- Needs a look (services/homeroom-look.js)
// The class's teachers and aides (an aide reads it); never a sub (their page has the live reasons only), a student, a
// parent or the projector.
async function needsOut(req, c, { board = null, live = null } = {}) {
  const r = await NL.listFor(req.hrActor || req.user, c, { role: req.hrRole, board, live, lang: req.locale });
  return r.ok ? { items: r.items, hidden: r.hidden, may: r.may } : { items: [], hidden: 0, may: false };
}
router.get('/api/homeroom/:id/needs', rateLimit('homeroom-state', 3000, 3600e3), async (req, res) => res.json(await needsOut(req, req.homeroomClass)));
router.post('/api/homeroom/:id/needs', rateLimit('homeroom-needs', 600, 3600e3), async (req, res) => {
  const x = body(req), state = String(x.state ?? '');
  const r = await NL.mark(req.user, req.homeroomClass, { studentId: String(x.studentId || ''), state, rule: String(x.rule || ''), key: String(x.key || '') });
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, ...(await needsOut(req, req.homeroomClass)), toast: req.t(`homeroom.look.${state || 'back'}`) });
});
// The first-run guide (public/js/homeroom-tour.js): shown once per teacher, again from the ⋯ menu's Show me around.
router.post('/api/homeroom/:id/tour', rateLimit('homeroom-tour', 120, 3600e3), async (req, res) => send(req, res, await IN.setSeen(req.user, 'tour', body(req).done !== false)));

// ---------------------------------------------------------------- live class: watching desks (step 3a)
// The board asks every 2 s while live and visible (1800 an hour); the desks' handouts come again only when they changed.
const hoPrint = ho => crypto.createHash('sha1').update(JSON.stringify(ho)).digest('base64url').slice(0, 16);
router.get('/api/homeroom/:id/pulse', rateLimit('homeroom-pulse-t', 5000, 3600e3), async (req, res) => {
  const c = req.homeroomClass, ho = await HO.boardView(c, req.locale), hv = hoPrint(ho);
  const live = await HV.liveView(c, ho);
  // (the student showing their screen to the class, at their desk, on the pad, reading or in a tool: what the class
  // screen draws of it, from state, so look and their desk show the same; shv: the version the board has)
  const shv = SH.shareOn() ? await SH.boardView(c, req.query.shv === undefined ? null : String(req.query.shv), { lang: req.locale }) : null;
  res.json({ ...live, hv, ...(String(req.query.hv || '') === hv ? {} : { ho }), ...(await watchView(req, c)), needs: await needsOut(req, c, { board: ho, live }), ...(SH.shareOn() ? { share: { ...(await SH.teacherView(c)), see: shv } } : {}) });
});
// Watching desks (docs/decisions.md "Homeroom: watching desks and the full catalog"): with its poll the board says which
// desks it shows (w: ids), which one is open large (look) and what it already has (sv / mv: 'id:version' pairs); the
// answer carries only the new pictures of games (screens: services/homeroom-watch.js) and the new Manipulatives boards
// (boards: services/homeroom-tools.js) of those desks, and the cursors on those boards. The class's teachers and aides
// only (this route's gate); never a sub's link, a student, the projector or parents.
const idList = (v, max) => String(v || '').split(',').map(x => x.trim()).filter(x => /^[A-Za-z0-9_-]{1,40}$/.test(x)).slice(0, max);
const haveOf = v => Object.fromEntries(String(v || '').split(',').map(x => x.split(':')).filter(p => p.length === 2 && /^[A-Za-z0-9_-]{1,40}$/.test(p[0])).slice(0, 80).map(([k, n]) => [k, Number(n) || 0]));
async function watchView(req, c) {
  if (!(await H.liveOf(c.id))) return {};
  const look = idList(req.query.look, 1)[0] || '', tiles = idList(req.query.w, HW.TILES_MAX);
  if (!tiles.length && !look) return {};
  await HW.watch(c, { tiles, look });
  // (only students who may be watched now: services/homeroom-watch.js seeOf; never Absent or At home)
  // (and the picture of the student showing their screen to the class, by their own yes: services/homeroom-share.js;
  // never their board or pad for that)
  const shown = await SH.sharedSid(c), asked = [...new Set([...tiles, ...(look ? [look] : [])])], want = await filterAsync(asked, async sid => await HW.mayWatch(c, sid)), att = await AT.marksToday(c.id);
  const screens = await HW.snapsFor(c, haveOf(req.query.sv)), mv = haveOf(req.query.mv), boards = {}, bcur = {};
  // (only the board of what the desk has open now: services/homeroom-tools.js boardsOf; bcur lists every desk with one,
  // so the board drops the boards of the others)
  for (const [sid, b] of await HT.boardsOf(c, want.filter(id => !att[id]), sid => HV.beatOf(c.id, sid))) {
    bcur[sid] = b.cur;
    if (mv[sid] !== b.v) boards[sid] = { tool: b.tool, session: b.session, state: b.state, v: b.v, space: b.space, on: b.on, title: b.title, ...(b.prob ? { prob: b.prob } : {}) };
  }
  for (const sid of Object.keys(screens)) if (!want.includes(sid) && !(sid === shown && asked.includes(sid))) delete screens[sid];
  // their doodle pad (or their team's), as the desk shows it, when it changed
  const pv = haveOf(req.query.pv), pads = {};
  for (const sid of want) { if (att[sid]) continue; const v = await H.padVersion(c.id, sid); if (v && pv[sid] !== v) pads[sid] = { v, strokes: await H.doodleOf(c.id, sid) }; }
  return { screens, boards, bcur, pads, watchLimits: { tile: HW.TILE, look: HW.LOOK } };
}
router.post('/api/homeroom/:id/hands', rateLimit('homeroom-hands-t', 1200, 3600e3), async (req, res) => {
  const x = body(req);
  send(req, res, await HV.teacherHands(req.user, req.homeroomClass, { action: String(x.action || ''), studentId: String(x.studentId || ''), minutes: x.minutes }));
});
router.post('/api/homeroom/:id/desk-flag', rateLimit('homeroom-flag', 1200, 3600e3), async (req, res) => {
  const x = body(req);
  send(req, res, await HV.setFlag(req.user, req.homeroomClass, String(x.studentId || ''), String(x.flag || ''), !!x.on));
});
router.get('/api/homeroom/:id/look/:sid', rateLimit('homeroom-look', 1200, 3600e3), async (req, res) => send(req, res, await HV.lookAt(req.user, req.homeroomClass, req.params.sid, req.locale)));
// Ask a student who is not in the room to share their screen (services/homeroom-watch.js askToSee): the class's teachers
// only (an aide gets 403 from the gate); their desk asks them, and nothing is shown until they Allow.
router.post('/api/homeroom/:id/see', rateLimit('homeroom-see-t', 600, 3600e3), async (req, res) => {
  const r = await HW.askToSee(req.user, req.homeroomClass, String(body(req).studentId || ''));
  if (!r.ok) return fail(req, res, r.code);
  // (already in view: in the room, or they said yes; audit 7c: never "Asked" for someone nobody asks)
  res.json({ ok: true, see: r.see, toast: req.t(r.see === 'room' ? 'homeroom.see.inRoom' : r.see === 'allowed' ? 'homeroom.see.allowed' : 'homeroom.see.asked') });
});
// Show a student's screen to the class (services/homeroom-share.js): the class's teachers and aides ask from look, and
// stop it (Stop showing); nothing shows until the student says yes on their desk. Never a sub's link (the gate's 403).
const shareOff = (req, res) => res.status(404).json({ error: req.t('homeroom.errors.notFound'), code: 'notFound' });
router.post('/api/homeroom/:id/share', rateLimit('homeroom-share-t', 600, 3600e3), async (req, res) => {
  if (!SH.shareOn()) return shareOff(req, res);
  const x = body(req), a = String(x.action || '');
  const r = a === 'ask' ? await SH.ask(req.user, req.homeroomClass, String(x.studentId || '')) : a === 'stop' ? await SH.stop(req.user, req.homeroomClass) : { ok: false, code: 'badAction' };
  send(req, res, r);
});
// The projector's picture while a student shows theirs (about every 1.2 s, only then): sv is the version it has.
router.get('/api/homeroom/:id/share', rateLimit('homeroom-share', 4000, 3600e3), async (req, res) => {
  if (!SH.shareOn()) return shareOff(req, res);
  res.json({ share: await SH.projView(req.homeroomClass, req.query.sv === undefined ? null : String(req.query.sv), { lang: req.locale }) });
});

// ---------------------------------------------------------------- handouts (step 2a; services/homeroom-handouts.js)
// A handout is a real class assignment (services/game-folders.js assignGame), so it shares the assign routes' limit
// (lesson-new, 120 an hour). Errors that name a count (alreadyOnDesk) say how many desks.
const HO_ERR = { pickGame: 'homeroom.errors.pickGame', publishFirst: 'homeroom.errors.publishFirst', badDate: 'homeroom.errors.badDate' };
const hoFail = (req, res, r) => res.status(STATUS[r.code] || 400).json({ error: req.t(HO_ERR[r.code] || `homeroom.errors.${r.code}`, { count: r.count || 0, tool: r.tool || '' }), code: r.code });
// My library's cards now (a build the chat just made: public/js/homeroom.js puts it first with a New tag): the cards'
// markup from the same renderer as the page's, and what each is.
router.get('/api/homeroom/:id/library', rateLimit('homeroom-state', 3000, 3600e3), async (req, res) => {
  if (req.hrRole !== 'teacher') return fail(req, res, 'notFound');
  const items = await libraryFor(req);
  res.json({ items: items.map(x => ({ id: x.id, kind: x.kind, ref: x.ref || x.id.replace(/^[AP]:/, ''), title: x.title, icon: x.icon, ...(x.tool ? { tool: x.tool } : {}) })), html: String(librarySectionHtml(req.t, items, seeAllHtml(req.t))) });
});
router.get('/api/homeroom/:id/handouts', rateLimit('homeroom-state', 3000, 3600e3), async (req, res) => res.json(await HO.boardView(req.homeroomClass, req.locale)));
router.post('/api/homeroom/:id/handouts', rateLimit('lesson-new', 120, 3600e3), async (req, res) => {
  const x = body(req), c = req.homeroomClass;
  const to = x.to && typeof x.to === 'object' ? { kind: String(x.to.kind || ''), id: String(x.to.id || '') } : null;
  if (x.reading === true) {
    const r = await HR.handOutReading(req.user, c, { bookId: String(x.bookId || ''), to, instructions: typeof x.instructions === 'string' ? x.instructions : '', order: String(x.order || 'in'), grade: String(x.grade || 'completion'), dueAt: x.dueAt ? String(x.dueAt) : null, dueTime: x.dueTime ? String(x.dueTime) : null, tz: typeof x.tz === 'string' ? x.tz.slice(0, 64) : '', title: req.t('homeroom.reading.anyTitle') });
    if (!r.ok) return hoFail(req, res, r);
    const also = await alsoPost(req, [r.classLesson]);
    const toast = r.students ? req.t('homeroom.handout.done', { title: r.title, count: r.students }) : req.t('homeroom.handout.forLater', { title: r.title });
    return res.json({ ok: true, toast: also ? `${toast} · ${also}` : toast, also, ...(await HO.boardView(c, req.locale)) });
  }
  // A Manipulatives tool (docs/decisions.md "Homeroom: watching desks and the full catalog"): its live room for the class.
  if (x.tool) {
    const r = await HT.handOutTool(req.user, c, { tool: String(x.tool), to, instructions: typeof x.instructions === 'string' ? x.instructions : '', board: x.board === true, fromBoard: typeof x.fromBoard === 'string' && x.fromBoard ? x.fromBoard.slice(0, 40) : null });
    if (!r.ok) return hoFail(req, res, r);
    const title = ((await HT.boardList(c)).find(y => y.id === r.item.id) || {}).title || '';
    const n = to && to.kind === 'all' ? (await H.studentsOf(c.id)).length : (await HO.studentsFor(c, to)).all.length;
    return res.json({ ok: true, toast: n ? req.t('homeroom.handout.done', { title, count: n }) : req.t('homeroom.handout.forLater', { title }), ...(await HO.boardView(c, req.locale)) });
  }
  // Manipulatives practice (docs/decisions.md "Manipulatives: tasks you can practice and assign"): a task's questions,
  // each student their own variations, graded like any handout.
  if (x.task || x.tasks) {
    const r = await HO.handOutTask(req.user, c, { tasks: x.tasks || [String(x.task)], count: x.count, to, instructions: typeof x.instructions === 'string' ? x.instructions : '', order: String(x.order || 'in'), grade: String(x.grade || 'score'), dueAt: x.dueAt ? String(x.dueAt) : null, dueTime: x.dueTime ? String(x.dueTime) : null, tz: typeof x.tz === 'string' ? x.tz.slice(0, 64) : '' });
    if (!r.ok) return hoFail(req, res, r);
    const also = await alsoPost(req, [r.classLesson]);
    const toast = r.students ? req.t('homeroom.handout.done', { title: r.title, count: r.students }) : req.t('homeroom.handout.forLater', { title: r.title });
    return res.json({ ok: true, toast: also ? `${toast} · ${also}` : toast, also, ...(await HO.boardView(c, req.locale)) });
  }
  // Grammar Lab (services/homeroom-handouts.js handOutGrammar): a unit, done when every topic in it is mastered.
  if (typeof x.grammar === 'string') {
    const r = await HO.handOutGrammar(req.user, c, { key: x.grammar, to, instructions: typeof x.instructions === 'string' ? x.instructions : '', order: String(x.order || 'in'), grade: String(x.grade || 'completion'), dueAt: x.dueAt ? String(x.dueAt) : null, dueTime: x.dueTime ? String(x.dueTime) : null, tz: typeof x.tz === 'string' ? x.tz.slice(0, 64) : '' });
    if (!r.ok) return hoFail(req, res, r);
    const also = await alsoPost(req, [r.classLesson]);
    const toast = r.students ? req.t('homeroom.handout.done', { title: r.title, count: r.students }) : req.t('homeroom.handout.forLater', { title: r.title });
    return res.json({ ok: true, toast: also ? `${toast} · ${also}` : toast, also, ...(await HO.boardView(c, req.locale)) });
  }
  if (x.lessonId) {
    const r = await HL.handOutLesson(req.user, c, { lessonId: String(x.lessonId), to, order: String(x.order || 'in'), grade: String(x.grade || 'score'), dueAt: x.dueAt ? String(x.dueAt) : null, dueTime: x.dueTime ? String(x.dueTime) : null, tz: typeof x.tz === 'string' ? x.tz.slice(0, 64) : '' });
    if (!r.ok) return hoFail(req, res, r);
    const also = await alsoPost(req, r.classLessons);
    const toast = !r.students ? req.t('homeroom.handout.forLater', { title: r.lesson.title })
      : req.t(r.versions > 1 ? 'homeroom.lessons.handedOutVersions' : 'homeroom.lessons.handedOut', { title: r.lesson.title, count: r.students, versions: r.versions });
    return res.json({ ok: true, toast: also ? `${toast} · ${also}` : toast, also, ...(await HO.boardView(c, req.locale)) });
  }
  // One of the teacher's own Classroom lesson plans (the catalog's My library): assigned as the class page assigns it.
  if (x.planId) {
    const r = await HO.handOutPlan(req.user, c, { lessonId: String(x.planId), to, dueAt: x.dueAt ? String(x.dueAt) : null });
    if (!r.ok) return hoFail(req, res, r);
    const also = await alsoPost(req, [r.classLesson]);
    const toast = r.students ? req.t('homeroom.handout.done', { title: r.title, count: r.students }) : req.t('homeroom.handout.forLater', { title: r.title });
    return res.json({ ok: true, toast: also ? `${toast} · ${also}` : toast, also, ...(await HO.boardView(c, req.locale)) });
  }
  // (setId: one of the teacher's own activities, the game opening at that set: the catalog's My library)
  const r = await HO.handOut(req.user, c, { gameId: String(x.gameId || ''), setId: x.setId ? String(x.setId) : '', t: req.t, to, instructions: typeof x.instructions === 'string' ? x.instructions : '', order: String(x.order || 'in'), grade: String(x.grade || 'completion'), dueAt: x.dueAt ? String(x.dueAt) : null, dueTime: x.dueTime ? String(x.dueTime) : null, tz: typeof x.tz === 'string' ? x.tz.slice(0, 64) : '', start: typeof x.start === 'string' ? x.start.slice(0, 60) : '' });
  if (!r.ok) return hoFail(req, res, r);
  const also = await alsoPost(req, [r.classLesson]);
  const title = r.title || games.localizeGame(r.game, req.locale).title;
  // Whole class with no students yet: it waits for them (whoever joins gets it).
  const toast = r.students ? req.t('homeroom.handout.done', { title, count: r.students }) : req.t('homeroom.handout.forLater', { title });
  res.json({ ok: true, toast: also ? `${toast} · ${also}` : toast, also, ...(await HO.boardView(c, req.locale)) });
});
/** "Also post to Google Classroom" (step 2c): each class lesson just made goes to the linked Classroom class through
 *  the same path as Classroom's Assign (gcAfterAssign: asked for, connected, the class's teacher, the sync limit; a
 *  handout to some desks is refused there, since in Classroom it would reach the whole course). A lesson is posted once
 *  (services/gclassroom.js postOf). -> the toast's extra line ('' when not asked). */
async function alsoPost(req, cls) {
  const lines = [];
  for (const cl of cls || []) { const line = await gcAfterAssign(req, cl); if (line && !lines.includes(line)) lines.push(line); }
  return lines.join(' · ');
}
router.post('/api/homeroom/:id/handouts/:clid/feedback', rateLimit('homeroom-feedback', 600, 3600e3), async (req, res) => {
  const x = body(req), c = req.homeroomClass;
  const r = await HO.setFeedback(req.user, c, req.params.clid, String(x.studentId || ''), { comment: typeof x.comment === 'string' ? x.comment : '', sticker: typeof x.sticker === 'string' ? x.sticker : '' });
  if (!r.ok) return hoFail(req, res, r);
  res.json({ ok: true, feedback: r.feedback, toast: req.t(r.feedback ? 'homeroom.feedback.saved' : 'homeroom.feedback.removed'), ...(await HO.boardView(c, req.locale)) });
});
router.post('/api/homeroom/:id/handouts/:clid/grade', rateLimit('homeroom-grade', 300, 3600e3), async (req, res) => {
  const r = await HO.setGrade(req.user, req.homeroomClass, req.params.clid, String(body(req).grade || ''));
  if (!r.ok) return hoFail(req, res, r);
  res.json({ ok: true, grade: r.grade, ids: r.ids, toast: req.t('homeroom.overview.gradeSaved') });
});
// ---------------------------------------------------------------- the teacher's desk (services/homeroom-staged.js)
// Games, lessons and tools the teacher put on their own desk to try and hand out later: staged, never assigned. Only
// the class's teachers (the gate above); nothing a student reads carries it.
const stagedOut = async req => ({
  staged: await HS.stagedFor(req.user, req.homeroomClass, req.locale, req.t)
});
router.get('/api/homeroom/:id/staged', rateLimit('homeroom-state', 3000, 3600e3), async (req, res) => res.json(await stagedOut(req)));
// Hub: a Figures worksheet on the class screen (services/homeroom-present.js): { worksheetId, item, showAnswer } | { stop }.
router.post('/api/homeroom/:id/present', rateLimit('homeroom-present', 1200, 3600e3), async (req, res) => {
  const x = body(req), r = await HPR.setPresent(req.user, req.homeroomClass, { stop: x.stop === true, ...(x.worksheetId !== undefined ? { worksheetId: String(x.worksheetId) } : {}), ...(x.fileId !== undefined ? { fileId: String(x.fileId) } : {}), ...(Number.isInteger(x.page) ? { page: x.page } : {}), ...(Number.isInteger(x.item) ? { item: x.item } : {}), ...(typeof x.showAnswer === 'boolean' ? { showAnswer: x.showAnswer } : {}) }, { lang: req.locale });
  if (!r.ok) return fail(req, res, r.code);
  res.json(r);
});
// ---------------------------------------------------------------- a teacher's own files (services/hub-files.js)
// docs/decisions.md "Hub: open your own files (1 Dec 2026)". Dropped on the Hub or picked with Upload from your computer:
// the class's teachers only (the gate: aides and subs may only fetch one the owner shows), 10 MB, its kind from its bytes.
const fileFail = (req, res, code, status = 400) => res.status(status).json({ error: req.t(`homeroom.files.err.${code}`), code });
const fileTooBig = (req, res, next) => (Number(req.headers['content-length'] || 0) > HF.MAX_BYTES + 1024 ? fileFail(req, res, 'tooBig', 413) : next());
router.post('/api/homeroom/:id/files', rateLimit('hub-file', 60, 3600e3), fileTooBig, express.raw({ type: () => true, limit: HF.MAX_BYTES + 1024, inflate: false }), async (req, res) => {
  let name = ''; try { name = decodeURIComponent(String(req.headers['x-file-name'] || '')).slice(0, 300); } catch { name = ''; }
  const r = await HF.saveFile(req.user, req.homeroomClass, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), name);
  if (!r.ok) return fileFail(req, res, r.code, r.code === 'tooBig' ? 413 : r.code === 'notFound' ? 404 : 400);
  res.json(r);
});
router.get('/api/homeroom/:id/files', rateLimit('homeroom-state', 3000, 3600e3), async (req, res) => res.json({ ok: true, files: await HF.listMine(req.user) }));
// Files on the board (services/hub-files.js setBoard): placed, moved, resized, paged and taken off by the class's teachers.
router.post('/api/homeroom/:id/board-files', rateLimit('hub-board-file', 1800, 3600e3), async (req, res) => {
  const x = body(req);
  const r = await HF.setBoard(req.user, req.homeroomClass, { action: String(x.action || ''), fileId: x.fileId, id: x.id, x: x.x, y: x.y, w: x.w, h: x.h, page: x.page });
  if (!r.ok) return fileFail(req, res, r.code, r.code === 'notFound' ? 404 : 400);
  res.json(r);
});
router.post('/api/homeroom/:id/files/:fid', rateLimit('hub-file-edit', 600, 3600e3), async (req, res) => {
  const x = body(req);
  const r = x.action === 'remove' ? await HF.remove(req.user, req.params.fid) : await HF.keep(req.user, req.params.fid, x.keep !== false);
  if (!r.ok) return fileFail(req, res, r.code, r.code === 'notFound' ? 404 : 400);
  res.json(r);
});
// The file itself: never cached, never run (a sandbox), never framed by another site.
router.get('/api/homeroom/:id/files/:fid', rateLimit('homeroom-state', 3000, 3600e3), async (req, res) => {
  res.set({ 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'", 'Cross-Origin-Resource-Policy': 'same-origin', 'Referrer-Policy': 'no-referrer' });
  const p = await HF.fileOf(req.params.fid);
  if (!p || !(await HF.canSee(req.user, p, req.homeroomClass, req.hrRole)) || !(await blob.exists(DASH.hubKey(p.id)))) return res.status(404).json({ error: req.t('errors.api.notFound'), code: 'notFound' });
  res.type(await HF.mimeOf(p)).set('Content-Disposition', 'inline');
  if (!(await blob.send(res, DASH.hubKey(p.id)))) res.status(404).json({ error: req.t('errors.api.notFound'), code: 'notFound' });   // services/blobstore.js
});
router.post('/api/homeroom/:id/staged', rateLimit('homeroom-staged', 600, 3600e3), async (req, res) => {
  const x = body(req), c = req.homeroomClass;
  if (x.action === 'remove') {
    const r = await HS.unstage(req.user, c, String(x.id || ''));
    if (!r.ok) return fail(req, res, r.code);
    return res.json({ ok: true, toast: req.t('homeroom.staged.removed'), ...(await stagedOut(req)) });
  }
  if (x.action !== 'add') return fail(req, res, 'badAction');
  const r = await HS.stage(req.user, c, { pick: String(x.pick || '') });
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, id: r.item.id, toast: req.t(r.already ? 'homeroom.staged.already' : 'homeroom.staged.added'), ...(await stagedOut(req)) });
});
router.post('/api/homeroom/:id/teams', rateLimit('homeroom-seats', 600, 3600e3), async (req, res) => {
  const x = body(req);
  const r = await H.saveTeams(req.user, req.homeroomClass, { action: String(x.action || ''), id: String(x.id || ''), members: Array.isArray(x.members) ? x.members.slice(0, 50) : [], x: x.x, y: x.y });
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, teams: r.teams, ...(r.team ? { team: r.team } : {}), ...(await HO.boardView(req.homeroomClass, req.locale)) });
});
router.post('/api/homeroom/:id/handouts/:clid/remove', rateLimit('homeroom-handout-remove', 600, 3600e3), async (req, res) => {
  const c = req.homeroomClass, sid = body(req).studentId ? String(body(req).studentId) : null;
  // (a Manipulatives tool handed out: services/homeroom-tools.js)
  const r = HT.ID_RE.test(req.params.clid) ? await HT.removeTool(req.user, c, req.params.clid, sid) : await HO.removeHandout(req.user, c, req.params.clid, sid);
  if (!r.ok) return hoFail(req, res, r);
  res.json({ ok: true, toast: req.t(r.removed === 'all' ? 'homeroom.handout.removedAll' : 'homeroom.handout.removedOne'), ...(await HO.boardView(c, req.locale)) });
});

// ---------------------------------------------------------------- lessons (step 2b; services/homeroom-lessons.js)
// The teacher's own lessons; anyone else's reads as one that isn't there (noLesson, 404). Saving makes or changes real
// question sets, so it shares the sets' limit (game-sets, 60 a minute).
const printCtx = req => ({ t: req.t, dir: localeInfo(req.locale).dir, lang: req.locale, origin: requestOrigin(req) });
const lessonsOut = async req => ({
  lessons: await HL.listMine(req.user, req.locale)
});
const hlFail = (req, res, r) => res.status(r.code === 'noLesson' ? 404 : STATUS[r.code] || 400).json({ error: req.t(`homeroom.errors.${r.code}`), code: r.code });
router.get('/api/homeroom/:id/lessons', rateLimit('homeroom-state', 3000, 3600e3), async (req, res) => res.json(await lessonsOut(req)));
router.post('/api/homeroom/:id/lessons/preview', rateLimit('homeroom-lesson-preview', 1200, 3600e3), async (req, res) => {
  const x = body(req);
  const r = await HL.preview(req.user, { slug: String(x.slug || ''), title: x.title, instructions: x.instructions, settings: x.settings }, printCtx(req));
  if (!r.ok) return hlFail(req, res, r);
  res.json({ html: r.html, n: r.n, settings: r.s });
});
router.post('/api/homeroom/:id/lessons', rateLimit('game-sets', 60, 60e3), async (req, res) => {
  const x = body(req);
  const r = await HL.saveLesson(req.user, { id: x.id ? String(x.id) : null, slug: String(x.slug || ''), title: x.title, instructions: x.instructions, base: x.base, versions: x.versions });
  if (!r.ok) return hlFail(req, res, r);
  res.json({ ok: true, id: r.lesson.id, toast: req.t(x.id ? 'homeroom.lessons.saved' : 'homeroom.lessons.savedNew'), ...(await lessonsOut(req)) });
});
router.post('/api/homeroom/:id/lessons/:lid/duplicate', rateLimit('game-sets', 60, 60e3), async (req, res) => {
  const l = await HL.getMine(req.user, req.params.lid); if (!l) return hlFail(req, res, { code: 'noLesson' });
  const r = await HL.duplicateLesson(req.user, l.id, req.t('homeroom.lessons.copyOf', { title: l.title }));
  if (!r.ok) return hlFail(req, res, r);
  res.json({ ok: true, id: r.lesson.id, toast: req.t('homeroom.lessons.duplicated'), ...(await lessonsOut(req)) });
});
router.post('/api/homeroom/:id/lessons/:lid/delete', rateLimit('game-sets', 60, 60e3), async (req, res) => {
  const r = await HL.deleteLesson(req.user, req.params.lid);
  if (!r.ok) return hlFail(req, res, r);
  res.json({ ok: true, toast: req.t('homeroom.lessons.deleted'), ...(await lessonsOut(req)) });
});
router.post('/api/homeroom/:id/lessons/:lid/print', rateLimit('game-print', 60, 60e3), async (req, res) => {
  const x = body(req);
  const r = await HL.printLesson(req.user, req.params.lid, typeof x.version === 'string' ? x.version : '', { key: x.key === true }, printCtx(req));
  if (!r.ok) return hlFail(req, res, r);
  res.json({ html: r.html });
});

// ---------------------------------------------------------------- live games inside Homeroom
// docs/decisions.md "Homeroom: live games inside Homeroom, a simpler Find lessons" (services/homeroom-livegame.js): the
// board's pill and its desks' "In Brain Board" (the class's teachers), End from the pill (its host), and a desk's seat
// (one of the class's own students, signed in: no code).
router.get('/api/homeroom/:id/livegame', rateLimit('homeroom-state', 3000, 3600e3), async (req, res) => res.json({ game: await LG.boardView(req.homeroomClass, req.user) }));
router.post('/api/homeroom/:id/livegame/end', rateLimit('homeroom-live', 600, 3600e3), async (req, res) => {
  const r = await LG.end(req.homeroomClass, req.user);
  send(req, res, r.ok ? { ...r, toast: req.t('homeroom.livegame.ended') } : r);
});
// Share: the join link and QR for anyone (docs/decisions.md "Live games start in the Hub"); its host or a co-host.
router.post('/api/homeroom/:id/livegame/share', rateLimit('homeroom-live', 600, 3600e3), (req, res) => {
  const r = LG.share(req.homeroomClass, req.user);
  if (!r.ok) return fail(req, res, r.code);
  const origin = requestOrigin(req), url = `${origin}/join#${r.code}`;
  res.json({ ok: true, sid: r.sid, code: r.code, url, at: `${origin.replace(/^https?:\/\//, '')}/join`, qr: qrSvg(url, { title: req.t('live.host.qrLabel') }) });
});
router.post('/api/desk/:id/livegame', rateLimit('homeroom-livegame-join', 300, 3600e3), async (req, res) => send(req, res, await LG.join(req.homeroomClass, req.user, req.locale)));

// ---------------------------------------------------------------- the projector view
// The teacher's area as big as the screen, the class's name and the Live dot: never a name, a desk, a hand or progress.
// No site bar or chat (bare), so nothing of the teacher's own screen shows either.
router.get('/class/:id/hub/projector', async (req, res) => {
  const t = req.t, c = req.homeroomClass, u = req.user;
  await page(req, res, {
    title: t('homeroom.projector.title', { class: c.name }), bare: true, bodyClass: 'hr-projpage', scripts: ['/js/homeroom-projector.js'], i18n: ['js.homeroom-area', 'js.homeroom-plan', 'js.homeroom-figscreen', 'js.homeroom-shareview'],
    head: raw(`<link rel="stylesheet" href="/css/manipulatives.css?v=${VERSION}"><link rel="stylesheet" href="/css/homeroom.css?v=${VERSION}">`),
    body: html`${jsonData('page-data', { classId: c.id, className: c.name, state: { ...(await H.boardState(c.id)), signin: await signinView(req, c.id), plan: await HP.publicView(c), livegame: await LG.projectorView(c, req.hrRole === 'sub' ? null : u), room: await HT.classRoomView(c), present: await HPR.viewOf(c.id, null, { lang: req.locale }), ...(SH.shareOn() ? { share: await SH.projView(c, null, { lang: req.locale }) } : {}) } })}
    <div class="hr-proj" id="hr-proj">
      <header class="hr-projtop"><h1 class="hr-projname" dir="auto">${c.name}</h1><span class="hr-livedot" id="hr-live"${(await H.liveOf(c.id)) ? '' : raw(' hidden')}>${t('homeroom.live')}</span><div class="hr-projplan" id="hr-projplan" hidden></div></header>
      <div class="hr-projmain"><div class="hr-projarea" id="hr-projarea"></div>
        <aside class="hr-projsign" id="hr-projsign" hidden aria-labelledby="hr-projsignh"><h2 id="hr-projsignh">${ico('🔑', { size: 28 })} ${t('homeroom.signin.title')}</h2>
          <div class="hr-projqr" id="hr-projqr"></div>
          <p class="hr-projgo">${t('homeroom.signin.goTo')} <b dir="ltr" id="hr-projurl"></b></p>
          <p class="hr-projcodecap">${t('homeroom.signin.enterCode')}</p><p class="hr-projcode" dir="ltr" id="hr-projcode"></p></aside></div>
    </div>`,
  });
});
// The projector's poll: the live state, the area when it changed, and the class sign-in (its QR code only when the code
// changed since sc, the code the page last saw).
router.get('/api/homeroom/:id/state', rateLimit('homeroom-state', 3000, 3600e3), async (req, res) => {
  const id = req.homeroomClass.id, si = await SI.signinOf(id);
  // (the class's tool room and a Figures worksheet on the class screen: drawn again only when they changed, rv and pv)
  const has = k => (req.query[k] === undefined ? null : String(req.query[k]));
  res.json({ ...(await H.boardState(id, req.query.v)), signin: await signinView(req, id, { qr: !si.open || String(req.query.sc || '') !== si.code }), plan: await HP.publicView(req.homeroomClass), livegame: await LG.projectorView(req.homeroomClass, req.hrRole === 'sub' ? null : req.user),
    room: await HT.classRoomView(req.homeroomClass, has('rv')), present: await HPR.viewOf(id, has('pv'), { lang: req.locale }),
    // (a student showing their screen to the class: services/homeroom-share.js; the picture again only when it changed)
    ...(SH.shareOn() ? { share: await SH.projView(req.homeroomClass, has('sv'), { lang: req.locale }) } : {}) });
});

// ---------------------------------------------------------------- the student desk
const dockBtn = (k, icon, label, attrs = '') => html`<button type="button" class="hd-dockbtn" data-hd="${k}"${raw(attrs)}>${ico(icon, { size: 20 })}<span>${label}</span></button>`;
router.get('/class/:id/desk', async (req, res) => {
  const t = req.t, c = req.homeroomClass, u = req.user;
  const room = await H.roomForStudent(c, u), device = (await SI.deviceClass(req.sessionId)) === c.id, sup = await SUP.forDesk(c, u), cards = await deskCards(c, u, sup, req.locale);
  // the notebook (docs/decisions.md "Homeroom: the notebook"): the dock's last button, and a Notes button on each handout
  const nb = await NB.canUse(u);
  await page(req, res, {
    title: t('homeroom.desk.pageTitle', { class: c.name }), active: 'classes', bodyClass: 'hr-page hd-page', scripts: ['/js/homeroom-desk.js'], i18n: ['js.homeroom-livedesk', 'js.homeroom-area', 'js.homeroom-pulse', 'js.homeroom-plan', 'js.homeroom-support', 'js.homeroom-reading', 'js.homeroom-due', 'js.homeroom-intro'],
    head: raw(`<link rel="stylesheet" href="/css/manipulatives.css?v=${VERSION}"><link rel="stylesheet" href="/css/homeroom.css?v=${VERSION}">`),
    body: html`${jsonData('page-data', { classId: c.id, className: c.name, me: { id: u.id, name: u.display_name }, device, notebook: nb, libraryGrade: HR.libraryGrade(c.grade), color: room.color, desks: room.desks, teams: room.teams, team: room.team, cards,
      draw: await MK.drawOn(c), marks: { strokes: MK.MARKS.strokes, points: MK.MARKS.points }, strokes: await H.doodleOf(c.id, u.id), pv: await H.padVersion(c.id, u.id), doodle: { w: H.DOODLE.w, h: H.DOODLE.h, strokes: H.DOODLE.strokes, points: H.DOODLE.points, total: H.DOODLE.total, colors: H.DOODLE_COLORS },
      // step 3c: their own supports (only theirs; See the room never carries anyone's)
      ...(SUP.anySup(sup) ? { support: sup } : {}), askMax: AT.ASK_MAX, intro: config.homeroomOnboarding && !(await IN.seen(u, 'desk')), state: { ...(await H.boardState(c.id)), ...(await deskLive(c, u, req)), ...(await deskMode(c, u)), plan: await HP.deskView(c, sup), support: sup, livegame: await LG.deskView(c, u) } })}
    <div class="hd${(await AT.k2For(c, u.id)) ? ' hd-k2' : ''}" id="hd">
      <header class="hd-top hd-float">
        <span class="hr-livedot" id="hr-live"${(await H.liveOf(c.id)) ? '' : raw(' hidden')}>${t('homeroom.live')}</span>
        <h1 class="hd-title" dir="auto">${c.name}</h1>
        <span class="hd-homechip" id="hd-homechip"${(await AT.statusOf(c.id, u.id)) === 'home' ? '' : raw(' hidden')}>${ico('🏠', { size: 18 })} ${t('homeroom.attendance.atHomeToday')}</span>
        <span class="hd-now" id="hd-now" hidden></span>
        <span class="hd-grow"></span><span class="hd-handwrap" id="hd-handwrap"></span>
        ${device ? html`<span class="hd-notyou"><span class="hd-hidephone">${t('homeroom.desk.notYou', { name: u.display_name })}</span><button type="button" class="hd-tool hd-switch" data-hd="switch">${ico('🔄', { size: 18 })} ${t('homeroom.desk.switch')}</button></span>` : ''}
      </header>
      <div class="hd-body" id="hd-body"><p class="muted hr-loading">${t('homeroom.loading')}</p></div>
      <nav class="hd-dock hd-float" aria-label="${t('homeroom.desk.dock')}">
        ${dockBtn('desk', '🎒', t('homeroom.desk.myDesk'), ' aria-pressed="true"')}
        ${dockBtn('area', '🧑‍🏫', t('homeroom.desk.teacherArea'), ' aria-pressed="false"')}
        ${dockBtn('library', '📚', t('homeroom.desk.library'), ' aria-pressed="false"')}
        <span class="hd-grow"></span>
        ${dockBtn('room', '🏫', t('homeroom.desk.room'), ' aria-pressed="false"')}
        ${nb ? html`<button type="button" class="hd-dockbtn hd-nbbtn" data-nb-open aria-controls="nb" aria-expanded="false">${ico('📝', { size: 20 })}<span>${t('homeroom.desk.notebook')}</span></button>` : ''}
      </nav>
      <div id="hd-over"></div>
      <noscript><p class="notice warn">${t('homeroom.noscript')}</p></noscript>
    </div>`,
  });
});
router.get('/api/desk/:id/state', rateLimit('homeroom-desk-state', 3000, 3600e3), async (req, res) => {
  // The student's own cards (never anyone else's), sent again only when they changed (hv: the version the page has).
  const c = req.homeroomClass, sup = await SUP.forDesk(c, req.user), cards = await deskCards(c, req.user, sup, req.locale), hv = HO.deskVersion(cards);
  // A team desk's shared pad (step 2c): its version, and its strokes when another member drew since pv.
  const team = await H.teamOf(c.id, req.user.id), pv = team ? await H.padVersion(c.id, req.user.id) : null;
  res.json({ ...(await H.boardState(c.id, req.query.v)), ...(await deskLive(c, req.user, req)), ...(await deskMode(c, req.user)), plan: await HP.deskView(c, sup), support: sup, livegame: await LG.deskView(c, req.user), hv, ...(String(req.query.hv ?? '') === hv ? {} : { cards }),
    ...(team ? { pv, team: team.id, ...(String(req.query.pv ?? '') === String(pv) ? {} : { strokes: await H.doodleOf(c.id, req.user.id) }) } : {}) });
});
// ---------------------------------------------------------------- reading from the desk (services/homeroom-reading.js)
// Only the student's own routine on a handout on their own desk; the quiz's answers never leave the server.
const noteLabels = req => ({ ...Object.fromEntries(HR.NOTES.map(k => [k, req.t(`homeroom.reading.notes.${k}`)])), k2drew: req.t('homeroom.reading.notes.k2drew'),
  ...Object.fromEntries(HR.FEELS.map(k => [`feel.${k}`, req.t(`homeroom.reading.notes.feel.${k}`)])) });
const rdFail = (req, res, r) => res.status(STATUS[r.code] || 400).json({ error: req.t(`homeroom.reading.errors.${r.code}`), code: r.code, ...(r.note ? { note: r.note } : {}) });
// parentsRead (step 4d): a linked grown-up sees the notes page, so the notes' privacy line says so
const rdSend = async (req, res, r) => (r.ok ? res.json((await PV.grownupSees(req.user)) ? { ...r, parentsRead: true } : r) : rdFail(req, res, r));
router.get('/api/desk/:id/reading/:clid', rateLimit('homeroom-reading', 3000, 3600e3), async (req, res) => await rdSend(req, res, await HR.view(req.user, req.homeroomClass, req.params.clid)));
router.get('/api/desk/:id/reading/:clid/quiz', rateLimit('homeroom-reading-quiz', 300, 3600e3), async (req, res) => await rdSend(req, res, await HR.quiz(req.user, req.homeroomClass, req.params.clid)));
router.post('/api/desk/:id/reading/:clid', rateLimit('homeroom-reading', 3000, 3600e3), async (req, res) => {
  const x = body(req), a = String(x.action || ''), c = req.homeroomClass, u = req.user, id = req.params.clid;
  const whole = v => (typeof v === 'number' || (typeof v === 'string' && /^\d{1,4}$/.test(v)) ? +v : NaN);
  const r = a === 'choose' ? await HR.choose(u, c, id, String(x.bookId || ''))
    : a === 'progress' ? await HR.progress(u, c, id, { page: whole(x.page), aloud: x.aloud === true })
      : a === 'answer' ? await HR.answer(u, c, id, whole(x.i), whole(x.c))
        : a === 'notes' ? await HR.saveNotes(u, c, id, x.notes && typeof x.notes === 'object' ? x.notes : {}, noteLabels(req))
          : { ok: false, code: 'badRequest' };
  await rdSend(req, res, r);
});

/** A student's own cards: their supports applied (simpler wording) and the ones missed while absent marked (step 4c). */
const deskCards = async (c, u, sup, locale) => await AT.markMissed(c, u, await SUP.applyToCards(c, sup, await HO.deskView(c, u, locale)));
/** Step 4c: the desk's K-2 mode, whether they are at home (marked, or outside live class: no hands, a question goes as a
 *  note) and their own questions of today. */
const deskMode = async (c, u) => ({
  k2: await AT.k2For(c, u.id),
  home: await AT.homeOf(c, u.id),
  asks: await AT.myAsks(c, u.id)
});
// The student's intro card (public/js/homeroom-intro.js): shown once, the first time they open their desk.
router.post('/api/desk/:id/intro', rateLimit('homeroom-intro', 120, 3600e3), async (req, res) => send(req, res, await IN.setSeen(req.user, 'desk', true)));
router.post('/api/desk/:id/ask', rateLimit('homeroom-ask', 60, 3600e3), async (req, res) => {
  const x = body(req), r = await AT.ask(req.user, req.homeroomClass, { kind: String(x.kind || 'question'), text: typeof x.text === 'string' ? x.text : '' });
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, asks: r.asks, toast: req.t('homeroom.attendance.askSent') });
});
// Step 3a: what a desk hears about its own live desk (its hand, its place with the hall pass, its settings, and a team
// desk's teammates' cursors on the shared pad); nothing while class isn't live. Watching (services/homeroom-watch.js
// seeOf): which session the desk polls from says whether it was opened by the class's sign-in (noteDesk); screen: the
// teacher's request to see it (Allow / Not now), or "Your teacher can see your screen" while watched.
async function deskLive(c, u, req) {
  await HW.noteDesk(c, u.id, req.sessionId);
  if (!(await H.liveOf(c.id))) return {};
  // (watching desks: whether the teacher's board shows this desk now; the desk hands it to the game in its player)
  return { ...(await HV.deskLiveOf(c, u)), watch: await HW.askFor(c, u.id), screen: await HW.deskView(c, u.id), ...(SH.shareOn() ? { share: await SH.deskView(c, u.id) } : {}) };
}
// The student answers the teacher's request to see their screen: { allow: true } (Allow), { allow: false } (Not now, or
// Stop sharing once allowed). Their own desk only, for this live class only.
router.post('/api/desk/:id/see', rateLimit('homeroom-see', 300, 3600e3), async (req, res) => {
  const r = await HW.answerSee(req.user, req.homeroomClass, body(req).allow === true);
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, screen: r.screen });
});
// The student's answer to "show your screen to the class" (services/homeroom-share.js): { action: yes } (Share with the
// class), { action: no } (Not now), { action: stop } (Stop sharing). Their own desk only.
router.post('/api/desk/:id/share', rateLimit('homeroom-share-d', 300, 3600e3), async (req, res) => {
  if (!SH.shareOn()) return shareOff(req, res);
  const a = String(body(req).action || ''), u = req.user, c = req.homeroomClass;
  send(req, res, a === 'stop' ? await SH.stopMine(u, c) : a === 'yes' || a === 'no' ? await SH.answer(u, c, a === 'yes') : { ok: false, code: 'badAction' });
});
// A pulse at most every 2 s while the pointer moves, else every 10 s (1800 an hour at most).
router.post('/api/desk/:id/pulse', rateLimit('homeroom-pulse', 4000, 3600e3), async (req, res) => { await HW.noteDesk(req.homeroomClass, req.user.id, req.sessionId); send(req, res, await HV.pulse(req.user, req.homeroomClass, body(req))); });
// A game's small picture while the teacher's board shows this desk (services/homeroom-watch.js: its limits; memory only).
router.post('/api/desk/:id/snap', rateLimit('homeroom-snap', 4000, 3600e3), async (req, res) => {
  await HW.noteDesk(req.homeroomClass, req.user.id, req.sessionId);
  const r = await HW.putSnap(req.user, req.homeroomClass, body(req));
  if (r.ok) return res.json(r);
  // (not watched any more, not live: a calm answer the play page's loop reads to stop, never an error to show)
  if (['notWatched', 'notLive'].includes(r.code)) return res.json({ ok: false, code: r.code, watch: '' });
  res.status(r.code === 'slow' ? 429 : r.code === 'tooBig' ? 413 : r.code === 'notFound' ? 404 : 400).json({ error: req.t(`homeroom.errors.${r.code === 'notFound' ? 'notFound' : 'snap'}`), code: r.code });
});
router.post('/api/desk/:id/hand', rateLimit('homeroom-hand', 300, 3600e3), async (req, res) => {
  const x = body(req), a = String(x.action || ''), c = req.homeroomClass;
  if (a === 'raise') return send(req, res, await HV.raiseHand(req.user, c, String(x.kind || '')));
  if (a === 'lower' || a === 'back') return send(req, res, await HV.lowerHand(req.user, c, { back: a === 'back' }));
  fail(req, res, 'badAction');
});
// Their lines on the room in See the room (services/homeroom-marks.js), when the class's teachers allow it.
router.get('/api/desk/:id/marks', rateLimit('homeroom-desk-state', 3000, 3600e3), async (req, res) => res.json(await MK.forStudent(req.homeroomClass, req.user, req.query.v)));
router.post('/api/desk/:id/marks', rateLimit('homeroom-marks', 900, 3600e3), async (req, res) => send(req, res, await MK.saveMine(req.user, req.homeroomClass, body(req).strokes)));
router.post('/api/desk/:id/doodle', rateLimit('homeroom-doodle', 1200, 3600e3), async (req, res) => {
  const x = body(req), r = await H.saveDoodle(req.user, req.homeroomClass, x.strokes, { base: x.base === undefined || x.base === null ? null : String(x.base) });
  // Another team member drew since: the current pad comes back so the page adds its strokes to it (409).
  if (!r.ok && r.code === 'padChanged') return res.status(409).json({ error: req.t('homeroom.errors.padChanged'), code: r.code, strokes: r.strokes, pv: r.pv });
  send(req, res, r);
});

// ---------------------------------------------------------------- "Your class is in Homeroom" on every page
// A student signed in anywhere on the site hears when a class of theirs goes live: a small script, loaded only for
// students with a class that has a Homeroom room (one query), asks every so often (public/js/homeroom-notify.js) and
// shows a calm prompt with a link to their desk. Not on the desk itself.
router.get('/api/homeroom-live', rateLimit('homeroom-live-check', 600, 3600e3), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ live: req.user ? await H.liveDesksFor(req.user) : [] });
});
// (never on the desk itself, nor in a page the desk's player frames: ?in=hr)
onEveryPage(async req => (/^\/class\/[^/]+\/desk\/?$/.test(req.path || '') || (req.query && req.query.in === 'hr') || !(await H.mayGetPrompt(req.user)) ? null : '/js/homeroom-notify.js'));

/** A student's class page: the way to their desk (routes/schools.js studentClass). '' when the class has no Homeroom. */
export async function deskLink(req, c) {
  if (!(await H.canUseDesk(req.user, c))) return '';
  return html`<a class="btn btn-primary" href="/class/${c.id}/desk" id="class-desk-link">${ico('🎒', { size: 18 })} ${req.t('homeroom.desk.link')}</a>`;
}

/** An aide's own list of where to go (step 3c): the classes they help in, each to its Homeroom, on their My classes
 *  page (routes/schools.js /teach). '' when they help in none. */
export async function aidePanel(req) {
  const list = await HA.classesFor(req.user);
  if (!list.length) return '';
  const t = req.t;
  return html`<section class="panel hr-aidepanel" aria-labelledby="hr-aidepanelh"><h2 id="hr-aidepanelh">${ico('🤝', { size: 28 })} ${t('homeroom.helpers.aideClasses')}</h2>
    <p class="small muted">${t('homeroom.helpers.aideClassesText')}</p>
    <ul class="plain row">${list.map(c => html`<li><a class="btn" href="/class/${c.id}/hub">${ico('🏫', { size: 18 })} <span dir="auto">${c.name}</span></a></li>`)}</ul></section>`;
}
