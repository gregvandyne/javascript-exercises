// Arithmetic Lab (slug arithmetic-lab, once box-by-box; seed-games/arithmetic-lab.html, built from tools/box-by-box): long division and multiplication worked box by
// box. Its activities are shared as question sets (services/game-sets.js): one activity per set, only numbers and
// fixed settings (no title or other free text leaves the teacher's save). This file: the set cleaner, what the Assign
// page and the lesson call an activity, and saving one through the route and opening it in the frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reset, call, publish, official, kid, teacher, games, cls, mia } from './_live.js';
import * as L from '../../server/services/lessons.js';
import * as P from '../../server/services/progress.js';
import * as gameSets from '../../server/services/game-sets.js';
import { parseParams } from '../../server/services/play-params.js';

const DIV = { k: 'divide', p: [[92, 4], [612, 6], [1000, 3]], l: 'guided' };
const MUL = { k: 'multiply', p: [[24, 13], [4096, 908]], l: 'countUp' };

test('box-by-box sets: one activity of problems the game can work, a known level, flags only for a custom mix', () => {
  const clean = gameSets.SET_GAMES.get('arithmetic-lab');
  assert.deepEqual(clean([DIV]), [DIV]);
  assert.deepEqual(clean([MUL]), [MUL]);
  assert.deepEqual(clean([{ ...DIV, p: [['92', '4']] }]), [{ ...DIV, p: [[92, 4]] }], 'numbers written as text are read');
  assert.deepEqual(clean([{ ...DIV, l: 'custom', c: '0100001' }]), [{ ...DIV, l: 'custom', c: '0100001' }]);
  const plan = { count: 16, dividends: [100, 999], divisors: [2, 9], remainders: false };
  assert.deepEqual(clean([{ k: 'divide', p: [], l: 'guided', d: 1, g: plan }]), [{ k: 'divide', p: [], l: 'guided', d: 1, g: plan }], 'a fresh set per student');
  const bad = [
    [], [DIV, MUL], 'x', [null],
    [{ ...DIV, k: 'add' }], [{ ...DIV, l: 'expert' }], [{ ...DIV, p: [] }], [{ ...DIV, p: Array(101).fill([92, 4]) }],
    [{ ...DIV, p: [[92, 1]] }], [{ ...DIV, p: [[3, 4]] }], [{ ...DIV, p: [[1234567, 4]] }], [{ ...DIV, p: [[92.5, 4]] }],
    [{ ...MUL, p: [[24, 1]] }], [{ ...MUL, p: [[24, 130]] }], [{ ...MUL, p: [[24]] }],
    [{ ...DIV, l: 'custom' }], [{ ...DIV, l: 'custom', c: '01' }],
    [{ k: 'divide', p: [], l: 'guided', d: 1 }], [{ k: 'divide', p: [], l: 'guided', d: 1, g: { ...plan, count: 0 } }],
    [{ k: 'multiply', p: [], l: 'guided', d: 1, g: { count: 12, tops: [10, 99], bottoms: [1, 99] } }],
  ];
  for (const b of bad) assert.equal(clean(b), null, JSON.stringify(b).slice(0, 80));
  // Nothing else rides along: no title, no other keys.
  assert.deepEqual(clean([{ ...DIV, n: 'Ms Smith’s class', note: 'hi' }]), [DIV]);
});

test('box-by-box sets: the method is one of the kind’s own (never free text); a set without one is the standard algorithm', () => {
  const clean = gameSets.SET_GAMES.get('arithmetic-lab');
  assert.deepEqual(gameSets.BB_METHODS, { divide: ['standard', 'ladder', 'area'], multiply: ['standard', 'area', 'partial'], add: ['standard'], subtract: ['standard'] });
  for (const m of ['ladder', 'area']) assert.deepEqual(clean([{ ...DIV, m }]), [{ ...DIV, m }]);
  for (const m of ['area', 'partial']) assert.deepEqual(clean([{ ...MUL, m }]), [{ ...MUL, m }]);
  assert.deepEqual(clean([{ ...DIV, m: 'standard' }]), [DIV], 'the standard algorithm is kept as a set without a method, as before');
  assert.deepEqual(clean([DIV]), [DIV], 'an old set, unchanged');
  const plan = { count: 16, dividends: [100, 999], divisors: [2, 9], remainders: true };
  assert.deepEqual(clean([{ k: 'divide', p: [], l: 'countUp', d: 1, g: plan, m: 'ladder' }]), [{ k: 'divide', p: [], l: 'countUp', d: 1, g: plan, m: 'ladder' }]);
  for (const bad of [{ ...DIV, m: 'partial' }, { ...MUL, m: 'ladder' }, { ...DIV, m: 'Ladder' }, { ...DIV, m: 'ladder method' }, { ...DIV, m: '' }, { ...DIV, m: 1 }, { ...DIV, m: ['ladder'] }, { ...DIV, m: { x: 1 } }])
    assert.equal(clean([bad]), null, JSON.stringify(bad.m));
});

test('box-by-box: a teacher saves an activity, its link opens it, the Assign page and the lesson name it', async () => {
  reset();
  const g = await publish(official, '<!doctype html><title>t</title><p>bb</p>', { source: 'seed', slug: 'arithmetic-lab', title: 'Arithmetic Lab' });
  const r = await call(`/api/games/${g.id}/sets`, { method: 'POST', body: { items: [DIV] }, user: teacher });
  assert.equal(r.status, 200, r.text);
  assert.match(r.json.id, gameSets.SET_ID);
  assert.equal((await call(`/api/games/${g.id}/sets`, { method: 'POST', body: { items: [{ ...DIV, p: [[3, 4]] }] }, user: teacher })).status, 400);
  assert.equal((await call(`/api/games/${g.id}/sets`, { method: 'POST', body: { items: [{ a: 'solve', p: '2x=4' }] }, user: teacher })).status, 400, "another game's shape");
  const page = await call(`/play/arithmetic-lab?chapter=${r.json.id}&lock=1`, { user: kid });
  const fr = await call(/data-src="(\/frame\/[^"]+?)"/.exec(page.text)[1].replace(/&amp;/g, '&'), { user: kid });
  const init = JSON.parse(/window\.__BRB_INIT__=(\{.*?\});<\/script>/.exec(fr.text)[1]);
  assert.deepEqual(init.set, { id: r.json.id, items: [DIV], mine: false });
  assert.deepEqual(await gameSets.describe(g.id, parseParams(`chapter=${r.json.id}&lock=1`), 'arithmetic-lab'), { kind: 'one', label: 'Long division, 3 problems, Guided' });
  const per = await gameSets.save(g.id, teacher.id, [{ k: 'multiply', p: [[24, 13], [57, 16]], l: 'onMyOwn', d: 1, g: { count: 12, tops: [10, 99], bottoms: [10, 99] } }], null, 'arithmetic-lab');
  assert.equal((await gameSets.describe(g.id, { chapter: per.id }, 'arithmetic-lab')).label, 'Multiplication, 2 problems (different for each student), On my own');
  assert.equal(await gameSets.describe(g.id, { mode: 'solve', chapter: '2xp3q7' }, 'arithmetic-lab'), null, 'only its own sets');
  const pg = await call(`/teach/assign?game=arithmetic-lab&opts=${encodeURIComponent(`chapter=${r.json.id}&lock=1`)}`, { user: teacher });
  assert.match(pg.text, /Students open: Long division, 3 problems, Guided/);
  // nothing made yet: the Assign button goes straight into the game to make one (then Save and assign comes back here)
  assert.match((await call('/teach/assign?game=arithmetic-lab', { user: teacher })).text, /Redirecting to \/play\/arithmetic-lab\?mode=assign/);
  assert.match((await call(`/teach/assign?id=${g.id}`, { user: teacher })).text, /Redirecting to \/play\/arithmetic-lab\?mode=assign/);
});

test('arithmetic lab: a named activity is assigned under its own name, the label under it; step fixes read as words', async () => {
  reset();
  const g = (await games.getGameBySlug('arithmetic-lab')) || (await publish(official, '<!doctype html><title>t</title><p>bb</p>', { source: 'seed', slug: 'arithmetic-lab', title: 'Arithmetic Lab' }));
  const named = await gameSets.save(g.id, teacher.id, [DIV], null, 'arithmetic-lab', { title: '4b math - Long division test' });
  assert.deepEqual(await gameSets.describe(g.id, { chapter: named.id }, 'arithmetic-lab'), { kind: 'one', label: 'Long division, 3 problems, Guided', title: '4b math - Long division test' });
  const opts = `chapter=${named.id}&lock=1`;
  const pg = await call(`/teach/assign?id=${g.id}&opts=${encodeURIComponent(opts)}`, { user: teacher });
  assert.match(pg.text, /Students open: 4b math - Long division test/);
  assert.match(pg.text, /class="small muted assign-sub" dir="auto">Long division, 3 problems, Guided</);
  const r = await call('/api/teach/assign-game', { method: 'POST', body: { gameId: g.id, classId: cls.id, opts }, user: teacher });
  assert.equal(r.status, 200, r.text);
  const cl = (await L.classLessons(cls.id)).find((x) => x.first_game === g.id || x.title === '4b math - Long division test');
  assert.equal(cl.title, '4b math - Long division test', 'the lesson is the teacher\'s own name');
  assert.equal(cl.summary, 'Long division, 3 problems, Guided', 'with the label under it');
  const cp = await call(`/class/${cls.id}`, { user: teacher });
  assert.match(cp.text, /4b math - Long division test<\/b><span class="small muted cl-sub" dir="auto">Long division, 3 problems, Guided<\/span>/);
  const pp = await call(`/class/${cls.id}/progress/${cl.id}`, { user: teacher });
  assert.match(pp.text, /<h2 dir="auto">4b math - Long division test<\/h2><p class="lp-sub muted" dir="auto">Long division, 3 problems, Guided<\/p>/);
  // a student's run: the end (won, with the score), then the score with its label, as the play page sends them; the
  // progress page shows the score and "2 step fixes", never the bare 'won'
  const step = (await L.steps(cl.lesson_id))[0];
  assert.equal((await call(`/api/progress/${cl.id}/${step.id}/game`, { method: 'POST', body: { event: 'end', score: 3, won: true }, user: mia })).status, 200);
  assert.equal((await call(`/api/progress/${cl.id}/${step.id}/game`, { method: 'POST', body: { event: 'score', score: 3, label: 'fixes:2' }, user: mia })).status, 200);
  const pp2 = await call(`/class/${cls.id}/progress/${cl.id}`, { user: teacher });
  assert.match(pp2.text, /<span class="st-score" dir="ltr">3<\/span><span class="st-fixes small muted" dir="auto">2 step fixes<\/span>/);
  // the game's step fixes (BRB.gameOver label fixes:N) read as words, in the reader's language
  const t = (k, v) => (k === 'progress.lesson.stepFixes' ? `${v.count} step fix${v.count === 1 ? '' : 'es'}` : k);
  assert.equal(P.scoreLabel(t, 'fixes:2'), '2 step fixes');
  assert.equal(P.scoreLabel(t, 'fixes:1'), '1 step fix');
  assert.equal(P.scoreLabel(t, 'won'), 'won', 'any other label as it is');
});

// ---------------------------------------------------------------- the game file
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanVersion } from '../../server/services/scanner.js';
import { sanitizeGameHtml } from '../../server/services/sanitize.js';
import { kitTag } from '../../server/services/kit.js';
import { SEED_GAMES } from '../../scripts/seed.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const html = fs.readFileSync(path.join(ROOT, 'seed-games/arithmetic-lab.html'), 'utf8');
const meta = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed-games/arithmetic-lab.json'), 'utf8'));

test('box-by-box: a registered Play game that passes the safety scan, with the pinned Oomba Kit tag and no outside address', () => {
  assert.ok(SEED_GAMES.includes('arithmetic-lab'));
  assert.equal(meta.slug, 'arithmetic-lab'); assert.equal(meta.shelf, 'play'); assert.equal(meta.title, 'Arithmetic Lab');
  for (const l of ['en-GB', 'pt', 'fr', 'es', 'de', 'he', 'ja', 'ar', 'ru', 'it', 'zh-Hant', 'nl']) { assert.ok(meta.l10n[l]?.description.length > 80, l); assert.ok(meta.l10n[l].title, `${l}: its title`); }
  assert.equal(meta.l10n['en-GB'].title, meta.title);
  assert.ok(fs.existsSync(path.join(ROOT, 'public/covers/arithmetic-lab.jpg')), 'its cover');
  const r = scanVersion(sanitizeGameHtml(html).html);
  assert.equal(r.status, 'pass', JSON.stringify(r.issues));
  assert.ok(html.includes(kitTag()));
  const urls = (html.match(/(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s"'`)<>]*/gi) || []).filter(u => !/^http:\/\/www\.w3\.org\//.test(u));
  assert.deepEqual(urls, []);
  assert.doesNotMatch(html, /mailto:|googletagmanager|\bgtag\(|posthog|beacon/i);
});

test('box-by-box: nothing in the game, its sources, its metadata or its docs points back to the app it was rebuilt from', () => {
  // The words are kept out of this file too: spelled by character code.
  const w = codes => String.fromCharCode(...codes);
  const KEPT = [w([100, 105, 103, 105, 116]) + '\\s*-?\\s*' + w([100, 114, 105, 108, 108, 115]), w([116, 101, 97, 99, 104, 101, 114, 46, 100, 101, 118]),
    w([116, 101, 97, 99, 104, 101, 114, 100, 111, 116, 100, 101, 118]), w([109, 100, 112, 114, 97, 99, 116, 105, 99, 101]), w([109, 97, 116, 104, 102, 114, 111, 103]),
    w([109, 117, 108, 116, 105, 112, 108, 105, 99, 97, 116, 105, 111, 110, 45, 100, 105, 118, 105, 115, 105, 111, 110, 45, 112, 114, 97, 99, 116, 105, 99, 101])];
  const re = new RegExp(KEPT.join('|'), 'i');
  const files = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.name === 'node_modules' || e.name === 'dist' ? [] : e.isDirectory() ? files(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of [path.join(ROOT, 'seed-games/arithmetic-lab.html'), path.join(ROOT, 'seed-games/arithmetic-lab.json'), path.join(ROOT, 'scripts/covers/arithmetic-lab.recipe.js'),
    path.join(ROOT, 'tests/unit/box-by-box.test.js'), path.join(ROOT, 'server/services/game-sets.js'), path.join(ROOT, 'docs/sdk.md'),
    ...files(path.join(ROOT, 'tools/box-by-box'))]) {
    assert.doesNotMatch(fs.readFileSync(f, 'utf8'), re, path.relative(ROOT, f));
  }
  // The decision log: the game's own entry, headed by its first name, Box by Box (other entries credit other games' sources, as their licenses ask).
  const log = fs.readFileSync(path.join(ROOT, 'docs/decisions.md'), 'utf8');
  const entry = log.slice(log.indexOf('## Box by Box'));
  assert.ok(entry.length > 200);
  assert.doesNotMatch(entry.slice(0, entry.indexOf('\n## ', 5) > 0 ? entry.indexOf('\n## ', 5) : undefined), re, 'docs/decisions.md: the Box by Box entry');
});

test('box-by-box: a student types a saved activity’s class code and gets it to play', async () => {
  reset();
  const g = (await games.getGameBySlug('arithmetic-lab')) || (await publish(official, '<!doctype html><title>t</title><p>bb</p>', { source: 'seed', slug: 'arithmetic-lab', title: 'Arithmetic Lab' }));
  const r = await call(`/api/games/${g.id}/sets`, { method: 'POST', body: { items: [MUL] }, user: teacher });
  const code = r.json.id.slice(2).toUpperCase();
  const got = await call(`/api/games/${g.id}/sets/${code.slice(0, 5)}%20${code.slice(5)}`, { user: kid });
  assert.equal(got.status, 200); assert.deepEqual(got.json, { id: r.json.id, items: [MUL] });
});

test('box-by-box: the activity’s label names its method (Ladder, Area model, Partial products), and not the standard one', async () => {
  reset();
  const g = (await games.getGameBySlug('arithmetic-lab')) || (await publish(official, '<!doctype html><title>t</title><p>bb</p>', { source: 'seed', slug: 'arithmetic-lab', title: 'Arithmetic Lab' }));
  const label = async items => (await gameSets.describe(g.id, { chapter: (await gameSets.save(g.id, teacher.id, items, null, 'arithmetic-lab')).id }, 'arithmetic-lab')).label;
  assert.equal(await label([{ ...DIV, m: 'ladder' }]), 'Long division, 3 problems, Ladder, Guided');
  assert.equal(await label([{ ...DIV, m: 'area', l: 'onMyOwn' }]), 'Long division, 3 problems, Area model, On my own');
  assert.equal(await label([{ ...MUL, m: 'partial' }]), 'Multiplication, 2 problems, Partial products, Count up');
  assert.equal(await label([{ ...MUL, m: 'area', l: 'watch' }]), 'Multiplication, 2 problems, Area model, Watch');
  assert.equal(await label([DIV]), 'Long division, 3 problems, Guided', 'an old set: as before');
  assert.equal(await label([{ ...DIV, m: 'standard' }]), 'Long division, 3 problems, Guided');
});

test('box-by-box sets: remainders as a fraction or a decimal ride in r (division only, one of two words); old sets stay exactly as they were', () => {
  const clean = gameSets.SET_GAMES.get('arithmetic-lab');
  assert.deepEqual(gameSets.BB_FORMS, ['fraction', 'decimal']);
  for (const r of ['fraction', 'decimal']) assert.deepEqual(clean([{ ...DIV, r }]), [{ ...DIV, r }]);
  const plan = { count: 16, dividends: [100, 999], divisors: [2, 9], remainders: true };
  assert.deepEqual(clean([{ k: 'divide', p: [], l: 'guided', d: 1, g: plan, r: 'fraction' }]), [{ k: 'divide', p: [], l: 'guided', d: 1, g: plan, r: 'fraction' }]);
  for (const bad of [{ ...DIV, r: 'R' }, { ...DIV, r: 'Fraction' }, { ...DIV, r: '2/3' }, { ...DIV, r: 1 }, { ...DIV, r: ['fraction'] }, { ...MUL, r: 'fraction' }])
    assert.equal(clean([bad]), null, JSON.stringify(bad.r));
  // byte for byte: a set saved before is cleaned to the very same JSON
  for (const old of [DIV, MUL, { ...DIV, m: 'ladder' }, { k: 'divide', p: [], l: 'guided', d: 1, g: { ...plan, remainders: false } }])
    assert.equal(JSON.stringify(clean([JSON.parse(JSON.stringify(old))])), JSON.stringify([old]));
});

test('box-by-box: the label says how remainders are written when they are a fraction or a decimal', async () => {
  reset();
  const g = (await games.getGameBySlug('arithmetic-lab')) || (await publish(official, '<!doctype html><title>t</title><p>bb</p>', { source: 'seed', slug: 'arithmetic-lab', title: 'Arithmetic Lab' }));
  const label = async items => (await gameSets.describe(g.id, { chapter: (await gameSets.save(g.id, teacher.id, items, null, 'arithmetic-lab')).id }, 'arithmetic-lab')).label;
  assert.equal(await label([{ ...DIV, r: 'fraction' }]), 'Long division, 3 problems, remainders as fractions, Guided');
  assert.equal(await label([{ ...DIV, r: 'decimal', l: 'onMyOwn' }]), 'Long division, 3 problems, answers as decimals, On my own');
  assert.equal(await label([{ ...DIV, r: 'fraction', m: 'ladder' }]), 'Long division, 3 problems, remainders as fractions, Ladder, Guided');
});

test('box-by-box sets: decimals only with dec: 1 (at most 2 places each); the label says decimals', async () => {
  const clean = gameSets.SET_GAMES.get('arithmetic-lab');
  const DEC = { k: 'divide', p: [[7.5, 3], [4.5, 0.3], [12, 5]], l: 'guided', dec: 1 };
  const MDEC = { k: 'multiply', p: [[2.4, 1.3], [0.6, 4]], l: 'onMyOwn', dec: 1 };
  assert.deepEqual(clean([DEC]), [DEC]);
  assert.deepEqual(clean([MDEC]), [MDEC]);
  assert.deepEqual(clean([{ ...DIV, dec: 1 }]), [{ ...DIV, dec: 1 }], 'whole problems in a decimals activity');
  for (const bad of [{ ...DEC, dec: undefined }, { ...DEC, dec: 2 }, { ...DEC, dec: true }, { ...DEC, dec: 'yes' }, { ...DEC, p: [[7.555, 3]] }, { ...DEC, p: [[7.5, 0.1]] }, { ...DEC, p: [[-7.5, 3]] }, { ...MDEC, p: [[2.4, 13.5]] }])
    assert.equal(clean([JSON.parse(JSON.stringify(bad))]), null, JSON.stringify(bad));
  reset();
  const g = (await games.getGameBySlug('arithmetic-lab')) || (await publish(official, '<!doctype html><title>t</title><p>bb</p>', { source: 'seed', slug: 'arithmetic-lab', title: 'Arithmetic Lab' }));
  const label = async items => (await gameSets.describe(g.id, { chapter: (await gameSets.save(g.id, teacher.id, items, null, 'arithmetic-lab')).id }, 'arithmetic-lab')).label;
  assert.equal(await label([DEC]), 'Long division, 3 problems, decimals, Guided');
  assert.equal(await label([MDEC]), 'Multiplication, 2 problems, decimals, On my own');
});

test('box-by-box sets: addition and subtraction (2 to 4 digits, the bigger on top), their plans, and their labels', async () => {
  const clean = gameSets.SET_GAMES.get('arithmetic-lab');
  const ADD = { k: 'add', p: [[475, 368], [9999, 9999]], l: 'guided' };
  const SUB = { k: 'subtract', p: [[400, 167], [5003, 2468]], l: 'onMyOwn' };
  assert.deepEqual(clean([ADD]), [ADD]);
  assert.deepEqual(clean([SUB]), [SUB]);
  assert.deepEqual(clean([{ ...SUB, p: [[5.2, 1.75], [40, 16.3]], dec: 1 }]), [{ ...SUB, p: [[5.2, 1.75], [40, 16.3]], dec: 1 }]);
  const plan = { count: 12, tops: [100, 999], bottoms: [10, 999] };
  assert.deepEqual(clean([{ k: 'add', p: [], l: 'countUp', d: 1, g: plan }]), [{ k: 'add', p: [], l: 'countUp', d: 1, g: plan }]);
  for (const bad of [{ ...SUB, p: [[167, 400]] }, { ...SUB, p: [[400, 400]] }, { ...ADD, p: [[5, 30]] }, { ...ADD, p: [[10000, 30]] }, { ...ADD, p: [[3.5, 27]] }, { ...ADD, m: 'area' }, { ...ADD, r: 'fraction' }, { k: 'add', p: [], l: 'guided', d: 1, g: { ...plan, bottoms: [1, 99] } }])
    assert.equal(clean([bad]), null, JSON.stringify(bad));
  assert.deepEqual(clean([{ ...ADD, m: 'standard' }]), [ADD]);
  reset();
  const g = (await games.getGameBySlug('arithmetic-lab')) || (await publish(official, '<!doctype html><title>t</title><p>bb</p>', { source: 'seed', slug: 'arithmetic-lab', title: 'Arithmetic Lab' }));
  const label = async items => (await gameSets.describe(g.id, { chapter: (await gameSets.save(g.id, teacher.id, items, null, 'arithmetic-lab')).id }, 'arithmetic-lab')).label;
  assert.equal(await label([ADD]), 'Addition, 2 problems, Guided');
  assert.equal(await label([{ ...SUB, p: [[5.2, 1.75]], dec: 1 }]), 'Subtraction, 1 problem, decimals, On my own');
  assert.equal(await label([{ k: 'subtract', p: [], l: 'watch', d: 1, g: plan }]), 'Subtraction, 12 problems (different for each student), Watch');
});
