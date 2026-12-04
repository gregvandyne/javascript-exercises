// Google Classroom sync: the class's Google Classroom page (/class/:id/google-classroom), connecting and disconnecting
// a teacher's Classroom (/auth/google/classroom/*: incremental authorization, offline access), and the sync APIs (link a
// course, import its roster, post a lesson as an assignment or share it as a material, send grades, the class's
// automatic sync and topic, students who left Classroom, announcements). Everything answers like an unknown page while
// it is off (services/gclassroom.js enabled()), and the pieces other pages show render ''. Teacher tools only: every
// route checks the class (S.canManageClass) and that the person is school staff. See docs/google-classroom.md.
//
// Connect asks Google for everything Oomba can use in one consent (the two read scopes and the four write scopes) while
// GOOGLE_CLASSROOM_SCOPES is 'full' (the default), or for the read scopes only while it is 'read'. "Allow Oomba Academy
// to post to Classroom" asks again for the optional write scopes (services/gclassroom-client.js): with 'read' it is the
// second step, with 'full' only the way back for a teacher who unticked some boxes on Google's screen. Each write
// feature shows only once its scope was granted: until then its controls are a short note with that button.
import { Router } from 'express';
import crypto from 'node:crypto';
import { html, raw } from '../views/html.js';
import { ico } from '../views/icon.js';
import { page, notFound, VERSION } from '../views/layout.js';
import { config } from '../config.js';
import * as auth from '../auth.js';
import { allow, rateLimit } from '../services/ratelimit.js';
import { log } from '../services/log.js';
import { tHtml } from '../i18n/index.js';
import { newFlow, endpoints, writeFlow, readFlow, clearFlow, useState, safeEqual, verifyIdToken, OidcError } from '../oidc.js';
import * as S from '../services/schools.js';
import * as L from '../services/lessons.js';
import * as G from '../services/google.js';
import * as GC from '../services/gclassroom.js';
import * as LS from '../services/classlive-sessions.js';
import { REQUIRED_SCOPES, OPTIONAL_SCOPES, exchangeCode } from '../services/gclassroom-client.js';
import { classHeader, classBack } from './schools.js';
import { registerIntegration } from '../views/integrations.js';

export const router = Router();
const on = (req, res, next) => (GC.enabled() ? next() : next('router'));
const b = req => req.body || {};
const sha16 = v => crypto.createHash('sha256').update(String(v || '')).digest('hex').slice(0, 16);
const CSS = raw(`<link rel="stylesheet" href="/css/community.css?v=${VERSION}"><link rel="stylesheet" href="/css/schools.css?v=${VERSION}"><link rel="stylesheet" href="/css/gclassroom.css?v=${VERSION}">`);
const ltr = s => `⁦${s}⁩`;

/** Codes a result or ?gcerr= may carry; anything else reads as "Google Classroom didn't answer". */
export const ERRORS = ['notSetUp', 'notConnected', 'reconnect', 'notLinked', 'pickCourse', 'courseNotYours', 'courseGone', 'denied', 'rateLimited',
  'googleDown', 'badRequest', 'tooMany', 'alreadyPosted', 'notPosted', 'badMode', 'scopesMissing', 'noRefresh', 'expired', 'cancelled', 'staffOnly', 'tooManyTries',
  'needsScope', 'noneAllowed', 'alreadyShared', 'notLeaver', 'badTemplate', 'noLiveGame', 'pickLesson', 'lessonNotOpen', 'emptyNote', 'tooLong', 'hasName', 'tooManyAnnouncements', 'someStudents'];
const errKey = code => `gclassroom.errors.${ERRORS.includes(code) ? code : 'googleDown'}`;
const errText = (t, code, extra = {}) => t(errKey(code), { max: GC.MAX_STUDENTS, ...extra });
const STATUS = { rateLimited: 429, tooManyTries: 429, tooManyAnnouncements: 429 };
// Errors about one field of the form: shown under it.
const FIELD = { hasName: 'note', tooLong: 'note', emptyNote: 'note', pickLesson: 'clId', lessonNotOpen: 'clId', someStudents: 'clId' };
const fail = (req, res, code, r = {}) => res.status(STATUS[code] || 400).json({ error: errText(req.t, code === 'notFound' ? 'courseGone' : code, { name: r.name, max: r.max || GC.MAX_STUDENTS }), code, ...(FIELD[code] ? { field: FIELD[code] } : {}) });
const notFoundJson = (req, res) => res.status(404).json({ error: req.t('progress.errors.notFound') });

/** School staff who manage this class (school admins and its teachers). Everyone else: an unknown page. */
async function loadClass(req, res) {
  const c = await S.getClass(req.params.id);
  if (!c || !(await S.canManageClass(req.user, c))) { if (req.path.startsWith('/api/')) notFoundJson(req, res); else await notFound(req, res); return null; }
  return c;
}
/** The sync APIs: staff of the school (a platform admin who isn't staff has no Classroom of their own). */
async function staffClass(req, res) {
  const c = await loadClass(req, res); if (!c) return null;
  if (!(await GC.mayConnect(req.user))) { res.status(403).json({ error: errText(req.t, 'staffOnly'), code: 'staffOnly' }); return null; }
  return c;
}
async function staffLesson(req, res) {
  const cl = await L.getClassLesson(req.params.id); const c = cl && (await S.getClass(cl.class_id));
  if (!cl || !c || !(await S.canManageClass(req.user, c))) { notFoundJson(req, res); return null; }
  if (!(await GC.mayConnect(req.user))) { res.status(403).json({ error: errText(req.t, 'staffOnly'), code: 'staffOnly' }); return null; }
  return { cl, c };
}
// Syncs per teacher: generous for a day of teaching, small enough that a stuck script can't hammer Google. The automatic
// grades (services/gclassroom.js autoGrades) count against the same 60.
const syncLimit = rateLimit('gc-sync', GC.SYNCS_PER_HOUR, 3600e3, 'gclassroom.errors.tooManyTries');
const origin = req => config.publicUrl || `${req.protocol}://${req.get('host')}`;
const redirectUri = req => `${origin(req)}/auth/google/classroom/callback`;
const pagePath = classId => `/class/${classId}/google-classroom`;
/** What a post sends in the teacher's language: the fixed line and the default topic name. */
const postOpts = req => ({ origin: origin(req), description: req.t('gclassroom.post.description'), topicName: req.t('gclassroom.topic.default') });

// ================================================================ connect / disconnect
/** Connect asks for the write scopes too (GOOGLE_CLASSROOM_SCOPES=full, the default). */
export const connectAsksAll = () => config.googleClassroomScopes !== 'read';
// write=1: "Allow Oomba Academy to post to Classroom" (the optional scopes too); otherwise Connect (the read scopes, and
// the write ones too with GOOGLE_CLASSROOM_SCOPES=full).
router.post('/api/google-classroom/connect', on, auth.requireAccount, async (req, res) => {
  const u = req.user;
  if (!(await GC.mayConnect(u))) return res.status(403).json({ error: errText(req.t, 'staffOnly'), code: 'staffOnly' });
  if (!GC.canStore()) return fail(req, res, 'notSetUp');
  if (!allow(`gc-connect:${u.id}`, 20, 3600e3)) return fail(req, res, 'tooManyTries');
  const c = await S.getClass(String(b(req).back || ''));
  const back = c && (await S.canManageClass(u, c)) ? c.id : '';
  const write = b(req).write === '1' || b(req).write === true ? 1 : 0;
  // a: a Connect that asks for the write scopes too (not the "Allow" step).
  const all = !write && connectAsksAll() ? 1 : 0;
  const tk = auth.signToken({ p: 'gcl', u: u.id, sh: sha16(req.sessionId), b: back, w: write, a: all }, 300);
  res.json({ ok: true, redirect: `/auth/google/classroom/start?t=${encodeURIComponent(tk)}` });
});
router.get('/auth/google/classroom/start', on, auth.requireAccount, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const tk = auth.readToken(String(req.query.t || ''));
  if (!tk || tk.p !== 'gcl' || tk.u !== req.user.id || tk.sh !== sha16(req.sessionId) || !(await GC.mayConnect(req.user))) return res.redirect(303, '/teach');
  const f = newFlow(); const redirect = redirectUri(req);
  writeFlow(res, { s: f.state, n: f.nonce, v: f.verifier, r: redirect, i: 'classroom', u: req.user.id, b: tk.b || '', w: tk.w ? 1 : 0 });
  const url = new URL(endpoints().authorize);
  const ident = await G.identityOf(req.user.id);
  const scopes = ['openid', 'email', ...REQUIRED_SCOPES, ...(tk.w || tk.a ? Object.values(OPTIONAL_SCOPES) : [])];
  const p = { client_id: config.googleClientId, redirect_uri: redirect, response_type: 'code', scope: scopes.join(' '),
    state: f.state, nonce: f.nonce, code_challenge: f.challenge, code_challenge_method: 'S256',
    // Incremental authorization: Google adds these scopes to what the person already granted; offline + consent so a
    // refresh token comes back every time (a reconnect replaces the old one).
    access_type: 'offline', include_granted_scopes: 'true', prompt: 'consent', ...(ident && ident.email ? { login_hint: ident.email } : {}) };
  for (const [k, v] of Object.entries(p)) url.searchParams.set(k, v);
  res.redirect(302, url.href);
});
const backTo = (flow, q) => `${flow && flow.b ? pagePath(flow.b) : '/teach'}?${q}${flow && flow.b ? '#gc-connect' : ''}`;
router.get('/auth/google/classroom/callback', on, async (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  clearFlow(res);
  const flow = readFlow(auth.parseCookies(req));
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  if (!flow || flow.i !== 'classroom' || !req.user || req.user.id !== flow.u) return res.redirect(303, '/teach');
  if (!state || !safeEqual(state, flow.s) || !useState(flow.s)) return res.redirect(303, backTo(flow, 'gcerr=expired'));
  if (req.query.error) return res.redirect(303, backTo(flow, `gcerr=${req.query.error === 'access_denied' ? 'cancelled' : 'googleDown'}`));
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  if (!code || !(await GC.mayConnect(req.user))) return res.redirect(303, backTo(flow, 'gcerr=googleDown'));
  if (!GC.canStore()) return res.redirect(303, backTo(flow, 'gcerr=notSetUp'));
  try {
    const tok = await exchangeCode({ code, redirect: flow.r, verifier: flow.v });
    // The read scopes are needed; an optional one left unticked only keeps its feature hidden.
    if (GC.missingScopes(tok.scopes).length) return res.redirect(303, backTo(flow, 'gcerr=scopesMissing'));
    const claims = await verifyIdToken(tok.idToken, { nonce: flow.n });
    const r = await GC.saveConnection(req.user, { sub: claims.sub, email: claims.email, scopes: tok.scopes, refreshToken: tok.refreshToken });
    if (!r.ok) return res.redirect(303, backTo(flow, `gcerr=${r.code}`));
    // The "Allow" step (write=1 from the page) says what it added. A Connect that asked for everything just says
    // connected: any box left unticked shows on the page as "Some of these are off", with the Allow button.
    if (flow.w) return res.redirect(303, backTo(flow, (await GC.missingOptional(req.user.id)).length === Object.keys(OPTIONAL_SCOPES).length ? 'gcerr=noneAllowed' : 'gc=allowed'));
    return res.redirect(303, backTo(flow, 'gc=connected'));
  } catch (e) {
    log('warn', 'google classroom connect failed', { reason: e instanceof OidcError ? e.reason : e.reason || 'error' });
    return res.redirect(303, backTo(flow, 'gcerr=googleDown'));
  }
});
router.post('/api/google-classroom/disconnect', on, auth.requireAccount, async (req, res) => {
  if (!(await GC.mayConnect(req.user)) && !(await GC.connectionOf(req.user.id))) return res.status(403).json({ error: errText(req.t, 'staffOnly'), code: 'staffOnly' });
  const r = await GC.disconnect(req.user);
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, toast: req.t('gclassroom.connect.disconnected') });
});

// ================================================================ the class's sync APIs
router.post('/api/classes/:id/google-classroom/link', on, auth.requireAccount, syncLimit, async (req, res) => {
  const c = await staffClass(req, res); if (!c) return;
  const r = await GC.link(req.user, c, b(req).courseId);
  if (!r.ok) return r.code === 'pickCourse' ? res.status(400).json({ error: errText(req.t, 'pickCourse'), field: 'courseId' }) : fail(req, res, r.code);
  res.json({ ok: true, toast: req.t('gclassroom.course.linked', { course: r.course.name }) });
});
router.post('/api/classes/:id/google-classroom/unlink', on, auth.requireAccount, async (req, res) => {
  const c = await staffClass(req, res); if (!c) return;
  const r = await GC.unlink(req.user, c); if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, toast: req.t('gclassroom.course.unlinked') });
});
router.post('/api/classes/:id/google-classroom/roster', on, auth.requireAccount, syncLimit, async (req, res) => {
  const c = await staffClass(req, res); if (!c) return;
  if (!allow(`gc-roster:${c.id}`, 20, 3600e3)) return fail(req, res, 'tooManyTries');
  const r = await GC.importRoster(req.user, c);
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, toast: rosterText(req.t, r.counts) });
});
/** A student who left the Classroom class: action 'remove' takes them out of this class, 'keep' stops listing them. */
router.post('/api/classes/:id/google-classroom/leavers', on, auth.requireAccount, async (req, res) => {
  const c = await staffClass(req, res); if (!c) return;
  const action = b(req).action === 'remove' ? 'remove' : b(req).action === 'keep' ? 'keep' : '';
  if (!action) return fail(req, res, 'badRequest');
  const r = await GC.settleLeaver(req.user, c, String(b(req).userId || ''), action);
  if (!r.ok) return fail(req, res, r.code === 'notFound' ? 'notLeaver' : r.code);
  res.json({ ok: true, toast: req.t(action === 'remove' ? 'gclassroom.leavers.removed' : 'gclassroom.leavers.kept') });
});
/** The class's automatic sync: autoRoster '1' (re-import every 6 hours), autoGrades '1' with mode draft | assigned. */
router.post('/api/classes/:id/google-classroom/auto', on, auth.requireAccount, async (req, res) => {
  const c = await staffClass(req, res); if (!c) return;
  const on1 = v => v === '1' || v === true || v === 'on';
  const r = await GC.setAuto(req.user, c, { grades: on1(b(req).autoGrades) ? String(b(req).mode || 'draft') : '', roster: on1(b(req).autoRoster) });
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, toast: req.t('gclassroom.auto.saved') });
});
router.post('/api/classes/:id/google-classroom/topic', on, auth.requireAccount, syncLimit, async (req, res) => {
  const c = await staffClass(req, res); if (!c) return;
  const r = await GC.setTopicName(req.user, c, b(req).name, req.t('gclassroom.topic.default'));
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, toast: req.t('gclassroom.topic.saved') });
});
router.post('/api/classes/:id/google-classroom/announce', on, auth.requireAccount, syncLimit, async (req, res) => {
  const c = await staffClass(req, res); if (!c) return;
  const template = String(b(req).template || '');
  // A live game: the code of the one open for this class now (never one typed in).
  const live = template === 'live' && LS.liveOn() ? LS.openForClass(c.id) : null;
  const f = await GC.announceFixed(req.t, c, { template, code: live ? live.code : '', clId: b(req).clId }, origin(req));
  if (!f.ok) return fail(req, res, f.code);
  const r = await GC.announce(req.user, c, { template, fixed: f.fixed, note: b(req).note });
  if (!r.ok) return fail(req, res, r.code, r);
  res.json({ ok: true, toast: req.t('gclassroom.announce.done') });
});
router.post('/api/class-lessons/:id/google-classroom/post', on, auth.requireAccount, syncLimit, async (req, res) => {
  const x = await staffLesson(req, res); if (!x) return;
  const r = await GC.postLesson(req.user, x.cl, postOpts(req));
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, toast: postText(req, r) });
});
router.post('/api/class-lessons/:id/google-classroom/material', on, auth.requireAccount, syncLimit, async (req, res) => {
  const x = await staffLesson(req, res); if (!x) return;
  const r = await GC.shareMaterial(req.user, x.cl, postOpts(req));
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, toast: r.scheduled ? req.t('gclassroom.material.doneScheduled', { date: req.fmt.day(r.scheduled) }) : req.t('gclassroom.material.done') });
});
router.post('/api/class-lessons/:id/google-classroom/grades', on, auth.requireAccount, syncLimit, async (req, res) => {
  const x = await staffLesson(req, res); if (!x) return;
  const r = await GC.sendGrades(req.user, x.cl, String(b(req).mode || ''));
  if (!r.ok) return fail(req, res, r.code);
  res.json({ ok: true, toast: gradesText(req.t, r.counts) });
});

// ================================================================ text for results
/** After a post: done, done without the passed due date, or scheduled for the day the lesson opens. */
function postText(req, r) {
  if (r.scheduled) return req.t('gclassroom.post.doneScheduled', { date: req.fmt.day(r.scheduled) });
  return req.t(r.pastDue ? 'gclassroom.post.donePastDue' : 'gclassroom.post.done');
}
function rosterText(t, k) {
  // (created: accounts made at import by the first version of this feature, before students waited to sign in.)
  return [t('gclassroom.roster.resultAdded', { count: (k.added || 0) + (k.created || 0) }), k.waiting && t('gclassroom.roster.resultWaiting', { count: k.waiting }),
    k.already && t('gclassroom.roster.resultAlready', { count: k.already }),
    k.ownAccount && t('gclassroom.roster.resultOwn', { count: k.ownAccount }), k.otherSchool && t('gclassroom.roster.resultOther', { count: k.otherSchool }),
    k.staff && t('gclassroom.roster.resultStaff', { count: k.staff }), k.needDomains && t('gclassroom.roster.resultDomains', { count: k.needDomains }),
    k.left && t('gclassroom.roster.resultLeft', { count: k.left })].filter(Boolean).join(' · ');
}
function gradesText(t, k) {
  // Graded by Score (a Homeroom handout, step 2c): the % right went; else completion grades, as always.
  return [t(k.basis === 'score' ? 'gclassroom.grades.resultSentScore' : 'gclassroom.grades.resultSent', { count: k.sent || 0 }), k.notStarted && t('gclassroom.grades.resultNotStarted', { count: k.notStarted }),
    k.notScored && t('gclassroom.grades.resultNotScored', { count: k.notScored }),
    k.notMatched && t('gclassroom.grades.resultNotMatched', { count: k.notMatched }), k.failed && t('gclassroom.grades.resultFailed', { count: k.failed })].filter(Boolean).join(' · ');
}
function syncLine(req, s) {
  const t = req.t, f = req.fmt;
  const what = ['roster', 'autoRoster'].includes(s.kind) && s.status === 'ok' ? rosterText(t, s.counts) : ['grades', 'autoGrades'].includes(s.kind) && s.status !== 'error' ? gradesText(t, s.counts) : '';
  const bad = s.status === 'error' || s.status === 'partial';
  return html`<li class="gc-log-row${bad ? ' is-bad' : ''}"><span class="gc-log-what"><b>${s.status === 'ok' ? '✅' : s.status === 'partial' ? '⚠️' : '❌'} ${t(`gclassroom.log.kinds.${s.kind}`)}</b>
    ${what ? html`<span class="small">${what}</span>` : ''}${s.error ? html`<span class="small gc-err">${errText(t, s.error)}</span>` : ''}</span>
    <span class="small muted gc-log-when">${f.ago(s.created_at)}${s.username ? html` · <bdi>@${s.username}</bdi>` : ''}</span></li>`;
}

// ================================================================ the page
/** "Allow Oomba Academy to post to Classroom": incremental authorization again, for the optional scopes. */
const allowForm = (req, c, { primary = true } = {}) => html`<form class="gc-allow" data-api="/api/google-classroom/connect" novalidate><input type="hidden" name="back" value="${c.id}"><input type="hidden" name="write" value="1">
  <p class="err form-err" aria-live="polite"></p><button class="btn${primary ? ' btn-primary' : ''}" type="submit">✍️ ${req.t('gclassroom.allow.button')}</button></form>`;
/** A write feature the teacher hasn't allowed yet: one line and the button. */
const lockedNote = (req, c, key) => html`<div class="gc-locked"><p class="small muted">🔒 ${req.t(key)}</p>${allowForm(req, c, { primary: false })}</div>`;

router.get('/class/:id/google-classroom', on, auth.requireUser, async (req, res) => {
  const c = await loadClass(req, res); if (!c) return;
  const t = req.t, f = req.fmt, u = req.user;
  const s = await S.getSchool(c.school_id);
  const staff = await GC.mayConnect(u);
  const state = await GC.connectionState(u.id); const conn = await GC.connectionOf(u.id);
  const lk = await GC.linkOf(c.id);
  const can = async k => state === 'ok' && (await GC.can(u.id, k));
  const flash = req.query.gc === 'connected' ? html`<p class="notice good" role="status">✅ ${t('gclassroom.connect.connectedToast')}</p>`
    : req.query.gc === 'allowed' ? html`<p class="notice good" role="status">✅ ${t('gclassroom.allow.done')}</p>` : '';
  const gerr = typeof req.query.gcerr === 'string' && ERRORS.includes(req.query.gcerr) ? html`<p class="notice warn" role="alert">${errText(t, req.query.gcerr)}</p>` : '';

  // 1. The teacher's own connection, and what it may do.
  const connectForm = label => html`<form data-api="/api/google-classroom/connect" novalidate><input type="hidden" name="back" value="${c.id}"><p class="err form-err" aria-live="polite"></p>
    <button class="btn btn-primary" type="submit" ${GC.canStore() ? '' : raw('disabled')}>🔗 ${label}</button></form>`;
  const FEATURES = [['coursework', 'post'], ['materials', 'materials'], ['announce', 'announce'], ['topics', 'topics']];
  const missing = state === 'ok' ? await GC.missingOptional(u.id) : [];
  const allowedList = html`<h3 class="gc-sub">${t('gclassroom.allow.heading')}</h3><ul class="plain gc-allowed small">
    <li><span aria-hidden="true">✅</span> ${t('gclassroom.allow.features.read')}</li>
    ${await Promise.all(
    FEATURES.map(async ([k, key]) => html`<li class="${(await can(k)) ? '' : 'muted'}"><span aria-hidden="true">${(await can(k)) ? '✅' : '➖'}</span> ${t(`gclassroom.allow.features.${key}`)}<span class="sr-only"> · ${t((await can(k)) ? 'gclassroom.allow.on' : 'gclassroom.allow.off')}</span></li>`)
  )}</ul>
    ${missing.length ? html`<p class="small muted">${t(missing.length === FEATURES.length ? 'gclassroom.allow.textNone' : 'gclassroom.allow.textSome')}</p>${allowForm(req, c)}` : ''}`;
  const connectPanel = html`<section class="panel" id="gc-connect" aria-labelledby="gc-c-h"><h2 id="gc-c-h">🔗 ${t('gclassroom.connect.heading')}</h2>${flash}${gerr}
    ${!staff ? html`<p class="small muted">${t('gclassroom.errors.staffOnly')}</p>`
      : !GC.canStore() ? html`<p class="notice warn">${t('gclassroom.errors.notSetUp')}</p>`
      : state === 'ok' ? html`<p>${t('gclassroom.connect.connectedAs', { email: ltr(conn.email) })}</p><p class="small muted">${t('gclassroom.connect.connectedHint')}</p>
          ${allowedList}
          <form class="gc-disconnect" data-api="/api/google-classroom/disconnect" data-reload data-confirm="${t('gclassroom.connect.disconnectConfirm')}"><button class="btn" type="submit">${t('gclassroom.connect.disconnect')}</button></form>`
      // This class's automatic grades go with this connection: say they're paused until it is connected again.
      : state === 'reconnect' && lk && lk.auto_grades && lk.auto_by === u.id ? html`<p class="notice warn">⏸️ ${t('gclassroom.auto.paused.reconnect')}</p>${connectForm(t('gclassroom.auto.reconnect'))}`
      : state === 'reconnect' ? html`<p class="notice warn">${t('gclassroom.errors.reconnect')}</p>${connectForm(t('gclassroom.connect.reconnect'))}`
      // One consent for everything (GOOGLE_CLASSROOM_SCOPES=full): the list says all Connect allows. With 'read', posting comes later.
      : html`<p class="muted">${t('gclassroom.connect.text')}</p><ul class="gc-what small">${(connectAsksAll() ? ['courses', 'roster', 'post', 'grades'] : ['courses', 'roster']).map(k => html`<li>${t(`gclassroom.connect.what.${k}`)}</li>`)}</ul>
          ${connectAsksAll() ? '' : html`<p class="small muted">${t('gclassroom.connect.later')}</p>`}${connectForm(t('gclassroom.connect.button'))}
          <p class="small muted">${t('gclassroom.connect.privacy')}</p>`}</section>`;

  // 2. The linked course.
  let coursePanel;
  if (state !== 'ok') {
    coursePanel = lk ? html`<section class="panel" id="gc-course"><h2>🎓 ${t('gclassroom.course.heading')}</h2><p>${t('gclassroom.course.linkedTo', { course: lk.course_name })}</p><p class="small muted">${t('gclassroom.course.connectFirst')}</p></section>` : '';
  } else if (lk) {
    coursePanel = html`<section class="panel" id="gc-course"><h2>🎓 ${t('gclassroom.course.heading')}</h2><p><b>${t('gclassroom.course.linkedTo', { course: lk.course_name })}</b></p>
      <form data-api="/api/classes/${c.id}/google-classroom/unlink" data-reload data-confirm="${t('gclassroom.course.unlinkConfirm', { course: lk.course_name })}"><button class="btn btn-sm" type="submit">${t('gclassroom.course.unlink')}</button></form></section>`;
  } else {
    // The five-minute cached list unless the teacher asks for a fresh one ("Refresh the list"); linking always checks a
    // fresh one. Every call to Google from here is rate limited per teacher.
    const fresh = req.query.fresh === '1';
    const r = (!fresh && GC.hasCourses(u)) || allow(`gc-courses:${u.id}`, 30, 3600e3) ? await GC.courses(u, { fresh }) : { ok: false, code: 'tooManyTries' };
    coursePanel = html`<section class="panel" id="gc-course"><h2>🎓 ${t('gclassroom.course.heading')}</h2><p class="small muted">${t('gclassroom.course.text', { class: c.name })}</p>
      ${!r.ok ? html`<p class="notice warn" role="alert">${errText(t, r.code)}</p>`
        : !r.courses.length ? html`<p class="small muted">${t('gclassroom.course.none')}</p>`
        : html`<form class="row gc-linkform" data-api="/api/classes/${c.id}/google-classroom/link" data-reload novalidate>
          <label class="sr-only" for="gc-course-pick">${t('gclassroom.course.pick')}</label>
          <select class="input grow" id="gc-course-pick" name="courseId" required><option value="">${t('gclassroom.course.pick')}</option>${r.courses.map(x => html`<option value="${x.id}">${x.name}${x.section ? ` · ${x.section}` : ''}</option>`)}</select>
          <button class="btn btn-primary" type="submit">${t('gclassroom.course.link')}</button><span class="err" id="gc-course-pick-err" aria-live="polite"></span></form>`}
      <p class="small"><a class="btn btn-sm" href="${pagePath(c.id)}?fresh=1#gc-course">🔄 ${t('gclassroom.course.refresh')}</a></p></section>`;
  }

  // 3. Roster, 4. automatic sync, 5. lessons, 6. the class stream: only once connected and linked.
  const ready = state === 'ok' && !!lk && staff;
  const domains = G.schoolDomains(s);
  const lastRoster = lk && lk.roster_at ? html`<p class="small muted" id="gc-roster-at">${t('gclassroom.roster.updated', { when: f.ago(lk.roster_at) })} · ${rosterText(t, JSON.parse(lk.roster_counts || '{}'))}</p>` : '';
  const waiting = lk ? await GC.pendingCount(c.id) : 0;
  const waitingLine = waiting ? html`<p class="small" id="gc-waiting">⏳ ${t('gclassroom.roster.waitingNow', { count: waiting })}</p>` : '';
  const gone = lk ? await GC.leavers(c.id) : [];
  const leaversBox = gone.length ? html`<div class="gc-leavers" id="gc-leavers"><h3 class="gc-sub">👋 ${t('gclassroom.leavers.heading')}</h3><p class="small muted">${t('gclassroom.leavers.text')}</p>
    <ul class="plain gc-leaver-list">${gone.map(x => {
      const name = x.roster_name || x.display_name || x.username;
      return html`<li class="gc-leaver"><span class="gc-leaver-name"><b dir="auto">${name}</b> <span class="small muted">${t('gclassroom.leavers.since', { when: f.ago(x.gone_at) })}</span></span>
        <span class="gc-leaver-acts"><form data-api="/api/classes/${c.id}/google-classroom/leavers" data-reload data-confirm="${t('gclassroom.leavers.removeConfirm', { name })}"><input type="hidden" name="userId" value="${x.user_id}"><input type="hidden" name="action" value="remove"><button class="btn btn-sm" type="submit">${t('gclassroom.leavers.remove')}<span class="sr-only"> · ${name}</span></button></form>
        <form data-api="/api/classes/${c.id}/google-classroom/leavers" data-reload><input type="hidden" name="userId" value="${x.user_id}"><input type="hidden" name="action" value="keep"><button class="btn btn-sm" type="submit">${t('gclassroom.leavers.keep')}<span class="sr-only"> · ${name}</span></button></form></span></li>`;
    })}</ul></div>` : '';
  const rosterPanel = ready ? html`<section class="panel" id="gc-roster"><h2>👩‍🎓 ${t('gclassroom.roster.heading')}</h2>
    <p class="small muted">${t('gclassroom.roster.text')}</p>
    ${domains.length ? '' : html`<p class="notice warn small">${(await S.canManageSchool(u, s.id)) ? tHtml(t, 'gclassroom.roster.noDomainsAdmin', { link: html`<a href="/school/${s.slug}?tab=settings#google">${t('google.invites.settingsLink')}</a>` }) : t('gclassroom.roster.noDomains')}</p>`}
    <form data-api="/api/classes/${c.id}/google-classroom/roster" data-reload><button class="btn btn-primary" type="submit">⬇️ ${t('gclassroom.roster.button')}</button></form>${lastRoster}${waitingLine}${leaversBox}</section>` : '';

  // Automatic sync: the roster switch (read scope only) and grades (needs posting allowed).
  const paused = lk ? await GC.autoPaused(lk) : '';
  const autoBy = lk && lk.auto_by && lk.auto_by !== u.id ? await auth.getUser(lk.auto_by) : null;
  const pausedNote = !paused ? ''
    : paused === 'reconnect' && lk.auto_by === u.id ? html`<div class="notice warn small gc-paused" role="status"><p>⏸️ ${t('gclassroom.auto.paused.reconnect')}</p>${connectForm(t('gclassroom.auto.reconnect'))}</div>`
    : paused === 'needsScope' && lk.auto_by === u.id ? html`<div class="notice warn small gc-paused" role="status"><p>⏸️ ${t('gclassroom.auto.paused.needsScope')}</p></div>`
    : paused === 'backoff' ? html`<p class="notice warn small gc-paused" role="status">⏸️ ${t('gclassroom.auto.paused.backoff', { when: f.ago(lk.auto_next_at) })}</p>`
    : html`<p class="notice warn small gc-paused" role="status">⏸️ ${t('gclassroom.auto.paused.other')}</p>`;
  const autoPanel = ready ? html`<section class="panel" id="gc-auto"><h2>🔁 ${t('gclassroom.auto.heading')}</h2>${pausedNote}
    <form class="gc-autoform" data-api="/api/classes/${c.id}/google-classroom/auto" data-reload novalidate>
      <label class="gc-check"><input type="checkbox" name="autoRoster" value="1" ${lk.auto_roster ? raw('checked') : ''}> <span><b>${t('gclassroom.auto.roster')}</b><span class="small muted gc-hint-line">${t('gclassroom.auto.rosterHint')}</span></span></label>
      ${(await can('coursework')) ? html`<label class="gc-check"><input type="checkbox" name="autoGrades" value="1" ${lk.auto_grades ? raw('checked') : ''}> <span><b>${t('gclassroom.auto.grades')}</b><span class="small muted gc-hint-line">${t('gclassroom.auto.gradesHint')}</span></span></label>
        <fieldset class="gc-modes gc-auto-modes"><legend class="small">${t('gclassroom.grades.as')}</legend>
          <label class="gc-mode"><input type="radio" name="mode" value="draft" ${lk.auto_grades !== 'assigned' ? raw('checked') : ''}> <span>${t('gclassroom.grades.draft')}</span></label>
          <label class="gc-mode"><input type="radio" name="mode" value="assigned" ${lk.auto_grades === 'assigned' ? raw('checked') : ''}> <span>${t('gclassroom.grades.assigned')}</span></label></fieldset>
        ${autoBy ? html`<p class="small muted">${t('gclassroom.auto.by', { name: `@${autoBy.username}` })}</p>` : ''}`
      : html`<input type="hidden" name="autoGrades" value="${lk.auto_grades ? '1' : ''}"><input type="hidden" name="mode" value="${lk.auto_grades || 'draft'}">`}
      <p class="err form-err" aria-live="polite"></p><button class="btn btn-primary" type="submit">${t('gclassroom.auto.save')}</button></form>
    ${(await can('coursework')) ? '' : html`<p class="small muted gc-auto-locked">🔒 ${t('gclassroom.auto.locked')}</p>`}</section>` : '';

  const posts = await GC.postsOfClass(c.id);
  const mats = await GC.postsOfClass(c.id, 'material');
  const lessons = (await L.classPlan(c.id)).flatMap(g => g.lessons);
  const lessonRow = async cl => {
    const p = posts.get(cl.id); const m = mats.get(cl.id);
    // Assigned to some students: not posted (it would reach the whole Classroom course); a post made before stays, and
    // its grades go only to the students on the list.
    const some = cl.picked > 0;
    const someNote = some ? html`<p class="small muted gc-some">👥 ${t(p ? 'gclassroom.post.somePosted' : 'gclassroom.post.someNot')}</p>` : '';
    const g = p && p.grades_at ? html`<span class="small muted">${t(p.grades_mode === 'assigned' ? 'gclassroom.grades.lastAssigned' : 'gclassroom.grades.lastDraft', { when: f.ago(p.grades_at) })} · ${gradesText(t, JSON.parse(p.grades_counts || '{}'))}</span>` : '';
    // What this lesson's grade in Classroom is (step 2c): the % right, the completion grade, or nothing (not graded).
    const basis = await GC.gradeBasis(cl.id);
    const sends = html`<p class="small gc-sends" data-basis="${basis}">${t(`gclassroom.grades.sends.${basis}`)}</p>`;
    const assignment = !(await can('coursework')) ? '' : p ? html`<div class="gc-lesson-acts">${p.link ? html`<a class="btn btn-sm" href="${p.link}" target="_blank" rel="noopener noreferrer">↗ ${t('gclassroom.post.open')}</a>` : ''}
          ${sends}${basis === 'none' ? '' : html`<form class="gc-gradeform" data-api="/api/class-lessons/${cl.id}/google-classroom/grades" data-reload novalidate>
            <fieldset class="gc-modes"><legend class="small">${t('gclassroom.grades.as')}</legend>
              <label class="gc-mode"><input type="radio" name="mode" value="draft" checked> <span>${t('gclassroom.grades.draft')}</span></label>
              <label class="gc-mode"><input type="radio" name="mode" value="assigned"> <span>${t('gclassroom.grades.assigned')}</span></label></fieldset>
            <button class="btn btn-sm btn-primary" type="submit">📤 ${t(basis === 'score' ? 'gclassroom.grades.buttonScore' : 'gclassroom.grades.button')}</button></form>`}${g}</div>`
      : some ? '' : html`<form data-api="/api/class-lessons/${cl.id}/google-classroom/post" data-reload><button class="btn btn-sm" type="submit">📌 ${t('gclassroom.post.button')}</button></form>`;
    const material = !(await can('materials')) ? '' : m ? html`<span class="gc-mat-done"><span class="chip-s good">📎 ${t('gclassroom.material.shared')}</span>${m.link ? html` <a class="btn btn-sm" href="${m.link}" target="_blank" rel="noopener noreferrer">↗ ${t('gclassroom.material.open')}</a>` : ''}</span>`
      : some ? '' : html`<form data-api="/api/class-lessons/${cl.id}/google-classroom/material" data-reload><button class="btn btn-sm" type="submit">📎 ${t('gclassroom.material.button')}</button></form>`;
    return html`<li class="gc-lesson" id="gc-l-${cl.id}"><div class="gc-lesson-head"><b dir="auto">${cl.title}</b>
      <span class="small muted">${cl.due_at ? t('gclassroom.post.due', { date: f.day(cl.due_at) }) : t('gclassroom.post.noDue')}</span>
      ${p && (await can('coursework')) ? html`<span class="chip-s good">✅ ${t('gclassroom.post.posted')}</span>` : ''}</div>
      <div class="gc-lesson-side">${assignment}${material}${someNote}</div></li>`;
  };
  const topicForm = ready && (await can('topics')) ? html`<form class="row gc-topicform" data-api="/api/classes/${c.id}/google-classroom/topic" data-reload novalidate>
      <label class="gc-topic-label" for="gc-topic"><span class="small">${t('gclassroom.topic.label')}</span>
        <input class="input" id="gc-topic" name="name" maxlength="${GC.TOPIC_MAX}" value="${lk.topic_name}" placeholder="${t('gclassroom.topic.default')}" dir="auto"></label>
      <button class="btn btn-sm" type="submit">${t('gclassroom.topic.save')}</button><span class="err" id="gc-topic-err" aria-live="polite"></span>
      <p class="small muted gc-topic-hint">${t('gclassroom.topic.hint')}</p></form>` : '';
  const anyPost = (await can('coursework')) || (await can('materials'));
  const lessonsPanel = ready ? html`<section class="panel" id="gc-lessons"><h2>📚 ${t('gclassroom.post.heading')}</h2>
    ${anyPost ? html`<p class="small muted">${t('gclassroom.post.text')}</p>${(await can('materials')) ? html`<p class="small muted">${t('gclassroom.material.text')}</p>` : ''}${(await can('coursework')) ? html`<p class="small muted">${t('gclassroom.grades.text')}</p>` : ''}${topicForm}
      ${lessons.length ? html`<ul class="plain gc-lessons">${await Promise.all(lessons.map(lessonRow))}</ul>` : html`<p class="small muted">${t('gclassroom.post.noLessons')}</p>`}`
      : lockedNote(req, c, 'gclassroom.post.locked')}</section>` : '';

  // The class stream: three templates, each its own form. Oomba Academy adds only the fixed words shown.
  const live = LS.liveOn() ? LS.openForClass(c.id) : null;
  const openLessons = lessons.filter(cl => L.isOpen(cl) && !cl.picked);   // never one assigned to some students
  const noteField = (id, max, { required = false } = {}) => html`<label class="gc-note-label" for="${id}"><span class="small">${t(required ? 'gclassroom.announce.message' : 'gclassroom.announce.note')}</span>
    <textarea class="input gc-note" id="${id}" name="note" rows="3" maxlength="${max}" dir="auto" ${required ? raw('required') : ''}></textarea></label><span class="err" id="${id}-err" aria-live="polite"></span>`;
  const liveFixed = live ? await GC.announceFixed(t, c, { template: 'live', code: live.code }, origin(req)) : null;
  const announcePanel = !ready ? '' : html`<section class="panel" id="gc-announce"><h2>📣 ${t('gclassroom.announce.heading')}</h2>
    ${!(await can('announce')) ? lockedNote(req, c, 'gclassroom.announce.locked') : html`<p class="small muted">${t('gclassroom.announce.text', { max: GC.ANNOUNCE_MAX })}</p>
      <details class="gc-tpl" ${req.query.live === '1' ? raw('open') : ''}><summary>🎮 ${t('gclassroom.announce.live')}</summary>
        ${live ? html`<form data-api="/api/classes/${c.id}/google-classroom/announce" data-reload novalidate><input type="hidden" name="template" value="live">
          <p class="small">${t('gclassroom.announce.adds')}</p><p class="gc-fixed" dir="auto">${liveFixed.fixed}</p>
          ${noteField('gc-note-live', GC.ANNOUNCE_MAX - liveFixed.fixed.length - 2)}<p class="err form-err" aria-live="polite"></p>
          <button class="btn btn-primary" type="submit">📣 ${t('gclassroom.announce.send')}</button></form>`
          : html`<p class="small muted">${t('gclassroom.announce.noLive')}</p>${LS.liveOn() ? html`<a class="btn btn-sm" href="/live?class=${c.id}">🎮 ${t('gclassroom.announce.hostLive')}</a>` : ''}`}</details>
      <details class="gc-tpl"><summary>📚 ${t('gclassroom.announce.lesson')}</summary>
        ${openLessons.length ? html`<form data-api="/api/classes/${c.id}/google-classroom/announce" data-reload novalidate><input type="hidden" name="template" value="lesson">
          <label class="gc-note-label" for="gc-ann-cl"><span class="small">${t('gclassroom.announce.pickLesson')}</span>
            <select class="input" id="gc-ann-cl" name="clId" required>${openLessons.map(cl => html`<option value="${cl.id}">${cl.title}</option>`)}</select></label><span class="err" id="gc-ann-cl-err" aria-live="polite"></span>
          <p class="small">${t('gclassroom.announce.adds')}</p><p class="gc-fixed" dir="auto">${t('gclassroom.announce.fixed.lesson', { title: t('gclassroom.announce.lessonTitle'), url: `${origin(req)}/class/${c.id}/lessons/…` })}</p>
          ${noteField('gc-note-lesson', GC.ANNOUNCE_MAX - 220)}<p class="err form-err" aria-live="polite"></p>
          <button class="btn btn-primary" type="submit">📣 ${t('gclassroom.announce.send')}</button></form>`
          : html`<p class="small muted">${t('gclassroom.announce.noLessons')}</p>`}</details>
      <details class="gc-tpl"><summary>✏️ ${t('gclassroom.announce.free')}</summary>
        <form data-api="/api/classes/${c.id}/google-classroom/announce" data-reload novalidate><input type="hidden" name="template" value="free">
          ${noteField('gc-note-free', GC.ANNOUNCE_MAX, { required: true })}<p class="err form-err" aria-live="polite"></p>
          <button class="btn btn-primary" type="submit">📣 ${t('gclassroom.announce.send')}</button></form></details>
      <p class="small muted gc-ann-rule">🛡️ ${t('gclassroom.announce.rule')}</p>`}</section>`;

  const syncs = await GC.recentSyncs(c.id);
  const logPanel = syncs.length ? html`<section class="panel" id="gc-log"><h2>🧾 ${t('gclassroom.log.heading')}</h2><ul class="plain gc-log">${syncs.map(x => syncLine(req, x))}</ul></section>` : '';

  await page(req, res, { title: `${t('gclassroom.title')} · ${c.name}`, active: 'classes', head: CSS, ...(await classBack(req, c)), scripts: ['/js/schools.js'],
    body: html`${await classHeader(req, c, null)}<div class="gc-page"><h2 class="gc-title">🎓 ${t('gclassroom.title')}</h2>${connectPanel}${coursePanel}${rosterPanel}${autoPanel}${lessonsPanel}${announcePanel}${logPanel}</div>` });
});

// ================================================================ pieces for other pages
/** Lessons tab: a button to the class's Google Classroom page (school staff only). */
export async function gcLessonsButton(req, c) {
  if (!GC.enabled() || !(await GC.mayConnect(req.user))) return '';
  const lk = await GC.linkOf(c.id);
  return html`<a class="btn" href="${pagePath(c.id)}">🎓 ${req.t('gclassroom.title')}${lk ? html` <span class="chip-s good">✓</span>` : ''}</a>`;
}
/** Students tab: "Import from Google Classroom" (school staff only). */
// The class header's Connections menu (views/integrations.js): Google Classroom's row. Shown to school staff while
// Classroom is on: Connect (one tap, back to this class), Connect again when the key stopped working, or the account,
// the linked course, Settings (the class's Classroom page) and Disconnect.
registerIntegration({
  id: 'gclassroom', icon: '🎓',
  available: async req => GC.enabled() && (await GC.mayConnect(req.user)),
  async status(req, c) {
    const t = req.t, u = req.user;
    const base = { name: t('gclassroom.chip.name'), short: t('gclassroom.chip.short') };
    if (!GC.canStore()) return { ...base, state: 'off', body: html`<p class="small muted">${t('gclassroom.errors.notSetUp')}</p>` };
    const state = await GC.connectionState(u.id);
    const connectBtn = label => html`<form data-api="/api/google-classroom/connect" novalidate><input type="hidden" name="back" value="${c.id}"><p class="err form-err" aria-live="polite"></p>
      <button class="btn btn-sm btn-primary" type="submit">${label}</button></form>`;
    if (state === 'none') return { ...base, state: 'off', body: html`<p class="small muted">${t('gclassroom.chip.what')}</p>${connectBtn(t('integrations.connect'))}` };
    if (state === 'reconnect') return { ...base, state: 'warn', body: html`<p class="small muted">${t('gclassroom.errors.reconnect')}</p>${connectBtn(t('integrations.reconnect'))}` };
    const conn = await GC.connectionOf(u.id); const lk = await GC.linkOf(c.id);
    return { ...base, state: 'on', body: html`<p class="small">${t('gclassroom.connect.connectedAs', { email: ltr(conn.email) })}</p>
      <p class="small muted">${lk ? t('gclassroom.course.linkedTo', { course: lk.course_name }) : t('gclassroom.chip.notLinked')}</p>
      <div class="cx-acts"><a class="btn btn-sm" href="${pagePath(c.id)}">${t(lk ? 'gclassroom.chip.manage' : 'gclassroom.chip.link')}</a>
      <form data-api="/api/google-classroom/disconnect" data-reload data-confirm="${t('gclassroom.connect.disconnectConfirm')}"><button class="btn btn-sm" type="submit">${t('gclassroom.connect.disconnect')}</button></form></div>` };
  },
});
export async function gcRosterHint(req, c) {
  if (!GC.enabled() || !(await GC.mayConnect(req.user))) return '';
  // A row of its own with the link as a button (the Students tab puts it at the foot of the Google panel).
  return html`<p class="gc-hint">${ico('🎓', { size: 20 })} ${tHtml(req.t, 'gclassroom.roster.hint', { link: html`<a class="btn btn-sm" href="${pagePath(c.id)}#gc-roster">${req.t('gclassroom.roster.hintLink')}</a>` })}</p>`;
}
/** May this teacher post this class's lessons to its linked Classroom class now (connected, allowed to post, linked)? */
export const gcCanPost = async (req, c) => !!(GC.enabled() && req.user && (await GC.mayConnect(req.user)) && (await GC.linkOf(c.id)) && (await GC.connectionState(req.user.id)) === 'ok' && (await GC.can(req.user.id, 'coursework')));
/** The assign form: "Also post to Google Classroom", when this teacher is connected, allowed to post, and the class linked. */
export async function gcAssignField(req, c) {
  if (!(await gcCanPost(req, c))) return '';
  // Unticked: a post reaches real students in Classroom and can't be taken back from here, so the teacher asks for it.
  return html`<label class="field gc-also wide"><span class="gc-check"><input type="checkbox" name="gcPost" value="1"> <span>🎓 ${req.t('gclassroom.post.also')}</span></span></label>`;
}
/** After an assign from that form: post it too. -> a line for the toast ('' when not asked). */
export async function gcAfterAssign(req, classLesson) {
  const v = b(req).gcPost;
  if (!GC.enabled() || !(v === '1' || v === true || v === 'on') || !classLesson || !(await GC.mayConnect(req.user))) return '';
  const c = await S.getClass(classLesson.class_id);
  if (!c || !(await S.canManageClass(req.user, c)) || !(await GC.linkOf(c.id))) return '';
  if (!allow(`gc-sync:${req.user.id}`, GC.SYNCS_PER_HOUR, 3600e3)) return errText(req.t, 'tooManyTries');
  const r = await GC.postLesson(req.user, classLesson, postOpts(req));
  return r.ok ? postText(req, r) : `${req.t('gclassroom.post.failed')} ${errText(req.t, r.code)}`;
}
/** The live host screen (routes/live.js): "Announce in Classroom" for a class game, when the host can post to that
 *  class's linked Classroom stream. -> the link to the class page's announcement, or '' */
export async function gcLiveAnnounce(req, s) {
  if (!GC.enabled() || !s || s.audience !== 'class' || !s.classId || !req.user || s.host.userId !== req.user.id || !(await GC.mayConnect(req.user))) return '';
  const c = await S.getClass(s.classId);
  if (!c || !(await S.canManageClass(req.user, c)) || !(await GC.linkOf(c.id)) || (await GC.connectionState(req.user.id)) !== 'ok' || !(await GC.can(req.user.id, 'announce'))) return '';
  return `${pagePath(c.id)}?live=1#gc-announce`;
}
