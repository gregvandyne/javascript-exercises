// `node server/db/fresh-sqlite.js <file>`: a new SQLite database at <file> with every SQLite migration (server/db.js
// migrate(), and the two modules that add migrations of their own at import, as scripts/pg-baseline.js does). Run as a
// child process by server/db/data-copy.js freshSqlite (the database module opens one file per process). Refuses a file
// that is already there.
import fs from 'node:fs';

const file = process.argv[2];
if (!file || file === ':memory:') { console.error('usage: node server/db/fresh-sqlite.js <new file>'); process.exit(2); }
if (fs.existsSync(file)) { console.error('the file is already there'); process.exit(2); }
process.env.BRB_DB = file;
process.env.DB_BACKEND = 'sqlite';
process.env.BRB_SILENT = '1';
const { db } = await import('../db.js');
await import('../services/chat.js');
await import('../builder/uploads.js');
db.close();
process.exit(0);
