// What is on the persistent disk and in the database: sizes and counts only, never a file name, a row or a value
// (server/services/data-size.js). PR 0 of docs/plans/zero-downtime-deploys.md: run it from the service's shell on
// Render (staging and production) and paste the output into the plan.
// Usage: node scripts/data-size.js [--json]
// Safe while the site runs: the database is opened read-only, without migrations, and nothing is written.
import path from 'node:path';
import { config } from '../server/config.js';
import { measure, format } from '../server/services/data-size.js';

const dataDir = path.resolve(config.dataDir);
const dbFile = config.db === ':memory:' ? null : (config.db || path.join(dataDir, 'brb.db'));
const report = await measure({ dataDir, dbFile });
console.log(process.argv.includes('--json') ? JSON.stringify(report, null, 2) : format(report));
