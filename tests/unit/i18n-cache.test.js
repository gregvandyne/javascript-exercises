// The i18n answers worked out once (availableCodes, clientStrings) are emptied by reload() and handed out as copies,
// so the speed-up never shows an old language list or lets one page change another's strings.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
delete process.env.BRB_ALL_LOCALES;
const i18n = await import('../../server/i18n/index.js');

test('availableCodes: the same answer on every call, recounted after reload()', () => {
  const first = i18n.availableCodes();
  assert.deepEqual(i18n.availableCodes(), first);
  first.push('xx');
  assert.ok(!i18n.availableCodes().includes('xx'), 'a caller changing its copy changes nothing');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brb-i18n-cache-'));
  fs.copyFileSync(path.join(i18n.LOCALES_DIR, 'en.json'), path.join(dir, 'en.json'));
  fs.writeFileSync(path.join(dir, 'fr.json'), JSON.stringify({ home: { hero: { play: 'Jouer' } } }));
  try {
    i18n.reload(dir);
    assert.deepEqual(i18n.availableCodes(), ['en'], 'a nearly empty French file is not offered once reloaded');
  } finally { i18n.reload(); }
  assert.deepEqual(i18n.availableCodes(), first.slice(0, -1), 'the real files again after the next reload()');
});

test('clientStrings: a kept answer is a copy, and reload() empties it', () => {
  const a = i18n.clientStrings('en', ['nav']);
  assert.ok(Object.keys(a).length > 0);
  a['nav.home'] = 'changed';
  assert.notEqual(i18n.clientStrings('en', ['nav'])['nav.home'], 'changed');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brb-i18n-cache-'));
  fs.copyFileSync(path.join(i18n.LOCALES_DIR, 'en.json'), path.join(dir, 'en.json'));
  fs.writeFileSync(path.join(dir, 'fr.json'), JSON.stringify({ nav: { home: 'Accueil-test' } }));
  try {
    i18n.reload(dir);
    assert.equal(i18n.clientStrings('fr', ['nav'])['nav.home'], 'Accueil-test');
  } finally { i18n.reload(); }
  assert.notEqual(i18n.clientStrings('fr', ['nav'])['nav.home'], 'Accueil-test');
  assert.deepEqual(Object.keys(i18n.clientStrings('en', ['nav'], { teacher: true })), Object.keys(i18n.clientStrings('en', ['nav'])), 'the teacher flag is part of the key, same keys either way');
});
