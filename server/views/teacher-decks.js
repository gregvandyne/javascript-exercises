// A teacher deck's slides as HTML (docs/decisions.md "Teacher decks (4 Dec 2026)"): the editor's preview and thumbnails,
// the slideshow, the chat's deck card. One fixed layout per kind (services/deck-format.js LAYOUTS), the same places as
// the PowerPoint file's (services/deck-pptx.js): a 16:9 box whose type is sized in container units (cqw), so a
// thumbnail, the editor and a full screen show the same slide, line breaks and all. Colours and fonts are the theme's
// (services/deck-theme.js themeFor: the brand that applies), every text colour already checked for contrast there.
// Diagrams are drawn by services/make-diagram.js in the theme's colours. Styles: public/css/teacher-decks.css.
import { html, raw } from './html.js';
import { cssFont } from '../services/deck-theme.js';
import { makeDiagram } from '../services/make-diagram.js';
import { densityOf } from '../services/deck-layouts.js';

const c = h => `#${h}`;
/** The theme as CSS custom properties on a slide (or a list of them). */
export function themeVars(th) {
  return [
    `--tds-bg:${c(th.bg)}`, `--tds-title:${c(th.text.title)}`, `--tds-body:${c(th.text.body)}`, `--tds-muted:${c(th.text.muted)}`,
    `--tds-kicker:${c(th.text.kicker)}`, `--tds-word:${c(th.text.word)}`, `--tds-cell:${c(th.text.cell)}`, `--tds-header:${c(th.text.header)}`,
    `--tds-accent:${c(th.shape.accent)}`, `--tds-accent2:${c(th.shape.accent2)}`, `--tds-soft:${c(th.soft)}`, `--tds-line:${c(th.line)}`,
    `--tds-panel:${c(th.panel)}`, `--tds-card:${c(th.card)}`,
    `--tds-hfont:${cssFont(th.fonts.heading)}`, `--tds-bfont:${cssFont(th.fonts.body)}`,
  ].join(';');
}

const items = (a, tag = 'ul') => (a && a.length ? html`<${raw(tag)} class="tds-list">${a.map(x => html`<li dir="auto">${x}</li>`)}</${raw(tag)}>` : '');
const h = (s, cls = 'tds-h') => (s ? html`<h3 class="${cls}" dir="auto">${s}</h3>` : '');

/** One slide's inner HTML (its layout's places). hints: { field: 'placeholder' } shown, dimmed, where a field is empty
 *  (the editor), or null (the slideshow: an empty place is just empty). */
function body(s, th, hints) {
  const ph = k => (hints && hints[k] ? html`<span class="tds-ph">${hints[k]}</span>` : '');
  const or = (v, k) => v || ph(k);
  switch (s.layout) {
    case 'title':
      return html`<div class="tds-titlebox"><h2 class="tds-big" dir="auto">${or(s.title, 'title')}</h2>${s.subtitle || hints ? html`<p class="tds-sub" dir="auto">${or(s.subtitle, 'subtitle')}</p>` : ''}</div>`;
    case 'idea':
      return html`${h(s.title)}<p class="tds-idea" dir="auto">${or(s.text, 'text')}</p>`;
    case 'two':
      return html`${h(s.title)}<div class="tds-cols">
        <div class="tds-col">${s.leftHead ? html`<h4 class="tds-colh" dir="auto">${s.leftHead}</h4>` : ''}${s.left && s.left.length ? items(s.left) : ph('left')}</div>
        <div class="tds-col">${s.rightHead ? html`<h4 class="tds-colh" dir="auto">${s.rightHead}</h4>` : ''}${s.right && s.right.length ? items(s.right) : ph('right')}</div></div>`;
    case 'diagram': {
      const d = s.diagram ? makeDiagram(s.diagram, { theme: th }) : null;
      return html`${h(s.title)}<figure class="tds-fig">${d && d.ok ? html`<div class="tds-svg" role="img" aria-label="${d.alt}">${raw(d.svg.replace(/ width="\d+" height="\d+"/, ''))}</div>` : ph('diagram')}
        ${s.caption ? html`<figcaption dir="auto">${s.caption}</figcaption>` : hints ? html`<figcaption>${ph('caption')}</figcaption>` : ''}</figure>`;
    }
    case 'example':
      return html`${h(s.title)}<p class="tds-problem" dir="auto">${or(s.problem, 'problem')}</p>${s.steps && s.steps.length ? items(s.steps, 'ol') : ph('steps')}
        ${s.answer ? html`<p class="tds-answer" dir="auto">${s.answer}</p>` : ''}`;
    case 'turn':
      return html`${h(s.title)}${s.prompt ? html`<p class="tds-prompt" dir="auto">${s.prompt}</p>` : ''}${s.items && s.items.length ? html`<ol class="tds-list tds-grid">${s.items.map(x => html`<li dir="auto">${x}</li>`)}</ol>` : ph('items')}`;
    case 'words':
      return html`${h(s.title)}${s.words && s.words.length ? html`<dl class="tds-wl">${s.words.map(w => html`<div><dt dir="auto">${w.word}</dt><dd dir="auto">${w.means}</dd></div>`)}</dl>` : ph('words')}`;
    case 'summary':
      return html`${h(s.title)}${s.points && s.points.length ? items(s.points) : ph('points')}`;
    case 'check':
      return html`${h(s.title)}${s.items && s.items.length ? items(s.items, 'ol') : ph('items')}`;
    default:
      return '';
  }
}

/**
 * One slide: <div class="tds tds-<layout>"> (16:9, the theme's look). opts: { logo (its URL, or ''), hints (the editor's
 * placeholders, or null), label (its aria-label: "Slide 2 of 8") }.
 */
export function slideHtml(s, th, { logo = '', hints = null, label = '' } = {}) {
  const first = s.layout === 'title', z = densityOf(s);
  return html`<div class="tds tds-${s.layout} tds-d-${th.decoration}${first ? ' tds-first' : ''}${z ? ` tds-z${z}` : ''}"${label ? html` role="group" aria-roledescription="slide" aria-label="${label}"` : ''}>
    <div class="tds-in">${body(s, th, hints)}</div>${logo ? html`<img class="tds-logo" src="${logo}" alt="">` : ''}<span class="tds-deco" aria-hidden="true"></span></div>`;
}
