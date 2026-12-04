// A member game the owner asked to take down because an official game replaces it (scripts/seed.js REPLACED):
// hidden once (never deleted), only the matching game, and audited.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { setting, qa } = await import('../../server/db.js');
const auth = await import('../../server/auth.js');
const games = await import('../../server/services/games.js');
const { seed, replaceMemberGames } = await import('../../scripts/seed.js');

test("Dinosaur's Would You Rather is hidden once; other games stay", async () => {
  const { official } = await seed({ quiet: true });
  const dino = await auth.createUser({ username: 'Dinosaur7', password: 'secret123' });
  const other = await auth.createUser({ username: 'OtherKid', password: 'secret123' });
  const mk = async (owner, title) => { const g = await games.createGame(owner.id, { title }); const v = await games.addVersion(g.id, '<!doctype html><title>x</title><p>game</p>'); await qa.run("UPDATE games SET status='published', visibility='public', published_version_id=? WHERE id=?", v.id, g.id); return g; };
  const wyr = await mk(dino, 'Would You Rather?!'), keep1 = await mk(dino, 'Dino Jump'), keep2 = await mk(other, 'Would You Rather');
  await setting('replaced:dinosaur-wyr', '');
  await replaceMemberGames(official.id);
  const after = async id => await games.getGame(id);
  assert.equal((await after(wyr.id)).hidden_reason, 'replaced'); assert.equal((await after(wyr.id)).visibility, 'private');
  assert.ok(await games.getVersion((await after(wyr.id)).published_version_id), 'kept, not deleted');
  assert.equal(await games.canView(null, await after(wyr.id)), false);
  assert.equal((await after(keep1.id)).visibility, 'public'); assert.equal((await after(keep2.id)).visibility, 'public');
  assert.ok((await qa.get("SELECT 1 FROM audit_log WHERE action='game.replaced' AND target=?", wyr.id)) || (await qa.get("SELECT 1 FROM audit WHERE action='game.replaced' AND target=?", wyr.id)));
  // once: a later Would You Rather by them is left alone
  const later = await mk(dino, 'Would You Rather 2');
  await replaceMemberGames(official.id);
  assert.equal((await after(later.id)).visibility, 'public');
});
