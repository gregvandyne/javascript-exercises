// Teaching tools (/tools): the one place school staff make things, in place of a Build tab (docs/decisions.md "Teaching
// tools holds Build and My library"). The teacher's top bar is Classroom · Teaching tools (views/layout.js
// shellFor); kids, students, grown-ups and the signed-out keep their own Build tab and /build.
//   GET /tools                     Make: "Build your own activity or lesson" (the Builder's setup steps, /build/new), one
//                                  card per tool with its own way in, and a preview of My library (search, the type
//                                  chips, the newest few with Open and Assign, See all)
//   GET /tools?view=library&...    My library: the shelf exactly as Build drew it (routes/game-shelf.js, the same context:
//                                  routes/studio.js buildShelfCtx), its filters, search and collections (?folder=) kept
//   GET /tools?view=oomba&...      Find Oomba lessons: the shelf's Find Oomba side, its filters kept
// The tab is in the address, so a reload, Back and a shared link keep it; the shelf's own links (public/js/shelf.js)
// swap its right side in place and keep the tabs in step. /build (and its views) redirect here for staff
// (routes/studio.js), and /teach/lessons opens My library (routes/lessons.js).
import { Router } from 'express';
import { html, raw } from '../views/html.js';
import { ico } from '../views/icon.js';
import { page, VERSION } from '../views/layout.js';
import { coverArt } from '../views/components.js';
import { requireUser } from '../auth.js';
import * as S from '../services/schools.js';
import * as ML from '../services/my-library.js';
import * as games from '../services/games.js';
import * as M from '../services/manipulatives.js';
import { freeToolAccess } from '../services/teacher-tools.js';
import { liveOn } from '../services/classlive-sessions.js';
import { canHost as liveCanHost } from '../services/classlive-access.js';
import { slugHidden, openHubs } from '../services/game-focus.js';
import { HUBS, COLLECTIONS, hubBySlug } from '../learn.js';
import { config } from '../config.js';
import { buildShelfCtx } from './studio.js';
import { shelf, shelfRedirect, shelfReply } from './game-shelf.js';
import { toSchoolStep } from './figures.js';
import * as TD from '../services/teacher-decks.js';
import { fluencyFor } from '../services/reading-fluency.js';

export const router = Router();

/** Who has Teaching tools: school staff (everyone else keeps Build). */
export const toolsHomeFor = async u => !!u && !u.is_guest && !u.banned && (await S.isSchoolStaff(u));
/** The tab an address opens: Make, My library (its list and its collections) or Find Oomba lessons. */
export function tabOf(query = {}) {
  const v = String(query.view || '');
  if (v === 'oomba') return 'oomba';
  return v === 'library' || v === 'all' || query.folder ? 'library' : 'make';
}

// The tools' small pictures (24px line icons in Ink, on a tile of their own color; the mockup's).
const SVG = {
  figures: '<path d="M4 20L18 6v14z"/><path d="M14 20v-4h4"/>',
  manip: '<path d="M3 8h18M3 16h18"/><circle cx="7" cy="8" r="2" fill="currentColor"/><circle cx="11" cy="8" r="2" fill="currentColor"/><circle cx="7" cy="16" r="2" fill="currentColor"/>',
  crossword: '<rect x="3" y="3" width="6" height="6"/><rect x="9" y="3" width="6" height="6"/><rect x="9" y="9" width="6" height="6"/><rect x="9" y="15" width="6" height="6"/><rect x="15" y="9" width="6" height="6"/>',
  mistakeHunt: '<path d="M4 7h10M4 12h16M4 17h8"/><circle cx="18" cy="17" r="3"/>',
  typing: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  flashcards: '<rect x="3" y="7" width="14" height="12" rx="2"/><path d="M7 4h12a2 2 0 012 2v9"/>',
  fractionLab: '<circle cx="12" cy="12" r="9"/><path d="M12 3v9l6.4 6.4M12 12H3"/>',
  science: '<path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7 15h10"/>',
  mathLab: '<path d="M4 20h16M4 20V4M4 16l5-5 4 3 6-7"/>',
  liveQuestions: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2"/><path d="M12 17h.01"/>',
  readingFluency: '<path d="M3 5h6a3 3 0 013 3v12a2 2 0 00-2-2H3z"/><path d="M21 5h-6a3 3 0 00-3 3v12a2 2 0 012-2h7z"/>',
  slides: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8M7 12l3-3 2 2 4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
const svg = (k, size = 26) => raw(`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${k === 'plus' ? 3 : 2.2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${SVG[k]}</svg>`);

/**
 * The tools on Make, each with its own way in (the create entry point each tool already has):
 *   Figures        /figures/worksheets/new (the worksheet builder, as the Figures menu's "Start from scratch")
 *   Manipulatives  /manipulatives (its boards; a new board starts there)
 *   Crossword, Mistake Hunt, Typing Zoo, Flashcards, Fraction Lab: the game itself (/play/<slug>), whose first screen has its own
 *                  "Make your own" builder for teachers (Make a crossword, Make a passage set, Write a lesson, Make a
 *                  set: BRB.canMake). None of them opens straight into its builder from an address.
 *   Live game questions  /live/sets (My question sets) and /teach/make (Turn your notes into a lesson): live games
 *                  start in a class's Hub, so their questions are made here (docs/decisions.md "Live games start in the
 *                  Hub"). Only while Oomba Live is on.
 *   Slides         /decks/new (a blank deck's editor: routes/teacher-decks.js; docs/decisions.md "Teacher decks (4 Dec 2026)")
 *   Science, Math Lab  /learn/science, /learn/math-lab (learn.js COLLECTIONS: the hands-on activities' subject pages)
 *   Reading fluency  /teach/reading-fluency (routes/reading-fluency.js): only while READING_FLUENCY is on, for the staff
 *                  the tool lets in (services/reading-fluency.js fluencyFor).
 * A tool is left out where its switch is off (FIGURES=0, MANIPULATIVES=0) or the game is hidden (services/game-focus.js).
 */
async function toolCards(req) {
  const t = req.t, u = req.user;
  const game = async slug => { const g = await games.getGameBySlug(slug); return g && !slugHidden(slug) ? games.localizeGame(g, req.locale).title : null; };
  const list = [
    (await freeToolAccess(u, config.figures)) && { key: 'figures', name: t('figures.tools.figures'), href: '/figures/worksheets/new', tile: 'mint' },
    (await M.canHost(u)) && { key: 'manip', name: t('figures.tools.manipulatives'), href: '/manipulatives', tile: 'spark' },
    (await TD.canMake(u)) && { key: 'slides', name: t('toolsHome.cards.slides.name'), href: '/decks/new', tile: 'sparksoft' },
    ...(await Promise.all(
      [['crossword', 'crossword', 'soft'], ['mistakeHunt', 'mistake-hunt', 'bad'], ['typing', 'typing-zoo', 'sparksoft'], ['flashcards', 'flashcards', 'soft'], ['fractionLab', 'fraction-lab', 'mint']]
        .map(async ([key, slug, tile]) => { const name = await game(slug); return name && { key, name, href: `/play/${slug}`, tile }; })
    )),
    // Science and Math Lab (learn.js COLLECTIONS): each opens its subject page, once it has an activity to show.
    ...COLLECTIONS.map(c => hubBySlug(c.hub)).filter(h => h && openHubs(HUBS).includes(h)).map(h => ({ key: h.key, name: t(`learn.hubs.${h.key}.name`), href: `/learn/${h.slug}`, tile: 'mint' })),
    (await fluencyFor(u)) && { key: 'readingFluency', name: t('toolsHome.cards.readingFluency.name'), href: '/teach/reading-fluency', tile: 'mint' },
    liveOn() && (await liveCanHost(u)) && { key: 'liveQuestions', name: t('toolsHome.cards.liveQuestions.name'), href: '/live/sets', tile: 'spark', more: { href: '/teach/make', label: t('live.make.title') } },
  ].filter(Boolean);
  return list.map(c => html`<article class="tls-tool" data-tool="${c.key}">
      <span class="tls-ico tls-ico-${c.tile}">${svg(c.key)}</span>
      <h3 class="tls-name" dir="auto">${c.name}</h3>
      <p class="tls-desc">${t(`toolsHome.cards.${c.key}.desc`)}</p>
      <a class="btn btn-primary tls-go" href="${c.href}">${t(`toolsHome.cards.${c.key}.go`)}</a>${c.more ? html`<a class="tls-more small" href="${c.more.href}">${c.more.label}</a>` : ''}</article>`);
}

/** My library's preview on Make: its search and type chips (both open the My library tab), the newest few things with
 *  Open and Assign (its own Assign page, or the thing's page, which has its Assign), and See all. */
async function libraryPreview(req) {
  const t = req.t, u = req.user;
  const r = await ML.libraryOf(u, { type: 'all', limit: 5, t, locale: req.locale });
  const libHref = type => (type && type !== 'all' ? `/tools?view=library&type=${encodeURIComponent(type)}` : '/tools?view=library');
  const cover = async it => (it.kind === 'game' ? await coverArt(it.row, 'ml-thumb', { draft: !it.readOnly && !it.row.published_version_id }) : it.kind === 'activity' ? await coverArt({ source: 'seed', slug: it.row.slug, icon: it.row.icon, cover: it.row.cover }, 'ml-thumb')
      : html`<span class="ml-ico ml-k-${it.kind}">${ico(it.icon, { size: 30 })}</span>`);
  const row = async it => html`<li class="tls-row" data-kind="${it.kind}">
      <a class="ml-cover" href="${it.openHref}" tabindex="-1" aria-hidden="true">${await cover(it)}</a>
      <span class="tls-row-t"><a class="tls-row-name" href="${it.openHref}" dir="auto">${it.title}</a><span class="tls-row-sub" dir="auto">${[it.subtitle, t('myLibrary.changed', { when: req.fmt.ago(it.updatedAt) })].filter(Boolean).join(' · ')}</span></span>
      <span class="tls-row-acts"><a class="btn" href="${it.openHref}">${t('toolsHome.recent.open')}<span class="sr-only">: ${it.title}</span></a>${it.assignable ? html`<a class="btn btn-primary" href="${it.assignHref || it.openHref}">${t('folders.assign')}<span class="sr-only">: ${it.title}</span></a>` : ''}</span></li>`;
  return html`<section class="panel tls-lib" aria-labelledby="tls-lib-h">
    <div class="tls-lib-head"><h2 id="tls-lib-h">${t('myLibrary.title')}</h2>
      <form class="tls-lib-q" method="get" action="/tools" role="search"><input type="hidden" name="view" value="library">
        <label class="sr-only" for="tls-q">${t('myLibrary.search')}</label>
        <input class="input" id="tls-q" type="search" name="q" placeholder="${t('myLibrary.search')}" autocomplete="off" enterkeyhint="search"></form>
      <a class="tls-seeall" href="/tools?view=library">${t('toolsHome.recent.seeAll')}</a></div>
    <div class="chips tls-chips" role="group" aria-label="${t('myLibrary.filters')}">${r.filters.map(f => html`<a class="chip${f.key === 'all' ? ' on' : ''}" href="${libHref(f.key)}">${t(`myLibrary.types.${f.key}`)}</a>`)}</div>
    ${r.items.length ? html`<ul class="tls-rows">${await Promise.all(r.items.map(row))}</ul>` : html`<p class="muted tls-none">${t('toolsHome.recent.empty')}</p>`}
  </section>`;
}

router.get('/tools', requireUser, async (req, res) => {
  const t = req.t, u = req.user;
  if (!(await toolsHomeFor(u))) {
    // A teacher account with no school yet: the sign-up's school step, as the tools themselves (routes/figures.js).
    if (await toSchoolStep(req, res)) return;
    const qs = new URLSearchParams(Object.entries(req.query).filter(([, v]) => typeof v === 'string')).toString();
    return res.redirect(302, qs ? `/build?${qs}` : '/build');
  }
  const tab = tabOf(req.query);
  const tabs = [['make', '/tools', t('toolsHome.tabs.make')], ['library', '/tools?view=library', t('myLibrary.title')], ['oomba', '/tools?view=oomba', t('folders.findOomba')]];
  const head = html`<div class="tls-head"><div class="tls-title"><h1>${t('nav.tools')}</h1><p class="tls-lead">${t('toolsHome.lead')}</p></div>
    <nav class="seg tls-tabs" aria-label="${t('nav.tools')}">${tabs.map(([k, href, label]) => html`<a href="${href}" data-tools-tab="${k}"${k === tab ? raw(' aria-current="page"') : ''}>${label}</a>`)}</nav></div>`;
  const css = raw(`<link rel="stylesheet" href="/css/studio.css?v=${VERSION}"><link rel="stylesheet" href="/css/tools-home.css?v=${VERSION}">`);
  const opts = { title: t('nav.tools'), active: 'tools', head: css };
  if (tab === 'make') {
    const body = html`${head}
      <section class="tls-make" aria-label="${t('toolsHome.tabs.make')}"><div class="tls-grid">
        <a class="tls-build" href="/build/new"><span class="tls-build-plus">${svg('plus', 32)}</span><span class="tls-build-t"><span class="tls-name">${t('toolsHome.build.title')}</span><span class="tls-build-d">${t('toolsHome.build.text')}</span></span></a>
        ${await toolCards(req)}</div></section>
      ${await libraryPreview(req)}`;
    return await page(req, res, { ...opts, body });
  }
  // My library and Find Oomba lessons: Build's shelf, at this address (its links and forms stay on /tools).
  const ctx = { ...(await buildShelfCtx(req, '/tools')), tabs: true };
  if (shelfRedirect(req, res, ctx) || (await shelfReply(req, res, ctx))) return;
  await page(req, res, { ...opts, body: html`${head}${await shelf(req, ctx)}`, scripts: ['/js/build.js', '/js/shelf.js'] });
});
