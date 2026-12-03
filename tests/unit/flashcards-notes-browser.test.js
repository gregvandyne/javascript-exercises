// Flashcards: a card's note under its term (docs/decisions.md "Flashcards: sounds on the word side, double-sided print
// (3 Dec 2026)") in real Chromium inside the production game frame (tests/unit/_flashcards-page.js), on a phone (390px):
//   - Flip: the note on the word side, under the word, its own smaller line; never on the sentence side; a run of sounds
//     never breaks across lines ("Sounds: /g/ /o/ /t/." stays together); no sideways scroll;
//   - Learn: asked for the word (from the sentence), the question never shows the note; once answered, the feedback
//     gives the word with its note; asked for the sentence (from the word), the note shows with the word;
//   - Match: tiles are the word alone and the sentence alone; Test: the note never shows where the word is the answer;
//   - Read aloud on the word side says just the word; the editor shows each note for a teacher to change, Copy and edit
//     keeps them, and the saved set carries them.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip, SETID } from './_flashcards-page.js';

test.after(closeBrowser);
const SW = [['got', 'She ___ a new hat.', '', '', 'Sounds: /g/ /o/ /t/.'], ['stop', 'Red means ___.', '', '', 'Sounds: /s/ /t/ /o/ /p/.'], ['one', 'I have ___ nose.', '', '', 'Sounds: /w/ /u/ /n/. Heart part: o says /wu/, e is silent.'], ['red', 'A stop sign is ___.']];
const runsWhole = g => g.frame.evaluate(() => [...document.querySelectorAll('.fc-nw')].filter(e => e.getClientRects().length > 1).map(e => e.textContent));

test('Flip, Learn, Match and Test at 390px: the note is on the word side only, whole runs of sounds, never with the question that asks for the word', { skip, timeout: 180_000 }, async () => {
  const g = await open({ width: 390, height: 844, tts: ['en'], set: { id: SETID, items: [{ t: 'Sight words', c: SW, a: 't' }], mine: false } });
  try {
    await g.on('set');
    assert.match(await g.frame.textContent('#fc-terms li:first-child .fc-tw'), /got\s*Sounds: \/g\/ \/o\/ \/t\/\./, 'the card list: the note under the word');
    // Flip: card 3 ("one", the longest note)
    await g.frame.click('#fc-m-flip'); await g.on('flip');
    await g.frame.click('#fc-next'); await g.frame.click('#fc-next');
    const flip = await g.frame.evaluate(() => { const f = document.querySelectorAll('#fc-card .fc-face'); return { front: f[0].querySelector('.fc-wnote') && f[0].querySelector('.fc-wnote').textContent, back: !!f[1].querySelector('.fc-wnote'), word: f[0].querySelector('.fc-txt').textContent, frontText: f[0].textContent, backText: f[1].textContent }; });
    assert.equal(flip.word, 'one'); assert.equal(flip.front, 'Sounds: /w/ /u/ /n/. Heart part: o says /wu/, e is silent.');
    assert.equal(flip.back, false); assert.doesNotMatch(flip.backText, /Sounds|Heart part/);
    assert.deepEqual(await runsWhole(g), [], 'no run of sounds breaks across lines');
    assert.equal(await g.noSideScroll(), true);
    // Read aloud of the word side: the word alone
    await g.frame.click('#fc-say');
    await g.p.waitForFunction(() => window.__msgs.some(m => m.type === 'brb:tts'), null, { timeout: 10_000 });
    assert.deepEqual((await g.msgs('brb:tts')).map(m => [m.text, m.card]), [['one', { set: SETID, i: 2, side: 't' }]]);
    // Definition first: the note stays with the word, now on the card's back
    await g.frame.click('#fc-deffirst');
    assert.equal(await g.frame.evaluate(() => { const f = document.querySelectorAll('#fc-card .fc-face'); return !f[0].querySelector('.fc-wnote') && !!f[1].querySelector('.fc-wnote'); }), true);
    // Learn, answering with the word: the question is the sentence, with no note
    await g.frame.click('#fc-back'); await g.on('set');
    await g.frame.click('#fc-m-learn'); await g.on('learn');
    assert.equal(await g.frame.evaluate(() => !document.getElementById('fc-qnote') && !/Sounds|Heart part|\//.test(document.getElementById('fc-q').textContent)), true, 'the note would give the word away');
    const choices = await g.frame.$$eval('#fc-choices .fc-choice', b => b.map(x => x.textContent));
    for (const c of choices) assert.doesNotMatch(c, /Sounds/, 'a choice is the word alone');
    const s = await g.state();
    await g.frame.click('#fc-choices .fc-choice[data-right="false"]');
    await g.until(() => !!document.getElementById('fc-fbnote'));
    assert.equal(await g.frame.textContent('#fc-fbnote'), `${s.learn.answer}: ${SW.find(x => x[0] === s.learn.answer)[4] || ''}`.trim());
    assert.deepEqual(await runsWhole(g), []);
    // Match: the word alone, the sentence alone
    await g.frame.click('#fc-back'); await g.on('set');
    await g.frame.click('#fc-m-match'); await g.frame.click('#fc-matchgo'); await g.on('matchplay');
    assert.doesNotMatch(await g.frame.textContent('#fc-board'), /Sounds|Heart part|\//);
    assert.equal(await g.noSideScroll(), true);
    // Test, answering with the word: no note in the questions
    await g.frame.click('#fc-back'); await g.on('set');
    await g.frame.click('#fc-m-test'); await g.on('testsetup');
    await g.frame.click('.fc-main'); await g.on('test');
    assert.doesNotMatch(await g.frame.textContent('#fc-test'), /Sounds|Heart part/);
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});

test('asked for the sentence from the word, Learn and Test show the note with the word; the editor keeps each note and the save carries it', { skip, timeout: 180_000 }, async () => {
  const g = await open({ width: 390, height: 844, set: { id: SETID, items: [{ t: 'Sight words', c: SW, a: 'd' }], mine: false } });
  try {
    await g.on('set');
    await g.frame.click('#fc-m-learn'); await g.on('learn');
    const s = await g.state(), card = SW[s.learn.i];
    assert.equal(await g.frame.textContent('#fc-prompt'), card[0]);
    if (card[4]) assert.equal(await g.frame.textContent('#fc-qnote'), card[4]);
    await g.frame.click('#fc-back'); await g.on('set');
    await g.frame.click('#fc-m-test'); await g.on('testsetup');
    await g.frame.click('.fc-main'); await g.on('test');
    assert.match(await g.frame.textContent('#fc-test'), /Sounds: \/g\/ \/o\/ \/t\/\./);
    // the editor: Copy and edit keeps every note; a teacher changes one; the save carries the notes
    await g.frame.click('#fc-back'); await g.on('set');
    await g.frame.click('#fc-edit'); await g.on('build');
    assert.deepEqual(await g.frame.$$eval('.fc-notein', x => x.map(e => e.value)), [SW[0][4], SW[1][4], SW[2][4], '']);
    await g.frame.fill('.fc-erow[data-row="3"] .fc-notein', 'Sounds: /r/ /e/ /d/.');
    assert.equal(await g.noSideScroll(), true);
    await g.frame.click('#fc-save');
    await g.p.waitForFunction(() => window.__msgs.some(m => m.type === 'brb:set-save'), null, { timeout: 10_000 });
    const [m] = await g.msgs('brb:set-save');
    assert.deepEqual(m.items[0].c, [...SW.slice(0, 3), ['red', 'A stop sign is ___.', '', '', 'Sounds: /r/ /e/ /d/.']]);
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});
