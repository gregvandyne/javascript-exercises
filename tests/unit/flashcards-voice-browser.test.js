// Flashcards' Read aloud in real Chromium inside the production game frame (tests/unit/_flashcards-page.js;
// docs/decisions.md "Flashcards: AI voices for cards (3 Dec 2026)"): with AI voices on, Flip's 🔊 on a Heart words card
// asks the play page for the AI line by reference (the ready-made set, the card's number and side) with only the
// sentence, never the phonics notes; when the server refuses, the device's voice reads the same sentence. A teacher's
// saved set is named by its id; a student's own set never asks for the AI voice.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip, SETID } from './_flashcards-page.js';

test.after(closeBrowser);
const device = g => g.frame.evaluate(() => window.__device || []);

test('Flip: Read aloud on a Heart words card asks for the AI line by reference, and falls back to the device voice', { skip, timeout: 120_000 }, async () => {
  const g = await open({ tts: ['en'], fakeVoice: true });
  try {
    await g.on('home'); await g.frame.evaluate(() => window.__brbTest.fcLib('heart-1')); await g.on('set');
    await g.frame.click('#fc-m-flip'); await g.on('flip');
    await g.frame.click('#fc-say');
    await g.p.waitForFunction(() => window.__msgs.some(m => m.type === 'brb:tts'), null, { timeout: 10_000 });
    let asks = await g.msgs('brb:tts');
    assert.deepEqual(asks.map(m => [m.text, m.card]), [['the', { lib: 'heart-1', i: 0, side: 't' }]], 'the term side');
    await g.frame.click('#fc-card'); await g.frame.click('#fc-say');
    await g.p.waitForFunction(() => window.__msgs.filter(m => m.type === 'brb:tts').length >= 2, null, { timeout: 10_000 });
    asks = await g.msgs('brb:tts');
    const last = asks[asks.length - 1];
    assert.equal(last.text, 'I see blank sun.'); assert.deepEqual(last.card, { lib: 'heart-1', i: 0, side: 'd' }); assert.equal(last.role, 'narrator');
    for (const m of asks) assert.doesNotMatch(m.text, /Sounds|Heart part|\/|_/);
    // the stand-in refused it: the device's voice reads the same sentence
    await g.frame.waitForFunction(() => (window.__device || []).includes('I see blank sun.'), null, { timeout: 10_000 });
    for (const t of await device(g)) assert.doesNotMatch(String(t), /Sounds|Heart part|\//);
    assert.deepEqual(g.errors, []);
  } finally { await g.ctx.close(); }
});

const ITEMS = [{ t: 'Habitats', c: [['predator', 'an animal that hunts. Sounds: /p/ /r/.'], ['prey', 'an animal that is hunted']], a: 't' }];
test('a saved set is named by its id; a student\'s own set never asks for the AI voice', { skip, timeout: 120_000 }, async () => {
  const g = await open({ tts: ['en'], set: { id: SETID, items: ITEMS, mine: false } });
  try {
    await g.on('set'); await g.frame.click('#fc-m-flip'); await g.on('flip');
    await g.frame.click('#fc-card'); await g.frame.click('#fc-say');
    await g.p.waitForFunction(() => window.__msgs.some(m => m.type === 'brb:tts'), null, { timeout: 10_000 });
    const [m] = await g.msgs('brb:tts');
    assert.equal(m.text, 'an animal that hunts.'); assert.deepEqual(m.card, { set: SETID, i: 0, side: 'd' });
  } finally { await g.ctx.close(); }
  const s = await open({ tts: ['en'], fakeVoice: true, make: true, makePrivate: true, set: { id: SETID, items: ITEMS, mine: true } });
  try {
    await s.on('set'); await s.frame.click('#fc-m-flip'); await s.on('flip');
    await s.frame.click('#fc-card'); await s.frame.click('#fc-say');
    await s.frame.waitForFunction(() => (window.__device || []).includes('an animal that hunts.'), null, { timeout: 10_000 });
    assert.deepEqual(await s.msgs('brb:tts'), [], 'the device voice only');
  } finally { await s.ctx.close(); }
});
