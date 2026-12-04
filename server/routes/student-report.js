// One student's page for the class's staff: /class/:id/student/:uid (docs/decisions.md "Real scores in the gradebook").
// Work done, Score (and what it is made of), late work, a standards summary, recent answers with feedback, live results.
// Who: someone who manages the class (its teachers, the school's admins: S.canManageClass, the gradebook's own rule) and
// only for an active student of that class; everyone else (other teachers, students, the student themself, kids, guests,
// grown-ups) gets the 404 page, signed-out visitors the sign-in page. Printable: the first name only unless the teacher
// ticks "Print the full name"; the name used in games is never printed; no prices, no other student on the page.
import { Router } from 'express';
import { html, raw } from '../views/html.js';
import { page, notFound, VERSION } from '../views/layout.js';
import { avatar } from '../views/components.js';
import { requireUser } from '../auth.js';
import * as S from '../services/schools.js';
import * as SC from '../services/scores.js';
import { studentReport } from '../services/student-report.js';
import { classHeader } from './schools.js';
import { fwName } from '../views/standards.js';
import { liveOn } from '../services/classlive-sessions.js';
import { ico } from '../views/icon.js';
import { getGameBySlug } from '../services/games.js';
import { sharedByStudent } from '../services/flash-share.js';
import { alsoPlayed } from '../services/also-played.js';
import { alsoPlayedSection } from '../views/also-played.js';
import { timeMasterLevels } from '../services/time-master-levels.js';
import * as RF from '../services/reading-fluency.js';

export const router = Router();
const CSS = raw(`<link rel="stylesheet" href="/css/community.css?v=${VERSION}"><link rel="stylesheet" href="/css/schools.css?v=${VERSION}">`);
export const studentHref = (c, p) => `/class/${c.id}/student/${p.id}`;
const SHORT = { month: 'short', day: 'numeric' };
const KIND_ICON = { quiz: '🧩', live: '📡', rubric: '📏', marks: '📏', typing: '⌨️', game: '🎮' };

router.get('/class/:id/student/:uid', requireUser, async (req, res) => {
  const t = req.t, f = req.fmt;
  const c = await S.getClass(String(req.params.id));
  if (!c || !(await S.canManageClass(req.user, c))) return await notFound(req, res, t('progress.errors.notFound'));
  const rep = await studentReport(c.id, String(req.params.uid));
  if (!rep) return await notFound(req, res, t('progress.errors.notFound'));
  const p = rep.student, here = studentHref(c, p);
  // The roster name in two parts, so a print shows the first name alone unless the box is ticked. A student with no
  // roster name has only the name they use in games (never a real name), shown as it is.
  const real = (p.roster_name || '').trim(), gen = p.display_name || p.username;
  const [first, ...rest] = real.split(/\s+/);
  const name = real ? html`<span class="sp-first" dir="auto">${first}</span>${rest.length ? html`<span class="sp-rest" dir="auto"> ${rest.join(' ')}</span>` : ''}` : html`<span dir="auto">${gen}</span>`;
  const pts = sc => (sc ? html`<b dir="ltr">${sc.pct}%</b> <span class="small muted" dir="ltr">${SC.pointsText(sc.earned, sc.possible)}</span>` : html`<span class="muted" aria-hidden="true">–</span><span class="sr-only">${t('gradebook.noScore')}</span>`);
  const lateChip = x => (x.late ? html`<span class="chip-s bad">${ico('⏰', { size: 18 })} ${t('gradebook.student.late')}</span>` : x.lateDone ? html`<span class="chip-s bad">${ico('⏰', { size: 18 })} ${t('gradebook.doneLate')}</span>` : '');
  const stat = (label, value, sub = '') => html`<li class="sp-stat"><span class="sp-stat-v">${value}</span><span class="sp-stat-l">${label}</span>${sub ? html`<span class="small muted">${sub}</span>` : ''}</li>`;
  const itemTitle = it => (it.stepId ? it.title || t(`lessons.kinds.${it.stepKind === 'question' ? 'question' : it.stepKind || 'text'}`) : t('rubrics.attach.lessonTitle'));
  const scored = rep.lessons.filter(({ cell }) => !cell.locked && cell.items.length);
  // A lesson assigned to some students that leaves this one out (counted nowhere: services/progress.js classProgress).
  const notAssigned = html`<span class="muted gb-na" aria-hidden="true">–</span><span class="sr-only">${t('gradebook.notAssigned')}</span>`;
  const stepName = a => a.title || t(`lessons.kinds.${a.kind}`);
  // Flashcards this student shared with this class (services/flash-share.js): their titles, to open in the game.
  const fg = await getGameBySlug('flashcards'), shared = fg ? await sharedByStudent(c, p.id, fg.id) : [];
  // Reading fluency (services/reading-fluency.js), only while READING_FLUENCY is on and for those the tool lets in: the
  // WCPM and accuracy charts, the newest reading, and a way to run another.
  const rf = (await RF.mayClass(req.user, c)) ? await RF.historyOf(req.user, c, p.id) : null;
  const rfLast = rf && rf.length ? rf[rf.length - 1] : null;
  // the level from all the readings (an easy reading is a floor: "at least M"), never the newest reading's alone
  const rfLevel = rfLast ? RF.levelText(RF.levelOf(rf, rfLast.scale, c.grade), rfLast.scale, t) : '';
  const rfSection = rf ? html`<section class="panel" id="fluency" aria-labelledby="sp-rf-h"><h2 id="sp-rf-h">${ico('📖', { size: 28 })} ${t('fluency.student.title')}</h2>
      ${rfLast && rfLast.numbers ? html`<p>${t('fluency.student.latest', { date: f.date(rfLast.readAt, SHORT), wcpm: Math.round(rfLast.numbers.wcpm), accuracy: Math.round(rfLast.numbers.accuracy * 100) })}${rfLevel ? html` ${rfLevel}` : ''}</p>
        <div class="rf-charts">${raw(RF.chartsHtml(rf, t, f))}</div><p class="small muted">${t('fluency.scale.estimate')}</p>` : html`<p class="muted">${t('fluency.student.none')}</p>`}
      <p class="noprint"><a class="btn btn-sm" href="/teach/reading-fluency?class=${encodeURIComponent(c.id)}&amp;student=${encodeURIComponent(p.id)}">${t('fluency.student.run')}</a></p></section>` : '';
  const body = html`<div class="noprint">${await classHeader(req, c, 'progress')}</div>
  <article class="printdoc sp-page" id="student-report">
    <div class="row printbar sp-tools"><a class="btn btn-sm" href="/class/${c.id}/progress">← ${t('gradebook.student.back')}</a>
      <label class="chk sp-fullname"><input type="checkbox" id="sp-full"> ${t('gradebook.student.printFull')}</label>
      <button class="btn btn-primary btn-sm" type="button" data-print>${ico('🖨️', { size: 18 })} ${t('gradebook.student.print')}</button></div>
    <p class="small muted noprint sp-printhint">${t('gradebook.student.printHint')}</p>
    <header class="sp-head"><span class="noprint">${avatar(p, 56)}</span><div><h2 class="sp-name">${name}</h2>
      <p class="muted sp-sub">${real && gen && gen !== real ? html`<span class="noprint">${t('gradebook.names.inGames')}: <bdi>${gen}</bdi> · </span>` : ''}<span dir="auto">${c.name}</span> · <span>${f.date(Date.now())}</span></p></div></header>
    <ul class="plain sp-stats">
      ${stat(t('gradebook.workDone'), rep.workDone === null ? '–' : html`<span dir="ltr">${rep.workDone}%</span>`)}
      ${stat(t('gradebook.score'), rep.score ? html`<span dir="ltr">${rep.score.pct}%</span>` : '–', rep.score ? html`<span dir="ltr">${SC.pointsText(rep.score.earned, rep.score.possible)}</span>` : t('gradebook.noScore'))}
      ${stat(t('gradebook.student.lateLessons'), f.int(rep.lateCount))}
      ${rep.toRead ? html`<li class="sp-stat noprint"><span class="sp-stat-v">${f.int(rep.toRead)}</span><span class="sp-stat-l">${t('progress.key.toRead')}</span></li>` : ''}
    </ul>
    <section class="panel" aria-labelledby="sp-lessons-h"><h2 id="sp-lessons-h">${ico('📚', { size: 28 })} ${t('school.classTabs.lessons')}</h2>
      ${rep.lessons.length ? html`<div class="gbwrap" tabindex="0" role="region" aria-labelledby="sp-lessons-h"><table class="tbl sp-table">
        <thead><tr><th scope="col">${t('gradebook.student.lesson')}</th><th scope="col">${t('gradebook.workDone')}</th><th scope="col">${t('gradebook.score')}</th><th scope="col">${t('gradebook.student.due')}</th></tr></thead>
        <tbody>${rep.lessons.map(({ cl, cell: x }) => html`<tr><th scope="row"><a href="/class/${c.id}/progress/${cl.id}#s-${p.id}" dir="auto">${cl.title}</a></th>
          <td data-label="${t('gradebook.workDone')}">${x.na ? notAssigned : x.locked ? html`<span class="chip-s">${ico('🔒', { size: 18 })} ${t('lessons.class.opensOn', { date: f.day(cl.opens_at, SHORT) })}</span>` : html`<span class="gb-num" dir="ltr">${x.done}/${x.total}</span>`}</td>
          <td data-label="${t('gradebook.score')}">${x.na ? notAssigned : x.locked ? html`<span class="muted">–</span>` : pts(x.score)}</td>
          <td data-label="${t('gradebook.student.due')}">${cl.due_at ? html`<span class="nw">${f.day(cl.due_at, SHORT)}</span> ` : html`<span class="muted">–</span>`}${lateChip(x)}</td></tr>`)}</tbody></table></div>`
        : html`<p class="muted">${t('progress.gradebook.noLessons')}</p>`}
      ${rep.removed.length ? html`<h3 class="sp-removedh" id="sp-removed-h">${t('gradebook.student.removedH')}</h3>
        <p class="small muted">${t('gradebook.student.removedText')}</p>
        <div class="gbwrap" tabindex="0" role="region" aria-labelledby="sp-removed-h"><table class="tbl sp-table sp-removed">
        <thead><tr><th scope="col">${t('gradebook.student.lesson')}</th><th scope="col">${t('gradebook.workDone')}</th><th scope="col">${t('gradebook.student.removedWhen')}</th></tr></thead>
        <tbody>${rep.removed.map(r => html`<tr><th scope="row" dir="auto">${r.title}</th>
          <td data-label="${t('gradebook.workDone')}"><span class="gb-num" dir="ltr">${r.done}/${r.total}</span></td>
          <td data-label="${t('gradebook.student.removedWhen')}"><span class="chip-s">${t(r.takenBack ? 'gradebook.student.takenBack' : 'gradebook.student.removed')}</span> <span class="nw">${f.day(r.removed_at, SHORT)}</span></td></tr>`)}</tbody></table></div>` : ''}</section>
    <section class="panel" id="score" aria-labelledby="sp-score-h"><h2 id="sp-score-h">${ico('🎯', { size: 28 })} ${t('gradebook.student.scoreH')}</h2>
      <p class="small muted">${t('gradebook.help.score')} ${t('gradebook.help.scoreGames')}</p>
      ${scored.length ? html`<div class="gbwrap" tabindex="0" role="region" aria-labelledby="sp-score-h"><table class="tbl sp-table sp-items">
        <thead><tr><th scope="col">${t('gradebook.student.work')}</th><th scope="col">${t('gradebook.student.type')}</th><th scope="col">${t('gradebook.student.points')}</th></tr></thead>
        ${scored.map(({ cl, cell }) => html`<tbody><tr class="sp-lessonrow"><th scope="colgroup" colspan="2" dir="auto">${cl.title}</th><td>${pts(cell.score)}</td></tr>
          ${cell.items.map(it => html`<tr><th scope="row" dir="auto">${itemTitle(it)}</th><td data-label="${t('gradebook.student.type')}"><span aria-hidden="true">${KIND_ICON[it.kind]}</span> ${t(`gradebook.kind.${it.kind}`)}</td><td data-label="${t('gradebook.student.points')}"><span class="gb-num" dir="ltr">${SC.pointsText(it.earned, it.possible)}</span></td></tr>`)}</tbody>`)}
        <tfoot><tr><th scope="row" colspan="2">${t('gradebook.score')}</th><td>${pts(rep.score)}</td></tr></tfoot></table></div>`
        : html`<p class="notice">${t('gradebook.student.none')}</p>`}</section>
    <section class="panel" aria-labelledby="sp-std-h"><h2 id="sp-std-h">${ico('🧭', { size: 28 })} ${t('school.classTabs.standards')}</h2>
      ${rep.standards.length ? html`<ul class="plain sp-std">${rep.standards.map(s => html`<li><b>${fwName(t, s.fw)}</b> <span>${t('gradebook.student.standardsLine', { meets: s.meets, developing: s.developing, practiced: s.practiced })}</span>
        <a class="noprint" href="/class/${c.id}/standards?fw=${s.fw}&student=${p.id}">${t('gradebook.student.standardsOpen')}</a></li>`)}</ul>`
        : html`<p class="muted">${t('gradebook.student.noStandards')}</p>`}</section>
    <section class="panel" aria-labelledby="sp-ans-h"><h2 id="sp-ans-h">${ico('✍️', { size: 28 })} ${t('gradebook.student.answers')}</h2>
      ${rep.answers.length || rep.notes.length ? html`<ul class="plain answerlist">
        ${rep.answers.map(a => html`<li class="answercard ${a.reviewed_at ? 'is-read' : ''}"><div class="ac-head"><b dir="auto">${a.lesson}</b><span class="small muted" dir="auto">${stepName(a)}</span><span class="small muted">${f.ago(a.updated_at)}</span>${a.kind === 'question' ? (a.reviewed_at ? html`<span class="chip-s">${ico('✔️', { size: 18 })} ${t('progress.lesson.read')}</span>` : html`<a class="chip-s warn noprint" href="/class/${c.id}/progress/${a.cl}#a-${a.sid}-${p.id}">${ico('✍️', { size: 18 })} ${t('progress.lesson.new')}</a>`) : ''}</div>
          ${a.kind === 'question' ? html`<p class="small muted q-text" dir="auto">${a.body}</p><p class="ac-answer" dir="auto">${a.answer}</p>` : ''}
          ${a.feedback ? html`<div class="feedback"><b>${ico('💬', { size: 18 })} ${t('gradebook.student.feedback')}</b><p dir="auto">${a.feedback}</p></div>` : ''}</li>`)}
        ${rep.notes.map(n => html`<li class="answercard is-read"><div class="ac-head"><b dir="auto">${n.lesson}</b><span class="small muted" dir="auto">${n.sid ? n.title || t('rubrics.gradebook.key') : t('rubrics.attach.lessonTitle')}</span><span class="small muted">${f.ago(n.scored_at)}</span></div>
          <div class="feedback"><b>${ico('💬', { size: 18 })} ${t('gradebook.student.feedback')}</b><p dir="auto">${n.feedback}</p></div></li>`)}</ul>`
        : html`<p class="muted">${t('gradebook.student.noAnswers')}</p>`}</section>
    ${shared.length ? html`<section class="panel noprint" id="sp-flash" aria-labelledby="sp-flash-h"><h2 id="sp-flash-h">${ico('🗂️', { size: 28 })} ${t('flash.shared.title')}</h2>
      <ul class="plain sp-live">${shared.map(x => html`<li><a href="/play/flashcards?chapter=${x.id}&amp;lock=1" dir="auto">${x.title || t('flash.results.title')}</a> <span class="small muted">${t('flash.shared.cards', { count: x.n })}</span>${x.hidden ? html` <span class="chip-s">${t('flash.shared.hidden')}</span>` : ''}</li>`)}</ul></section>` : ''}
    ${alsoPlayedSection({ t, f, list: await Promise.all(
    ((await alsoPlayed(c.id, { userId: p.id })).get(p.id) || []).map(async x => x.slug === 'time-master' ? { ...x, levels: await timeMasterLevels(x.gameId, p.id, req.locale) } : x)
  ) })}
    ${liveOn() || rep.live.length ? html`<section class="panel" aria-labelledby="sp-live-h"><h2 id="sp-live-h">${ico('📡', { size: 28 })} ${t('live.panel.title')}</h2>
      ${rep.live.length ? html`<ul class="plain sp-live">${rep.live.map(({ run, result }) => html`<li><a href="/live/results/${run.id}" dir="auto">${run.title || t('live.results.title')}</a> <span class="small muted">${f.day(run.ended_at, SHORT)}</span>
        ${result ? html`<b class="gb-num" dir="ltr">${result.right}/${result.total}</b>` : html`<span>✓ ${t('gradebook.live.keyPlayed')}</span>`}${run.linked ? html` <span class="chip-s" title="${t('gradebook.live.linked')}">${ico('📚', { size: 18 })}<span class="sr-only"> ${t('gradebook.live.linked')}</span></span>` : ''}</li>`)}</ul>`
        : html`<p class="muted">${t('gradebook.student.noLive')}</p>`}</section>` : ''}
    ${rfSection}
  </article>`;
  res.set('Cache-Control', 'no-store');
  await page(req, res, { title: `${real ? first : gen} · ${c.name}`, active: 'classes', body, head: rf ? html`${CSS}${raw(`<link rel="stylesheet" href="/css/reading-fluency.css?v=${VERSION}">`)}` : CSS, scripts: ['/js/schools.js', '/js/print.js'], back: `/class/${c.id}/progress`, backLabel: t('progress.gradebook.title') });
});
