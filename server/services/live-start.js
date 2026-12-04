// Live games start in the Hub (docs/decisions.md "Live games start in the Hub"). The owner: every live game is started
// from a class's Hub, in its live layer (public/js/homeroom-livegame.js), never on a page of its own. /live and the old
// links to it (/live?game=, ?mode=, ?cl=, ?class=, ?set=, ?starter=, from Studio, Find Oomba lessons, /learn, a game's
// page, the Oomba chat, a lesson's Host live, the marketing pages, saved links) come here (routes/live.js): the class's
// Hub with ?live=<what was picked>, and the Hub opens the layer with it preselected. The Hub's layer itself asks for
// /live?...&in=hr, which stays the setup page.
import * as S from './schools.js';
import * as L from './lessons.js';
import { canUseClass } from './homeroom.js';

import { filterAsync } from '../db/each.js';

/** What /live may preselect, carried to the Hub's layer as they were. */
export const KEEP = Object.freeze(['game', 'mode', 'cl', 'step', 'starter', 'set']);
/** /live's preselect as the Hub's ?live= value: its own query ("mode=board"), or '1' for none. */
export function liveParam(query = {}) {
  const p = new URLSearchParams();
  for (const k of KEEP) { const v = query[k]; if (typeof v === 'string' && v && v.length <= 200) p.set(k, v); }
  return p.toString() || '1';
}
/** A class's Hub with its live layer opening (the preselect kept). */
export const hubLive = (classId, query = {}) => `/class/${encodeURIComponent(classId)}/hub?live=${encodeURIComponent(liveParam(query))}`;

/**
 * Where /live (outside the Hub's layer) takes this host. family: they may host for their family (no class needed).
 * -> { go: a Hub's address } (the class named by ?class= or a lesson's ?cl=, or their one class with a Hub)
 *  | { pick: [classes] } (several: "Which class?")
 *  | { none: true } (no class: "Make a class" first; nobody hosts outside a class)
 *    (routes/live.js: a co-host's invites and the rooms they help run come first on "Which class?" and this page)
 *  | null (the setup page as before, for a class only: their classes have no Hub because the Hub is off (HOMEROOM) or
 *          they are not on HOMEROOM_USERS; every teacher has it otherwise, plan or not: docs/decisions.md "The Hub is
 *          free for every teacher"; or a grown-up's family)
 */
export async function startFor(u, query = {}, { family = false } = {}) {
  const teaching = await S.classesOf(u.id, 'teacher');
  const hubs = await filterAsync(teaching, async c => await canUseClass(u, c));
  let want = typeof query.class === 'string' ? query.class : '';
  if (!want && typeof query.cl === 'string') { const cl = await L.getClassLesson(query.cl); if (cl) want = cl.class_id; }
  const named = want ? hubs.find(c => c.id === want) : null;
  if (named) return { go: hubLive(named.id, query) };
  // (a class of theirs without a Hub, asked for by name: its setup page)
  if (want && teaching.some(c => c.id === want)) return null;
  if (hubs.length === 1) return { go: hubLive(hubs[0].id, query) };
  if (hubs.length > 1) return { pick: hubs };
  if (teaching.length || family) return null;
  return { none: true };
}
