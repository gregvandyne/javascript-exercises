// "Also played" (services/also-played.js) on a class's Progress page and on one student's page: each student's Learn
// games played on their own, as counts (times played, last played, their own best). Never ranked: roster order.
import { html } from './html.js';
import { ico } from './icon.js';
import { avatar, staffStudentName } from './components.js';

const SHORT = { month: 'short', day: 'numeric' };
/** One game in a student's list: "Time Master · 3 times · Last played Nov 28 · Own best: 8/8". */
export function playedItem(t, f, x) {
  return html`<li class="ap-game"><span aria-hidden="true">${x.icon || '🎮'}</span> <b dir="auto">${x.title}</b>
    <span class="small muted">${x.plays === 1 ? t('progress.alsoPlayed.once') : t('progress.alsoPlayed.times', { n: x.plays })} · ${t('progress.alsoPlayed.last', { date: f.day(x.last, SHORT) })} · ${x.score !== null ? html`<bdi>${t('progress.alsoPlayed.best', { score: x.label || String(x.score) })}</bdi>` : t('progress.alsoPlayed.noScore')}</span></li>`;
}
/** The class Progress page's panel: every student of the roster (in its order) with what they played, or nothing when
 *  no student has played a Learn game on their own yet. hrefOf(p): the student's own page. */
export function alsoPlayedPanel({ t, f, students, played, hrefOf }) {
  const started = students.filter(p => played.has(p.id)).length;
  if (!started) return '';
  return html`<details class="panel coursepanel" id="also-played" open><summary><h2>${ico('🎮', { size: 28 })} ${t('progress.alsoPlayed.title')}</h2><span class="small muted">${t('progress.alsoPlayed.started', { started, total: students.length })}</span></summary>
    <p class="small muted">${t('progress.alsoPlayed.intro')}</p>
    <div class="gbwrap" tabindex="0" role="region" aria-labelledby="also-played-h"><table class="tbl gradebook cptable" id="also-table">
      <thead><tr><th scope="col" class="gb-name" id="also-played-h">${t('school.people.name')}</th><th scope="col">${t('progress.alsoPlayed.games')}</th></tr></thead>
      <tbody>${students.map(p => { const list = played.get(p.id) || [];
        return html`<tr><th scope="row" class="gb-name"><span class="pp">${avatar(p, 28)}${staffStudentName(p, { href: hrefOf(p) })}</span></th>
          <td data-label="${t('progress.alsoPlayed.games')}">${list.length ? html`<ul class="plain ap-list">${list.map(x => playedItem(t, f, x))}</ul>` : html`<span class="muted">${t('progress.alsoPlayed.none')}</span>`}</td></tr>`; })}</tbody></table></div></details>`;
}
/** One student's page: their own list. */
export function alsoPlayedSection({ t, f, list }) {
  return html`<section class="panel" id="sp-also" aria-labelledby="sp-also-h"><h2 id="sp-also-h">${ico('🎮', { size: 28 })} ${t('progress.alsoPlayed.title')}</h2>
    <p class="small muted">${t('progress.alsoPlayed.intro')}</p>
    ${list.length ? html`<ul class="plain ap-list">${list.map(x => playedItem(t, f, x))}</ul>` : html`<p class="muted">${t('progress.alsoPlayed.noneStudent')}</p>`}</section>`;
}
