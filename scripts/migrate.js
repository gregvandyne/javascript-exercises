// Run the database migrations, then exit (docs/plans/zero-downtime-deploys.md PR 4; docs/decisions.md "Zero-downtime
// deploys: small fixes and scripts (5 Dec 2026)"). Made to be Render's pre-deploy step later
// (`preDeployCommand: node scripts/migrate.js && node scripts/seed.js`, PR 6/7): the schema is ready before the new
// release takes traffic, while the old one still serves. Nothing runs it yet: boot still migrates as before (SQLite's
// migrate() at import of server/db.js; Postgres's pg-boot.js), and both are idempotent, so running it first is safe.
//
//   node scripts/migrate.js           migrate, print what ran, exit 0 (1 on a failure, with the reason)
//
// SQLite (the default): opening server/db.js runs migrate(), then the file is closed. Postgres (DB_BACKEND=pg with
// DATABASE_URL): the files in server/migrations-pg/ not yet applied, each in its own transaction, under the advisory
// lock (server/db/pg-migrate.js), on a pool of one; the app's own modules are not loaded. Migrations must be
// expand-only while two releases overlap (add a nullable or defaulted column; drop it a release later).
// Prints names and counts only, never a connection string.
import { config } from '../server/config.js';

async function main() {
  if (config.dbBackend === 'pg') {
    if (!config.databaseUrl) throw new Error('DB_BACKEND=pg needs DATABASE_URL');
    const { makePool } = await import('../server/db/pg.js');
    const { migratePg } = await import('../server/db/pg-migrate.js');
    const pool = makePool(config.databaseUrl, { max: 1, applicationName: 'oomba:migrate' });
    try {
      const ran = await migratePg(pool);
      console.log(ran.length ? `migrate: Postgres, applied ${ran.length}: ${ran.join(', ')}` : 'migrate: Postgres, nothing to apply');
    } finally { await pool.end(); }
    return;
  }
  const before = Date.now();
  const { db, DB_PATH } = await import('../server/db.js');   // migrate() runs at import
  const ran = db.prepare('SELECT name FROM migrations WHERE applied_at >= ? ORDER BY name').all(before).map(r => r.name);
  db.close();
  console.log(ran.length ? `migrate: SQLite (${DB_PATH === ':memory:' ? 'in memory' : 'file'}), applied ${ran.length}: ${ran.join(', ')}` : 'migrate: SQLite, nothing to apply');
}

main().then(() => process.exit(0), e => { console.error(`migrate: failed: ${e.message}`); process.exit(1); });
