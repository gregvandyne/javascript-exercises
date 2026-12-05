// A first live game in under three minutes (docs/decisions.md "A first live game in under 3 minutes").
//
//   GET  /teachers/host            "Host a live game now": signed out (or a guest) -> a three-field teacher sign-up
//                                  (name, username, password, and the "teacher, 18 or older" box); a host -> /live/quick;
//                                  a child's account -> "ask your teacher for the code" (kids never host).
//   POST /api/teachers/host-signup the sign-up: a staff account in a school of one (as /trial makes, with no checkout,
//                                  no email and no plan), signed in, on to /live/quick. The same address limits as
//                                  every other sign-up.
//   GET  /live/quick               goes on to /live (no "Quick game" chooser: live games start in a class's Hub,
//                                  docs/decisions.md "Live games start in the Hub"); ?class=<id> is kept.
//   POST /api/live/quick           opens the room ({ mode, subject, level, classId?, last? }); last=1 is the class
//                                  card's one tap: the last pick again (or the standard one).
// The room is an ordinary live room (services/classlive-sessions.js): without a class it is an open room, where every
// player is a guest with a generated name; with a class, only that class's signed-in students join and they see "Your
// teacher started a live game" on their class page (routes/schools.js classLiveBanner). Nothing here sends anything to
// an AI. Everything answers 404 while LIVE_CLASSROOM=0.
import { Router } from 'express';
import { html, raw } from '../views/html.js';
import { page, signedOut, VERSION } from '../views/layout.js';
import * as auth from '../auth.js';
import { audit } from '../db.js';
import { tHtml } from '../i18n/index.js';
import * as S from '../services/schools.js';
import * as LS from '../services/classlive-sessions.js';
import * as A from '../services/classlive-access.js';
import * as funnel from '../services/funnel.js';
import { cleanText } from '../services/textfilter.js';
import { rateLimit, ipOf, SIGNUP, sharedAllow, sharedCount } from '../services/ratelimit.js';
import { ico } from '../views/icon.js';
import { quickPlan, openQuick } from '../services/quick-live.js';
import { signupAllowed, guardFields } from '../services/signup-guard.js';
import { isUniqueViolation } from '../db/errors.js';

// The pick and the room-opening code live in services/quick-live.js (Oomba's hostLive action opens the same room).
export { QUICK_COUNT, levelForGrade, quickPick, quickPlan, openQuick, pickLine } from '../services/quick-live.js';

export const router = Router();
export const HOST_URL = '/teachers/host';
export const QUICK_URL = '/live/quick';
const on = (req, res, next) => (LS.liveOn() ? next() : next('router'));
const HEAD = `<link rel="stylesheet" href="/css/quick-live.css?v=${VERSION}">`;
const el = (t, tag, key, vars = {}, attrs = '') => raw(`<${tag}${attrs}${t.own(key) ? '' : ' lang="en" dir="ltr"'}>${tHtml(t, key, vars)}</${tag}>`);
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const classFor = async (u, id) => { const c = id ? await S.getClass(String(id)) : null; return c && !c.archived_at && (await S.teaches(u, c.id)) ? c : null; };

// ---------------------------------------------------------------- /teachers/host: the way in
router.get(HOST_URL, on, async (req, res) => {
  const t = req.t, u = req.user;
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  if (await A.canHost(u)) return res.redirect(302, QUICK_URL);
  const show = async body => await page(req, res, { title: t('quickLive.host.title'), description: t('quickLive.host.lead'), head: HEAD, body: html`<div class="ql">${body}</div>`, seo: { index: false, path: HOST_URL, image: '/og/teachers-host.jpg', imageAlt: t('quickLive.host.title') } });
  // A child's account (or a school student): kids never host. They join with the code.
  if (!signedOut(u)) {
    return await show(html`<section class="panel" role="status"><h1>${ico('📡', { size: 36 })} ${el(t, 'span', 'quickLive.kid.h')}</h1>${el(t, 'p', 'quickLive.kid.p')}
      <p class="ql-last"><a class="btn btn-primary btn-big" href="/join">${t('quickLive.join')}</a></p></section>`);
  }
  if (req.method === 'GET') await funnel.bump('quick.view');
  const errs = id => raw(`<span class="err" id="${id}-err" aria-live="polite"></span>`);
  await show(html`<h1>${ico('📡', { size: 36 })} ${el(t, 'span', 'quickLive.host.h')}</h1>${el(t, 'p', 'quickLive.host.lead', {}, ' class="lead"')}
  <ol class="ql-steps">${[1, 2, 3].map(n => el(t, 'li', `quickLive.host.step${n}`))}</ol>
  <section class="panel" aria-labelledby="ql-su-h"><h2 id="ql-su-h">${el(t, 'span', 'quickLive.signup.h')}</h2>
    <form data-api="/api/teachers/host-signup" id="ql-signup" novalidate>${guardFields()}
      <input type="hidden" name="tz" data-browser-tz>
      <div class="field">${el(t, 'label', 'plans.trial.signup.name', {}, ' for="ql-name"')}<input class="input" id="ql-name" name="name" required maxlength="60" autocomplete="name" aria-describedby="ql-name-hint">
        ${el(t, 'span', 'plans.trial.signup.nameHint', {}, ' class="hint" id="ql-name-hint"')}${errs('ql-name')}</div>
      <div class="field">${el(t, 'label', 'plans.trial.signup.username', {}, ' for="ql-username"')}<input class="input" id="ql-username" name="username" required minlength="3" maxlength="16" autocomplete="username" autocapitalize="off" spellcheck="false" dir="ltr" aria-describedby="ql-username-hint">
        ${el(t, 'span', 'plans.trial.signup.usernameHint', {}, ' class="hint" id="ql-username-hint"')}${errs('ql-username')}</div>
      <div class="field">${el(t, 'label', 'plans.trial.signup.password', {}, ' for="ql-password"')}<input class="input" id="ql-password" name="password" type="password" required minlength="${auth.STAFF_PASSWORD_MIN}" maxlength="72" autocomplete="new-password" dir="ltr" aria-describedby="ql-password-hint">
        ${el(t, 'span', 'plans.trial.signup.passwordHint', { min: auth.STAFF_PASSWORD_MIN }, ' class="hint" id="ql-password-hint"')}${errs('ql-password')}</div>
      <div class="field"><label class="checkline"><input type="checkbox" id="ql-adult" name="adult" value="1" required> ${el(t, 'span', 'plans.trial.signup.adult')}</label>${errs('ql-adult')}</div>
      <p class="err form-err" aria-live="polite"></p>
      <button class="btn btn-primary btn-big" type="submit">${t('quickLive.signup.submit')}</button>
      ${el(t, 'p', 'quickLive.signup.privacy', { privacy: '/privacy?for=grownups' }, ' class="small muted ql-last"')}
    </form></section>
  <p class="ql-alt">${el(t, 'span', 'quickLive.signup.have', { login: `/login?next=${encodeURIComponent(QUICK_URL)}` })}</p>
  <p class="ql-alt">${el(t, 'span', 'quickLive.signup.student')} <a href="/join">${t('quickLive.join')}</a></p>`);
});

/** The short teacher sign-up: { name, username, password, adult, tz? }. The account is an ordinary account that is the
 *  admin (and only member) of a school of its own, exactly what /trial makes, so it is staff: it can host, make classes
 *  and login cards, and it has no friends and no chat (services/schools.js noFriendsAccount). */
router.post('/api/teachers/host-signup', on, rateLimit('host-signup', 30, 3600e3), async (req, res) => {
  const t = req.t, b = req.body || {}, ip = ipOf(req);
  if (!signedOut(req.user)) return res.status(409).json({ error: t('plans.trial.errors.signedIn'), redirect: HOST_URL });
  if (!(await sharedAllow(`signup-try:${ip}`, SIGNUP.triesPerHour, 3600e3))) return res.status(429).json({ error: t('errors.api.slowDown') });
  if ((await sharedCount(`signup:${ip}`)) >= SIGNUP.perHour) return res.status(429).json({ error: t('auth.api.tooManySignups') });
  if (!signupAllowed(req, res, 'host')) return;
  const errors = {};
  const name = clip(b.name, 60);
  // The name is what a class sees as its teacher: the same word and contact rules as anything else a child may read.
  if (name.length < 2 || !cleanText(name, 60, t).ok) errors.name = t('plans.trial.errors.name');
  const n = auth.cleanName(b.username, t);
  if (!n.ok) errors.username = n.error;
  else if ((await auth.getUserByName(n.value)) || (await auth.isRetiredName(n.value))) errors.username = t('auth.api.nameTaken');
  const pw = String(b.password ?? '');
  const pe = auth.checkStaffPassword(pw, n.ok ? n.value : '', t, t('plans.trial.errors.password', { min: auth.STAFF_PASSWORD_MIN }));
  if (pe) errors.password = pe;
  if (!(b.adult === '1' || b.adult === true || b.adult === 'on')) errors.adult = t('plans.trial.errors.adult');
  const fields = ['name', 'username', 'password', 'adult'].filter(k => errors[k]);
  if (fields.length) return res.status(400).json({ error: errors[fields[0]], field: fields[0], errors });
  let u;
  try { u = await auth.createUser({ username: n.value, password: pw, displayName: name }); }
  catch (e) { if (isUniqueViolation(e)) return res.status(400).json({ error: t('auth.api.nameTaken'), field: 'username' }); throw e; }
  const s = await S.createSchool(u, { name: clip(t('quickLive.signup.schoolName', { name }), 80) });
  if (!s.ok) return res.status(400).json({ error: t('plans.trial.errors.name'), field: 'name' });
  await S.addMember(u, s.school.id, u.id, 'admin', { rosterName: name });
  const tz = typeof b.tz === 'string' ? b.tz.trim().slice(0, 64) : '';
  if (S.isZone(tz)) await S.updateSchool(u, s.school.id, { settings: { timeZone: tz } });
  await audit(u.id, 'user.signup', u.id, { via: 'quick-live' });
  await funnel.bump('quick.signup');
  await auth.startSession(res, u.id, req.headers['user-agent'], { method: 'signup', teacherWay: true });
  await sharedAllow(`signup:${ip}`, SIGNUP.perHour, 3600e3);
  res.json({ ok: true, redirect: QUICK_URL });
});

// ---------------------------------------------------------------- /live/quick: the chooser
const hostOnly = async (req, res, next) => {
  if (await A.canHost(req.user)) return next();
  if (req.originalUrl.startsWith('/api/')) return res.status(404).json({ error: req.t('errors.api.notFound') });
  // Signed out: the short sign-up; a child's account: the join page (as /live does).
  return res.redirect(302, signedOut(req.user) ? HOST_URL : '/join');
};
// No "Quick game" any more (docs/decisions.md "Live games start in the Hub"): every live game starts in a class's Hub.
// /live/quick (and /teachers/host for a host, the sign-up after it) goes on to /live, which takes the teacher to their
// class's Hub with the live layer open, asks "Which class?", or says "Make a class" first. The class is kept.
router.get(QUICK_URL, on, hostOnly, async (req, res) => {
  const c = await classFor(req.user, req.query.class);
  res.set('Cache-Control', 'no-store');
  res.redirect(302, c ? `/live?class=${encodeURIComponent(c.id)}` : '/live');
});

router.post('/api/live/quick', on, hostOnly, rateLimit('lv-new', 30, 3600e3), async (req, res) => {
  const t = req.t, u = req.user, b = req.body || {};
  const c = await classFor(u, b.classId);
  if (b.classId && !c) return res.status(404).json({ error: t('errors.api.notFound') });
  const r = await openQuick(u, c, await quickPlan(u, c, b), req.locale);
  if (!r.ok) {
    // A room is open already: back to it (a room with players in it is never ended by a tap somewhere else).
    if (r.code === 'hasOpen') { const old = LS.get(r.sid); return res.json({ ok: true, sid: r.sid, redirect: `/live/host/${r.sid}`, toast: t('quickLive.quick.hasOpen', { title: old ? old.title : '' }), already: true }); }
    const status = { off: 404, notHost: 404, notFound: 404, busy: 503 }[r.code] || 400;
    return res.status(status).json({ error: t(`live.api.${r.code}`), code: r.code });
  }
  await funnel.bump('quick.room');
  res.json({ ok: true, sid: r.session.id, redirect: `/live/host/${r.session.id}` });
});
