// Hub: PowerPoint slides open (docs/decisions.md "Hub: PowerPoint slides open (4 Dec 2026)"; services/office-pdf.js):
// a real deck dropped on the Hub is stored as the PDF LibreOffice makes from it, a slide a page, under the deck's name;
// junk comes back as "save it as a PDF", too many at once as busy, and with the switch off the old answer. Skipped where
// LibreOffice is not installed.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { config } = await import('../../server/config.js');
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const { q, qa } = await import('../../server/db.js');
const S = await import('../../server/services/schools.js');
const HF = await import('../../server/services/hub-files.js');
const OP = await import('../../server/services/office-pdf.js');
const RL = await import('../../server/services/ratelimit.js');
const TOOLS = await import('./_tools-plan.js');
const { deckOf, pagesOf, zipOf } = await import('./_deck.js');
TOOLS.plansOn();

const skip = OP.binary() ? false : 'LibreOffice is not installed here';
const DECK = skip ? null : deckOf(['Halves', 'Thirds', 'Fourths']);

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => server.close());
test.beforeEach(() => { RL._reset(); config.slidesToPdf = true; });
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

const boss = await createUser({ username: 'OpBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Slides Oak' })).school;
const lane = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Slide', role: 'teacher' })).user.id);
await TOOLS.givePlan(lane.id);
config.homeroom = true; config.homeroomUsers = [...(config.homeroomUsers || []), lane.username.toLowerCase()];
const A = (await S.createClass(boss, oak.id, { name: 'Room 9', grade: '4', teacherId: lane.id })).class;
const upload = async (bytes, name) => fetch(`${base}/api/homeroom/${A.id}/files`, { method: 'POST', headers: { cookie: await cookieFor(lane.id), 'content-type': 'application/octet-stream', 'x-file-name': encodeURIComponent(name) }, body: bytes });
const get = async p => fetch(base + p, { headers: { cookie: await cookieFor(lane.id) } });

test('a PowerPoint deck dropped on the Hub opens as a PDF, a slide a page, under its own name', { skip, timeout: 120000 }, async () => {
  assert.ok(DECK && HF.sniff(DECK).code === 'pptx', 'the test deck is a real .pptx');
  const r = await upload(DECK, 'Fractions week 3.pptx');
  assert.equal(r.status, 200, await r.clone().text());
  const { file } = await r.json();
  assert.equal(file.kind, 'pdf'); assert.equal(file.title, 'Fractions week 3.pptx');
  const f = await get(`/api/homeroom/${A.id}/files/${file.id}`);
  assert.equal(f.headers.get('content-type'), 'application/pdf');
  const pdf = Buffer.from(await f.arrayBuffer());
  assert.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-');
  assert.equal(pagesOf(pdf), 3, 'one page per slide');
  const a = await qa.get("SELECT details FROM audit_log WHERE action='hub.file' ORDER BY rowid DESC LIMIT 1");
  assert.equal(JSON.parse(a.details).from, 'pptx', 'the audit row says what it came from');
  // the words follow: the drawer says decks open
  assert.match(await (await get(`/class/${A.id}/hub`)).text(), /hr-cuploadhint">Or drop a file on the Hub: PDFs, PowerPoint slides, pictures and Word files open here/);
});

test('a deck that does not open says save it as a PDF; turned off, the old answer', { skip, timeout: 120000 }, async () => {
  // a zip that says it is a deck, with nothing in it LibreOffice can read
  const fake = zipOf({ '[Content_Types].xml': '<Types/>', 'ppt/presentation.xml': '<p:presentation/>' });
  assert.equal(HF.sniff(fake).code, 'pptx');
  const r = await upload(fake, 'broken.pptx');
  assert.equal(r.status, 400); const j = await r.json();
  assert.equal(j.code, 'convert'); assert.match(j.error, /Save it as a PDF/);
  config.slidesToPdf = false;
  const off = await (await upload(DECK, 'deck.pptx')).json();
  assert.equal(off.code, 'pptx'); assert.match(off.error, /Save it as PDF in PowerPoint/);
  const html = await (await get(`/class/${A.id}/hub`)).text();
  assert.match(html, /hr-cuploadhint">Or drop a file on the Hub: PDFs, pictures and Word files open here/);
});

test('one deck at a time: a few wait their turn, more are told to try again', { skip, timeout: 180000 }, async () => {
  // (one runs, QUEUE_MAX wait)
  const all = await Promise.all(Array.from({ length: OP.QUEUE_MAX + 3 }, () => OP.toPdf(DECK, 'pptx')));
  assert.equal(all.filter(x => x.ok).length, OP.QUEUE_MAX + 1, 'the first ones convert');
  assert.deepEqual(all.filter(x => !x.ok).map(x => x.code), ['busy', 'busy']);
});

test('off without LibreOffice: SOFFICE_PATH that is not a program turns it off', () => {
  const was = process.env.SOFFICE_PATH;
  process.env.SOFFICE_PATH = '/nowhere/soffice'; OP._reset();
  try { assert.equal(OP.enabled(), false); assert.equal(HF.slidesOpen(), false); }
  finally { if (was === undefined) delete process.env.SOFFICE_PATH; else process.env.SOFFICE_PATH = was; OP._reset(); }
});
