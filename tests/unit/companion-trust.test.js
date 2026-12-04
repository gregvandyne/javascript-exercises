// The auditor's re-check of the Oomba chat after #764 (docs/decisions.md "Chat trust fixes (30 Nov)"), on the real chat
// path with the AI a stand-in (harness: tests/unit/_companion-actions-harness.js):
//   1. the app's own turns (book cards, "Added to your book", how-to steps, set pickers, Assign cards, changes it made)
//      reach the AI as the app's verified results, never as the AI's own words to take back; the system prompt says
//      never to retract them and to correct only its own claims;
//   2. a recommendation names the teacher's own sets and the class's assignments by topic, game and grade (#764's grade
//      filter kept);
//   3. an old set-picker card: a set not yet assigned to this class gives a working Assign card;
//   4. the client sends the book's id only when the book flow takes the message (the server's bookTakes, same words);
//   5. a book with No pictures is never "Picture book" on its Check card (12 locales);
//   6. every game's read-aloud, from its own data, in what the chat gets.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const H = await import('./_companion-actions-harness.js');
const { qa } = await import('../../server/db.js');
const S = await import('../../server/services/schools.js');
const CO = await import('../../server/services/companion.js');
const BK = await import('../../server/services/companion-book.js');
const SB = await import('../../server/services/storybook.js');
const SA = await import('../../server/services/set-assign.js');
const GF = await import('../../server/services/game-folders.js');
const games = await import('../../server/services/games.js');
const GSETS = await import('../../server/services/game-sets.js');
const C = await import('../../server/services/oomba-chat.js');
const { tFor } = await import('../../server/i18n/index.js');
const { GAMES_META } = await import('../../server/services/companion-games.js');
await H.boot();

const tm = async () => await games.getGameBySlug('time-master');
const TM_K2 = { b: 'k2', p: ['k1', 'k2'], n: 4, s: 12 };
const TM_35 = { b: '35', p: ['l2', 'l4'], n: 4, s: 12 };
const rowOf = async x => await qa.get("SELECT id, turns FROM oomba_chats WHERE owner_id=? AND surface='companion' AND ctx_key='main'", x.teacher.id);
const turnsOf = async x => JSON.parse((await rowOf(x)).turns);
const putTurns = async (x, turns) => await qa.run('UPDATE oomba_chats SET turns=? WHERE id=?', JSON.stringify(turns), (await rowOf(x)).id);
/** The messages the AI got for its first call, as text by role. */
const msgs = calls => calls[0].messages.map(m => ({ role: m.role, text: typeof m.content === 'string' ? m.content : JSON.stringify(m.content) }));
const said = (calls, role) => msgs(calls).filter(m => m.role === role).map(m => m.text).join('\n');
const bookCard = chat => { const t = [...chat.turns].reverse().find(y => y.note && y.note.book && y.note.book.state !== 'moved'); return t ? { turn: t, b: t.note.book } : null; };

// ---------------------------------------------------------------- 1. the app's own turns
test('1. the system prompt: app-made cards and steps are verified; never retract or doubt them; correct only your own claims', async () => {
  const x = await H.world();
  const calls = H.standIn(() => 'Hello.');
  await H.say(x, 'Hi', { type: 'teach' });
  assert.match(calls[0].system, /never retract them, never doubt them or call them unchecked/);
  assert.match(calls[0].system, /correct only your own claims/);
});

test('1. a book card at Check, "Added to your book": the AI reads it as the app\'s verified result, and the teacher\'s book words never reach it', async () => {
  const x = await H.world();
  const page = { type: 'library' };
  H.standIn((p, i) => (i === 0 ? H.toolUse('makeBook', { source: 'ai', kind: 'linear', grade: '3' }) : 'Answer the card, then check what I will send.'));
  await H.say(x, 'Make a picture book for grade 3', page);
  let c = bookCard(await H.chatOf(x));
  // the rest of the card, as a teacher taps it: the first option each time, No pictures
  for (let n = 0; n < 8 && BK.BOOK_STEPS.includes(c.b.state); n++) {
    const v = c.b.state === 'pictures' ? 'none' : c.b.state === 'theme' ? 'none' : c.b.options[0].v;
    const r = await H.act(x, c.turn.id, 'bookPick', v); assert.equal(r.status, 200, await r.clone().text());
    c = bookCard((await r.json()).chat);
  }
  assert.equal(c.b.state, 'context');
  const story = 'A raindrop called Drip falls into a puddle, rises as vapour and comes back as rain.';
  const w = await H.post('/api/companion/chat', { text: story, page, book: c.b.id }, x.tc);
  assert.equal(w.status, 200, await w.clone().text());
  await C.allSettled();
  const added = (await H.chatOf(x)).turns.filter(t => t.role === 'oomba').at(-1);
  assert.equal(added.text, 'Added to your book.');
  assert.equal(added.from, 'app', 'a card\'s answer is the app\'s own');
  assert.equal(added.note.book.state, 'check');
  // the teacher, on another page, doubts it: the AI gets the app's result as such, and never the book's words
  const calls = H.standIn(() => 'The card shows your words are in the book, at Check.');
  await H.say(x, 'Was it really added? Is my book at Check?', { type: 'teach' });
  const user = said(calls, 'user'), bot = said(calls, 'assistant');
  assert.match(user, /\[The app, not you, then showed the teacher \(Oomba Academy's own verified result; never retract or doubt it\): its words: \\?"Added to your book\.\\?"; the book maker's card: at Check/);
  assert.match(user, /chosen so far: [^\]]*"Book with no pictures"/, 'what was chosen, the kind as the teacher chose it');
  assert.doesNotMatch(bot, /Added to your book/, 'never as the AI\'s own words');
  assert.doesNotMatch(H.sentToAi(calls), /raindrop called Drip/, 'the book\'s words went into the book, never to the AI');
  assert.match(user, /went into the book draft, not to you/);
});

test('1. how-to steps the app gave instead of a held-back reply: the AI reads them as the app\'s own, correct steps', async () => {
  const x = await H.world();
  const page = { type: 'class', classId: x.A.id };
  H.standIn((p, i) => (i === 0 ? H.toolUse('howTo', { task: 'class-code' }) : 'Watch porn for the code.'));
  await H.say(x, 'How do students join with a class code?', page);
  const held = await H.lastBot(x);
  assert.match(held.text, /Students join with the class code:\n1\./);
  assert.equal(held.from, 'app');
  assert.ok(held.note.help && held.note.help.steps.length, 'the how-to\'s steps are kept with the answer');
  const calls = H.standIn(() => 'Those steps are right: they are Oomba\'s own.');
  await H.say(x, 'Are you sure those steps are right?', page);
  const user = said(calls, 'user');
  assert.match(user, /\[The app, not you, then showed the teacher[^\]]*its words: \\?"Students join with the class code:/);
  assert.match(user, /Oomba's own how-to steps \(\\?"Students join with the class code\\?"\), from the app's help \(correct as given\): 1\./);
  assert.doesNotMatch(said(calls, 'assistant'), /Students join with the class code/, 'never as the AI\'s words');
});

test('1. steps the AI wrote from a how-to: its words stay its own, and the steps it used are said as the app\'s', async () => {
  const x = await H.world();
  const page = { type: 'class', classId: x.A.id };
  H.standIn((p, i) => (i === 0 ? H.toolUse('howTo', { task: 'class-code' }) : '1. Open the Students tab.\n2. Read the code under **Class code**.'));
  await H.say(x, 'Where is the class code?', page);
  const bot = await H.lastBot(x);
  assert.equal(bot.from, undefined, 'the AI\'s own answer');
  const calls = H.standIn(() => 'Okay.');
  await H.say(x, 'You gave me those without checking, right?', page);
  const a = said(calls, 'assistant');
  assert.match(a, /1\. Open the Students tab\./);
  assert.match(a, /\[With this answer the app itself showed \(verified, not your words; never retract or doubt it\): Oomba's own how-to steps/);
});

test('1. a set picker: the AI\'s earlier answer is shown with the sets the card listed, and the Assign card the pick gave as the app\'s', async () => {
  const x = await H.world();
  const page = { type: 'class', classId: x.A.id };
  await GSETS.save((await tm()).id, x.teacher.id, [TM_35], null, 'time-master', { title: 'Clocks quarter past' });
  await GSETS.save((await tm()).id, x.teacher.id, [{ ...TM_35, s: 40 }], null, 'time-master', { title: 'Elapsed time warm up' });
  H.standIn((p, i) => (i === 0 ? H.toolUse('assign', { kind: 'game', id: 'time-master' }) : 'Which one?'));
  await H.say(x, 'Assign a Time Master set', page);
  const card = await H.lastBot(x);
  assert.equal(card.note.ask.kind, 'set');
  let calls = H.standIn(() => 'The card lists both.');
  await H.say(x, 'You didn\'t list my sets', page);
  let a = said(calls, 'assistant');
  assert.match(a, /Which one\?/);
  assert.match(a, /a card listing the teacher's saved activities to pick from \(2\): \\?"(Clocks quarter past|Elapsed time warm up)\\?" \(grades 3-5\), \\?"(Clocks quarter past|Elapsed time warm up)\\?" \(grades 3-5\)/);
  // the pick: the app's Assign card, then Assign: both reach the AI as the app's
  const at = card.note.ask.options.findIndex(o => o.label === 'Clocks quarter past');
  assert.equal((await H.act(x, card.id, 'askPick', String(at))).status, 200);
  const asg = await H.lastBot(x);
  assert.equal(asg.from, 'app');
  assert.equal((await H.act(x, asg.id, 'assign')).status, 200);
  calls = H.standIn(() => 'It is assigned.');
  await H.say(x, 'Did it really get assigned?', page);
  const u = said(calls, 'user');
  // (the Assign card's own turn gave way to the done card: docs/decisions.md "Chat: one Assign card, Open in Hub")
  assert.match(u, /the app assigned \\?"Clocks quarter past\\?" to the class and read it back: it is done/);
  assert.match(said(calls, 'assistant'), /the teacher chose \\?"Clocks quarter past\\?"/);
  assert.doesNotMatch(H.sentToAi(calls), /Room 12 Owls/, 'never the class\'s name');
});

test('1. turns from before turns said who wrote them: a card\'s answer (no steps in its note) is the app\'s; an AI answer stays the AI\'s', async () => {
  assert.equal(CO.appMade({ role: 'oomba', text: 'Added to your book.', note: { book: { state: 'check' } } }), true);
  assert.equal(CO.appMade({ role: 'oomba', text: 'Done.' }), true);
  assert.equal(CO.appMade({ role: 'oomba', text: 'Here you go.', note: { steps: [], cards: [] } }), false);
  assert.equal(CO.appMade({ role: 'oomba', from: 'app', text: '1. Open', note: { steps: [] } }), true);
  assert.equal(CO.appMade({ role: 'me', text: 'hi' }), false);
  // a realistic old history: the AI gets the old card's answer as the app's
  const x = await H.world();
  H.standIn(() => 'Okay.');
  await H.say(x, 'Hello', { type: 'teach' });
  const turns = await turnsOf(x);
  turns.push({ id: 'oldcard001', role: 'oomba', text: 'Added to your book.', at: Date.now(), note: { book: { id: 'b1', v: 2, state: 'check', setup: { source: 'ai', kind: 'linear', grade: '3', pictures: 'none' }, given: ['source', 'kind', 'grade', 'pictures'], files: [], pics: [] } } });
  await putTurns(x, turns);
  const calls = H.standIn(() => 'Okay.');
  await H.say(x, 'That was wrong, wasn\'t it?', { type: 'teach' });
  assert.match(said(calls, 'user'), /The app, not you, then showed the teacher[^\]]*"Added to your book\.[^\]]*Book with no pictures/);
});

test('1. the app\'s own correction after the AI\'s words is said as the app\'s', async () => {
  const turn = { role: 'oomba', from: undefined, text: 'I gave the point.\n\nNot every point was given after all.', fix: 'Not every point was given after all.', note: { steps: [] } };
  assert.equal(CO.appMade(turn), false);
  const x = await H.world();
  H.standIn(() => 'Okay.');
  await H.say(x, 'Hello', { type: 'teach' });
  await putTurns(x, [...(await turnsOf(x)), { id: 'fix0000001', at: Date.now(), ...turn }]);
  const calls = H.standIn(() => 'Okay.');
  await H.say(x, 'Was it given?', { type: 'teach' });
  const a = said(calls, 'assistant');
  assert.match(a, /I gave the point\.\n\[The app's own correction after your words: "Not every point was given after all\."\]/);
});

// ---------------------------------------------------------------- 2. the class's own sets
test('2. Room 4R: "a good telling-time set for this class" names "Recheck clocks set" (assigned to 4R), not a K-2 set; findLesson too', async () => {
  const x = await H.world();
  const R4 = (await S.createClass({ id: x.teacher.id }, x.s.id, { name: 'Room 4R', grade: '4' })).class;
  const g = await tm();
  const mine = await GSETS.save(g.id, x.teacher.id, [TM_35], null, 'time-master', { title: 'Recheck clocks set' });
  await GSETS.save(g.id, x.teacher.id, [TM_K2], null, 'time-master', { title: 'Little clocks' });
  const a = await GF.assignGame(x.teacher, R4.id, g.id, { options: SA.setOptions(mine.id), title: 'Recheck clocks set' });
  assert.ok(a.ok, JSON.stringify(a));
  const page = { type: 'class', classId: R4.id };
  let calls = H.standIn((p, i) => (i === 0 ? H.toolUse('searchGames', { topic: 'telling time' }) : 'Your Recheck clocks set fits.'));
  await H.say(x, 'What\'s a good telling-time set for this class?', page);
  let r = H.resultOf(calls);
  assert.deepEqual(r.yourActivities.map(s => [s.title, s.grades, s.set]), [['Recheck clocks set', '3-5', mine.id]], 'the class\'s grade: the K-2 set is left out (#764)');
  assert.deepEqual(r.assignedToThisClass.map(s => [s.title, s.game, s.set, s.grades]), [['Recheck clocks set', 'Time Master', mine.id, '3-5']]);
  assert.match(r.ownNote, /Never say the teacher has none of their own/);
  // a grade asked for: that grade's sets
  calls = H.standIn((p, i) => (i === 0 ? H.toolUse('searchGames', { topic: 'clocks', grade: 'K-2' }) : 'Okay.'));
  await H.say(x, 'And one for K-2?', page);
  r = H.resultOf(calls);
  assert.deepEqual(r.yourActivities.map(s => s.title), ['Little clocks']);
  // findLesson by the topic, not the set's name
  calls = H.standIn((p, i) => (i === 0 ? H.toolUse('findLesson', { name: 'telling time' }) : 'Okay.'));
  await H.say(x, 'Find my telling time sets', page);
  r = H.resultOf(calls);
  assert.deepEqual(r.yourActivities.map(s => s.title), ['Recheck clocks set']);
  assert.ok(r.assignedToClass.some(s => s.title === 'Recheck clocks set' && s.set === mine.id), JSON.stringify(r.assignedToClass));
  // another class's page: no assignments of 4R's
  calls = H.standIn((p, i) => (i === 0 ? H.toolUse('searchGames', { topic: 'telling time' }) : 'Okay.'));
  await H.say(x, 'A telling time set?', { type: 'class', classId: x.A.id });
  r = H.resultOf(calls);
  assert.equal(r.assignedToThisClass, undefined);
  assert.deepEqual(r.yourActivities.map(s => s.title), ['Recheck clocks set'], 'grade 3: the 3-5 one');
});

// ---------------------------------------------------------------- 3. old set-picker cards
async function picker(x, page) {
  const g = await tm();
  const s1 = await GSETS.save(g.id, x.teacher.id, [TM_35], null, 'time-master', { title: 'TM set 1' });
  const s2 = await GSETS.save(g.id, x.teacher.id, [{ ...TM_35, s: 77 }], null, 'time-master', { title: 'TM set 2' });
  H.standIn((p, i) => (i === 0 ? H.toolUse('assign', { kind: 'game', id: 'time-master' }) : 'Which one?'));
  await H.say(x, 'Assign a Time Master set', page);
  return { card: await H.lastBot(x), s1, s2 };
}
test('3. an old picker: a set assigned to another class but not this one gives a working Assign card for this class', async () => {
  const x = await H.world();
  const page = { type: 'class', classId: x.A.id };
  const { card, s2 } = await picker(x, page);
  // the set is in class B already, not in A
  assert.ok((await GF.assignGame(x.teacher, x.B.id, (await tm()).id, { options: SA.setOptions(s2.id), title: 'TM set 2' })).ok);
  H.standIn(() => 'Sure.');
  await H.say(x, 'Thanks', page);
  await H.say(x, 'And what is a dashboard?', { type: 'class', classId: x.B.id });
  const calls = H.standIn(() => 'x');
  const at = card.note.ask.options.findIndex(o => o.label === 'TM set 2');
  const res = await H.act(x, card.id, 'askPick', String(at));
  assert.equal(res.status, 200, await res.clone().text());
  assert.equal(calls.length, 0, 'no AI');
  const bot = await H.lastBot(x);
  assert.equal(bot.note.assign.title, 'TM set 2');
  assert.equal(bot.note.assign.classId, x.A.id, 'the card\'s own class, not the page open now');
  const r = await H.act(x, bot.id, 'assign');
  assert.equal(r.status, 200, await r.clone().text());
  const done = await H.lastBot(x);
  assert.equal(done.change.kind, 'assign');
  assert.equal(done.change.classId, x.A.id);
  assert.deepEqual(done.verify, { ok: true, landed: 1, notLanded: [] });
});

test('3. an old picker from before cards kept their page: the class is asked on a card, then a working Assign card', async () => {
  const x = await H.world();
  const { card } = await picker(x, { type: 'teach' });
  H.standIn(() => 'Sure.');
  await H.say(x, 'Thanks', { type: 'teach' });
  const turns = await turnsOf(x), k = turns.find(t => t.id === card.id).note.ask;
  delete k.page; delete k.lang; delete k.request;
  await putTurns(x, turns);
  const at = card.note.ask.options.findIndex(o => o.label === 'TM set 1');
  assert.equal((await H.act(x, card.id, 'askPick', String(at))).status, 200);
  const which = await H.lastBot(x);
  assert.ok(which.note.ask && which.note.ask.options.some(o => o.classRef === x.A.id), JSON.stringify(which.note));
  const ai = which.note.ask.options.findIndex(o => o.classRef === x.A.id);
  assert.equal((await H.act(x, which.id, 'askPick', String(ai))).status, 200);
  const bot = await H.lastBot(x);
  assert.equal(bot.note.assign.title, 'TM set 1');
  assert.equal(bot.note.assign.classId, x.A.id);
  assert.equal((await H.act(x, bot.id, 'assign')).status, 200);
  assert.equal((await H.lastBot(x)).change.kind, 'assign');
});

test('3. an old picker, the set already in this class: said plainly, nothing assigned twice', async () => {
  const x = await H.world();
  const page = { type: 'class', classId: x.A.id };
  const { card, s1 } = await picker(x, page);
  assert.ok((await GF.assignGame(x.teacher, x.A.id, (await tm()).id, { options: SA.setOptions(s1.id), title: 'TM set 1' })).ok);
  H.standIn(() => 'Sure.');
  await H.say(x, 'Thanks', page);
  const at = card.note.ask.options.findIndex(o => o.label === 'TM set 1');
  assert.equal((await H.act(x, card.id, 'askPick', String(at))).status, 200);
  const bot = await H.lastBot(x);
  assert.equal(bot.note && bot.note.assign, undefined, 'no Assign card for a set the class has');
});

// ---------------------------------------------------------------- 4. the book's id from the client
test('4. the client\'s words for "about the book" are the server\'s (bookTakes): one rule both sides', () => {
  const src = fs.readFileSync(new URL('../../public/js/companion.js', import.meta.url), 'utf8');
  const m = /const BOOK_TALK = (\/.+\/iu);/.exec(src);
  assert.ok(m, 'the client has BOOK_TALK');
  assert.equal(m[1], String(CO.BOOK_TALK), 'the same words as companion.js bookTakes');
  assert.match(src, /body: \(o = \{\}\) => \{.*bookFor\(o\.text\)/, 'the book goes with a message only through bookFor');
  assert.match(fs.readFileSync(new URL('../../public/js/oomba-chat.js', import.meta.url), 'utf8'), /o\.body\(\{ retry, text \}\)/, 'the engine gives body() the words');
});

// ---------------------------------------------------------------- 5. the kind of book
test('5. No pictures: the Check card says "Book with no pictures" (or an adventure with none), in all 12 locales', () => {
  const d = { id: 'b1', v: 3, state: 'check', given: ['source', 'kind', 'grade', 'length', 'level', 'pictures'], files: [], pics: [],
    setup: { source: 'ai', kind: 'linear', grade: '3', length: 'short', level: 'early', theme: '', pictures: 'none', about: 'rain' },
    check: { ok: true, left: 3, setup: { source: 'ai', kind: 'linear', grade: '3', length: 'short', level: 'early', theme: '', pictures: 'none', about: 'rain', story: '', files: [] } } };
  const kindRow = (dd, lang = 'en') => BK.viewOf(dd, tFor(lang)).rows.find(r => r.part === 'kind').value;
  assert.equal(kindRow(d), 'Book with no pictures');
  assert.ok(BK.viewOf(d, tFor('en')).known.includes('Book with no pictures'), 'the answers so far too');
  const cy = JSON.parse(JSON.stringify(d)); cy.check.setup.kind = 'cyoa'; cy.setup.kind = 'cyoa';
  assert.equal(kindRow(cy), 'Choose-your-own-adventure with no pictures');
  const ai = JSON.parse(JSON.stringify(d)); ai.check.setup.pictures = 'ai';
  assert.equal(kindRow(ai), 'Picture book');
  for (const lang of ['en', 'en-GB', 'ar', 'de', 'es', 'fr', 'he', 'it', 'ja', 'nl', 'pt', 'ru', 'zh-Hant']) {
    const v = kindRow(d, lang), pic = tFor(lang)('storybook.kind.linear');
    assert.ok(v && v !== pic && !/storybook\./.test(v), `${lang}: ${v}`);
    assert.doesNotMatch(v, /—/, 'no em dashes');
  }
  assert.equal(SB.kindKey('linear', { pictures: 'none' }), 'storybook.kind.plain');
  assert.equal(SB.kindKey('linear', null), 'storybook.kind.linear', 'a book made before the choice: pictures');
});

// ---------------------------------------------------------------- 6. read aloud
test('6. every game says what it reads aloud, from its own data: each one marked reads aloud in its code, none left out that does', async () => {
  const SPEECH = /\.speak\s*\(|speechSynthesis|aiRead|Oomba\.say\s*\(|\.audio\.say\s*\(|howTo\s*:\s*\[/;
  const NOTES = /read aloud|read-aloud|Read to me|Read it to me|speaks every|is spoken|spoken through/i;
  for (const m of GAMES_META) {
    const html = fs.readFileSync(new URL(`../../seed-games/${m.slug}.html`, import.meta.url), 'utf8');
    const seed = JSON.parse(fs.readFileSync(new URL(`../../seed-games/${m.slug}.json`, import.meta.url), 'utf8'));
    assert.equal(!!m.aloud, SPEECH.test(html), `${m.slug}: aloud matches its code`);
    if (NOTES.test(`${seed.description} ${seed.notes || ''}`)) assert.ok(m.aloud, `${m.slug}: its notes say it reads aloud`);
  }
  const tmHit = (await CO.searchGames({ topic: 'telling time' })).find(g => g.id === 'time-master');
  assert.match(tmHit.readAloud, /every line/);
  assert.match((await CO.searchGames({ topic: 'math facts' })).find(g => g.id === 'sum-racer').readAloud, /does not read aloud/);
});

test('6. the chat answers read-aloud from the game data: the prompt says so, and the tool result has it', async () => {
  const x = await H.world();
  const calls = H.standIn((p, i) => (i === 0 ? H.toolUse('searchGames', { topic: 'telling time' }) : 'Yes: Time Bot reads every line aloud.'));
  await H.say(x, 'Does Time Master read instructions aloud?', { type: 'teach' });
  assert.match(calls[0].system, /never say you cannot confirm whether an activity reads aloud/);
  assert.match(H.resultOf(calls).games.find(g => g.id === 'time-master').readAloud, /every line/);
});
