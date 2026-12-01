// The Builder's two classroom kinds keep their own names everywhere (docs/decisions.md "Students' Home: recheck fixes
// (1 Dec)"): a Classroom lesson is the hands-on canvas each student works through (results go to Progress); a Classroom
// activity is for the whole room on the board. Studio's line and its switch use the same names as the Builder's
// "What are you making?" cards, in every language.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const { canvasLineState } = await import('../../server/routes/studio.js');
const K = await import('../../server/services/canvaskit.js');
const { tFor, CODES } = await import('../../server/i18n/index.js');

const canvas = (board = false) => ({ html: `<title>x</title>\n${K.canvasTag()}\n<div id="oc-app"></div>${board ? '\n<script type="application/json" id="oc-activity">{"board": true}</script>' : ''}` });
const low = s => String(s).toLocaleLowerCase();

test('Studio says Classroom lesson for the canvas, Classroom activity for the board, in every language', () => {
  for (const code of CODES) {
    const t = tFor(code), lesson = t('buildSetup.kind.activity.title'), activity = t('buildSetup.kind.classgame.title');
    assert.notEqual(low(lesson), low(activity), `${code}: two different names`);
    const one = canvasLineState(canvas(false), t, {});
    assert.ok(low(one.label).startsWith(low(lesson)), `${code}: "${one.label}" names the Classroom lesson ("${lesson}")`);
    assert.ok(!low(one.label).includes(low(activity)), `${code}: never the board kind's name`);
    const board = canvasLineState(canvas(true), t, {});
    assert.ok(low(board.label).startsWith(low(activity)), `${code}: "${board.label}" names the Classroom activity ("${activity}")`);
    assert.ok(!low(board.label).includes(low(lesson)), `${code}: never the lesson kind's name`);
    // An arcade game made for a class: its switch makes it a Classroom lesson (the canvas), never "a classroom activity".
    const sw = canvasLineState({ html: '<title>x</title><p>x</p>' }, t, { fromClass: true });
    assert.ok(!low(sw.button).includes(low(activity)) && !low(sw.ask).includes(low(activity)), `${code}: "${sw.button}"`);
    if (code !== 'ar') assert.ok(low(sw.button).includes(low(lesson)), `${code}: "${sw.button}" says Classroom lesson`);   // (Arabic declines the noun)
  }
  assert.equal(tFor('en')('studio.canvasLine.activity'), 'Classroom lesson · results go to Progress');
  assert.equal(tFor('en')('studio.canvasLine.toCanvas'), 'Make it a classroom lesson');
  assert.equal(tFor('en')('studio.canvasLine.board'), 'Classroom activity · on the board');
});
