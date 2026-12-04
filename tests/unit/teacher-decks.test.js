// Teacher decks (docs/decisions.md "Teacher decks (4 Dec 2026)"; services/deck-format.js, services/teacher-decks.js,
// routes/teacher-decks.js): the format's limits (an error that says what to change, never a silent cut), work in
// progress that still saves, a deck its owner's alone, Make slides that never piles up blank decks, the slideshow framed
// in a Hub window, Download as PowerPoint (one file slide per deck slide), and decks in My library and the Hub.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
const { createApp } = await import('../../server/app.js');
const auth = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const RL = await import('../../server/services/ratelimit.js');
const { qa } = await import('../../server/db.js');
const DF = await import('../../server/services/deck-format.js');
const TD = await import('../../server/services/teacher-decks.js');
const ML = await import('../../server/services/my-library.js');
const HLIB = await import('../../server/services/homeroom-library.js');
const { deckPptx } = await import('../../server/services/deck-pptx.js');
const { problemText } = await import('../../server/routes/teacher-decks.js');
const { tFor } = await import('../../server/i18n/index.js');

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(() => RL._reset());
const cookieFor = async id => { let c = ''; await auth.startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
async function call(u, path, { method = 'GET', body = null, headers = {} } = {}) {
  const r = await fetch(base + path, { method, redirect: 'manual',
    headers: { ...(u ? { cookie: await cookieFor(u.id) } : {}), ...(body ? { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' } : {}), ...headers },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* a page */ }
  return { status: r.status, text, json, location: r.headers.get('location'), headers: r.headers };
}

const boss = await auth.createUser({ username: 'DeckBoss', password: 'boss-password-1', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Deck Oak' })).school;
const head = (await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Deckhead', role: 'admin' })).user;
const ana = await auth.getUser((await S.createSchoolAccount(head, oak.id, { rosterName: 'Ms Ana', role: 'teacher' })).user.id);
const ben = await auth.getUser((await S.createSchoolAccount(head, oak.id, { rosterName: 'Mr Ben', role: 'teacher' })).user.id);
const pupil = await auth.getUser((await S.createSchoolAccount(head, oak.id, { rosterName: 'Deck Pupil' })).user.id);
const kid = await auth.createUser({ username: 'DeckKid', password: 'rainbow-77' });

/** A deck with one slide of every layout, each at its limits where it matters. */
const FULL = () => ({
  title: 'Multiplying fractions',
  slides: [
    { layout: 'title', title: 'Multiplying fractions', subtitle: 'Grade 5 · Part of a part', notes: 'Welcome everyone.' },
    { layout: 'idea', title: 'The big idea', text: 'To multiply fractions, multiply the tops, then multiply the bottoms.' },
    { layout: 'two', title: 'Add or multiply?', leftHead: 'Adding', rightHead: 'Multiplying', left: ['Same bottoms first'], right: ['Tops times tops', 'Bottoms times bottoms'] },
    { layout: 'diagram', title: 'Half of two thirds', caption: 'Shade 2 of 3, then half of that.', diagram: { ...DF.blankSlide('diagram').diagram } },
    { layout: 'example', title: 'Worked example', problem: '2/3 × 3/4', steps: ['2 × 3 = 6', '3 × 4 = 12', '6/12 = 1/2'], answer: '1/2' },
    { layout: 'turn', title: 'Your turn', prompt: 'Simplify when you can.', items: ['1/2 × 1/3', '3/5 × 2/3'] },
    { layout: 'words', title: 'Key words', words: [{ word: 'numerator', means: 'the top number' }, { word: 'denominator', means: 'the bottom number' }] },
    { layout: 'summary', title: 'Remember', points: ['Multiply across', 'Simplify at the end'] },
    { layout: 'check', title: 'Exit check', items: ['What is 1/2 × 1/2?'] },
  ],
});

test('the format: a full deck passes, every layout in its own clean shape', async () => {
  const d = DF.cleanDeck(FULL());
  assert.equal(d.title, 'Multiplying fractions');
  assert.deepEqual(d.slides.map(s => s.layout), DF.LAYOUT_IDS);
  assert.equal(d.slides[3].diagram.type, 'fraction', 'the diagram is checked and kept by make-diagram');
  for (const s of d.slides) assert.equal(typeof s.notes, 'string');
  assert.deepEqual(d.slides[2].right, ['Tops times tops', 'Bottoms times bottoms']);
});

test('the format: too long, too many or missing is an error that says where and what, never a cut', async () => {
  const err = (deck, code, slide = null, field = null) => {
    try { DF.cleanDeck(deck); } catch (e) {
      assert.ok(e instanceof DF.DeckError, String(e));
      assert.equal(e.code, code);
      if (slide) assert.equal(e.at.slide, slide);
      if (field) assert.equal(e.at.field, field);
      assert.ok(DF.errorText(e).length > 10, 'English words for the chat');
      return e;
    }
    assert.fail(`expected ${code}`);
  };
  err({ ...FULL(), title: '' }, 'noTitle');
  err({ ...FULL(), title: 'x'.repeat(DF.MAX_TITLE + 1) }, 'titleLong');
  err({ title: 'T', slides: [] }, 'noSlides');
  err({ title: 'T', slides: Array.from({ length: DF.MAX_SLIDES + 1 }, () => ({ layout: 'idea', text: 'x' })) }, 'tooMany');
  const d = FULL();
  d.slides[1].text = 'x'.repeat(221);
  err(d, 'tooLong', 2, 'text');
  const e = FULL();
  e.slides[7].points = ['a', 'b', 'c', 'd', 'e', 'f'];
  err(e, 'manyItems', 8, 'points');
  const f = FULL();
  f.slides[4].steps = ['ok', 'y'.repeat(91)];
  err(f, 'tooLong', 5, 'steps 2');
  const g = FULL();
  g.slides[5].items = [];
  err(g, 'missing', 6, 'items');
  const h = FULL();
  h.slides[0].layout = 'freeform';
  err(h, 'layout', 1, 'layout');
  const i = FULL();
  i.slides[3].diagram = { type: 'nope' };
  const de = err(i, 'diagram', 4, 'diagram');
  assert.match(DF.errorText(de), /type must be one of/);
  // the editor says it in the page's language
  const t = tFor('en');
  assert.equal(problemText(t, new DF.DeckError('tooLong', { slide: 2, field: 'steps 3' }, 90)), 'Slide 2, Steps 3: Too long for the slide: at most 90 characters.');
});

test('work in progress saves: a slide with a problem is kept (within its limits) and listed', async () => {
  const d = FULL();
  d.slides[1].text = 'x'.repeat(300);
  d.slides[5].items = [];
  const { deck, problems } = DF.draftDeck(d);
  assert.equal(deck.slides.length, 9);
  assert.equal(deck.slides[1].text.length, 220, 'kept, cut only to fit the box it is drawn in');
  assert.deepEqual(problems.map(p => [p.code, p.at.slide]), [['tooLong', 2], ['missing', 6]]);
  assert.deepEqual(DF.draftDeck({ title: '', slides: [] }).problems.map(p => p.code), ['noTitle', 'noSlides']);
});

test('the PowerPoint file has one slide per deck slide: the title slide first, then each with its words and notes', async () => {
  const deck = DF.cleanDeck(FULL());
  const step = DF.stepOf(deck);
  assert.equal(step.title, 'Multiplying fractions');
  assert.equal(step.slides.length, 8, 'the leading title slide is the file\'s own title slide');
  assert.ok(step.slides.every(s => s.kind.startsWith('deck-')));
  const PNG = { data: 'image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', w: 16, h: 9 };
  const zip = await JSZip.loadAsync(await deckPptx(step, { course: null, picture: async s => (s.kind === 'deck-diagram' ? PNG : null) }));
  const slides = Object.keys(zip.files).filter(f => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/)));
  assert.equal(slides.length, 9);
  const xml = await Promise.all(slides.map(f => zip.file(f).async('string')));
  for (const [i, s] of deck.slides.entries()) {
    if (s.title) assert.ok(xml[i].includes(s.title.replace(/&/g, '&amp;')), `slide ${i + 1}: its title`);
  }
  assert.ok(xml[4].includes('6/12 = 1/2'), 'a worked example\'s steps are real text');
  assert.ok(xml[6].includes('denominator'), 'key words are real text');
  assert.ok(Object.keys(zip.files).some(f => /^ppt\/media\//.test(f)), 'the diagram is a picture in the file');
  const notes = await Promise.all(Object.keys(zip.files).filter(f => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(f)).map(f => zip.file(f).async('string')));
  assert.ok(notes.some(n => n.includes('Welcome everyone.')), 'speaker notes go in the notes');
});

test('who has decks: school staff; never a student, a kid or the signed-out', async () => {
  assert.equal(await TD.canMake(ana), true);
  assert.equal(await TD.canMake(head), true);
  assert.equal(await TD.canMake(pupil), false);
  assert.equal(await TD.canMake(kid), false);
  assert.equal(await TD.canMake(null), false);
});

test('Make slides: a blank deck\'s editor, the same blank one again until it is used; a prefetch makes nothing', async () => {
  const before = (await qa.get('SELECT COUNT(*) n FROM teacher_decks WHERE owner_id=?', ana.id)).n;
  const pre = await call(ana, '/decks/new', { headers: { 'sec-purpose': 'prefetch' } });
  assert.equal(pre.status, 204);
  assert.equal((await qa.get('SELECT COUNT(*) n FROM teacher_decks WHERE owner_id=?', ana.id)).n, before);
  const a = await call(ana, '/decks/new');
  assert.equal(a.status, 303);
  assert.match(a.location, /^\/decks\/[A-Za-z0-9]+\/edit$/);
  const b = await call(ana, '/decks/new');
  assert.equal(b.location, a.location, 'still blank: the same deck');
  assert.equal((await qa.get('SELECT COUNT(*) n FROM teacher_decks WHERE owner_id=?', ana.id)).n, before + 1);
  for (const u of [pupil, kid]) assert.equal((await call(u, '/decks/new')).status, 404);
  assert.equal((await call(null, '/decks/new')).status, 302, 'signed out: sign in first');
});

test('the editor saves work in progress, lists each problem in words, and draws the slides again', async () => {
  const id = (await call(ana, '/decks/new')).location.split('/')[2];
  const page = await call(ana, `/decks/${id}/edit`);
  assert.equal(page.status, 200);
  assert.match(page.text, /id="deck-data"/);
  assert.match(page.text, /id="deck-pptx" data-api="\/api\/decks\/[A-Za-z0-9]+\/pptx"/);
  const d = FULL();
  d.slides[1].text = 'x'.repeat(250);
  const r = await call(ana, `/api/decks/${id}`, { method: 'POST', body: { deck: d } });
  assert.equal(r.status, 200);
  assert.equal(r.json.thumbs.length, 9);
  assert.match(r.json.thumbs[3], /<svg/, 'the diagram is drawn on the page');
  assert.deepEqual(r.json.problems.map(p => [p.slide, p.field]), [[2, 'text']]);
  assert.match(r.json.problems[0].text, /^Slide 2, The big idea: Too long/);
  assert.equal((await TD.deckOf(ana, id)).title, 'Multiplying fractions');
  // now it has a title: Make slides makes a new one
  assert.notEqual((await call(ana, '/decks/new')).location, `/decks/${id}/edit`);
});

test('a deck is its owner\'s alone: anyone else gets a 404, for every page and action', async () => {
  const d = await TD.createDeck(ana, FULL());
  for (const u of [ben, head, pupil]) {
    assert.equal((await call(u, `/decks/${d.id}`)).status, 404);
    assert.equal((await call(u, `/decks/${d.id}/edit`)).status, 404);
    assert.equal((await call(u, `/api/decks/${d.id}/pptx`)).status, 404);
    assert.equal((await call(u, `/api/decks/${d.id}`, { method: 'POST', body: { deck: FULL() } })).status, 404);
    assert.equal((await call(u, `/api/decks/${d.id}/delete`, { method: 'POST', body: {} })).status, 404);
  }
  assert.equal((await TD.deckOf(ana, d.id)).deck.slides.length, 9, 'untouched');
  assert.equal(await TD.deckOf(ana, '../etc'), null);
});

test('the slideshow: every slide on the page, one shown; in a Hub window with ?in=hr', async () => {
  const d = await TD.createDeck(ana, FULL());
  const r = await call(ana, `/decks/${d.id}`);
  assert.equal(r.status, 200);
  assert.equal((r.text.match(/class="tdp-slide"/g) || []).length, 9);
  assert.equal((r.text.match(/class="tdp-slide"[^>]* hidden/g) || []).length, 8);
  assert.match(r.text, /Slide 1 of 9/);
  assert.ok(String(r.headers.get('content-security-policy')).includes("frame-ancestors 'none'") || r.headers.get('x-frame-options'), 'not framed by default');
  const f = await call(ana, `/decks/${d.id}?in=hr`, { headers: { 'sec-fetch-dest': 'iframe' } });
  assert.equal(f.status, 200);
  assert.equal(f.headers.get('x-frame-options'), null);
  assert.match(String(f.headers.get('content-security-policy')), /frame-ancestors 'self'/);
});

test('Download as PowerPoint: the slides in the file\'s shape, each diagram\'s picture, the theme', async () => {
  const d = await TD.createDeck(ana, FULL());
  const r = await call(ana, `/api/decks/${d.id}/pptx`);
  assert.equal(r.status, 200);
  assert.equal(r.json.file, 'Multiplying fractions.pptx');
  assert.equal(r.json.step.slides.length, 8);
  assert.equal(r.json.step.slides[2].kind, 'deck-diagram');
  assert.ok(r.json.theme && r.json.theme.text, 'the brand\'s theme');
  const pics = r.json.pictures;
  assert.equal(pics.length, 8, 'one place per file slide');
  assert.deepEqual(pics.map((p, i) => (p ? i : -1)).filter(i => i >= 0), [2], 'a picture only for the diagram');
  assert.match(JSON.stringify(pics[2]), /svg/);
});

test('My library lists decks (Slides), with Open, Edit, Duplicate and Delete; the Hub opens them', async () => {
  const d = await TD.createDeck(ana, { ...FULL(), title: 'Library slides' });
  const r = await ML.libraryOf(ana, { type: 'decks' });
  const it = r.items.find(x => x.id === d.id);
  assert.ok(it, 'listed');
  assert.equal(it.kind, 'deck');
  assert.equal(it.subtitle, 'Slides · 9 slides');
  assert.equal(it.openHref, `/decks/${d.id}`);
  assert.equal(it.editHref, `/decks/${d.id}/edit`);
  assert.deepEqual(Object.keys(it.actions), ['duplicate', 'delete']);
  assert.ok((await ML.libraryOf(ana)).filters.some(f => f.key === 'decks'));
  assert.ok(!(await ML.libraryOf(ben)).items.some(x => x.id === d.id), 'never another teacher\'s');
  // Duplicate, then Delete the copy
  const dup = await call(ana, it.actions.duplicate.api, { method: 'POST', body: {} });
  assert.equal(dup.status, 200);
  const copy = await qa.get("SELECT id, title FROM teacher_decks WHERE owner_id=? AND title='Library slides (copy)'", ana.id);
  assert.ok(copy);
  assert.equal((await call(ana, `/api/decks/${copy.id}/delete`, { method: 'POST', body: {} })).status, 200);
  assert.equal(await TD.deckOf(ana, copy.id), null);
  // the Hub: a card that opens the slideshow (in a window where the Hub has them: data-hrdeck)
  const hub = await HLIB.hubLibrary(ana, { id: 'x', school_id: oak.id }, { t: tFor('en') });
  const card = hub.find(x => x.kind === 'deck' && x.ref === d.id);
  assert.ok(card, 'in the Hub\'s My library');
  assert.equal(card.openHref, `/decks/${d.id}`);
  assert.match(card.sub, /slides/, 'found by searching "slides"');
});

test('Teaching tools has a Slides card that makes slides', async () => {
  const r = await call(ana, '/tools');
  assert.equal(r.status, 200);
  assert.match(r.text, /data-tool="slides"[\s\S]*?href="\/decks\/new"/);
});
