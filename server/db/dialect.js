// SQL fragments that SQLite and Postgres write differently (docs/decisions.md "Zero-downtime deploys: the Postgres
// adapter (4 Dec 2026)"). Most SQL is written once, valid on both (COALESCE, ON CONFLICT, IS DISTINCT FROM, a qualified
// column in an upsert's SET); the adapter translates placeholders and LIKE (server/db/pg.js). These are the few
// constructs with no common spelling: `sql.day(col)` and the rest give the running backend's text, to put in a
// statement. The SQLite text is exactly what the code wrote before, so SQLite runs what it always ran.
import { config } from '../config.js';

const SQLITE = {
  /** The UTC day (YYYY-MM-DD) of a ms timestamp column or expression. */
  day: col => `strftime('%Y-%m-%d', ${col} / 1000, 'unixepoch')`,
  /** A subquery of a JSON array's items as text, column `value`: `x IN (${sql.jsonList('?')})`. */
  jsonList: p => `SELECT value FROM json_each(${p})`,
  /** The text of a top-level key of a JSON text column. */
  jsonText: (col, key) => `json_extract(${col}, '$.${key}')`,
  /** The length of a JSON array held as text. */
  jsonLength: col => `json_array_length(${col})`,
  /** Text aggregated with a separator (a quoted SQL string). */
  groupConcat: (expr, sep) => `GROUP_CONCAT(${expr}, ${sep})`,
};
const PG = {
  day: col => `to_char(to_timestamp(${col} / 1000.0) AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
  jsonList: p => `SELECT json_array_elements_text(${p}::json) AS value`,
  jsonText: (col, key) => `(${col}::json->>'${key}')`,
  jsonLength: col => `json_array_length(${col}::json)`,
  groupConcat: (expr, sep) => `string_agg(${expr}, ${sep})`,
};

/** The helpers for a dialect ('sqlite' or 'pg'). */
export const sqlFor = dialect => (dialect === 'pg' ? PG : SQLITE);
/** The helpers for the running backend (DB_BACKEND). */
export const sql = sqlFor(config.dbBackend);
