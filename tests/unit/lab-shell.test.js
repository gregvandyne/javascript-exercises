// The Lab shell's shared controls (labkit/core/lab.js), on every Science and Math Lab activity: Reset on every screen and
// challenge (the screen mounted afresh), and the challenge help modes every Oomba activity shares (Guided moves on by
// itself and hides Check; On my own judges only on Check), chosen by the student or a lesson step's ?mode=; and the
// optional timer (Time me: off by default, a best time per challenge, never changing stars or progress).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip } from './_lab-frame.js';

const { LABS } = await import('../../labkit/registry.js');
after(closeBrowser);

for (const l of LABS) {
  test(`${l.slug}: Reset on a screen mounts it afresh; challenges have Guided and On my own`, { skip, timeout: 120_000 }, async () => {
    const g = await open(l.slug, { width: 1366, height: 671 });
    const first = await g.frame.$eval('[data-screen]', b => b.dataset.screen);
    await g.ctx.close();

    const s = await open(l.slug, { width: 1366, height: 671, params: { chapter: first } });
    assert.equal(await s.frame.$eval('[data-k="reset"]', b => b.hidden), false, 'Reset shows on a screen');
    await s.frame.evaluate(() => { window.__before = window.__brbTest.labInst(); });
    await s.frame.click('[data-k="reset"]');
    assert.equal(await s.frame.evaluate(() => window.__brbTest.labInst() !== window.__before), true, 'a fresh screen');
    assert.equal(await s.frame.evaluate(() => window.__brbTest.labState().view), 'screen');
    assert.deepEqual(s.errors, []);
    await s.ctx.close();

    // a challenge: On my own by default (Check shows); Guided hides Check and the choice is kept
    const c = await open(l.slug, { width: 1366, height: 671, params: { chapter: 'challenge', level: 1 } });
    assert.equal(await c.frame.$eval('[data-k="reset"]', b => b.hidden), false, 'Reset shows in a challenge');
    const check = () => c.frame.$eval('.side .btn-go', b => b.hidden);
    assert.equal(await c.frame.$eval('[data-help="own"]', b => b.getAttribute('aria-pressed')), 'true');
    assert.equal(await check(), false);
    await c.frame.click('[data-help="guided"]');
    assert.equal(await check(), true, 'Guided has no Check');
    // the optional timer: off until the student turns it on; it shows the time and is kept
    assert.equal(await c.frame.$eval('[data-k="timer-show"]', e => e.hidden), true, 'no timer unless asked');
    await c.frame.click('[data-k="timer"]');
    assert.match(await c.frame.$eval('[data-k="timer-show"]', e => e.hidden ? '' : e.textContent), /^Time: 0:0\d/);
    await c.frame.click('[data-k="reset"]');
    assert.equal(await c.frame.$eval('[data-help="guided"]', b => b.getAttribute('aria-pressed')), 'true', 'the choice is kept');
    assert.equal(await c.frame.$eval('[data-k="timer"]', b => b.checked), true, 'the timer stays on');
    assert.deepEqual(c.errors, []);
    await c.ctx.close();

    // a lesson step's ?mode=guided
    const m = await open(l.slug, { width: 1366, height: 671, params: { chapter: 'challenge', level: 1, mode: 'guided' } });
    assert.equal(await m.frame.$eval('[data-help="guided"]', b => b.getAttribute('aria-pressed')), 'true');
    await m.ctx.close();
  });
}
