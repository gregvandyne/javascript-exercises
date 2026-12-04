// A teacher's slide decks: storage and who may use them (docs/plans/slides-and-diagrams.md 1.3; docs/decisions.md
// "Teacher decks (4 Dec 2026)"). The format and its checks are services/deck-format.js; the pages and API are
// routes/teacher-decks.js; the slides are drawn by views/teacher-decks.js and, as a PowerPoint file, by
// services/deck-pptx.js. Free for every teacher (school staff and the platform admin, as Download as PowerPoint on a
// course step); the Oomba chat drafting one is the Teacher plan's (services/companion.js). A deck is its owner's only:
// nobody else opens, edits or downloads it (a link to another teacher's deck is a 404).
import { qa, uid } from '../db.js';
import { isStaff } from './schools.js';
import { cleanDeck, draftDeck, blankSlide, MAX_TITLE } from './deck-format.js';

/** Who has decks: school staff and the platform admin (guests and students never). */
export const canMake = async u => !!u && !u.is_guest && !u.banned && (await isStaff(u));
const now = () => Date.now();
const parse = r => { try { return JSON.parse(r.deck); } catch { return { title: r.title, slides: [] }; } };
/** A row -> { id, title, deck, source, createdAt, updatedAt }. */
const shape = r => (r ? { id: r.id, ownerId: r.owner_id, title: r.title, deck: parse(r), source: r.source, createdAt: r.created_at, updatedAt: r.updated_at } : null);

/** This teacher's deck, or null (someone else's, or none). */
export async function deckOf(user, id) {
  if (!(await canMake(user)) || typeof id !== 'string' || !/^[A-Za-z0-9]{6,24}$/.test(id)) return null;
  return shape(await qa.get('SELECT * FROM teacher_decks WHERE id=? AND owner_id=?', id, user.id));
}
/** A new deck: a finished one (the chat: cleanDeck, throws a DeckError) or a blank one from the editor (a title slide). */
export async function createDeck(user, deck = null, { source = 'editor' } = {}) {
  const d = deck ? cleanDeck(deck) : { title: '', slides: [{ ...blankSlide('title') }] };
  const id = uid(14), at = now();
  await qa.run('INSERT INTO teacher_decks(id, owner_id, title, deck, source, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
    id, user.id, d.title, JSON.stringify(d), source === 'chat' ? 'chat' : 'editor', at, at);
  return await deckOf(user, id);
}
/** Make slides (GET /decks/new, the Teaching tools card): the teacher's newest deck when it is still blank (no title,
 *  one empty title slide: a second click, Back, a reload), else a new blank one. Never a pile of empty decks. */
export async function newDeck(user) {
  const r = await qa.get("SELECT * FROM teacher_decks WHERE owner_id=? AND source='editor' ORDER BY updated_at DESC, id DESC LIMIT 1", user.id);
  const d = r && shape(r);
  if (d && !d.title && d.deck.slides.length === 1 && d.deck.slides[0].layout === 'title' && !d.deck.slides[0].title && !d.deck.slides[0].subtitle && !d.deck.slides[0].notes) return d;
  return await createDeck(user);
}
/** The editor's save: work in progress saves even with problems (each listed, in the page's language by its code).
 *  -> { deck, problems } or null (not this teacher's). */
export async function saveDeck(user, id, input) {
  const cur = await deckOf(user, id);
  if (!cur) return null;
  const { deck, problems } = draftDeck(input);
  await qa.run('UPDATE teacher_decks SET title=?, deck=?, updated_at=? WHERE id=? AND owner_id=?', deck.title.slice(0, MAX_TITLE), JSON.stringify(deck), now(), id, user.id);
  return { deck: await deckOf(user, id), problems };
}
export async function deleteDeck(user, id) {
  if (!(await deckOf(user, id))) return false;
  await qa.run('DELETE FROM teacher_decks WHERE id=? AND owner_id=?', id, user.id);
  return true;
}
/** A copy, "(copy)" after its title when it fits. */
export async function duplicateDeck(user, id, copyWord = 'copy') {
  const cur = await deckOf(user, id);
  if (!cur) return null;
  const nid = uid(14), at = now(), title = `${cur.title} (${copyWord})`.length <= MAX_TITLE ? `${cur.title} (${copyWord})` : cur.title;
  await qa.run('INSERT INTO teacher_decks(id, owner_id, title, deck, source, created_at, updated_at) VALUES (?,?,?,?,?,?,?)',
    nid, user.id, title, JSON.stringify({ ...cur.deck, title }), cur.source, at, at);
  return await deckOf(user, nid);
}
/** My library's rows (services/my-library.js): own decks, newest change first. */
export async function rowsOf(user, { ids = null, after = { sql: '', params: [] }, limit = 60 } = {}) {
  if (ids) return await qa.all(`SELECT id, title, deck, updated_at at FROM teacher_decks WHERE owner_id=? AND id IN (${ids.map(() => '?').join(',')})`, user.id, ...ids);
  return await qa.all(`SELECT id, title, deck, updated_at at FROM teacher_decks WHERE owner_id=?${after.sql} ORDER BY updated_at DESC, id DESC LIMIT ?`, user.id, ...after.params, limit);
}
