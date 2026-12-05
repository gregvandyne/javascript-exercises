// Where a teacher starts a student in a Science or Math Lab activity (the pilot playthrough, 5 Dec 2026: there was no
// way to give a class one screen or one challenge). The seed's "lab" (labkit/build.mjs: the activity's screens and
// challenges, in order, with their names) gives the choices; each is lesson step options the Lab shell reads
// (labkit/core/lab.js: chapter, level, lock): a screen (chapter=<screen>&lock=1), all the challenges
// (chapter=challenge&lock=1) or one challenge (chapter=challenge&level=<n>&lock=1, counted 1 of 1 when passed). Used by
// the Hub's hand-out sheet (services/homeroom-handouts.js handOut) and the Assign page (routes/game-folders.js).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SEEDS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../seed-games');
const cache = new Map();

/** The seed's lab ({ screens: [{ id, name }], challenges: [{ id, name }] }) for an official activity's slug, or null. */
export function labOf(slug) {
  if (!/^[a-z0-9-]+$/.test(slug || '')) return null;
  if (!cache.has(slug)) {
    let lab = null;
    try {
      const x = JSON.parse(fs.readFileSync(path.join(SEEDS, `${slug}.json`), 'utf8')).lab;
      if (x && Array.isArray(x.screens) && Array.isArray(x.challenges)) lab = x;
    } catch { /* no seed file: not a lab activity */ }
    cache.set(slug, lab);
  }
  return cache.get(slug);
}

/** The choices for a game (an official lab activity; [] for any other): [{ value, label, opts }], the whole activity
 *  first (value ''). value is what a form sends: 'screen:<id>', 'challenges' or 'challenge:<n>' (1-based). */
export function startChoices(t, g) {
  const lab = g && g.source === 'seed' ? labOf(g.slug) : null;
  if (!lab) return [];
  return [
    { value: '', label: t('labStart.whole'), opts: '' },
    ...lab.screens.map(s => ({ value: `screen:${s.id}`, label: t('labStart.screen', { name: s.name }), opts: `chapter=${s.id}&lock=1` })),
    ...(lab.challenges.length ? [{ value: 'challenges', label: t('labStart.challenges'), opts: 'chapter=challenge&lock=1' }] : []),
    ...lab.challenges.map((c, i) => ({ value: `challenge:${i + 1}`, label: t('labStart.challenge', { n: i + 1, name: c.name }), opts: `chapter=challenge&level=${i + 1}&lock=1` })),
  ];
}

/** A choice sent by a form: { opts, title } for a part of the activity, { opts: '' } for the whole of it ('' or none),
 *  or null (not one of this activity's choices). title: the assignment's name, "Spring Street: Challenge 2: Mystery crate". */
export function startOf(t, g, value) {
  const v = String(value || '');
  if (!v) return { opts: '', title: '' };
  const c = startChoices(t, g).find(x => x.value === v);
  return c ? { opts: c.opts, title: `${g.title}: ${c.label}`.slice(0, 100) } : null;
}
