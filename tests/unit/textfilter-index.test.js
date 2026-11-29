// listHit's index (services/textfilter.js): only the entries whose first two characters appear are tried. It must never
// lose one: every entry of every word list is still caught on its own, inside a sentence, spaced out and in leetspeak.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const tf = await import('../../server/services/textfilter.js');

const entries = () => fs.readdirSync(tf.BLOCKLIST_DIR).filter(f => f.endsWith('.txt'))
  .flatMap(f => tf.parseBlocklist(fs.readFileSync(`${tf.BLOCKLIST_DIR}/${f}`, 'utf8')).words.map(e => ({ ...e, f })));

test('every word-list entry is still caught, whatever its language', () => {
  const all = entries();
  assert.ok(all.length > 500, 'the lists are loaded');
  const missed = all.filter(e => !tf.profanityMatch(` ${e.w} `)).map(e => e.f);
  assert.deepEqual(missed, []);
  // inside a longer line, and with a short line before it (the index is used for lines up to 2,000 characters)
  const missedInLine = all.filter(e => !tf.profanityMatch(`well, ${e.w}!`)).map(e => e.f);
  assert.deepEqual(missedInLine, []);
});

test('the long-text path and the short-line path agree', () => {
  for (const e of entries().filter((_, i) => i % 7 === 0)) {
    const short = tf.profanityMatch(`a ${e.w} b`);
    const long = tf.profanityMatch(`${'calm words here '.repeat(200)} ${e.w} b`);
    assert.equal(!!short, !!long, e.f);
  }
});

test('spaced-out letters and names mode go through the index too', () => {
  const latin = entries().find(e => !e.anywhere && /^[a-z]{4,}$/.test(e.w));
  assert.ok(latin);
  assert.ok(tf.profanityMatch(latin.w.split('').join(' ')), 'spaced out');
  assert.ok(tf.hasProfanity(`xx${latin.w}`, { names: true }) || tf.hasProfanity(latin.w, { names: true }), 'names mode');
  assert.equal(tf.profanityMatch('A calm sentence about counting apples.'), null);
});
