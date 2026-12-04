// Study tools for students and kids (docs/decisions.md "Students: Home, Study tools, Me (30 Nov)"): the students'
// counterpart of Teaching tools (routes/tools-home.js), with the same look. Only tools a student can already use today,
// each through its own way in; nothing teacher-only, and no new student versions.
//   GET /study            Make: Build an activity (the Builder's setup steps, /build/new; its safety screening as it is),
//                         then each tool a student may use: Story Builder (only while STORY_BUILDER is on), My notebook
//                         (services/notebook.js canUse), Flashcards, Crossword, Mistake Hunt, Manipulatives (only for a
//                         student whose teacher has it: services/manipulatives.js roleOf 'student'), Algebra Builder and
//                         Typing Zoo (each while the activity is on: services/game-focus.js), then a preview of My
//                         activities (the newest few they made, with Edit and Play, how many are building or ready,
//                         and See all)
//   GET /study/mine       My activities: Build's shelf (routes/game-shelf.js, the context routes/studio.js
//                         buildShelfCtx gives Build), its folders (?folder=) kept at this address
// /build and its views send students and kids to /study/mine (routes/studio.js). Grown-ups keep Build, staff Teaching
// tools; both are sent there from here.
import { Router } from 'express';
import { html, raw } from '../views/html.js';
import { ico } from '../views/icon.js';
import { page, VERSION, shellFor, kidShell } from '../views/layout.js';
import { coverArt } from '../views/components.js';
import { requireBuilder } from '../auth.js';
import * as S from '../services/schools.js';
import * as games from '../services/games.js';
import * as M from '../services/manipulatives.js';
import * as NB from '../services/notebook.js';
import { slugHidden } from '../services/game-focus.js';
import { config } from '../config.js';
import { buildShelfCtx } from './studio.js';
import { buildStatus } from '../builder/turns.js';
import { shelf, shelfRedirect, shelfReply } from './game-shelf.js';

export const router = Router();
export const STUDY = '/study', MINE = '/study/mine';
/** Who has Study tools: students and kids (views/layout.js kidShell). */
export const studyFor = async u => !!u && !u.is_guest && kidShell(await shellFor(u));
const elsewhere = async (req, res) => res.redirect(302, (await S.isSchoolStaff(req.user)) ? '/tools' : '/build');

// The tools' small pictures, in Teaching tools' style (24px line icons on a tile of their own color).
const SVG = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  story: '<path d="M4 5a2 2 0 012-2h12v18H6a2 2 0 01-2-2z"/><path d="M8 7h6"/>',
  notebook: '<path d="M5 3h12a2 2 0 012 2v16H7a2 2 0 01-2-2z"/><path d="M9 7h6M9 11h6"/>',
  flashcards: '<rect x="3" y="7" width="14" height="12" rx="2"/><path d="M7 4h12a2 2 0 012 2v9"/>',
  crossword: '<rect x="3" y="3" width="6" height="6"/><rect x="9" y="3" width="6" height="6"/><rect x="9" y="9" width="6" height="6"/><rect x="9" y="15" width="6" height="6"/><rect x="15" y="9" width="6" height="6"/>',
  mistakeHunt: '<path d="M4 7h10M4 12h16M4 17h8"/><circle cx="18" cy="17" r="3"/>',
  manip: '<path d="M3 8h18M3 16h18"/><circle cx="7" cy="8" r="2" fill="currentColor"/><circle cx="11" cy="8" r="2" fill="currentColor"/><circle cx="7" cy="16" r="2" fill="currentColor"/>',
  algebra: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="3" width="3" height="8" rx="1"/><rect x="13" y="13" width="3" height="3" rx=".5"/><path d="M3 17h8M7 13v8"/>',
  typing: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
};
const svg = (k, size = 26) => raw(`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${k === 'plus' ? 3 : 2.2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${SVG[k]}</svg>`);

/** The activities a student plays on their own as tools (their play page: /play/<slug>), in order. */
export const STUDY_GAMES = Object.freeze([['flashcards', 'flashcards', 'soft'], ['crossword', 'crossword', 'soft'], ['mistakeHunt', 'mistake-hunt', 'bad'], ['algebra', 'algebra-builder', 'mint'], ['typing', 'typing-zoo', 'sparksoft']]);
/** The tool cards this student gets: [{ key, name, href | nb, tile }]. */
export async function studyTools(u, t, locale) {
  const game = async slug => { const g = await games.getGameBySlug(slug); return g && !slugHidden(slug) ? games.localizeGame(g, locale).title : null; };
  const list = [
    config.storyBuilder && { key: 'story', name: t('study.cards.story.name'), href: '/stories/new', tile: 'spark' },
    (await NB.canUse(u)) && { key: 'notebook', name: t('study.cards.notebook.name'), nb: true, tile: 'mint' },
    ...(await Promise.all(
      STUDY_GAMES.slice(0, 3).map(async ([key, slug, tile]) => { const name = await game(slug); return name && { key, name, href: `/play/${slug}`, tile }; })
    )),
    (await M.roleOf(u)) === 'student' && { key: 'manip', name: t('figures.tools.manipulatives'), href: '/manipulatives', tile: 'spark' },
    ...(await Promise.all(
      STUDY_GAMES.slice(3).map(async ([key, slug, tile]) => { const name = await game(slug); return name && { key, name, href: `/play/${slug}`, tile }; })
    )),
  ];
  return list.filter(Boolean);
}

function head(req, tab) {
  const t = req.t;
  const tabs = [['make', STUDY, t('study.tabs.make')], ['mine', MINE, t('study.tabs.mine')]];
  return html`<div class="tls-head"><div class="tls-title"><h1>${t('nav.study')}</h1><p class="tls-lead">${t('study.lead')}</p></div>
    <nav class="seg tls-tabs" aria-label="${t('nav.study')}">${tabs.map(([k, href, label]) => html`<a href="${href}" data-study-tab="${k}"${k === tab ? raw(' aria-current="page"') : ''}>${label}</a>`)}</nav></div>`;
}
const CSS = raw(`<link rel="stylesheet" href="/css/studio.css?v=${VERSION}"><link rel="stylesheet" href="/css/tools-home.css?v=${VERSION}"><link rel="stylesheet" href="/css/kid-home.css?v=${VERSION}">`);

router.get(STUDY, requireBuilder, async (req, res) => {
  const t = req.t, u = req.user;
  if (!(await studyFor(u))) return await elsewhere(req, res);
  const cards = (await studyTools(u, t, req.locale)).map(c => html`<article class="tls-tool" data-tool="${c.key}">
      <span class="tls-ico tls-ico-${c.tile}">${svg(c.key)}</span>
      <h3 class="tls-name" dir="auto">${c.name}</h3>
      <p class="tls-desc">${t(`study.cards.${c.key}.desc`)}</p>
      ${c.nb ? html`<button class="btn btn-primary tls-go" type="button" data-nb-open aria-controls="nb" aria-expanded="false">${t('study.cards.notebook.go')}</button>` : html`<a class="btn btn-primary tls-go" href="${c.href}">${t(`study.cards.${c.key}.go`)}</a>`}</article>`);
  const mine = await games.myGames(u.id, 3, { started: true });
  // What the Builder is doing (as Me's My activities tile said): how many are building, and how many are ready.
  const news = [...(await buildStatus(u.id)).values()], nb = news.filter(x => x === 'building').length, nr = news.filter(x => x === 'ready').length;
  const status = [nb && t('me.tiles.building', { count: nb }), nr && t('me.tiles.ready', { count: nr })].filter(Boolean).join(' · ');
  const row = async g => html`<li class="tls-row" data-kind="game">
      <a class="ml-cover" href="/studio/${g.id}" tabindex="-1" aria-hidden="true">${await coverArt(g, 'ml-thumb', { draft: !g.published_version_id })}</a>
      <span class="tls-row-t"><a class="tls-row-name" href="/studio/${g.id}" dir="auto">${g.title}</a><span class="tls-row-sub">${t(g.published_version_id ? (g.visibility === 'class' ? 'study.mine.shared' : 'study.mine.published') : 'study.mine.draft')} · ${t('myLibrary.changed', { when: req.fmt.ago(g.updated_at) })}</span></span>
      <span class="tls-row-acts"><a class="btn" href="/studio/${g.id}">${ico('✏️', { size: 18 })} ${t('game.edit')}<span class="sr-only">: ${g.title}</span></a>${g.published_version_id || g.current_version_id ? html`<a class="btn btn-primary" href="/g/${g.slug}">▶ ${t('game.play')}<span class="sr-only">: ${g.title}</span></a>` : ''}</span></li>`;
  const body = html`${head(req, 'make')}
    <section class="tls-make st-tools" aria-label="${t('study.tabs.make')}"><div class="tls-grid">
      <a class="tls-build" href="/build/new"><span class="tls-build-plus">${svg('plus', 32)}</span><span class="tls-build-t"><span class="tls-name">${t('study.build.title')}</span><span class="tls-build-d">${t('study.build.text')}</span></span></a>
      ${cards}</div></section>
    <section class="panel tls-lib" aria-labelledby="st-mine-h"><div class="tls-lib-head"><h2 id="st-mine-h">${t('study.tabs.mine')}</h2>${status ? html`<span class="small muted st-status" id="st-status">${status}</span>` : ''}<a class="tls-seeall" href="${MINE}">${t('toolsHome.recent.seeAll')}</a></div>
      ${mine.length ? html`<ul class="tls-rows">${await Promise.all(mine.map(row))}</ul>` : html`<p class="muted tls-none">${t('study.mine.empty')}</p>`}</section>`;
  res.set('Cache-Control', 'private, no-store');
  await page(req, res, { title: t('nav.study'), active: 'study', head: CSS, body });
});

router.get(MINE, requireBuilder, async (req, res) => {
  const t = req.t;
  if (!(await studyFor(req.user))) return await elsewhere(req, res);
  const ctx = { ...(await buildShelfCtx(req, MINE)), top: '' };
  if (shelfRedirect(req, res, ctx) || (await shelfReply(req, res, ctx))) return;
  await page(req, res, { title: t('study.tabs.mine'), active: 'study', head: CSS, body: html`${head(req, 'mine')}${await shelf(req, ctx)}`, scripts: ['/js/build.js', '/js/shelf.js'] });
});
