// Import a game from an HTML file + metadata JSON. Usage:
//   node scripts/import-game.js seed-games/shark-plank.html [seed-games/shark-plank.json] [--owner OombaAcademy]
// Re-running updates the game in place: a new version is added only when the HTML changed (builders' version history is kept).
import fs from 'node:fs';
import path from 'node:path';
import { now, audit, qa } from '../server/db.js';
import * as games from '../server/services/games.js';
import { getUserByName, OFFICIAL } from '../server/auth.js';
import { scanVersion } from '../server/services/scanner.js';
import { sanitizeGameHtml } from '../server/services/sanitize.js';

export async function importGame(htmlPath, metaPath, ownerId) {
  const raw = fs.readFileSync(htmlPath, 'utf8');
  const meta = JSON.parse(fs.readFileSync(metaPath || htmlPath.replace(/\.html?$/, '.json'), 'utf8'));
  const { html } = sanitizeGameHtml(raw);
  const report = scanVersion(html);
  if (report.status === 'fail') throw new Error(`${meta.title}: safety scan failed: ${report.issues.map(i => i.message).join('; ')}`);
  let g = await games.getGameBySlug(meta.slug);
  // What the game's page shows, before and after: the seed runs on every boot, so a game is only "changed" (updated_at,
  // and content_at for the sitemap's lastmod: routes/seo.js) when its page, its words or its translations really are.
  const PAGE = 'SELECT title, description, icon, cover, category, tags, orientation, players_max, l10n FROM games WHERE id=?';
  const before = g ? JSON.stringify(await qa.get(PAGE, g.id)) : null, prevUpdated = g ? g.updated_at : null;
  const fields = { title: meta.title, description: meta.description, icon: meta.icon, cover: meta.cover, category: meta.category, tags: meta.tags, orientation: meta.orientation || 'any', players_max: meta.players_max || 1 };
  if (!g) g = await games.createGame(ownerId, { ...fields, slug: meta.slug, source: 'seed' });
  else await games.updateMeta(g.id, fields);
  // The team's own description is kept whole: updateMeta cuts a builder's to 600 characters, which left a longer one
  // (Arithmetic Lab's: "...and decimal numbers for a") cut off mid-sentence on its page after an update.
  await qa.run('UPDATE games SET description=? WHERE id=?', String(meta.description || '').slice(0, 2000), g.id);
  await qa.run('UPDATE games SET l10n=? WHERE id=?', meta.l10n && typeof meta.l10n === 'object' ? JSON.stringify(meta.l10n) : '', g.id);
  const cur = await games.getVersion(g.current_version_id);
  let v = cur;
  if (!cur || cur.html !== html) v = await games.addVersion(g.id, html, { notes: meta.notes ? 'Imported. ' + meta.notes.slice(0, 300) : 'Imported', createdBy: ownerId, safetyStatus: report.status, safetyReport: report });
  // Seed games are reviewed by the team: mark approved and publish publicly.
  await qa.run("UPDATE game_versions SET review_status='approved', review_report=? WHERE id=?", JSON.stringify({ verdict: 'allowed', by: 'seed-import' }), v.id);
  const wordsChanged = before === null || JSON.stringify(await qa.get(PAGE, g.id)) !== before;
  const changed = wordsChanged || v !== cur;
  await qa.run("UPDATE games SET visibility='public', status='published', published_version_id=?, pending_version_id=NULL, featured=?, course_only=?, shelf=?, age_rating=?, published_at=COALESCE(published_at, ?), updated_at=?, content_at=CASE WHEN ? THEN ? ELSE content_at END WHERE id=?",
    v.id, meta.hero ? 2 : meta.featured ? 1 : 0, meta.course_only ? 1 : 0, meta.shelf === 'learn' || meta.shelf === 'play' ? meta.shelf : '', meta.age_rating || 'everyone', now(),
    changed ? now() : prevUpdated, wordsChanged ? 1 : 0, now(), g.id);
  await audit(ownerId, 'game.import', g.id, { version: v.number });
  return await games.getGame(g.id);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const args = process.argv.slice(2);
  const oi = args.indexOf('--owner'); const ownerName = oi >= 0 ? args.splice(oi, 2)[1] : OFFICIAL;
  const owner = await getUserByName(ownerName);
  if (!owner) { console.error(`Owner ${ownerName} not found. Run npm run seed first.`); process.exit(1); }
  const g = await importGame(args[0], args[1], owner.id);
  console.log(`Imported ${g.title} -> /g/${g.slug}`);
}
