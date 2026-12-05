// "Also played" on a class's Progress page and on one student's page (docs/decisions.md "Also played"): the Learn games
// (Oomba's own games on the Learn shelf) each student of the class played on their own, outside assigned work. For each
// game: how many times they opened it, when they last played it and their own best score (with its few words, such as
// "8/8"), counts only. Never a ranking: the rows are the class's roster in its own order, and nothing is compared.
//
// Who and what (the same rule the gradebook keeps: the class's staff see their own students' work):
//   - the pages that show it are the class's staff's only (routes/progress.js loadClass: S.canManageClass; the student's
//     page: its own check), so no student, kid, grown-up or guest ever sees it;
//   - only active students of that class, and only plays from the student's own account (plays.user_id) made while they
//     were in the class (started at or after their class_members.joined_at);
//   - only plays on their own: a game opened from a lesson step or a course step is recorded with via 'lesson' or
//     'course' (public/js/play.js, migration 0149) and is that work's, shown in the gradebook, not here;
//   - a best score counts only when it was set while they were in the class (scores.created_at), so a score from
//     before they joined is never shown; a game played without a score shows the plays alone.
// Students appear only as account ids here; their names come from the page's roster.
import { q } from '../db.js';
import { localizeGame } from './games.js';
import { gameHidden } from './game-focus.js';

/** The Learn games played on their own by a class's active students: Map userId -> [{ gameId, slug, title, icon, plays,
 *  last, score, label }] (each student's games, the last played first). userId: one student only. */
export async function alsoPlayed(classId, { userId = null } = {}) {
  const rows = await q.all(`SELECT p.user_id u, g.id gid, g.slug, g.title, g.icon, g.l10n, g.source, COUNT(*) n, MAX(p.started_at) last,
      (SELECT s.score FROM scores s WHERE s.game_id=g.id AND s.user_id=p.user_id AND s.created_at>=m.joined_at ORDER BY s.score DESC LIMIT 1) score,
      (SELECT s.label FROM scores s WHERE s.game_id=g.id AND s.user_id=p.user_id AND s.created_at>=m.joined_at ORDER BY s.score DESC LIMIT 1) label
    FROM plays p
    JOIN class_members m ON m.class_id=? AND m.user_id=p.user_id AND m.role='student' AND m.status='active'
    JOIN games g ON g.id=p.game_id AND g.source='seed' AND g.shelf='learn'
    WHERE p.user_id IS NOT NULL AND p.via='' AND p.started_at>=m.joined_at ${userId ? 'AND p.user_id=?' : ''}
    GROUP BY p.user_id, g.id, m.joined_at ORDER BY last DESC`, classId, ...(userId ? [userId] : []));
  const out = new Map();
  for (const r of rows) {
    if (gameHidden(r)) continue;
    const g = localizeGame({ title: r.title, l10n: r.l10n });
    let a = out.get(r.u); if (!a) out.set(r.u, a = []);
    a.push({ gameId: r.gid, slug: r.slug, title: g.title, icon: r.icon || '', plays: r.n, last: r.last, score: r.score === null ? null : r.score, label: r.label || '' });
  }
  return out;
}
