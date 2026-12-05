// A unique (or primary key) clash, on either database. SQLite says "UNIQUE constraint failed: <table>.<column>";
// Postgres says "duplicate key value violates unique constraint ..." with code 23505 and the table in e.table. Code that
// turns a clash into "that name is taken" (or "already done") asks here, never with a regex on one backend's wording.
/** Is e a unique clash? With table, only a clash on that table. */
export function isUniqueViolation(e, table) {
  if (!e) return false;
  if (e.code === '23505') return !table || e.table === table;
  const m = /UNIQUE constraint failed: (\w+)/.exec(String(e.message || ''));
  return !!m && (!table || m[1] === table);
}
