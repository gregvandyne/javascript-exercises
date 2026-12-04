// Deck themes (services/deck-theme.js; docs/decisions.md "Deck themes and brands (4 Dec 2026)"): the five presets, the
// contrast fallback (text that would be hard to read switches to ink or white), a brand cleaned to what it may hold,
// and diagrams drawn in the theme's colours.
import test from 'node:test';
import assert from 'node:assert/strict';
const T = await import('../../server/services/deck-theme.js');

test('five presets: Oomba, Futuristic, Chalkboard, Playful, Minimal; each with safe fonts and readable text', () => {
  assert.deepEqual(T.PRESET_IDS, ['oomba', 'futuristic', 'chalkboard', 'playful', 'minimal']);
  assert.deepEqual(T.PRESET_IDS.map(k => T.PRESETS[k].name), ['Oomba', 'Futuristic', 'Chalkboard', 'Playful', 'Minimal']);
  for (const k of T.PRESET_IDS) {
    const th = T.themeFor({ preset: k });
    assert.equal(th.id, k);
    assert.ok(T.SAFE_FONTS.includes(th.fonts.heading) && T.SAFE_FONTS.includes(th.fonts.body), k);
    assert.ok(T.contrast(th.text.body, th.bg) >= 4.5, `${k}: body text`);
    assert.ok(T.contrast(th.text.muted, th.bg) >= 4.5, `${k}: muted text`);
    assert.ok(T.contrast(th.text.kicker, th.bg) >= 3, `${k}: the course's name (big bold)`);
    assert.ok(T.contrast(th.text.word, th.panel) >= 3, `${k}: a table's word`);
    assert.ok(T.contrast(th.text.cell, th.panel) >= 4.5, `${k}: a table's cell`);
    assert.ok(T.contrast(th.text.header, th.soft) >= 4.5, `${k}: a table's header`);
    assert.ok(T.contrast(th.diagram.accent, th.diagram.panel) >= 3, `${k}: a diagram's accent on its card`);
    assert.ok(T.contrast(th.diagram.ink, th.diagram.panel) >= 4.5, `${k}: a diagram's labels`);
  }
});

test('the Oomba preset is the prototype\'s look, and no brand means Oomba', () => {
  const th = T.themeFor(null);
  assert.equal(th.id, 'oomba');
  assert.deepEqual([th.bg, th.ink, th.accent, th.accent2], ['FFFDF2', '141414', '1F9D63', '66C792']);
  assert.equal(th.fonts.heading, 'Arial');
  assert.equal(th.text.kicker, '1F9D63', 'the green course name stays green');
});

test('contrast: WCAG ratios, and a colour that fails switches to the ink or white', () => {
  assert.equal(Math.round(T.contrast('000000', 'FFFFFF')), 21);
  assert.equal(T.contrast('#777777', '777777'), 1);
  assert.equal(T.readable('FFFF00', 'FFFFFF', 4.5, '141414'), '141414', 'yellow on white: ink');
  assert.equal(T.readable('333333', '000000', 4.5, '141414'), 'FFFFFF', 'dark grey on black: white');
  assert.equal(T.readable('1F9D63', 'FFFFFF', 3), '1F9D63', 'good enough: kept');
  // A brand's pale main colour on a light preset: big text falls back, shapes keep it.
  const th = T.themeFor({ preset: 'oomba', colors: ['#FFF4CC'] });
  assert.equal(th.accent, 'FFF4CC');
  assert.equal(th.text.kicker, '141414');
  assert.ok(T.contrast(th.diagram.accent, th.diagram.panel) >= 3, 'a diagram keeps a deeper shade of it');
  assert.notEqual(th.diagram.accent, '141414', 'the hue, deepened, not plain ink');
});

test('a brand is cleaned: a known preset, at most three hex colours, a safe font, a logo key of the right shape', () => {
  assert.equal(T.cleanBrand(null), null);
  assert.equal(T.cleanBrand('x'), null);
  assert.deepEqual(T.cleanBrand({ preset: 'nope', colors: ['#abcdef', 'red', '#123456', '#654321'], font: 'Papyrus', logo: '../etc/passwd', extra: 1 }),
    { preset: 'oomba', colors: ['#ABCDEF', '', '#123456'], font: '', logo: '' });
  assert.deepEqual(T.cleanBrand({ preset: 'minimal', colors: ['#111111', 'bad'] }).colors, ['#111111'], 'trailing bad colours dropped');
  const b = T.cleanBrand({ preset: 'playful', font: 'Georgia', logo: 'brands/u-abc123/Xy_9-.png', logoW: 200, logoH: 100 });
  assert.equal(b.logo, 'brands/u-abc123/Xy_9-.png'); assert.equal(b.logoW, 200);
  for (const bad of ['brands/x-1/a.png', 'brands/u-1/a.jpg', 'avatars/u-1/a.png', 'brands/u-1/../a.png']) assert.equal(T.cleanBrand({ logo: bad }).logo, '', bad);
  // A colour left empty takes the preset's own.
  const th = T.themeFor({ preset: 'playful', colors: ['', '#00AA00'] });
  assert.equal(th.accent, T.PRESETS.playful.accent); assert.equal(th.accent2, '00AA00');
  assert.equal(T.themeFor({ preset: 'minimal', font: 'Verdana' }).fonts.heading, 'Verdana');
});

test('diagrams take the theme\'s colours; the Oomba preset changes nothing', () => {
  const svg = '<svg viewBox="0 0 100 50"><rect fill="#FFFDF2"/><path stroke="#1F9D63"/><text fill="#141414">7</text><circle fill="#FFD23F"/><path fill="#66c792"/></svg>';
  assert.equal(T.themeSvg(svg, T.themeFor(null)), svg);
  const th = T.themeFor({ preset: 'chalkboard' }), out = T.themeSvg(svg, th);
  assert.match(out, new RegExp(`fill="#${th.diagram.panel}"`));
  assert.match(out, new RegExp(`stroke="#${th.diagram.accent}"`));
  assert.match(out, /fill="#FFD23F"/, 'other colours are kept');
  assert.doesNotMatch(out, /1F9D63|66c792/i);
});

test('the HTML font stack has the fallback', () => {
  assert.equal(T.cssFont('Georgia'), '"Georgia", Arial, sans-serif');
  assert.equal(T.cssFont('Wingdings'), 'Arial, sans-serif');
});
