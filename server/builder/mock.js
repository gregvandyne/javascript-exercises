// Mock Builder provider: used whenever ANTHROPIC_API_KEY is absent so the whole platform and the tests run without a key.
// Deterministic and drives the full flow through the same tools as Claude:
//   no game yet  -> at most 3 questions (skipping what the message already says) via ask_user with idea chips
//                -> a 2-3 sentence plan -> set_game + write_game (best-matching template, personalised) -> test_notes + 3 next-step chips
//   game exists  -> "make it harder / easier / faster", "change the colour", "change the hero to X", "add a second level",
//                   "call it X" -> edit_game with real find/replace edits (a new version)
//                -> "it's ready" / "polish" -> polish pass with a checklist
//                -> "upgrade it" / "the new look" (an older game, before the Oomba Kit) -> rebuilt on the kit template of
//                   its kind, keeping its title and tune-ups; only when asked, never on its own
//   a setup plan -> the first message came from the setup steps (ctx.plan, plan.js): no questions; pack choices are
//                   used as given (the type's own starter, the 3D world, its hero and animal), and for a custom part
//                   it says honestly that it is not in the packs and makes the closest simple thing it can
//   a Kit 2 pick -> one of the ready-made 3D worlds or characters picked, named or described (kit2.js wantsKit2), or a
//                   game that is already one: mock-kit2.js builds it from the Kit 2 starter and changes it (hero, world,
//                   sky, weather, cape, length, title). Anything else is the old kit, as before.
// Games on the Oomba Kit (every template) are changed through the kit layer (layer.js): character looks, the biome,
// the title and the game clock are spec edits on single BRB_TUNE lines ("make the fox blue with a hat").
// Text is streamed in small chunks so the SSE path is exercised.
// The runner's checkpoint (ctx.between) runs before it starts (a stopped build does nothing) and after each pass (a
// question, or a version with its notes): new messages the builder sent meanwhile are used right away, as the answer
// to the question or as a change to the new version, then the pass repeats (at most 4 passes). Messages that arrive
// after the last checkpoint are carried into the next build by the runner. BRB_MOCK_INBOX_WAIT_MS (tests and demos
// only) makes the end-of-pass checkpoint wait that long for a message.
// Carried on after a restart (ctx.resume) with a version already saved, it says so and asks what's next instead of
// building again (or applies the new messages it carries); with nothing saved yet it runs the message again.
// Live build steps: one "blocks" row (the simple building blocks, never described as an AI); its tool calls add
// the same name / check / notes / ask rows as Claude's, from tools.js. It never gets AI rows (rounds, playtests).
import { templateHtml, templateInfo } from './catalog.js';
import { config } from '../config.js';
import { detectKind, detectTheme, themeByKey, detectPlayers, detectLearn, detectColor, nextColor, titleFor, CATEGORY_FOR, DEFAULT_KIND,
  KIND_CHIPS, THEME_CHIPS, LEARN_CHIPS, PLAYER_CHIPS, NEXT_CHIPS, THEMES, kitLook, KIT_HUES, KIT_WEAR, KIT_SPECIES, KIT_BIOMES } from './themes.js';
import { withLayer, readTune, tuneEdits, hasLayer, guessHero, shownTitle, LAYER_ID, kitLayerFor, usesKit } from './layer.js';
import { TEMPLATES } from './templates/index.js';
import { cleanText } from '../services/textfilter.js';
import { isThreeGame } from '../services/vendor.js';
import { NO_STEPS } from './steps.js';
import { asksForLive } from './prompt.js';
import { kitPackTag } from '../services/kit.js';
import { wantsKit2, isKit2Game, pickKit2, worldLook } from './kit2.js';
import { wantsArt2d, isArt2dGame, art2dEdits, art2dWorld, art2dCharacter, ART2D_TEMPLATES } from './art2d.js';
import { buildKit2, followUpKit2 } from './mock-kit2.js';
import { engineFor, art2dFor, planEngine, customParts, choiceLabel, GAME_TYPES, canvasActivity, topicLabel, plainTemplateFor } from './plan.js';
import { canvasVersion, activityData, withActivityData } from '../services/canvaskit.js';
import { figTag } from '../services/figlibs.js';
import { tFor } from '../i18n/index.js';
import { characterById, worldById } from './kit2.js';   // (the plan's own lines, below)

const sleep = ms => new Promise(r => setTimeout(r, ms));
/** Milliseconds between streamed chunks of three words (BRB_MOCK_DELAY_MS, 12 by default). */
export const chunkDelay = () => { const d = +process.env.BRB_MOCK_DELAY_MS; return Number.isFinite(d) ? d : 12; };
const inboxWait = () => Math.max(0, +process.env.BRB_MOCK_INBOX_WAIT_MS || 0);
async function say(ctx, text) {
  const parts = String(text).match(/\S+\s*/g) || [];
  for (let i = 0; i < parts.length; i += 3) {
    if (ctx.signal && ctx.signal.aborted) return;
    ctx.emit('text', { text: parts.slice(i, i + 3).join('') });
    if (chunkDelay()) await sleep(chunkDelay());
  }
}

const PLANS = {
  catch: 'Slide left and right (or use the arrow keys) to catch the good things and dodge the bad ones. Every catch is a point, it gets faster as you go, and a round lasts one minute.',
  runner: 'Tap (or press space) to jump over the bumps and grab coins. It speeds up the longer you run, and you can pause or mute any time.',
  quiz: 'Ten quick questions with big answer buttons and a timer bar. Answer in a row for a streak bonus, and get a cheer at the end.',
  memory: 'Flip two cards at a time to find the pairs. Fewer flips means more stars, and each level adds more cards.',
  word: 'Pick the missing letters with big friendly buttons. Every word you finish earns a star, and the words get a little longer.',
  duel: 'Two players share one screen: each one gets a big button. Wait for the signal, then tap first. Best of five wins.',
  board: 'Roll the die and race along the path with boosts and slides. Play with a friend on one phone or against the bot.',
  island: 'Walk around a 3D island with the arrow keys or by dragging, hop up the floating rocks and find every star before time runs out. Some stars float high, so jump!',
  quiet: 'A calm night sky for the classroom board: while the room is quiet, stars fill the sky. It listens only for how loud the room is, and works as a quiet timer without a microphone.',
  categories: 'A Category Board for the classroom: teams take turns to pick a category and points, the question opens big, and you give the points to the team that got it.',
  survey: 'A class survey with fixed choices: count raised hands, or pass the device so each answer is private. Only the counts are shown, and nothing leaves this device.',
  bingo: 'Class bingo: the board calls each item and everyone marks it on their own card. Five in a row wins.',
  flashcards: 'Big flashcards: flip each card, then sort it into Got it or Again.',
  exitticket: 'A short exit ticket: a few fixed-choice questions, one at a time, and a thank-you at the end.',
  spinner: 'A big spinner to pick a team, a number or a topic. Press Space or tap to spin.',
  scoreboard: 'A big team scoreboard: number keys add points, and Undo fixes a slip.',
  classquiz: 'A class quiz: one question at a time with big answer buttons, a score, and a review of every answer at the end. You can paste your own questions too.',
  classmemory: 'A memory match: flip two cards to find a term and its meaning. Play alone or in teams, and read the pairs through together at the end.',
  classword: 'A word lab: unscramble each word from its clue, spell it after hearing it, or fill the gap in a sentence.',
};
const CHECK = {
  catch: ['Catch three good things in a row', 'Bump into a bad one and watch a heart go', 'Press ⏸ to pause, then keep going', 'Tap 🔊 to switch the sound off and on'],
  runner: ['Jump over the first few bumps', 'Grab some coins', 'Crash on purpose and press Play again', 'Tap 🔊 to switch the sound off and on'],
  island: ['Walk with the arrow keys, or drag on the screen', 'Hop up the floating rocks to the top star', 'Jump to grab a star that floats high', 'Tap 🔊 to switch the sound off and on'],
  quiet: ['Press Start listening and stay quiet', 'Try it as a quiet timer without the microphone', 'Make a noise and watch the sky wait', 'Tap Sound to switch the sound off and on'],
  default: ['Play a whole round from start to finish', 'Try it with taps and with the keyboard', 'Press Play again at the end', 'Tap 🔊 to switch the sound off and on'],
};
const POLISH = ['Words are easy to read on a small phone', 'Every screen has a way forward (no dead ends)', 'Play again restarts cleanly', 'The mute button works', 'Nothing is mean or scary', 'It runs smoothly'];

function nextChips(tune) {
  const c = NEXT_CHIPS.slice();
  if (tune.speed > 1) c[0] = 'Make it even harder';
  if (tune.level2) c[1] = 'Change the colours';
  if (tune.hero && tune.hero[1] === '🐉') c[2] = 'Change the hero to a unicorn';
  return c;
}

async function acknowledgeUploads(ctx) {
  for (const u of ctx.uploads || []) await say(ctx, `I love your ${u.kind === 'image' ? 'picture' : 'file'} "${u.name}"! I'll use it for ideas. `);
}

// ---- No game yet: questions, then build ----------------------------------------------------------
async function plan(ctx, m) {
  const { text, tools } = ctx; const a = m.answers;
  // The classroom focus (config.arcade off): no questions about heroes or worlds, a classroom starter straight away.
  if (!config.arcade) { a.kind = plainTemplateFor(text) || 'classquiz'; a.theme = ''; return build(ctx, m); }
  const kind = detectKind(text), theme = detectTheme(text), players = detectPlayers(text), learn = detectLearn(text);
  if (kind) a.kind = kind; if (theme) a.theme = theme.key; if (players) a.players = players; if (learn) a.learn = learn;
  if (m.pending === 'theme' && !a.theme && /\b(you pick|surprise|anything|dunno|don'?t know)\b/i.test(text)) a.theme = 'fox';
  if (m.pending && !a[m.pending]) a[m.pending] = { kind: DEFAULT_KIND, theme: '', learn: 'none', players: 'solo' }[m.pending];
  if (/\bjust build\b|\bbuild it\b|\bjust make\b|\bstart building\b|\bno more questions\b/i.test(text)) m.skip = true;
  m.pending = null;
  const want = ['kind', 'theme'];
  if (['quiz', 'word', 'memory'].includes(a.kind)) want.push('learn');
  if (a.kind === 'board') want.push('players');
  const next = !m.skip && m.asked.length < 3 ? want.find(k => a[k] === undefined && !m.asked.includes(k)) : null;
  if (next) {
    m.pending = next; m.asked.push(next);
    const Q = {
      kind: [m.asked.length === 1 ? 'Let’s build a game together! 🎮 ' : 'Great! ', 'What kind of game should we make?', KIND_CHIPS],
      theme: [a.kind ? 'Ooh, good choice! ' : 'Fun! ', 'Who is the hero, or what is it about?', [...THEME_CHIPS, '🙂 You pick!']],
      learn: ['Nice! ', 'Should it help with something to learn?', LEARN_CHIPS],
      players: ['Almost ready! ', 'Who is playing?', PLAYER_CHIPS],
    }[next];
    await say(ctx, Q[0]);
    await tools.exec('ask_user', { question: Q[1], options: Q[2] });
    return;
  }
  await build(ctx, m);
}

async function build(ctx, m) {
  const { tools } = ctx; const a = m.answers;
  const kind = a.kind || DEFAULT_KIND;
  const theme = a.theme ? themeByKey(a.theme) : null;
  const info = await templateInfo(kind);
  // The 2D art (art2d.js): the running and catching games draw a picked world and a sprite hero or animal.
  const pick = m.art2d || null, art = pick && ART2D_TEMPLATES.includes(kind) && (art2dWorld(pick.world) || art2dCharacter(pick.hero)) ? pick : null;
  const aw = art && art2dWorld(art.world), ac = art && art2dCharacter(art.hero);
  const { html: base, fallback } = await templateHtml(kind, art ? { world: art.world, hero: art.hero, friends: art.friends || [] } : undefined);
  const pals = art ? (art.friends || []).map(art2dCharacter).filter(c => c && c !== ac) : [];
  const realKind = fallback ? 'catch' : kind;   // 'island' is the 3D template (Star Island)
  const title = aw && !theme ? `${aw.name} ${kind === 'runner' ? 'Dash' : 'Catch'}` : titleFor(kind, theme);
  // "Live with my class or group" in the setup steps (plan.js playFor: state.wantsLive): made live-ready from the start.
  const plain = personalise(base, title, theme, info.icon), html = (config.arcade && ctx.state && ctx.state.wantsLive && withLive(plain)) || plain;
  if (html !== plain) await say(ctx, 'It is a live class game too 📡: a teacher or grown-up can host it once it is published. ');
  if (pick && pick.missing) await say(ctx, 'There is no picture of that animal yet, so one of the game’s own heroes plays for now. ');
  if (pick && !art && art2dWorld(pick.world)) await say(ctx, `The ${art2dWorld(pick.world).name} pictures are for running and catching games so far, so this one keeps the classic look. `);
  if (art) await say(ctx, `${aw ? `It is set in ${aw.name}` : 'It keeps the classic world'}${ac ? `${aw ? ', and' : ', and'} the ${ac.name.toLowerCase()} is your hero` : ''}. `);
  if (pals.length) await say(ctx, `${pals.length === 1 ? `The ${pals[0].name.toLowerCase()} is` : `${pals.length} friends are`} in the game too, ${kind === 'runner' ? 'along the way' : 'watching from the sides'}${pals.length > 4 ? ' (a few at a time, taking turns)' : ''}. `);
  const learnBit = a.learn && a.learn !== 'none' ? ` It sneaks in some ${a.learn} too.` : '';
  await say(ctx, `Here's my plan for ${title} ${theme ? theme.emoji : info.icon}: ${PLANS[realKind] || PLANS.catch}${learnBit} Building it now…\n\n`);
  await tools.exec('set_game', {
    title, icon: theme ? theme.emoji : aw ? worldLook(aw.id)[0] : info.icon,
    description: `${theme ? `A ${theme.name.toLowerCase()} game! ` : ''}${info.description}`.slice(0, 300),
    category: a.learn && a.learn !== 'none' ? 'learning' : (CATEGORY_FOR[kind] || info.category),
    tags: [kind, theme && theme.key, a.learn !== 'none' && a.learn, aw && aw.id, ac && ac.id].filter(Boolean),
    players: a.players === 'two' || a.players === 'pass' || kind === 'duel' ? 2 : (info.players || 1),
    cover: theme ? theme.cover : info.cover,
  });
  const r = await tools.exec('write_game', { html, notes: `First version of ${title}` });
  m.built = true;
  if (!r.ok) { await say(ctx, 'Hmm, the safety check found a problem. Ask me to fix it and I will!'); return; }
  await say(ctx, `Your game is ready! 🎉 Press Play in the preview and give it a go.`);
  await tools.exec('test_notes', { checklist: CHECK[realKind] || CHECK.default });
  await tools.exec('ask_user', { question: 'What should we change next?', options: nextChips(readTune(html)) });
}

// ---- Game exists: edits ---------------------------------------------------------------------------
async function followUp(ctx, m, cur) {
  const { text, tools } = ctx; const g = await tools.game();
  // A game that draws with the 2D art: another world or sprite hero is two CONFIG lines and a pack tag.
  if (m.art2d && (m.art2d.changed || (m.art2d.by === 'chip' && !isArt2dGame(cur.html)))) {
    const edits = art2dEdits(cur.html, m.art2d), aw = art2dWorld(m.art2d.world), ac = art2dCharacter(m.art2d.hero);
    if (edits.length) {
      const r = await tools.exec('edit_game', { edits, notes: `${aw ? `Now in ${aw.name}` : 'A new hero'}${aw && ac ? ` with the ${ac.name.toLowerCase()}` : ''}`.slice(0, 120) });
      await say(ctx, r.ok ? `Done! ${aw ? `It is in ${aw.name} now` : 'New hero'}${ac ? `${aw ? ', with' : ':'} the ${ac.name.toLowerCase()}` : ''}. Press Play to see it.` : 'Hmm, I could not change that. Try asking another way.');
      if (r.ok) await tools.exec('ask_user', { question: 'What should we change next?', options: nextChips(readTune(cur.html)) });
      return;
    }
    if (m.art2d.by === 'chip') { await say(ctx, 'Those pictures are for running and catching games so far. Start a new running or catching game and pick them there!'); return; }
  }
  if (m.art2d && m.art2d.missing && isArt2dGame(cur.html)) { await say(ctx, 'There is no picture of that animal yet. '); }
  const t = text.toLowerCase();
  const tune = readTune(cur.html); const changes = {}; const said = [];
  if (/\b(fix|repair)\b/.test(t) && cur.safety_status === 'fail') return fixSafety(ctx, m, cur);
  // The classroom focus (config.arcade off): never onto the kit, never the kit's live pack, for a plain game.
  if (!config.arcade && !usesKit(cur.html) && (UPGRADE.test(t) || asksForLive(text))) { await say(ctx, UPGRADE.test(t) ? 'This one keeps its classroom look: the Builder makes classroom games now.' : 'Live play is not available for classroom games yet. Show it on the board, or share it so everyone plays on their own device.'); return; }
  if (UPGRADE.test(t)) return upgrade(ctx, m, cur);
  if (asksForLive(text)) return makeLive(ctx, m, cur);
  const kit = kitLayerFor(cur.html);
  if (/\b(ready|polish|finished|all done|it'?s done|publish|perfect|looks good)\b/.test(t)) {
    await say(ctx, 'Polish time! ✨ Here is a checklist of things to try in your game. Press Publish when you are happy with it!');
    await tools.exec('test_notes', { checklist: POLISH });
    await tools.exec('ask_user', { question: 'Anything else before you publish?', options: ['🚀 It is ready!', ...nextChips(tune).slice(0, 2)] });
    return;
  }
  if (/\b(harder|faster|difficult|tricky|trickier|speed (it )?up|more challenging|too easy)\b/.test(t)) {
    changes.speed = Math.min(3, Math.round(((tune.speed || 1) * 1.25) * 100) / 100); said.push('made it faster and trickier 🔥');
  } else if (/\b(easier|slower|too hard|too fast|slow (it )?down)\b/.test(t)) {
    changes.speed = Math.max(0.5, Math.round(((tune.speed || 1) * 0.8) * 100) / 100); said.push('made it a bit slower and easier 🐢');
  }
  if (/\b(second|2nd|another|new|next|more) levels?\b|\blevel (2|two)\b/.test(t)) { changes.level2 = true; said.push('added Level 2: after 40 seconds it speeds up with a big banner 🚀'); }
  let theme = detectTheme(text);
  // In a 3D game "stars" are the things to collect, not a new hero (unless they say so).
  if (theme && theme.key === 'star' && isThreeGame(cur.html) && !/\b(hero|player|character)\b/.test(t)) theme = null;
  // "play as me" in Star Island: the hero becomes the character the player designed on their Me page.
  const asMe = /\b(play as (me|myself)|my (own )?(character|avatar|oomba)|me as the hero|the hero (be|is) me|make (the hero|it) me)\b/.test(t);
  if (kit) Object.assign(changes, kitChanges(t, cur.html, tune, theme, said));
  else if (asMe && isThreeGame(cur.html)) {
    const from = (tune.hero && tune.hero[0]) || guessHero(cur.html, g.icon);
    if (from) { changes.hero = [from, 'me']; said.push('made the hero you: the character from your Me page 🎨'); }
  } else if (theme && (/\b(hero|player|character|guy|main)\b|\bchange\b|\bturn\b|\bmake (it|him|her|them)\b|\binstead\b|\binto\b|\babout\b/.test(t))) {
    const from = (tune.hero && tune.hero[0]) || guessHero(cur.html, g.icon);
    if (from) { changes.hero = [from, theme.emoji]; said.push(`swapped in a ${theme.name.toLowerCase()} ${theme.emoji}`); }
  }
  // 3D games (Star Island): the stars, floating rocks and sky are lines in CONFIG, changed in place.
  const conf = isThreeGame(cur.html) ? threeDChanges(t, cur.html, said) : {};
  const col = detectColor(text);
  const skyWord = conf.sky && col && ['night', 'dark'].includes(col.name);
  if (!kit && !skyWord && (col || (/\bcolou?rs?\b/.test(t) && !conf.sky))) { changes.tint = col ? col.hex : nextColor(tune.tint); said.push(col ? `gave it a ${col.name} colour splash 🎨` : 'gave it new colours 🎨'); }
  const rename = text.match(/\b(?:call it|name it|rename it(?: to)?|title it)\s+["“']?([^"”'\n]{2,40})/i);
  if (rename) {
    const c = cleanText(rename[1].trim(), 40);
    if (c.ok && c.value) {
      await tools.exec('set_game', { title: c.value }); said.push(`renamed it “${c.value}”`);
      if (kit) changes.name = [tune.name[0] || shownTitle(cur.html), c.value];   // the title the kit game shows
      // In a 3D game the title also shows inside the game (the title card), so keep CONFIG.title in step.
      if (isThreeGame(cur.html) && readConfig(cur.html, 'title') !== undefined) conf.title = c.value;
    }
  }
  if (!Object.keys(changes).length && !Object.keys(conf).length) {
    if (said.length) { await say(ctx, `Done! I ${said.join(' and ')}.`); return; }
    await say(ctx, 'I can change lots of things! Try one of these, or tell me in your own words.');
    await tools.exec('ask_user', { question: 'What should we change?', options: [...nextChips(tune), 'Make it easier', 'Change the colours', '✨ Polish it'] });
    return;
  }
  if (theme && (changes.hero || (changes.look && said.some(x => x.startsWith('swapped in'))))) await tools.exec('set_game', { icon: theme.emoji });
  const confEdits = configEdits(cur.html, conf);
  const edits = Object.keys(changes).length ? tuneEdits(cur.html, changes) : [];
  // Tidy the version note: drop only the trailing emoji from each phrase, keeping brackets, numbers and quotes
  // (so "added more stars (16) ⭐" becomes "added more stars (16)", not "added more stars16)").
  const notes = said.join(', ').replace(/\s*\p{Extended_Pictographic}️?/gu, '').replace(/^./, c => c.toUpperCase()).slice(0, 120);
  let r;
  if (edits && confEdits && edits.length + confEdits.length) r = await tools.exec('edit_game', { edits: [...confEdits, ...edits], notes });
  else r = await tools.exec('write_game', { html: applyConfig(withLayer(stripLayer(cur.html), { ...tune, ...changes }), conf), notes });
  if (!r.ok) { await say(ctx, 'Hmm, that change did not work. Try asking in a different way!'); return; }
  await say(ctx, `Done! I ${said.join(' and ')}. Press Play to try version ${r.version.number}.`);
  await tools.exec('test_notes', { checklist: ['Play a round and see the change', 'Check it is still fair and fun', 'Press Play again at the end'] });
  await tools.exec('ask_user', { question: 'What next?', options: nextChips({ ...tune, ...changes }) });
}
const stripLayer = html => String(html).replace(new RegExp(`\\n?<script id="${LAYER_ID}"(?: data-kit="1")?>[\\s\\S]*?<\\/script>`), '');

/** A template made theirs: its title, and the theme's hero (a kit look and biome on a kit game, an emoji swap on 3D). */
function personalise(base, title, theme, icon, extra = {}) {
  const oldTitle = shownTitle(base), named = base.replace(/<title>[^<]*<\/title>/i, `<title>${title}</title>`);
  if (kitLayerFor(base)) {
    const look = theme ? kitLook(theme, base) : null;
    return withLayer(named, { name: oldTitle ? [oldTitle, title] : ['', ''], look: look && look.spec ? { hero: look.spec } : {}, biome: (look && look.biome) || '', ...extra });
  }
  const heroFrom = guessHero(base, icon);
  return withLayer(named, { hero: theme && heroFrom ? [heroFrom, theme.emoji] : ['', ''], name: oldTitle ? [oldTitle, title] : ['', ''], ...extra });
}

// ---- Kit games: character looks, the world, as spec edits (the kit layer's BRB_TUNE.look / .biome lines) ---------
const merge = (a, b) => { const r = { ...(a || {}) }; for (const [k, v] of Object.entries(b || {})) r[k] = v && typeof v === 'object' && !Array.isArray(v) ? merge(r[k], v) : v; return r; };
const KIT_CYCLE = ['grape', 'mint', 'coral', 'peach', 'sky'];
const HUE_WORDS = { coral: 'red', peach: 'orange', mint: 'green', sky: 'blue', grape: 'purple', cocoa: 'brown', stone: 'grey', snow: 'white' };
/** The look changes a message asks for in a kit game -> { look, biome } (only what changes) plus phrases for the reply. */
function kitChanges(t, html, tune, theme, said) {
  const out = {}; let look = { ...(tune.look || {}) };
  const col = detectColor(t), hue = col ? KIT_HUES[col.name] : null;
  const wear = KIT_WEAR.filter(([re]) => re.test(t)).map(([, w]) => w);
  const named = KIT_SPECIES.filter(([, re]) => re.test(t)).map(([s]) => s);
  const heroish = /\b(hero|player|character|guy|main|me|my)\b|\bchange\b|\bturn\b|\bmake (it|him|her|them)\b|\binstead\b|\binto\b|\babout\b/.test(t);
  if (theme && heroish && !(named.length && (hue || wear.length))) {
    const L = kitLook(theme, html);
    if (L && L.spec) { look.hero = L.spec; said.push(`swapped in a ${theme.name.toLowerCase()} ${theme.emoji}`); }
  }
  const dress = (key, who) => {
    const p = {};
    if (hue) Object.assign(p, merge(p, { colors: { base: hue }, outfit: { color: hue } }));
    if (wear.length) p.wear = [...new Set([...((look[key] && look[key].wear) || []), ...wear])];
    if (!Object.keys(p).length) return;
    look[key] = merge(look[key], p);
    said.push(`made ${who}${hue ? ` ${HUE_WORDS[hue] || hue}` : ''}${wear.length ? ` with ${wear.map(w => (w === 'wizard-hat' ? 'a hat' : w === 'glasses' ? 'glasses' : `a ${w}`)).join(' and ')}` : ''} 🎨`);
  };
  if (named.length && (hue || wear.length)) for (const sp of named) dress(sp, `the ${sp}`);
  else if (hue || wear.length) dress('hero', 'the hero');
  else if (/\bcolou?rs?\b/.test(t) && !look.hero) { look.hero = { colors: { base: KIT_CYCLE[0] }, outfit: { color: KIT_CYCLE[0] } }; said.push('gave the hero new colours 🎨'); }
  else if (/\bcolou?rs?\b/.test(t)) { const now = (look.hero.colors || {}).base, next = KIT_CYCLE[(KIT_CYCLE.indexOf(now) + 1) % KIT_CYCLE.length]; look.hero = merge(look.hero, { colors: { base: next }, outfit: { color: next } }); said.push('gave the hero new colours 🎨'); }
  if (JSON.stringify(look) !== JSON.stringify(tune.look || {})) out.look = look;
  const world = KIT_BIOMES.find(([, re, pack]) => re.test(t) && (!pack || String(html).includes(`/packs/${pack}.js`)));
  if (world && /\b(world|place|level|background|make it|set it|go to|in the|island)\b/.test(t) && world[0] !== tune.biome) { out.biome = world[0]; said.push(`moved it to the ${world[0]} 🌍`); }
  return out;
}

// ---- "Upgrade it": an older game rebuilt on the Oomba Kit (only when the builder asks) -------------------------
// Only an unambiguous ask: "upgrade it", "upgrade my game", "the new look", "Oomba Kit". Never "add an upgrade shop",
// "upgrade the hero's sword" or "give the player upgrades" (those are game ideas, not a rebuild).
const UPGRADE = /\bupgrade (?:it|this|my game|the game|this game|my old game)\b(?!\s*(?:'s|s)\b)|\bnew(est)? (?:oomba )?look\b|\boomba kit\b|\blook like the new games\b|\bmoderni[sz]e (?:it|my game|the game|this game)\b|\bmake it look new\b/i;
const kindOf = (html, g, m) => {
  if (m.answers && m.answers.kind) return m.answers.kind;
  const first = readTune(html).name[0] || shownTitle(html);
  const t = TEMPLATES.find(x => x.title === first || x.title === g.title);
  return t ? t.key : isThreeGame(html) ? 'island' : detectKind(`${g.title} ${g.tags || ''} ${g.description || ''}`) || DEFAULT_KIND;
};
async function upgrade(ctx, m, cur) {
  const { tools } = ctx, g = await tools.game();
  if (usesKit(cur.html)) { await say(ctx, 'Your game already has the newest Oomba look! ✨ What should we change next?'); await tools.exec('ask_user', { question: 'What next?', options: nextChips(readTune(cur.html)) }); return; }
  const kind = kindOf(cur.html, g, m), info = await templateInfo(kind), { html: base, fallback } = await templateHtml(kind);
  if (fallback) { await say(ctx, 'Hmm, I can’t do that one right now. Try again later!'); return; }
  const tune = readTune(cur.html), emoji = tune.hero && tune.hero[1], theme = emoji ? themeByKey((THEMES.find(x => x[2] === emoji) || [])[0]) : null;
  let html = personalise(base, g.title, theme, info && info.icon, { speed: tune.speed || 1, level2: !!tune.level2 });
  if (kind === 'island') for (const k of ['stars', 'platforms', 'sky']) { const v = readConfig(cur.html, k); if (v !== undefined) html = applyConfig(html, { [k]: v }); }
  if (kind === 'island' && readConfig(html, 'title') !== undefined) html = applyConfig(html, { title: g.title });
  await say(ctx, 'Upgrade time! ✨ I rebuilt your game with the new Oomba look: new characters, screens, sounds and every language. ');
  const r = await tools.exec('write_game', { html, notes: 'Upgraded to the new Oomba look' });
  if (!r.ok) { await say(ctx, 'Hmm, that did not work. Try asking in a different way!'); return; }
  await say(ctx, `Press Play to try version ${r.version.number}. Your old game is still in Versions if you want it back.`);
  await tools.exec('test_notes', { checklist: CHECK[kind] || CHECK.default });
  await tools.exec('ask_user', { question: 'What next?', options: nextChips(readTune(html)) });
}

// ---- "Make it a live class game" (Oomba Live): the live pack's tag after the kit's, and a small block that says the game
// is ready, starts a round when the host starts, and reports the score (docs/kit-api.md "Live class games"). Kit games only.
export const LIVE_BLOCK = `<script>
/* Oomba Live: hosted live by a teacher or grown-up, the whole class plays at once and the host sees everyone's score. */
(function () {
  var live = Oomba.live, last = -1;
  var report = function () { var s = window.__brbTest && window.__brbTest.state ? window.__brbTest.state().score : null; if (typeof s === 'number' && s !== last) { last = s; live.score(s); } };
  live.ready({ maxScorePerSec: 200 });
  live.on('start', function () { if (live.active && window.__brbTest && window.__brbTest.start) window.__brbTest.start(); });
  live.on('end', report);
  if (live.active) Oomba.time.real.every(1000, report);
})();
</script>`;
export function withLive(html) {
  const src = String(html);
  if (/\/packs\/live\.js/.test(src)) return src;
  const tags = [...src.matchAll(/<script\s+src="\/vendor\/oomba-kit\/[^"]+"[^>]*><\/script>/g)];
  if (!tags.length) return null;
  const last = tags[tags.length - 1], at = last.index + last[0].length;
  const withTag = src.slice(0, at) + '\n' + kitPackTag('live') + src.slice(at);
  return /<\/body>/i.test(withTag) ? withTag.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${LIVE_BLOCK}\n</body>`) : `${withTag}\n${LIVE_BLOCK}\n`;
}
async function makeLive(ctx, m, cur) {
  const { tools } = ctx;
  const html = usesKit(cur.html) ? withLive(cur.html) : null;
  if (!html) { await say(ctx, 'To play live with a class, a game needs the new Oomba look first. Say "upgrade it" and then ask again!'); return; }
  if (html === cur.html) { await say(ctx, 'It is already a live class game! 📡 A teacher or grown-up can host it live.'); return; }
  await say(ctx, 'Making it a live class game 📡: everyone plays together, and the host sees all the scores. ');
  const r = await tools.exec('write_game', { html, notes: 'Made it a live class game (Oomba Live)' });
  if (!r.ok) { await say(ctx, 'Hmm, that did not work. Try asking again!'); return; }
  await say(ctx, 'Done! A teacher or grown-up can now host it live once it is published.');
  await tools.exec('ask_user', { question: 'What next?', options: nextChips(readTune(html)) });
}

// ---- 3D games: CONFIG lines (stars, platforms, sky) --------------------------------------------
const configBlock = html => (String(html).match(/const CONFIG\s*=\s*\{[\s\S]*?\n\};/) || [])[0] || '';
const configLine = (html, key) => configBlock(html).match(new RegExp(`\\n(\\s*${key}:\\s*)([^,\\n]+),`));
const literal = v => (typeof v === 'number' ? String(v) : `'${String(v).replace(/[^a-z]/gi, '')}'`);
// The title can be any cleaned text (spaces, digits, other scripts), so it is escaped as a whole, not reduced to letters.
const titleLiteral = v => `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
export function readConfig(html, key) {
  const m = configLine(html, key); if (!m) return undefined;
  const v = m[2].trim(); return /^-?\d+(\.\d+)?$/.test(v) ? +v : v.replace(/^['"]|['"]$/g, '');
}
/** find/replace edits for CONFIG values, each on its own unique line; null if one cannot be found exactly once. */
export function configEdits(html, changes) {
  const edits = [];
  for (const [k, v] of Object.entries(changes || {})) {
    const m = configLine(html, k); if (!m) return null;
    const find = `\n${m[1]}${m[2]},`, replace = `\n${m[1]}${k === 'title' ? titleLiteral(v) : literal(v)},`;
    if (String(html).split(find).length !== 2) return null;
    if (find !== replace) edits.push({ find, replace });
  }
  return edits;
}
const applyConfig = (html, changes) => { const e = configEdits(html, changes) || []; return e.reduce((h, x) => h.replace(x.find, x.replace), html); };
function threeDChanges(t, html, said) {
  const out = {};
  const stars = readConfig(html, 'stars'), plats = readConfig(html, 'platforms');
  const n = t.match(/\b(\d{1,2}) stars\b/);
  if (typeof stars === 'number') {
    if (n) { out.stars = Math.max(1, Math.min(20, +n[1])); said.push(`set it to ${out.stars} stars ⭐`); }
    else if (/\b(more|extra|lots of|loads of) stars\b/.test(t)) { out.stars = Math.min(20, stars + 4); said.push(`added more stars (${out.stars}) ⭐`); }
    else if (/\b(fewer|less|not so many) stars\b/.test(t)) { out.stars = Math.max(3, stars - 4); said.push(`made it ${out.stars} stars ⭐`); }
  }
  if (typeof plats === 'number' && /\b(more|extra|higher|taller|bigger)\b.*\b(platforms?|floating rocks?|rocks to (jump|hop)|steps)\b|\badd (some )?(platforms|floating rocks)\b/.test(t)) {
    out.platforms = Math.min(10, plats + 2); said.push(`added more floating rocks to hop up (${out.platforms}) 🪨`);
  }
  // Match the sky on the text WITHOUT the new name, so "call it Moon Hop" doesn't turn the sky to night.
  const skyText = t.replace(/\b(?:call it|name it|rename it(?: to)?|title it)\b[\s\S]*$/, '');
  const sky = /\bnight|\bdark sky\b|\bmoon\b/.test(skyText) ? 'night' : /\bsunset\b|\bevening\b|\bdusk\b/.test(skyText) ? 'sunset' : /\b(day ?time|morning|sunny|daylight)\b/.test(skyText) ? 'day' : null;
  if (sky && readConfig(html, 'sky') !== undefined) { out.sky = sky; said.push({ night: 'made it night time with twinkly stars 🌙', sunset: 'made it a sunset sky 🌅', day: 'made it a sunny day ☀️' }[sky]); }
  return out;
}

async function fixSafety(ctx, m, cur) {
  const g = await ctx.tools.game(), kind = m.answers.kind || kindOf(cur.html, g, m);
  const { html: base } = await templateHtml(kind);
  const tune = readTune(cur.html);
  await say(ctx, 'On it! 🛠️ I rebuilt the game without the part the safety check did not like.');
  let html;
  if (!usesKit(cur.html) && kitLayerFor(base)) {
    // an older game rebuilt on its kit template: its hero and colour come across as the matching theme (the kit layer
    // has no hero/tint keys, so they are mapped, never silently dropped), with its title, speed and level 2
    const emoji = tune.hero && tune.hero[1], theme = emoji ? themeByKey((THEMES.find(x => x[2] === emoji) || [])[0]) : null, info = await templateInfo(kind);
    html = personalise(base, g.title, theme, info && info.icon, { speed: tune.speed || 1, level2: !!tune.level2 });
  } else {
    const named = base.replace(/<title>[^<]*<\/title>/i, `<title>${g.title}</title>`);
    html = withLayer(named, kitLayerFor(named) && !hasLayer(cur.html) ? {} : tune);
  }
  const r = await ctx.tools.exec('write_game', { html, notes: 'Fixed the safety check' });
  if (r.ok) await ctx.tools.exec('ask_user', { question: 'All fixed! What next?', options: nextChips(readTune(html)) });
}

// ---- A first message from the setup steps (plan.js): the answers are already there ---------------------------------
const LEARN_WORDS = { math: 'maths', reading: 'reading and words', science: 'science', geography: 'places and maps' };
const PART_WORDS = { type: 'kind of game', world: 'world', character: 'character' };
/** What the plan already answers, in the mock's own terms (kind, theme, what to learn), so it asks nothing. */
function answersFromPlan(p, e) {
  const a = {}, type = p.type && p.type.from === 'pack' ? GAME_TYPES.find(x => x.id === p.type.id) : null;
  a.kind = e.engine === 'classroom' ? e.template || 'classquiz' : e.engine === '2d' && e.art ? e.template : type ? type.template || (e.engine === 'world3d' ? 'island' : 'runner') : (p.type && detectKind(p.type.text)) || (e.engine === 'world3d' ? 'island' : DEFAULT_KIND);
  if (e.engine === '2d' && a.kind === 'island') a.kind = DEFAULT_KIND;
  const names = [...p.characters.map(c => choiceLabel('character', c)), p.world ? choiceLabel('world', p.world) : ''].filter(Boolean);
  let theme = null; for (const n of names) { theme = detectTheme(n); if (theme) break; }
  a.theme = theme ? theme.key : '';
  const learn = p.learn.find(l => l.id !== 'fun');
  a.learn = learn ? (learn.id ? LEARN_WORDS[learn.id] : learn.text) : 'none';
  a.players = a.kind === 'duel' ? 'two' : 'solo';
  return a;
}
/** The honest line about the parts that are not in the packs (said before the plan). */
function customLine(p, e) {
  const parts = customParts(p); if (!parts.length) return '';
  const said = parts.map(k => `${PART_WORDS[k]} (${k === 'type' ? p.type.text : k === 'world' ? p.world.text : p.characters.find(c => c.from === 'custom').text})`);
  return `Your own ${said.join(' and ')} ${parts.length > 1 ? 'are' : 'is'} not in our packs. I can only use my simple building blocks right now, so I made the closest simple thing I can${e.engine === 'kit2' && p.world && p.world.from === 'custom' ? `, starting in ${worldById(e.world).name} so your characters can be in it` : ''}. `;
}
/** The first build of a game that came from the setup steps. k2: the plan's Kit 2 pick, or null. */
async function buildFromPlan(ctx, m, k2) {
  const p = ctx.plan, e = planEngine(p);
  if (e.engine === 'canvas') return buildCanvas(ctx, m);
  m.plan = { engine: e.engine, custom: customParts(p) };
  m.answers = { ...m.answers, ...answersFromPlan(p, e) }; m.skip = true;
  const line = customLine(p, e); if (line) await say(ctx, line);
  if (k2) {
    const cant = [...e.missing, ...e.more, ...e.friends].map(id => characterById(id)).filter(Boolean).map(c => c.name);
    if (cant.length) await say(ctx, `I could not add ${cant.join(', ')} this time. `);
    return buildKit2(ctx, m, k2, say);
  }
  if (e.engine === '2d' && e.plain) await say(ctx, 'Only running and catching games draw our worlds and characters in 2D so far, so this one keeps the classic look. ');
  return build(ctx, m);
}

// ---- A classroom activity (Oomba Canvas): the starter with the plan's topic, help and way of playing ------------------
const CANVAS_CHIPS = ['Make it harder', 'Add a number line step', 'Make it an arcade game instead'];
async function buildCanvas(ctx, m) {
  const p = ctx.plan, t = tFor(ctx.locale || 'en'), data = canvasActivity(p, t), title = data.task.title;
  m.built = true;
  await say(ctx, `Here is my plan: a classroom lesson${p.grade ? ` for grade ${p.grade}` : ''}. Students practise ${p.topic ? topicLabel(p.topic, t) : 'equivalent fractions'}, one problem at a time, with steps and up to 3 hints. Building it now…\n\n`);
  await ctx.tools.exec('set_game', { title, icon: '🧮', description: 'A classroom activity: build it, check it, one step at a time.', category: 'learning', tags: ['activity', p.tool || 'canvas'], players: 1, cover: 'mint' });
  const s = await ctx.tools.exec('start_from_template', { template: 'canvas', notes: 'Started your classroom activity' });
  if (!s.ok) { await say(ctx, 'Hmm, I could not start the activity. Ask me again!'); return; }
  // a plan that calls for figures (plan.figures): figure questions drawn by Oomba Figures, and its pinned tag first
  if (p.figures) Object.assign(data, figureSample(data));
  // (the core's tag and exactly the packs its figures' kinds need: figTag adds them from the kinds)
  const kinds = p.figures ? [...(data.problems || []), ...(data.gen ? [data.gen] : [])].map(q => q && q.fig && q.fig.kind).filter(Boolean) : [];
  const cur0 = await ctx.tools.current(), withFigs = p.figures ? cur0.html.replace(/(<script\b[^>]*\/vendor\/oomba-canvas\/)/, `${figTag('oomba-figures', undefined, { kinds })}\n$1`) : cur0.html;
  const cur = { ...cur0, html: withFigs }, html = withActivityData(cur.html, data).replace(/<title>[^<]*<\/title>/, `<title>${title.replace(/[<&]/g, '')}</title>`);
  const r = await ctx.tools.exec('write_game', { html, notes: `${title}: a fresh set for each student` });
  if (!r.ok) { await say(ctx, 'Hmm, the activity check found a problem. Ask me to fix it and I will!'); return; }
  await say(ctx, `I made ${title}: 5 problems where students build each answer, with steps and up to 3 hints. Each student gets a fresh set.\n\n✅ Every problem checked: each one can be solved, and an empty start is never right.\n📈 Each finished set goes to Progress.`);
  await ctx.tools.exec('ask_user', { question: 'What should we change next?', options: CANVAS_CHIPS });
}
/** The mock's figure activity (a plan with figures): a free-body question, a Bohr model, a thermometer reading and a ray
 *  diagram, each with its worked answer; with a generator purpose, a free-body generator (each New sheet a fresh set). */
function figureSample(data) {
  const problems = [
    { tool: 'figure.number', q: 'A 2 kg box is pushed with 10 N to the right. Friction is 4 N. What is the net force on the box?', fig: { kind: 'freeBody', body: 'box', label: '2 kg', forces: [{ name: 'W', dir: 'down', size: 19.6 }, { name: 'N', dir: 'up', size: 19.6 }, { name: 'F', dir: 'right', size: 10 }, { name: 'Ff', dir: 'left', size: 4 }] }, answer: 6, unit: 'N', work: ['Up and down balance: 19.6 N each way.', 'Sideways: 10 N − 4 N', '= 6 N to the right'] },
    { tool: 'figure.number', q: 'How many electrons are in the outer shell of this sodium atom?', fig: { kind: 'bohr', element: 'Na', hide: 'electrons' }, answer: 1, work: ['Sodium has 11 electrons: 2, then 8, then 1.', 'The outer shell has 1 electron.'] },
    { tool: 'figure.number', q: 'What temperature does the thermometer show?', fig: { kind: 'reading', type: 'thermometer', value: 23.5, min: -10, max: 50, step: 1, major: 10, hide: 'value' }, answer: 23.5, dp: 1, unit: '°C', work: ['Each small mark is 1 °C.', 'The liquid stops half way between 23 and 24.', 'The reading is 23.5 °C.'] },
    { tool: 'figure.choice', q: 'The object is 25 cm from a converging lens with a focal length of 10 cm. What kind of image does it make?', fig: { kind: 'rays', type: 'convex-lens', f: 10, u: 25, h: 4 }, choices: ['real and upside down', 'virtual and upright'], answer: 0, work: ['The object is further away than F, so the rays meet on the other side.', 'The image is real and upside down.'] },
  ];
  const gen = { tool: 'figure.number', vars: { m: [2, 10], a: [1, 5] }, q: 'A {m} kg cart speeds up at {a} m/s². What is the net force on it?', fig: { kind: 'freeBody', body: 'box', label: '{m} kg', forces: [{ name: 'F', dir: 'right', size: '{=m*a}' }] }, answer: 'm*a', dp: 0, unit: 'N', work: ['F = m × a', '= {m} × {a}', '= {=m*a} N'] };
  const gen2 = (data.config.purpose || []).includes('generator');
  return { problems, gen: gen2 ? gen : null, config: { ...data.config, count: gen2 ? 5 : problems.length, fresh: gen2 } };
}
/** A change to a classroom activity: harder numbers, or an arcade game instead (the mock's simple version of each). */
async function followUpCanvas(ctx, m, cur) {
  const { text, tools } = ctx, d = activityData(cur.html);
  if (/arcade|game instead|juego|jeu|spiel/i.test(text)) {
    await say(ctx, 'Okay! I turned it into an arcade quiz with the same kind of questions. ');
    m.answers = { ...m.answers, kind: 'quiz', learn: 'maths', theme: m.answers.theme || '' }; m.skip = true;
    return build(ctx, m);
  }
  if (d && d.data && /harder|bigger|more/i.test(text)) {
    const data = d.data, g = data.gen;
    if (g && g.digits) g.digits = Math.min(4, g.digits + 1);
    else if (g && g.dens) g.dens = [...new Set([...g.dens, 6, 8])].filter(x => x <= 12);
    data.config = { ...data.config, count: Math.min(8, (data.config && data.config.count || 5) + 1) };
    const r = await tools.exec('write_game', { html: withActivityData(cur.html, data), notes: 'A bit harder' });
    await say(ctx, r.ok ? 'Done: the numbers are a bit bigger, and there is one more problem in each set. It passed the activity check.' : 'Hmm, that change did not pass the activity check, so I kept the old one.');
  } else await say(ctx, 'I can make it harder or turn it into an arcade game. The real Builder can do much more!');
  await tools.exec('ask_user', { question: 'What should we change next?', options: CANVAS_CHIPS });
}

/** The runner's checkpoint: null when the build was stopped, else the new messages (read and used at once). */
async function readNew(ctx, round, wait = false) {
  const b = ctx.between ? await ctx.between(round, { waitMs: wait ? inboxWait() : 0 }) : { add: [] };
  if (b.stop) return null;
  if (b.add.length) { (ctx.steps || NO_STEPS).start('read', { m: b.add.length }); if (ctx.settle) await ctx.settle(); }
  return b.add;
}

export async function run(ctx) {
  (ctx.steps || NO_STEPS).start('blocks');
  const st = ctx.state; st.mock = st.mock || { asked: [], answers: {} };
  const m = st.mock;
  const early = await readNew(ctx, 1);   // also the messages a follow-on build starts with
  if (early === null) return { model: 'mock' };
  await acknowledgeUploads(ctx);
  // Carried on after a restart, or a Continue: the message is the earlier one.
  const base = (ctx.resume && ctx.resume.original) || ctx.text;
  const saved = !!(ctx.resume && ctx.resume.versions && ctx.resume.versions.length && (await ctx.tools.current()));
  if (saved && !early.length) {
    const v = ctx.resume.versions.at(-1).number;
    await say(ctx, `I'm back! Your game is saved as version ${v}, so I carried on from there.`);
    await ctx.tools.exec('test_notes', { checklist: CHECK.default });
    await ctx.tools.exec('ask_user', { question: 'What should we change next?', options: nextChips(readTune((await ctx.tools.current()).html)) });
    return { model: 'mock', tokensIn: 0, tokensOut: 0 };
  }
  // With a version saved before the restart, only the new messages are still to do.
  let text = [saved ? '' : base, ...early.map(e => e.text)].filter(Boolean).join('\n');
  if (early.length && base) await say(ctx, ctx.resume ? "I'm back, and I got your new message! " : 'Got your new message too! ');
  for (let pass = 0; pass < 4; pass++) {
    const cur = await ctx.tools.current();
    if (!text) { if (!cur) await ctx.tools.exec('ask_user', { question: 'What kind of game should we make?', options: KIND_CHIPS }); }
    else {
      // The engine choice (kit2.js): a Kit 2 game, or a pick of one of the ready-made 3D worlds or characters, goes to
      // the Kit 2 side (mock-kit2.js); everything else is the old kit, exactly as before.
      // The 2D art (art2d.js): a 2D game that picks or names a world, a sprite hero or an animal draws with it. A new
      // running or catching game with a sprite animal the described 3D world does not have is built in 2D.
      // A first message from the setup steps: the plan decides (pack choices as given), and nothing is asked.
      const planned = !!ctx.plan && !cur && pass === 0;
      // The classroom focus (config.arcade off): only a game already on the 2D art or Kit 2 keeps it.
      const focus = !config.arcade;
      const a2 = planned || (focus && !(cur && isArt2dGame(cur.html))) ? null : wantsArt2d(st, text, cur, pickKit2(text));
      if (a2 && a2.force2d) delete st.kit2;
      const k2 = planned ? engineFor(st, ctx.plan, text, cur) : focus ? engineFor(st, null, text, cur) : a2 && a2.force2d ? null : wantsKit2(st, text, cur), c2 = { ...ctx, text };
      m.art2d = k2 ? null : planned ? art2dFor(st, ctx.plan, cur) : a2; if (k2) delete st.art2d;
      if (planned) await buildFromPlan(c2, m, k2);
      else if (cur && canvasVersion(cur.html)) await followUpCanvas(c2, m, cur);
      else if (cur && isKit2Game(cur.html)) await followUpKit2(c2, m, cur, k2 || {}, say);
      else if (cur && k2) await buildKit2(c2, m, k2, say, { replaces: await ctx.tools.game() });
      else if (k2) await buildKit2(c2, m, k2, say);
      else if (cur) await followUp(c2, m, cur);
      else await plan(c2, m);
    }
    const fu = await readNew(ctx, pass + 2, true);   // after a question (the answer) or a version (a change)
    if (!fu || !fu.length) break;
    await say(ctx, 'Got your new message! ');
    text = fu.map(e => e.text).join('\n');
  }
  return { model: 'mock', tokensIn: 0, tokensOut: 0 };
}
export { hasLayer };
