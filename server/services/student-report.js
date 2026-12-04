// One student's work in one class, for the class's staff (routes/student-report.js; docs/decisions.md "Real scores in the
// gradebook"): the same figures as the gradebook row (Work done, Score, late), what the Score is made of, a standards
// summary, recent written answers with the teacher's feedback, and live game results. Read only; nothing here is shown
// to a student, another family or the projector, and nothing is sent to an AI.
import { now, q } from '../db.js';
import * as P from './progress.js';
import * as SC from './scores.js';
import * as STD from './standards.js';
import * as CC from './standards-ccss.js';
import './rubric-standards.js';   // rubric scores as standards evidence (the same view the Standards tab shows)
import * as FW from '../standards/frameworks.js';
import { assignedSql } from './lessons.js';

/** A lesson assigned to some students that leaves this one out has a cell with na: true (shown as not assigned, counted
 *  nowhere: progress.classProgress).
 *  -> null (not an active student of the class) | { student, lessons: [{ cl, cell }], workDone | null, score, lateCount,
 *  toRead, answers, notes, live: [{ run, result }], standards: [{ fw, meets, developing, practiced }],
 *  removed: [{ id, title, removed_at, done, total, last, takenBack }] (work on lessons no longer in the class) } */
export async function studentReport(classId, userId, t = now()) {
  const gb = await P.classProgress(classId, t);
  const p = gb.students.find(x => x.id === userId);
  if (!p) return null;
  const answers = await q.all(`SELECT p.class_lesson_id cl, p.step_id sid, p.answer, p.feedback, p.reviewed_at, p.updated_at, p.status, s.kind, s.title, s.body, l.title lesson
    FROM step_progress p JOIN class_lessons c ON c.id=p.class_lesson_id AND c.removed_at IS NULL JOIN lessons l ON l.id=c.lesson_id
    JOIN lesson_steps s ON s.id=p.step_id AND s.lesson_id=c.lesson_id
    WHERE c.class_id=? AND p.user_id=? AND ${assignedSql('c.id', 'p.user_id')} AND ((s.kind='question' AND p.answer!='') OR (s.kind='build' AND p.feedback!='')) ORDER BY p.updated_at DESC LIMIT 10`, classId, userId);
  // The teacher's written feedback given with a rubric score (a step's or the whole lesson's).
  const notes = await q.all(`SELECT r.class_lesson_id cl, r.step_id sid, r.feedback, r.scored_at, l.title lesson, s.title FROM rubric_scores r
    JOIN class_lessons c ON c.id=r.class_lesson_id AND c.removed_at IS NULL JOIN lessons l ON l.id=c.lesson_id
    LEFT JOIN lesson_steps s ON r.step_id!='' AND s.id=r.step_id AND s.lesson_id=c.lesson_id
    WHERE c.class_id=? AND r.user_id=? AND ${assignedSql('c.id', 'r.user_id')} AND r.feedback!='' AND (r.step_id='' OR s.id IS NOT NULL) ORDER BY r.scored_at DESC LIMIT 10`, classId, userId);
  // Work kept from lessons no longer in the class (taken back in the Hub, or Remove from class): never lost from sight.
  // Each with what was done of it, and whether the Hub took it back (a handout) or it was removed; handing it out or
  // assigning it again brings it back with this work (services/lessons.js assign, assignAgain). Not in Work done or
  // the Score, like anything not assigned now.
  const removed = (await q.all(`SELECT c.id, l.title, c.removed_at, (SELECT COUNT(*) FROM lesson_steps x WHERE x.lesson_id=c.lesson_id) total,
      SUM(p.status='done') done, MAX(p.updated_at) last, EXISTS (SELECT 1 FROM homeroom_handouts h WHERE h.class_lesson_id=c.id) takenBack
    FROM step_progress p JOIN class_lessons c ON c.id=p.class_lesson_id AND c.removed_at IS NOT NULL JOIN lessons l ON l.id=c.lesson_id
    JOIN lesson_steps s ON s.id=p.step_id AND s.lesson_id=c.lesson_id
    WHERE c.class_id=? AND p.user_id=? AND ${assignedSql('c.id', 'p.user_id')} GROUP BY c.id, l.title ORDER BY c.removed_at DESC LIMIT 50`, classId, userId))
    .map(r => ({ ...r, done: Math.min(r.done || 0, r.total), takenBack: !!r.takenBack }));
  const lv = await SC.classLive(classId, 12);
  const live = lv.runs.filter(r => lv.by.has(`${r.id}:${userId}`)).map(r => ({ run: r, result: lv.by.get(`${r.id}:${userId}`) }));
  // Standards: how many this student meets, is developing or has practiced, per framework with any evidence.
  const standards = [];
  const count = (fw, levels) => { const n = { fw, meets: 0, developing: 0, practiced: 0 }; for (const l of levels) if (l in n) n[l]++; if (n.meets + n.developing + n.practiced) standards.push(n); };
  count('csta', (await STD.classStandards(classId)).rows.map(r => { const x = r.by.get(userId); return !x ? 'none' : x.meets ? 'meets' : x.checked || x.applied ? 'developing' : x.practiced ? 'practiced' : 'none'; }));
  for (const fw of FW.IDS.filter(FW.isCcss)) count(fw, (await CC.classView(classId, fw)).rows.map(r => (r.by.get(userId) || { level: 'none' }).level));
  return {
    student: p, lessons: gb.lessons.map((cl, i) => ({ cl, cell: p.cells[i] })),
    workDone: P.hasOpenWork(p) ? p.overall : null, score: p.score, lateCount: p.lateCount,
    toRead: p.cells.reduce((n, x) => n + (x.toRead || 0), 0), answers, notes, live, standards, removed,
  };
}
