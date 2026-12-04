// Homeroom, Classroom and Dashboard as one page with three views (docs/decisions.md "Homeroom: one page, three views").
// For a teacher Homeroom lets into a class (services/homeroom.js canUseClass) the three are views of one page: one shared
// bar (the class switcher with All classes at its foot, Homeroom | Classroom | Dashboard, and the view's own buttons)
// over a view area. A route marks
// its page as one view (markView: the Homeroom page, every Classroom page through routes/schools.js classHeader, the
// teacher's dashboard); views/layout.js page() then asks the shell registered here how to send it:
//   - a normal request: the whole page, the view's content in its place and the other two views empty (they are fetched
//     the first time they are opened), plus public/js/class-views.js and public/css/class-views.css;
//   - the X-View: 1 header (public/js/class-views.js): JSON with only the view (views/layout.js viewFragment) and its
//     buttons for the bar, which the page swaps in without loading again.
// Everyone else (other teachers, students, school admins who do not teach the class) gets the pages exactly as before.
import { html, raw, esc } from '../views/html.js';
import { setViewShell, VERSION } from '../views/layout.js';
import * as H from '../services/homeroom.js';
import * as DASH from '../services/dash.js';
import { dashCsp, DASH_TEACHER_POLICY, VIDEO_HOSTS } from '../services/dash-media.js';

import { filterAsync } from '../db/each.js';

export const VIEWS = ['homeroom', 'classroom', 'dashboard'];
const urlOf = (c, k) => (k === 'homeroom' ? `/class/${c.id}/hub` : k === 'dashboard' ? `/class/${c.id}/dashboard` : `/class/${c.id}`);
const viewsOf = async (req, c) => await filterAsync(VIEWS, async k => k !== 'dashboard' || (await DASH.isTeacher(req.user, c)));

/** The views a class card on My classes (/teach) opens the class in (docs/decisions.md "A simpler teacher home"):
 *  Homeroom for a teacher Homeroom lets into the class, Classroom always, Dashboard for the class's own teacher. */
export const cardViews = async (req, c) => (await filterAsync(
  VIEWS,
  async k => k === 'classroom' || (k === 'homeroom' ? await H.canUseClass(req.user, c) : await DASH.isTeacher(req.user, c))
))
  .map(k => ({ k, href: urlOf(c, k) }));

/** The tabs' order on screen: Overview (the 'classroom' view, its id, routes and addresses kept), Hub, Dashboard
 *  (docs/decisions.md "Hub layout: rail, drawers and dock"). */
const TAB_ORDER = ['classroom', 'homeroom', 'dashboard'];
/** The Overview | Hub | Class screen pill (real links: without script each opens its page). '' for anyone Homeroom
 *  does not let into this class. */
export async function homeroomTabs(req, c, active) {
  if (!(await H.canUseClass(req.user, c))) return '';
  const t = req.t;
  return html`<nav class="hr-tabs" aria-label="${t('homeroom.tabs.label')}">${(await filterAsync(TAB_ORDER, async k => (await viewsOf(req, c)).includes(k))).map(k => html`<a href="${urlOf(c, k)}" data-cv-go="${k}"${k === active ? raw(' aria-current="page"') : ''}>${t(`homeroom.tabs.${k}`)}</a>`)}</nav>`;
}

/** Marks this page as one of the class's views, with the buttons it puts in the shared bar. false (and nothing marked)
 *  for anyone who keeps today's separate pages. */
export async function markView(req, c, view, actions = '') {
  if (!c || !(await H.canUseClass(req.user, c))) return false;
  req.classView = { c, view, actions };
  return true;
}

/** The class switcher: our own menu (a <details> of plain links, as the language and account menus: public/js/app.js
 *  adds Escape, outside-click and the arrow keys), not the browser's select. Each class opens in the view on screen
 *  (public/js/class-views.js keeps the links on the view shown); All classes, the teacher's list, at its foot. */
function classPicker(t, c, view, classes) {
  return html`<details class="cv-class" id="hr-class" data-cv-switch data-classpick>
    <summary class="cv-classbtn" title="${t('homeroom.switchClass')}"><span class="sr-only">${t('homeroom.switchClass')}: </span><span class="cv-classname" dir="auto">${c.name}</span><span class="cv-chev" aria-hidden="true">▾</span></summary>
    <div class="cv-classmenu">
      <ul class="cv-classlist">${classes.map(x => html`<li><a href="${urlOf(x, view)}" data-cv-class="${x.id}"${x.id === c.id ? raw(' aria-current="true"') : ''}><span class="cv-check" aria-hidden="true">${x.id === c.id ? '✓' : ''}</span><span dir="auto">${x.name}</span></a></li>`)}</ul>
      <ul class="cv-classlist cv-classall"><li><a href="/teach?all=1" data-cv-all><span class="cv-check" aria-hidden="true"></span><span>${t('teach.home.allClasses')}</span></a></li></ul>
    </div>
  </details>`;
}

async function shell(req, c, view, { content, actions, bodyClass, mid }) {
  const t = req.t, u = req.user;
  const classes = await H.switchable(u);
  if (!classes.some(x => x.id === c.id)) classes.unshift({ id: c.id, name: c.name });
  const urls = Object.fromEntries((await viewsOf(req, c)).map(k => [k, urlOf(c, k)]));
  return html`<div class="cv" id="cv" data-class="${c.id}" data-view="${view}" data-urls="${JSON.stringify(urls)}">
    <header class="cv-bar" id="cv-bar">
      <div class="cv-nav">
        ${classPicker(t, c, view, classes)}
        ${await homeroomTabs(req, c, view)}
      </div>
      <p class="sr-only" id="cv-say" aria-live="polite"></p>
      ${(await viewsOf(req, c)).map(k => html`<div class="cv-acts cv-acts-${k}${k === 'homeroom' ? ' hr' : ''}" data-cv-acts="${k}">${k === view ? raw(String(actions || '')) : ''}</div>`)}
    </header>
    <div class="cv-views">
      ${(await viewsOf(req, c)).map(k => html`<section class="cv-view cv-view-${k}${k === 'classroom' ? ` wrap${mid ? ' mid' : ''}` : ''}" data-cv-view="${k}" aria-label="${t(`homeroom.tabs.${k}`)}"${k === view
        ? raw(` data-cv-body="${esc(bodyClass)}" data-cv-url="${esc(req.originalUrl)}"`) : raw(' hidden')}>${k === view ? content : ''}</section>`)}
    </div>
  </div>`;
}

setViewShell(async (req, res, opts) => {
  const { c, view, actions = '' } = req.classView;
  if (!(await H.canUseClass(req.user, c)) || !VIEWS.includes(view)) return null;
  const t = req.t;
  // The dashboard's own full-page look (no site bar) gives way to the shared bar; its class on <body> that drops the
  // tab bar's space on a phone is left off (the site's tab bar stays, as on the other two views).
  const bodyClass = String(opts.bodyClass || '').split(/\s+/).filter(x => x && x !== 'dash-page').join(' ');
  // Classroom pages have a Back link. One out of the class ("My classes", "All classes", the school) is left off: the
  // switcher has the class's siblings and All classes (docs/decisions.md "A calmer Classroom view on phones"). One back
  // to a page of this class (a lesson's gradebook) stays at the top of the view, under the shared bar.
  const inClass = typeof opts.back === 'string' && (opts.back === `/class/${c.id}` || opts.back.startsWith(`/class/${c.id}/`) || opts.back.startsWith(`/class/${c.id}?`));
  const back = view === 'classroom' && inClass ? html`<a class="backlink" href="${opts.back}"><span class="flip" aria-hidden="true">←</span> ${opts.backLabel || t('layout.back')}</a>` : '';
  const content = html`${back}${raw(String(opts.body || ''))}`;
  const vopts = { ...opts, body: content, bodyClass, bare: false, companion: undefined, back: null };
  if (req.get('X-View') === '1') return { fragment: true, opts: vopts, extra: { view, actions: String(actions || ''), mid: !!opts.mid } };
  // The page may become the dashboard without loading again: it gets the dashboard's frames (the two video hosts) and
  // camera and microphone (after a tap) from the start, as the dashboard page itself does (routes/dash.js).
  if ((await DASH.isTeacher(req.user, c)) && !res.headersSent) {
    const csp = String(res.get('Content-Security-Policy') || '');
    if (csp && !csp.includes(VIDEO_HOSTS.youtube)) res.set('Content-Security-Policy', dashCsp(csp));
    res.set('Permissions-Policy', DASH_TEACHER_POLICY);
  }
  return { opts: { ...vopts, mid: false, bodyClass: `${bodyClass} cv-page cv-on-${view}`.trim(),
    body: await shell(req, c, view, { content, actions, bodyClass, mid: !!opts.mid }),
    head: raw(`${String(opts.head || '')}<link rel="stylesheet" href="/css/class-views.css?v=${VERSION}" data-cv-css>`),
    scripts: [...(opts.scripts || []), '/js/class-views.js'] } };
});
