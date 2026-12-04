// The Oomba chat knows the app as it is (docs/decisions.md "Chat knowledge audit (1 Dec 2026)"). What the chat knows
// comes from its system prompt, explainOomba (EXPLAIN), the tools' descriptions and the how-tos (companion-help.js).
// This keeps them honest, checked against the code rather than the docs:
//   - routes: every page a how-to links to, and every address the guidance names in its words (/hr, /join, /home...),
//     is a GET route the server really declares (server/routes/*.js), read from the source;
//   - labels: every UI name the guidance writes in plain words where it names a button, tab, drawer, card or widget
//     ("tap Set a class goal", "the Students tab", "the Assigned drawer") is a real label in en.json, as teachers see it
//     (their words: teacherT); the how-tos' {b:key} labels are checked by companion-help.test.js;
//   - names that are gone stay gone: the lesson library, "My boards" as where a chat board is saved, Oomba Live as the
//     way to host, the old scoreboard name, Join a game, a header clock on the Class screen.
// The audit found "the Points for each student scoreboard" (no such label: the Scoreboard's "Points for: Each student")
// and "saved in their My boards" / "their lesson library": the label and stale-name checks fail on those.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const { config } = await import('../../server/config.js');
config.anthropicKey = '';
const { createUser, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const CO = await import('../../server/services/companion.js');
const C = await import('../../server/services/oomba-chat.js');
const H = await import('../../server/services/companion-help.js');
const RL = await import('../../server/services/ratelimit.js');
const { tFor, teacherT } = await import('../../server/i18n/index.js');

const ROOT = path.resolve(import.meta.dirname, '../..');
test.after(() => { CO.hooks.create = null; });
test.beforeEach(() => RL._reset());

const boss = await createUser({ username: 'KnowBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Know Oak' })).school;
const tu = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Knower', role: 'admin' })).user.id);
config.manipulativesUsers = [...config.manipulativesUsers, tu.username.toLowerCase()];
const cls = (await S.createClass(boss, oak.id, { name: '4K', grade: '4', teacherId: tu.id })).class;

/** Everything the chat is told, as text: the system prompt (from a stand-in AI), explainOomba, every tool's description
 *  and every how-to's steps (their {b:key} labels as teachers see them). */
async function guidance() {
  let sys = '', tools = [];
  CO.hooks.create = async p => {
    sys ||= Array.isArray(p.system) ? p.system.map(x => x.text || '').join('\n') : String(p.system || '');
    tools = p.tools || tools;
    return { model: p.model, usage: {}, stop_reason: 'end_turn', content: [{ type: 'text', text: 'Okay.' }] };
  };
  assert.ok((await CO.send(tu, { text: 'How does the Hub work?', page: { type: 'class', classId: cls.id }, lang: 'en' })).ok);
  await C.allSettled();
  await CO.reset(tu);
  const t = teacherT(tFor('en'));
  const steps = Object.values(H.HELP).flatMap(h => [h.title, ...h.steps.map(s => s.text.replace(/\{b:([A-Za-z0-9_.-]+)\}/g, (m, k) => t(k)))]);
  const desc = JSON.stringify(tools.map(x => [x.description, x.input_schema]));
  return { sys, explain: await CO.explainFor(tu), tools: desc, help: steps.join('\n') };
}

// ---------------------------------------------------------------- routes, read from the source
const ROUTES = (() => {
  const files = ['server/app.js', ...fs.readdirSync(path.join(ROOT, 'server/routes')).filter(f => f.endsWith('.js')).map(f => `server/routes/${f}`)];
  const out = [];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of src.matchAll(/\b(?:router|app)\.(?:get|all)\(\s*(['"`])(\/[^'"`]*)\1/g)) out.push(m[2]);
    // an array of paths: router.get(['/a', '/b'], ...)
    for (const m of src.matchAll(/\b(?:router|app)\.(?:get|all)\(\s*\[([^\]]+)\]/g)) for (const p of m[1].matchAll(/['"](\/[^'"]*)['"]/g)) out.push(p[1]);
    // a path in a constant: router.get(SETTINGS_PATH, ...) with const SETTINGS_PATH = '/me/settings'
    for (const m of src.matchAll(/\b(?:router|app)\.(?:get|all)\(\s*([A-Z][A-Z0-9_]*)\s*,/g)) {
      const c = new RegExp(`const ${m[1]} = (['"])(\\/[^'"]*)\\1`).exec(src);
      if (c) out.push(c[2]);
    }
  }
  return out.map(p => new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\\\?/g, '?').replace(/:[A-Za-z_]+\??/g, '[^/]+').replace(/\*/g, '.*')}/?$`));
})();
const isRoute = p => ROUTES.some(re => re.test(p));

test('every page a how-to links to is a GET route the server declares', () => {
  assert.ok(ROUTES.length > 100, 'the routes were read');
  for (const key of Object.keys(H.PAGES)) {
    const p = H.PAGES[key].split('?')[0].replace(':class', 'c1').replace(':school', 'oak');
    assert.ok(isRoute(p), `PAGES.${key} (${H.PAGES[key]}): no GET route for ${p}`);
  }
  // and every page any step uses is in PAGES (a typo'd key would only be skipped)
  for (const key of H.allPages()) assert.ok(H.PAGES[key], `a step links to PAGES.${key}, which is not there`);
});

test('every address the chat\'s guidance names in its words is a GET route', async () => {
  const g = await guidance();
  const text = [g.sys, g.explain, g.tools, g.help].join('\n');
  const named = new Set([...text.matchAll(/(?:^|[\s("])(\/[a-z][a-z0-9-]*(?:\/[a-z][a-z0-9-]*)*)(?=[\s).,;:"'?#]|$)/gm)].map(m => m[1]));
  assert.ok(named.has('/hr') && named.has('/join'), [...named].join(' '));
  const bad = [...named].filter(p => !isRoute(p));
  assert.deepEqual(bad, [], `the guidance names addresses with no GET route: ${bad.join(', ')}`);
});

// ---------------------------------------------------------------- labels
const EN = JSON.parse(fs.readFileSync(path.join(ROOT, 'server/i18n/locales/en.json'), 'utf8'));
const norm = s => String(s).replace(/<[^>]+>/g, '').replace(/\{[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, '').replace(/[“”"]/g, '').replace(/[’]/g, '\'')
  .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}?!]+$/gu, '').replace(/[.!:…]+$/, '').replace(/\s+/g, ' ').trim().toLowerCase();
const LABELS = (() => {
  const out = new Set(), t = teacherT(tFor('en'));
  const walk = (o, p) => { for (const [k, v] of Object.entries(o)) { const key = p ? `${p}.${k}` : k; if (v && typeof v === 'object') walk(v, key); else { out.add(norm(v)); out.add(norm(t(key))); } } };
  walk(EN, '');
  return out;
})();
/** Names the guidance uses before a cue word that are not app labels (each with why). */
const NOT_LABELS = new Set([
  'google classroom', // Google's own product, named as such
]);
const CUE = 'tab|tabs|drawer|button|card|widget|scoreboard|menu';
const STOP = new Set(['the', 'a', 'an', 'its', 'their', 'his', 'her', 'your', 'my', 'this', 'that', 'every', 'on', 'in', 'of', 'to', 'and', 'or', 'with', 'from', 'has', 'have', 'one', 'two', 'three', 'four', 'five', 'six']);
const words = s => s.split(/\s+/).filter(Boolean);
const cap = w => /^[A-Z]/.test(w);
/** The UI names the guidance writes in plain words: "tap <Label>" (the longest run of words after tap, taps, press
 *  or presses that is a label) and "the <Label> tab/drawer/card/button/widget/scoreboard/menu". -> [{ said, ok }] */
function labelsIn(text) {
  const found = [];
  const clean = text.replace(/\\'/g, '\'');
  for (const m of clean.matchAll(/\b(?:tap|taps|press|presses|Tap|Press)\s+([A-Z][^.;:,()"\n]*)/g)) {
    const w = words(m[1]).slice(0, 8);
    let ok = false;
    for (let n = w.length; n >= 1 && !ok; n--) if (LABELS.has(norm(w.slice(0, n).join(' ')))) ok = true;
    found.push({ said: w.slice(0, 4).join(' '), ok, how: 'tap' });
  }
  for (const m of clean.matchAll(new RegExp(`([^.;:,()"\\n]{0,80}?)\\s+(?:${CUE})\\b`, 'g'))) {
    const before = words(m[1]);
    const run = [];
    for (let i = before.length - 1; i >= 0 && run.length < 6; i--) { if (STOP.has(before[i].toLowerCase())) break; run.unshift(before[i]); }
    // a possessive before the cue ("an activity's card", "the class's tabs") names whose it is, not a label
    if (!run.length || !run.some(cap) || /'s?$/.test(run.at(-1))) continue;
    let ok = false;
    for (let i = 0; i < run.length && !ok; i++) if (cap(run[i]) && (LABELS.has(norm(run.slice(i).join(' '))) || NOT_LABELS.has(norm(run.slice(i).join(' '))))) ok = true;
    // a run with no capitalised word next to the cue ("the Hub's own setup layer") is not a name
    if (!cap(run.find(cap) || '')) continue;
    found.push({ said: run.slice(run.findIndex(cap)).join(' '), ok, how: 'cue' });
  }
  return found;
}

test('labelsIn: finds the names the guidance gives and tells a real label from a made-up one', () => {
  const r = labelsIn('Tap Set a class goal on the points widget. Open the Students tab, then the Assigned drawer. Use the Points for each student scoreboard, then tap Tap to play now.');
  const by = Object.fromEntries(r.map(x => [x.said, x.ok]));
  assert.equal(by['Set a class goal'], true);
  assert.equal(by['Students'], true);
  assert.equal(by['Assigned'], true);
  assert.equal(by['Points for each student'], false, 'the audit\'s stale name is caught');
});

test('every UI name the chat\'s guidance names in plain words is a real label (en.json, as teachers see it)', async () => {
  const g = await guidance();
  const bad = [];
  for (const [where, text] of Object.entries(g)) for (const x of labelsIn(text)) if (!x.ok) bad.push(`${where}: "${x.said}" (${x.how})`);
  assert.deepEqual([...new Set(bad)], [], `names that are no label in en.json:\n${[...new Set(bad)].join('\n')}`);
});

test('names that are gone stay out of the chat\'s guidance', async () => {
  const g = await guidance();
  const all = [g.sys, g.explain, g.tools, g.help].join('\n');
  for (const [re, why] of [
    [/lesson library/i, 'there is no lesson library: My library'],
    [/(saved|goes) in their My boards/, 'a board made in the chat is saved in My library (Boards)'],
    [/(saved|goes) in their lessons\b/, 'a lesson plan made in the chat is saved in My library (Lesson plans)'],
    [/Oomba Live \(host/, 'live activities start in a class\'s Hub'],
    [/classroom dashboards?\b/, 'the class dashboard is the Class screen'],
    [/Points for each student/, 'the Scoreboard\'s setting is "Points for: Each student"'],
    [/Join a game|Find Oomba lessons|Lesson Folder\b(?! or)|Tap to play|Took out students/, 'old labels and steps'],
  ]) assert.doesNotMatch(all, re, why);
  // the Class screen's header has no date or clock (#803): nothing says it does
  assert.doesNotMatch(all, /header (shows|has) the (date|time|clock)/i);
});

test('the how-tos cover the features teachers ask about, including what students see', async () => {
  for (const task of ['student-home', 'student-desk', 'student-study', 'student-me', 'student-missing', 'oomba-settings', 'class-screen', 'live-questions', 'hub-helpers', 'hub-files', 'hub-tool-start', 'host-live']) {
    assert.ok(H.HELP[task], `a how-to for ${task}`);
  }
  // the names setting's how-to names the setting exactly as Settings shows it
  const r = await H.howTo(tu, 'oomba-settings', { lang: 'en' });
  assert.match(r.steps.join('\n'), /\[your Settings\]\(\/me\/settings\)[\s\S]*\*\*Oomba chat\*\*[\s\S]*\*\*Hide my students' names in Oomba's answers\*\*/);
  // a student-view how-to never links a student page (a teacher cannot open those)
  for (const task of ['student-home', 'student-desk', 'student-study', 'student-me', 'student-missing']) {
    for (const l of (await H.howTo(tu, task, { lang: 'en' })).links || []) assert.ok(!/^\/(home|study|desk)\b/.test(l), `${task}: ${l}`);
  }
});

// The Hub's windows (docs/decisions.md "Hub windows: guidance, and on for every teacher (3 Dec 2026)"): the hub-windows
// how-to, the flag-on steps and the prompt's line only for a teacher with HUB_WINDOWS on; off, the guidance is as before.
test('the Hub windows guidance: only with HUB_WINDOWS on for that teacher; off, the how-tos are as before', async () => {
  const prev = { on: config.hubWindows, users: config.hubWindowsUsers, hub: config.homeroom, hubUsers: config.homeroomUsers, live: config.liveClassroom };
  const page = { classId: cls.id };
  const text = async task => (await H.howTo(tu, task, { lang: 'en', page })).steps.join('\n');
  Object.assign(config, { homeroom: true, homeroomUsers: [tu.username.toLowerCase()], liveClassroom: true });
  try {
    // off: no how-to, no line, the layers as before
    Object.assign(config, { hubWindows: false, hubWindowsUsers: [] });
    assert.ok(!(await H.tasksFor(tu)).includes('hub-windows'));
    assert.ok((await H.howTo(tu, 'hub-windows', { lang: 'en', page })).error);
    const offFiles = await text('hub-files'), offLive = await text('host-live'), offQuiet = await text('hub-quiet');
    assert.match(offFiles, /\*\*Open big\*\* opens it over the whole board/);
    assert.match(offLive, /the chat minimizes/);
    assert.doesNotMatch([offFiles, offLive, offQuiet, await text('hub-handout'), await text('hub-tool-start')].join('\n'), /window/i);
    let g = await guidance();
    assert.doesNotMatch(g.sys + g.explain + g.tools, /Hub windows|hub-windows/);
    // on for another teacher only (HUB_WINDOWS_USERS): still off for this one
    Object.assign(config, { hubWindows: true, hubWindowsUsers: ['someone-else'] });
    assert.ok(!(await H.tasksFor(tu)).includes('hub-windows'));
    assert.equal(await text('hub-files'), offFiles);
    // on for every teacher
    Object.assign(config, { hubWindows: true, hubWindowsUsers: [] });
    assert.ok((await H.tasksFor(tu)).includes('hub-windows'));
    const hw = await text('hub-windows');
    assert.match(hw, new RegExp(`/class/${cls.id}/hub`));
    for (const re of [/title bar/, /\*\*Minimize\*\*[\s\S]*\*\*Windows\*\*/, /\*\*Full screen\*\*[\s\S]*chat are hidden/, /\*\*Preview: nothing is saved\*\*/, /\*\*See it as a student\*\*/, /Up to 6 windows/, /\*\*Move\*\*/]) assert.match(hw, re);
    assert.match(await text('hub-files'), /\*\*Pop out to a window\*\* opens it in a window/);
    assert.doesNotMatch(await text('hub-files'), /over the whole board/);
    assert.match(await text('host-live'), /in a window beside the open chat/);
    assert.doesNotMatch(await text('host-live'), /the chat minimizes/);
    assert.match(await text('hub-quiet'), /its own window/);
    assert.match(await text('hub-handout'), /preview where nothing is saved/);
    g = await guidance();
    assert.ok(g.sys.includes(CO.HUB_WINDOWS_LINE) && g.explain.includes(CO.HUB_WINDOWS_LINE));
    assert.match(g.tools, /hub-windows/);
    const bad = [];
    for (const [where, t] of Object.entries(g)) for (const x of labelsIn(t)) if (!x.ok) bad.push(`${where}: "${x.said}"`);
    assert.deepEqual([...new Set(bad)], []);
    // teacher-facing words: activity, never game; no em dashes
    for (const t of [hw, CO.HUB_WINDOWS_LINE]) { assert.doesNotMatch(t.replace(/quiet games?/gi, ''), /\bgames?\b/i); assert.ok(!t.includes('\u2014')); }
  } finally { Object.assign(config, { hubWindows: prev.on, hubWindowsUsers: prev.users, homeroom: prev.hub, homeroomUsers: prev.hubUsers, liveClassroom: prev.live }); }
});
