// Virtual math manipulatives (services/manipulatives.js; docs/decisions.md "Virtual math manipulatives"). Hidden while it
// is tested: every address here answers only someone services/manipulatives.js roleOf lets in (a host, or a student of
// a class with a session running); everyone else falls through to the site's normal 404. Never linked from any menu,
// the sitemap or search, and never indexed (X-Robots-Tag and the layout's noindex).
//   GET  /manipulatives                         the page (tools, tasks, live): the browser's public/js/manip.js
//   GET  /manipulatives/boards                  a host's All boards page (every template, recent board and room, by tool)
//   GET  /api/manipulatives/state               what the page starts from: role, own templates and recent boards,
//                                               classes, sessions, the AI draft (and how long drafts take)
//   POST /api/manipulatives/boards              a host saves a template (Save as template: it gets a share code)
//   POST /api/manipulatives/boards/autosave     a host's board, saved as they work ({ id } a recent board of theirs, or
//                                               none: a new recent board)
//   GET  /api/manipulatives/boards/:id          one of the host's own boards (a template comes as a fresh copy)
//   POST .../boards/:id/delete | rename | duplicate   the owner only
//   GET  /api/manipulatives/code/:code          a share code: a copy of a template for the opener's own board
//   POST /api/manipulatives/live                a host starts a session for one of their classes (409 homeroomTool when
//                                               it would take a Homeroom tool off the desks, unless { replace: true })
//   POST /api/manipulatives/live/join           a student joins (by code, or by id from their class)
//   GET  /api/manipulatives/live/:id            the session's teacher: every joined student's board; a student: their own
//   POST /api/manipulatives/live/:id/work       a student sends their board (autosave)
//   POST /api/manipulatives/live/:id/push       the teacher pushes one of their saved boards ({ boardId }) or their own area
//                                               as it is now ({ own: true }) to every student
//   POST /api/manipulatives/live/:id/end        the teacher ends the session
//   POST /api/manipulatives/live/:id/reopen     the teacher reopens an ended room (same code, same squares)
//   POST /api/manipulatives/live/:id/rename     the teacher renames a room;  POST .../live/:id/delete an ended room
//   GET  /api/manipulatives/live/:id/export.pdf?tz= the teacher's work log (PDF) of the students' work, in time zone tz
//   GET  /api/manipulatives/live/:id/room       the shared room: the teacher's area and every square (classmates' typed
//                                               text removed), cursors, the last "Bring everyone to me"
//   POST /api/manipulatives/live/:id/area/:key  save one area (key 't' the teacher's area, or a student's id): the teacher
//                                               any, a student only their own square
//   POST /api/manipulatives/live/:id/bring      the teacher: "Bring everyone to me" (their current view)
//   POST /api/manipulatives/live/:id/step       the deck: the teacher moves it ({ dir } or { to }); a student moves their
//                                               own step only while the teacher lets them go at their own pace
//   POST /api/manipulatives/live/:id/pace       the teacher: "Students go at their own pace" ({ on })
//   POST /api/manipulatives/live/:id/show       the teacher: show students' work to the class ({ show: true }), or hide it
//   POST /api/manipulatives/live/:id/hand       a student raises or lowers their own hand; the teacher lowers one ({ key })
//                                               or all ({ key: 'all' }) (memory only)
//   POST /api/manipulatives/live/:id/check      "Check my answers": a student's typed answers in, right / not yet per box out
//                                               (never the answers; the teacher's switch; 5 a minute; memory only)
//   POST /api/manipulatives/live/:id/cursor     a cursor without a socket (memory only); the socket is
//                                               /api/manipulatives/ws?s=<id> (services/manip-socket.js)
//   POST /api/manipulatives/draft               retired (410 moved): drafting a board with AI is in the Oomba chat now
//                                               (services/companion-tools.js; docs/decisions.md "Manipulatives and Figures
//                                               AI in the chat (29 Nov)")
//   GET  /api/manipulatives/draft               an old draft job, readable until it ends (services/manip-drafts.js)
//   POST /api/manipulatives/draft/:id/seen      the host saw how an old draft ended
//   Tasks you can practice and assign (services/manip-tasks.js; docs/decisions.md "Manipulatives: tasks you can practice
//   and assign"):
//   POST /api/manipulatives/practice/check      solo practice: { task, seed, work, first } checked here, the counts kept
//   POST /api/manipulatives/assign              a host assigns tasks to a class: { classId, tasks, count, opensAt, dueAt }
//   GET  /api/manipulatives/set/:clid/:sid      an assigned set for its student: the questions (ids and seeds), marks
//   POST /api/manipulatives/set/:clid/:sid      { i, action: check | hint | next, work }: checked here (progress.manipAnswer)
//   POST /api/manipulatives/set/:clid/:sid/live the student's board now, for Homeroom's watching desks (memory only)
//   (Oomba on a board is the site's one companion chat: services/companion.js with the board workflow of
//   services/manip-chat.js; no chat routes of its own.)
import { Router } from 'express';
import { html, raw, jsonData } from '../views/html.js';
import { ico } from '../views/icon.js';
import { page, VERSION } from '../views/layout.js';
import { rateLimit } from '../services/ratelimit.js';
import * as M from '../services/manipulatives.js';
import * as D from '../services/manip-drafts.js';
import * as MT from '../services/manip-tasks.js';
import * as P from '../services/progress.js';
import * as L from '../services/lessons.js';
import * as S from '../services/schools.js';
import * as HT from '../services/homeroom-tools.js';
import { teachingTools, toSchoolStep } from './figures.js';
import { planLink, libraryHref } from '../services/teacher-tools.js';

export const router = Router();
const STATUS = { teacherPlan: 403, notFound: 404, chatBusy: 409, ended: 409, notEnded: 409, aiFailed: 503, tooBig: 413, slow: 429, checkSlow: 429, noAnswers: 404, answered: 409, notYet: 409 };
const fail = (req, res, code) => res.status(STATUS[code] || 400).json({ error: req.t(`manip.errors.${code}`), code });
const send = (req, res, r) => (r.ok ? res.json(r) : fail(req, res, r.code));
const body = req => (req.body && typeof req.body === 'object' ? req.body : {});

// The gate: anyone else goes on to the next router, and so to the site's 404 (the page's, or the API's JSON one).
router.use(['/manipulatives', '/api/manipulatives'], async (req, res, next) => {
  const role = await M.roleOf(req.user);
  // A teacher account with no school yet: the sign-up's school step (routes/figures.js toSchoolStep), as for Figures.
  if (!role && M.on() && (await toSchoolStep(req, res))) return;
  if (!role) return next('router');
  res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' });
  req.manipRole = role;
  next();
});
const hostOnly = (req, res, next) => (req.manipRole === 'host' ? next() : fail(req, res, 'notFound'));

const CSS = raw(`<link rel="stylesheet" href="/css/manipulatives.css?v=${VERSION}">`);
/** A host's boards are also in My library (docs/decisions.md "One My library (29 Nov)"), filtered to boards. */
const libLink = async req => (req.manipRole === 'host' ? html`<p class="small mp-mylib"><a href="${await libraryHref(req.user, 'type=boards')}">${req.t('myLibrary.seeAll')}</a></p>` : '');
router.get('/manipulatives', async (req, res) => {
  const t = req.t;
  // Opened inside Homeroom (?in=hr in a frame of this site: a student's tool handout on their desk, a teacher's tool on
  // My desk; docs/decisions.md "Homeroom: watching desks and the full catalog"): the same page and the same tool, with
  // no site menu or footer, and only then may this site (and only it) frame it, as the play page's ?in=hr.
  const embed = req.query.in === 'hr' && req.headers['sec-fetch-dest'] === 'iframe';
  if (embed) { res.set('Content-Security-Policy', String(res.get('Content-Security-Policy') || '').replace("frame-ancestors 'none'", "frame-ancestors 'self'")); res.removeHeader('X-Frame-Options'); }
  // "← Teaching tools" for school staff (routes/figures.js teachingTools), and the way to these boards in My library.
  // (and ?host=hub: the class's room opened as its host filling the Hub's board, its controls in the Hub's dock: the room's
  // own bar is hidden and its palette made slim, public/css/manipulatives.css .mp-onhub; docs/decisions.md "Hub: Start
  // with my class")
  const onHub = embed && req.query.host === 'hub';
  const tools = embed ? '' : await teachingTools(req);
  await page(req, res, {
    title: t('manip.title'), active: null, head: tools ? raw(`${CSS}<link rel="stylesheet" href="/css/figures.css?v=${VERSION}">`) : CSS, scripts: ['/js/manip.js'], i18n: ['js.manip-room', 'js.manip-chat', 'js.board-ann', 'js.manip-task-play', 'js.manip-task-list'], bodyClass: embed ? `manip-page mp-inhr${onHub ? ' mp-onhub' : ''}` : 'manip-page', ...(embed ? { bare: true } : {}),
    body: html`${tools}${embed ? '' : await libLink(req)}${jsonData('page-data', { role: req.manipRole, uid: req.user.id, ...(embed ? { embed: 'hr' } : {}), ...(req.manipRole === 'host' && !(await M.canDraft(req.user)) ? { draftPlan: { href: (await planLink(req.user, M.on())) || '' } } : {}) })}
      <div id="manip" class="manip" data-role="${req.manipRole}"><p class="muted">${t('manip.loading')}</p></div>`,
  });
});

// All boards: every template and every kept recent board and room, grouped by tool (public/js/manip.js boardsPage). The
// teacher's own page: anyone else (a student too) gets the site's 404, as for anything here the gate doesn't let in.
router.get('/manipulatives/boards', async (req, res, next) => {
  if (req.manipRole !== 'host') return next('router');
  const t = req.t, tools = await teachingTools(req);
  await page(req, res, {
    title: t('manip.boardsTitle'), active: null, head: tools ? raw(`${CSS}<link rel="stylesheet" href="/css/figures.css?v=${VERSION}">`) : CSS, scripts: ['/js/manip.js'], i18n: ['js.manip-room', 'js.manip-chat', 'js.board-ann', 'js.manip-task-play', 'js.manip-task-list'], bodyClass: 'manip-page',
    body: html`${tools}${await libLink(req)}${jsonData('page-data', { role: req.manipRole, view: 'boards' })}
      <div id="manip" class="manip" data-role="${req.manipRole}"><p class="muted">${t('manip.loading')}</p></div>`,
  });
});

router.get('/api/manipulatives/state', async (req, res) => {
  const u = req.user;
  // ?all=1: every template (the All boards page); the home gets the newest 100 and the count.
  // practice: the person's own counts per task (solo practice); assignTo: the classes a host can assign tasks to
  if (req.manipRole === 'host') return res.json({ role: 'host', boards: await M.listBoards(u, { all: req.query.all === '1' }), templateCount: await M.countBoards(u), recent: await M.listRecent(u), classes: await M.hostClasses(u), sessions: await M.hostSessions(u),
    practice: await MT.progressOf(u), assignTo: (await MT.assignClasses(u)).map(c => ({ id: c.id, name: c.name })) });
  res.json({ role: 'student', sessions: (await M.studentSessions(u)).map(s => ({ id: s.id, tool: s.tool, title: s.title, status: s.status, className: s.class_name, joined: !!s.joined })), practice: await MT.progressOf(u) });
});

// ---- boards
router.post('/api/manipulatives/boards', hostOnly, rateLimit('manip-save', 120, 3600e3), async (req, res) => send(req, res, await M.saveBoard(req.user, body(req))));
router.post('/api/manipulatives/boards/autosave', hostOnly, rateLimit('manip-autosave', 900, 3600e3), async (req, res) => {
  const { id, tool, title, state } = body(req);
  send(req, res, await M.autosave(req.user, { id: typeof id === 'string' && id ? id : null, tool, title, state }));
});
router.get('/api/manipulatives/boards/:id', hostOnly, async (req, res) => send(req, res, await M.openBoard(req.user, req.params.id)));
router.post('/api/manipulatives/boards/:id/delete', hostOnly, async (req, res) => send(req, res, await M.deleteBoard(req.user, req.params.id)));
router.post('/api/manipulatives/boards/:id/rename', hostOnly, rateLimit('manip-rename', 120, 3600e3), async (req, res) => send(req, res, await M.renameBoard(req.user, req.params.id, body(req).title)));
router.post('/api/manipulatives/boards/:id/duplicate', hostOnly, rateLimit('manip-save', 120, 3600e3), async (req, res) => send(req, res, await M.duplicateBoard(req.user, req.params.id)));
router.get('/api/manipulatives/code/:code', rateLimit('manip-code', 60, 600e3), async (req, res) => send(req, res, await M.openCode(req.user, req.params.code)));

// ---- live sessions
router.post('/api/manipulatives/live', hostOnly, rateLimit('manip-live', 60, 3600e3), async (req, res) => {
  const b = body(req);
  // One room per class: a new room ends the one running. When that room is a Homeroom tool on the students' desks (it
  // comes off them), the page asks first: 409 homeroomTool { tool }, and the page sends again with { replace: true }.
  if (b.replace !== true) {
    const c = await S.getClass(b.classId), hr = c && (await M.canHostClass(req.user, c)) ? await HT.roomOf(c) : null;
    if (hr) return res.status(409).json({ error: req.t('manip.errors.homeroomTool', { tool: hr.title }), code: 'homeroomTool', tool: hr.title });
  }
  send(req, res, await M.createSession(req.user, b));
});
router.post('/api/manipulatives/live/join', rateLimit('manip-join', 30, 600e3), async (req, res) => {
  const { code, id } = body(req);
  send(req, res, await M.join(req.user, { code: typeof code === 'string' ? code : '', id: typeof id === 'string' ? id : '' }));
});
router.get('/api/manipulatives/live/:id', async (req, res) => {
  const s = await M.getSession(req.params.id);
  if (s && (await M.isSessionHost(req.user, s))) return res.json({ ok: true, role: 'teacher', session: await M.teacherView(req.user, s.id) });
  const v = await M.studentView(req.user, req.params.id);
  return v ? res.json({ ok: true, role: 'student', session: v }) : fail(req, res, 'notFound');
});
router.post('/api/manipulatives/live/:id/work', rateLimit('manip-work', 900, 3600e3), async (req, res) => send(req, res, await M.submitWork(req.user, req.params.id, body(req).state)));
router.post('/api/manipulatives/live/:id/push', hostOnly, rateLimit('manip-push', 120, 3600e3), async (req, res) => send(req, res, await M.push(req.user, req.params.id, body(req).boardId, { own: body(req).own === true })));
router.post('/api/manipulatives/live/:id/end', hostOnly, async (req, res) => send(req, res, await M.end(req.user, req.params.id)));
router.post('/api/manipulatives/live/:id/reopen', hostOnly, rateLimit('manip-live', 60, 3600e3), async (req, res) => send(req, res, await M.reopen(req.user, req.params.id)));
router.post('/api/manipulatives/live/:id/rename', hostOnly, rateLimit('manip-rename', 120, 3600e3), async (req, res) => send(req, res, await M.renameSession(req.user, req.params.id, body(req).title)));
router.post('/api/manipulatives/live/:id/delete', hostOnly, async (req, res) => send(req, res, await M.deleteSession(req.user, req.params.id)));
router.get('/api/manipulatives/live/:id/export.pdf', hostOnly, rateLimit('manip-pdf', 60, 3600e3), async (req, res) => {
  const r = await M.exportPdf(req.user, req.params.id, { tz: String(req.query.tz || '').slice(0, 64) });
  if (!r.ok) return fail(req, res, r.code);
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${r.filename}"` }).send(r.pdf);
});

router.get('/api/manipulatives/live/:id/room', async (req, res) => {
  const r = await M.roomFor(req.user, req.params.id);
  return r ? res.json({ ok: true, room: r }) : fail(req, res, 'notFound');
});
router.post('/api/manipulatives/live/:id/area/:key', rateLimit('manip-area', 1800, 3600e3), async (req, res) => send(req, res, await M.saveArea(req.user, req.params.id, req.params.key, body(req).state)));
router.post('/api/manipulatives/live/:id/bring', hostOnly, rateLimit('manip-bring', 120, 3600e3), async (req, res) => send(req, res, await M.bring(req.user, req.params.id, body(req).view || {})));
router.post('/api/manipulatives/live/:id/step', rateLimit('manip-step', 600, 3600e3), async (req, res) => send(req, res, await M.step(req.user, req.params.id, { dir: body(req).dir, to: body(req).to ?? null })));
router.post('/api/manipulatives/live/:id/pace', hostOnly, async (req, res) => send(req, res, await M.pace(req.user, req.params.id, !!body(req).on)));
router.post('/api/manipulatives/live/:id/show', hostOnly, async (req, res) => send(req, res, await M.showWork(req.user, req.params.id, !!body(req).show)));
router.post('/api/manipulatives/live/:id/hand', async (req, res) => send(req, res, await M.hand(req.user, req.params.id, { up: !!body(req).up, key: typeof body(req).key === 'string' ? body(req).key : null })));
router.post('/api/manipulatives/live/:id/check', async (req, res) => send(req, res, await M.checkAnswers(req.user, req.params.id, body(req).answers)));
router.post('/api/manipulatives/live/:id/cursor', rateLimit('manip-cursor', 3600, 3600e3), async (req, res) => send(req, res, await M.moveCursor(req.user, req.params.id, body(req))));

// ---- tasks: solo practice, assigning, assigned sets (services/manip-tasks.js, services/progress.js manipAnswer)
router.post('/api/manipulatives/practice/check', rateLimit('manip-practice', 1200, 3600e3), async (req, res) => {
  const x = body(req);
  send(req, res, await MT.practiceCheck(req.user, { task: String(x.task || ''), seed: x.seed, work: x.work, first: x.first === true }));
});
router.post('/api/manipulatives/assign', hostOnly, rateLimit('lesson-new', 120, 3600e3), async (req, res) => {
  const x = body(req);
  const r = await MT.assign(req.user, { classId: String(x.classId || ''), tasks: x.tasks, count: x.count, opensAt: x.opensAt || null, dueAt: x.dueAt || null });
  if (!r.ok) return res.status(r.code === 'notFound' ? 404 : 400).json({ error: req.t(`manip.errors.${r.code}`), code: r.code });
  const c = await S.getClass(r.classLesson.class_id);
  res.json({ ok: true, classLesson: { id: r.classLesson.id }, n: r.n, toast: req.t('manip.assigned', { title: r.title, klass: c ? c.name : '', count: r.n }) });
});
/** An assigned set as its student opens it: the questions (ids and seeds: the page makes each one from the shared task
 *  files), their marks, and the lesson's title, due day and the way back. */
router.get('/api/manipulatives/set/:clid/:sid', rateLimit('manip-set', 3000, 3600e3), async (req, res) => {
  const r = await P.manipFor(req.user, req.params.clid, req.params.sid);
  if (!r.ok) return fail(req, res, r.code);
  const cl = await L.getClassLesson(req.params.clid), st = await L.getStep(req.params.sid), c = await S.getClass(cl.class_id);
  res.json({ ...r, title: st.title, body: st.body || '', className: c ? c.name : '', due: cl.due_at || null, back: `/class/${c.id}/lessons/${cl.id}` });
});
router.post('/api/manipulatives/set/:clid/:sid', rateLimit('manip-set-check', 1200, 3600e3), async (req, res) => {
  const x = body(req);
  send(req, res, await P.manipAnswer(req.user, req.params.clid, req.params.sid, x.i, String(x.action || ''), x.work));
});
router.post('/api/manipulatives/set/:clid/:sid/live', rateLimit('manip-set-live', 3000, 3600e3), async (req, res) => {
  const x = body(req);
  send(req, res, await MT.putLive(req.user, req.params.clid, { state: x.state, space: x.space, i: x.i, box: x.box }));
});

// ---- the old AI lesson drafter, retired
// Drafting a board with AI is in the Oomba chat now (services/companion-tools.js): a page still open from before gets a
// plain answer that says so; a draft that was already running stays readable until it ends (GET below).
router.post('/api/manipulatives/draft', hostOnly, (req, res) => res.status(410).json({ error: req.t('manip.errors.moved'), code: 'moved' }));
router.get('/api/manipulatives/draft', hostOnly, async (req, res) => res.json({ ok: true, job: await D.current(req.user), eta: await D.eta() }));
router.post('/api/manipulatives/draft/:id/seen', hostOnly, async (req, res) => send(req, res, await D.seen(req.user, req.params.id)));


/** A student's class page: "Your teacher started a math board" while a session for this class is running. */
export async function classBanner(req, c) {
  const s = (await M.studentSessions(req.user)).find(x => x.class_id === c.id && x.status === 'active');
  if (!s) return '';
  const t = req.t;
  return html`<div class="notice good manip-class" role="status"><b>${ico('🧮', { size: 18 })} ${t('manip.class.banner')}</b> <span>${s.title}</span>
    <a class="btn btn-primary btn-sm" href="/manipulatives#join/${s.id}">${t('manip.class.join')}</a></div>`;
}
