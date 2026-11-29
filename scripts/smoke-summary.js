// The smoke test's job summary (docs/smoke-test.md, .github/workflows/smoke.yml): reads the JSON report the smoke config
// writes (test-results/smoke-results.json) and prints a Markdown table of pass and fail per journey and project, with
// each test's notes (a skipped part, a reused assignment) and the first line of each failure.
//   node scripts/smoke-summary.js [report.json] >> "$GITHUB_STEP_SUMMARY"
import fs from 'node:fs';

const file = process.argv[2] || 'test-results/smoke-results.json';
const JOURNEYS = [['J1', 'Public pages'], ['J2', 'Teacher'], ['J3', 'Assign and play'], ['J4', 'Live'], ['J5', 'Build (opt-in)']];
const ICON = { passed: '✅ pass', flaky: '⚠️ pass on retry', failed: '❌ fail', skipped: '⏭️ skipped', none: '-' };

/** Every test in the report: { journey, title, project, status, notes, error }. */
export function collect(report) {
  const out = [];
  const walk = s => {
    for (const sp of s.specs || []) for (const t of sp.tests || []) {
      const last = (t.results || []).at(-1) || {};
      // Playwright's outcome: expected (passed), flaky (passed on retry), unexpected (failed), skipped.
      const status = t.status === 'expected' ? 'passed' : t.status === 'flaky' ? 'flaky' : t.status === 'skipped' ? 'skipped' : 'failed';
      const notes = (t.annotations || []).filter(a => a.description).map(a => a.description);
      const error = last.error ? String(last.error.message || '').replace(/\u001b\[[0-9;]*m/g, '').split('\n').find(l => l.trim()) || '' : '';
      out.push({ journey: (/\bJ\d\b/.exec(sp.title) || [''])[0], title: sp.title, project: t.projectName, status, notes, error });
    }
    for (const c of s.suites || []) walk(c);
  };
  for (const s of report.suites || []) walk(s);
  return out;
}

/** The worst outcome among a journey's tests in one project. */
const RANK = ['failed', 'flaky', 'passed', 'skipped'];
const worst = list => (list.length ? RANK.find(r => list.some(t => t.status === r)) : 'none');

export function summary(report, { target = process.env.SMOKE_TARGET || '', base = process.env.SMOKE_BASE_URL || '' } = {}) {
  const tests = collect(report);
  const projects = [...new Set(tests.map(t => t.project))];
  const lines = [`## Smoke test${target ? `: ${target}` : ''}`, ''];
  if (base) lines.push(`Site: ${base}`, '');
  const failed = tests.filter(t => t.status === 'failed').length;
  lines.push(failed ? `**${failed} failed** of ${tests.length} tests.` : `All ${tests.length} tests passed or were skipped.`, '');
  lines.push(`| Journey | ${projects.join(' | ')} |`, `|---|${projects.map(() => '---').join('|')}|`);
  for (const [j, name] of JOURNEYS) lines.push(`| ${j} ${name} | ${projects.map(p => ICON[worst(tests.filter(t => t.journey === j && t.project === p))]).join(' | ')} |`);
  const detail = tests.filter(t => t.status !== 'passed' || t.notes.length);
  if (detail.length) {
    lines.push('', '### Notes', '');
    for (const t of detail) {
      const bits = [...t.notes, ...(t.error ? [`Error: ${t.error}`] : [])];
      lines.push(`- **${t.title}** (${t.project}, ${ICON[t.status]})${bits.length ? `: ${bits.join(' / ')}` : ''}`);
    }
  }
  return lines.join('\n') + '\n';
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  if (!fs.existsSync(file)) { console.log(`## Smoke test\n\nNo report at ${file}: the run stopped before the tests finished (see the log).\n`); process.exit(0); }
  console.log(summary(JSON.parse(fs.readFileSync(file, 'utf8'))));
}
