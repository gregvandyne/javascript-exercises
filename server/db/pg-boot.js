// Boot on Postgres (DB_BACKEND=pg; server/db.js awaits this at import): the pool at DATABASE_URL (a throwaway database
// per process in tests: server/db/pg-scratch.js), the schema migrations (server/db/pg-migrate.js), then the adapter.
// Pool settings (docs/plans/zero-downtime-deploys.md "Schema and dialect"): PG_POOL_MAX (5), PG_STATEMENT_TIMEOUT_MS
// (15000), application_name = RENDER_INSTANCE_ID or the host name.
import os from 'node:os';
import { config } from '../config.js';
import { makePool, pgAdapter } from './pg.js';
import { migratePg } from './pg-migrate.js';

const int = (v, d) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : d);

export async function pgBoot({ url = config.databaseUrl } = {}) {
  if (!url) throw new Error('DB_BACKEND=pg needs DATABASE_URL');
  let target = url;
  const scratch = config.db === ':memory:';
  if (scratch) target = await (await import('./pg-scratch.js')).scratchDatabase(url);
  // The suite on Postgres (scripts/test-pg.js): a server started on a data folder of its own gets that folder's database.
  else if (process.env.PG_TEST_FOLDER_DBS === '1') target = await (await import('./pg-scratch.js')).folderDatabase(url, config.dataDir);
  const pool = makePool(target, {
    max: int(process.env.PG_POOL_MAX, 5),
    statementTimeoutMs: int(process.env.PG_STATEMENT_TIMEOUT_MS, 15000),
    applicationName: `oomba:${(process.env.RENDER_INSTANCE_ID || os.hostname()).slice(0, 40)}`,
  });
  if (!scratch) await migratePg(pool);
  return pgAdapter(pool);
}
