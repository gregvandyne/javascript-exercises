// Flashcards: Read aloud and AI voices for cards (docs/decisions.md "Flashcards: AI voices for cards (3 Dec 2026)").
//   - the game's FlashCore.spoken (flash-core): a card's words without its phonics notes ("Sounds: …", "Heart part: …",
//     a pattern tip, any sound between slashes), a blank read as "blank"; a card's own note under its term (its 5th
//     element, docs/decisions.md "Flashcards: sounds on the word side, double-sided print (3 Dec 2026)") is never read:
//     the term side says just the word, the definition side just the sentence;
//   - the server reads that same function from the repository file (services/tts-flashcards.js), so the two can't drift;
//   - POST /api/tts ctx 'game' with a card: the page names the card ({ lib } or { set }, i, side) and the server reads its
//     own copy of the words: a ready-made set's, or a grown-up's saved set; never a student's or a child's own set, a
//     changed set, another game's set, a bad id or number. The provider is spied on: only the spoken words reach it.
import { reset, call, config, q, publish, official, teacher, teacher2, mia, leo, kid, mum, qa } from './_live.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { TTS_ALL_LOCALES } = await import('../../server/config.js');
const tts = await import('../../server/services/tts.js');
const V = await import('../../server/services/tts-voices.js');
const R = await import('../../server/routes/tts.js');
const FC = await import('../../server/services/tts-flashcards.js');
const G = await import('../../server/services/game-sets.js');
const usage = await import('../../server/services/tts-usage.js');
const HTML = fs.readFileSync(path.join(ROOT, 'seed-games/flashcards.html'), 'utf8');
const block = (a, b) => HTML.slice(HTML.indexOf(a), HTML.indexOf(b));
const C = (() => { const box = { window: {} }; vm.runInNewContext(block('/* flash-core:begin */', '/* flash-core:end */'), box); return box.window.FlashCore; })();
const LIB = (() => { const box = { window: {} }; vm.runInNewContext(block('/* flash-library:begin */', '/* flash-library:end */'), box); return box.window.FLASH_LIBRARY; })();
const GAME = await publish(official, HTML, { source: 'seed', slug: 'flashcards', title: 'Flashcards' });
const OTHER = await publish(official, '<!doctype html><title>t</title>', { source: 'seed', slug: 'crossword', title: 'Crossword' });
tts.hooks.log = () => {};

const sent = [];
const mock = tts.PROVIDERS.mock;
tts.PROVIDERS.mock = async a => { sent.push(a.text); return mock(a); };
async function on(locales = ['en']) {
  config.ttsEnabled = true; config.ttsProvider = 'mock'; config.ttsApiKey = ''; config.ttsLocales = [...TTS_ALL_LOCALES];
  config.ttsPerMinute = 50; config.ttsDailyChars = 300000; config.ttsMaxChars = 600; config.ttsUserDailyChars = 50000; config.ttsIpDailyChars = 300000;
  await V.save(null, { locales: Object.fromEntries(TTS_ALL_LOCALES.map(l => [l, { on: locales.includes(l) }])) });
}
const off = () => { config.ttsEnabled = false; config.ttsProvider = 'openai'; };
test.beforeEach(async () => { reset(); usage._resetQuota(); sent.length = 0; await qa.run('DELETE FROM tts_cache'); await qa.run('DELETE FROM tts_usage'); await qa.run('DELETE FROM ai_spend'); await qa.run('DELETE FROM ai_spend_pool'); });
test.afterEach(() => off());
const say = async (user, card, text, extra = {}) => call('/api/tts', { method: 'POST', user, body: { ctx: 'game', tok: (await R.playData(user, GAME)).tok, text, lang: 'en', role: 'narrator', rate: 1, card, ...extra } });

// ---------------------------------------------------------------- the skip rule
test('Read aloud: a card\'s words without its phonics notes, a blank read as "blank"', () => {
  const cases = [
    ['I see ___ sun. Sounds: /th/ /u/. Heart part: e says /u/.', 'I see blank sun.'],
    ['Look ___ me! Sounds: /a/ /t/.', 'Look blank me!'],
    ['___ one is yours? Sounds: /w/ /i/ /ch/. wh says /w/.', 'blank one is yours?'],
    ['___ a seat. Sounds: /t/ /ā/ /k/. Silent e makes a say its name.', 'blank a seat.'],
    ['Read to ___, please. Sounds: /m/ /ē/. The e says its name.', 'Read to blank, please.'],
    ['"Hi!" ___ Sam. Sounds: /s/ /e/ /d/. Heart part: ai says /e/.', '"Hi!" blank Sam.'],
    ['Play it ___! Sounds: /u/ /g/ /e/ /n/. Heart parts: a says /u/, ai says /e/.', 'Play it blank!'],
    ['___, you can! Sounds: /y/ /e/ /s/.', 'blank, you can!'],
    // a teacher's own card: a sound between slashes anywhere drops its sentence; a label alone leaves nothing
    ['The ck says /k/. Like in duck.', 'Like in duck.'],
    ['Sounds: /k/ /a/ /t/.', ''],
    ['sounds: /k/', ''],
    // nothing to leave out
    ['the', 'the'], ['where an animal lives', 'where an animal lives'], ['7 x 8', '7 x 8'],
    ['fractions that name the same amount, like 1/2 and 2/4', 'fractions that name the same amount, like 1/2 and 2/4'],
    ['fall / autumn', 'fall / autumn'], ['either/or/both', 'either/or/both'], ['Words that copy sounds: buzz, hiss', 'Words that copy sounds: buzz, hiss'],
  ];
  for (const [a, b] of cases) assert.equal(C.spoken(a), b, a);
  assert.equal(C.spoken(null), ''); assert.equal(C.spoken(undefined), '');
});

test('every ready-made card is read without its note: the word alone, the sentence alone, never "Sounds:", "Heart part:", a slash note or an underline', () => {
  let notes = 0;
  for (const s of LIB) for (const c of s.c) {
    for (const side of [c[0], c[1]]) {
      const w = C.spoken(side);
      assert.ok(w, `${s.id}: ${side} says something`);
      assert.doesNotMatch(w, /sounds?:|heart parts?:|_/i, w);
      assert.doesNotMatch(w, /(^|[^\p{L}\p{N}/])\/\p{L}+\//u, w);
    }
    if (C.noteOf(c)) {
      notes++;
      assert.equal(C.spoken(c[0]), c[0], `${s.id}: the word side says just the word, never its note`);
      assert.match(C.spoken(c[1]), /\bblank\b/, `${s.id}: the sentence's blank is read`);
      assert.equal(C.spoken(c[1]), C.spoken(c[1] + ' ' + C.noteOf(c)), `${s.id}: an old card with its note on the back would say the same`);
    }
  }
  assert.ok(notes >= 100, `the sight-word and heart word sets are covered (${notes})`);
});

test('the server reads with the game\'s own function, from the repository file', async () => {
  for (const s of LIB) for (const c of s.c) for (const side of [c[0], c[1]]) assert.equal(FC.spoken(side), C.spoken(side));
  assert.equal(FC.libSet('heart-1').c[0][1], LIB.find(x => x.id === 'heart-1').c[0][1]);
  assert.equal(await FC.cardText({ slug: 'flashcards', id: GAME.id }, { lib: 'heart-1', i: 0, side: 'd' }), 'I see blank sun.');
  assert.equal(await FC.cardText({ slug: 'flashcards', id: GAME.id }, { lib: 'heart-1', i: 0, side: 't' }), 'the');
  assert.match(LIB.find(x => x.id === 'heart-1').c[0][4], /^Sounds: \/th\/ \/u\/\. Heart part/, 'the sounds are the word side\'s note');
});

// ---------------------------------------------------------------- POST /api/tts with a card
test('a ready-made card: read by the AI voice (narrator, English), only its sentence; the page\'s text is compared, never read', async () => {
  await on(['en']);
  const r = await say(mia, { lib: 'heart-1', i: 0, side: 'd' }, 'I see blank sun.');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.u, tts.urlOf((await tts.plan({ text: 'I see blank sun.', locale: 'en', role: 'narrator' })).hash));
  assert.deepEqual(sent, ['I see blank sun.']);
  // the page can't have other words read with a real card's reference
  assert.deepEqual((await say(mia, { lib: 'heart-1', i: 0, side: 'd' }, 'Something else entirely.')).json, { code: 'filtered' });
  assert.deepEqual((await say(mia, { lib: 'heart-1', i: 0, side: 'd' }, 'I see ___ sun. Sounds: /th/ /u/. Heart part: e says /u/.')).json, { code: 'filtered' });
  // the term side
  assert.equal((await say(mia, { lib: 'heart-1', i: 0, side: 't' }, 'the')).status, 200);
  // a guest or a signed-out page has no token: no AI voice at all
  assert.equal(await R.playData(null, GAME), null);
  for (const t of sent) assert.doesNotMatch(t, /Sounds:|Heart part|\//);
});

test('bad references are refused (the device\'s voice): unknown set, card number, side, shape; another game', async () => {
  await on(['en']);
  const bad = [
    { lib: 'no-such-set', i: 0, side: 'd' }, { lib: 'heart-1', i: 99, side: 'd' }, { lib: 'heart-1', i: -1, side: 'd' }, { lib: 'heart-1', i: 1.5, side: 'd' },
    { lib: 'heart-1', i: 0, side: 'x' }, { lib: 'heart-1', i: '0', side: 'd' }, { lib: 'Heart 1', i: 0, side: 'd' }, { lib: 'heart-1', set: 's-abcdefghjk', i: 0, side: 'd' },
    { set: 's-zzzzzzzzzz', i: 0, side: 'd' }, { set: 'nope', i: 0, side: 'd' }, null, 'heart-1', [],
  ];
  for (const card of bad) assert.equal((await say(mia, card, 'I see blank sun.')).status, 422, JSON.stringify(card));
  // a set of another game (Crossword's) is not a Flashcards set
  const cw = await G.save(OTHER.id, teacher.id, [{ t: 'Pets', c: [['cat', 'a pet that purrs'], ['dog', 'a pet that barks']], a: 't' }], null, 'flashcards');
  assert.ok(cw.id, JSON.stringify(cw));
  assert.equal((await say(mia, { set: cw.id, i: 0, side: 'd' }, 'a pet that purrs')).status, 422);
  assert.deepEqual(sent, []);
});

const CARDS = [['predator', 'an animal that hunts others. Sounds: /p/ /r/ /e/.'], ['prey', 'an animal that is ___ by others'], ['habitat', 'where an animal lives']];
test('a saved card\'s note under its term is never read: the term side is the word, the definition side the sentence', async () => {
  await on(['en']);
  const s = await G.save(GAME.id, teacher.id, [{ t: 'Sight words', c: [['got', 'She ___ a new hat.', '', '', 'Sounds: /g/ /o/ /t/.'], ['not', 'I am ___ sad.', '', '', 'Sounds: /n/ /o/ /t/.']], a: 't' }], null, 'flashcards');
  assert.ok(s.id, JSON.stringify(s));
  assert.equal(await FC.cardText({ slug: 'flashcards', id: GAME.id }, { set: s.id, i: 0, side: 't' }), 'got');
  assert.equal(await FC.cardText({ slug: 'flashcards', id: GAME.id }, { set: s.id, i: 0, side: 'd' }), 'She blank a new hat.');
  assert.equal((await say(mia, { set: s.id, i: 0, side: 't' }, 'got')).status, 200);
  assert.equal((await say(mia, { set: s.id, i: 0, side: 't' }, 'got Sounds: /g/ /o/ /t/.')).status, 422, 'the note is never the words to read');
  assert.deepEqual(sent, ['got']);
});
test('a teacher\'s saved set: read for anyone who opens it (its words, notes left out); a changed set falls back', async () => {
  await on(['en']);
  const s = await G.save(GAME.id, teacher.id, [{ t: 'Habitats', c: CARDS, a: 't' }], null, 'flashcards');
  assert.ok(s.id, JSON.stringify(s));
  for (const u of [teacher, teacher2, mia, kid]) assert.equal((await say(u, { set: s.id, i: 1, side: 'd' }, 'an animal that is blank by others')).status, 200, u.username);
  assert.equal((await say(mia, { set: s.id, i: 0, side: 'd' }, 'an animal that hunts others.')).status, 200);
  assert.equal((await say(mia, { set: s.id, i: 3, side: 'd' }, 'where an animal lives')).status, 422, 'no card 3');
  // a parent (a grown-up who may host) saves sets that are not private either
  const pm = await G.save(GAME.id, mum.id, [{ t: 'Home', c: CARDS, a: 't' }], null, 'flashcards');
  assert.equal((await say(mia, { set: pm.id, i: 2, side: 'd' }, 'where an animal lives')).status, 200);
  // the teacher changes the set: the old words are refused
  await G.save(GAME.id, teacher.id, [{ t: 'Habitats', c: [['predator', 'hunts'], ['prey', 'is hunted']], a: 't' }], s.id, 'flashcards');
  assert.equal((await say(mia, { set: s.id, i: 1, side: 'd' }, 'an animal that is blank by others')).status, 422);
  assert.equal((await say(mia, { set: s.id, i: 1, side: 'd' }, 'is hunted')).status, 200);
  assert.ok(sent.length >= 3);
  for (const t of sent) assert.doesNotMatch(t, /Sounds:|Heart part|\/|_/);
});

test('a student\'s or a child\'s own set is never read by the AI voice: not for them, their teacher or anyone else', async () => {
  await on(['en']);
  const own = await G.save(GAME.id, mia.id, [{ t: 'Mine', c: CARDS, a: 't' }], null, 'flashcards', { max: G.FLASH.ownSets });
  assert.ok(own.id, JSON.stringify(own));
  const child = await G.save(GAME.id, kid.id, [{ t: 'Mine', c: CARDS, a: 't' }], null, 'flashcards', { max: G.FLASH.ownSets });
  for (const [set, users] of [[own.id, [mia, leo, teacher, teacher2]], [child.id, [kid, mia, teacher]]]) {
    for (const u of users) assert.equal((await say(u, { set, i: 2, side: 'd' }, 'where an animal lives')).status, 422, u.username);
  }
  assert.deepEqual(sent, []);
});

test('the rest of the rules still hold: the language must be on, the token is the player\'s own, the device\'s voice when off', async () => {
  await on([]);
  assert.equal(await R.playData(mia, GAME), null, 'no language on: no token');
  await on(['en']);
  const tok = (await R.playData(mia, GAME)).tok;
  assert.equal((await call('/api/tts', { method: 'POST', user: leo, body: { ctx: 'game', tok, text: 'I see blank sun.', lang: 'en', card: { lib: 'heart-1', i: 0, side: 'd' } } })).status, 403, 'another player\'s token');
  assert.equal((await say(mia, { lib: 'heart-1', i: 0, side: 'd' }, 'I see blank sun.', { lang: 'de' })).status, 404, 'a language that is off');
  // without a card the cards' words are not the game's own lines (as before): refused
  assert.equal((await say(mia, undefined, 'I see blank sun.')).status, 422);
  // check: true runs the same checks without making audio
  assert.deepEqual((await say(mia, { lib: 'heart-1', i: 0, side: 'd' }, 'I see blank sun.', { check: true })).json, { ok: true });
  assert.deepEqual(sent, []);
});
