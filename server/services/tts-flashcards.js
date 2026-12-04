// Flashcards: AI voices for cards (docs/decisions.md "Flashcards: AI voices for cards (3 Dec 2026)"; routes/tts.js
// ctx 'game' with a card). The page never has text read: it names the card ({ lib } a ready-made set's id, or { set } a
// saved set's id; i the card's number; side 't' the term or 'd' the definition) and this file reads that card's words
// from our own copy:
//   - a ready-made library set: our own words, from the repository's seed-games/flashcards.html (its flash-library
//     block, evaluated with node:vm in an empty context, as tts-lines.js reads a game's I18N block; never the copy in
//     the database);
//   - a saved set (game_sets): only one made by a grown-up who may host (a teacher, school staff, a parent: the sets the
//     game does not keep private), whose words went through the site's text filter when it was saved
//     (game-sets.js cleanFlashItems). A student's or a child's own set (routes/games.js privateSet), shared with a class
//     or not, is never read by the AI voice; nor is a draft, an unsaved list or anything a guest typed (they have no id).
// What is read is the card's side with its phonics notes left out, by the game's own FlashCore.spoken (its flash-core
// block, from the same file), so the AI voice and the device's voice can never say different words. A card's note under
// its term (its 5th element: a sight word's sounds, docs/decisions.md "Flashcards: sounds on the word side, double-sided
// print (3 Dec 2026)") is never read: side 't' is the term alone, side 'd' the definition alone. The words the page
// sent are only compared with it (a set changed since the page opened it, or a draft with edits, is refused and read by
// the device's voice).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import * as gameSets from './game-sets.js';
import { getUser } from '../auth.js';
import { canHost } from './classlive-access.js';
import { SEED_DIR } from './tts-lines.js';

export const SLUG = 'flashcards';
let cached = null;
/** The game's flash-core and flash-library blocks from the repository file -> { core, library: Map(id -> set) }. */
function load() {
  if (cached) return cached;
  const html = fs.readFileSync(path.join(SEED_DIR, `${SLUG}.html`), 'utf8');
  const block = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b); if (i < 0 || j < i) throw new Error(`flashcards: no ${a} block`); return html.slice(i, j); };
  const run = code => { const box = { window: {} }; vm.runInNewContext(code, box, { timeout: 2000 }); return box.window; };
  const core = run(block('/* flash-core:begin */', '/* flash-core:end */')).FlashCore;
  const lib = JSON.parse(JSON.stringify(run(block('/* flash-library:begin */', '/* flash-library:end */')).FLASH_LIBRARY || []));
  cached = { core, library: new Map(lib.filter(x => x && x.id && Array.isArray(x.c)).map(x => [x.id, x])) };
  return cached;
}
/** What Read aloud says for a card's side (the game's FlashCore.spoken): no "Sounds:", "Heart part:" or pattern tip, no
 *  sound written between slashes, a blank read as "blank". */
export const spoken = text => load().core.spoken(text);
/** A ready-made set by its id, or null. */
export const libSet = id => load().library.get(String(id)) || null;

const LIB_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
/** A card reference as the page sent it -> { lib } | { set } with i and side, or null. */
export function cardRef(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c) || !Number.isInteger(c.i) || c.i < 0 || c.i >= 100 || (c.side !== 't' && c.side !== 'd')) return null;
  if (typeof c.lib === 'string' && LIB_ID.test(c.lib) && c.set === undefined) return { lib: c.lib, i: c.i, side: c.side };
  if (typeof c.set === 'string' && gameSets.SET_ID.test(c.set) && c.lib === undefined) return { set: c.set, i: c.i, side: c.side };
  return null;
}
/** May a saved Flashcards set be read by the AI voice? Its owner is a grown-up who may host (never a student's or a
 *  child's own set, the game's private ones), still there and not banned. */
export const voicedSet = async s => { const owner = s && (await getUser(s.ownerId)); return !!owner && !owner.banned && (await canHost(owner)); };

/**
 * The words to read for a card, or null (refused: the device's voice). game: the Flashcards game the request's token
 * names; card: the page's reference. The viewer's right to open the game was checked by the caller; a saved set is
 * opened by its id (a class code is a handout), as the play page opens it (routes/games.js setFor), but only a
 * grown-up's set is ever read here.
 */
export async function cardText(game, card) {
  const ref = cardRef(card);
  if (!game || game.slug !== SLUG || !ref) return null;
  let cards;
  if (ref.lib) cards = (libSet(ref.lib) || {}).c;
  else {
    const s = await gameSets.get(game.id, ref.set);
    if (!s || !(await voicedSet(s))) return null;
    cards = s.items && s.items[0] && s.items[0].c;
  }
  const x = Array.isArray(cards) ? cards[ref.i] : null;
  if (!Array.isArray(x)) return null;
  return flat(spoken(String(ref.side === 'd' ? x[1] : x[0]))) || null;
}
/** Words as the SDK sends them (emoji out, spaces collapsed): what is read, and how the page's words are compared. */
const PICT = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\uFE0F\u20E3\u200D]/gu;
const flat = s => String(s || '').normalize('NFC').replace(PICT, ' ').replace(/\s+/g, ' ').trim();
/** Are the page's words the ones we read? (Never empty.) */
export const same = (a, b) => !!flat(a) && flat(a) === flat(b);
export const _reset = () => { cached = null; };
