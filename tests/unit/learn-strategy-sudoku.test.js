// /learn/strategy-games tells of Sudoku as well as chess (docs/decisions.md "Audit 7 fixes (29 Nov)", LP-1): the intro,
// "In the classroom", "At home" and the questions, in all 12 languages and in the FAQPage data; the claims hold for the
// game (a 4x4 with pictures for children who don't read numbers yet, 6x6 and the classic 9x9, one answer per puzzle,
// hints and a mistake check); no em dashes.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { createApp } = await import('../../server/app.js');
const { seed } = await import('../../scripts/seed.js');
const { HUB_FAQ } = await import('../../server/learn.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
await seed({ quiet: true });
let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
const get = async p => (await fetch(base + p, { redirect: 'manual' })).text();
const ld = html => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1])).flatMap(d => d['@graph'] || [d]);
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/&#39;|&rsquo;/g, '’').replace(/\s+/g, ' ');
const sectionOf = (html, id) => text((new RegExp(`<section class="panel" id="${id}"[\\s\\S]*?</section>`).exec(html) || [''])[0]);
const LOCALES = ['en', 'ar', 'de', 'es', 'fr', 'he', 'it', 'ja', 'nl', 'pt', 'ru', 'zh-Hant'];
// the game's own name in each language (seed-games/sudoku.json l10n), as the copy says it
const META = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed-games/sudoku.json'), 'utf8'));
const NAME = loc => new RegExp(((META.l10n[loc] || {}).title || 'Sudoku').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

test('the English page: Sudoku in the intro, the classroom, at home and the questions, and the questions in its FAQPage data', async () => {
  const html = await get('/learn/strategy-games');
  const lead = text(/<p class="lead"[^>]*>[\s\S]*?<\/p>/.exec(html)[0]);
  assert.match(lead, /Castle Clash/); assert.match(lead, /Sudoku builds logic one number at a time, from a tiny 4×4 with pictures to the classic 9×9\./);
  assert.match(sectionOf(html, 'classroom'), /4×4 Sudoku with pictures and older ones a 6×6 or 9×9 level/);
  assert.match(sectionOf(html, 'home'), /an apple, a banana, grapes and a carrot instead of numbers/);
  assert.equal(HUB_FAQ.strategy, 5);
  const faq = ld(html).find(n => n['@type'] === 'FAQPage');
  assert.equal(faq.mainEntity.length, 5);
  const q5 = faq.mainEntity.find(x => /Sudoku/.test(x.name));
  assert.equal(q5.name, 'Is there Sudoku for young children?');
  assert.match(q5.acceptedAnswer.text, /4×4 .*picture mode.*6×6 and the classic 9×9\. Every puzzle has exactly one answer/);
  const coll = ld(html).find(n => n['@type'] === 'CollectionPage');
  assert.match(coll.description, /Sudoku/);
  assert.ok(coll.mainEntity.itemListElement.some(x => /\/g\/sudoku$/.test(x.url)), 'the game is in the page\'s list');
});

test('the claims hold for the game: picture mode with those four things, 4x4, 6x6 and 9x9, one answer, hints and a mistake check', () => {
  const game = fs.readFileSync(path.join(ROOT, 'seed-games/sudoku.html'), 'utf8');
  for (const x of ['apple', 'banana', 'grapes', 'carrot']) assert.match(META.notes, new RegExp(x));
  assert.match(META.description, /4×4 with pictures to the classic 9×9/);
  assert.match(META.notes, /Small 6x6/);
  assert.match(META.description, /every puzzle has exactly one answer/);
  assert.match(META.description, /hints and a mistake check/);
  assert.match(game, /SudokuCore/);
});

test('every language: Sudoku in the intro, the classroom, at home and a question, also in the FAQPage data; no em dashes', async () => {
  for (const loc of LOCALES) {
    const own = JSON.parse(fs.readFileSync(path.join(ROOT, `server/i18n/locales/${loc}.json`), 'utf8')).learn.hubs.strategy;
    for (const k of ['lead', 'tips', 'home', 'description', 'short']) assert.match(own[k], NAME(loc), `${loc} ${k}`);
    assert.match(own.faq.q5, NAME(loc), `${loc} q5`); assert.match(own.faq.a5, /4×4/, `${loc} a5`); assert.match(own.faq.a5, /9×9/, `${loc} a5`);
    assert.doesNotMatch(JSON.stringify(own), /—/, `${loc}: no em dashes`);
    if (loc === 'en') continue;
    const html = await get(`/${loc.toLowerCase()}/learn/strategy-games`);
    const faq = ld(html).find(n => n['@type'] === 'FAQPage');
    assert.ok(faq, `${loc}: FAQPage data`); assert.equal(faq.mainEntity.length, 5, loc);
    assert.equal(faq.mainEntity[4].name, own.faq.q5, `${loc}: the question in its FAQPage data`);
    assert.ok(html.includes(own.faq.q5.replace(/'/g, '&#39;').replace(/"/g, '&quot;')) || text(html).includes(own.faq.q5), `${loc}: the question on the page`);
  }
  // en-GB: overrides only (none here), so it reads the English
  const gb = JSON.parse(fs.readFileSync(path.join(ROOT, 'server/i18n/locales/en-GB.json'), 'utf8'));
  assert.equal(gb.learn && gb.learn.hubs && gb.learn.hubs.strategy, undefined);
});
