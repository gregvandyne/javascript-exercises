// The even focus ring round raised buttons (public/sdk/shade-ring.js; docs/decisions.md "Focus ring around raised
// buttons (3 Dec 2026)"): the shade is found in a computed box-shadow, and the file reaches every page and every frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../../public/sdk/shade-ring.js', import.meta.url), 'utf8');
const load = () => { const win = {}; const doc = { addEventListener() {} }; vm.runInNewContext(src, { window: win, document: doc, getComputedStyle() { return {}; }, setTimeout }); return win.__oombaShadeRing; };

test('the shade under a raised button is found in its computed box-shadow', () => {
  const { shadeOf } = load();
  assert.equal(shadeOf('rgb(19, 130, 79) 0px 4px 0px 0px'), 4);
  assert.equal(shadeOf('rgba(0, 0, 0, 0.1) 0px 8px 20px 0px, rgb(1, 2, 3) 0px 3px 0px 0px'), 3);   // a soft shadow first
  assert.equal(shadeOf('color-mix(in srgb, rgb(1, 2, 3) 60%, rgb(0, 0, 0)) 0px 4px 0px 0px'), 4);
  assert.equal(shadeOf('none'), 0);
  assert.equal(shadeOf('rgba(0, 0, 0, 0.2) 0px 4px 12px 0px'), 0);    // blurred: not a shade
  assert.equal(shadeOf('rgb(1, 2, 3) 0px 0px 0px 2px'), 0);           // a ring, not a shade
  assert.equal(shadeOf('rgb(1, 2, 3) 0px -4px 0px 0px inset'), 0);   // inside the button
  assert.equal(shadeOf('rgb(1, 2, 3) 2px 4px 0px 0px'), 0);           // to the side
});

test('every site page and every game frame gets the ring', () => {
  assert.match(fs.readFileSync(new URL('../../server/views/layout.js', import.meta.url), 'utf8'), /<script src="\/sdk\/shade-ring\.js\?v=\$\{VERSION\}"><\/script>/);
  assert.match(fs.readFileSync(new URL('../../server/views/lp-shell.js', import.meta.url), 'utf8'), /<script defer src="\/sdk\/shade-ring\.js\?v=\$\{VERSION\}"><\/script>/);   // the homepage's own shell
  const frame = fs.readFileSync(new URL('../../server/services/frame.js', import.meta.url), 'utf8');
  assert.match(frame, /<script>\$\{SDK\}<\/script><script>\$\{RING\}<\/script>/);
  assert.ok(!src.includes('</script'), 'the ring is inlined in a <script>');
});
