// Reading fluency (services/reading-fluency.js; docs/decisions.md "Reading fluency (2 Dec 2026)"), behind READING_FLUENCY.
//   GET    /teach/reading-fluency[?class=&student=&passage=&edit=1]   the tool: pick a student and a passage, hand the device over (Start,
//                                                     Recording, Done), then review the marks, the numbers and the level
//   GET    /api/reading-fluency/passages              the teacher's passages
//   GET    /api/reading-fluency/starters              the starter passages (read-only, the same for every teacher)
//   POST   /api/reading-fluency/starters/:id/copy     Make a copy: a starter as the teacher's own passage, to edit
//   POST   /api/reading-fluency/passages              add one { title, text, source, fileName } (the text, never the file)
//   PATCH  /api/reading-fluency/passages/:id          { title, text }
//   DELETE /api/reading-fluency/passages/:id
//   POST   /api/reading-fluency/passages/:id/level    the passage's estimated levels (AI, kept on the passage)
//   POST   /api/reading-fluency/readings              save a reading { classId, studentId, passageId, seconds, transcript }
//   PATCH  /api/reading-fluency/readings/:id          the teacher's corrections { marks, attempted }
//   POST   /api/reading-fluency/readings/:id/levels   take the passage's level now it has one
//   DELETE /api/reading-fluency/readings/:id
//   GET    /api/reading-fluency/history/:classId/:studentId   the student's readings and charts
//   PUT    /api/reading-fluency/scale                 { scale: fp | lexile | atos | dra } (per teacher)
// With the flag off every one of these falls through to the site's normal 404, signed in or not, exactly as before the
// tool existed. The page alone may use the microphone (microphone=(self), docs/decisions.md "Reading fluency (2 Dec
// 2026)": the owner's exception to "loudness only") and run the speech model ('wasm-unsafe-eval' and a same-origin worker
// in its CSP); every other page keeps the site's headers.
import { Router } from 'express';
import { html, raw, jsonData } from '../views/html.js';
import { page, VERSION } from '../views/layout.js';
import { SITE_CSP } from '../app.js';
import { requireUser } from '../auth.js';
import * as RF from '../services/reading-fluency.js';
import { getClass } from '../services/schools.js';
import { asrAssets } from '../services/asr-assets.js';
import { hasModel } from '../builder/anthropic.js';
import { SCALES } from '../../public/js/reading-fluency-core.js';

export const router = Router();
export const PAGE = '/teach/reading-fluency';
/** This page's CSP: the site's, plus compiling the speech model's WebAssembly and its same-origin worker (read when asked:
 *  app.js imports this file). */
export const fluencyCsp = () => SITE_CSP.replace("script-src 'self'", "script-src 'self' 'wasm-unsafe-eval'") + "; worker-src 'self'";
/** This page's Permissions-Policy: the site's, with the microphone for this page only (never '*'). */
export const FLUENCY_POLICY = 'camera=(), microphone=(self), geolocation=(), payment=(), interest-cohort=()';
const PDFJS = '/vendor/pdfjs/4.10.38';
const STATUS = { notFound: 404, notStudent: 404, noPassage: 404, badTime: 400, emptyText: 400, tooLong: 413, usedText: 409, badScale: 400, tooMany: 429, noTranscript: 422 };

/** The speech model's worker runs under its own response's CSP, not the page's: it gets the page's (compiling the
 *  model's WebAssembly) while the tool is on, and the site's otherwise (app.js mounts this before the static files). */
export const WORKER = '/js/reading-fluency-worker.js';
export const workerCsp = (req, res, next) => { if (RF.fluencyOn()) res.set('Content-Security-Policy', fluencyCsp()); next(); };
/** Off: step aside (the site's 404). On: the rest of the route decides. */
const on = (req, res, next) => next(RF.fluencyOn() ? undefined : 'route');
const fail = (req, res, r) => res.status(STATUS[r.code] || 400).json({ error: req.t(`fluency.errors.${STATUS[r.code] ? r.code : 'notFound'}`), code: r.code });
const reply = (req, res, r) => (r.ok ? res.json(r) : fail(req, res, r));
/** An API for teachers the tool lets in (everyone else: the API's normal 404). */
const api = async (req, res, next) => ((await RF.fluencyFor(req.user)) ? next() : res.status(404).json({ error: req.t('errors.api.notFound') }));

router.get(PAGE, on, requireUser, async (req, res, next) => {
  const u = req.user, t = req.t;
  if (!(await RF.fluencyFor(u))) return next('route');
  const classes = await RF.classesFor(u);
  const want = { classId: typeof req.query.class === 'string' ? req.query.class : '', studentId: typeof req.query.student === 'string' ? req.query.student : '' };
  const pc = classes.find(c => c.id === want.classId), ps = pc && pc.students.find(s => s.id === want.studentId);
  // ?passage=<id>[&edit=1]: that passage picked (the Oomba chat's passage card: Open in Reading fluency, Edit); only the
  // teacher's own passage or a starter, and only their own opens in the editor
  const passages = await RF.passagesOf(u), starters = await RF.startersFor(u), wantP = typeof req.query.passage === 'string' ? req.query.passage : '';
  const own = passages.find(p => p.id === wantP), pp = own || starters.find(p => p.id === wantP);
  const data = {
    classes, passages, starters, scale: await RF.scaleOf(u), scales: SCALES, asr: asrAssets(), ai: hasModel(), pdfjs: PDFJS, v: VERSION,
    pick: { classId: pc ? pc.id : classes.length === 1 ? classes[0].id : '', studentId: ps ? ps.id : '', ...(pp ? { passageId: pp.id, edit: !!own && req.query.edit === '1' } : {}) }, limits: { words: RF.LIMITS.words, title: RF.LIMITS.title },
  };
  res.set({ 'Content-Security-Policy': fluencyCsp(), 'Permissions-Policy': FLUENCY_POLICY, 'Cache-Control': 'no-store' });
  const body = html`<div class="rf" id="rf">
    <header class="rf-head"><div><h1>${t('fluency.title')}</h1><p class="rf-lead">${t('fluency.lead')}</p></div>
      <div class="field rf-scale"><label for="rf-scale">${t('fluency.scale.label')}</label>
        <select class="input" id="rf-scale">${SCALES.map(s => html`<option value="${s}"${s === data.scale ? raw(' selected') : ''}>${t(`fluency.scale.${s}`)}</option>`)}</select>
        <span class="small muted">${t('fluency.scale.estimate')}</span></div></header>
    <div id="rf-app" class="rf-app"><p class="muted">${t('fluency.loading')}</p></div>
    <noscript><p class="notice warn">${t('fluency.noScript')}</p></noscript>
  </div>${jsonData('page-data', data)}`;
  await page(req, res, { title: t('fluency.title'), active: 'classes', body, head: raw(`<link rel="stylesheet" href="/css/reading-fluency.css?v=${VERSION}">`), scripts: ['/js/reading-fluency.js'] });
});

router.get('/api/reading-fluency/passages', on, api, async (req, res) => res.json({ ok: true, passages: await RF.passagesOf(req.user) }));
router.get('/api/reading-fluency/starters', on, api, async (req, res) => res.json({ ok: true, starters: await RF.startersFor(req.user) }));
router.post('/api/reading-fluency/starters/:id/copy', on, api, async (req, res) => reply(req, res, await RF.copyStarter(req.user, req.params.id)));
router.post('/api/reading-fluency/passages', on, api, async (req, res) => reply(req, res, await RF.addPassage(req.user, req.body || {})));
router.patch('/api/reading-fluency/passages/:id', on, api, async (req, res) => reply(req, res, await RF.updatePassage(req.user, req.params.id, req.body || {})));
router.delete('/api/reading-fluency/passages/:id', on, api, async (req, res) => reply(req, res, await RF.removePassage(req.user, req.params.id)));
router.post('/api/reading-fluency/passages/:id/level', on, api, async (req, res) => reply(req, res, await RF.estimatePassageLevel(req.user, req.params.id)));
router.post('/api/reading-fluency/readings', on, api, async (req, res) => reply(req, res, await RF.saveReading(req.user, req.body || {})));
router.patch('/api/reading-fluency/readings/:id', on, api, async (req, res) => reply(req, res, await RF.correctReading(req.user, req.params.id, req.body || {})));
router.post('/api/reading-fluency/readings/:id/levels', on, api, async (req, res) => reply(req, res, await RF.refreshLevels(req.user, req.params.id)));
router.delete('/api/reading-fluency/readings/:id', on, api, async (req, res) => reply(req, res, await RF.removeReading(req.user, req.params.id)));
router.put('/api/reading-fluency/scale', on, api, async (req, res) => reply(req, res, await RF.setScale(req.user, String((req.body || {}).scale || ''))));
router.get('/api/reading-fluency/history/:classId/:studentId', on, api, async (req, res) => {
  const scale = SCALES.includes(req.query.scale) ? req.query.scale : await RF.scaleOf(req.user);
  const h = await RF.historyOf(req.user, await getClass(String(req.params.classId)), String(req.params.studentId), scale);
  if (!h) return fail(req, res, { code: 'notFound' });
  res.set('Cache-Control', 'no-store').json({ ok: true, readings: h, charts: RF.chartsHtml(h, req.t, req.fmt) });
});
