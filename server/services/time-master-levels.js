// Time Master's levels on one student's page (docs/decisions.md "Time Master: audit 6"): under "Also played", the levels
// the student reached in the game's own save, each with its stars ("O'clock ⭐⭐⭐ 24/24"), grouped by band. Free play
// never counts in Work done or the Score; this is what the teacher sees of it.
//
// Where it comes from: the game keeps its progress in its own save (BRB.storage, the key 'time-master-v1', kept by the
// play page in saves.data for the student's account): prog { 'band.part': { best, max, right } }, best and max in
// stars (3 a problem). No schema change: the server reads that row. The save is the student's own and can say
// anything, so only known bands and parts are read, and only whole numbers that make sense (best <= max, max a whole
// number of problems of 3 stars). Level and band names come from the game's own word table (time-master-print.js
// gameParts), in the page's language.
//
// Who: the student's page only, which only the class's staff open (routes/student-report.js: S.canManageClass), and
// only for a student of that class whose Time Master shows under "Also played". Nothing here is sent to any AI.
import { qa } from '../db.js';
import { gameParts } from './time-master-print.js';

export const TM_SAVE_KEY = 'time-master-v1';
const int = x => (Number.isInteger(x) ? x : NaN);

/** The progress object of a save row's data (a JSON object of strings), or null. */
export function progOf(data) {
  try {
    const d = typeof data === 'string' ? JSON.parse(data) : data;
    const raw = d && typeof d === 'object' ? d[TM_SAVE_KEY] : null;
    const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return s && typeof s === 'object' && s.prog && typeof s.prog === 'object' && !Array.isArray(s.prog) ? s.prog : null;
  } catch { return null; }
}

/**
 * The Time Master levels a student finished at least once: [{ band, name, levels: [{ id, name, stars, best, max }] }],
 * bands in the game's order (K-2, then 3-5), levels in the map's order; [] when none. Beat the Clock (timed, its own
 * best only) is not a level and never listed. lang: the page's language.
 */
export async function timeMasterLevels(gameId, userId, lang = 'en') {
  const row = await qa.get('SELECT data FROM saves WHERE game_id=? AND user_id=?', gameId, userId);
  const prog = row ? progOf(row.data) : null;
  if (!prog) return [];
  const { C, I18N } = gameParts();
  const T = { ...I18N.en, ...(I18N[lang] || I18N[String(lang).split('-')[0]] || {}) };
  const out = [];
  for (const band of C.BANDS) {
    const levels = [];
    for (const part of C.PARTS[band]) {
      if (part.kind === 'beat') continue;
      const r = prog[`${band}.${part.id}`];
      if (!r || typeof r !== 'object') continue;
      const best = int(r.best), max = int(r.max);
      if (!(max > 0 && max % 3 === 0 && max <= 36 && best >= 0 && best <= max)) continue;
      levels.push({ id: part.id, name: T[`lv.${part.id}`] || part.id, stars: C.starRating(best, max), best, max });
    }
    if (levels.length) out.push({ band, name: T[`ui.band.${band}`] || band, levels });
  }
  return out;
}
