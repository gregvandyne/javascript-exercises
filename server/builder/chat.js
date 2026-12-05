// The stored Builder conversation (builder_chats). One row per game.
// The transcript holds what was SAID plus short summaries of what the Builder DID ("Built version 3: Added a dragon").
// It never holds game source (that lives in game_versions) and never holds upload bytes (only "[picture: x.png]" notes).
// While a build runs, the transcript is written as it goes (user message, final reply, the interrupted reply at a
// restart), always through appendChat/updateChat on a freshly read row: never hold a loaded chat across an await.
import { uid, now, q, tx, inTx } from '../db.js';

const MAX_MESSAGES = 300;
const parse = (s, d) => { try { return JSON.parse(s); } catch { return d; } };

// A game's changes (race audit, docs/plans/db-async-rmw.md): each transaction takes the game's chat lock before it reads,
// so on Postgres no change is lost to another instance's. Within this process they are also written in call order, as
// the runner expects (a reply part queued before the follow-up sent after it is written above it): SQLite's one FIFO
// lock gave that for free, but on Postgres each transaction checks out its own pool client and the advisory lock goes to
// whichever asks first, so two changes started together could land the wrong way round. inOrder queues them per game.
const chatLock = gameId => `builder-chat:${gameId}`;
const queues = new Map();   // gameId -> the tail of its queued changes
/** fn after every change of this game started before it in this process. Inside a transaction it runs at once (a
 *  savepoint of that transaction, which the caller already orders; waiting there could wait on itself). */
function inOrder(gameId, fn) {
  if (inTx()) return fn();
  const prev = queues.get(gameId);
  const p = prev ? prev.then(fn) : fn();   // none queued: it starts now (prev never rejects)
  const tail = p.then(() => {}, () => {});
  queues.set(gameId, tail);
  tail.then(() => { if (queues.get(gameId) === tail) queues.delete(gameId); });
  return p;
}

export async function loadChat(gameId) {
  const r = await q.get('SELECT * FROM builder_chats WHERE game_id=?', gameId);
  if (!r) return { id: null, messages: [], state: {}, tokensIn: 0, tokensOut: 0 };
  return { id: r.id, messages: parse(r.messages, []), state: parse(r.state, {}), tokensIn: r.tokens_in, tokensOut: r.tokens_out };
}
export async function saveChat(gameId, userId, { messages, state, tokensIn = 0, tokensOut = 0 }) {
  const t = now(); const msgs = JSON.stringify((messages || []).slice(-MAX_MESSAGES)); const st = JSON.stringify(state || {});
  // One upsert (race audit): two first saves at once never both insert.
  await q.run(`INSERT INTO builder_chats(id, game_id, user_id, messages, state, tokens_in, tokens_out, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)
    ON CONFLICT(game_id) DO UPDATE SET messages=excluded.messages, state=excluded.state, tokens_in=builder_chats.tokens_in+excluded.tokens_in, tokens_out=builder_chats.tokens_out+excluded.tokens_out, updated_at=excluded.updated_at`,
  uid(), gameId, userId, msgs, st, tokensIn, tokensOut, t, t);
}

/** Append entries in one transaction, always to the fresh row (others may have written during the build). Inserts the
 *  row for a brand-new game, like saveChat. state: replaces the stored Builder state when given. before: the id of an
 *  entry they go in front of (a follow-up that came mid-sentence, runner.js); at the end when it is not there. */
export async function appendChat(
  gameId,
  userId,
  entries,
  { state, tokensIn = 0, tokensOut = 0, before = null } = {}
) {
  await inOrder(gameId, () => tx(async () => {
    await q.lock(chatLock(gameId));
    const chat = await loadChat(gameId); const messages = [...chat.messages];
    const k = before ? messages.findIndex(m => m.id === before) : -1;
    messages.splice(k < 0 ? messages.length : k, 0, ...(entries || []));
    await saveChat(gameId, userId, { messages, state: state === undefined ? chat.state : state, tokensIn, tokensOut });
  }));
}
/** Change entries in place (e.g. statuses), in one transaction, on the fresh row. fn(messages) mutates the list. */
export async function updateChat(gameId, fn) {
  await inOrder(gameId, () => tx(async () => {
    await q.lock(chatLock(gameId));
    const r = await q.get('SELECT id, messages FROM builder_chats WHERE game_id=?', gameId); if (!r) return;
    const messages = parse(r.messages, []); fn(messages);
    await q.run('UPDATE builder_chats SET messages=?, updated_at=? WHERE id=?', JSON.stringify(messages.slice(-MAX_MESSAGES)), now(), r.id);
  }));
}

/** One line per Builder action, for the transcript the model sees on later turns.
 *  Anything else gives '' and is dropped: ['steps', rec] (the live build steps record, steps.js) and ['carried', …]
 *  are for the Studio only and must never reach the model. */
export function summariseEvents(events) {
  return (events || []).map(([name, d]) => {
    if (name === 'version') return `[Built version ${d.number}: ${d.notes} (safety check: ${d.status})]`;
    if (name === 'ask') return `[Asked: "${d.question}" with options: ${(d.options || []).join(' | ')}]`;
    if (name === 'meta') return `[Set game details: "${d.title}" ${d.icon}, ${d.category}]`;
    if (name === 'notes') return `[Things to try: ${(d.checklist || []).join('; ')}]`;
    if (name === 'playtest') return `[${d.auto ? 'Automatic playtest of' : 'Playtested'} version ${d.version}: ${d.problems ? `${d.problems} problem(s) found` : 'no problems found'}]`;
    if (name === 'stopped') return '[The build stopped early because the server restarted. Anything built before that is saved.]';
    if (name === 'resumed') return `[The server restarted during this build; carried on${d && d.v ? ` from version ${d.v}` : ''}.]`;
    return '';
  }).filter(Boolean).join('\n');
}
