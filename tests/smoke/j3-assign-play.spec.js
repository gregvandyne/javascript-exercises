// J3, assign and play (docs/smoke-test.md): the teacher assigns the official game Arithmetic Lab (always on, also with
// ARCADE off) to the smoke class as a one-problem activity, reusing the assignment an earlier run made; the student
// sees it in To do on Home (or, once done in an earlier run, under the class's assigned games), opens it and answers the problem;
// the teacher's Progress for that assignment shows the student as started or done.
import { test, expect } from '@playwright/test';
import { SMOKE, needAccounts, signIn, signedInPage, openClass, gameFrame, step } from './helpers.js';

// The activity's name: the assignment is found by it, so every run (and the nightly one) reuses the same one.
const ACTIVITY = 'Smoke test addition';
const TOP = '12', BOTTOM = '13';   // one small problem, no regrouping: 12 + 13 = 25

/** The teacher makes the activity in Arithmetic Lab (New activity, Addition, one problem) and assigns it to the class. */
async function makeAndAssign(page, testInfo, classId) {
  await page.goto('/play/arithmetic-lab?mode=assign');
  const f = await gameFrame(page);
  await f.getByRole('button', { name: 'New activity' }).click();
  // (New activity opens a menu, whose kinds are menu items; a teacher with no activities yet also has the kinds as buttons)
  await f.getByRole('menuitem', { name: /^Addition\b/ }).or(f.getByRole('button', { name: /^Addition$/ })).first().click();
  await f.getByRole('textbox', { name: 'Title' }).fill(ACTIVITY);
  const howMany = f.getByRole('textbox', { name: 'How many', exact: true });
  await howMany.fill('1'); await howMany.press('Tab');
  await expect(f.getByRole('textbox', { name: 'Problem 2: top number' })).toHaveCount(0);
  await f.getByRole('textbox', { name: 'Problem 1: top number' }).fill(TOP);
  await f.getByRole('textbox', { name: 'Problem 1: bottom number' }).fill(BOTTOM);
  await f.getByRole('textbox', { name: 'Problem 1: bottom number' }).press('Tab');
  await step(page, testInfo, 'activity made');
  await Promise.all([page.waitForURL(/\/teach\/assign\?/), f.getByRole('button', { name: 'Save and assign' }).click()]);
  await expect(page.locator('main')).toContainText(ACTIVITY);
  await page.selectOption('#ag-c', { value: classId });
  await step(page, testInfo, 'assign form');
  await Promise.all([page.waitForURL(new RegExp(`/class/${classId}(\\?|$)`)), page.click('#ag-go')]);
}

test.describe('J3 assign and play', () => {
  needAccounts();

  test('J3 teacher assigns Arithmetic Lab, student plays it, Progress shows it', async ({ page, browser }, testInfo) => {
    // Teacher: the assignment, made once and reused after
    await signIn(page, SMOKE.teacher);
    const classId = await openClass(page);
    await page.goto(`/class/${classId}?view=assigned`);
    // The class's assigned list (a card on wide screens, a row on narrow ones): the link to the assignment's Progress.
    const assigned = page.locator(`a[href^="/class/${classId}/progress/"]`, { hasText: ACTIVITY }).filter({ visible: true });
    if (await assigned.count()) testInfo.annotations.push({ type: 'note', description: `Reused the existing "${ACTIVITY}" assignment` });
    else {
      await makeAndAssign(page, testInfo, classId);
      await page.goto(`/class/${classId}?view=assigned`);
    }
    await expect(assigned.first(), 'the activity is assigned to the smoke class').toBeVisible();
    const clId = (await assigned.first().getAttribute('href')).split('/').pop();
    await step(page, testInfo, 'assigned');

    // Student: To do, then the game
    const kid = await signedInPage(browser, testInfo, SMOKE.student);
    try {
      // Students land on Home (/home), whose To do merges every class's open work (docs/decisions.md "Students: Home,
      // Study tools, Me").
      if (!/\/home/.test(kid.url())) await kid.goto('/home');
      const todo = kid.locator('section#todo');
      await expect(todo, 'the student\'s Home has a To do card').toBeVisible();
      await step(kid, testInfo, 'student home');
      if ((await todo.innerText()).includes(ACTIVITY)) {
        testInfo.annotations.push({ type: 'note', description: 'The student saw the activity in To do' });
      } else {
        // Done in an earlier run: no longer to do, still among the class's assigned games.
        await kid.goto(`/class/${classId}`);
        await expect(kid.locator(`a[href="/class/${classId}/lessons/${clId}"]`).first(), 'the activity is among the class\'s assigned games').toBeVisible();
        testInfo.annotations.push({ type: 'note', description: 'The activity was already done in an earlier run, so it is not in To do any more: opened from the class page' });
      }
      await kid.goto(`/class/${classId}/lessons/${clId}`);
      await Promise.all([kid.waitForURL(/\/play\/arithmetic-lab\?/), kid.locator('a[href^="/play/arithmetic-lab"]').first().click()]);
      const f = await gameFrame(kid);
      const start = f.getByRole('button', { name: 'Start' });
      await expect(start).toBeVisible();
      await step(kid, testInfo, 'game ready');
      await start.click();
      // Guided: each column asks "What is a + b?" with the box to fill lit; type the column's digit until it is solved.
      const right = f.locator('.feedback.right');
      for (let i = 0; i < 6 && !(await right.isVisible()); i++) {
        const box = f.locator('input.digit.current');
        await expect(box.or(right).first()).toBeVisible();
        if (await right.isVisible()) break;
        const prompt = (await f.locator('.prompt').first().textContent().catch(() => '')) || '';
        const nums = (prompt.match(/\d+/g) || []).map(Number);
        const digit = nums.length ? String(nums.reduce((a, b) => a + b, 0) % 10) : ['5', '2'][i] || '0';
        await box.focus();
        await kid.keyboard.type(digit);
        const check = f.getByRole('button', { name: 'Check' });
        if (await check.isVisible() && await check.isEnabled()) await check.click().catch(() => {});
        await kid.waitForTimeout(400);
      }
      await expect(right, 'the student answered the problem').toBeVisible();
      await expect(right).toContainText('25');
      await step(kid, testInfo, 'problem answered');
    } finally {
      await kid.context().close();
    }

    // Teacher: Progress for this assignment shows the student as started or done
    await page.goto(`/class/${classId}/progress/${clId}`);
    const row = page.locator('#lp-steps tbody tr').filter({ hasText: SMOKE.student.username });
    await expect(row, 'the student has a row on the assignment\'s Progress').toBeVisible();
    await expect(row.locator('.st-none'), 'the student is started or done, not "not started"').toHaveCount(0);
    await expect(row).toContainText(/Done|Started|In progress|\d+\/\d+/);
    await step(page, testInfo, 'progress shows the student');
  });
});
