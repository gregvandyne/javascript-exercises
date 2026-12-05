// The About panel of a Science or Math Lab activity (docs/plans/science-and-math-lab.md section 1c): its Topics and
// Sample learning goals, from the seed's own "about" (seed-games/<slug>.json, written by labkit/build.mjs from the
// activity's folder, so the page, this panel and the chat never disagree). Used on the activity's page (routes/games.js)
// and its subject page (/learn/science: routes/teachers.js).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { html } from './html.js';

const SEEDS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../seed-games');
const cache = new Map();

/** The seed's about ({ topics, goals, grades, minutes }) for an official activity's slug, or null. */
export function aboutOf(slug) {
  if (!/^[a-z0-9-]+$/.test(slug || '')) return null;
  if (!cache.has(slug)) {
    let about = null;
    try {
      const a = JSON.parse(fs.readFileSync(path.join(SEEDS, `${slug}.json`), 'utf8')).about;
      if (a && Array.isArray(a.topics) && Array.isArray(a.goals)) about = a;
    } catch { /* no seed file: not a lab activity */ }
    cache.set(slug, about);
  }
  return cache.get(slug);
}

/** The panel's markup ('' for an activity without an about). id: a prefix for the headings' ids. compact: topics as
 *  chips and the goals folded (the subject page's card). */
export function aboutHtml(t, slug, { id = 'about', compact = false } = {}) {
  const a = aboutOf(slug);
  if (!a) return '';
  // On the subject page's card the topics are one row that scrolls sideways (a busy wrap of pills made the card hard
  // to read); focusable so a keyboard can scroll it.
  const topics = compact
    ? html`<ul class="chips act-topics act-row" tabindex="0" aria-labelledby="${id}-topics">${a.topics.map(x => html`<li class="chip" dir="auto">${x}</li>`)}</ul>`
    : html`<ul class="chips act-topics" aria-labelledby="${id}-topics">${a.topics.map(x => html`<li class="chip" dir="auto">${x}</li>`)}</ul>`;
  const goals = html`<ul class="act-goals" aria-labelledby="${id}-goals">${a.goals.map(x => html`<li dir="auto">${x}</li>`)}</ul>`;
  const meta = a.minutes ? html`<p class="small muted act-meta">${t('activityAbout.minutes', { n: a.minutes })}</p>` : '';
  if (compact) return html`<div class="act-about"><h3 class="act-h" id="${id}-topics">${t('activityAbout.topics')}</h3>${topics}
    <details class="act-more"><summary id="${id}-goals">${t('activityAbout.goals')}</summary>${goals}</details></div>`;
  return html`<section class="panel act-about" aria-labelledby="${id}-h"><h2 id="${id}-h">${t('activityAbout.heading')}</h2>
    <h3 class="act-h" id="${id}-topics">${t('activityAbout.topics')}</h3>${topics}
    <h3 class="act-h" id="${id}-goals">${t('activityAbout.goals')}</h3>${goals}${meta}</section>`;
}
