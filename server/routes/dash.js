// Classroom dashboards, stage 1 (services/dash.js; docs/decisions.md "Classroom dashboards, stage 1").
//   GET  /class/:id/dashboard                 the class's teacher: the projector screen; a student: their own screen
//   GET  /dashboard                           a student's way in: their one class's screen, or a list to pick from
//   GET  /class/:id/dashboard/link/:lid       a student (or teacher) opens an approved link: only while it is approved
//   GET  /dash/pictures/:pid                  a picture: its owner and the class's teachers (and students: a pinned Picture)
//   GET  /api/dash/:id/live                   what a screen checks every few seconds (Eyes up, pushes, pinned widgets)
//   GET  /api/dash/:id/pins                   the pinned widgets as students get them
//   POST /api/dash/:id/me                     a student saves their screen
//   POST /api/dash/:id/layouts[/:lid[/use|/delete]]   a teacher's layouts
//   POST /api/dash/:id/templates/:tid         a teacher adds a ready-made layout (docs/decisions.md "Ready-made layouts")
//   GET  /api/dash/:id/push-options           POST /api/dash/:id/pushes, /pushes/:pid/end    the teacher sends
//   POST /api/dash/:id/pushes/:pid/hide       a student hides a push from their banner (or brings it back)
//   POST /api/dash/:id/links, /links/:lid/remove           approved links ({ qr: true }: the QR widget's typed website)
//   POST /api/dash/:id/eyes                   Eyes up on or off
//   POST /api/dash/:id/pictures, GET /api/dash/:id/pictures, POST /api/dash/:id/pictures/:pid/remove
// Class Board parity (docs/decisions.md "Class Board: PDF, link tile and stickers"):
//   POST /api/dash/:id/pdfs                   the class's teacher uploads a PDF for a PDF widget (size cap, PDF only)
//   GET  /dash/pdfs/:pid                      that PDF: its owner only, while still the class's teacher
// The link tile and the stickers add no address (stickers come from /img/stickers/, the library's served copy).
// Stage 2 (docs/decisions.md "Classroom dashboards, stage 2"): everyday widgets. Their changing state (timers, help
// queue, checks, weather) rides on /live; these only act or fetch once.
//   POST /api/dash/:id/timers/:wid            a teacher starts, pauses, resets or sets a timer (server time)
//   GET|POST /api/dash/:id/picker             the random student picker (teacher only)
//   POST /api/dash/:id/help                   a student: I need help / I'm done / cancel (fixed buttons)
//   POST /api/dash/:id/help/queue             the teacher: next, remove one, clear
//   POST /api/dash/:id/checks, /checks/:cid/end|save, GET /checks/:cid/names, GET /checks/saved   quick checks (teacher)
//   POST /api/dash/:id/checks/:cid/answer     a student taps an answer
// "Build it" (docs/decisions.md "Classroom dashboards: Build it"): a set is sent with POST /pushes (kind 'build');
//   GET  /api/dash/:id/builds/:pid            the teacher: every student's progress; a student: their own only
//   POST /api/dash/:id/builds/:pid/check      a student checks what they built for one target
//   GET  /api/dash/:id/places?q=              the teacher looks up a city for the weather (server side)
//   GET  /api/dash/:id/qr?kind=&ref=          a QR code for an allowed target (teacher)
//   GET  /api/dash/:id/tiles?refs=            Oomba tiles the reader can open
// Stage 3 (docs/decisions.md "Classroom dashboards, stage 3"): teaching tools, the whiteboard and the Picture widget add
// no new address. A tool is sent with POST /pushes (kind 'tool': the teacher's widget id and its state, rebuilt from the
// tool's spec); a Picture widget's picture is uploaded with POST /pictures?use=show (the class's teacher only) and
// fetched from /dash/pictures/:pid by the class's students while it is pinned on their screens. Whiteboard drawings
// never leave the browser.
// Stage 4 (docs/decisions.md "Classroom dashboards, stage 4"): teaching tools part 2 add no new address either. "Make a
// question from it" sends an ordinary quick check (POST /checks); "Practice it" links come with the page (official games
// every student of the class can open).
// Stage 5 (docs/decisions.md "Classroom dashboards, stage 5"):
//   POST /api/dash/:id/pass                   a student: ask for a pass (a fixed place), cancel, I'm back, dismiss
//   POST /api/dash/:id/pass/teacher           the teacher: approve, decline, back, clear
//   POST /api/dash/:id/points                 the teacher: one point (positive reasons only) to a student or the whole
//                                             class, undo one, reset, and the class's Google Classroom switch (gc);
//                                             action goal: the class goal ({ goal: set | reached | clear, name, target })
//   POST /api/dash/:id/mood                   a student taps a face (their own, today)
//   GET  /api/dash/:id/mood/names             the teacher: who chose which face (their own class)
//   GET  /api/dash/:id/site/:wid              the teacher: may this site window's address be shown in a frame?
//   GET  /class/:id/dashboard/frame/:wid      the teacher: the wrapper page a site window is framed through
// The teacher's dashboard page gets frames from the two video hosts and camera/microphone for itself (dash-media.js);
// a student's page keeps the site's headers exactly.
// Every route asks D.roleOf / D.isTeacher: only the class's own teacher changes the class screen, sends, approves links
// or starts Eyes up; only the class's students and teachers read it. Everyone else gets 404. CSRF is the site's
// same-origin check (auth.csrfCheck); every write has a rate limit.
import { Router } from 'express';
import express from 'express';
import * as blob from '../services/blobstore.js';
import { html, raw, jsonData } from '../views/html.js';
import { ico } from '../views/icon.js';
import { page, notFound, VERSION } from '../views/layout.js';
import { wordmark } from '../views/brand.js';
import { avatar } from '../views/components.js';
import { requireUser } from '../auth.js';
import { rateLimit } from '../services/ratelimit.js';
import * as S from '../services/schools.js';
import * as D from '../services/dash.js';
import * as DC from '../services/dash-calendar.js';
import { qrSvg, fits, MAX_DASH_VERSION } from '../services/qr.js';
import { origin } from '../seo.js';
import { dashCsp, DASH_TEACHER_POLICY, siteFrame, siteFrameCsp, SITE_SANDBOX } from '../services/dash-media.js';
import { markView } from './homeroom-views.js';

import { filterAsync } from '../db/each.js';

export const router = Router();
const CSS = raw(`<link rel="stylesheet" href="/css/dash.css?v=${VERSION}">`);
const no = async (req, res) => (req.path.startsWith('/api/') ? res.status(404).json({ error: req.t('dash.errors.notFound') }) : await notFound(req, res, req.t('dash.errors.notFound')));
const fail = (req, res, code, status = 400) => res.status(status).json({ error: req.t(`dash.errors.${code}`) });
const send = (req, res, r, extra = {}) => (r.error ? fail(req, res, r.error, r.error === 'notFound' ? 404 : 400) : res.json({ ok: true, ...r, ...extra }));
/** The class and the reader's role in it, or a 404. teacher: only the class's own teacher may go on. */
async function load(req, res, { teacher = false, student = false } = {}) {
  const c = await S.getClass(req.params.id);
  const role = c ? await D.roleOf(req.user, c) : null;
  if (!role || (teacher && role !== 'teacher') || (student && role !== 'student')) { await no(req, res); return null; }
  return { c, role };
}
const body = req => (req.body && typeof req.body === 'object' ? req.body : {});

// ---------------------------------------------------------------- pages
/** The background picker (edit mode): colours, Oomba art, a picture. */
function bgBar(t) {
  const sw = (kind, id) => html`<button class="dash-sw dash-bg-${kind}-${id}" type="button" data-bg-kind="${kind}" data-bg-id="${id}" aria-pressed="false"><span class="sr-only">${t(`dash.bg.${id}`)}</span></button>`;
  return html`<section class="dash-bgbar" aria-labelledby="dash-bg-h"><h2 class="dash-h3" id="dash-bg-h">${t('dash.bg.heading')}</h2>
    <div class="dash-sws" role="group" aria-label="${t('dash.bg.colors')}">${D.BG_COLORS.map(id => sw('color', id))}</div>
    <div class="dash-sws" role="group" aria-label="${t('dash.bg.art')}">${D.BG_ART.map(id => sw('art', id))}</div>
    <button class="btn btn-sm" type="button" data-bg-upload>${ico('🖼️', { size: 18 })} ${t('dash.bg.upload')}</button>
    <input type="file" accept="image/*" id="dash-bg-file" hidden>
    <p class="small muted dash-bgnote">${t('dash.bg.note')}</p></section>`;
}
/** The widget library (edit mode). Filled from the registry by public/js/dash.js. */
const library = t => html`<aside class="dash-lib" id="dash-lib" aria-labelledby="dash-lib-h" hidden>
  <h2 id="dash-lib-h">${t('dash.lib.heading')}</h2>
  <label class="dash-lab" for="dash-lib-q">${t('dash.lib.search')}</label>
  <input class="input" id="dash-lib-q" type="search" autocomplete="off" placeholder="${t('dash.lib.searchHint')}">
  <div class="chips dash-groups" id="dash-lib-groups" role="group" aria-label="${t('dash.lib.groups')}"></div>
  <ul class="plain dash-lib-list" id="dash-lib-list"></ul>
</aside>`;
/** The selected widget's settings (edit mode). */
const side = t => html`<aside class="dash-side" id="dash-side" aria-labelledby="dash-side-h" hidden><h2 id="dash-side-h">${t('dash.side.none')}</h2><div id="dash-side-body"></div></aside>`;

/** The edit bar's title, "Editing: <name>", with the name a field the teacher types a new name into (Enter or leaving
 *  it saves, Escape puts it back: public/js/dash.js). The words around the name come from the one translated string,
 *  so each language keeps its own order and punctuation. */
function editTitle(t, name) {
  const MARK = '\u0001', [pre, post = ''] = t('dash.top.editing', { name: MARK }).split(MARK);
  return html`<h1 class="dash-class dash-edittitle" id="dash-editing"><span>${pre}</span><span class="dash-namebox"><input class="dash-namein" id="dash-edit-name" maxlength="40" value="${name}" aria-label="${t('dash.top.layoutName')}" aria-describedby="dash-edit-name-err" autocomplete="off" spellcheck="false" enterkeyhint="done"><span class="dash-namepen" aria-hidden="true">${ico('✏️', { size: 18 })}</span></span><span>${post}</span></h1>
      <span class="err dash-nameerr" id="dash-edit-name-err" role="alert"></span>`;
}
async function dashPage(req, res, c, role) {
  const t = req.t, u = req.user;
  const s = await S.getSchool(c.school_id);
  const reg = D.registryFor(t, role);
  let data, top, foot = '', views = false;
  if (role === 'teacher') {
    const layouts = await D.ensureLayouts(u, c, t);
    const cur = await D.currentLayout(u, c, layouts);
    data = { role, classId: c.id, className: c.name, tz: S.zoneOf(s) || D.FALLBACK_TZ, tzSet: !!S.zoneOf(s), registry: reg, practice: await D.practiceFor(c), layouts: layouts.map(l => ({ id: l.id, name: l.name, widgets: l.widgets, bg: l.bg })), templates: D.templatesFor(t), current: cur.id, active: (await D.classState(c.id)).layout_id, live: await D.liveState(c, u, role), eyesMs: D.EYES_MS, maxStickers: D.MAX_STICKERS };
    // (each label in a span the shared bar can hide on a narrow screen; the button keeps its name)
    const buttons = html`<button class="btn btn-sm" type="button" id="dash-stickers-btn" aria-expanded="false" aria-controls="dash-stkpanel" aria-label="${t('dash.w.stickers.open')}">${ico('🌟', { size: 18 })} <span class="dash-btnt">${t('dash.w.stickers.open')}</span></button>
      <button class="btn btn-sm" type="button" id="dash-projector" aria-pressed="false" aria-label="${t('dash.top.projector')}">${ico('📽️', { size: 18 })} <span class="dash-btnt">${t('dash.top.projector')}</span></button>
      <button class="btn btn-sm" type="button" id="dash-edit" aria-label="${t('dash.top.edit')}">${ico('✏️', { size: 18 })} <span class="dash-btnt">${t('dash.top.edit')}</span></button>`;
    // A Homeroom teacher: the dashboard is one view of a page with Homeroom and Classroom (routes/homeroom-views.js).
    // Its top bar's buttons go into the shared bar, right-aligned (the class switcher there names the class; the class's
    // name shows again in Projector, where the switcher and the pill are hidden). No date or clock in the bar: a Clock
    // widget on the board is the teacher's choice. Edit mode's bar is unchanged.
    views = await markView(req, c, 'dashboard', html`<div class="dash-acts" id="dash-top">
      <h1 class="dash-class cv-projname">${c.name}</h1>
      <span class="dash-grow"></span>
      ${buttons}</div>`);
    top = views ? '' : html`<header class="dash-top" id="dash-top">
      <a class="dash-logo" href="/class/${c.id}" aria-label="${t('dash.top.backClass')}">${wordmark()}</a>
      <span class="dash-sep" aria-hidden="true"></span>
      <h1 class="dash-class">${c.name}</h1>
      <span class="dash-grow"></span>
      ${buttons}
    </header>`;
    top = html`${top}<header class="dash-top dash-edithead" id="dash-edithead" hidden>
      ${editTitle(t, cur.name)}
      <span class="small muted dash-hint">${t('dash.top.editHint')}</span>
      <span class="dash-grow"></span>
      <button class="btn btn-sm" type="button" id="dash-undo" disabled>↶ ${t('dash.top.undo')}</button>
      <button class="btn btn-primary btn-sm" type="button" id="dash-done">✔ ${t('dash.top.done')}</button>
    </header>`;
    foot = html`<footer class="dash-foot" id="dash-foot">
      <div class="dash-switch" id="dash-switch">
        <span class="dash-lab" id="dash-layouts-l">${t('dash.layouts.label')}</span>
        <nav class="dash-layouts" id="dash-layouts" aria-labelledby="dash-layouts-l"></nav>
        <button class="btn btn-sm dash-lnew" type="button" id="dash-layout-new"><span>${ico('➕', { size: 18 })} <span class="dash-lnewt">${t('dash.layouts.new')}</span></span></button>
        <button class="btn btn-sm" type="button" id="dash-layout-more" aria-label="${t('dash.layouts.manage')}">⋯</button>
      </div>
      <span class="dash-grow"></span>
      <button class="btn btn-sm" type="button" id="dash-eyes-btn" aria-pressed="false">${ico('👀', { size: 18 })} ${t('dash.foot.eyes')}</button>
      <button class="btn btn-primary btn-sm" type="button" id="dash-push">${ico('📤', { size: 18 })} ${t('dash.foot.push')} <span class="dash-count" id="dash-push-n" hidden></span></button>
    </footer>`;
  } else {
    const st = await D.studentState(c.id, u.id);
    data = { role, classId: c.id, tz: S.zoneOf(s) || D.FALLBACK_TZ, tzSet: !!S.zoneOf(s), registry: reg, practice: await D.practiceFor(c), me: st, pins: await D.pinsOf(c.id), live: await D.liveState(c, u, role) };
    top = html`<header class="dash-top" id="dash-top">
      <a class="dash-logo" href="/class/${c.id}" aria-label="${t('dash.top.backMyClass')}">${wordmark()}</a>
      <span class="dash-sep" aria-hidden="true"></span>
      <h1 class="dash-class">${c.name}</h1>
      <span class="dash-grow"></span>
      <button class="btn btn-sm dash-traybtn" type="button" id="dash-tray-btn" aria-expanded="false" aria-controls="dash-tray">${ico('📥', { size: 18 })} ${t('dash.tray.button')} <span class="dash-count" id="dash-tray-n">0</span></button>
      <span class="dash-now" id="dash-now" aria-hidden="true"></span>
      <span class="dash-me">${avatar(u, 36)}<span class="dash-myname">${u.display_name}</span></span>
      <button class="btn btn-sm" type="button" id="dash-edit">${ico('✏️', { size: 18 })} ${t('dash.top.editMine')}</button>
    </header>
    <header class="dash-top dash-edithead" id="dash-edithead" hidden>
      <h1 class="dash-class">${t('dash.top.editingMine')}</h1>
      <span class="small muted dash-hint">${t('dash.top.editHintMine')}</span>
      <span class="dash-grow"></span>
      <button class="btn btn-sm" type="button" id="dash-undo" disabled>↶ ${t('dash.top.undo')}</button>
      <button class="btn btn-primary btn-sm" type="button" id="dash-done">✔ ${t('dash.top.done')}</button>
    </header>
    <section class="dash-tray" id="dash-tray" aria-labelledby="dash-tray-h" hidden>
      <div class="dash-trayhead"><h2 id="dash-tray-h">${t('dash.tray.heading')}</h2><button class="btn btn-sm" type="button" id="dash-tray-close">${t('dash.tray.close')}</button></div>
      <ul class="plain dash-traylist" id="dash-traylist"></ul>
      <p class="small muted" id="dash-tray-empty">${t('dash.tray.empty')}</p>
      <p class="small muted">${t('dash.tray.note')}</p>
    </section>
    <div class="dash-bannerslot" id="dash-banner" aria-live="polite"></div>
    <section class="dash-check" id="dash-check" aria-labelledby="dash-check-h" tabindex="-1" hidden></section>`;
  }
  const bodyHtml = html`<div class="dash dash-${role}${views ? ' dash-inviews' : ''}" id="dash" data-role="${role}" data-class="${c.id}">
    ${top}
    <div class="dash-body">
      ${library(t)}
      <div class="dash-stage">
        <div class="dash-grid" id="dash-grid" role="list" aria-label="${role === 'teacher' ? t('dash.gridTeacher') : t('dash.gridStudent')}"></div>
        <div class="dash-editfoot" id="dash-editfoot" hidden>${bgBar(t)}</div>
      </div>
      ${side(t)}
    </div>
    ${foot}
    ${role === 'student' ? html`<dialog class="dash-eyes" id="dash-eyes" role="alertdialog" aria-labelledby="dash-eyes-h" closedby="none"><div class="dash-eyescard"><div class="dash-eyesmark" aria-hidden="true">${ico('👀', { size: 128 })}</div><h2 id="dash-eyes-h">${t('dash.eyes.title')}</h2><p>${t('dash.eyes.text')}</p></div></dialog>` : ''}
    <p class="sr-only" id="dash-say" aria-live="polite"></p>
    <noscript><p class="notice warn">${t('dash.noscript')}</p></noscript>
    ${jsonData('page-data', { ...data, school: s ? s.name : '' })}
  </div>`;
  await page(req, res, { title: role === 'teacher' ? t('dash.title', { name: c.name }) : t('dash.myTitle', { name: c.name }), active: 'classes', body: bodyHtml, head: CSS, bare: true, bodyClass: `dash-page dash-page-${role}`, scripts: ['/js/dash.js'], companion: role === 'teacher' ? 'dash' : false });
}

router.get('/class/:id/dashboard', requireUser, async (req, res) => {
  const x = await load(req, res); if (!x) return;
  res.set('Cache-Control', 'no-store');
  // Stage 5: the teacher's screen may play a video from the privacy-enhanced hosts, frame its own site-window wrapper,
  // and use the camera (document camera) and microphone (noise meter) after a tap. Students' screens: unchanged.
  if (x.role === 'teacher') res.set({ 'Content-Security-Policy': dashCsp(String(res.get('Content-Security-Policy') || '')), 'Permissions-Policy': DASH_TEACHER_POLICY });
  await dashPage(req, res, x.c, x.role);
});

/** A student's way in: their class's screen (one class), or the list of their classes. Staff go to their classes. */
router.get('/dashboard', requireUser, async (req, res) => {
  const t = req.t;
  const mine = await filterAsync(
    await S.classesOf(req.user.id, 'student'),
    async c => await D.isStudent(req.user, await S.getClass(c.id))
  );
  if (mine.length === 1) return res.redirect(`/class/${mine[0].id}/dashboard`);
  if (!mine.length) return res.redirect((await S.isSchoolStaff(req.user)) ? '/teach' : '/classes');
  await page(req, res, { title: t('dash.pick.title'), active: 'classes', head: CSS, body: html`<div class="pagehead"><h1>${ico('🖥️', { size: 36 })} ${t('dash.pick.title')}</h1></div>
    <ul class="plain dash-pick">${mine.map(c => html`<li><a class="panel dash-pickcard" href="/class/${c.id}/dashboard"><b>${c.name}</b><span class="small muted">${c.school_name}</span></a></li>`)}</ul>` });
});

/** An approved link, for the class's students and teachers, only while it is on the class's list. */
router.get('/class/:id/dashboard/link/:lid', requireUser, async (req, res) => {
  const x = await load(req, res); if (!x) return;
  const l = await D.getLink(x.c.id, req.params.lid);
  if (!l || !D.cleanUrl(l.url)) return await no(req, res);
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  res.redirect(302, l.url);
});

/** A background picture: its owner, and the teachers of the class it was added for. Everyone else: 404. */
router.get('/dash/pictures/:pid', async (req, res) => {
  res.set({ 'Cache-Control': 'private, max-age=600', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff' });
  const p = await D.getPicture(req.params.pid);
  // The access check first, then the file (services/blobstore.js; on the disk, our own path: see routes/games.js /shots).
  if (!p || !(await D.canSeePicture(req.user, p)) || !(await blob.exists(D.picKey(p.id)))) return res.status(404).end();
  if (!(await blob.send(res.type('jpg'), D.picKey(p.id)))) res.status(404).end();
});

// ---------------------------------------------------------------- what screens check
router.get('/api/dash/:id/live', requireUser, rateLimit('dash-live', 120, 60e3), async (req, res) => {
  const x = await load(req, res); if (!x) return;
  res.set('Cache-Control', 'no-store');
  res.json(await D.liveState(x.c, req.user, x.role));
});
router.get('/api/dash/:id/pins', requireUser, rateLimit('dash-live', 120, 60e3), async (req, res) => {
  const x = await load(req, res); if (!x) return;
  res.set('Cache-Control', 'no-store');
  res.json({ pins: await D.pinsOf(x.c.id), pinsAt: (await D.classState(x.c.id)).pins_at });
});

// ---------------------------------------------------------------- a student's own screen
router.post('/api/dash/:id/me', requireUser, rateLimit('dash-save', 300, 3600e3), async (req, res) => {
  const x = await load(req, res, { student: true }); if (!x) return;
  const b = body(req);
  send(req, res, await D.saveStudent(req.user, x.c, { widgets: b.widgets, pins: b.pins, bg: b.bg }));
});
router.post('/api/dash/:id/pushes/:pid/hide', requireUser, rateLimit('dash-hide', 240, 3600e3), async (req, res) => {
  const x = await load(req, res, { student: true }); if (!x) return;
  send(req, res, await D.hidePush(req.user, x.c, req.params.pid, body(req).hidden !== false));
});

// ---------------------------------------------------------------- a teacher's layouts
router.post('/api/dash/:id/layouts', requireUser, rateLimit('dash-layout', 120, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  const b = body(req);
  const from = b.copyFrom ? await D.getLayout(b.copyFrom) : null;
  const src = from && from.class_id === x.c.id && from.owner_id === req.user.id ? from : null;
  send(req, res, await D.createLayout(req.user, x.c, { name: b.name, widgets: src ? src.widgets : D.starterWidgets(), bg: src ? src.bg : D.DEFAULT_BG }));
});
/** Ready-made layouts (docs/decisions.md "Ready-made layouts"): a new layout from one of D.LAYOUT_TEMPLATES, its sample
 *  words in the teacher's language. The same checks as making any layout (the class's own teacher, MAX_LAYOUTS). */
router.post('/api/dash/:id/templates/:tid', requireUser, rateLimit('dash-layout', 120, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  send(req, res, await D.createFromTemplate(req.user, x.c, req.params.tid, { name: body(req).name, t: req.t }));
});
router.post('/api/dash/:id/layouts/:lid', requireUser, rateLimit('dash-save', 300, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  const b = body(req);
  send(req, res, await D.updateLayout(req.user, x.c, req.params.lid, { name: b.name, widgets: b.widgets, bg: b.bg }));
});
router.post('/api/dash/:id/layouts/:lid/use', requireUser, rateLimit('dash-layout', 120, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  send(req, res, await D.useLayout(req.user, x.c, req.params.lid));
});
router.post('/api/dash/:id/layouts/:lid/delete', requireUser, rateLimit('dash-layout', 120, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  send(req, res, await D.deleteLayout(req.user, x.c, req.params.lid));
});

// ---------------------------------------------------------------- push, links, Eyes up
router.get('/api/dash/:id/push-options', requireUser, rateLimit('dash-options', 120, 60e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  res.set('Cache-Control', 'no-store');
  res.json(await D.pushOptions(req.user, x.c, String(req.query.q || '').slice(0, 60)));
});
router.post('/api/dash/:id/pushes', requireUser, rateLimit('dash-push', 60, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  const b = body(req);
  send(req, res, await D.push(req.user, x.c, { kind: b.kind, ref: b.ref, state: b.state, build: b.build }), { toast: req.t('dash.push.sent') });
});
router.post('/api/dash/:id/pushes/:pid/end', requireUser, rateLimit('dash-push', 60, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  send(req, res, await D.endPush(req.user, x.c, req.params.pid));
});
router.post('/api/dash/:id/links', requireUser, rateLimit('dash-links', 60, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  const b = body(req);
  // { qr: true }: the QR widget's "A website" box (no scheme reads as https://, must fit a code; -> { link, target }).
  send(req, res, b.qr === true ? await D.qrWebsite(req.user, x.c, { url: b.url, title: b.title }) : await D.addLink(req.user, x.c, { url: b.url, title: b.title }));
});
router.post('/api/dash/:id/links/:lid/remove', requireUser, rateLimit('dash-links', 60, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  send(req, res, await D.removeLink(req.user, x.c, req.params.lid));
});
router.post('/api/dash/:id/eyes', requireUser, rateLimit('dash-eyes', 60, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  send(req, res, await D.setEyes(req.user, x.c, body(req).on !== false));
});

// ---------------------------------------------------------------- background pictures
router.post('/api/dash/:id/pictures', requireUser, rateLimit('dash-picture', 20, 3600e3), express.raw({ type: () => true, limit: '1mb', inflate: false }), async (req, res) => {
  // use=show: a picture for the Picture widget (stage 3): the class's own teacher only, never a student.
  const use = req.query.use === 'show' ? 'show' : 'bg';
  const x = await load(req, res, { teacher: use === 'show' }); if (!x) return;
  try {
    const r = await D.savePicture(req.user, x.c, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), { use });
    res.json({ ok: true, id: r.id, url: `/dash/pictures/${r.id}` });
  } catch (e) {
    if (e instanceof D.PhotoError) return res.status(e.status).json({ error: req.t(`dash.errors.pic_${e.code === 'tooBig' ? 'tooBig' : 'badType'}`) });
    throw e;
  }
});
router.get('/api/dash/:id/pictures', requireUser, async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  res.set('Cache-Control', 'no-store');
  res.json({ pictures: (await D.studentPictures(x.c)).map(p => ({ id: p.id, url: `/dash/pictures/${p.id}`, name: p.roster_name || p.display_name, at: p.created_at })) });
});
router.post('/api/dash/:id/pictures/:pid/remove', requireUser, rateLimit('dash-picture', 60, 3600e3), async (req, res) => {
  const x = await load(req, res); if (!x) return;
  send(req, res, await D.removePicture(req.user, x.c, req.params.pid));
});

// ---------------------------------------------------------------- PDFs (Class Board parity: the PDF widget)
// The class's own teacher uploads a PDF (at most D.PDF_MAX_BYTES); only that teacher fetches it back.
const pdfTooBig = (req, res, next) => (Number(req.get('content-length')) > D.PDF_MAX_BYTES ? fail(req, res, 'pdf_tooBig', 413) : next());
router.post('/api/dash/:id/pdfs', requireUser, rateLimit('dash-pdf', 30, 3600e3), pdfTooBig, express.raw({ type: () => true, limit: D.PDF_MAX_BYTES + 1024, inflate: false }), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  try {
    const r = await D.savePdf(req.user, x.c, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0));
    res.json({ ok: true, id: r.id });
  } catch (e) {
    if (e instanceof D.PdfError) return fail(req, res, `pdf_${e.code}`, e.status);
    throw e;
  }
});
router.get('/dash/pdfs/:pid', async (req, res) => {
  res.set({ 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'", 'Cross-Origin-Resource-Policy': 'same-origin', 'Referrer-Policy': 'no-referrer' });
  const p = await D.getPicture(req.params.pid);
  if (!p || !(await D.canSeePdf(req.user, p)) || !(await blob.exists(D.pdfKey(p.id)))) return res.status(404).end();
  res.type('application/pdf').set('Content-Disposition', 'inline; filename="document.pdf"');
  if (!(await blob.send(res, D.pdfKey(p.id)))) res.status(404).end();
});

// ================================================================ stage 2: everyday widgets
router.post('/api/dash/:id/timers/:wid', requireUser, rateLimit('dash-timer', 600, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  const b = body(req);
  send(req, res, await D.timerAction(req.user, x.c, req.params.wid, { action: b.action, ms: b.ms, run: b.run === true }));
});

router.get('/api/dash/:id/picker', requireUser, rateLimit('dash-picker', 600, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  res.set('Cache-Control', 'no-store');
  res.json(await D.pickerView(x.c));
});
router.post('/api/dash/:id/picker', requireUser, rateLimit('dash-picker', 600, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  const b = body(req);
  send(req, res, await D.pickerAction(req.user, x.c, { action: b.action, user: b.user, on: b.on !== false, norepeat: b.norepeat !== false }));
});

router.post('/api/dash/:id/help', requireUser, rateLimit('dash-help', 120, 3600e3), async (req, res) => {
  const x = await load(req, res, { student: true }); if (!x) return;
  send(req, res, await D.helpAsk(req.user, x.c, String(body(req).kind || '')));
});
router.post('/api/dash/:id/help/queue', requireUser, rateLimit('dash-help-queue', 600, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  const b = body(req);
  send(req, res, await D.helpTeacher(req.user, x.c, { action: b.action, user: b.user, kind: b.kind }));
});

router.post('/api/dash/:id/checks', requireUser, rateLimit('dash-check', 60, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  const b = body(req);
  send(req, res, await D.createCheck(req.user, x.c, { kind: b.kind, question: b.question, options: b.options }), { toast: req.t('dash.push.sent') });
});
router.get('/api/dash/:id/checks/saved', requireUser, rateLimit('dash-options', 120, 60e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  res.set('Cache-Control', 'no-store');
  res.json({ checks: await D.savedChecks(x.c) });
});
router.get('/api/dash/:id/checks/:cid/names', requireUser, rateLimit('dash-options', 120, 60e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  res.set('Cache-Control', 'no-store');
  send(req, res, await D.checkNames(x.c, req.params.cid));
});
router.post('/api/dash/:id/checks/:cid/end', requireUser, rateLimit('dash-check', 60, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  send(req, res, await D.endCheck(req.user, x.c, req.params.cid));
});
router.post('/api/dash/:id/checks/:cid/save', requireUser, rateLimit('dash-check', 60, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  send(req, res, await D.saveCheck(req.user, x.c, req.params.cid, body(req).saved !== false));
});
router.post('/api/dash/:id/checks/:cid/answer', requireUser, rateLimit('dash-answer', 240, 3600e3), async (req, res) => {
  const x = await load(req, res, { student: true }); if (!x) return;
  send(req, res, await D.answerCheck(req.user, x.c, req.params.cid, body(req).value));
});

// "Build it" (docs/decisions.md "Classroom dashboards: Build it"): the teacher sees each student's progress on a set; a
// student sees only their own and checks what they built (the state, checked again here; only right / not yet is kept).
router.get('/api/dash/:id/builds/:pid', requireUser, rateLimit('dash-options', 120, 60e3), async (req, res) => {
  const x = await load(req, res); if (!x) return;
  res.set('Cache-Control', 'no-store');
  send(req, res, x.role === 'teacher' ? await D.buildProgress(x.c, req.params.pid) : await D.buildMine(x.c, req.params.pid, req.user.id));
});
router.post('/api/dash/:id/builds/:pid/check', requireUser, rateLimit('dash-answer', 600, 3600e3), async (req, res) => {
  const x = await load(req, res, { student: true }); if (!x) return;
  const b = body(req);
  send(req, res, await D.buildCheck(req.user, x.c, req.params.pid, { item: b.item, state: b.state }));
});

router.get('/api/dash/:id/places', requireUser, rateLimit('dash-places', 40, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  res.set('Cache-Control', 'no-store');
  const r = await D.findPlaces(String(req.query.q || ''), req.locale || 'en');
  if (r.error) return fail(req, res, 'resting', 503);
  res.json(r);
});

// A calendar connected to the schedule (services/dash-calendar.js): checked by fetching it once; the address stays here.
router.post('/api/dash/:id/feeds', requireUser, rateLimit('dash-feeds', 30, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  send(req, res, await DC.connectFeed(req.user, x.c, body(req).url, D.cleanUrl));
});
router.post('/api/dash/:id/feeds/:fid/delete', requireUser, rateLimit('dash-feeds', 30, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  send(req, res, await DC.dropFeed(req.user, x.c, req.params.fid));
});

router.get('/api/dash/:id/qr', requireUser, rateLimit('dash-qr', 240, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  res.set('Cache-Control', 'no-store');
  const tg = await D.qrTarget(x.c, { kind: String(req.query.kind || ''), ref: String(req.query.ref || '') }, origin(req));
  if (!tg) return fail(req, res, 'qrGone', 404);
  if (!fits(tg.url, MAX_DASH_VERSION)) return fail(req, res, 'qrLong', 422);
  let svg; try { svg = qrSvg(tg.url, { title: req.t('dash.w.qr.scan'), max: MAX_DASH_VERSION }); } catch { return fail(req, res, 'qrGone', 404); }
  res.json({ svg, text: tg.text, title: tg.title });
});

router.get('/api/dash/:id/tiles', requireUser, rateLimit('dash-tiles', 240, 60e3), async (req, res) => {
  const x = await load(req, res); if (!x) return;
  res.set('Cache-Control', 'no-store');
  const refs = String(req.query.refs || '').split(',').slice(0, D.MAX_TILES).map(r => { const [kind, ref] = r.split(':'); return { kind, ref }; });
  res.json({ tiles: await D.resolveTiles(x.c, refs) });
});

// ================================================================ stage 5: hall pass, points, mood, site windows
router.post('/api/dash/:id/pass', requireUser, rateLimit('dash-pass', 120, 3600e3), async (req, res) => {
  const x = await load(req, res, { student: true }); if (!x) return;
  const b = body(req);
  send(req, res, await D.passStudent(req.user, x.c, { action: String(b.action || ''), place: String(b.place || '') }));
});
router.post('/api/dash/:id/pass/teacher', requireUser, rateLimit('dash-pass-teacher', 600, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  const b = body(req);
  send(req, res, await D.passTeacher(req.user, x.c, { action: String(b.action || ''), pass: b.pass }));
});
router.post('/api/dash/:id/points', requireUser, rateLimit('dash-points', 1200, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  const b = body(req), action = String(b.action || '');
  // "Also post to Google Classroom" for this class (docs/decisions.md "Dashboard points: reasons, whole-class points,
  // the student's view and Google Classroom").
  if (action === 'gc') return send(req, res, await D.setPointsGc(req.user, x.c, b.on === true));
  // The class goal (a reward and a number of whole-class points; services/dash.js goalAction).
  if (action === 'goal') return send(req, res, await D.goalAction(req.user, x.c, { action: String(b.goal || ''), name: b.name, target: b.target }));
  const r = await D.pointsAction(req.user, x.c, { action, user: b.user, reason: String(b.reason || '') });
  if (r.error) return send(req, res, r);
  // The point is saved first; Google Classroom never holds it up or undoes it (a calm line says what happened there).
  const { award, ...view } = r;
  const gcPost = action === 'award' ? await D.postPoint(req.user, x.c, award, req.t) : action === 'undo' ? await D.unpostPoint(req.user, x.c, award) : null;
  send(req, res, { ...(action === 'award' || action === 'undo' ? await D.pointsAll(x.c, req.user) : view), ...(gcPost ? { gcPost } : {}) });
});
router.post('/api/dash/:id/mood', requireUser, rateLimit('dash-mood', 120, 3600e3), async (req, res) => {
  const x = await load(req, res, { student: true }); if (!x) return;
  const m = body(req).mood;
  send(req, res, await D.setMood(req.user, x.c, m === null ? null : m));
});
router.get('/api/dash/:id/mood/names', requireUser, rateLimit('dash-options', 120, 60e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  res.set('Cache-Control', 'no-store');
  res.json(await D.moodNames(x.c));
});
router.get('/api/dash/:id/site/:wid', requireUser, rateLimit('dash-site', 120, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  res.set('Cache-Control', 'no-store');
  const w = await D.siteWidget(req.user, x.c, req.params.wid);
  if (!w) return fail(req, res, 'site', 404);
  const r = await siteFrame(w.url, origin(req), D.cleanUrl);
  res.json({ frame: r.frame, host: new URL(w.url).hostname, url: w.url });
});
/** The wrapper a site window is framed through (the teacher's own screen only): a sandboxed frame of the one site, with
 *  a CSP naming only that site's origin(s), and nothing else. Sites that refuse framing are never framed. */
router.get('/class/:id/dashboard/frame/:wid', requireUser, rateLimit('dash-site', 120, 3600e3), async (req, res) => {
  const x = await load(req, res, { teacher: true }); if (!x) return;
  const w = await D.siteWidget(req.user, x.c, req.params.wid);
  if (!w) return await no(req, res);
  const r = await siteFrame(w.url, origin(req), D.cleanUrl);
  if (r.frame !== 'ok') return await no(req, res);
  res.set({ 'Content-Security-Policy': siteFrameCsp(r.origins), 'X-Frame-Options': 'SAMEORIGIN', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), interest-cohort=()' });
  res.type('html').send(`<!doctype html><html lang="${req.locale || 'en'}"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>${html`${new URL(w.url).hostname}`}</title>
<style>html,body{margin:0;height:100%;background:#fff}iframe{display:block;border:0;width:100%;height:100%}</style></head>
<body><iframe src="${html`${w.url}`}" sandbox="${SITE_SANDBOX}" referrerpolicy="no-referrer" title="${html`${req.t('dash.w.site.frameTitle', { host: new URL(w.url).hostname })}`}"></iframe></body></html>`);
});
