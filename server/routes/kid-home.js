// Home for students and kids (docs/decisions.md "Students: Home, Study tools, Me (30 Nov)"): one screen that answers
// "what do I do now?". Every part reads what the app already keeps; nothing new is tracked (the class goal is the one
// new thing, set by the teacher on the class screen's points: services/dash.js goalAction).
//   GET /home                      To do (every class's open assigned work, merged, soonest due first; the class named
//                                  only with two or more classes), My desk (the Hub's desk: dark and open while the class
//                                  is live, greyed while it isn't), Join a live activity (a live code; while Oomba Live is
//                                  on), My points (their own points this week, this month, this school year or all
//                                  time; what the class earned together; the class goal),
//                                  My progress (work done and the score, per class, from the gradebook's own rules),
//                                  History (finished assigned work with its result), and small links to Learn and Read.
//                                  A kid with no class: Join a live activity, Join a class and the links.
//   GET /home?points=month#my-points   the points period (week | month | year | all; This week by default)
//   GET /home?history=all#history      every finished piece of work, not only the latest
// '/' sends students and kids here (views/layout.js landingFor), and /classes too (routes/schools.js). Everyone else
// goes to their own first page. Only the student's own work, points and classes; never a classmate's name.
import { Router } from 'express';
import { html, raw } from '../views/html.js';
import { ico } from '../views/icon.js';
import { page, VERSION, shellFor, kidShell, landingFor } from '../views/layout.js';
import { avatar } from '../views/components.js';
import { requireUser } from '../auth.js';
import * as S from '../services/schools.js';
import * as P from '../services/progress.js';
import * as D from '../services/dash.js';
import * as H from '../services/homeroom.js';
import * as games from '../services/games.js';
import { liveOn } from '../services/classlive-sessions.js';
import { REASON_ICON } from '../../public/js/dash-class5.js';
import { dueChip } from './lessons.js';
import { classLiveBanner, staffInvitesPanel } from './schools.js';

import { filterAsync, flatMapAsync } from '../db/each.js';

export const router = Router();
const KIND_ICON = { game: '🎮', story: '📖' };
/** How many finished pieces of work History shows before "See all". */
export const HISTORY_SHORT = 5;

/** To do across every class: open assigned work not finished yet, soonest due first (no due day last). */
export async function todoAcross(u, classes) {
  return (await flatMapAsync(classes, async c => (await P.toDoFor(c.id, u.id)).map(x => ({ ...x, c })))).sort((a, z) => (a.due_at || Infinity) - (z.due_at || Infinity));
}
/** The student's own gradebook row in each class (services/progress.js classProgress: the teacher's numbers, never a
 *  classmate's), with the work they finished: { c, row, lessons }. */
async function myRows(u, classes) {
  return (await Promise.all(
    classes.map(async c => { const g = await P.classProgress(c.id); const row = g.students.find(p => p.id === u.id); return row ? { c, row, lessons: g.lessons } : null; })
  )).filter(Boolean);
}
/** Finished assigned work, newest first: { c, cl, cell }. */
export function historyOf(rows) {
  return rows.flatMap(({ c, row, lessons }) => lessons.map((cl, i) => ({ c, cl, cell: row.cells[i] })).filter(x => !x.cell.na && x.cell.total > 0 && x.cell.done >= x.cell.total))
    .sort((a, z) => (z.cell.last || 0) - (a.cell.last || 0));
}
/** A class's numbers for My progress: finished and open work (practice left out, as in the gradebook), and the Score. */
export function progressOf({ row }) {
  const open = row.cells.filter(x => !x.locked && !x.na && !x.practice && x.total > 0);
  return { done: open.filter(x => x.done >= x.total).length, total: open.length, pct: row.overall, score: row.score ? row.score.pct : null };
}

router.get('/home', requireUser, async (req, res) => {
  const t = req.t, f = req.fmt, u = req.user;
  if (!kidShell(await shellFor(u))) return res.redirect(302, (await landingFor(u)) || '/');
  res.set('Cache-Control', 'private, no-store');
  const classes = (await Promise.all(
    (await S.classesOf(u.id, 'student')).map(async c => await S.getClass(c.id))
  )).filter(Boolean);
  const many = classes.length > 1;
  const tz = async c => S.zoneOf(await S.getSchool(c.school_id)) || D.FALLBACK_TZ;
  const day = async (at, c) => f.date(at, { month: 'short', day: 'numeric', timeZone: await tz(c) });
  const tag = c => (many ? html`<span class="kh-tag">${ico('🏫', { size: 14 })} <bdi>${c.name}</bdi></span>` : '');

  // ---- To do
  const todo = await todoAcross(u, classes);
  // an activity's own icon (Spring Street's yo-yo, not a generic game pad: the pilot playthrough, 5 Dec 2026)
  const gameIcons = new Map(await Promise.all([...new Set(todo.filter(x => x.cl.kind === 'game' && x.cl.first_game).map(x => x.cl.first_game))]
    .map(async id => [id, ((await games.getGame(id)) || {}).icon || ''])));
  const iconOf = x => { const e = x.cl.kind === 'game' && gameIcons.get(x.cl.first_game); return e ? html`<span class="kh-emoji">${e}</span>` : ico(KIND_ICON[x.cl.kind] || '📚', { size: 30 }); };
  const todoRow = x => {
    const total = x.cl.steps, doneN = total - x.left, pct = Math.round((doneN / Math.max(1, total)) * 100);
    return html`<li class="kh-item"><span class="kh-ico" aria-hidden="true">${iconOf(x)}</span>
      <div class="kh-t"><b dir="auto">${x.title}</b><span class="kh-sub">${tag(x.c)}${dueChip(t, f, x.cl)}<span>${t('progress.student.doneOf', { done: doneN, total })}</span></span>
        ${doneN ? html`<div class="kh-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${doneN}" aria-label="${t('progress.student.doneOf', { done: doneN, total })}"><span style="width:${pct}%"></span></div>` : ''}</div>
      <a class="btn btn-primary kh-start" href="/class/${x.c.id}/lessons/${x.id}">▶ ${doneN ? t('kidHome.todo.keepGoing') : t('kidHome.todo.start')}<span class="sr-only">: ${x.title}</span></a></li>`;
  };
  const todoPanel = classes.length ? html`<section class="panel kh-todo" id="todo" aria-labelledby="kh-todo-h"><h2 id="kh-todo-h">${ico('✅', { size: 26 })} ${t('kidHome.todo.title')}</h2>
    ${todo.length ? html`<ol class="kh-list">${todo.map(todoRow)}</ol>` : html`<div class="kh-done">${ico('🎉', { size: 56 })}<p class="kh-donebig">${t('kidHome.todo.allDone')}</p><p class="muted">${t('kidHome.todo.allDoneText')}</p></div>`}</section>` : '';

  // ---- My desk (the Hub's desk: services/homeroom.js canUseDesk, liveOf)
  const desks = await Promise.all(
    (await filterAsync(classes, async c => await H.canUseDesk(u, c))).map(async c => ({
      c,
      live: !!(await H.liveOf(c.id))
    }))
  );
  const liveDesks = desks.filter(d => d.live);
  const deskBtn = d => html`<a class="btn btn-hot kh-deskgo" href="/class/${d.c.id}/desk">${ico('🎒', { size: 20 })} <span>${t('kidHome.desk.open')}${desks.length > 1 ? html`: <bdi>${d.c.name}</bdi>` : ''}</span></a>`;
  const deskPanel = !desks.length ? '' : liveDesks.length
    ? html`<section class="panel kh-desk is-live" id="my-desk" aria-labelledby="kh-desk-h"><h2 id="kh-desk-h">${ico('🎒', { size: 26 })} ${t('kidHome.desk.title')}</h2>
      ${liveDesks.map(d => html`<p class="kh-dot">${t('kidHome.desk.onNow', { class: d.c.name })}</p>`)}<p>${t('kidHome.desk.waiting')}</p>${liveDesks.map(deskBtn)}</section>`
    : html`<section class="panel kh-desk is-off" id="my-desk" aria-labelledby="kh-desk-h"><h2 id="kh-desk-h">${ico('🎒', { size: 26 })} ${t('kidHome.desk.title')}</h2>
      <p class="kh-dot">${desks.map(d => d.c.name).join(' · ')}</p><p>${t('kidHome.desk.off')}</p>
      <span class="btn kh-deskgo" aria-disabled="true">${ico('🎒', { size: 20 })} ${t('kidHome.desk.open')}</span></section>`;

  // ---- Join a live activity (a live code: routes/live.js /join)
  const joinPanel = liveOn() ? html`<section class="panel kh-join" id="join-live" aria-labelledby="kh-join-h"><form class="kh-joinform" action="/join" method="get">
    <h2 class="kh-joinh" id="kh-join-h">${ico('🎟️', { size: 22 })} <label for="kh-code">${t('kidHome.join.title')}</label></h2><p class="small muted" id="kh-code-hint">${t('kidHome.join.hint')}</p>
    <input type="hidden" name="go" value="1"><div class="kh-joinrow"><input class="input kh-code" id="kh-code" name="code" inputmode="numeric" autocomplete="off" maxlength="9" dir="ltr" placeholder="1234567" aria-describedby="kh-code-hint" required>
    <button class="btn btn-primary" type="submit">${t('kidHome.join.go')}</button></div></form></section>` : '';

  // ---- My points (services/dash.js pointsPeriod): their OWN points in the period, then what the whole class earned
  // together (one line, never a row per award), the class goal (the same number as "Whole-class points" on the class
  // screen), and their own latest awards, a reason given more than once on a day as one row ("Teamwork ×3").
  const pc = await filterAsync(
    classes,
    async c => (await D.isStudent(u, c)) && ((await D.hasPoints(c)) || (await D.goalView(c)))
  );
  const period = D.POINT_PERIODS.includes(String(req.query.points)) ? String(req.query.points) : 'week';
  let pointsPanel = '';
  if (pc.length) {
    const per = await Promise.all(pc.map(async c => ({
      c,
      p: await D.pointsPeriod(c, u.id, period),
      goal: await D.goalView(c)
    })));
    const total = per.reduce((n, x) => n + x.p.n, 0);
    const recent = per.flatMap(x => x.p.recent.map(a => ({ ...a, c: x.c }))).sort((a, z) => z.at - a.at).slice(0, D.PERIOD_RECENT);
    const word = r => t(`dash.w.score.r_${r}`);
    const today = await D.dayOf(classes[0]), yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);
    const when = async a => (a.day === today ? t('kidHome.points.today') : a.day === yesterday ? t('kidHome.points.yesterday') : await day(a.at, a.c));
    const seg = html`<nav class="seg kh-period" aria-label="${t('kidHome.points.period')}">${D.POINT_PERIODS.map(k => html`<a href="/home?points=${k}#my-points"${k === period ? raw(' aria-current="true"') : ''}>${t(`kidHome.points.p.${k}`)}</a>`)}</nav>`;
    const together = per.filter(x => x.p.cls > 0).map(({ c, p }) => html`<p class="kh-together">${ico('🎉', { size: 20 })} <span>${t(`kidHome.points.cls.${period}`, { count: p.cls })}${many ? html` <span class="small muted">· <bdi>${c.name}</bdi></span>` : ''}</span></p>`);
    // (a goal counts the whole-class points since it was set: "6 of 20 whole-class points since Mon, Nov 30")
    const goalOf = async (g, c) => t('dash.w.score.goalOf', { n: f.int(g.n), target: f.int(g.target), day: g.since ? f.date(g.since, { weekday: 'short', month: 'short', day: 'numeric', timeZone: await tz(c) }) : '' });
    const goals = await Promise.all(
      per.filter(x => x.goal).map(async ({ c, goal: g }) => html`<div class="kh-goal"><p class="kh-goalh"><span>${ico(g.reached ? '🎉' : '🏆', { size: 18 })} <bdi>${t('dash.w.score.goalLine', { name: g.name })}</bdi>${many ? html` <span class="small muted">· <bdi>${c.name}</bdi></span>` : ''}</span><span>${g.reached ? t('dash.w.score.goalDone') : await goalOf(g, c)}</span></p>
        <div class="kh-bar kh-goalbar" role="progressbar" aria-valuemin="0" aria-valuemax="${g.target}" aria-valuenow="${g.n}" aria-label="${await goalOf(g, c)}"><span style="width:${Math.round((100 * g.n) / g.target)}%"></span></div></div>`)
    );
    pointsPanel = html`<section class="panel kh-sec kh-points" id="my-points" aria-labelledby="kh-pts-h"><div class="kh-sechead"><h2 id="kh-pts-h">${ico('⭐', { size: 26 })} ${t('dash.w.score.mine')}</h2>${seg}</div>
      <div class="kh-pts"><span class="kh-big" id="kh-pts-n">${f.int(total)}</span><span><b>${t(`kidHome.points.in.${period}`, { count: total })}</b><small>${t('dash.w.score.onlyYou')}</small></span></div>
      ${together}
      ${goals}
      ${recent.length ? html`<ul class="kh-awards" id="kh-awards">${await Promise.all(
      recent.map(async a => html`<li>${ico(REASON_ICON[a.reason] || '⭐', { size: 22 })} <span>${a.count > 1 ? t('kidHome.points.times', { reason: word(a.reason), count: a.count }) : t('kidHome.points.youGot', { reason: word(a.reason) })}${many ? html` <span class="small muted">· <bdi>${a.c.name}</bdi></span>` : ''}</span><span class="kh-when">${await when(a)}</span></li>`)
    )}</ul>`
        : html`<p class="small muted" id="kh-awards-none">${t(`kidHome.points.none.${period}`)}</p>`}</section>`;
  }

  // ---- My progress and History (the gradebook's own rules: services/progress.js classProgress, overall, scoreOverall)
  const rows = classes.length ? await myRows(u, classes) : [];
  const withWork = rows.filter(r => progressOf(r).total > 0);
  const progressPanel = withWork.length ? html`<section class="panel kh-sec kh-progress" id="my-progress" aria-labelledby="kh-prog-h"><h2 id="kh-prog-h">${ico('📈', { size: 26 })} ${t('kidHome.progress.title')}</h2>
    <ul class="kh-prog">${withWork.map(r => { const x = progressOf(r); return html`<li><b dir="auto">${r.c.name}</b>
      <div class="kh-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${x.pct}" aria-label="${t('kidHome.progress.workDone', { pct: x.pct })}"><span style="width:${x.pct}%"></span></div>
      <div class="kh-stats"><span>${raw(t('kidHome.progress.done', { done: `<b>${f.int(x.done)}</b>`, total: `<b>${f.int(x.total)}</b>` }))}</span>${x.score !== null ? html`<span>${raw(t('kidHome.progress.score', { pct: `<b>${f.int(x.score)}%</b>` }))}</span>` : ''}</div></li>`; })}</ul></section>` : '';
  const hist = historyOf(rows), all = req.query.history === 'all';
  const result = x => (x.cell.score ? html`<span class="kh-score ${x.cell.score.pct >= 80 ? '' : x.cell.score.pct >= 50 ? 'mid' : 'low'}">${f.int(x.cell.score.pct)}%</span>` : html`<span class="kh-score plain">${t('progress.status.done')}</span>`);
  const historyPanel = hist.length ? html`<section class="panel kh-sec kh-history" id="history" aria-labelledby="kh-hist-h"><div class="kh-sechead"><h2 id="kh-hist-h">${ico('🗓️', { size: 26 })} ${t('kidHome.history.title')}</h2>${hist.length > HISTORY_SHORT ? html`<a class="more" href="${all ? '/home#history' : '/home?history=all#history'}">${all ? t('kidHome.history.fewer') : t('kidHome.history.all')}</a>` : ''}</div>
    <ul class="kh-hist">${await Promise.all(
    (all ? hist : hist.slice(0, HISTORY_SHORT)).map(async x => html`<li><span class="kh-ico" aria-hidden="true">${ico(KIND_ICON[x.cl.kind] || '📚', { size: 24 })}</span>
        <a class="kh-t" href="/class/${x.c.id}/lessons/${x.cl.id}"><b dir="auto">${x.cl.title}</b><span class="kh-sub">${tag(x.c)}${x.cell.last ? html`<span>${await day(x.cell.last, x.c)}</span>` : ''}</span></a>${result(x)}</li>`)
  )}</ul></section>` : '';

  // ---- joining a class (as /classes had it): waiting requests, Join a class (no class yet) or Join another class
  const waiting = await S.myPendingRequests(u.id);
  const joinForm = (id, value = '') => html`<form class="row" data-api="/api/classes/join" novalidate><label class="sr-only" for="${id}">${t('classes.code')}</label>
    <input class="input code-input" id="${id}" name="code" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" dir="ltr" placeholder="ABC123" required value="${value}">
    <button class="btn btn-primary" type="submit">${t('classes.joinButton')}</button><span class="err form-err" role="alert"></span></form>`;
  const code = /^[A-Za-z0-9]{6}$/.test(String(req.query.code || '')) ? String(req.query.code).toUpperCase() : '';
  const joinClass = classes.length && !code
    ? html`<details class="panel kh-joinclass"><summary>${t('classes.joinAnother')}</summary><p class="small muted">${t('classes.joinText')}</p>${joinForm('jc')}</details>`
    : html`<section class="panel kh-joinclass" id="join-class"><h2>${ico('🏫', { size: 26 })} ${t('classes.join')}</h2><p class="small muted">${t('classes.joinText')}</p>${joinForm('jc', code)}</section>`;
  const waitingPanel = waiting.length ? html`<section class="panel"><h2>${ico('⏳', { size: 26 })} ${t('classes.waiting')}</h2><ul class="plain">${waiting.map(w => html`<li>${w.class_name} <span class="muted small">· ${w.school_name}</span></li>`)}</ul></section>` : '';

  const side = deskPanel || joinPanel ? html`<div class="kh-side">${deskPanel}${joinPanel}</div>` : '';
  const body = html`<div class="kh">
    <div class="kh-hi">${avatar(u, 56)}<h1>${t('kidHome.hi', { name: u.display_name })}</h1></div>
    ${await staffInvitesPanel(req)}
    ${classes.map((c, i) => classLiveBanner(req, c, i))}
    ${todoPanel || side ? html`<div class="kh-top${todoPanel ? '' : ' kh-top-one'}">${todoPanel || ''}${side}</div>` : ''}
    ${pointsPanel || progressPanel ? html`<div class="kh-two">${pointsPanel}${progressPanel}</div>` : ''}
    ${historyPanel}
    ${waitingPanel}
    ${!classes.length || code ? joinClass : ''}
    <p class="kh-links"><a class="btn" href="/learn">${ico('💡', { size: 20 })} ${t('kidHome.links.play')}</a><a class="btn" href="/read">${ico('📚', { size: 20 })} ${t('kidHome.links.read')}</a></p>
    ${classes.length && !code ? joinClass : ''}
  </div>`;
  await page(req, res, { title: t('nav.home'), active: 'home', body, head: raw(`<link rel="stylesheet" href="/css/kid-home.css?v=${VERSION}">`), scripts: liveOn() && classes.length ? ['/js/class-live.js'] : [] });
});
