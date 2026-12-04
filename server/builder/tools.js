// Tool executor shared by every provider (Claude and mock). Each tool returns
//   { ok, forModel: string, event?: [name, data] }
// forModel goes back to the model as the tool result; event is streamed to the Studio over SSE.
// write_game / edit_game always create a NEW version (history is never rewritten) after sanitize + static scan.
// Each tool starts its live build step (steps.js) before exec() streams its event, so the row comes before its card.
// Once the build's signal is aborted (time cap, game deleted, ban, a restart hand-off: runner.js), exec() refuses every
// tool and saveVersion() writes nothing, so no version can land after a build ended or was handed off.
import { config } from '../config.js';
import * as games from '../services/games.js';
import { sanitizeGameHtml, MAX_GAME_BYTES } from '../services/sanitize.js';
import { upgradeKitPins } from '../services/kit.js';
import { scanVersion } from '../services/scanner.js';
import { respectChoices } from '../services/stylelint.js';
import { cleanText } from '../services/textfilter.js';
import { signToken } from '../auth.js';
import * as snapshot from '../services/snapshot.js';
import { localeInfo, tFor } from '../i18n/index.js';
import { templateHtml, templateInfo, BUILDER_TEMPLATE_KEYS, CLASSROOM_TEMPLATE_KEYS, CANVAS_TEMPLATE_KEYS, FOCUS_TEMPLATE_KEYS } from './catalog.js';
import { NO_STEPS, cleanNote } from './steps.js';
import { stripLinks } from './search.js';
import * as autotest from './autotest.js';
import * as playthrough from '../services/playthrough.js';
import { WORLD_IDS, worldById, heroesOf, creaturesOf, creatureFor, heroFor, DEFAULT_WORLD } from './kit2.js';
import { ART2D_TEMPLATES, ART2D_WORLD_IDS, ART2D_CHARACTER_IDS, art2dWorld, art2dCharacter, art2dFriends, art2dMissing } from './art2d.js';
import { planArt2d, playFor, isActivity, canvasActivity } from './plan.js';
import { withActivityData } from '../services/canvaskit.js';
import { upgradeCanvas } from './activity-data.js';
import { withClassroomStyle, refreshClassroomStyle } from './templates/index.js';

// Templates the Builder may start from with start_from_template: the 2D kit templates, world3d (its own 3D starter)
// and oomba3d (the Kit 2 starter: a ready-made 3D world and hero, kit2.js), and the classroom activity starter "canvas"
// (Oomba Canvas: not in the cached tool list, the CANVAS RULES name it).
const STARTERS = [...new Set([...BUILDER_TEMPLATE_KEYS, ...CLASSROOM_TEMPLATE_KEYS, ...CANVAS_TEMPLATE_KEYS])];
// The classroom focus (config.arcade off): the classroom starters and the lesson starter only, never a kit template.
const FOCUS_STARTERS = [...FOCUS_TEMPLATE_KEYS, ...CANVAS_TEMPLATE_KEYS];
const startersNow = () => (config.arcade ? STARTERS : FOCUS_STARTERS);

const CATS = games.CATEGORY_KEYS;
/** A Studio preview link (signed, short-lived). lang: the builder's language, passed to the game as BRB.user.lang. */
// student: the Studio's "As a student" preview of a classroom activity (no teacher controls, no answer key: routes/games.js).
export const previewUrl = (version, game, userId, lang = null, student = false) => `/frame/${signToken({ v: version.id, g: game.id, u: userId, p: 1, ...(lang ? { l: lang } : {}), ...(student ? { st: 1 } : {}) })}`;
const plainIssues = report => (report.issues || []).map(i => `${i.level === 'fail' ? 'Must fix' : 'Check'}: ${i.message}`);
/** The same, with the scan's model-only details (e.g. which word matched): only ever in the model's tool result. */
const modelIssues = report => (report.issues || []).map(i => `${i.level === 'fail' ? 'Must fix' : 'Check'}: ${i.message}${i.detail ? ' ' + i.detail : ''}`);
/** What the playtest's probe (snapshot.js probeGame) and the kit's state say is wrong with a kit game's round. */
export function probeProblems(r, after = {}) {
  const out = [], p = r && r.probe;
  let st = null; try { st = after && after.state ? JSON.parse(after.state) : null; } catch { st = null; }
  if (st && st.game && st.scene === 'play' && st.controls !== 'none' && typeof st.inView === 'number' && st.inView < 2) out.push('The play picture (it becomes the game\'s cover) shows almost nothing but the ground and the hero. Put pickups, friends or props near the start, or frame the camera on them.');
  if (!p || p.error || !p.s1) return out;
  const { s0, s1 } = p, cell = s1.cell || 48, ended = p.scenes.some(x => /^(win|lose|goal)$/.test(x));
  if (!ended && (s1.controls !== 'none' || s1.total > 0) && s1.score === s0.score && s1.got === s0.got && p.moved < cell && /^(play|talk|countdown)$/.test(s1.scene)) out.push('In 25 s of play (holding right, jumping, answering every question) nothing happened: no points, no pickups and the hero did not move. Check the controls, the level and that the round can be won (controls: \'none\' means no hero movement: move the hero from code). If it is played some other way, play it through yourself in your head.');
  else if (!ended && s1.total > 0 && s1.got === 0) out.push(`In 25 s of play nothing was picked up (0 of ${s1.total}). Check the pickups can be reached from the start.`);
  if (p.scenes.includes('talk') && s1.scene === 'talk') out.push('The game was stuck in a story beat (scene "talk") at the end of the playtest: a gate or talk handler may never finish (on.gate should ask, open the gate, or return true / false).');
  if (p.covered) out.push(`The hero is hidden under the game's own ${p.covered} on screen. Keep your own pieces clear of the play area (below var(--ok-safe-top), or in a card at the bottom with the camera framed above it).`);
  return out;
}
/** The style lint's notes for the model (kit games only; they never block a version). */
// The creative-freedom guarantee (stylelint.js respectChoices): look notes the builder's own words asked for are dropped,
// and the rest of the look notes are worded as suggestions. requests: the builder's messages for this game.
export const styleTips = (report, requests = []) => respectChoices(report.lint || [], requests).map(l => (l.look ? `Look suggestion, skip it if the builder asked for this look (${l.code}): ${l.message}` : `${l.level === 'warn' ? 'Style' : 'Tip'} (${l.code}): ${l.message}`));

/** Apply exact find/replace edits. Each find must occur exactly once (in the text as it is when that edit runs). */
export function applyEdits(html, edits) {
  if (!Array.isArray(edits) || !edits.length) return { ok: false, error: 'edits must be a non-empty list of { find, replace }.' };
  if (edits.length > 60) return { ok: false, error: 'Too many edits in one go (max 60). Use write_game for big changes.' };
  let out = String(html);
  for (let i = 0; i < edits.length; i++) {
    const e = edits[i] || {};
    if (typeof e.find !== 'string' || typeof e.replace !== 'string') return { ok: false, error: `Edit ${i + 1}: find and replace must both be text.` };
    if (!e.find) return { ok: false, error: `Edit ${i + 1}: find is empty.` };
    const n = out.split(e.find).length - 1;
    if (n === 0) return { ok: false, error: `Edit ${i + 1}: the find text was not found in the current game. Copy it exactly (spaces and quotes too), or include more surrounding text.` };
    if (n > 1) return { ok: false, error: `Edit ${i + 1}: the find text appears ${n} times. Include more surrounding text so it appears exactly once.` };
    const at = out.indexOf(e.find);
    out = out.slice(0, at) + e.replace + out.slice(at + e.find.length);
  }
  return { ok: true, html: out };
}

/** ctx: { user, gameId, emit(name, data), state, locale, steps?, signal?, requests? (the builder's own messages: the style check respects them), plan? (the setup steps' choices, a game's first build: plan.js) } — state.scanFails counts failed scans this turn. */
export async function toolbox(ctx) {
  const steps = ctx.steps || NO_STEPS;
  const game = async () => await games.getGame(ctx.gameId);
  const saved = async () => { const g = await game(); return g && g.current_version_id ? await games.getVersion(g.current_version_id) : null; };
  // A first build from the Oomba chat (plan.chat, docs/decisions.md "Builder in the chat: audit 4 fixes"): a starter is
  // a draft, not a saved version, until the Builder's first save, so the teacher's Version 1 is the game made for them
  // (it was the bare starter, an unrelated "Equivalent fractions" activity, and the chat's game became Version 2).
  // edit_game works on the draft; a draft never saved is saved at the end as before (flushDraft, agent.js).
  const draftOn = !!(ctx.plan && ctx.plan.chat === true);
  let draft = null;
  const current = async () => (await saved()) || draft;
  // A build from the Oomba chat (ctx.one; docs/decisions.md "Builder in the chat and Studio: audit 5 fixes") makes ONE
  // version, however many times the Builder saves: its first save adds it, and every later save of the same build (the
  // automatic playtest's fix rounds, a second edit) replaces it, so a first build is "Version 1 of 1" and each change
  // adds exactly one. Before, the real Builder (claude.js) saved its edit and then each fix round, so the first build
  // showed "Version 2 of 2" (or "3 of 3") while the stand-in, which saves once, showed 1. ctx.base: the newest version
  // number when this build was charged (none yet: 0). A version that was published, sent for a check or reviewed meanwhile is kept.
  const buildVersion = async () => {
    if (!ctx.one) return null;
    const g = await game(), v = await saved();
    if (!g || !v || v.number <= (Number(ctx.base) || 0) || v.id === g.published_version_id || v.id === g.pending_version_id) return null;
    return (v.review_status || 'none') === 'none' ? v : null;
  };

  const stopped = () => !!(ctx.signal && ctx.signal.aborted);
  // A classroom activity's skill check (skill.js): the teacher's words (the setup's topic and their messages) and the
  // version this build started from, so its problems are checked against what was asked (regrouping, the digits).
  const base0 = await current();
  const skillCtx = () => {
    const tp = ctx.plan && ctx.plan.topic;
    const topic = tp ? (tp.text || (tp.id ? tFor('en')(`buildSetup.canvas.topics.${tp.id}`) : '')) : '';
    return { requests: Array.isArray(ctx.requests) ? ctx.requests : [], topic: String(topic || ''), before: base0 ? base0.html : null };
  };
  // A build from the setup steps that draws the 2D art (ctx.plan, plan.js planArt2d): the world and the characters they
  // picked. start_from_template starts with exactly these, and no version of this build is saved without them: the
  // model can never swap the picked animals for the kit's own characters.
  const planned = planArt2d(ctx.plan);
  // The plan's "How will it be played?" (plan.js playFor): Live sets state.wantsLive, one screen or on my own clears it,
  // and state.play remembers that it was answered, so the live-or-closed question is never asked again (ask_user).
  if (ctx.plan && ctx.state) playFor(ctx.state, ctx.plan);
  const plannedCast = () => (planned ? [planned.hero, ...planned.friends].filter(Boolean) : []);
  const plannedStart = () => `start_from_template with template "runner" or "catch"${planned.world ? `, world "${planned.world}"` : ''}${planned.hero ? `, sprite "${planned.hero}"` : ''}${planned.friends.length ? ` and friends ${JSON.stringify(planned.friends)}` : ''}`;
  async function saveVersion(rawHtml, notes, { evenIfStopped = false } = {}) {
    // Checked here, not only in exec(): start_from_template awaits the template files before it saves.
    if (stopped() && !evenIfStopped) return { ok: false, forModel: 'Stopped.', stop: true };
    const g0 = await game(); if (!g0 || g0.status === 'deleted') return { ok: false, forModel: 'The game was deleted.', stop: true };
    if (typeof rawHtml !== 'string' || rawHtml.trim().length < 20) return { ok: false, forModel: 'The game was empty. Send the complete game document.' };
    // The classroom look (templates/classroom-style.css): a <!--CLASSROOM_STYLE--> marker becomes the current shared block.
    rawHtml = withClassroomStyle(rawHtml);
    // ...and a game carrying an earlier shipped style 2 block, unchanged, gets the current one (readable buttons in every
    // state; templates/index.js refreshClassroomStyle), as an older classroom activity moves to the newest Canvas below.
    rawHtml = refreshClassroomStyle(rawHtml) || rawHtml;
    if (Buffer.byteLength(rawHtml) > MAX_GAME_BYTES) return { ok: false, forModel: 'The game is bigger than 2 MB. Make it smaller.' };
    if (planned) {
      const missing = art2dMissing(rawHtml, planned);
      if (missing.length) return { ok: false, forModel: `Not saved: the builder picked ${plannedCast().length ? `these characters for their 2D game (${plannedCast().join(', ')})` : 'a 2D world'} in the setup steps, and every version of this build must draw them with the 2D art, never the kit's own characters. Problems: ${missing.join('; ')}. ${(await current()) && art2dMissing((await current()).html, planned).length === 0 ? 'Keep the CONFIG lines world, hero2d and friends2d and the 2D art tags of the current version exactly as they are (edit_game on other lines).' : `Call ${plannedStart()}, then make it theirs with edit_game.`}` };
    }
    // A classroom activity (Oomba Canvas): its answer key must pass the kit's self-test (autotest.js canvasSelfTest), or
    // the version is not saved at all, so a broken activity can never be shared or published.
    // ...on the newest Oomba Canvas: an activity made on an older kit moves to it whenever the Builder saves it (only the
    // pinned tag changes, and only when the newest kit takes its data: activity-data.js upgradeCanvas), as the Oomba Kit's
    // patch releases do below.
    rawHtml = upgradeCanvas(rawHtml) || rawHtml;
    const canvas = autotest.canvasSelfTest(rawHtml);
    if (canvas && !canvas.ok) return { ok: false, forModel: `Not saved: the classroom activity's self-test failed. ${autotest.canvasProblemsText(canvas)}. Fix the data in the oc-activity block (PROBLEMS or GEN; see the CANVAS RULES) and save again. Never write a checker of your own for a standard tool.` };
    // a game on a patched kit version (kit.js KIT_PATCHES) moves to the patch release whenever the Builder saves it
    const { html, removed } = sanitizeGameHtml(upgradeKitPins(rawHtml.replace(/^\s*<!doctype[^>]*>/i, '')));
    const report = scanVersion(html);
    // Shown on the version card: no links or site names (the model may have read web pages), nothing the filter refuses.
    const n0 = cleanNote(stripLinks(notes), 200);
    const note = (n0 && cleanText(n0, 200).ok && n0) || 'New version';
    const mine = await buildVersion();
    const v = mine
      ? await games.replaceVersion(mine.id, html, { notes: note, safetyStatus: report.status, safetyReport: report, replay: true })
      : await games.addVersion(ctx.gameId, html, { notes: note, createdBy: ctx.user.id, safetyStatus: report.status, safetyReport: report });
    draft = null;
    // The safety program (not AI) ran, and the version is saved. k (flag/fail): how many things it listed at that level.
    const listed = (report.issues || []).filter(i => i.level === report.status).length;
    steps.start('check', { st: report.status, v: v.number, ...(listed ? { k: listed } : {}) });
    const g = await game();
    const event = ['version', { id: v.id, number: v.number, notes: v.notes, status: report.status, issues: plainIssues(report), preview: previewUrl(v, g, ctx.user.id, ctx.locale), created_at: v.created_at }];
    let forModel = `Saved as version ${v.number}. Safety scan: ${report.status}.`;
    if (removed.length) forModel += ` The platform removed: ${[...new Set(removed)].join(', ')}.`;
    if (report.status === 'fail') {
      ctx.state.scanFails = (ctx.state.scanFails || 0) + 1;
      forModel += ` The safety scan FAILED, so this version cannot be shared. Problems: ${modelIssues(report).join(' ')} Fix every problem now with edit_game or write_game.`;
      return { ok: false, forModel, event, version: v, report };
    }
    if (report.status === 'flag') forModel += ` Please also look at: ${modelIssues(report).join(' ')}`;
    const tips = styleTips(report, ctx.requests);
    if (tips.length) forModel += ` The style check (the game still works; fix these so it looks and plays like a first-party Oomba game, but the builder's own choices always win: never undo a colour, character, creature, theme or plain look they asked for): ${tips.join(' ')}`;
    // A classroom activity's skill check (skill.js): saved, but fix it before finishing (the playtest lists it too)
    if (canvas) { const sk = autotest.canvasSkillText(html, skillCtx()); if (sk) forModel += ` Skill check (fix this now, before you finish): ${sk}`; }
    return { ok: true, forModel, event, version: v, report };
  }

  const tools = {
    ask_user(input) {
      // Shown in the chat: links and site names removed, and nothing the text filter refuses (personal details, rude words).
      const question = stripLinks(String((input && input.question) || '')).trim().slice(0, 200);
      const options = (Array.isArray(input && input.options) ? input.options : []).map(o => stripLinks(String(o)).trim().slice(0, 48)).filter(o => o && cleanText(o, 48).ok).slice(0, 8);
      if (!question) return { ok: false, forModel: 'ask_user needs a question.' };
      if (!cleanText(question, 200).ok) return { ok: false, forModel: 'That question was not shown: it had personal details, contact details or words that are not allowed. Never ask for personal details. Ask again in your own simple words.' };
      // The live-or-closed question (its live option names "Oomba Live") when the setup steps already answered it.
      if (ctx.state && ctx.state.play && options.some(o => /oomba live/i.test(o))) return { ok: false, forModel: `That question was not shown: the builder already answered how it is played in the setup steps (${ctx.state.play.how === 'live' ? 'LIVE with Oomba Live: make it live-ready with the LIVE RULES' : ctx.state.play.how === 'screen' ? 'on one screen: not a live game, a closed world' : 'on my own: not a live game, a closed world'}). Do not ask whether it should be live or closed: build it as they chose.` };
      steps.start('ask');
      return { ok: true, forModel: 'The question is on screen. Stop now and wait for the builder to answer.', event: ['ask', { question, options }], stop: true };
    },
    async write_game(input) { // db-async: awaited (exec takes a promise)
      return await saveVersion(input && input.html, input && input.notes);
    },
    async edit_game(input) { // db-async: awaited (exec takes a promise)
      const cur = await current();
      if (!cur) return { ok: false, forModel: 'There is no game yet. Use write_game to build the whole game first.' };
      const r = applyEdits(cur.html, input && input.edits);
      if (!r.ok) return { ok: false, forModel: `No changes were made. ${r.error}` };
      if (r.html === cur.html) return { ok: false, forModel: 'Those edits did not change anything.' };
      return await saveVersion(r.html, input && input.notes);
    },
    async set_game(input) { // db-async: awaited (exec takes a promise)
      input = input || {}; const fields = {}; const problems = [];
      const text = (k, v, max) => { if (v === undefined || v === null || v === '') return; const c = cleanText(String(v), max); if (c.ok && c.value) fields[k] = c.value; else problems.push(`${k} was not allowed`); };
      text('title', input.title, 60); text('description', input.description, 600);
      if (input.tags !== undefined) text('tags', (Array.isArray(input.tags) ? input.tags : String(input.tags).split(',')).map(t => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 8).join(','), 200);
      if (input.icon) { const ic = String(input.icon).trim(); if (/^\p{Extended_Pictographic}/u.test(ic) && [...ic].length <= 4 && !/[a-z0-9]/i.test(ic)) fields.icon = ic; else problems.push('icon must be one emoji'); }
      if (input.category) { if (CATS.includes(input.category)) fields.category = input.category; else problems.push('unknown category'); }
      if (input.orientation) { if (games.ORIENTATIONS.includes(input.orientation)) fields.orientation = input.orientation; else problems.push('orientation must be any, portrait or landscape'); }
      if (input.players !== undefined) fields.players_max = Math.max(1, Math.min(8, Math.round(+input.players || 1)));
      if (input.cover && games.COVERS.includes(input.cover)) fields.cover = input.cover;
      if (!Object.keys(fields).length) return { ok: false, forModel: `Nothing was changed. ${problems.join('; ')}` };
      const g = await games.updateMeta(ctx.gameId, fields);
      steps.start('name', { title: fields.title, icon: fields.icon });
      const out = { title: g.title, icon: g.icon, description: g.description, category: g.category, tags: g.tags, orientation: g.orientation, players_max: g.players_max, cover: g.cover };
      return { ok: true, forModel: `Game details saved.${problems.length ? ' Skipped: ' + problems.join('; ') + '.' : ''}`, event: ['meta', out] };
    },
    // Play the current version at phone size like a real player would, and show the model what happened:
    // a picture of the title screen, a picture two seconds after tapping Play, errors, and layout problems; then the
    // same two moments on every device (phone and tablet, portrait and landscape, desktop) as two contact sheets, with
    // the layout problems found at each size (snapshot.js VIEWS).
    async playtest_game() {
      const cur = await saved(); const g = await game();
      if (!cur) return { ok: false, forModel: draft ? 'The starter is not saved yet: make it theirs with edit_game first (that saves version 1), then playtest.' : 'There is no game yet. Build it with write_game first.' };
      // The AI really asked for a playtest, so it gets a row; without screenshots that row says it couldn't run
      // (ok:false) and never claims a test happened. shown: the failure is on the card (the next round reads it).
      const row = steps.start('playtest', { v: cur.number });
      if (!snapshot.enabled()) { steps.info({ ok: false }, row); return { ok: false, shown: true, forModel: 'Playtesting is not available on this server right now. Re-read the game carefully instead.' }; }
      const orientation = g.orientation === 'landscape' ? 'landscape' : 'portrait';
      let r;
      try {
        r = await snapshot.runGame(cur.html, { size: 'phone', orientation, lang: ctx.locale || 'en', dir: localeInfo(ctx.locale || 'en').dir, title: g.title, scale: 1, quality: 62, titleMs: 1500, playMs: 2500, probe: true, views: true });
      } catch (e) {
        steps.info({ ok: false }, row);
        // The screenshot worker is down or busy: say so, rather than blame the game.
        if (e.workerDown) return { ok: false, shown: true, forModel: 'Playtesting is not available on this server right now. Re-read the game carefully instead.' };
        return { ok: false, shown: true, forModel: `The playtest could not run (${String(e.message || e).split('\n')[0]}). The game may freeze or loop forever while loading: check the start-up code.` };
      }
      const a = r.after || {}, b = r.before || {};
      const problems = [];
      if (r.errors.length) problems.push(`Errors while playing: ${r.errors.join(' | ')}`);
      if (b.sideways || a.sideways) {
        const wide = [...new Set([...(b.wide || []), ...(a.wide || [])])];
        problems.push(`Something is wider than the phone screen (${orientation === 'landscape' ? 844 : 390}px), so a phone zooms the whole game out and everything looks tiny.${wide.length ? ` Sticking out: ${wide.join('; ')}.` : ''} Keep every element inside the screen (max-width:100%, sizes from the screen size, overflow:hidden on the page).`);
      }
      const off = [...new Set([...(b.offscreenText || []), ...(a.offscreenText || [])])];
      if (off.length) problems.push(`Text past the screen edge: ${off.map(x => `"${x}"`).join(', ')}.`);
      const small = [...new Set([...(b.smallButtons || []), ...(a.smallButtons || [])])];
      if (small.length) problems.push(`Buttons smaller than 40px (hard for small fingers): ${small.map(x => `"${x}"`).join(', ')}.`);
      if (!a.testHook) problems.push('window.__brbTest is missing (add state() and start(), see the Game Contract).');
      else if (a.state && /"game":false/.test(a.state)) problems.push('This Oomba Kit game never registered its test hooks: call Oomba.test({ state: () => ({...}), start: () => ... }) so the playtest can start a round and read the game state.');
      problems.push(...probeProblems(r, a));
      // Every device: the same problems at each size become problems to fix, named by the device.
      const views = Array.isArray(r.views) ? r.views : [];
      for (const v of views) {
        const found = [...new Set([...(v.title || []).map(x => `title screen: ${x}`), ...(v.play || []).map(x => `playing: ${x}`)])];
        if (found.length) problems.push(`On ${v.label.toLowerCase()} (${v.width}x${v.height}): ${found.slice(0, 5).join('; ')}.`);
      }
      const tips = styleTips(scanVersion(cur.html), ctx.requests);
      const sheets = [r.sheetTitle, r.sheetPlay].filter(Boolean);
      steps.info({ pics: (r.title ? 1 : 0) + (r.play ? 1 : 0) + sheets.length, probs: problems.length }, row);
      const size = orientation === 'landscape' ? '844x390 landscape' : '390x700 portrait';
      const text = [
        `Playtest of version ${cur.number} on a phone (${size}), in the builder's language.`,
        `Picture 1: the title screen after 1.5 seconds. Then I ${r.started || 'could not find anything to tap'}. Picture 2: 2.5 seconds later.`,
        sheets.length ? `Pictures 3${sheets.length > 1 ? ' and 4' : ''}: the title screen${sheets.length > 1 ? ' and the game after starting' : ''} on every device, side by side: ${views.map(v => `${v.label.toLowerCase()} ${v.width}x${v.height}`).join(', ')}. Each was made by resizing the window, as turning a tablet does, so the game must lay itself out again on a resize. Tablets (portrait and landscape) are what most kids play on: check them as carefully as the phone.` : '',
        a.state ? `__brbTest.state() after starting: ${a.state}` : '',
        problems.length ? `Problems found:\n- ${problems.join('\n- ')}` : 'No errors or layout problems were detected.',
        r.probe && !r.probe.error && r.probe.s1 ? `Then I played on for about 25 s of game time (holding right, jumping, answering each question with the first answer left, pressing the game's own buttons and 1-4 in turn): scenes ${r.probe.scenes.join(' → ')}; score ${r.probe.s0.score} → ${r.probe.s1.score}; picked up ${r.probe.s1.got} of ${r.probe.s1.total}.` : '',
        r.kitWarnings && r.kitWarnings.length ? `Oomba Kit warnings (the game runs, but each is a mistake to fix):\n- ${r.kitWarnings.join('\n- ')}` : '',
        tips.length ? `Style check:\n- ${tips.join('\n- ')}` : '',
        `Now look at ${sheets.length ? 'every picture, every device' : 'both pictures'} like a picky player and art director: Is it clear what to do? Does it look polished and fun, with a real`,
        'background, characters with personality and a tidy HUD? Is anything blank, overlapping, cut off, too small, misaligned, stretched or ugly',
        'on any device (a tablet in portrait or landscape too, not just the phone)? Did the game actually start? Fix every real problem with',
        'edit_game (then playtest again), or say it looks good and carry on.',
      ].filter(Boolean).join('\n');
      const img = buf => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: buf.toString('base64') } });
      const content = [{ type: 'text', text }, img(r.title), ...(r.play ? [img(r.play)] : []), ...sheets.map(img)];
      return { ok: true, forModel: content, event: ['playtest', { version: cur.number, problems: problems.length }] };
    },
    // A ready-made game saved as a new version on the server, so the model does not have to write it out.
    async start_from_template(input) {
      const key = String((input && input.template) || '');
      if (!startersNow().includes(key)) return { ok: false, forModel: STARTERS.includes(key) ? `Not available: the Builder makes classroom games now (no Oomba Kit, no 3D, no sprites). Start from one of the classroom starters: ${FOCUS_TEMPLATE_KEYS.join(', ')}.` : `Unknown template. Use one of: ${startersNow().join(', ')}.` };
      // The Kit 2 starter needs a shipped world and one of that world's characters: an invented name is refused with the
      // real names, so the model never guesses.
      let k2 = null;
      if (key === 'oomba3d') {
        const kept = (ctx.state && ctx.state.kit2) || {};
        const world = String((input && input.world) || kept.world || DEFAULT_WORLD), w = worldById(world);
        if (!w) return { ok: false, forModel: `There is no 3D world called "${world.slice(0, 40)}". The worlds are: ${WORLD_IDS.join(', ')}.` };
        const asked = String((input && input.hero) || (kept.world === world ? kept.hero : '') || ''), heroes = heroesOf(world).map(h => h.id), animals = creaturesOf(world).map(c => c.id);
        if (asked && animals.includes(asked) && !heroes.includes(asked)) return { ok: false, forModel: `The ${asked} cannot be the hero (it has no walk, it only hops): make it the companion instead (companion: "${asked}") and pick a hero from: ${heroes.join(', ')}.` };
        if (asked && !heroes.includes(asked)) return { ok: false, forModel: `${w.id} has no character called "${asked.slice(0, 40)}". Its characters are: ${heroes.join(', ')}. There are no others: pick one of these.` };
        // An animal friend: one of this world's own creatures, never an invented one.
        const friend = String((input && input.companion) || (kept.world === world ? kept.companion : '') || '');
        if (input && input.companion && !creatureFor(world, friend)) return { ok: false, forModel: animals.length ? `${w.id} has no animal called "${friend.slice(0, 40)}". Its animals are: ${animals.join(', ')}. There are no others: pick one of these, or leave companion out.` : `${w.id} has no animals yet, so it cannot have a companion. Leave companion out (and tell the builder kindly), or use a world that has animals.` };
        k2 = { world, hero: heroFor(world, asked), ...(creatureFor(world, friend) ? { companion: creatureFor(world, friend) } : {}) };
      }
      // A 2D template with the 2D art (art2d.js): a world drawn in 2D and a sprite hero or animal, asked for here or
      // picked earlier in the chat. An invented name is refused with the real names; a template that does not draw the
      // worlds yet starts as it always did.
      let a2 = null;
      if (planned && !ART2D_TEMPLATES.includes(key)) return { ok: false, forModel: `Not started: the builder picked ${plannedCast().length ? `these characters for their 2D game (${plannedCast().join(', ')})` : 'a 2D world'} in the setup steps, and only "runner" and "catch" draw them. Call ${plannedStart()}.` };
      if (key !== 'oomba3d' && key !== 'world3d') {
        const kept = (ctx.state && ctx.state.art2d) || {};
        let world = String((input && input.world) || kept.world || ''), hero = String((input && (input.sprite || input.hero)) || kept.hero || '');
        if (ART2D_TEMPLATES.includes(key)) {
          if (world && !art2dWorld(world)) return { ok: false, forModel: `There is no 2D world called "${world.slice(0, 40)}". The 2D worlds are: ${ART2D_WORLD_IDS.join(', ')}.` };
          if (hero && !art2dCharacter(hero)) return { ok: false, forModel: `There is no sprite hero or animal called "${hero.slice(0, 40)}". They are: ${ART2D_CHARACTER_IDS.join(', ')}. There are no others: pick one of these, or leave hero out for the kit's own characters.` };
          // friends: more sprite heroes and animals who are in the game beside the hero (CONFIG.friends2d)
          const asked2 = Array.isArray(input && input.friends) ? input.friends.map(String) : kept.friends || [], unknown = asked2.filter(id => !art2dCharacter(id));
          if (unknown.length) return { ok: false, forModel: `There is no sprite hero or animal called "${unknown[0].slice(0, 40)}". They are: ${ART2D_CHARACTER_IDS.join(', ')}. There are no others: take it out of friends.` };
          let friends = art2dFriends(asked2, hero).map(f => f.id);
          // A setup plan's build: its world and every character picked are in, whatever the call left out. The model may
          // pick which of them is the player; anyone else is a friend, and friends it added stay after them.
          if (planned) {
            const cast = plannedCast(), lead = cast.includes(hero) ? hero : planned.hero || hero;
            world = planned.world || world; hero = lead;
            friends = art2dFriends([...cast, ...asked2], lead).map(f => f.id);
          }
          if (world || hero || friends.length) a2 = { world, hero, ...(friends.length ? { friends } : {}) };
        }
      }
      const [{ html, fallback }, info] = await Promise.all([templateHtml(key, k2 || a2 || undefined), templateInfo(key)]);
      if (fallback) return { ok: false, forModel: 'That template is not available right now. Write the game with write_game instead.' };
      if (stopped()) return { ok: false, forModel: 'Stopped.', stop: true };   // stopped while the files were read
      steps.start('template');
      const startNote = (input && input.notes) || `Started from ${k2 ? worldById(k2.world).name : info ? info.title : key}`;
      let r;
      if (draftOn && !(await saved())) {
        draft = { id: null, number: 0, draft: true, game_id: ctx.gameId, html, notes: startNote };
        if (k2 && ctx.state) ctx.state.kit2 = k2;
        r = { ok: true, forModel: `Started from ${info ? info.title : key}, NOT saved as a version yet: it is only the starting point, and your first save is version 1 (never leave the starter's own example content in it).` };
      } else r = await saveVersion(html, startNote);
      if (k2 && r.version && ctx.state) ctx.state.kit2 = k2;   // remembered: the next turns are Kit 2 turns
      if (r.ok && a2) r.forModel += ` It draws ${a2.world ? `the 2D world ${a2.world}` : 'the kit\'s own world'}${a2.hero ? ` with the sprite ${a2.hero} as the hero` : ''}${a2.friends ? ` and ${a2.friends.length} friend${a2.friends.length > 1 ? 's' : ''} in the game too (CONFIG.friends2d: ${a2.friends.join(', ')})` : ''} (CONFIG.world, CONFIG.hero2d, CONFIG.friends2d and the 2D art tags, see the 2D ART RULES): keep those lines and tags.`;
      else if (r.ok && !k2 && input && input.world && !ART2D_TEMPLATES.includes(key) && key !== 'world3d') r.forModel += ` This template does not draw the 2D worlds yet (only ${ART2D_TEMPLATES.join(' and ')} do): tell the builder so in one short sentence and give it the theme with the kit's own looks.`;
      if (r.ok && k2) r.forModel += ` It is the Kit 2 starter in the 3D world ${k2.world} ${worldById(k2.world).version} with the hero ${k2.hero}${k2.companion ? ` and the animal friend ${k2.companion} (CONFIG.companion)` : ''}: a finished game on Oomba3D (not on the Oomba Kit, not world3d). Now, in this same turn, make it theirs with edit_game, following the KIT 2 RULES (they are in your instructions from the next step on): CONFIG (title, hero, companion, outfit, time, weather, steps), QUESTIONS in the builder's language, and LAYOUT / buildWorld() with pieces of ${k2.world} only. This world's pieces: ${worldById(k2.world).pieces.map(p => p.id).join(', ')}. Then playtest.`;
      else if (r.ok && CANVAS_TEMPLATE_KEYS.includes(key)) r.forModel += ' It is the classroom activity starter on Oomba Canvas (not the Oomba Kit: the KIT RULES do not apply). Now make it theirs with edit_game on its oc-activity JSON block only, following the CANVAS RULES: config (lang, support, count), task (title, say), problems or gen for the tool, and steps / hints lines only if they add something. The kit draws it and checks every answer; every version must pass its self-test.';
      else if (r.ok && CLASSROOM_TEMPLATE_KEYS.includes(key)) r.forModel += ` It is ${info ? info.title : key}, a classroom starter: plain HTML for the classroom board and phones, not on the Oomba Kit (the KIT RULES do not apply to it). Now make it theirs with edit_game: lines of its CONFIG block (teams, numbers; CONFIG.lang is the language their content is written in), its content list (QUESTIONS, CATEGORIES, ITEMS, CARDS, PAIRS or WORD_LIST), its <title>, and the WORDS table only where a word should change (every language). Keep its big type, its keyboard and clicker keys and its Sound and Full screen buttons, and follow the CLASSROOM RULES.`;
      else if (r.ok) r.forModel += key === 'world3d'
        ? ' It is the 3D starter (no Oomba Kit). Now, in this same turn, replace its EXAMPLE world with the world the builder asked for (buildWorld, makeHero, SPAWN, onPickup, CONFIG and the I18N words in every language), following the 3D RULES, then playtest.'
        : ` It is ${info ? info.title : key}, an Oomba Kit game. Now make it theirs with edit_game: change lines of its CONFIG block (one key per line: title, the hero and cast as character specs, the biome, numbers, item lists), its content lists, and the WORDS table (every language you change), following the KIT RULES.`;
      return r;
    },
    test_notes(input) {
      const list = (Array.isArray(input && input.checklist) ? input.checklist : []).map(s => String(s).trim().slice(0, 140)).filter(Boolean).slice(0, 8);
      if (!list.length) return { ok: false, forModel: 'checklist must list a few things to try.' };
      steps.start('notes');
      return { ok: true, forModel: 'Shown to the builder.', event: ['notes', { checklist: list }] };
    },
  };

  /** The automatic playtest of the current version (autotest.js), run by the platform, never by the model: a row of its
   *  own ('autotest', with the problems it found), and the report. -> { ran: false } when it can't run here (screenshots
   *  off, the worker down, the build stopped), else { ran: true, version, ...buildReport() }.
   *  opts.playthrough (default on): then also play it all the way through (services/playthrough.js), keep that result on
   *  the version (publishing needs a pass) and add a failure to the report. */
  async function autoPlaytest(opts = {}) {
    const cur = await saved(), g = await game();
    if (!cur || !g || stopped()) return { ran: false };
    if (!autotest.hooks.raw && !snapshot.enabled()) return { ran: false };
    const row = steps.start('autotest', { v: cur.number });
    const perf = ctx.perf || null, t0 = Date.now();
    let raw;
    try {
      raw = autotest.hooks.raw ? await autotest.hooks.raw(cur.html, cur)
        : await snapshot.autoplayGame(cur.html, { orientation: g.orientation === 'portrait' ? 'portrait' : 'landscape', lang: ctx.locale || 'en', dir: localeInfo(ctx.locale || 'en').dir, title: g.title });
    } catch (e) {
      // The screenshot worker is down or busy: not the game's fault, so no report at all.
      if (e && e.workerDown) { steps.info({ ok: false }, row); return { ran: false }; }
      raw = { failed: String((e && e.message) || e).split('\n')[0] };
    }
    if (perf) { perf.tests++; perf.testMs += Date.now() - t0; }
    if (stopped()) return { ran: false };
    let pt = null;
    if (opts.playthrough !== false && !raw.failed && playthrough.available()) {
      const t1 = Date.now();
      pt = await playthrough.play(cur.html, { orientation: g.orientation, lang: ctx.locale || 'en', dir: localeInfo(ctx.locale || 'en').dir, title: g.title });
      if (perf) { perf.plays++; perf.playMs += Date.now() - t1; }
      if (stopped()) return { ran: false };
      await playthrough.record(cur.id, pt);
    }
    const rep = autotest.buildReport(raw, { html: cur.html, version: cur.number, playthrough: pt, skill: skillCtx() });
    steps.info({ probs: rep.problems.length }, row);
    ctx.emit('playtest', { version: cur.number, problems: rep.problems.length, auto: true, ...(pt && pt.code !== 'busy' ? { played: pt.ok ? (pt.endless ? 'endless' : 'pass') : 'fail' } : {}), ...(rep.facts.views && rep.facts.views.length ? { views: rep.facts.views } : {}) });
    return { ran: true, version: cur.number, ...rep };
  }

  /**
   * A setup plan's build that drew the 2D art and ended with no version (the model kept refusing or failing, or the time
   * ran out): the server saves the plan's own template (runner, or catch for a catching game) with the world and every
   * character picked, as a normal version, so a child never ends up with no game. Called by agent.js once the provider
   * is done (also after a time-out). -> the saveVersion result (its 'version' event already sent), or null.
   */
  async function planFallback() {
    // A classroom activity's plan (Oomba Canvas): the activity starter with the plan's topic, help and way of playing.
    if (ctx.plan && isActivity(ctx.plan)) {
      const { html, fallback } = await templateHtml('canvas');
      if (fallback) return null;
      steps.start('template');
      const r = await saveVersion(withActivityData(html, canvasActivity(ctx.plan, tFor(ctx.locale || 'en'))), 'Started your classroom activity', { evenIfStopped: true });
      if (r.event) ctx.emit(r.event[0], r.event[1]);
      return r;
    }
    if (!planned) return null;
    const { html, fallback } = await templateHtml(planned.template, { world: planned.world, hero: planned.hero, friends: planned.friends });
    if (fallback) return null;
    steps.start('template');
    const r = await saveVersion(html, 'Started with the characters you picked', { evenIfStopped: true });
    if (r.event) ctx.emit(r.event[0], r.event[1]);
    return r;
  }

  /**
   * A chat build of a classroom activity (plan.chat, kind 'activity': the board, or a class game for column arithmetic)
   * starts with the canvas starter already loaded as its draft, with the plan's topic, help and generator in its data
   * (plan.canvasActivity, the same data planFallback saves), so the model's first round goes straight to edit_game
   * instead of spending a whole round on start_from_template (docs/decisions.md "Builder: audit 5 fixes": build time).
   * Nothing is saved: the first save is still version 1, and a draft never changed is saved at the end (flushDraft).
   * -> true when the draft is there.
   */
  async function seedCanvas() {
    if (!draftOn || !isActivity(ctx.plan) || (await saved()) || draft) return false;
    const { html, fallback } = await templateHtml('canvas');
    if (fallback || (await saved()) || draft) return false;
    draft = { id: null, number: 0, draft: true, game_id: ctx.gameId, html: withActivityData(html, canvasActivity(ctx.plan, tFor(ctx.locale || 'en'))), notes: 'Started your classroom activity', seeded: true };
    return true;
  }

  /** A chat build's starter that was never saved (the Builder ended without a change): saved now as a version, as
   *  start_from_template always did, so the build is not lost. -> the saveVersion result (its event sent), or null. */
  async function flushDraft() {
    if (!draft || (await saved())) return null;
    const d = draft;
    const r = await saveVersion(d.html, d.notes, { evenIfStopped: true });
    if (r.event) ctx.emit(r.event[0], r.event[1]);
    return r;
  }

  return {
    current,
    game,
    autoPlaytest,
    seedCanvas,
    planFallback,
    flushDraft,
    /** Run a tool by name; streams its event; returns the tool result (a promise for playtest_game). */
    exec(name, input) {
      if (stopped()) return { ok: false, forModel: 'Stopped.' };
      const fn = tools[name];
      const r = fn ? fn(input) : { ok: false, forModel: `Unknown tool "${name}".` };
      const done = x => { if (x.event) ctx.emit(x.event[0], x.event[1]); return x; };
      // A tool that awaited (playtest, template) checks again: the build may have ended meanwhile.
      return r && typeof r.then === 'function' ? r.then(x => (stopped() && !x.version ? { ok: false, forModel: 'Stopped.' } : done(x))) : done(r);
    },
  };
}
