// Arithmetic Lab's Start, on a phone, is what a tap at its centre reaches (docs/decisions.md "Arithmetic Lab Start on
// the phone smoke project"). The smoke test's phone project (iPhone 13 in Chromium) failed about 2 runs in 5 on Start:
// "<h2>Addition</h2> intercepts pointer events" for the whole 30 s. The page has no overlap: at Start's centre the
// frame's elementFromPoint is Start in every run. The cause was the step screenshot just before the click: taken at the
// device scale (3), it sometimes leaves Chromium routing the mouse into the out-of-process game frame at the point
// divided by 3, so the click at (66, 421) reached (22, 88), the heading. tests/smoke/shot.js takes them at CSS scale.
// In the production frame (_box-frame.js: the frame's sandbox, CSP and SDK), on iPhone 13, 390x844, 1280x800 and in
// Arabic (RTL), several loads each, after the fonts load:
//   - the student's start screen (Player, the standard way) and the method player's (the ladder): at Start's centre the
//     frame's elementFromPoint is Start (or inside it), and the heading's box stays above Start's;
//   - on iPhone 13, after a screenshot taken as the smoke steps take theirs, a real mouse click at Start's centre starts
//     the set, every load. With Playwright's default screenshot (main before this change) the click reached a list item
//     at (22, 123) instead in about half the loads.
// Skipped with no Chromium.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { openGame, closeBrowser, skip } from './_box-frame.js';
import { SHOT } from '../smoke/shot.js';

let devices = {}; try { ({ devices } = await import('playwright')); } catch { /* skip covers it */ }
const LOADS = 4;
const SETUPS = [
  { name: 'iPhone 13', o: () => ({ device: devices['iPhone 13'] }) },
  { name: '390x844', o: () => ({ width: 390, height: 844 }) },
  { name: '1280x800', o: () => ({ phone: false }) },
  { name: 'Arabic (RTL), 390x844', o: () => ({ width: 390, height: 844, lang: 'ar' }) }
];
const ADD = { k: 'add', p: [[12, 13]], l: 'guided' };
const LADDER = { k: 'divide', p: [[467, 5]], l: 'guided', m: 'ladder' };

/** Start's box, the heading's, and what the frame finds at Start's centre, once the fonts are in. */
const probe = (frame) => frame.evaluate(async () => {
  await document.fonts.ready;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const start = document.querySelector('main.menu .menu-actions button');
  const h2 = document.querySelector('main.menu h2');
  if (!start || !h2) return { missing: true };
  const b = start.getBoundingClientRect(), h = h2.getBoundingClientRect();
  const x = b.left + b.width / 2, y = b.top + b.height / 2;
  const top = document.elementFromPoint(x, y);
  return { onStart: !!top && start.contains(top), top: top ? `${top.tagName}.${top.className}` : null, text: start.textContent.trim(), dir: document.documentElement.dir, startTop: b.top, h2Bottom: h.bottom, inView: y > 0 && y < innerHeight };
});

for (const [label, item] of [['Player (Addition, Guided)', ADD], ['method player (the ladder)', LADDER]]) {
  test(`${label}: at Start's centre is Start, on every screen size and in RTL, load after load`, { skip }, async () => {
    for (const s of SETUPS) {
      for (let i = 0; i < LOADS; i++) {
        const g = await openGame({ ...s.o(), set: item });
        try {
          await g.frame.locator('main.menu .menu-actions button').waitFor();
          const r = await probe(g.frame);
          const at = `${s.name}, load ${i + 1}`;
          assert.ok(!r.missing, `${at}: the start screen`);
          assert.ok(r.inView, `${at}: Start is on the screen`);
          assert.ok(r.onStart, `${at}: at Start's centre is ${r.top}, not Start`);
          assert.ok(r.h2Bottom <= r.startTop, `${at}: the heading ends above Start (${r.h2Bottom} > ${r.startTop})`);
          if (s.name.startsWith('Arabic')) assert.equal(r.dir, 'rtl', `${at}: the page is right to left`);
          else assert.equal(r.text, 'Start', `${at}: the button says Start`);
          assert.deepEqual(g.errors, [], `${at}: no page errors`);
        } finally { await g.ctx.close(); }
      }
    }
  });
}

test('iPhone 13: after a step screenshot, a real click on Start starts the set, every load', { skip }, async () => {
  for (const item of [ADD, LADDER]) {
    for (let i = 0; i < 6; i++) {
      const g = await openGame({ device: devices['iPhone 13'], set: item });
      try {
        const start = g.frame.getByRole('button', { name: 'Start', exact: true });
        await start.waitFor();
        await g.page.screenshot(SHOT);
        // the mouse at Start's centre (page coordinates), and where the frame got it
        const b = await start.boundingBox();
        await g.frame.evaluate(() => { window.__down = null; addEventListener('pointerdown', (e) => { window.__down ||= `${e.target.tagName} at (${Math.round(e.clientX)}, ${Math.round(e.clientY)})`; }, true); });
        await g.page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
        const started = await g.frame.locator('main.menu').waitFor({ state: 'detached', timeout: 3000 }).then(() => true, () => false);
        const down = await g.frame.evaluate(() => window.__down);
        assert.ok(started, `${item.m || 'standard'}, load ${i + 1}: the click at Start's centre (${Math.round(b.x + b.width / 2)}, ${Math.round(b.y + b.height / 2)}) reached ${down || 'nothing in the frame'}, and the set did not start`);
      } finally { await g.ctx.close(); }
    }
  }
});

test.after(closeBrowser);
