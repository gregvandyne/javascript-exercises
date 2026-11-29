// How the smoke journeys take their step screenshots (helpers.js step), kept apart so the browser test that guards it
// (tests/unit/arithmetic-lab-start-tap-browser.test.js) takes them the same way.
//
// scale 'css': one image pixel per CSS pixel. With the phone project's device scale (iPhone 13: 3) Playwright's default
// ('device') captures at that scale, and afterwards Chromium sometimes routes the mouse into an out-of-process frame
// (every game: its frame is sandboxed, so it runs in its own process) at the point divided by 3. The click on Start
// at (66, 421) then lands at (22, 88) in the frame, on the heading: "<h2> intercepts pointer events" for the whole
// 30 s (docs/decisions.md "Arithmetic Lab Start on the phone smoke project"). Desktop (scale 1) never shows it.
export const SHOT = { scale: 'css' };
