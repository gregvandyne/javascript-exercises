// Teacher decks (docs/plans/slides-and-diagrams.md 1.3; docs/decisions.md "Teacher decks (4 Dec 2026)"):
//   POST /api/decks                 a new deck (a title slide) -> { redirect: its editor }
//   GET  /decks/new                 Make slides (the Teaching tools card, My library's Make): a blank deck's editor
//   GET  /decks/:id/edit            the editor: the slides down the side, the slide's fields, its preview (public/js/deck-editor.js)
//   POST /api/decks/:id             save (work in progress saves; each problem listed) -> { thumbs, problems, title }
//   GET  /decks/:id                 the slideshow (arrow keys, full screen); framed in a Hub window with ?in=hr
//   GET  /api/decks/:id/pptx        what Download as PowerPoint needs (public/js/deck-download.js makeDeck): the slides in
//                                   services/deck-pptx.js's shape, each diagram's SVG, the theme of the brand that applies
//   POST /api/decks/:id/duplicate   a copy (My library's Duplicate)
//   POST /api/decks/:id/delete      My library's Delete
// Every deck is its owner's alone (services/teacher-decks.js deckOf): anyone else gets a 404. Free for every teacher
// (school staff and the platform admin). Nothing here goes to an AI. POSTs are same-origin only (csrfCheck in app.js).
import { Router } from 'express';
import { requireUser } from '../auth.js';
import { html, raw } from '../views/html.js';
import { page, notFound, VERSION } from '../views/layout.js';
import { ico } from '../views/icon.js';
import { rateLimit } from '../services/ratelimit.js';
import * as TD from '../services/teacher-decks.js';
import * as B from '../services/brands.js';
import { themeFor, themeSvg } from '../services/deck-theme.js';
import { LAYOUTS, LAYOUT_IDS, MAX_SLIDES, MAX_NOTES, MAX_TITLE, stepOf, blankSlide } from '../services/deck-format.js';
import { KINDS as DIAGRAM_KINDS, KIND_NAMES, makeDiagram } from '../services/make-diagram.js';
import { slideHtml, themeVars } from '../views/teacher-decks.js';
import { hrFrame } from '../services/hr-embed.js';

export const router = Router();
const limit = rateLimit('decks', 120, 60e3);
const CSS = raw(`<link rel="stylesheet" href="/css/teacher-decks.css?v=${VERSION}">`);
export const LAYOUT_ICONS = { title: '🏷️', idea: '💡', two: '◫', diagram: '📊', example: '✏️', turn: '🙋', words: '🔤', summary: '📌', check: '✅' };

/** The brand's look for the page (no logo bytes: the page loads the logo by its address). */
async function lookOf(u) {
  const b = await B.brandFor(u);
  return { theme: themeFor(b.brand), logo: b.brand && b.brand.logo ? `/${b.brand.logo}` : '' };
}
/** A problem (services/deck-format.js DeckError) in the page's language. */
export function problemText(t, e) {
  const field = e.at && e.at.field ? (() => { const [k, n] = e.at.field.split(' '); const name = t(`decks.field.${k}`); return n ? `${name} ${n}` : name; })() : '';
  const msg = t(`decks.errors.${e.code}`, { n: e.n || 0 });
  return e.at ? t('decks.errors.at', { slide: e.at.slide, field: field || t('decks.field.layout'), msg }) : msg;
}
/** Placeholders the editor shows in a slide's empty places. */
const hintsOf = t => Object.fromEntries(['title', 'subtitle', 'text', 'left', 'right', 'diagram', 'caption', 'problem', 'steps', 'items', 'words', 'points'].map(k => [k, t(`decks.hint.${k}`)]));
const thumbs = (deck, look, t) => deck.slides.map((s, i) => String(slideHtml(s, look.theme, { logo: look.logo, hints: hintsOf(t), label: t('decks.slideOf', { n: i + 1, count: deck.slides.length }) })));

const fileName = s => `${String(s || 'Slides').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'Slides'}.pptx`;

// ------------------------------------------------------------------------------------------------ create
router.post('/api/decks', requireUser, limit, async (req, res) => {
  if (!(await TD.canMake(req.user))) return res.status(403).json({ error: req.t('errors.api.notFound') });
  const d = await TD.createDeck(req.user);
  res.json({ ok: true, redirect: `/decks/${d.id}/edit` });
});

// Make slides as a link: the teacher's blank deck (services/teacher-decks.js newDeck reuses one still blank), its editor.
// A browser's prefetch makes nothing.
router.get('/decks/new', requireUser, async (req, res) => {
  if (!(await TD.canMake(req.user))) return await notFound(req, res);
  if (/prefetch|prerender/i.test(String(req.get('Sec-Purpose') || req.get('Purpose') || ''))) return res.status(204).end();
  res.set('Cache-Control', 'no-store');
  res.redirect(303, `/decks/${(await TD.newDeck(req.user)).id}/edit`);
});

// ------------------------------------------------------------------------------------------------ the editor
router.get('/decks/:id/edit', requireUser, async (req, res) => {
  const t = req.t, u = req.user, d = await TD.deckOf(u, req.params.id);
  if (!d) return await notFound(req, res);
  const look = await lookOf(u);
  // What the editor needs to draw its forms: each layout's fields (with their limits), the field names, the diagram kinds.
  const layouts = LAYOUT_IDS.map(k => ({ id: k, icon: LAYOUT_ICONS[k], name: t(`decks.layout.${k}`), what: t(`decks.layoutWhat.${k}`),
    fields: Object.entries(LAYOUTS[k].fields).map(([f, n]) => ({ k: f, max: n })), lists: Object.entries(LAYOUTS[k].lists || {}).map(([f, [, max, each]]) => ({ k: f, max, each })),
    words: LAYOUTS[k].words ? { max: LAYOUTS[k].words[1], word: LAYOUTS[k].words[2], means: LAYOUTS[k].words[3] } : null }));
  const data = {
    id: d.id, deck: d.deck, maxSlides: MAX_SLIDES, maxNotes: MAX_NOTES, maxTitle: MAX_TITLE, layouts,
    blanks: Object.fromEntries(LAYOUT_IDS.map(k => [k, blankSlide(k)])),
    diagrams: KIND_NAMES.map(k => ({ k, example: DIAGRAM_KINDS[k].example, name: t(`decks.diagram.${k}`) })),
    words: Object.fromEntries(['title', 'subtitle', 'text', 'leftHead', 'rightHead', 'left', 'right', 'caption', 'problem', 'answer', 'steps', 'prompt', 'items', 'points', 'words', 'word', 'means', 'notes', 'layout', 'diagram', 'diagramKind', 'diagramData']
      .map(k => [k, t(`decks.field.${k}`)])),
    hint: { list: t('decks.hint.oneALine'), diagramData: t('decks.hint.diagramData'), notes: t('decks.hint.notes') },
    thumbs: thumbs(d.deck, look, t),
  };
  const vars = themeVars(look.theme);
  const body = html`<div class="tde-page" style="${vars}">
    <div class="tde-head">
      <label class="sr-only" for="tde-title">${t('decks.deckTitle')}</label>
      <input class="input tde-title" id="tde-title" maxlength="${MAX_TITLE}" value="${d.deck.title}" placeholder="${t('decks.deckTitlePh')}" autocomplete="off">
      <span class="tde-save" id="tde-save" aria-live="polite"></span>
      <a class="btn" href="/decks/${d.id}" id="tde-present">${ico('▶️', { size: 18 })} ${t('decks.present')}</a>
      <button class="btn" type="button" id="deck-pptx" data-api="/api/decks/${d.id}/pptx">${ico('⬇️', { size: 18 })} ${t('decks.downloadPptx')}</button>
    </div>
    <p class="notice warn tde-problem" id="tde-problems" hidden></p>
    <div class="tde">
      <nav class="tde-rail" aria-label="${t('decks.slides')}">
        <ol class="tde-thumbs" id="tde-thumbs"></ol>
        <details class="tde-addwrap" id="tde-addwrap"><summary class="btn btn-sm">${ico('➕', { size: 18 })} ${t('decks.addSlide')}</summary>
          <div class="tde-add" id="tde-add">${data.layouts.map(l => html`<button class="btn btn-sm" type="button" data-layout="${l.id}" title="${l.what}">${l.icon} ${l.name}</button>`)}</div></details>
      </nav>
      <div class="tde-main">
        <div class="tde-preview" id="tde-preview"></div>
        <div class="tde-tools" id="tde-tools">
          <label class="sr-only" for="tde-layout">${t('decks.field.layout')}</label>
          <select class="input" id="tde-layout">${data.layouts.map(l => html`<option value="${l.id}">${l.icon} ${l.name}</option>`)}</select>
          <button class="btn btn-sm" type="button" data-move="-1">${ico('⬆️', { size: 18 })} ${t('decks.moveUp')}</button>
          <button class="btn btn-sm" type="button" data-move="1">${ico('⬇️', { size: 18 })} ${t('decks.moveDown')}</button>
          <button class="btn btn-sm" type="button" id="tde-dup">${ico('📋', { size: 18 })} ${t('decks.duplicateSlide')}</button>
          <button class="btn btn-sm btn-danger" type="button" id="tde-del">${ico('🗑️', { size: 18 })} ${t('decks.deleteSlide')}</button>
        </div>
        <form class="tde-form" id="tde-form" novalidate></form>
      </div>
    </div>
    <script type="application/json" id="deck-data">${raw(JSON.stringify(data).replace(/</g, '\\u003c'))}</script>
  </div>`;
  res.set('Cache-Control', 'private, no-store');
  await page(req, res, { title: d.deck.title || t('decks.untitled'), active: 'tools', head: CSS, body, back: '/tools?view=library', backLabel: t('myLibrary.title'),
    scripts: ['/js/deck-editor.js', '/js/deck-download.js'], i18n: ['js.deck-editor', 'js.deck-download'] });
});

router.post('/api/decks/:id', requireUser, limit, async (req, res) => {
  const t = req.t, u = req.user;
  const r = await TD.saveDeck(u, req.params.id, req.body && req.body.deck);
  if (!r) return res.status(404).json({ error: t('errors.api.notFound') });
  const look = await lookOf(u);
  res.json({ ok: true, title: r.deck.title, thumbs: thumbs(r.deck.deck, look, t),
    problems: r.problems.map(e => ({ slide: e.at ? e.at.slide : 0, field: e.at ? e.at.field : '', text: problemText(t, e) })) });
});

// ------------------------------------------------------------------------------------------------ the slideshow
router.get('/decks/:id', requireUser, async (req, res) => {
  const t = req.t, u = req.user, d = await TD.deckOf(u, req.params.id);
  if (!d) return await notFound(req, res);
  hrFrame(req, res);
  const look = await lookOf(u), n = d.deck.slides.length;
  const body = html`<div class="tdp" id="tdp" style="${themeVars(look.theme)}" tabindex="-1">
    <div class="tdp-stage"><div class="tdp-frame" id="tdp-frame">
      ${d.deck.slides.map((s, i) => html`<div class="tdp-slide" data-i="${i}"${i ? raw(' hidden') : ''}>${slideHtml(s, look.theme, { logo: look.logo, label: t('decks.slideOf', { n: i + 1, count: n }) })}</div>`)}
    </div></div>
    <div class="tdp-bar">
      <span class="tdp-title" dir="auto">${d.deck.title}</span>
      <button class="btn" type="button" id="tdp-prev" aria-label="${t('decks.prev')}">${ico('⬅️', { size: 18 })}<span class="tdp-bt"> ${t('decks.prev')}</span></button>
      <span class="tdp-count" id="tdp-count" aria-live="polite">${t('decks.slideOf', { n: 1, count: n })}</span>
      <button class="btn" type="button" id="tdp-next" aria-label="${t('decks.next')}"><span class="tdp-bt">${t('decks.next')} </span>${ico('➡️', { size: 18 })}</button>
      <button class="btn" type="button" id="tdp-full" aria-label="${t('decks.fullScreen')}">${ico('⛶', { size: 18 })}</button>
      ${req.hrEmbed ? '' : html`<a class="btn" href="/decks/${d.id}/edit">${ico('✏️', { size: 18 })}<span class="tdp-bt"> ${t('decks.edit')}</span></a>`}
    </div>
    <script type="application/json" id="tdp-data">${raw(JSON.stringify({ n, of: t('decks.slideOf', { n: '{n}', count: n }) }).replace(/</g, '\\u003c'))}</script>
  </div>`;
  res.set('Cache-Control', 'private, no-store');
  await page(req, res, { title: d.deck.title, bare: true, bodyClass: 'tdp-page', head: CSS, body, scripts: ['/js/deck-show.js'] });
});

// ------------------------------------------------------------------------------------------------ PowerPoint
router.get('/api/decks/:id/pptx', requireUser, rateLimit('deck', 30, 60e3), async (req, res) => {
  const u = req.user, d = await TD.deckOf(u, req.params.id);
  if (!d) return res.status(404).json({ error: req.t('errors.api.notFound') });
  const { theme, source } = await B.themeForUser(u);
  const step = stepOf(d.deck);
  res.set('Cache-Control', 'private, no-store');
  res.json({
    file: fileName(d.deck.title), course: null, step, theme, brand: source,
    pictures: step.slides.map(s => {
      if (s.layout !== 'diagram' || !s.diagram) return null;
      const r = makeDiagram(s.diagram, { theme });
      return r.ok ? { svg: themeSvg(r.svg, theme), w: r.w, h: r.h } : null;
    }),
  });
});

// ------------------------------------------------------------------------------------------------ My library's actions
router.post('/api/decks/:id/duplicate', requireUser, limit, async (req, res) => {
  const d = await TD.duplicateDeck(req.user, req.params.id, req.t('decks.copyWord'));
  if (!d) return res.status(404).json({ error: req.t('errors.api.notFound') });
  res.json({ ok: true, id: d.id });
});
router.post('/api/decks/:id/delete', requireUser, limit, async (req, res) => {
  if (!(await TD.deleteDeck(req.user, req.params.id))) return res.status(404).json({ error: req.t('errors.api.notFound') });
  res.json({ ok: true });
});
