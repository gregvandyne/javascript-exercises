// Which database the suite runs on (docs/decisions.md "Zero-downtime deploys: the Postgres adapter (4 Dec 2026)"):
// `npm test` is SQLite, `npm run test:pg` sets DB_BACKEND=pg. A test of something only SQLite has (the raw
// better-sqlite3 handle, a SQLite migration re-run, EXPLAIN QUERY PLAN, the database file) takes
// `sqliteOnly('why')` as its options and is skipped on Postgres.
export const PG = process.env.DB_BACKEND === 'pg';
export const sqliteOnly = why => ({ skip: PG && `SQLite only: ${why}` });
