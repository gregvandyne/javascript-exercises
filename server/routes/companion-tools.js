// Manipulatives and Figures AI in the Oomba chat (services/companion-tools.js; docs/decisions.md "Manipulatives and
// Figures AI in the chat (29 Nov)").
//   POST /api/companion/tools/start         a tool page's AI button ({ kind: 'board' | 'sheet', tool?, grade?, purpose?,
//                                           words? }): the teacher's request in the chat and the ask (or plan) card,
//                                           without the AI -> { ok, chat }
//   POST /api/companion/tools/act           a tap on a card ({ turnId, act: mkPlan | mkRedo | mkGo | mkItem | mkAssign |
//                                           mkClass | mkUndo, value }) -> { ok, chat }
//   GET  /api/companion/tools/job/:id       a job's card: its step rows, its time so far and the estimate
//   GET  /api/companion/tools/item/:kind/:id  a done card's preview: the board or the sheet read back now
// Teacher plan staff with the companion only (404 for anyone else); their own boards and worksheets only.
import { Router } from 'express';
import { rateLimit } from '../services/ratelimit.js';
import * as CO from '../services/companion.js';
import * as CT from '../services/companion-tools.js';

export const router = Router();
const body = req => (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body) ? req.body : {});
const may = async (req, res, next) => (req.user && (await CO.companionFor(req.user)) ? next() : res.status(404).json({ error: req.t('errors.api.notFound'), code: 'notFound' }));
const CODES = ['words', 'chatBusy', 'cap', 'needPick', 'off', 'gone', 'changedSince', 'notFound'];
const STATUS = { notFound: 404, chatBusy: 409, cap: 429, needPick: 400, off: 403, gone: 404, changedSince: 409 };
const fail = (req, res, r) => res.status(STATUS[r.code] || 400).json({ error: req.t(`js.companion-tools.err.${CODES.includes(r.code) ? r.code : 'other'}`), code: r.code });
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

router.post('/api/companion/tools/start', may, rateLimit('companion-tools-start', 60, 3600e3), async (req, res) => {
  const b = body(req), kind = b.kind === 'board' ? 'board' : b.kind === 'sheet' ? 'sheet' : '';
  if (!kind || !(await CT.on(req.user, kind))) return fail(req, res, { code: 'off' });
  const r = await CT.startFromPage(req.user, { kind, tool: str(b.tool, 40), words: str(b.words, 1000), purpose: str(b.purpose, 12), grade: str(b.grade, 4), lang: req.locale || 'en', t: req.t });
  return r.ok ? res.json({ ok: true, chat: await CO.dress(req.user, r.chat, req.t) }) : fail(req, res, r);
});
router.post('/api/companion/tools/act', may, rateLimit('companion-act', 300, 3600e3), async (req, res) => {
  const b = body(req);
  const r = await CT.act(req.user, str(b.turnId, 40), str(b.act, 20), str(b.value, 1000), req.locale || 'en');
  return r.ok ? res.json({ ok: true, chat: await CO.dress(req.user, r.chat, req.t) }) : fail(req, res, r);
});
router.get('/api/companion/tools/job/:id', may, rateLimit('companion-tools-view', 240, 60e3), async (req, res) => {
  const r = await CT.jobView(req.user, req.params.id);
  return r.ok ? res.json(r) : fail(req, res, r);
});
router.get('/api/companion/tools/item/:kind/:id', may, rateLimit('companion-tools-view', 240, 60e3), async (req, res) => {
  const r = await CT.itemView(req.user, req.params.kind, req.params.id, { lang: req.locale || 'en' });
  return r.ok ? res.json(r) : fail(req, res, r);
});
