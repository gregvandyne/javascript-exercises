// Packs everything the site keeps on disk into one .tgz, for moving to a new host: a consistent copy of the database
// (taken while the site runs; turn on MAINTENANCE_MODE=1 first so nothing changes after it) plus cover pictures,
// profile photos, Builder uploads, teachers' pictures, PDFs and Hub files (dash-pictures) and stories, read through the blobstore (server/services/blobstore.js): on the disk backend
// tar reads the folders in place (no second copy on a small disk); on R2 each object is fetched into the staging folder
// first. The file is readable only by you (mode 600).
// On Postgres (DB_BACKEND=pg) the database goes in as a SQLite file built from it (scripts/pg-to-sqlite.js's copy, checked
// row for row), so the archive is the same either way.
// Usage: node scripts/export-data.js [out.tgz]     default: <BRB_DATA_DIR>/move/oomba-data-<time>.tgz
// On the new host, unpack it into the EMPTY data folder: tar -xzf oomba-data-<time>.tgz -C /srv/oomba/data
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { db } from '../server/db.js';
import { config } from '../server/config.js';
import * as blob from '../server/services/blobstore.js';
import { scrubSqliteCopy } from '../server/services/live-snapshot.js';

// What this script creates (the folder, the copy, the archive) is private from the first byte, not chmodded later.
// (Set after the imports, so the live database's own files are opened as usual.)
process.umask(0o077);

const DATA = path.resolve(config.dataDir);
const onDisk = blob.backendName() === 'disk';
const FOLDERS = [];
for (const d of ['shots', 'avatars', 'uploads', 'dash-pictures', 'stories']) if (onDisk ? fs.existsSync(path.join(DATA, d)) : (await blob.list(d)).length) FOLDERS.push(d);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const out = path.resolve(process.argv[2] || path.join(DATA, 'move', `oomba-data-${stamp}.tgz`));
fs.mkdirSync(path.dirname(out), { recursive: true });
const stage = fs.mkdtempSync(path.join(path.dirname(out), '.stage-'));
try {
  if (db) await db.backup(path.join(stage, 'brb.db'));
  else {
    // On Postgres (DB_BACKEND=pg): the database as a SQLite file built by migrate() and checked row for row
    // (server/db/data-copy.js pgToSqlite, one consistent snapshot), so the archive has the same shape either way.
    const { pgToSqlite, safeError } = await import('../server/db/data-copy.js');
    let r;
    try { r = await pgToSqlite({ pgUrl: config.databaseUrl, sqliteFile: path.join(stage, 'brb.db') }); }
    catch (e) { throw new Error(`copying the Postgres database failed: ${safeError(e)}${(e.lines || []).length ? ` (${e.lines.slice(0, 5).join('; ')})` : ''}`); }
    if (!r.ok) throw new Error('copying the Postgres database failed: the counts or checksums differ');
    console.log(`Copied the Postgres database: ${r.tables.length} tables, ${r.rows} rows, checked`);
  }
  await scrubSqliteCopy(path.join(stage, 'brb.db'));   // live and manipulatives rooms parked by a deploy are never exported (either database)
  if (!onDisk) {
    for (const d of FOLDERS) for (const o of await blob.list(d)) {
      const bytes = await blob.get(o.key);
      if (!bytes) continue;   // deleted meanwhile
      const file = path.join(stage, ...o.key.split('/'));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, bytes);
    }
  }
  // tar's second -C is relative to the first one, so both are absolute.
  execFileSync('tar', ['-czf', out, '-C', stage, 'brb.db', ...(FOLDERS.length ? (onDisk ? ['-C', DATA, ...FOLDERS] : FOLDERS) : [])], { stdio: 'inherit' });
  fs.chmodSync(out, 0o600);
} finally {
  fs.rmSync(stage, { recursive: true, force: true });
}
// Hashed as a stream: the archive can be bigger than the memory a small server has.
const sha = await new Promise((resolve, reject) => { const h = crypto.createHash('sha256'); fs.createReadStream(out).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject); });
console.log(`Packed the database${FOLDERS.length ? ` and ${FOLDERS.join(', ')}` : ''} into ${out}`);
console.log(`Size: ${(fs.statSync(out).size / 1048576).toFixed(1)} MB   sha256: ${sha}`);
console.log('Check the sha256 on the new host (sha256sum <file>) after copying it.');
