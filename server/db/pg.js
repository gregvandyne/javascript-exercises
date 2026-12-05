// The Postgres driver adapter for the async database API (server/db/async.js; docs/plans/zero-downtime-deploys.md PR 3,
// docs/decisions.md "Zero-downtime deploys: the Postgres adapter (4 Dec 2026)"). Chosen by DB_BACKEND=pg with
// DATABASE_URL; production stays on SQLite (server/db/sqlite.js) until the cutover. The same shape as the SQLite
// adapter, but every method returns a promise and takes the connection to run on: `null` outside a transaction (any
// pool client, autocommit), the checked-out client inside one (async.js keeps it in the transaction's context).
//
//   get/all/run(sql, params, conn)   one statement; run returns { changes: rowCount } (no lastInsertRowid: RETURNING)
//   connect() / done(conn, broken)   check a client out for a transaction / give it back (broken: destroy it)
//   begin/commit/rollback(conn)      BEGIN is READ COMMITTED: rows lock as they're written (getForUpdate, lock below)
//   savepoint/release/rollbackTo(conn, name)   nested transactions
//   forUpdate(sql)                   appends FOR UPDATE (q.getForUpdate/allForUpdate)
//   lockKey(key, conn)               pg_advisory_xact_lock(hashtextextended(key, 0)), held to the end of the transaction
//
// The SQL the app writes is SQLite's; translate() makes the few differences Postgres needs, once per statement (cached):
//   - `?` placeholders become $1..$n (never inside a '...' string, a "..." name or a comment: JSON paths like '$.by');
//   - LIKE becomes ILIKE: SQLite's LIKE ignores ASCII case, Postgres's doesn't;
//   - every ORDER BY item without NULLS FIRST/LAST gets SQLite's: NULLs are the smallest value there (first going up,
//     last going down), the largest on Postgres;
//   - `? IS [NOT] NULL` types the parameter (text): Postgres can't tell its type from that alone;
//   - LIMIT -1 (no limit) becomes LIMIT ALL;
//   - a camelCase alias keeps its case (quoted);
//   - better-sqlite3's named parameters (`@name`, bound from one object: billing.js) become $n, values by name.
// What can't be translated safely is written in SQL valid on both, or through the dialect helpers (server/db/dialect.js).
//
// Values come back as better-sqlite3 gives them: BIGINT (the ms timestamps, counts) and NUMERIC (SUM, AVG) as JS
// numbers, booleans (a comparison in a select list, EXISTS) as 1/0, json as text, bytea as a Buffer.
import { appendFileSync } from 'node:fs';
import pg from 'pg';

const { Pool, types: pgTypes } = pg;

// Type parsers for this pool only (pg.types is global: other code keeps the driver's defaults).
const OID = { bool: 16, int8: 20, int2: 21, int4: 23, numeric: 1700, json: 114, jsonb: 3802 };
const parsers = {
  [OID.int8]: v => Number(v),          // like better-sqlite3: a number (ms timestamps are about 2^41, far under 2^53)
  [OID.numeric]: v => Number(v),       // SUM/AVG of integers
  [OID.bool]: v => (v === 't' ? 1 : 0), // SQLite has no booleans: a comparison is 1 or 0
  [OID.json]: v => v,                  // JSON stays text, as stored
  [OID.jsonb]: v => v,
};
export const types = { getTypeParser: (oid, format) => parsers[oid] || pgTypes.getTypeParser(oid, format) };

/** The statement as tokens: { t: 'str'|'name'|'comment'|'ws'|'word'|'param'|'punct', v }. */
function tokens(sql) {
  const out = [];
  const len = sql.length;
  let i = 0;
  while (i < len) {
    const ch = sql[i];
    let j = i + 1, t = 'punct';
    if (ch === "'" || ch === '"') {           // a string or a quoted name ('' and "" are escapes)
      for (;;) {
        if (j >= len) break;
        if (sql[j] === ch) { if (sql[j + 1] === ch) { j += 2; continue; } j++; break; }
        j++;
      }
      t = ch === "'" ? 'str' : 'name';
    } else if (ch === '-' && sql[i + 1] === '-') { j = sql.indexOf('\n', i); if (j < 0) j = len; t = 'comment'; }
    else if (ch === '/' && sql[i + 1] === '*') { j = sql.indexOf('*/', i + 2); j = j < 0 ? len : j + 2; t = 'comment'; }
    else if (/\s/.test(ch)) { while (j < len && /\s/.test(sql[j])) j++; t = 'ws'; }
    else if (/[A-Za-z_]/.test(ch)) { while (j < len && /[\w$]/.test(sql[j])) j++; t = 'word'; }
    else if (/[0-9]/.test(ch)) { while (j < len && /[\w.]/.test(sql[j])) j++; t = 'num'; }
    else if (ch === '?') t = 'param';
    else if (ch === '@' && /[A-Za-z_]/.test(sql[i + 1] || '')) { while (j < len && /\w/.test(sql[j])) j++; t = 'named'; }
    else if (ch === ':' && sql[i + 1] === ':') j = i + 2;
    out.push({ t, v: sql.slice(i, j) });
    i = j;
  }
  return out;
}
const isWord = (tok, w) => tok && tok.t === 'word' && tok.v.toUpperCase() === w;
// Words that end an ORDER BY list at its own depth.
const ORDER_END = new Set(['LIMIT', 'OFFSET', 'FOR', 'ROWS', 'RANGE', 'GROUPS', 'RETURNING', 'FETCH']);

/** The translated statement for Postgres (see the header). Exported for tests. */
export function translate(sql) { return translateNamed(sql).sql; }
/** { sql, names }: names (better-sqlite3's `@name` parameters, bound from one object) in $n order, or null. */
export function translateNamed(sql) {
  const tk = tokens(sql);
  const names = [];
  const next = i => { for (let j = i + 1; j < tk.length; j++) if (tk[j].t !== 'ws' && tk[j].t !== 'comment') return j; return -1; };
  let n = 0, depth = 0;
  // ORDER BY lists being read: { depth, items: [token index after which NULLS goes], desc, nulls }
  const orders = [];
  const endItem = o => { if (!o.nulls && o.last >= 0) tk[o.last].v += o.desc ? ' NULLS LAST' : ' NULLS FIRST'; o.nulls = false; o.desc = false; o.last = -1; };
  for (let i = 0; i < tk.length; i++) {
    const k = tk[i];
    const o = orders.length ? orders[orders.length - 1] : null;
    if (k.t === 'punct' && k.v === '(') { depth++; continue; }
    if (k.t === 'punct' && k.v === ')') {
      if (o && o.depth === depth) { endItem(o); orders.pop(); }
      depth--;
      // A call or a bracket closing inside an item: the item goes on at least to here.
      const top = orders.length ? orders[orders.length - 1] : null;
      if (top && top.depth === depth) top.last = i;
      continue;
    }
    if (o && o.depth === depth) {
      if ((k.t === 'punct' && (k.v === ',' || k.v === ';'))) { endItem(o); if (k.v === ';') orders.pop(); continue; }
      if (k.t === 'word' && ORDER_END.has(k.v.toUpperCase())) { endItem(o); orders.pop(); }
      else if (k.t === 'word' && k.v.toUpperCase() === 'NULLS') o.nulls = true;
      else if (k.t === 'word' && k.v.toUpperCase() === 'DESC') { o.desc = true; o.last = i; }
      else if (k.t !== 'ws' && k.t !== 'comment') o.last = i;
    }
    if (k.t === 'param') {
      // `? IS NULL` alone gives Postgres no type for the parameter: say text (a number or a string both read as text).
      const a = next(i), b = a >= 0 ? next(a) : -1, c = b >= 0 ? next(b) : -1;
      const isNull = isWord(tk[a], 'IS') && (isWord(tk[b], 'NULL') || (isWord(tk[b], 'NOT') && isWord(tk[c], 'NULL')));
      k.v = `$${++n}${isNull ? '::text' : ''}`;
      continue;
    }
    if (k.t === 'named') {
      const name = k.v.slice(1);
      let at = names.indexOf(name);
      if (at < 0) { names.push(name); at = names.length - 1; }
      k.v = `$${at + 1}`;
      continue;
    }
    if (k.t !== 'word') continue;
    // A camelCase name (an alias: `EXISTS (...) takenBack`) keeps its case, as on SQLite: Postgres folds an unquoted
    // name to lower case. The schema's own names are all lower case, so only aliases are written this way.
    if (/[a-z]/.test(k.v) && /[A-Z]/.test(k.v) && !(tk[next(i)] && tk[next(i)].v === '(')) { k.v = `"${k.v}"`; continue; }
    const w = k.v.toUpperCase();
    if (w === 'LIKE') k.v = 'ILIKE';
    else if (w === 'ORDER' && isWord(tk[next(i)], 'BY')) { orders.push({ depth, desc: false, nulls: false, last: -1 }); i = next(i); }
    else if (w === 'LIMIT') {
      // SQLite's LIMIT -1 is no limit: Postgres says LIMIT ALL.
      const a = next(i), b = a >= 0 ? next(a) : -1;
      if (a >= 0 && tk[a].v === '-' && b >= 0 && tk[b].v === '1') { tk[a].v = 'ALL'; tk[b].v = ''; }
    }
  }
  if (orders.length) for (const o of orders.reverse()) endItem(o);
  if (names.length && n) throw new Error('A statement mixes ? and @name parameters');
  return { sql: tk.map(t => t.v).join(''), names: names.length ? names : null };
}
const cache = new Map();
function tr(sql) {
  let t = cache.get(sql);
  if (t === undefined) { t = translateNamed(sql); if (cache.size < 2000) cache.set(sql, t); }
  return t;
}
// PG_ERROR_LOG=<file> (the Postgres test runs, scripts/test-pg.js): every statement Postgres refused, with the error
// code and message, one JSON line each; never the parameters (they can hold names or text people wrote).
const ERROR_LOG = process.env.PG_ERROR_LOG || '';
function logError(sql, e) {
  try { appendFileSync(ERROR_LOG, JSON.stringify({ code: e.code, message: e.message, sql: sql.replace(/\s+/g, ' ').slice(0, 2000), stack: String(e.stack || '').split('\n').filter(l => l.includes('/server/') && !l.includes('/server/db/')).slice(0, 2).map(l => l.trim()) }) + '\n'); } catch { /* best effort */ }
}
// better-sqlite3 binds numbers, strings, bigints, Buffers and null; undefined is a missing value there, null here.
const vals = (params, names) => {
  if (names) {
    const o = params[0];
    if (params.length !== 1 || !o || typeof o !== 'object') throw new Error('@name parameters take one object');
    return names.map(k => { if (!(k in o)) throw new Error(`Missing named parameter "${k}"`); return o[k] === undefined ? null : o[k]; });
  }
  return params.map(v => (v === undefined ? null : v));
};

/** A pool for the connection string. Options: max, statementTimeoutMs, applicationName. */
export function makePool(url, { max = 5, statementTimeoutMs = 15000, applicationName = 'oomba' } = {}) {
  const pool = new Pool({
    connectionString: url, max, types, application_name: applicationName,
    statement_timeout: statementTimeoutMs, idleTimeoutMillis: 30000,
    // A script or a test exits when its work is done: idle clients don't hold the process open (the server's own
    // listener does).
    allowExitOnIdle: true,
  });
  // An idle client's connection dropping (a restart, a network blip) must not stop the process: the pool replaces it.
  pool.on('error', () => {});
  return pool;
}

/** An adapter over a pg Pool. */
export function pgAdapter(pool) {
  // The baseline's `rowid` column stands in for SQLite's hidden one (scripts/pg-baseline.js): like SQLite's SELECT *,
  // a row never carries it.
  const query = async (conn, sql, params) => {
    let r;
    try { const t = tr(sql); r = await (conn || pool).query(t.sql, vals(params, t.names)); }
    catch (e) { if (ERROR_LOG) logError(sql, e); throw e; }
    if (r.fields && r.fields.some(f => f.name === 'rowid')) for (const row of r.rows) delete row.rowid;
    return r;
  };
  const plain = (conn, sql) => conn.query(sql);
  return {
    dialect: 'pg',
    pooled: true,
    pool,
    get: async (sql, params, conn) => (await query(conn, sql, params)).rows[0],
    all: async (sql, params, conn) => (await query(conn, sql, params)).rows,
    run: async (sql, params, conn) => ({ changes: (await query(conn, sql, params)).rowCount ?? 0 }),
    connect: () => pool.connect(),
    done: (conn, broken) => conn.release(broken ? true : undefined),
    begin: conn => plain(conn, 'BEGIN'),
    commit: conn => plain(conn, 'COMMIT'),
    rollback: conn => plain(conn, 'ROLLBACK'),
    savepoint: (conn, name) => plain(conn, `SAVEPOINT ${name}`),
    release: (conn, name) => plain(conn, `RELEASE SAVEPOINT ${name}`),
    rollbackTo: async (conn, name) => { await plain(conn, `ROLLBACK TO SAVEPOINT ${name}`); await plain(conn, `RELEASE SAVEPOINT ${name}`); },
    forUpdate: sql => `${sql.replace(/[\s;]+$/, '')} FOR UPDATE`,
    lockKey: (key, conn) => conn.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]),
    /** A connection of its own, outside the pool (a session lock held for a long time: server/db/leader.js). */
    client: async () => { const c = new pg.Client({ ...pool.options }); c.on('error', () => {}); await c.connect(); return c; },
    end: () => pool.end(),
  };
}
