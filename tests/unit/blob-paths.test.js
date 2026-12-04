// Every file path through the blobstore's async API (docs/plans/zero-downtime-deploys.md PR 2a; docs/decisions.md
// "Zero-downtime deploys: every file through the blobstore"): each path that used to be disk-only is run twice, on the
// disk backend (the default, production today) and on R2 over a fake S3 (tests/unit/_fake-s3.js), through the real
// routes where there is one: a dash picture and a PDF saved and served, a Hub file saved, served and its image type
// read from its bytes, a Builder upload read for a turn, the AI voice cache (miss, hit, a row whose file went, clean-up),
// and a story built (ffmpeg, a stand-in renderer), served, changed reusing its kept clips, and deleted. On R2 nothing
// lands in the data folder, and no request carries the secret.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'brb-blobpaths-'));
process.env.BRB_DATA_DIR = DATA;
for (const k of ['BLOB_BACKEND', 'BLOB_BUCKET', 'BLOB_ENDPOINT', 'BLOB_ACCESS_KEY_ID', 'BLOB_SECRET_ACCESS_KEY']) delete process.env[k];
const { config, TTS_ALL_LOCALES } = await import('../../server/config.js');
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const { uid, qa } = await import('../../server/db.js');
const blob = await import('../../server/services/blobstore.js');
const { r2Backend } = await import('../../server/services/blobstore-r2.js');
const { R2_ENV, fakeS3 } = await import('./_fake-s3.js');
const { onDisk } = await import('./_disk.js');
const S = await import('../../server/services/schools.js');
const D = await import('../../server/services/dash.js');
const HF = await import('../../server/services/hub-files.js');
const U = await import('../../server/builder/uploads.js');
const games = await import('../../server/services/games.js');
const tts = await import('../../server/services/tts.js');
const J = await import('../../server/services/story-jobs.js');
const SF = await import('../../server/stories/files.js');
const { runStory } = await import('../../server/stories/worker.js');
const { validateScript } = await import('../../server/services/story-script.js');
const { run } = await import('../../server/stories/assemble.js');
const RL = await import('../../server/services/ratelimit.js');
const TOOLS = await import('./_tools-plan.js');
TOOLS.plansOn();
tts.hooks.log = () => {};

let server, base;
test.before(async () => { server = createApp().listen(0); server.keepAliveTimeout = 0; await new Promise(r => server.once('listening', r)); base = `http://127.0.0.1:${server.address().port}`; });
test.after(() => { server.close(); blob._reset(); fs.rmSync(DATA, { recursive: true, force: true }); });
test.beforeEach(() => RL._reset());
const cookieFor = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };
const call = async (who, p, { method = 'GET', raw, type = 'application/octet-stream', headers = {} } = {}) => {
  const r = await fetch(base + p, { method, headers: { ...(who ? { cookie: await cookieFor(who.id) } : {}), ...(raw ? { 'content-type': type } : {}), ...headers }, body: raw, redirect: 'manual' });
  const buf = Buffer.from(await r.arrayBuffer()); let json = null; try { json = JSON.parse(buf.toString('utf8')); } catch { /* bytes */ }
  return { status: r.status, buf, json, headers: r.headers };
};

// ---------------------------------------------------------------- the two backends
/** Use this backend for the test: the disk (the default) or R2 over a fresh fake S3. -> { name, s3, stored(key) } */
function backend(name) {
  blob._reset();
  if (name === 'disk') return { name, s3: null, stored: key => fs.existsSync(onDisk(key)) };
  const s3 = fakeS3();
  blob._use(r2Backend({ env: R2_ENV, fetch: s3.fetch }));
  return { name, s3, stored: key => s3.objects.has(key) };
}
/** On R2: none of these keys is on the disk, and no request carried the secret. */
function onlyInR2(b, keys) {
  if (b.name !== 'r2') return;
  for (const k of keys) assert.equal(fs.existsSync(onDisk(k)), false, `${k} is not on the disk`);
  for (const c of b.s3.calls) assert.doesNotMatch(JSON.stringify(c), /very-secret-value/);
}

// ---------------------------------------------------------------- a school, a class, a teacher
const seg = (m, d) => { const b = Buffer.from(d); const h = Buffer.from([0xff, m, 0, 0]); h.writeUInt16BE(b.length + 2, 2); return Buffer.concat([h, b]); };
const jpeg = (w = 160, h = 90) => Buffer.concat([Buffer.from([0xff, 0xd8]), seg(0xe0, 'JFIF\0\x01\x01\0\0\x01\0\x01\0\0'), seg(0xe1, 'Exif\0\0GPSLatitude=51.5'),
  seg(0xdb, Buffer.alloc(65, 1)), seg(0xc0, Buffer.from([8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0])), seg(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])), Buffer.from([0x12, 0x34, 0xff, 0xd9])]);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32, 3)]);
const GIF = Buffer.concat([Buffer.from('GIF89a', 'latin1'), Buffer.alloc(32, 4)]);
const boss = await createUser({ username: 'BpBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Blob Oak' })).school;
const T = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Blob', role: 'teacher' })).user.id);
await TOOLS.givePlan(T.id);
config.homeroom = true; config.homeroomUsers = [...(config.homeroomUsers || []), T.username.toLowerCase()];
const A = (await S.createClass(boss, oak.id, { name: 'Room B1', grade: '4', teacherId: T.id })).class;

for (const name of ['disk', 'r2']) {
  test(`${name}: a dash picture and a Class Board PDF are saved, served and removed through the blobstore`, async () => {
    const b = backend(name);
    const up = await call(T, `/api/dash/${A.id}/pictures`, { method: 'POST', raw: jpeg(), type: 'image/jpeg' });
    assert.equal(up.status, 200, JSON.stringify(up.json));
    assert.ok(b.stored(D.picKey(up.json.id)), 'stored');
    const got = await call(T, `/dash/pictures/${up.json.id}`);
    assert.equal(got.status, 200); assert.match(got.headers.get('content-type'), /image\/jpeg/);
    assert.ok(got.buf.length > 20 && got.buf[0] === 0xff && got.buf[1] === 0xd8 && !got.buf.includes(Buffer.from('GPSLatitude')), 'the clean picture, without its metadata');
    assert.equal((await call(null, `/dash/pictures/${up.json.id}`)).status, 404, 'the access check first');
    const direct = await D.savePicture(T, A, jpeg(), { use: 'show' });
    assert.ok(b.stored(D.picKey(direct.id)));
    await assert.rejects(D.savePicture(T, A, Buffer.from('not a picture')), e => e instanceof D.PhotoError);

    const pdf = await call(T, `/api/dash/${A.id}/pdfs`, { method: 'POST', raw: PDF, type: 'application/pdf' });
    assert.equal(pdf.status, 200, JSON.stringify(pdf.json));
    assert.ok(b.stored(D.pdfKey(pdf.json.id)));
    const pg = await call(T, `/dash/pdfs/${pdf.json.id}`);
    assert.equal(pg.status, 200); assert.equal(pg.buf.toString(), PDF.toString()); assert.match(pg.headers.get('content-type'), /application\/pdf/);
    onlyInR2(b, [D.picKey(up.json.id), D.picKey(direct.id), D.pdfKey(pdf.json.id)]);

    // Taken down: the file goes (in the background on R2).
    assert.equal((await call(T, `/api/dash/${A.id}/pictures/${pdf.json.id}/remove`, { method: 'POST' })).status, 200);
    await blob._settle();
    assert.equal(b.stored(D.pdfKey(pdf.json.id)), false);
    assert.equal((await call(T, `/dash/pdfs/${pdf.json.id}`)).status, 404);
  });

  test(`${name}: a Hub file is saved, served, and an image's type is read from its stored bytes`, async () => {
    const b = backend(name);
    const upload = (bytes, n) => call(T, `/api/homeroom/${A.id}/files`, { method: 'POST', raw: bytes, headers: { 'x-file-name': encodeURIComponent(n) } });
    const png = await upload(PNG, 'Map.png'), gif = await upload(GIF, 'Dance.gif'), pdf = await upload(PDF, 'Plan.pdf');
    for (const r of [png, gif, pdf]) assert.equal(r.status, 200, JSON.stringify(r.json));
    for (const r of [png, gif, pdf]) assert.ok(b.stored(D.hubKey(r.json.file.id)));
    const view = async (r, mime, bytes) => {
      const got = await call(T, `/api/homeroom/${A.id}/files/${r.json.file.id}`);
      assert.equal(got.status, 200); assert.equal(got.headers.get('content-type').split(';')[0], mime); assert.ok(got.buf.equals(bytes));
    };
    await view(png, 'image/png', PNG); await view(gif, 'image/gif', GIF); await view(pdf, 'application/pdf', PDF);
    assert.equal(await HF.mimeOf(await HF.fileOf(png.json.file.id)), 'image/png');
    // A picture whose file went is served as nothing in particular, never guessed.
    await blob.remove(D.hubKey(gif.json.file.id));
    assert.equal(await HF.mimeOf(await HF.fileOf(gif.json.file.id)), 'application/octet-stream');
    assert.equal((await call(T, `/api/homeroom/${A.id}/files/${gif.json.file.id}`)).status, 404);
    const direct = await HF.saveFile(T, A, PDF, 'Direct.pdf');
    assert.equal(direct.ok, true); assert.ok(b.stored(D.hubKey(direct.file.id)));
    onlyInR2(b, [D.hubKey(png.json.file.id), D.hubKey(pdf.json.file.id), D.hubKey(direct.file.id)]);
  });

  test(`${name}: a Builder upload is read for the turn it was sent on (and skipped once its file is gone)`, async () => {
    const b = backend(name);
    const g = await games.createGame(T.id, {});
    const text = await U.saveUpload({ user: T, game: g, name: 'notes.txt', bytes: Buffer.from('Three castles and a dragon.') }, { screen: false });
    const pic = await U.saveUpload({ user: T, game: g, name: 'map.png', bytes: PNG }, { screen: false });
    for (const u of [text, pic]) assert.ok(b.stored(`${U.uploadPrefix(g.id)}/${u.id}`));
    const rows = await U.takeForTurn(g.id, [text.id, pic.id]);
    const blocks = await U.modelBlocks(rows);
    assert.match(blocks[0].text, /Three castles and a dragon\./);
    assert.equal(blocks[2].type, 'image'); assert.ok(Buffer.from(blocks[2].source.data, 'base64').subarray(0, 8).equals(PNG.subarray(0, 8)));
    assert.equal((await U.readUpload(await U.getUpload(text.id))).toString(), 'Three castles and a dragon.');
    await blob.remove(`${U.uploadPrefix(g.id)}/${text.id}`);
    assert.equal(await U.readUpload(await U.getUpload(text.id)), null);
    assert.equal((await U.modelBlocks([await U.getUpload(text.id), await U.getUpload(pic.id)])).length, 2, 'a gone file is skipped, the picture stays');
    onlyInR2(b, [`${U.uploadPrefix(g.id)}/${pic.id}`]);
  });

  test(`${name}: the AI voice cache: a miss makes audio, a hit serves it, a row whose file went is dropped, clean-up`, async () => {
    const b = backend(name);
    await qa.run('DELETE FROM tts_cache');
    Object.assign(config, { ttsEnabled: true, ttsProvider: 'mock', ttsApiKey: '', ttsLocales: [...TTS_ALL_LOCALES], ttsCacheMb: 512 });
    const miss = await tts.synthesize({ text: `Seven times eight, ${name}.`, locale: 'en' });
    assert.equal(miss.cached, false); assert.ok(b.stored(tts.keyOf(miss.hash)));
    const hit = await tts.synthesize({ text: `Seven times eight, ${name}.`, locale: 'en' });
    assert.equal(hit.cached, true);
    assert.ok(await tts.cached(miss.hash));
    const played = await call(null, `/tts/${miss.hash}.mp3`);
    assert.equal(played.status, 200); assert.match(played.headers.get('content-type'), /audio\/mpeg/);
    assert.ok(played.buf.equals(await blob.get(tts.keyOf(miss.hash))));
    // A row whose file went: dropped, and the line is made again.
    const other = await tts.synthesize({ text: `Nine times six, ${name}.`, locale: 'en' });
    await blob.remove(tts.keyOf(other.hash));
    assert.equal(await tts.cached(other.hash), null);
    assert.equal(await qa.get('SELECT 1 FROM tts_cache WHERE hash=?', other.hash), undefined);
    assert.equal((await call(null, `/tts/${other.hash}.mp3`)).status, 404);
    assert.equal((await tts.synthesize({ text: `Nine times six, ${name}.`, locale: 'en' })).cached, false);
    // Clean-up: a file with no row goes, a row whose file went goes, an unfinished write older than a minute goes
    // (on the disk), and over the cap the least recently used line goes.
    const orphan = `tts/${'f'.repeat(2)}/${'f'.repeat(64)}.mp3`;
    await blob.put(orphan, Buffer.from('orphan'));
    const gone = await tts.synthesize({ text: `Gone line, ${name}.`, locale: 'en' });
    await blob.remove(tts.keyOf(gone.hash));
    const old = await tts.synthesize({ text: `Old line, ${name}.`, locale: 'en' });
    await qa.run('UPDATE tts_cache SET bytes=?, last_used=1 WHERE hash=?', 600 * 1048576, old.hash);
    const r = await tts.cleanup();
    await blob._settle();
    assert.ok(r.orphans >= 2 && r.removed >= 1, JSON.stringify(r));
    assert.equal(b.stored(orphan), false);
    assert.equal(await qa.get('SELECT 1 FROM tts_cache WHERE hash=?', gone.hash), undefined);
    assert.equal(b.stored(tts.keyOf(old.hash)), false); assert.equal(await qa.get('SELECT 1 FROM tts_cache WHERE hash=?', old.hash), undefined);
    assert.ok(b.stored(tts.keyOf(miss.hash)), 'a line in use stays');
    onlyInR2(b, [tts.keyOf(miss.hash)]);
    config.ttsEnabled = false;
  });
}

// ---------------------------------------------------------------- stories (ffmpeg; a stand-in renderer, no Blender)
const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
class FakeRenderer {
  constructor() { this.name = 'fake'; this.calls = []; }
  async probe() { return { engine: 'fake' }; }
  async render(spec) {
    this.calls.push(spec.scenes.map(s => s.id));
    fs.mkdirSync(spec.out_dir, { recursive: true });
    const clips = {};
    for (const s of spec.scenes) {
      const colour = crypto.createHash('md5').update(`${s.set}${s.time}${s.camera}`).digest('hex').slice(0, 6);
      const file = path.join(spec.out_dir, `${s.id}.mp4`);
      await run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x${colour}:s=${spec.width}x${spec.height}:r=${spec.fps / spec.step}`, '-t', String(s.frames / spec.fps), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file]);
      clips[s.id] = file;
    }
    return { engine: 'fake', frames: spec.scenes.reduce((a, s) => a + s.frames, 0), frameSeconds: 0, clips };
  }
}
const SCRIPT = {
  title: 'Moss and the Moon',
  scenes: [
    { set: 'meadow', time: 'night', props: [], camera: 'slow_push', characters: [{ kind: 'bunny', action: 'hop', place: 'left' }], lines: [{ say: 'Moss the bunny could not sleep.', show: 'Moss the bunny could not sleep.' }] },
    { set: 'lighthouse', time: 'night', props: [], camera: 'drift', characters: [{ kind: 'bunny', action: 'sleep', place: 'center' }], lines: [{ say: 'Goodnight, Moss.', show: 'Goodnight, Moss.' }] },
  ],
};

for (const name of ['disk', 'r2']) {
  test(`${name}: a story is built in a temporary folder, put through the blobstore, served, changed with its kept clips, and deleted`, { skip: ffmpeg ? false : 'ffmpeg is not installed', timeout: 10 * 60e3 }, async () => {
    const b = backend(name);
    const old = { on: config.storyBuilder, key: config.anthropicKey, remakes: config.storyRemakeLimit, daily: config.storyDailyLimit };
    Object.assign(config, { storyBuilder: true, anthropicKey: 'test-key', storyRemakeLimit: 10, storyDailyLimit: 10 });
    const renderer = new FakeRenderer();
    const tmpBefore = new Set(fs.readdirSync(os.tmpdir()).filter(f => f.startsWith('oomba-story-')));
    const go = async write => { const c = await J.claimNext('test-worker'); assert.ok(c, 'a job to run'); return runStory(c, { renderer, worker: 'test-worker', quality: 'test', voice: 'silent', ...(write ? { write } : {}) }); };
    try {
      const u = await createUser({ username: `Bp${name}${uid(4)}`, password: 'rainbow-77' });
      const { story } = await J.create(u, { idea: 'a bunny who cannot sleep', seconds: 45 });
      assert.equal(await go(async () => ({ ok: true, script: validateScript(SCRIPT).script, attempts: 1 })), 'done', (await J.get(story.id)).error);
      for (const f of ['story.mp4', 'poster.jpg', 'captions.vtt', 'captions.ass', 'music.wav', 'meta.json']) assert.ok(b.stored(SF.fileKey(story.id, f)), f);
      assert.equal((await SF.keptClipKeys(story.id)).size, 2, 'each scene\'s clip is kept');
      assert.deepEqual(await SF.storedMissing(story.id), []);
      assert.equal(fs.existsSync(onDisk(`${J.storyPrefix(story.id)}/voice`)), false, 'the voice lines stay in the work folder');
      // Served through the blobstore, with byte ranges for the video.
      const vtt = await call(u, `/stories/${story.id}/captions.vtt`);
      assert.equal(vtt.status, 200); assert.match(vtt.buf.toString(), /^WEBVTT[\s\S]*Moss the bunny could not sleep\./);
      const video = await call(u, `/stories/${story.id}/video.mp4`, { headers: { range: 'bytes=0-99' } });
      assert.equal(video.status, 206); assert.equal(video.buf.length, 100); assert.match(video.headers.get('content-type'), /video\/mp4/);
      assert.ok(video.buf.equals((await blob.get(SF.fileKey(story.id, 'story.mp4'))).subarray(0, 100)));
      assert.equal((await call(null, `/stories/${story.id}/video.mp4`)).status, 404, 'the access check first');
      const v1 = (await blob.get(SF.fileKey(story.id, 'story.mp4'))).toString('base64');

      // A change (new music): the kept clips come back from the blobstore, so no scene is rendered again.
      assert.equal((await J.requestRemake(u, await J.get(story.id), { kind: 'remake', script: null, options: { voice: 'onyx', music: 'playful' } })).ok, true);
      assert.equal(await go(), 'done');
      const s = await J.get(story.id);
      assert.deepEqual([s.version, s.music, s.remake_status], [2, 'playful', '']);
      assert.equal(renderer.calls.length, 1, 'no scene rendered again');
      assert.notEqual((await blob.get(SF.fileKey(story.id, 'story.mp4'))).toString('base64'), v1, 'the new video is in');
      assert.deepEqual(fs.readdirSync(os.tmpdir()).filter(f => f.startsWith('oomba-story-') && !tmpBefore.has(f)), [], 'no work folder is left');
      onlyInR2(b, ['story.mp4', 'poster.jpg', 'captions.vtt'].map(f => SF.fileKey(story.id, f)));

      // Deleted: every file goes (in the background on R2).
      assert.ok(await J.remove(u, await J.get(story.id)));
      await blob._settle();
      assert.deepEqual(await blob.list(J.storyPrefix(story.id)), []);
      assert.equal((await call(u, `/stories/${story.id}/video.mp4`)).status, 404);
    } finally { Object.assign(config, { storyBuilder: old.on, anthropicKey: old.key, storyRemakeLimit: old.remakes, storyDailyLimit: old.daily }); }
  });
}
