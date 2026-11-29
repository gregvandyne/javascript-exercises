// J1, public pages (docs/smoke-test.md): the signed-out pages a visitor lands on load with 200 and no console errors, the
// main teacher button is on the teacher pages, the demo videos exist, and nothing scrolls sideways on a 390 px phone.
import { test, expect } from '@playwright/test';
import { step, watchErrors } from './helpers.js';

const PAGES = ['/', '/teachers', '/teachers/live', '/parents', '/learn'];
// The main teacher button: "Start free trial" while paid plans are on, else "Create a teacher account".
const TEACHER_CTA = /Start free trial|Create a teacher account/i;
// The teacher pages, which carry that button (/parents and /learn speak to families and players).
const CTA_PAGES = new Set(['/', '/teachers', '/teachers/live']);
// Pages whose demo videos are checked (each has at least one).
const VIDEO_PAGES = new Set(['/', '/teachers', '/teachers/live', '/parents']);

test.describe('J1 public pages', () => {
  for (const path of PAGES) {
    test(`J1 ${path} loads cleanly`, async ({ page, request }, testInfo) => {
      const errors = watchErrors(page);
      const res = await page.goto(path, { waitUntil: 'load' });
      expect(res.status(), `${path} answers 200`).toBe(200);
      await expect(page.locator('main, #main').first()).toBeVisible();
      await page.waitForLoadState('networkidle').catch(() => {});
      await step(page, testInfo, `page ${path}`);

      if (CTA_PAGES.has(path)) {
        const cta = page.locator('a, button').filter({ hasText: TEACHER_CTA }).filter({ visible: true });
        await expect(cta.first(), 'the main teacher button ("Start free trial" or "Create a teacher account") is visible').toBeVisible();
      }

      if (VIDEO_PAGES.has(path)) {
        // A video's address: its src, its <source>s, or the data-video the page's player sets when it opens.
        const urls = await page.evaluate(() => [...new Set([
          ...[...document.querySelectorAll('video[src], video source[src]')].map(v => v.getAttribute('src')),
          ...[...document.querySelectorAll('[data-video]')].map(v => v.getAttribute('data-video')),
        ].filter(Boolean))]);
        expect(await page.locator('video').count(), `${path} has a <video>`).toBeGreaterThan(0);
        expect(urls.length, `${path} names at least one demo video`).toBeGreaterThan(0);
        for (const u of urls) {
          // The first byte only: proves the file is there without downloading it.
          const r = await request.get(new URL(u, page.url()).href, { headers: { Range: 'bytes=0-0' } });
          expect([200, 206], `the video ${u} exists`).toContain(r.status());
          expect(r.headers()['content-type'] || '', `the video ${u} is a video`).toMatch(/^video\//);
        }
      }

      // No sideways scroll at phone width (390 px), whichever project this is.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(300);
      const { scroll, client } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
      expect(scroll, `${path} has no horizontal scroll at 390 px (scrollWidth ${scroll}, clientWidth ${client})`).toBeLessThanOrEqual(client + 1);
      await step(page, testInfo, `page ${path} at 390`);

      expect(errors, `${path} has no console errors`).toEqual([]);
    });
  }
});
