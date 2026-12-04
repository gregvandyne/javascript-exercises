// Figures, the standalone product (services/figures.js; docs/decisions.md "Figures, the standalone product" and "Figures
// opens to all teachers"). Every address here answers only someone services/figures.js roleOf lets in (the platform
// admin and every school staff member); signed out, a page goes to the sign-in page and an API answers 401 (as the /teach
// pages do); a teacher account with no school yet goes to the sign-up's school step (toSchoolStep); everyone else signed
// in falls through to the site's normal 404. FIGURES=0 is the normal 404 for everyone.
// The "Teaching tools" menu entry (views/layout.js) links here; never in the sitemap or search, and never indexed
// (X-Robots-Tag and the layout's noindex).
//   GET  /figures                                  the menu: every kind as a card, the teacher's worksheets
//   GET  /figures/thumb/<kind>.svg                 a card's picture (the kind's example, drawn on the server, cached)
//   GET  /figures/terms                            what teachers may do with the figures they export (plain words)
//   GET  /figures/:kind                            one kind's editor (?d= a figure's data, ?ws=&item= a worksheet question)
//   GET  /figures/worksheets/new, /figures/worksheets/:id   the worksheet builder (also a test's and a lesson step's)
//   GET  /figures/tests/new                        "Build a test": the same builder for a test (purpose 'test')
//   GET  /figures/worksheets/:id/print?key=0|1     the printable student sheet (and the answer key: its owner only)
//   GET  /api/figures/state                        the teacher's worksheets
//   POST /api/figures/gen                          a generator's question for a seed ({ gen, seed } or { kind }; with
//                                                  data, the definition that dealt that figure, PAST_GENS included)
//   GET  /api/figures/presets/:kind, POST /api/figures/presets, POST /api/figures/presets/:id/delete
//   POST /api/figures/prefs                        whether Oomba's chat opens by itself on a new worksheet ({ ai })
//   POST /api/figures/worksheets                   a new worksheet ({ title, grade, items })
//   GET  /api/figures/worksheets/:id               a worksheet with its figures and its print preview
//   POST /api/figures/worksheets/:id               title and grade;  POST .../delete
//   POST /api/figures/worksheets/:id/items         add a question ({ item } or { kind } for a starter)
//   POST /api/figures/worksheets/:id/items/:item   change a question; .../delete, .../move ({ dir }), .../regen
//   POST /api/figures/start                        "Describe what you need" on the menu ({ text, purpose, grade }): the
//                                                  request in the Oomba chat with its ask (or plan) card; nothing is made
//                                                  until Make it (services/companion-tools.js) -> { ok, chat }
//   POST /api/figures/worksheets/:id/ready/dismiss the menu's "finished while you were away" notice, dismissed
//   POST /api/figures/worksheets/:id/chat/dismiss  the menu's "finished while you were away" notice, dismissed
//   POST /api/figures/worksheets/:id/draft         retired (410 moved): drafting with AI is in the Oomba chat now
//   POST /api/figures/worksheets/:id/draft-test    retired (410 moved), as /draft
//   POST /api/figures/worksheets/:id/items/:item/swap   "Swap figure" ({ kind })
//   POST /api/figures/worksheets/:id/save-to-lesson     a lesson set's questions become its lesson's Figure step
//   POST /api/figures/worksheets/:id/assign        Assign to class ({ classId, opensAt, dueAt, showAnswers }): a lesson with
//                                                  one figures step (services/figures-steps.js)
import { Router } from 'express';
import { html, raw, jsonData } from '../views/html.js';
import { page, VERSION } from '../views/layout.js';
import { rateLimit } from '../services/ratelimit.js';
import { localeInfo } from '../i18n/index.js';
import { figTag } from '../services/figlibs.js';
import * as F from '../services/figures.js';
import * as FS from '../services/figures-steps.js';
import * as CO from '../services/companion.js';
import * as CT from '../services/companion-tools.js';
import * as S from '../services/schools.js';
import { planLink, libraryHref } from '../services/teacher-tools.js';
import { requireUser } from '../auth.js';
import { ico } from '../views/icon.js';
import { decodeData, SOON } from '../../public/js/figures-catalog.js';
import { hrFrame } from '../services/hr-embed.js';

export const router = Router();
const STATUS = { teacherPlan: 403, notFound: 404, tooMany: 409, fullSheet: 409, tooBig: 413 };
/** Assign's own refusals (figures.assign.errors.*): which question has no answer, a class that isn't theirs, dates. */
const ASSIGN_ERRORS = ['empty', 'noAnswer', 'noClass', 'badDate', 'dueBeforeOpen', 'needsDue', 'started'];
const fail = (req, res, r) => res.status(STATUS[r.code] || 400).json({ error: req.t(`figures.errors.${r.code}`), code: r.code, ...(r.problems ? { problems: r.problems } : {}) });
const body = req => (req.body && typeof req.body === 'object' ? req.body : {});

// The gate: signed out (Figures on), the sign-in page or a 401, like a /teach page; anyone else goes on to the next
// router, and so to the site's 404 (the page's, or the API's JSON one).
router.use(['/figures', '/api/figures'], async (req, res, next) => {
  const role = await F.roleOf(req.user);
  if (!role && !req.user && F.on()) { res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' }); return requireUser(req, res, next); }
  if (!role && F.on() && (await toSchoolStep(req, res))) return;
  if (!role) return next('router');
  res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' });
  req.figRole = role;
  // (a Figures page in a Hub window, ?in=hr: a worksheet or the menu from the Teacher Area or My desk; services/hr-embed.js)
  if ((req.method === 'GET' || req.method === 'HEAD') && /^\/figures(\/|\?|$)/.test(req.originalUrl)) hrFrame(req, res);
  next();
});

/** Figures and the Manipulatives are free for every school staff member (services/teacher-tools.js freeToolAccess;
 *  docs/decisions.md "Manipulatives and Figures free for every teacher (29 Nov)"). A teacher account that has not made or
 *  joined a school yet (services/schools.js teacherToBe) is not staff: opening a page of either tool takes it to the
 *  sign-up's school step (make your school, join one with an invite, or your own classroom), after which the tools open.
 *  An API, or anyone else, is not sent anywhere (false: the caller goes on to the normal 404). */
export async function toSchoolStep(req, res) {
  if (!(await S.teacherToBe(req.user)) || req.originalUrl.startsWith('/api/') || (req.method !== 'GET' && req.method !== 'HEAD')) return false;
  res.set('Cache-Control', 'no-store');
  res.redirect(302, '/signup/teacher/school');
  return true;
}

const CSS = raw(`<link rel="stylesheet" href="/css/figures.css?v=${VERSION}">`);
const CHAT_CSS = raw(`<link rel="stylesheet" href="/css/figures.css?v=${VERSION}">`);
const kindName = (t, id) => t(`figures.kinds.${id}.name`);
const subjName = (t, s) => t(`figures.subjects.${s}`);
/** "← Teaching tools" on every Figures and Manipulatives page, for school staff: back to the landing (routes/tools-home.js),
 *  which has every tool and My library (docs/decisions.md "Teaching tools holds Build and My library"). */
export async function teachingTools(req) {
  if (!(await S.isSchoolStaff(req.user))) return '';
  return html`<a class="backlink fg-back" href="/tools"><span class="flip" aria-hidden="true">←</span> ${req.t('nav.tools')}</a>`;
}
/** "Describe what you need" for a teacher without the Teacher plan: drafting with AI is the plan's (services/figures.js
 *  canDraft); building by hand (the links under it) stays free. The button goes to /plans while that page is there. */
async function planBox(req, u) {
  const t = req.t, href = await planLink(u, F.on());
  return html`<p class="fgd-plan" id="fgd-plan">${ico('✨', { size: 18 })} ${t('figures.menu.planNote')}</p>${href ? html`<p><a class="btn btn-primary btn-sm" href="${href}">${t('plans.staff.toSchool')}</a></p>` : ''}`;
}
const dateOf = (req, ms) => new Intl.DateTimeFormat(localeInfo(req.locale).intl || 'en-US', { month: 'short', day: 'numeric' }).format(new Date(ms));
const crumbs = (t, list) => html`<nav class="fg-crumbs" aria-label="${t('figures.crumbs')}">${list.map(([href, label], i) => (href ? html`<a href="${href}">${label}</a>` : html`<b>${label}</b>`)).map((x, i) => (i ? html` <span aria-hidden="true">/</span> ${x}` : x))}</nav>`;

// ---------------------------------------------------------------- the menu
router.get('/figures', async (req, res) => {
  const t = req.t, u = req.user, sheets = await F.listWorksheets(u);
  const card = (K, s = K.subject) => html`<a class="fg-card" href="/figures/${K.id}" data-subject="${s}"${s !== K.subject ? html` data-also` : ''} data-grades="${K.grades.join(' ')}" data-search="${`${kindName(t, K.id)} ${t(`figures.kinds.${K.id}.desc`)} ${K.id}`.toLowerCase()}">
    <span class="fg-thumb"><img src="/figures/thumb/${K.id}.svg?v=${F.OF_VERSION}&amp;l=${req.locale || 'en'}" alt="" loading="lazy" decoding="async"></span>
    <span class="fg-card-t">${kindName(t, K.id)}</span>
    <span class="fg-card-g">${K.grades.map(g => t(`figures.grades.${g}`)).join(' · ')}</span>
    <span class="fg-card-d">${t(`figures.kinds.${K.id}.desc`)}</span></a>`;
  const sections = F.SUBJECTS.map(s => {
    const list = F.KINDS.filter(K => K.subject === s || (K.also || []).includes(s));
    return html`<section class="fg-sec" data-subject="${s}" aria-labelledby="fg-h-${s}"><h2 id="fg-h-${s}">${subjName(t, s)} <span class="fg-count" data-count>${t('figures.menu.count', { count: list.length })}</span></h2>
      <div class="fg-grid">${list.map(K => card(K, s))}</div></section>`;
  });
  const tab = (s, label, soon = false) => (soon
    ? html`<span class="chip fg-soon" aria-disabled="true">${label} <span class="fg-soontag">${t('figures.menu.soon')}</span></span>`
    : html`<button class="chip${s === 'all' ? ' on' : ''}" type="button" data-tab="${s}" aria-pressed="${s === 'all' ? 'true' : 'false'}">${label}</button>`);
  const mine = sheets.length
    ? html`<ul class="fg-mine">${sheets.slice(0, 6).map(w => html`<li><span class="fg-qs">${t('figures.menu.questions', { count: w.n })}</span><span><a href="/figures/worksheets/${w.id}">${w.title}</a>
        <small>${[w.purpose === 'test' ? t('figures.menu.isTest') : '', w.grade ? t('figures.menu.gradeOf', { grade: w.grade }) : '', t('figures.menu.edited', { date: dateOf(req, w.updated_at) })].filter(Boolean).join(' · ')}</small></span></li>`)}</ul>`
    : html`<p class="muted">${t('figures.menu.noSheets')}</p>`;
  // "Finished while you were away": Oomba's answers on a worksheet the teacher hasn't opened since.
  const readyNotes = (await CO.readySheets(u)).map(r => html`<div class="fgd-away${r.status === 'failed' ? ' bad' : ''}" role="status" data-ready="${r.id}"><span aria-hidden="true">${ico(r.status === 'failed' ? '💬' : '✨', { size: 20 })}</span><div>
      <p><b>${t(r.status === 'failed' ? 'figures.menu.readyFailed' : 'figures.menu.readyTitle', { title: r.title })}</b> ${r.status === 'failed' ? '' : t('figures.menu.readyText', { count: r.n })}</p>
      <div class="row"><a class="btn btn-primary btn-sm" href="/figures/worksheets/${r.id}">${t('figures.menu.readyOpen')}</a><button class="btn btn-sm" type="button" data-dismiss="${r.id}">${t('figures.menu.readyDismiss')}</button></div></div></div>`);
  await page(req, res, {
    title: t('figures.title'), active: 'tools', head: CSS, scripts: ['/js/figures.js'], bodyClass: 'fg-page',
    body: html`${await teachingTools(req, 'figures')}
      <header class="fg-hero"><span class="fg-logo" aria-hidden="true"><svg viewBox="0 0 40 40" width="40" height="40"><path d="M8 32 L32 8 L32 32 Z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/><path d="M25 32 v-7 h7" fill="none" stroke="currentColor" stroke-width="3"/></svg></span>
        <h1>${t('figures.title')}</h1></header>
      <p class="fg-lead">${t('figures.menu.pitch')}</p>
      <div class="fg-top">
        <section class="fg-build" aria-labelledby="fgd-h"><h2 id="fgd-h">${t('figures.menu.describeTitle')}</h2>${(await F.canDraft(u)) ? html`<p>${t('figures.menu.describeText')}</p>
          <form id="fgd-form" class="fgd-form" novalidate>
            <label class="sr-only" for="fgd-in">${t('figures.menu.describeLabel')}</label>
            <textarea class="fgd-in" id="fgd-in" name="text" rows="3" maxlength="1000" dir="auto" placeholder="${t('figures.menu.describeHint')}"></textarea>
            <div class="fgd-row"><div class="fgd-seg" role="radiogroup" aria-label="${t('figures.menu.makeA')}">
                <label><input type="radio" name="purpose" value="worksheet" checked><span>${t('figures.menu.worksheet')}</span></label>
                <label><input type="radio" name="purpose" value="test"><span>${t('figures.menu.test')}</span></label></div>
              <label class="fgd-grade"><span>${t('figures.menu.grade')}</span><select class="input input-sm" name="grade" id="fgd-grade"><option value="">${t('figures.menu.anyGrade')}</option>${['K', ...Array.from({ length: 12 }, (_, i) => String(i + 1))].map(g => html`<option value="${g}">${t('figures.menu.gradeN', { grade: g })}</option>`)}</select></label>
              <button class="btn btn-hot fgd-go" type="submit" id="fgd-go">${ico('✨', { size: 18 })} ${t('figures.menu.draftIt')}</button></div>
            <p class="fgd-err" id="fgd-err" role="alert" hidden></p>
            <p class="fgd-priv">${ico('🔒', { size: 16 })} ${t('figures.menu.privacy')}</p>
          </form>` : await planBox(req, u)}
          <p class="fgd-scratch"><a href="/figures/worksheets/new">${t('figures.menu.scratch')}</a> · <a href="/figures/tests/new">${t('figures.menu.blankTest')}</a></p></section>
        <section class="panel fg-minebox"><h2>${t('figures.menu.mine')}</h2>${readyNotes}${mine}<p class="small fg-seeall"><a href="${await libraryHref(u, 'type=worksheets')}">${t('myLibrary.seeAll')}</a></p></section>
      </div>
      <div class="fg-filters">
        <div class="chips fg-tabs" role="group" aria-label="${t('figures.menu.subjects')}">${tab('all', t('figures.menu.all'))}${F.SUBJECTS.map(s => tab(s, subjName(t, s)))}${SOON.map(s => tab(s, subjName(t, s), true))}</div>
        <div class="fg-row2"><div class="chips fg-grades" role="group" aria-label="${t('figures.menu.grades')}"><span class="fg-glabel">${t('figures.menu.grades')}</span>${F.GRADE_BANDS.map(g => html`<button class="chip" type="button" data-grade="${g}" aria-pressed="false">${t(`figures.grades.${g}`)}</button>`)}</div>
          <label class="fg-search"><span class="sr-only">${t('figures.menu.search')}</span><input class="input" type="search" id="fg-q" placeholder="${t('figures.menu.searchHint')}" autocomplete="off"></label></div>
      </div>
      ${sections}
      <p class="muted fg-none" id="fg-none" hidden>${t('figures.menu.nothing')}</p>`,
  });
});

router.get('/figures/thumb/:file', (req, res, next) => {
  const m = /^([A-Za-z]+)\.svg$/.exec(req.params.file || '');
  const lang = /^[a-zA-Z-]{2,8}$/.test(String(req.query.l || '')) ? String(req.query.l) : 'en';
  const svg = m && F.thumbnail(m[1], lang);
  if (!svg) return next();
  res.set({ 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'private, max-age=86400' }).send(svg);
});

// ---------------------------------------------------------------- the reuse terms (plan rule 3, in plain teacher words)
// What a teacher may do with an exported figure, what the note in the file is (Oomba Figures' own words, OF.notice, the
// same text figures-export.js stamps into a PNG), and what CC0 1.0 means. Behind the same gate as every Figures page
// while the product is tested; it opens with it.
router.get('/figures/terms', async (req, res) => {
  const t = req.t, notice = F.kitFor().notice, CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';
  const li = keys => html`<ul class="fg-terms-list">${keys.map(k => html`<li>${t(`figures.terms.${k}`)}</li>`)}</ul>`;
  await page(req, res, {
    title: t('figures.terms.title'), active: 'tools', head: CSS, bodyClass: 'fg-page',
    body: html`${await teachingTools(req, 'figures')}
      ${crumbs(t, [['/figures', t('figures.title')], [null, t('figures.terms.crumb')]])}
      <article class="fg-terms">
        <header class="fg-terms-hero"><h1>${t('figures.terms.title')}</h1><p class="fg-lead">${t('figures.terms.lead')}</p></header>
        <section class="panel fg-terms-can" aria-labelledby="fg-t-can"><h2 id="fg-t-can">✓ ${t('figures.terms.canTitle')}</h2>${li(['can1', 'can2', 'can3', 'can4', 'can5'])}</section>
        <section class="panel" aria-labelledby="fg-t-note"><h2 id="fg-t-note">${t('figures.terms.noticeTitle')}</h2><p>${t('figures.terms.noticeText')}</p>
          <blockquote class="fg-terms-notice" lang="en" dir="ltr" id="fg-notice">${notice}</blockquote><p>${t('figures.terms.noticeMeans')}</p></section>
        <section class="panel" aria-labelledby="fg-t-cc0"><h2 id="fg-t-cc0">${t('figures.terms.cc0Title')}</h2><p>${t('figures.terms.cc0Text')}</p>
          <p><a href="${CC0}" rel="noopener" target="_blank">${t('figures.terms.cc0Link')}</a></p></section>
        <section class="panel" aria-labelledby="fg-t-yours"><h2 id="fg-t-yours">${t('figures.terms.yoursTitle')}</h2><p>${t('figures.terms.yoursText')}</p></section>
        <section class="panel" aria-labelledby="fg-t-care"><h2 id="fg-t-care">${t('figures.terms.careTitle')}</h2>${li(['care1', 'care2'])}<p>${t('figures.terms.care3')} <a href="/terms">${t('figures.terms.siteTerms')}</a></p></section>
        <p><a class="btn btn-primary" href="/figures">${t('figures.terms.back')}</a></p>
      </article>`,
  });
});

// ---------------------------------------------------------------- the worksheet builder and its print page
async function builder(req, res, w, { purpose = w ? w.purpose : 'worksheet' } = {}) {
  const t = req.t, u = req.user;
  const kinds = F.KINDS.map(K => ({ id: K.id, name: kindName(t, K.id), subject: K.subject, gen: K.gens.length > 0 }));
  // A lesson set goes back to its lesson (Save to lesson); a test and a worksheet assign to a class.
  const lesson = await FS.lessonOfSet(u, w);
  const test = purpose === 'test';
  const crumb = lesson ? [[`/teach/lessons/${lesson.id}`, lesson.title], [null, t('figures.sheet.crumbLesson')]] : [['/figures', t('figures.title')], [null, t(test ? 'figures.sheet.crumbTest' : 'figures.sheet.crumb')]];
  await page(req, res, {
    title: w ? w.title : t(test ? 'figures.sheet.newTest' : 'figures.sheet.newTitle'), active: 'tools', head: CHAT_CSS, scripts: ['/js/figures-sheet.js'], bodyClass: 'fg-page',
    body: html`${await teachingTools(req, 'figures')}
      ${crumbs(t, crumb)}
      ${jsonData('fg-sheet', { id: w ? w.id : null, purpose,
        // The worksheet itself, so the first paint shows its real title and questions (chat audit 3: a blank "Untitled
        // worksheet / No questions yet" showed while it loaded).
        worksheet: w ? await view(req, w.id) : null, lesson, ai: await F.aiPref(u), startAi: req.query.ai === '1', kinds,
        // Oomba drafting here is the Teacher plan's (services/teacher-tools.js toolAccess): without it, the Oomba button
        // says so and links to /plans, and "Ask Oomba about this" is left out (no dead buttons).
        ...((await F.canDraft(u)) ? {} : { aiPlan: { href: (await planLink(u, F.on())) || '' } }), subjects: Object.fromEntries(F.SUBJECTS.map(s => [s, subjName(t, s)])), untitled: t(test ? 'figures.sheet.untitledTest' : 'figures.sheet.untitled'),
        classes: lesson ? [] : (await FS.classesFor(u)).map(c => ({ id: c.id, name: c.name, school: c.school_name || '' })) })}
      <div id="fg-sheet-app" class="fg-sheet"><p class="muted">${t('figures.loading')}</p></div>`,
  });
}
router.get('/figures/worksheets/new', async (req, res) => await builder(req, res, null));
router.get('/figures/tests/new', async (req, res) => await builder(req, res, null, { purpose: 'test' }));
router.get('/figures/worksheets/:id', async (req, res, next) => { const w = await F.ownWorksheet(req.user, req.params.id); return w ? await builder(req, res, w) : next(); });
router.get('/figures/worksheets/:id/print', async (req, res, next) => {
  const w = await F.ownWorksheet(req.user, req.params.id); if (!w) return next();
  const t = req.t, key = req.query.key === '1', info = localeInfo(req.locale);
  const frag = F.printHtml(w, await F.itemsOf(w.id), { t, lang: req.locale || 'en', dir: info.dir, key });
  await page(req, res, {
    title: key ? t('figures.print.keyTitle', { title: w.title }) : w.title, active: 'tools', head: CSS, scripts: ['/js/figures-print.js'], bodyClass: 'fg-page fg-printpage',
    body: html`<div class="fg-printbar noprint">${crumbs(t, [['/figures', t('figures.title')], [`/figures/worksheets/${w.id}`, w.title], [null, t('figures.print.crumb')]])}
      <div class="row"><a class="chip${key ? '' : ' on'}" href="?key=0">${t('figures.print.sheetOnly')}</a><a class="chip${key ? ' on' : ''}" href="?key=1">${t('figures.print.withKey')}</a>
      <button class="btn btn-primary" type="button" data-print>🖨️ ${t('figures.print.print')}</button></div></div>${raw(frag)}`,
  });
});

// ---------------------------------------------------------------- the editor (one page for every kind)
router.get('/figures/:kind', async (req, res, next) => {
  const K = F.kindOf(req.params.kind); if (!K) return next();
  const t = req.t, u = req.user;
  let start = null;
  const w = req.query.ws ? await F.ownWorksheet(u, req.query.ws) : null;
  const it = w ? (await F.itemsOf(w.id)).find(x => x.id === req.query.item && x.kind === K.id) : null;
  if (it) start = { data: it.data, hide: it.hide, question: it.question, answerKey: it.answerKey, gen: it.gen, seed: it.seed, ws: w.id, item: it.id, wsTitle: w.title, answerType: it.answerType, choices: it.choices, correct: it.correct };
  else if (req.query.d) { const d = decodeData(req.query.d); const c = d ? F.cleanData(d) : null; if (c && c.data) start = { data: c.data }; }
  const presets = K.presets.map((d, i) => ({ name: t('figures.editor.example', { n: i + 1 }), data: d }));
  await page(req, res, {
    title: kindName(t, K.id), active: 'tools', bodyClass: 'fg-page', scripts: ['/js/figures-editor.js'],
    head: raw(`${CSS}\n${figTag('oomba-figures', F.OF_VERSION, { kinds: [K.id] })}`),
    body: html`${await teachingTools(req, 'figures')}
      ${crumbs(t, [['/figures', t('figures.title')], [`/figures#${K.subject}`, subjName(t, K.subject)], [null, kindName(t, K.id)]])}
      ${jsonData('fg-editor', { kind: K, name: kindName(t, K.id), presets, mine: await F.listPresets(u, K.id), sheets: (await F.listWorksheets(u)).map(x => ({ id: x.id, title: x.title, n: x.n })), start, version: F.OF_VERSION, untitled: t('figures.sheet.untitled') })}
      <div id="fg-editor-app" class="fg-editor" data-kind="${K.id}"><h1>${kindName(t, K.id)}</h1><p class="muted">${t('figures.loading')}</p></div>`,
  });
});

// ---------------------------------------------------------------- APIs
const view = async (req, id) => {
  const w = await F.worksheetView(req.user, id, { lang: req.locale || 'en' }); if (!w) return null;
  const row = await F.ownWorksheet(req.user, id), items = await F.itemsOf(id), info = localeInfo(req.locale);
  const opts = { t: req.t, lang: req.locale || 'en', dir: info.dir };
  return { ...w, preview: { sheet: F.printHtml(row, items, opts), key: F.printHtml(row, items, { ...opts, sheet: false, key: true }) } };
};
const sendSheet = async (req, res, r) => (r.ok ? res.json({ ok: true, worksheet: await view(req, r.id) }) : fail(req, res, r));
router.get('/api/figures/state', async (req, res) => res.json({ role: req.figRole, worksheets: await F.listWorksheets(req.user), ai: await F.aiPref(req.user) }));
router.post('/api/figures/gen', rateLimit('figures-gen', 900, 3600e3), async (req, res) => {
  const b = body(req), K = F.kindOf(b.kind);
  const gid = typeof b.gen === 'string' && F.genOf(b.gen) ? b.gen : K && K.gens.length ? K.gens[Math.floor(Math.random() * K.gens.length)].id : null;
  if (!gid) return fail(req, res, { code: 'noGen' });
  const seed = Number.isInteger(b.seed) && b.seed > 0 && b.seed < 1e9 ? b.seed : F.newSeed();
  // The words: the language of the worksheet the editor was opened from (ws), else the page's.
  const ws = typeof b.ws === 'string' ? await F.ownWorksheet(req.user, b.ws) : null, lang = ws ? ws.lang : F.genLang(req.locale);
  // A saved question's figure ({ gen, seed, data }, the editor opened from a worksheet): what its generator dealt for it,
  // an earlier definition (PAST_GENS) included, the same lookup the server uses when it saves (F.dealtFor).
  const saved = b.gen === gid && b.data && typeof b.data === 'object' && !Array.isArray(b.data) ? b.data : undefined;
  const g = saved ? F.dealtFor(gid, seed, saved, undefined, lang) : F.generate(gid, seed, undefined, null, lang);
  return g ? res.json({ ok: true, gen: gid, seed, ...g }) : fail(req, res, { code: 'noGen' });
});
router.get('/api/figures/presets/:kind', async (req, res) => res.json({ ok: true, presets: await F.listPresets(req.user, req.params.kind) }));
router.post('/api/figures/presets', rateLimit('figures-preset', 120, 3600e3), async (req, res) => { const r = await F.savePreset(req.user, body(req)); return r.ok ? res.json(r) : fail(req, res, r); });
router.post('/api/figures/presets/:id/delete', async (req, res) => { const r = await F.deletePreset(req.user, req.params.id); return r.ok ? res.json(r) : fail(req, res, r); });
router.post('/api/figures/prefs', async (req, res) => { const r = await F.setAiPref(req.user, !!body(req).ai); return r.ok ? res.json(r) : fail(req, res, r); });

// The browser makes a worksheet or a test; a lesson set is made only from its lesson's step form (routes/lessons.js).
router.post('/api/figures/worksheets', rateLimit('figures-save', 300, 3600e3), async (req, res) => { const b = body(req); await sendSheet(req, res, await F.createWorksheet(req.user, { title: b.title, grade: b.grade, items: b.items, purpose: b.purpose === 'test' ? 'test' : 'worksheet', lang: F.genLang(req.locale) })); });
router.get('/api/figures/worksheets/:id', async (req, res) => { const w = await view(req, req.params.id); return w ? res.json({ ok: true, worksheet: w }) : fail(req, res, { code: 'notFound' }); });
router.post('/api/figures/worksheets/:id', rateLimit('figures-save', 300, 3600e3), async (req, res) => await sendSheet(req, res, await F.updateWorksheet(req.user, req.params.id, body(req))));
router.post('/api/figures/worksheets/:id/delete', async (req, res) => { const r = await F.deleteWorksheet(req.user, req.params.id); return r.ok ? res.json(r) : fail(req, res, r); });
router.post('/api/figures/worksheets/:id/items', rateLimit('figures-save', 300, 3600e3), async (req, res) => {
  const b = body(req), raw0 = b.item && typeof b.item === 'object' ? b.item : F.starterItem(b.kind);
  if (!raw0) return fail(req, res, { code: 'badKind' });
  await sendSheet(req, res, await F.addItem(req.user, req.params.id, raw0));
});
router.post('/api/figures/worksheets/:id/items/:item', rateLimit('figures-save', 300, 3600e3), async (req, res) => await sendSheet(req, res, await F.updateItem(req.user, req.params.id, req.params.item, body(req))));
router.post('/api/figures/worksheets/:id/items/:item/delete', async (req, res) => await sendSheet(req, res, await F.deleteItem(req.user, req.params.id, req.params.item)));
router.post('/api/figures/worksheets/:id/items/:item/move', async (req, res) => await sendSheet(req, res, await F.moveItem(req.user, req.params.id, req.params.item, body(req).dir === 'up' ? 'up' : 'down')));
router.post('/api/figures/worksheets/:id/items/:item/swap', rateLimit('figures-gen', 900, 3600e3), async (req, res) => await sendSheet(req, res, await F.swapItem(req.user, req.params.id, req.params.item, body(req).kind)));
router.post('/api/figures/worksheets/:id/save-to-lesson', rateLimit('figures-assign', 60, 3600e3), async (req, res) => {
  const r = await FS.saveToLesson(req.user, req.params.id);
  if (!r.ok) {
    if (ASSIGN_ERRORS.includes(r.code)) return res.status(400).json({ error: req.t(`figures.assign.errors.${r.code}`, { list: (r.questions || []).join(', ') }), code: r.code, ...(r.questions ? { questions: r.questions } : {}) });
    return fail(req, res, { code: 'notFound' });
  }
  res.json({ ok: true, lessonId: r.lesson.id, stepId: r.step.id, redirect: `/teach/lessons/${r.lesson.id}?figures=saved#steps` });
});
router.post('/api/figures/worksheets/:id/items/:item/regen', rateLimit('figures-gen', 900, 3600e3), async (req, res) => await sendSheet(req, res, await F.regenItem(req.user, req.params.id, req.params.item)));
router.post('/api/figures/worksheets/:id/assign', rateLimit('figures-assign', 60, 3600e3), async (req, res) => {
  const b = body(req);
  const r = await FS.assignWorksheet(req.user, req.params.id, b.classId, { opensAt: b.opensAt || null, dueAt: b.dueAt || null, showAnswers: b.showAnswers === true || b.showAnswers === 'on' || b.showAnswers === '1', students: Array.isArray(b.students) ? b.students.slice(0, 500).map(String) : [] });
  if (!r.ok) {
    if (ASSIGN_ERRORS.includes(r.code)) return res.status(400).json({ error: req.t(`figures.assign.errors.${r.code}`, { list: (r.questions || []).join(', ') }), code: r.code, ...(r.questions ? { questions: r.questions } : {}) });
    return fail(req, res, r.code === 'notFound' ? r : { code: 'notFound' });
  }
  const cl = r.classLesson;
  res.json({ ok: true, lessonId: r.lesson.id, classLessonId: cl.id, classId: cl.class_id, view: `/class/${cl.class_id}/lessons/${cl.id}`, progress: `/class/${cl.class_id}/progress/${cl.id}` });
});
// ---------------------------------------------------------------- Oomba (services/companion.js: one chat everywhere)
const CHAT_STATUS = { notFound: 404, chatBusy: 409, otherBusy: 409, notEmpty: 409, slow: 429 };
const CHAT_CODES = ['words', 'personal', 'brief', 'chatBusy', 'otherBusy', 'notFound', 'slow'];
const chatFail = (req, res, r) => res.status(CHAT_STATUS[r.code] || 400).json({ error: req.t(`js.companion.err.${CHAT_CODES.includes(r.code) ? r.code : 'other'}`), code: r.code });
router.post('/api/figures/start', rateLimit('figures-ai', 30, 3600e3), async (req, res) => {
  const b = body(req);
  const r = await CT.startFromPage(req.user, { kind: 'sheet', words: b.text, purpose: b.purpose === 'test' ? 'test' : b.purpose === 'worksheet' ? 'worksheet' : '', grade: b.grade, lang: req.locale || 'en', t: req.t });
  return r.ok ? res.json({ ok: true, chat: await CO.dress(req.user, r.chat, req.t) }) : chatFail(req, res, r);
});
router.post('/api/figures/worksheets/:id/ready/dismiss', async (req, res) => res.json(await CO.dismissSheet(req.user, req.params.id)));
// The old one-shot drafts (before Oomba's chat), retired: drafting with AI is in the Oomba chat now
// (services/companion-tools.js). A page still open from before gets a plain answer that says so; nothing is drafted.
router.post(['/api/figures/worksheets/:id/draft', '/api/figures/worksheets/:id/draft-test'], (req, res) => res.status(410).json({ error: req.t('figures.errors.moved'), code: 'moved' }));

