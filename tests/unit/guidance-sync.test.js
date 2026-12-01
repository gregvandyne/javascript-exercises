// The Builder and Oomba chat guidance guard (docs/decisions.md "Builder and chat guidance stay in sync"; CLAUDE.md
// "Builder guidance"). A change to how a game, a kit, a tool, a lesson or a chat action behaves must update the Builder
// and chat guidance in the same PR: when a watched file changes this test fails, naming the group, the files and the
// guidance to check, until `npm run guidance:sync` re-records the hashes. It also checks the manifest covers every
// tool and kit, that the guidance it names exists, and what the guidance says today about the help modes.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, globRe, filesOf, fileHash, loadManifest, loadLock, current, drift, message, lockText } from '../../scripts/guidance-sync.js';

const M = loadManifest();

test('no watched game, kit, tool, lesson or chat source changed without its Builder and chat guidance being checked', () => {
  const d = drift(M, loadLock());
  assert.deepEqual(d.map(message), [], `\n${d.map(message).join('\n')}\n`);
});

test('the manifest: every group watches files, names guidance that exists and says in one line what it says', () => {
  const ids = new Set();
  for (const g of M.groups) {
    assert.ok(/^[a-z0-9-]+$/.test(g.id) && !ids.has(g.id), `${g.id}: a unique id`); ids.add(g.id);
    assert.ok(filesOf(g).length > 0, `${g.id} watches files`);
    for (const w of g.watch) if (!w.includes('*')) assert.ok(fs.existsSync(path.join(ROOT, w)), `${g.id}: ${w} exists`);
    assert.ok(g.guidance.length > 0, `${g.id} names its guidance`);
    for (const x of g.guidance) { const f = x.split(' ')[0]; if (!f.includes('*')) assert.ok(fs.existsSync(path.join(ROOT, f)), `${g.id}: guidance ${f} exists`); }
    assert.ok(typeof g.note === 'string' && g.note.length > 20 && g.note.length < 400, `${g.id}: a one-line note`);
    assert.ok(!/\u2014/.test(g.note + g.guidance.join(' ')), `${g.id}: no em dashes`);
  }
});

test('every tool, kit and seed game is watched by a group (a new one is never left out)', () => {
  const all = new Set(M.groups.flatMap(filesOf));
  for (const t of fs.readdirSync(path.join(ROOT, 'tools'))) {
    const src = path.join(ROOT, 'tools', t, 'src');
    if (fs.existsSync(src)) assert.ok([...all].some(f => f.startsWith(`tools/${t}/src/`)), `tools/${t}/src is watched: add a group to server/builder/guidance-sync.json`);
  }
  for (const d of ['canvas/src', 'kit/src', 'figures/src', 'kit2/themes', 'server/builder/templates', 'seed-lessons']) assert.ok([...all].some(f => f.startsWith(`${d}/`)), `${d} is watched`);
  const built = new Set(M.groups.flatMap(g => g.skip || []));
  for (const f of fs.readdirSync(path.join(ROOT, 'seed-games')).filter(f => f.endsWith('.html'))) {
    assert.ok(all.has(`seed-games/${f}`) || built.has(`seed-games/${f}`), `seed-games/${f} is watched (or built from a watched tool)`);
  }
  for (const f of ['server/services/companion.js', 'server/services/companion-tools.js', 'server/builder/lesson.js', 'server/services/manipulatives.js']) assert.ok(all.has(f), `${f} is watched`);
});

test('the hashes are deterministic: CRLF hashes as LF, the same files give the same lock, build outputs are never read', () => {
  const tmp = path.join(ROOT, 'tests/unit/.guidance-sync-tmp');
  fs.mkdirSync(path.join(tmp, 'node_modules'), { recursive: true });
  try {
    fs.writeFileSync(path.join(tmp, 'a.js'), 'one\ntwo\n'); fs.writeFileSync(path.join(tmp, 'b.js'), 'one\r\ntwo\r\n');
    fs.writeFileSync(path.join(tmp, 'node_modules', 'x.js'), 'x'); fs.writeFileSync(path.join(tmp, 'a.js.map'), '{}');
    const rel = 'tests/unit/.guidance-sync-tmp';
    assert.equal(fileHash(`${rel}/a.js`), fileHash(`${rel}/b.js`));
    assert.deepEqual(filesOf({ watch: [`${rel}/**`] }), [`${rel}/a.js`, `${rel}/b.js`]);
    assert.deepEqual(filesOf({ watch: [`${rel}/*.js`], skip: [`${rel}/b.js`] }), [`${rel}/a.js`]);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  assert.equal(lockText(current(M)), lockText(current(M)));
  assert.ok(globRe('tools/*/src/**').test('tools/box-by-box/src/pages/Player.svelte'));
  assert.ok(!globRe('seed-games/*.html').test('seed-games/typing-zoo-langs/en.html'));
  assert.ok(globRe('server/services/companion*.js').test('server/services/companion-tools.js'));
});

test('the message names the group, the files, the guidance to check and the command', () => {
  const g = M.groups.find(x => x.id === 'canvas-kit');
  const m = message({ group: g, changed: ['canvas/src/ui.js'], added: [], removed: [] });
  assert.match(m, /^canvas-kit: canvas\/src\/ui\.js changed: check the builder guidance in docs\/canvas-api\.md/);
  assert.match(m, /then run `npm run guidance:sync`$/);
  const lock = { groups: { ...loadLock().groups, 'canvas-kit': { ...loadLock().groups['canvas-kit'], 'canvas/src/ui.js': '0' } } };
  assert.deepEqual(drift(M, lock).map(d => [d.group.id, d.changed]), [['canvas-kit', ['canvas/src/ui.js']]]);
});

// ---------------------------------------------------------------- what the guidance says today (Oomba Canvas 1.7.0)
test('the guidance says how Guided and On my own behave now, and never to hand-build step checking', async () => {
  const { CANVAS_RULES } = await import('../../server/builder/prompt.js');
  const { planNote, normalisePlan } = await import('../../server/builder/plan.js');
  assert.match(CANVAS_RULES, /Guided: the Steps panel open; a right step box or answer digit moves on by itself and a right answer finishes the problem, with no Check or Enter; a wrong one is only marked Not yet and never counts as wrong/);
  assert.match(CANVAS_RULES, /only Check \(or Enter\) judges, never typing/);
  assert.match(CANVAS_RULES, /A problem counts once/);
  assert.match(CANVAS_RULES, /1 then 6 there makes 16/);
  assert.match(CANVAS_RULES, /Never write code that checks steps, moves on, counts tries or asks for Check after each step/);
  const note = planNote(normalisePlan({ kind: 'activity', topic: { id: 'addColumns' }, help: ['guided', 'own'], played: 'devices', grade: '3' }));
  assert.match(note, /GUIDED \(the Steps panel open; each right step or digit moves on by itself/);
  assert.match(note, /ON MY OWN \(the Steps panel closed until they open it; only Check judges, and a problem counts once\)/);
  const chat = fs.readFileSync(path.join(ROOT, 'server/services/companion.js'), 'utf8');
  assert.match(chat, /Help modes, the same in Arithmetic Lab and the Builder\\'s Oomba Canvas activities \(a Classroom lesson on each student\\'s device, or a Classroom activity on the board\): Guided judges each step or digit as it is typed/);
  const edits = fs.readFileSync(path.join(ROOT, 'server/services/companion-actions/edits.js'), 'utf8');
  assert.match(edits, /guided \(Guided: a right digit moves on by itself, a wrong one is only marked and never counts\)/);
  for (const t of [CANVAS_RULES, chat.match(/'Help modes, the same[^\n]*/)[0]]) assert.ok(!/\u2014/.test(t), 'no em dashes');
});
