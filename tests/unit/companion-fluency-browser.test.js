// The chat's reading fluency passage card in a real browser (public/js/companion.js madeHtml, services/companion-fluency.js;
// docs/decisions.md "Reading fluency: the chat writes passages (2 Dec 2026)"), at 1280 and a 390 px phone, light and
// dark: the card shows the title, the word count, the measured level on the teacher's scale ("an estimate"), a short
// preview and that only they see it, with Open in Reading fluency and Edit and no Assign; Open in Reading fluency opens
// the tool with that passage picked, and Edit opens it in the passage editor. The AI and the writer are stand-ins.
// COMPANION_SHOTS=<dir> saves pictures.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const { config } = await import('../../server/config.js');
config.anthropicKey = '';
config.readingFluency = true;
const { createApp } = await import('../../server/app.js');
const { createUser, startSession, getUser } = await import('../../server/auth.js');
const S = await import('../../server/services/schools.js');
const ST = await import('../../server/services/reading-fluency-starters.js');
const FL = await import('../../server/services/companion-fluency.js');
const CO = await import('../../server/services/companion.js');
const C = await import('../../server/services/oomba-chat.js');

let pw = null; try { pw = await import('playwright'); } catch { try { pw = await import('playwright-core'); } catch { /* not installed */ } }
const LOCAL = ['/opt/pw-browsers/chromium', '/opt/pw-browsers/chromium-1243/chrome-linux/chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell'];
const exe = [process.env.BRB_CHROMIUM, ...LOCAL].find(p => p && fs.existsSync(p) && fs.statSync(p).isFile());
async function launch() { try { return await pw.chromium.launch(); } catch (e) { if (!exe) throw e; return pw.chromium.launch({ executablePath: exe, args: ['--no-sandbox'] }); } }
let browser = null, skip = !pw ? 'needs Playwright' : false;
const SHOTS = process.env.COMPANION_SHOTS || '';

const boss = await createUser({ username: 'FlbBoss', password: 'secret123', role: 'admin' });
const oak = (await S.createSchool(boss, { name: 'Card Oak' })).school;
const teacher = await getUser((await S.createSchoolAccount(boss, oak.id, { rosterName: 'Ms Page', role: 'teacher' })).user.id);
config.manipulativesUsers = [...(config.manipulativesUsers || []), teacher.username.toLowerCase()];
await S.createClass(boss, oak.id, { name: 'Room 2', grade: '2', teacherId: teacher.id });
const K_TEXT = ST.currentStarters().find(s => s.levels.fp === 'K').text;
const cookieOf = async id => { let c = ''; await startSession({ append: (k, v) => { c = v.split(';')[0]; } }, id); return c; };

let server, BASE;
test.before(async () => {
  if (skip) return;
  try { browser = await launch(); } catch { skip = 'needs Chromium'; return; }
  server = createApp().listen(0); await new Promise(r => server.once('listening', r));
  BASE = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => { CO.hooks.create = null; FL.hooks.create = null; config.readingFluency = false; if (browser) await browser.close(); if (server) { server.closeAllConnections(); server.close(); } });

test('the passage card: title, words, measured level, preview, Open in Reading fluency (picked) and Edit (the editor)', { skip, timeout: 180e3 }, async () => {
  for (const [vp, tag] of [[{ width: 1280, height: 800 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']]) {
    for (const scheme of ['light', 'dark']) {
      await CO.reset(teacher);
      const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, colorScheme: scheme });
      const c = await cookieOf(teacher.id);
      await ctx.addCookies([{ name: c.split('=')[0], value: c.split('=').slice(1).join('='), url: BASE }]);
      const page = await ctx.newPage();
      const errors = []; page.on('pageerror', e => errors.push(String(e)));
      FL.hooks.create = async p => ({ model: p.model, usage: {}, content: [{ type: 'text', text: JSON.stringify({ title: 'The Naughty Pup', text: K_TEXT }) }] });
      CO.hooks.create = async p => {
        const last = p.messages.at(-1), after = Array.isArray(last.content) && last.content.some(x => x.type === 'tool_result');
        if (after) return { model: p.model, usage: {}, stop_reason: 'end_turn', content: [{ type: 'text', text: 'I wrote a level K story about a naughty pup and saved it to your passages. Its level is an estimate measured from the text.' }] };
        return { model: p.model, usage: {}, stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'tu_f', name: 'makeFluencyPassage', input: { level: 'K', topic: 'a naughty pup', genre: 'fiction' } }] };
      };
      await page.goto(`${BASE}/teach`);
      await page.click('#oc-bubble');
      await page.waitForSelector('#oc-in', { state: 'visible' });
      await page.fill('#oc-in', 'Write a new level K passage about a naughty pup');
      await page.click('#oc-send');
      const card = await page.waitForSelector('.oc-made[data-made="passage"]', { timeout: 30000 });
      await card.scrollIntoViewIfNeeded();
      if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await card.screenshot({ path: path.join(SHOTS, `fluency-card-${tag}-${scheme}.png`) }); await page.screenshot({ path: path.join(SHOTS, `fluency-chat-${tag}-${scheme}.png`) }); }
      const text = (await card.textContent()).replace(/\s+/g, ' ');
      assert.match(text, /The Naughty Pup/);
      assert.match(text, /\d+ words · Passage level \(Guided Reading \(F&P\)\): K \(an estimate\)/);
      assert.match(text, /Saved to your Reading fluency passages\. Only you can see it\./);
      assert.ok(text.includes(K_TEXT.split(/\s+/).slice(0, 6).join(' ')), 'a preview');
      const links = await card.$$eval('.oc-acts a', as => as.map(a => ({ text: a.textContent.trim(), href: a.getAttribute('href') })));
      assert.deepEqual(links.map(l => l.text), ['Open in Reading fluency', 'Edit'], 'no Assign');
      const id = new URL(links[0].href, BASE).searchParams.get('passage');
      assert.ok(id);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1), false, 'no sideways scroll');
      const r = await card.evaluate(el => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, w: window.innerWidth }; });
      assert.ok(r.l >= 0 && r.r <= r.w + 1, `${tag}: the card fits`);
      // Open in Reading fluency: the tool, with that passage picked (the chat minimized, as for a book)
      await card.$eval('.oc-acts a[data-oc-made]', a => a.click());
      await page.waitForURL(u => u.pathname === '/teach/reading-fluency');
      await page.waitForSelector('#rf-passage');
      assert.equal(await page.inputValue('#rf-passage'), id);
      assert.equal(await page.isVisible('#oc-in'), false, 'the chat stepped aside: the passage is what shows');
      assert.match(await page.textContent('.rf-passage-card'), /The Naughty Pup/);
      assert.match(await page.textContent('.rf-passage-card'), /Passage level \(Guided Reading \(F&P\)\): K \(an estimate\)/);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `fluency-open-${tag}-${scheme}.png`) });
      // Edit: the passage editor, with its title and text
      await page.goto(`${BASE}${links[1].href}`);
      await page.waitForSelector('.rf-editor');
      assert.equal(await page.inputValue('#rf-title'), 'The Naughty Pup');
      assert.ok((await page.inputValue('#rf-text')).startsWith(K_TEXT.slice(0, 30)));
      assert.match(await page.textContent('#rf-count'), /^\d+ words\.$/, 'counted as typed, not as an import to check');
      assert.deepEqual(errors, []);
      await C.allSettled();
      await ctx.close();
    }
  }
});
