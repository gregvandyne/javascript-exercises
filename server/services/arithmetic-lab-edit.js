// Arithmetic Lab's editor, for a change asked in the Oomba chat (docs/decisions.md "Chat edits from anywhere (29 Nov)";
// services/companion-actions/edits.js). The change goes through the game's OWN code: its problem generator, its checks,
// parseItem and toItem (tools/box-by-box/src/lib/logic.ts: pure, no DOM, so Node loads the TypeScript as it is, as the
// box-by-box tests do), exactly as the editor's How many, Mode and "A new set for each student" do it
// (tools/box-by-box/src/pages/Editor.svelte setCount, setLevel, setPerStudent). The saved set is checked again by the
// server's own cleaner (game-sets.js cleanBoxItems) when it is saved.
//
// The editor keeps the teacher's activities in their game save too (activities.svelte.ts: { setId, shared, problems,
// settings, plan, ... } under KEY): an activity there that is in step with the saved set is brought along with the
// change (syncSave), so the editor opens it as it is now and never saves the old problems back over it.
import fs from 'node:fs';
import * as games from './games.js';

let L = null;
try { L = await import(new URL('../../tools/box-by-box/src/lib/logic.ts', import.meta.url)); } catch { L = null; }
/** Is the game's own code here (it is wherever the server runs: the Dockerfile copies it)? */
export const ready = () => !!L;

/** The editor's Mode tabs (Editor.svelte TABS): the levels a teacher picks there. */
export const LEVELS = Object.freeze(['watch', 'countUp', 'guided', 'onMyOwn']);
export const MAX = 100;

// The game's own words (src/i18n/<lang>.json), for the card: a level's and a kind's name in the teacher's language.
const WORDS = new Map();
function words(lang) {
  const code = String(lang || 'en');
  for (const c of [code, code.split('-')[0], 'en']) {
    if (WORDS.has(c)) return WORDS.get(c);
    try {
      const w = JSON.parse(fs.readFileSync(new URL(`../../tools/box-by-box/src/i18n/${c}.json`, import.meta.url), 'utf8'));
      WORDS.set(c, w); return w;
    } catch { /* the next one */ }
  }
  return {};
}
const en = () => words('en');
export const levelName = (l, lang) => words(lang)[`ui.level.${l}`] || en()[`ui.level.${l}`] || l;
export const kindName = (k, lang) => words(lang)[`ui.kind.${k}`] || en()[`ui.kind.${k}`] || k;

/** The editor's widen (Editor.svelte widen): a range made wide enough for the problems the activity has, within the
 *  kind's own limits, so new problems are of the same size as the ones it keeps. Whole numbers only (as there). */
function widen(s, plan, ps) {
  const out = { ...plan };
  s.ranges.forEach((r, f) => {
    const [lo, hi] = out[r.key] || [r.limits[0], r.limits[1]];
    const vs = ps.map(p => p[f]);
    if (!vs.length) return;
    const small = Math.min(...vs), big = Math.max(...vs);
    const a = small < lo ? Math.max(r.limits[0], Math.min(small, 10 ** (String(small).length - 1))) : lo;
    const b = big > hi ? Math.min(r.limits[1], Math.max(big, 10 ** String(big).length - 1)) : hi;
    out[r.key] = [a, b];
  });
  return out;
}

/** What an activity is now: { kind, problems, level, perStudent, numbers, method } (null: not one the game plays). */
export function read(item) {
  if (!L) return null;
  const p = L.parseItem(item);
  if (!p) return null;
  return { kind: p.kind, problems: p.problems.length, level: p.settings.level, perStudent: !!p.settings.perStudent, numbers: L.numbersOf(p.plan && p.plan.numbers), method: p.settings.method };
}

/**
 * The activity's item with the change made the editor's way. change: { problems?: n, level?: one of LEVELS, perStudent?:
 * bool }; rand: the random numbers (tests pass a seeded one). -> { item, changes: [{ k, from, to }], kept, more }
 * | { why: 'unreadable' | 'problems' | 'level' | 'short' | 'same', can? }
 */
export function edit(item, change, rand = Math.random) {
  if (!L) return { why: 'unreadable' };
  const p = L.parseItem(item);
  if (!p) return { why: 'unreadable' };
  const k = L.kindInfo(p.kind), s = k.settings;
  const numbers = L.numbersOf(p.plan && p.plan.numbers);
  const method = p.settings.method;
  // the plan as the editor has it when the activity opens (activities.svelte.ts adopt)
  let plan = p.settings.perStudent || !p.problems.length ? { ...p.plan } : { ...p.plan, count: p.problems.length };
  let problems = p.problems.map(x => [x[0], x[1]]);
  const settings = { ...p.settings, custom: { ...p.settings.custom } };
  const changes = [];
  let kept = problems.length, more = 0;
  if (change.problems !== undefined) {
    const n = change.problems;
    if (!Number.isInteger(n) || n < 1 || n > MAX) return { why: 'problems' };
    const was = problems.length || plan.count || k.setSize;
    if (n !== was) {
      if (numbers !== 'decimal') plan = widen(s, plan, problems);
      // Editor.svelte setCount: keep the first n, make the rest with the game's generator, never one it already has
      plan.count = n;
      const keep = problems.slice(0, n);
      const extra = n > keep.length ? s.generate({ ...plan, count: n - keep.length, method }, rand, keep) : [];
      const all = [...keep, ...extra];
      if (all.length < n) return { why: 'short', can: all.length };
      // every problem passes the game's own check for this kind, numbers and method
      if (all.some(([a, b]) => L.checkProblem(p.kind, a, b, numbers, method) !== null)) return { why: 'short', can: keep.length };
      problems = all; kept = keep.length; more = extra.length;
      changes.push({ k: 'problems', from: was, to: n });
    }
  }
  if (change.level !== undefined) {
    if (!LEVELS.includes(change.level) || !k.levels.includes(change.level)) return { why: 'level' };
    if (change.level !== settings.level) { changes.push({ k: 'level', from: settings.level, to: change.level }); settings.level = change.level; }
  }
  if (change.perStudent !== undefined) {
    const v = change.perStudent === true;
    if (v !== settings.perStudent) { changes.push({ k: 'perStudent', from: settings.perStudent, to: v }); settings.perStudent = v; }
  }
  if (!changes.length) return { why: 'same' };
  const next = L.toItem({ kind: p.kind, problems, settings, plan });
  return { item: next, changes, kept, more };
}

// ---------------------------------------------------------------- the editor's own list, in the teacher's game save
const KEY = 'box-by-box-activities-v1';
const parse = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** The editor's activities kept for this saved set that are in step with `from` (the item saved there now): each is
 *  brought to `to` (its problems, settings and plan as the editor reads an opened set: activities.svelte.ts adopt), and
 *  marked shared as `to`, so the editor shows it as saved. title: its new name, when it changes. One the teacher changed
 *  in the editor and did not save yet is left as it is. -> how many were brought along. */
export async function syncSave(gameId, userId, setId, from, to, title = null) {
  if (!L) return 0;
  const data = await games.getSave(gameId, userId);
  const list = parse(data[KEY], null);
  if (!Array.isArray(list)) return 0;
  const p = L.parseItem(to); if (!p) return 0;
  let n = 0;
  for (const a of list) {
    if (!a || a.setId !== setId) continue;
    let mine = null;
    try { mine = L.toItem({ kind: a.kind, problems: a.problems || [], settings: { ...(a.settings || {}), custom: L.parseFlags(flags(a.settings && a.settings.custom)) }, plan: a.plan || {} }); } catch { mine = null; }
    if (a.shared !== JSON.stringify(from) || !mine || !same(mine, from)) continue;
    a.kind = p.kind;
    a.problems = p.problems.map(x => [x[0], x[1]]);
    a.settings = { ...p.settings, custom: { ...p.settings.custom } };
    a.plan = p.settings.perStudent || !p.problems.length ? p.plan : { ...p.plan, count: p.problems.length };
    a.shared = JSON.stringify(to);
    a.savedAt = Date.now();
    delete a.edited;
    if (title !== null) a.title = title;
    n++;
  }
  if (n) await games.putSave(gameId, userId, { ...data, [KEY]: JSON.stringify(list) });
  return n;
}
const flags = c => (c && typeof c === 'object' ? ['spotlight', 'prompt', 'zoom', 'build', 'drawSigns', 'bringDown', 'markNow'].map(f => (c[f] === false ? '0' : '1')).join('') : null);
