// "How it works" on /parents and /teachers: a layered picture in the hero (howArt) and numbered steps, each with a real
// screenshot of the site (howSteps). The screenshots are made by scripts/how-shots.js from a throwaway demo database with
// made-up names, and live in public/img/how as <slug>-p-390/-p-780 (phone, 390×844 CSS px) and <slug>-d-1024/-d-2048
// (desktop, 1024×640 CSS px), and the same in the dark theme as <slug>-dark-p-390.webp ... (scripts/how-shots.js --theme dark),
// shown when the page is dark (views/shot.js). Both show the same screen, so one alt text is true at every width. A step whose pictures are missing is left out, so the page never shows a broken image.
//
// The markup is complete without JavaScript: every step shows its own picture. public/js/how.js only adds classes (the
// parallax, the reveal, and on wide screens a sticky screen that changes as the steps scroll by), and does nothing when
// the reader asked for reduced motion. Styles: public/css/how.css.
import fs from 'node:fs';
import { html, raw } from './html.js';
import { VERSION } from './layout.js';
import { tHtml } from '../i18n/index.js';
import { familiesOn } from '../services/family.js';
import { googleEnabled } from '../oidc.js';
import { themedPicture, shotScheme } from './shot.js';

const DIR = new URL('../../public/img/how/', import.meta.url);
export const IMG = '/img/how/';
/** Every file one step's pictures need. */
export const howFiles = slug => [`${slug}-p-390.webp`, `${slug}-p-780.webp`, `${slug}-d-1024.webp`, `${slug}-d-2048.webp`];
const have = slug => howFiles(slug).every(f => fs.existsSync(new URL(f, DIR)));
/** Only the phone ('p') or only the desktop ('d') captures of a screen: the hero needs one of each. */
const haveKind = (slug, kind) => howFiles(slug).filter(f => f.startsWith(`${slug}-${kind}-`)).every(f => fs.existsSync(new URL(f, DIR)));

/** The steps, in order. `when` hides a step whose screen is off on this server; `p` picks the caption's key. */
export const STEPS = {
  parents: [
    { n: 's1', slug: 'parents-start' },
    { n: 's2', slug: 'parents-play' },
    { n: 's3', slug: 'parents-build' },
    { n: 's4', slug: 'parents-share' },
    { n: 's5', slug: 'parents-friends' },
    // The family page and grown-up accounts exist only while paid-plan pages are on.
    { n: 's6', slug: 'parents-family', when: req => familiesOn(req) },
  ],
  teachers: [
    { n: 's1', slug: 'teachers-classes' },
    { n: 's2', slug: 'teachers-join', p: () => (googleEnabled() ? 'pgoogle' : 'p') },
    { n: 's3', slug: 'teachers-lesson' },
    { n: 's4', slug: 'teachers-student' },
    { n: 's5', slug: 'teachers-gradebook' },
    // The teaching tools: a Figures worksheet Oomba drafted in the chat (scripts/how-shots.js --only tools).
    { n: 's6', slug: 'tools-figures' },
  ],
  // /teachers/live: a live game started in the class's Hub, from the Hub to the results (docs/decisions.md "Live games
  // start in the Hub"; scripts/how-shots.js --only hub, then --only live for a student's question and the results).
  teachersLive: [
    { n: 's1', slug: 'hub-class' },
    { n: 's2', slug: 'hub-pick' },
    { n: 's3', slug: 'hub-live' },
    { n: 's4', slug: 'live-play' },
    { n: 's5', slug: 'live-results' },
  ],
};
/** The hero picture: a wide screen (desktop capture) and a phone (phone capture). /teachers shows the new tools
 *  (scripts/tools-shots.js): the Manipulatives board with Oomba on the laptop, a student's square in the teacher's live
 *  room on the phone; the others reuse their steps' files. */
export const ART = { parents: { laptop: 'parents-build', phone: 'parents-play' }, teachers: { laptop: 'tools-board', phone: 'tools-student' }, teachersLive: { laptop: 'hub-live', phone: 'live-play' } };

/** The steps shown on this page for this request. */
export const howStepList = (req, page) => STEPS[page].filter(s => (!s.when || s.when(req)) && have(s.slug));

/** The stylesheet, for page({ head }). */
export const howHead = () => raw(`<link rel="stylesheet" href="/css/how.css?v=${VERSION}">`);
export const HOW_SCRIPT = '/js/how.js';

/** lang/dir for a string still in English (the same as routes/teachers.js fb). */
const fb = (t, key) => (t.own(key) ? '' : ' lang="en" dir="ltr"');
const DESK = [1024, 2048];
const srcset = (slug, kind, widths) => widths.map(w => `${IMG}${slug}-${kind}-${w}.webp ${w}w`).join(', ');
/** The dark files of a step, when they are all there: <slug>-dark. */
const darkOf = slug => (have(`${slug}-dark`) ? `${slug}-dark` : null);
/** A screenshot: the phone capture under 960px, the desktop capture from 960px, in the page's theme (views/shot.js).
 *  Width and height keep the space. scheme: views/shot.js shotScheme(req). */
export function picture(slug, alt, { lazy = true, scheme = 'auto', deskSizes = '(min-width:1240px) 640px, 52vw', phoneSizes = '(min-width:640px) 220px, (min-width:600px) 260px, 70vw' } = {}) {
  const dk = darkOf(slug);
  return raw(themedPicture({ scheme,
    sources: [{ media: '(min-width:960px)', type: 'image/webp', srcset: srcset(slug, 'd', DESK), sizes: deskSizes, width: 1024, height: 640, dark: dk && srcset(dk, 'd', DESK) }],
    img: { src: `${IMG}${slug}-p-390.webp`, srcset: srcset(slug, 'p', [390, 780]), sizes: phoneSizes, width: 390, height: 844, alt, lazy, type: 'image/webp', dark: dk && { srcset: srcset(dk, 'p', [390, 780]) } } }));
}

/** The hero's layered picture (decoration: aria-hidden, empty alt). Brand shapes at the back, a wide screen, a phone. */
export function howArt(req, page) {
  const a = ART[page];
  if (!a || !haveKind(a.laptop, 'd') || !haveKind(a.phone, 'p')) return '';
  // Under 960px the wide screen is not shown, and its <img> points at an empty pixel so phones don't download it.
  const blank = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  const scheme = shotScheme(req), lapDark = darkOf(a.laptop), phDark = darkOf(a.phone);
  return html`<div class="how-art" aria-hidden="true">
    <div class="how-l how-l0"><span class="how-shape how-blob"></span><span class="how-shape how-dot"></span><span class="how-shape how-star"></span></div>
    <div class="how-l how-l1"><div class="how-card how-laptop"><span class="how-bar"><i></i><i></i><i></i></span>${raw(themedPicture({ scheme,
      sources: [{ media: '(min-width:960px)', type: 'image/webp', srcset: srcset(a.laptop, 'd', DESK), sizes: '380px', width: 1024, height: 640, dark: lapDark && srcset(lapDark, 'd', DESK) }],
      img: { src: blank, width: 1024, height: 640, alt: '' } }))}</div></div>
    <div class="how-l how-l2"><div class="how-card how-phone">${raw(themedPicture({ scheme,
      img: { src: `${IMG}${a.phone}-p-390.webp`, srcset: srcset(a.phone, 'p', [390, 780]), sizes: '(min-width:960px) 150px, 120px', width: 390, height: 844, alt: '', type: 'image/webp', dark: phDark && { srcset: srcset(phDark, 'p', [390, 780]) } } }))}</div></div>
  </div>`;
}

/** The "How it works" section: a heading, a lead, and an ordered list of steps (title, caption, screenshot). */
export function howSteps(req, page) {
  const t = req.t; const k = `${page}.how`;
  const list = howStepList(req, page);
  if (!list.length) return '';
  const step = (s, i) => {
    const pk = `${k}.${s.n}.${s.p ? s.p() : 'p'}`;
    return html`<li class="how-step" id="how-${i + 1}" data-step="${i + 1}">
      <div class="how-box">
        <span class="how-num" aria-hidden="true">${i + 1}</span>
        <div class="how-text">${raw(`<h3 class="how-h"${fb(t, `${k}.${s.n}.h`)}>${tHtml(t, `${k}.${s.n}.h`)}</h3><p${fb(t, pk)}>${tHtml(t, pk)}</p>`)}</div>
        <figure class="how-fig">${picture(s.slug, t(`${k}.${s.n}.alt`), { scheme: shotScheme(req) })}</figure>
      </div>
    </li>`;
  };
  return html`<section class="lp-sec how" id="how-it-works" aria-labelledby="how-h">
    ${raw(`<h2 id="how-h"${fb(t, `${k}.h`)}>${tHtml(t, `${k}.h`)}</h2><p class="how-lead"${fb(t, `${k}.lead`)}>${tHtml(t, `${k}.lead`)}</p>`)}
    <div class="how-body">
      <ol class="how-steps">${list.map(step)}</ol>
      <div class="how-stage" aria-hidden="true" hidden><div class="how-screen"><span class="how-bar"><i></i><i></i><i></i></span><div class="how-shots"></div></div><div class="how-prog"><span class="how-count" dir="ltr"></span><span class="how-dots"></span></div></div>
    </div>
  </section>`;
}

/**
 * "How it works" on /teachers and /teachers/live, in the homepage's look: the click-through tour of "/" (public/js/landing.js
 * startTour; public/css/landing.css .lp-tour), each step's real desktop screen shown whole (no zoom, no ring), its title
 * and caption beside it. Without script it is the list of every step. The same steps and words as howSteps.
 */
export function howTour(req, page, { kicker = '', after = '' } = {}) {
  const t = req.t; const k = `${page}.how`;
  const list = howStepList(req, page);
  if (!list.length) return '';
  const scheme = shotScheme(req), n = list.length;
  const T = (tag, key, attrs = '') => raw(`<${tag}${attrs}${fb(t, key)}>${tHtml(t, key)}</${tag}>`);
  const pic = (s, i) => { const dk = darkOf(s.slug); return raw(themedPicture({ scheme,
    img: { src: `${IMG}${s.slug}-d-1024.webp`, srcset: srcset(s.slug, 'd', DESK), sizes: '(min-width: 1240px) 860px, (min-width: 1000px) 66vw, 92vw', width: 1024, height: 640, alt: t(`${k}.${s.n}.alt`), lazy: i > 0, type: 'image/webp', dark: dk && { srcset: srcset(dk, 'd', DESK) } } })); };
  return html`<section class="lp-sec lp-dots lp-alt" id="how-it-works" aria-labelledby="how-h"><div class="lp-wrap">
    <header class="lp-head">${kicker ? T('p', kicker, ' class="lp-eyebrow"') : ''}${T('h2', `${k}.h`, ' id="how-h"')}${T('p', `${k}.lead`, ' class="lp-sub"')}</header>
    <div class="lp-card lp-tour" data-tour aria-label="${t(`${k}.h`)}" role="region">
      <ol class="lp-steps">${list.map((s, i) => html`<li><button type="button" class="lp-step" data-go="${i}"${i === 0 ? raw(' aria-current="step"') : ''}><i aria-hidden="true">${i + 1}</i>${T('span', `${k}.${s.n}.h`)}</button></li>`)}</ol>
      <p class="sr-only" aria-live="polite" data-tour-live></p>
      <ol class="lp-tsteps">${list.map((s, i) => html`<li class="lp-tstep" id="how-${i + 1}" data-step="${i}">
        <div class="lp-tstage lp-tstage-full"><div class="lp-tcam" data-cam="50,50,100" style="--cx:50;--cy:50;--w:100"><div class="lp-shot">${pic(s, i)}</div></div></div>
        <div class="lp-tip">${raw(`<h3 tabindex="-1"${fb(t, `${k}.${s.n}.h`)}>${tHtml(t, `${k}.${s.n}.h`)}</h3>`)}${T('p', `${k}.${s.n}.${s.p ? s.p() : 'p'}`)}
          <div class="lp-tipnav"><span${raw(fb(t, 'landing.tour.stepOf'))}>${t('landing.tour.stepOf', { n: i + 1, total: n })}</span><span class="lp-tipbtns" hidden><button type="button" class="lp-btn lp-btn-ghost lp-btn-xs" data-back${raw(fb(t, 'landing.tour.back'))}>${t('landing.tour.back')}</button><button type="button" class="lp-btn lp-btn-primary lp-btn-xs" data-next>${i === n - 1 ? t('landing.tour.again') : t('landing.tour.next')}</button></span></div>
        </div>
      </li>`)}</ol>
      <div class="lp-tour-foot">${T('span', 'landing.tour.note', ' class="lp-small"')}<span class="lp-progress" role="progressbar" aria-label="${t(`${k}.h`)}" aria-valuemin="1" aria-valuemax="${n}" aria-valuenow="1"><i style="width:${(100 / n).toFixed(2)}%"></i></span></div>
    </div>
    ${after}
  </div></section>`;
}
