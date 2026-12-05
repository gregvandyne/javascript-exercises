// What is on the persistent disk and in the database: sizes and counts only, never a file name, a row or a value
// (server/services/data-size.js). PR 0 of docs/plans/zero-downtime-deploys.md: run it from the service's shell on
// Render (staging and production) and paste the output into the plan.
// Usage: node scripts/data-size.js [--json] [--pg-env=NAME]
//   On Postgres (DB_BACKEND=pg) the database measured is DATABASE_URL's; --pg-env=CUTOVER_PG_URL measures the Postgres
//   database named by that variable instead (the cutover's target, before the switch). The URL is never printed.
// Safe while the site runs: the database is opened read-only, without migrations, and nothing is written.
import path from 'node:path';
import { config } from '../server/config.js';
import { measure, format } from '../server/services/data-size.js';

const pgEnv = (process.argv.find(a => a.startsWith('--pg-env=')) || '').slice(9);
if (pgEnv && !/^[A-Z][A-Z0-9_]*$/.test(pgEnv)) { console.error('--pg-env takes the name of an environment variable'); process.exit(2); }
const pgUrl = pgEnv ? (process.env[pgEnv] || '').trim() : config.dbBackend === 'pg' ? config.databaseUrl : null;
if (pgEnv && !pgUrl) { console.error(`${pgEnv} is not set`); process.exit(2); }
const dataDir = path.resolve(config.dataDir);
const dbFile = config.db === ':memory:' ? null : (config.db || path.join(dataDir, 'brb.db'));
const report = await measure({ dataDir, dbFile, pgUrl });
console.log(process.argv.includes('--json') ? JSON.stringify(report, null, 2) : format(report));
