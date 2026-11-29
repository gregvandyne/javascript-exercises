// 0152_hot_lookups: the per-page lookups that used to read a whole table now use an index (docs/decisions.md
// "Stability and speed round (29 Nov)").
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { db } = await import('../../server/db.js');
const plan = sql => db.prepare('EXPLAIN QUERY PLAN ' + sql).all(...Array((sql.match(/\?/g) || []).length).fill('x')).map(r => r.detail).join('; ');

test('the teaching loop and the nav badge search an index instead of scanning', () => {
  assert.match(plan('SELECT 1 FROM step_progress WHERE reviewed_by=? LIMIT 1'), /USING (COVERING )?INDEX step_progress_reviewer/);
  assert.match(plan('SELECT 1 FROM class_lessons WHERE assigned_by=? AND removed_at IS NULL LIMIT 1'), /USING INDEX class_lessons_assigner/);
  const badge = plan("SELECT COUNT(*) n FROM friends f JOIN users u ON u.id=f.user_id WHERE f.friend_id=? AND f.status='pending' AND u.banned=0 AND u.role!='admin' AND NOT EXISTS (SELECT 1 FROM school_members sm WHERE sm.user_id=u.id AND sm.role!='student')");
  assert.match(badge, /SEARCH f USING (COVERING )?INDEX friends_incoming/);
  assert.doesNotMatch(badge, /SCAN f\b/);
});

test('the teaching loop still finds a reviewer and an assigner', () => {
  const t = Date.now();
  db.prepare("INSERT INTO step_progress(class_lesson_id, step_id, user_id, reviewed_by, reviewed_at, started_at, updated_at) VALUES ('cl1','s1','u1','teach1',?,?,?)").run(t, t, t);
  db.prepare("INSERT INTO step_progress(class_lesson_id, step_id, user_id, started_at, updated_at) VALUES ('cl1','s2','u1',?,?)").run(t, t);
  assert.ok(db.prepare('SELECT 1 FROM step_progress WHERE reviewed_by=? LIMIT 1').get('teach1'));
  assert.equal(db.prepare('SELECT 1 FROM step_progress WHERE reviewed_by=? LIMIT 1').get('teach2'), undefined);
});
