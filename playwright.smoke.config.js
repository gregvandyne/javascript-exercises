// The post-deploy smoke test (docs/smoke-test.md): the 5 core journeys against a real, deployed site (SMOKE_BASE_URL),
// not the local test server of playwright.config.js. Run it with:
//   SMOKE_BASE_URL=https://oomba-staging.onrender.com npx playwright test -c playwright.smoke.config.js
// The signed-in journeys read SMOKE_TEACHER_USER / SMOKE_TEACHER_PASS, SMOKE_STUDENT_USER / SMOKE_STUDENT_PASS and
// SMOKE_CLASS (tests/smoke/helpers.js), and skip with a message when any is missing.
import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';

const BASE = (process.env.SMOKE_BASE_URL || '').replace(/\/+$/, '');
if (!BASE) throw new Error('Set SMOKE_BASE_URL to the site to test, e.g. SMOKE_BASE_URL=https://oomba-staging.onrender.com');
// A local Chromium (BRB_CHROMIUM) when there is one; in CI, the one `npx playwright install chromium` put in place.
const exe = process.env.BRB_CHROMIUM && fs.existsSync(process.env.BRB_CHROMIUM) ? process.env.BRB_CHROMIUM : '';

export default defineConfig({
  testDir: 'tests/smoke',
  outputDir: 'test-results',
  // A sleepy free-tier host (a cold start can take a minute) and real AI answers: generous, never tight.
  timeout: 240_000,
  expect: { timeout: 20_000 },
  retries: 1,
  // One at a time: the journeys share the smoke class (J3 assigns, J4 hosts) and the site is a real one.
  fullyParallel: false,
  workers: 1,
  // list for the log; JSON for the workflow's job summary (scripts/smoke-summary.js).
  reporter: [['list'], ['json', { outputFile: 'test-results/smoke-results.json' }]],
  use: {
    baseURL: BASE,
    browserName: 'chromium',
    launchOptions: exe ? { executablePath: exe } : {},
    screenshot: 'only-on-failure',
    // No traces: a trace records what was typed, the smoke accounts' passwords included (screenshots mask them).
    trace: 'off',
    locale: 'en-US',
    actionTimeout: 30_000,
    navigationTimeout: 90_000,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    // The iPhone 13's size, touch and user agent, in Chromium (the only browser the workflow installs).
    { name: 'phone', use: { ...devices['iPhone 13'], browserName: 'chromium' } },
  ],
});
