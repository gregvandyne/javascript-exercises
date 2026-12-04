// The sitemap's lastmod (routes/seo.js): an activity page's date is its real last change (its published HTML or its
// words), never the boot that re-ran the seed or the time of the request; static pages carry a stable date; the legal
// and trust pages keep their own dates.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { importGame } = await import('../../scripts/import-game.js');
const games = await import('../../server/services/games.js');
const { qa } = await import('../../server/db.js');
const { CONTENT_UPDATED } = await import('../../server/learn.js');
const { LEGAL_UPDATED } = await import('../../server/routes/info.js');
const { TRUST_UPDATED } = await import('../../server/routes/trust.js');
const { sitemapEntries, gameLastmod } = await import('../../server/routes/seo.js');

const { official } = await seed({ quiet: true });
const DAY = 86400e3;
const at = s => Date.parse(`${s}T12:00:00Z`);
const entry = async p => (await sitemapEntries()).find(e => e.path === p);
/** Put an official activity's dates in the past, as on a server that has run for a while. */
async function age(slug, { version, content = null, updated = Date.now() }) {
  const g = await games.getGameBySlug(slug);
  await qa.run('UPDATE game_versions SET created_at=? WHERE id=?', at(version), g.published_version_id);
  await qa.run('UPDATE games SET content_at=?, updated_at=?, published_at=? WHERE id=?', content && at(content), updated, at('2026-01-05'), g.id);
  return g;
}

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());

test('an activity page\'s lastmod is when its HTML or its words last changed, not updated_at', async () => {
  await age('sum-racer', { version: '2026-10-02' });
  assert.equal((await entry('/g/sum-racer')).lastmod, '2026-10-02', 'the published version\'s date, though updated_at is today');
  await age('word-hunt', { version: '2026-09-01', content: '2026-11-14' });
  assert.equal((await entry('/g/word-hunt')).lastmod, '2026-11-14', 'its words changed later than its HTML');
  // Nothing known at all: the stable content date, never today.
  assert.equal(gameLastmod({}), CONTENT_UPDATED);
  assert.equal(gameLastmod({ published_at: at('2026-03-04') }), '2026-03-04', 'else when it was first published');
});

test('a boot re-runs the seed: an unchanged activity keeps its dates; a changed one moves', async () => {
  const g = await age('castle-clash', { version: '2026-08-08', updated: at('2026-08-08') });
  await seed({ quiet: true });
  const after = await games.getGame(g.id);
  assert.equal(after.updated_at, at('2026-08-08'), 'updated_at is left alone when nothing changed');
  assert.equal(after.content_at, null);
  assert.equal((await entry('/g/castle-clash')).lastmod, '2026-08-08');
  // New words in its JSON (a description, a translation): the page changed today.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lastmod-'));
  const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed-games/castle-clash.json'), 'utf8'));
  fs.writeFileSync(path.join(dir, 'castle-clash.json'), JSON.stringify({ ...meta, description: `${meta.description} Now with puzzles.` }));
  await importGame(path.join(ROOT, 'seed-games/castle-clash.html'), path.join(dir, 'castle-clash.json'), official.id);
  const changed = await games.getGame(g.id);
  assert.ok(Date.now() - changed.content_at < DAY && Date.now() - changed.updated_at < DAY);
  assert.equal((await entry('/g/castle-clash')).lastmod, new Date().toISOString().slice(0, 10));
  assert.equal((await games.getGame(g.id)).published_version_id, g.published_version_id, 'the same HTML: no new version');
});

test('every sitemap entry has a stable lastmod; the legal and trust pages keep their own dates', async () => {
  const one = (await (await fetch(`${base}/sitemap.xml`)).text());
  const two = (await (await fetch(`${base}/sitemap.xml`)).text());
  assert.equal(one, two, 'the same answer on every request');
  for (const e of await sitemapEntries()) assert.match(String(e.lastmod), /^\d{4}-\d{2}-\d{2}$/, e.path);
  for (const p of ['/privacy', '/terms', '/refunds']) assert.equal((await entry(p)).lastmod, LEGAL_UPDATED, p);
  for (const p of ['/research', '/compliance']) assert.equal((await entry(p)).lastmod, TRUST_UPDATED, p);
  for (const p of ['/safety', '/sdk/', '/teachers']) assert.equal((await entry(p)).lastmod, CONTENT_UPDATED, p);
});
