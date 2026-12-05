// Every Science and Math Lab activity's choices (labkit/core/lab.css): the screen tabs and every choice in the side
// panel fill their row, their buttons evenly spaced and the same width, none cut off and nothing scrolling sideways;
// five or more choices go in rows of three, each row shared evenly. On a phone (390) and a Chromebook (1366 x 671), on
// every screen of every activity in labkit/activities.json, so a new activity in a wave keeps it (asked 5 Dec 2026).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { open, closeBrowser, skip } from './_lab-frame.js';

const { LABS } = await import('../../labkit/registry.js');
after(closeBrowser);

/** Each choice group on the page: its width, its container's inner width, and its buttons' boxes. */
const measure = f => f.evaluate(() => [...document.querySelectorAll('.lab-top > .seg:not([hidden]), .side .seg')].filter(s => s.offsetParent).map(s => {
  const r = s.getBoundingClientRect(), host = s.parentElement, cs = getComputedStyle(host);
  const inner = host.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  return { top: !!s.closest('.lab-top'), w: r.width, inner, scroll: s.scrollWidth > s.clientWidth + 1,
    b: [...s.querySelectorAll('button')].map(b => { const q = b.getBoundingClientRect(); return { y: Math.round(q.top), w: q.width, clip: b.scrollWidth > b.clientWidth + 1, text: b.textContent.trim() }; }) };
}));

for (const l of LABS) {
  test(`${l.slug}: the screen tabs and side-panel choices are even and fill their row, on a phone and a Chromebook`, { skip, timeout: 240_000 }, async () => {
    for (const [width, height] of [[390, 844], [1366, 671]]) {
      const g = await open(l.slug, { width, height });
      const screens = await g.frame.$$eval('[data-screen]', x => x.map(b => b.dataset.screen));
      await g.ctx.close();
      for (const sc of screens) {
        const s = await open(l.slug, { width, height, params: { chapter: sc } });
        for (const grp of await measure(s.frame)) {
          const where = `${l.slug} ${sc} at ${width}: ${grp.b.map(b => b.text).join(' / ')}`;
          assert.equal(grp.scroll, false, `${where}: no sideways scroll`);
          for (const b of grp.b) assert.equal(b.clip, false, `${where}: "${b.text}" is not cut off`);
          // a side-panel choice fills its panel; on a phone the tabs fill the top bar
          if (!grp.top || width < 700) assert.ok(grp.w >= grp.inner - 2, `${where}: fills its row (${Math.round(grp.w)} of ${Math.round(grp.inner)})`);
          // each row's buttons the same width
          const rows = Object.values(grp.b.reduce((m, b) => { (m[b.y] = m[b.y] || []).push(b.w); return m; }, {}));
          for (const r of rows) assert.ok(Math.max(...r) - Math.min(...r) <= 1.5, `${where}: one row's buttons the same width (${r.map(Math.round)})`);
          if (grp.b.length >= 5) assert.ok(rows[0].length === 3, `${where}: five or more go in rows of three`);
          else if (!grp.top || width < 700) assert.equal(rows.length, 1, `${where}: four or fewer in one row`);
        }
        assert.deepEqual(s.errors, []);
        await s.ctx.close();
      }
    }
  });
}
