// The app's lead line said once (docs/decisions.md "Chat: the app's lead line said once (1 Dec 2026)";
// services/companion-make.js withoutRestated, services/companion.js guardReply). The owner asked about a student's
// progress in a class with no students and the reply said it twice: the app's own line ("4B Math has no students yet,
// so there's no progress to report.") and then Oomba's ("This class has no students yet, so there's no progress to
// show for Johnny or anyone else."). The lead stays; Oomba's sentence that only restates it goes; steps, links and any
// sentence that adds something stay; an answer with no lead is never touched.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const CM = await import('../../server/services/companion-make.js');
const CO = await import('../../server/services/companion.js');

const ctxOf = (lead, lang = 'en') => ({ lang, out: { lead } });
const EMPTY = { kind: 'empty', text: '4B Math has no students yet, so there\'s no progress to report.' };
const STEPS = 'To add students:\n1. Open your class\'s [Students tab](/class/c1?tab=students).\n2. Share the class code with your students.';

test('the owner\'s case: the lead plus Oomba\'s restatement says it once; the steps and "Once students are added" stay', () => {
  const answer = `This class has no students yet, so there's no progress to show for Johnny or anyone else. I also never see students' names. Once students are added, ask about a student and I'll show their progress.\n\n${STEPS}`;
  const out = CO.guardReply(answer, ctxOf([EMPTY]));
  assert.ok(out.startsWith(EMPTY.text), 'the app\'s lead first');
  assert.equal(out.match(/no students yet/g).length, 1, 'said once');
  assert.doesNotMatch(out, /This class has no students yet/);
  assert.match(out, /Once students are added, ask about a student and I'll show their progress\./);
  assert.ok(out.includes(STEPS), 'the steps and the link, as they were');
});

test('nothing assigned yet: the restatement goes, the next step stays', () => {
  const lead = { kind: 'noWork', text: '4B Math has 3 students and nothing assigned yet, so there is no progress to report yet.' };
  const out = CO.guardReply('Nothing has been assigned to 4B Math yet, so there\'s no progress to show. Want to assign an activity, a lesson plan or a worksheet?', ctxOf([lead]));
  assert.equal(out, `${lead.text} Want to assign an activity, a lesson plan or a worksheet?`);
  // "No assignments yet." on its own is the same fact.
  assert.equal(CM.withoutRestated('No assignments yet. Try Word Hunt for a start.', [lead], 'en'), 'Try Word Hunt for a start.');
});

test('points in an empty class: the restatement goes, the steps stay', () => {
  const lead = { kind: 'empty', text: '4B Math has no students yet, so no points can be given.' };
  const out = CO.guardReply(`4B Math doesn't have any students yet, so no point can be given.\n${STEPS}`, ctxOf([lead]));
  assert.equal(out, `${lead.text} ${STEPS}`);
});

test('an answer in the teacher\'s language: Spanish, German, Japanese and French restatements go; the rest stays', () => {
  const es = { kind: 'empty', text: '4B Math todavía no tiene estudiantes, así que no hay progreso que informar.' };
  const outEs = CO.guardReply('Esta clase aún no tiene estudiantes, así que no hay progreso que mostrar. Cuando añadas estudiantes, pregúntame por uno y te mostraré su progreso.\n1. Abre la pestaña Estudiantes.', ctxOf([es], 'es'));
  assert.equal(outEs, `${es.text} Cuando añadas estudiantes, pregúntame por uno y te mostraré su progreso.\n1. Abre la pestaña Estudiantes.`);
  const de = { kind: 'noWork', text: '4B Math hat 3 Kinder, aber noch nichts zugewiesen, also gibt es noch keinen Fortschritt.' };
  assert.equal(CM.withoutRestated('In 4B Math ist noch nichts zugewiesen. Möchtest du eine Aktivität zuweisen?', [de], 'de'), 'Möchtest du eine Aktivität zuweisen?');
  const ja = { kind: 'empty', text: '4B Mathにはまだ生徒がいないので、報告できる進み具合がありません。' };
  assert.equal(CM.withoutRestated('このクラスにはまだ生徒がいません。生徒を追加したら、進み具合をお見せします。', [ja], 'ja'), '生徒を追加したら、進み具合をお見せします。');
  const fr = { kind: 'count', text: 'Les points se donnent un par un, donc c\'est 1 point, pas 10.' };
  assert.equal(CM.withoutRestated('Les points se donnent un par un. Voilà !', [fr], 'fr'), 'Voilà !');
});

test('an activity turned off: a restatement in another language goes only when it names that activity', () => {
  const lead = { kind: 'off:g1', title: 'Sum Racer', text: 'Sum Racer está en Oomba, pero esa actividad está desactivada ahora, así que los estudiantes no pueden jugarlo.' };
  assert.equal(CM.withoutRestated('Sum Racer está desactivada por ahora. Number Dash es parecida: [[game:nd]]', [lead], 'es'), 'Number Dash es parecida: [[game:nd]]');
  const other = 'Word Hunt está desactivada por ahora.';
  assert.equal(CM.withoutRestated(other, [lead], 'es'), other, 'another activity: kept');
});

test('untouched: no lead, or a sentence about students that does not restate the lead', () => {
  const text = 'This class has no students yet, so there\'s no progress to show.';
  assert.equal(CO.guardReply(text, ctxOf([])), text, 'no lead: never touched');
  assert.equal(CM.withoutRestated(text, [], 'en'), text);
  for (const s of [
    'Your students can join with the class code on the Students tab.',
    'Once students join, ask me about any of them and I\'ll show their progress.',
    'No students yet? Share the class code from the Students tab and they can join from their Home.',
    'Students see new work on their Home under To do.',
  ]) assert.equal(CM.withoutRestated(s, [EMPTY], 'en'), s, s);
  // A list item or a link is never taken out, even when it says the same fact.
  const list = '1. The class has no students yet.\n2. Open the Students tab.';
  assert.equal(CM.withoutRestated(list, [EMPTY], 'en'), list);
  const link = 'The class has no students yet: see [the Students tab](/class/c1?tab=students).';
  assert.equal(CM.withoutRestated(link, [EMPTY], 'en'), link);
});

test('every lead kind: the lead is never dropped by the restatement check, and only the restatement goes', () => {
  const leads = [
    EMPTY,
    { kind: 'noWork', text: '4B Math has 2 students and nothing assigned yet, so there is no progress to report yet.' },
    { kind: 'count', text: 'Points go one at a time, so this is 1 point, not 10.' },
    { kind: 'off:g1', title: 'Sum Racer', text: 'Sum Racer is on Oomba, but that activity is turned off right now, so students can\'t play it.' },
  ];
  for (const l of leads) {
    const out = CO.guardReply('Here is what you can do next: pick an activity from the library.', ctxOf([l]));
    assert.ok(out.startsWith(l.text), `${l.kind}: the lead stays`);
    assert.match(out, /Here is what you can do next: pick an activity from the library\.$/, `${l.kind}: the answer stays`);
  }
});
