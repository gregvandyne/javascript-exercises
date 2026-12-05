// The Science and Math Lab registry (docs/plans/science-and-math-lab.md; the pilot playthrough, 5 Dec 2026): every lab
// activity, in its collection's order, from labkit/activities.json and each labkit/activities/<slug>/activity.json. The
// server reads it here, so a new activity is listed once and every place agrees: Learn (server/learn.js LEARNING, HUBS,
// SHELF_INFO, LAB_ACTIVITIES), the chat (companion-games.js GAMES_META, companion.js LAB_LINE, companion-help.js
// lab-activity), read aloud (tts-lines.js) and Start at (services/lab-starts.js reads the seed's lab).
// The pilot found these drifting when each was written by hand (Spring Street's standards made up, a stale page title).
//
// activity.json (labkit/build.mjs writes the seed .json's about and lab from it):
//   title, models, about { topics, goals, grades "6-8", minutes }   what the About panel shows
//   emoji        the activity's own icon (To do, cards; never a generic game pad)
//   short        a few words for the chat's line ("springs, forces and energy")
//   teaches      schema.org teaches (Learn's structured data)
//   search       the chat's search words (topics a teacher might type)
//   standards    every standard it covers (each also in the seed's tags: tests/unit/lab-registry.test.js)
//   aloud        what it reads aloud, for the chat
//   spoken       optional: the read-aloud keys (a regex source); fills: keys put into a spoken line
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));

/** The collections and their activities, in order: { science: [...], 'math-lab': [...] }. */
export const COLLECTION_SLUGS = read(path.join(HERE, 'activities.json'));
/** The collection's subject on Learn and in the chat. */
export const SUBJECT_OF = { science: 'science', 'math-lab': 'math' };
/** The default read-aloud keys of a lab activity: the lead, each screen's description, the challenges' goals and
 *  hints, and Check's messages. Labels, the side panel and readouts are shown, never read. */
export const SPOKEN = '^(?:lead$|screen\\.\\w+\\.d$|goal\\.|hint\\.|check\\.|ok\\.)';

const camel = s => s.replace(/-(\w)/g, (m, c) => c.toUpperCase());
const band = s => { const m = /^(K|\d+)-(\d+)$/.exec(s); return [m[1] === 'K' ? 0 : +m[1], +m[2]]; };

/** Every lab activity, in collection order: its activity.json and what follows from it. */
export const LABS = Object.entries(COLLECTION_SLUGS).flatMap(([collection, slugs]) => slugs.map(slug => {
  const a = read(path.join(HERE, 'activities', slug, 'activity.json'));
  return { slug, collection, subject: SUBJECT_OF[collection], key: camel(slug), title: a.title, emoji: a.emoji, short: a.short,
    teaches: a.teaches, search: a.search, standards: a.standards, aloud: a.aloud, spoken: a.spoken || SPOKEN, fills: a.fills || null,
    grades: band(a.about.grades), gradesText: a.about.grades, minutes: a.about.minutes, about: a.about };
}));
export const labOf = slug => LABS.find(l => l.slug === slug) || null;
