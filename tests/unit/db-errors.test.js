// isUniqueViolation (server/db/errors.js): a unique clash on either database, so "that name is taken" works on both.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isUniqueViolation } from '../../server/db/errors.js';

test('SQLite and Postgres clashes are both unique clashes; a table narrows it; other errors are not', () => {
  const lite = new Error('UNIQUE constraint failed: users.username');
  const pg = Object.assign(new Error('duplicate key value violates unique constraint "users_username_key"'), { code: '23505', table: 'users' });
  assert.ok(isUniqueViolation(lite)); assert.ok(isUniqueViolation(pg));
  assert.ok(isUniqueViolation(lite, 'users')); assert.ok(isUniqueViolation(pg, 'users'));
  assert.ok(!isUniqueViolation(lite, 'google_identities')); assert.ok(!isUniqueViolation(pg, 'google_identities'));
  assert.ok(!isUniqueViolation(new Error('NOT NULL constraint failed: users.id')));
  assert.ok(!isUniqueViolation(Object.assign(new Error('null value in column'), { code: '23502' })));
  assert.ok(!isUniqueViolation(null)); assert.ok(!isUniqueViolation(undefined));
});
