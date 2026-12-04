// An account merge moves a user's rows to the account they merge into, skipping a row the other account already has
// (the same key): SQLite's UPDATE OR IGNORE, which Postgres doesn't have. One statement valid on both: the rows whose
// key the target doesn't hold move; the others stay with the old account (the merge deletes it after).
import { q } from '../db.js';

/** Move table's rows from user `from` to `into` (column `col`), skipping those whose key (`key`: the other columns of
 *  the table's unique key that holds `col`) `into` already has. -> { changes } */
export async function moveRows(table, key, into, from, col = 'user_id') {
  const same = key.map(k => ` AND o.${k}=${table}.${k}`).join('');
  return q.run(`UPDATE ${table} SET ${col}=? WHERE ${col}=? AND NOT EXISTS (SELECT 1 FROM ${table} o WHERE o.${col}=?${same})`, into, from, into);
}
