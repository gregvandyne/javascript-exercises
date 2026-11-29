// J2, teacher (docs/smoke-test.md): sign in, open the smoke class and its Lessons, Progress and Students tabs, then ask
// Oomba "How is my class doing?" and get an answer within 60 s. The chat part is skipped (and reported) when the
// bubble is not on the page (the teacher is not on MANIPULATIVES_USERS, or COMPANION=0).
// SMOKE_ALLOW_AI_RESTING=1 accepts Oomba's "resting" answer (a site with no AI key, like a local run) as a reply.
import { test, expect } from '@playwright/test';
import { SMOKE, needAccounts, signIn, openClass, step } from './helpers.js';

test.describe('J2 teacher', () => {
  needAccounts();

  test('J2 teacher signs in, opens the class tabs and asks Oomba', async ({ page }, testInfo) => {
    await signIn(page, SMOKE.teacher);
    await step(page, testInfo, 'signed in');
    const classId = await openClass(page);
    await step(page, testInfo, 'class');

    // Lessons
    await page.goto(`/class/${classId}?view=assigned`);
    await expect(page.locator('main h1')).toContainText(SMOKE.className);
    await expect(page.locator('a[href*="/build/new?for=class"]').filter({ visible: true }).first(), 'the Lessons tab shows Build new lesson').toBeVisible();
    await step(page, testInfo, 'lessons tab');

    // Progress: the gradebook, or the empty state with its faded sample row when nothing is assigned yet
    await page.goto(`/class/${classId}/progress`);
    await expect(page.locator('#gb-lessons, table.gb-sample-tbl, tr.gb-sample').first(), 'the Progress tab shows the gradebook or its sample row').toBeVisible();
    await expect(page.locator('#live-games')).toBeVisible();
    await step(page, testInfo, 'progress tab');

    // Students
    await page.goto(`/class/${classId}?tab=students`);
    await expect(page.locator('#roster')).toBeVisible();
    await expect(page.locator('#roster-list'), 'the smoke student is on the roster').toContainText(SMOKE.student.username);
    await step(page, testInfo, 'students tab');

    // Oomba, the teaching companion
    await page.goto(`/class/${classId}`);
    const bubble = page.locator('#oc-bubble');
    await page.waitForLoadState('networkidle').catch(() => {});
    if (!(await bubble.isVisible().catch(() => false))) {
      testInfo.annotations.push({ type: 'skipped-part', description: 'Oomba chat skipped: no chat bubble for this teacher (is the smoke teacher in MANIPULATIVES_USERS, and COMPANION on?)' });
      console.log('J2: Oomba chat skipped: no chat bubble on the class page');
      return;
    }
    await bubble.click();
    await expect(page.locator('#oc')).toBeVisible();
    const log = page.locator('#oc-log');
    await page.waitForLoadState('networkidle').catch(() => {});
    // Earlier runs leave the same question and its answer in the chat history, and right after Send the log can still
    // show them: count the questions first and only take an answer that follows the new one.
    const QUESTION = 'How is my class doing?';
    const asked = () => log.evaluate((el, q) => [...el.querySelectorAll(':scope > .oc-turn.me')].filter(t => t.textContent.includes(q)).length, QUESTION);
    const before = await asked();
    await page.fill('#oc-in', QUESTION);
    await page.click('#oc-send');
    await expect.poll(asked, { message: 'the new question is in the chat' }).toBeGreaterThan(before);
    // The answer: a bot turn after the last question that is not the "working on it" card. -> { text, failed } or null
    const answer = () => log.evaluate((el, [qText, n]) => {
      const turns = [...el.querySelectorAll(':scope > .oc-turn')];
      const qs = turns.map((t, i) => t.classList.contains('me') && t.textContent.includes(qText) ? i : -1).filter(i => i >= 0);
      const q = qs.length > n ? qs[qs.length - 1] : -1;
      const a = q < 0 ? null : turns.slice(q + 1).find(t => t.classList.contains('bot') && !t.classList.contains('oc-wait') && t.textContent.trim());
      return a ? { text: a.textContent.trim().replace(/\s+/g, ' ').slice(0, 300), failed: !!a.querySelector('.oc-msg.calm') } : null;
    }, [QUESTION, before]);
    await expect.poll(answer, { timeout: 60_000, message: 'Oomba answers within 60 s' }).not.toBeNull();
    await step(page, testInfo, 'oomba answered');
    // A failed turn ("Oomba is resting", "try again") is drawn calm, with Try again under the question.
    const got = await answer();
    expect(got, 'the answer is still there').not.toBeNull();
    testInfo.annotations.push({ type: 'oomba', description: got.text });
    if (got.failed) {
      const why = got.text;
      if (process.env.SMOKE_ALLOW_AI_RESTING === '1') testInfo.annotations.push({ type: 'note', description: `Oomba could not answer (accepted by SMOKE_ALLOW_AI_RESTING): ${why}` });
      else expect(got.failed, `Oomba gave a real answer, not: ${why}`).toBe(false);
    }
  });
});
