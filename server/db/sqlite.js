// The SQLite driver adapter for the async database API (server/db/async.js; docs/plans/zero-downtime-deploys.md section
// 4, PR 2b). It wraps the one better-sqlite3 connection server/db.js opens, sharing its prepared-statement cache, so
// the async `q` and the raw handle (migrate(), at import) run the same statements on the same connection. Every method
// here is synchronous: the async layer adds the promises, the transaction context and the locking. server/db/pg.js (PR
// 3) implements the same shape over a `pg` pool, where `connect()` checks a client out for a transaction instead of
// reusing one connection.
//
//   get/all/run(sql, params)   one statement; run returns { changes, lastInsertRowid } (lastInsertRowid is SQLite only:
//                              Postgres code uses RETURNING)
//   readonly(sql)              true when the statement can't write (better-sqlite3's Statement#readonly), so a read
//                              outside a transaction never waits for one
//   begin/commit/rollback      BEGIN IMMEDIATE takes SQLite's write lock at the start, not at the first write
//   savepoint/release/rollbackTo(name)   nested transactions
//   inTransaction()            whether the connection has a transaction open
//   forUpdate(sql)             the statement for a locked read (q.getForUpdate): unchanged here, BEGIN IMMEDIATE has
//                              already taken the database's one write lock; pg.js appends ' FOR UPDATE'
//   lockKey(key)               a named lock to the end of the transaction (q.lock): nothing here, for the same reason;
//                              pg.js runs SELECT pg_advisory_xact_lock(hashtextextended($1, 0))

/** An adapter over an open better-sqlite3 connection. `prepare` (optional) is the caller's cached prepare. */
export function sqliteAdapter(conn, { prepare } = {}) {
  const prep = prepare || (sql => conn.prepare(sql));
  return {
    dialect: 'sqlite',
    get: (sql, params) => prep(sql).get(...params),
    all: (sql, params) => prep(sql).all(...params),
    run: (sql, params) => prep(sql).run(...params),
    readonly: sql => prep(sql).readonly,
    begin: () => conn.exec('BEGIN IMMEDIATE'),
    commit: () => conn.exec('COMMIT'),
    // SQLite ends a transaction by itself after some errors (SQLITE_FULL, SQLITE_IOERR...): roll back only if one is open.
    rollback: () => { if (conn.inTransaction) conn.exec('ROLLBACK'); },
    savepoint: name => conn.exec(`SAVEPOINT ${name}`),
    release: name => conn.exec(`RELEASE ${name}`),
    rollbackTo: name => { if (conn.inTransaction) conn.exec(`ROLLBACK TO ${name}; RELEASE ${name}`); },
    inTransaction: () => conn.inTransaction,
    forUpdate: sql => sql,
    lockKey: () => {},
  };
}
