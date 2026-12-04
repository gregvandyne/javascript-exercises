// The live setup in the Oomba chat (docs/decisions.md "Chat: live setup in the chat (1 Dec 2026)";
// services/companion-actions/live.js hostLive, services/live-setup.js, public/js/companion-live.js):
//   - the card asks the setup questions itself (activity, questions, class, who can join, most players, teams, scoring)
//     and its Open the room opens the SAME room the Hub's setup form opens (POST /api/live/sessions) for those answers;
//   - the form's limits hold (the activity's player cap, teams off or 2 to 4, scoring avg or sum, only what the card
//     offers): a bad answer leaves the card open and opens nothing;
//   - teacher only: a student, another teacher's class and a teacher without the chat get nothing;
//   - the room opens in the class's Hub with no setup layer (?live=room: its host room in the Hub's layer), and the Hub's own layer makes
//     the chat step aside (never a layer over or beside the open chat);
//   - Host live on a search card gives this card at once, for that activity only.
// Harness: tests/unit/_companion-actions-harness.js.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { findAsync } from '../../server/db/each.js';
const H = await import('./_companion-actions-harness.js');
const { config } = await import('../../server/config.js');
const { qa } = await import('../../server/db.js');
const LS = await import('../../server/services/classlive-sessions.js');
const LSU = await import('../../server/services/live-setup.js');
const AC = await import('../../server/services/companion-actions/index.js');
const games = await import('../../server/services/games.js');
const { getUser } = await import('../../server/auth.js');
await H.boot();
test.after(() => LS._reset());
config.liveTeams = true;

const room = x => { const s = LS.hostSession(x.teacher.id); return s && s.phase !== 'ended' ? s : null; };
const endAll = async x => { const s = room(x); if (s) await LS.endSession(s.id, 'ended'); };
/** What makes two rooms the same setup (not their ids, codes or times). */
const setupOf = s => ({ mode: s.mode, gameId: s.gameId, audience: s.audience, classId: s.classId, quiz: s.quiz, nameMode: s.nameMode, capacity: s.capacity,
  settings: s.settings, teams: s.teams && s.teams.on ? { n: s.teams.n, scoring: s.teams.scoring } : null, items: (s.allItems || []).length, shared: !!s.shared });
const quizPick = card => card.form.picks.find(p => p.ask && p.v === 'mode:battle') || card.form.picks.find(p => p.ask);

test('the card asks the setup questions; Open the room opens the same room the Hub\'s form opens for those answers', async () => {
  const x = await H.world();
  const c = await H.ask(x, 'hostLive', {}, undefined, 'Host a live activity with my class');
  assert.equal(c.r.waitingForTeacher, true, JSON.stringify(c.r));
  assert.match(c.r.what, /The card asks the setup questions itself/);
  const f = c.card.form;
  assert.equal(f.kind, 'live');
  assert.ok(f.picks.length >= 1 && f.picks.every(p => p.cap >= 2 && p.players.at(-1) === p.cap), JSON.stringify(f.picks));
  assert.deepEqual(f.teams.map(t => t.v), [0, 2, 3, 4]);
  assert.deepEqual(f.scoring.map(t => t.v), ['avg', 'sum']);
  assert.deepEqual(f.join.map(t => t.v), [0, 1]);
  assert.ok(f.sets[0].v === 'bank' && f.subjects.some(s => s.v === 'science') && f.levels.some(l => l.v === 'a10'));
  assert.equal(room(x), null, 'nothing before the tap');
  const pick = quizPick(c.card);
  const tap = { pick: pick.v, set: 'bank', subject: 'science', level: 'a10', count: 15, max: Math.min(20, pick.cap), teams: 3, scoring: 'sum', share: false };
  const done = await H.doIt(x, c.bot, JSON.stringify(tap));
  const chat = room(x);
  assert.ok(chat, 'the room is open');
  assert.equal(chat.classId, x.A.id); assert.equal(chat.audience, 'class');
  assert.equal(chat.settings.maxPlayers, tap.max);
  assert.deepEqual({ on: chat.teams.on, n: chat.teams.n, scoring: chat.teams.scoring }, { on: true, n: 3, scoring: 'sum' });
  assert.ok(done.change.lines.some(l => /students join/.test(l)));
  // The done card reads back what the room was made with (the staging recheck: the teacher sees their own picks).
  assert.ok(done.change.lines.some(l => /· Science · Ages 10/.test(l) && /Number of questions: 15/.test(l)), JSON.stringify(done.change.lines));
  assert.ok(done.change.lines.includes(`Only my class · Most players: ${tap.max} · Teams: 3 · Total points`), JSON.stringify(done.change.lines));
  const fromChat = setupOf(chat);
  await LS.endSession(chat.id, 'ended');
  // The Hub's setup form, the same answers (its fields as views/live.js posts them).
  const form = { pick: pick.v, set: 'bank', bankSubject: 'science', bankLevel: 'a10', bankCount: '15', audience: 'class', classId: x.A.id, maxPlayers: String(tap.max), teams: '3', scoring: 'sum', ...(await LSU.formSettings(x.teacher)) };
  const r = await H.post('/api/live/sessions', form, x.tc);
  assert.equal(r.status, 200, await r.clone().text());
  assert.deepEqual(setupOf(room(x)), fromChat);
  await endAll(x);
});

test('chatBody reads the answers into exactly the form\'s fields; the share answer opens the room to the code too', async () => {
  const x = await H.world();
  const c = await H.ask(x, 'hostLive', { topic: 'math', level: 'a8', players: '12', teams: '2', scoring: 'total' });
  const def = c.card.form.def;
  assert.equal(def.subject, 'math'); assert.equal(def.max, 12); assert.equal(def.teams, 2); assert.equal(def.scoring, 'sum');
  const d = await qa.get("SELECT turns FROM oomba_chats WHERE owner_id=? AND surface='companion'", x.teacher.id);
  const data = JSON.parse(d.turns).at(-1).note.action.data;
  const b = await LSU.chatBody(x.teacher, data, JSON.stringify({ share: true }));
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.equal(b.share, true);
  for (const k of ['pick', 'audience', 'classId', 'maxPlayers', 'teams', 'scoring']) assert.ok(k in b.body, k);
  assert.equal(b.body.maxPlayers, 12); assert.equal(b.body.teams, 2); assert.equal(b.body.scoring, 'sum');
  const done = await H.doIt(x, c.bot, JSON.stringify({ share: true, teams: 0 }));
  assert.equal(room(x).shared, true, 'anyone with the code can join');
  assert.equal(room(x).settings.maxPlayers, 12);
  assert.ok(!room(x).teams || !room(x).teams.on, 'no teams');
  // The done card reads back who can join and the teams from the room too (the staging recheck of #844).
  assert.ok(done.change.lines.includes('My class and anyone with the code · Most players: 12 · Teams: Off'), JSON.stringify(done.change.lines));
  await endAll(x);
});

test('the limits hold: a bad answer keeps the card open and opens nothing; the AI\'s numbers are checked too', async () => {
  const x = await H.world();
  const c = await H.ask(x, 'hostLive', {});
  const pick = quizPick(c.card);
  const bad = [{ max: pick.cap + 1 }, { max: 1 }, { max: 'lots' }, { teams: 5 }, { teams: 6 }, { teams: 1 }, { teams: 2, scoring: 'most' }, { pick: 'mode:nope' },
    { pick: 'game:someone-elses' }, { set: 'set:not-mine' }, { subject: 'astrology' }, { level: 'a99' }, { count: 7 }, { classId: x.O.id }, '{not json'];
  for (const v of bad) {
    const r = await H.act(x, c.bot.id, 'actionDo', typeof v === 'string' ? v : JSON.stringify({ pick: pick.v, ...v }));
    assert.equal(r.status, 400, `${JSON.stringify(v)}: ${await r.clone().text()}`);
    assert.equal((await r.json()).code, 'liveSetup', JSON.stringify(v));
    assert.equal(room(x), null, `${JSON.stringify(v)} opened a room`);
  }
  assert.equal((await H.lastBot(x)).note.action.state, 'open', 'the card stays open');
  // Teams only where the activity has them (Doodle Hoot takes turns).
  const doodle = c.card.form.picks.find(p => p.v === 'mode:doodle');
  if (doodle) {
    assert.equal(doodle.teams, false);
    const r = await H.act(x, c.bot.id, 'actionDo', JSON.stringify({ pick: 'mode:doodle', teams: 2 }));
    assert.equal(r.status, 400);
  }
  await H.refused(x, 'hostLive', { players: '999' }, /Most players for this activity is 2 to \d+/);
  await H.refused(x, 'hostLive', { teams: '5' }, /Teams are off, or 2, 3 or 4/);
  await H.refused(x, 'hostLive', { scoring: 'loudest' }, /avg .* or sum/);
  await H.refused(x, 'hostLive', { gameId: 'no-such-activity' }, /cannot be played live/);
  // A good answer still works after all that.
  await H.doIt(x, c.bot, JSON.stringify({ pick: pick.v, max: pick.cap, teams: 0 }));
  assert.equal(room(x).settings.maxPlayers, pick.cap);
  assert.equal(room(x).teams.on, false);
  await endAll(x);
});

test('teacher only: students, other teachers\' classes and people without the chat get nothing', async () => {
  const x = await H.world();
  // A student (and a child's account) never gets the chat, its card or a room.
  const kid = await H.cookieFor(x.maya.id);
  const r1 = await H.post('/api/companion/chat/act', { turnId: 'x', act: 'actionDo', value: '{}' }, kid);
  assert.equal(r1.status, 404);
  assert.match((await AC.planAction(await getUser(x.maya.id), { page: { type: 'other' }, lang: 'en', names: [], out: {} }, 'hostLive', {})).error, /Only school staff/);
  // Another teacher's class is refused before any card, and on the card's class answer.
  await H.refused(x, 'hostLive', { classRef: 'Room 20 Bears' }, /not one of the teacher's classes/, { type: 'teach' });
  // With several classes and none named, the card asks which (only the teacher's own).
  const c = await H.ask(x, 'hostLive', {}, { type: 'teach' });
  const ids = c.card.form.classes.map(k => k.v);
  assert.ok(ids.includes(x.A.id) && ids.includes(x.B.id) && !ids.includes(x.O.id), JSON.stringify(ids));
  let r = await H.act(x, c.bot.id, 'actionDo', JSON.stringify({ classId: x.O.id }));
  assert.equal(r.status, 400); assert.equal(room(x), null);
  // Another teacher cannot tap this teacher's card (each chat is its owner's).
  r = await H.post('/api/companion/chat/act', { turnId: c.bot.id, act: 'actionDo', value: JSON.stringify({ classId: x.A.id }) }, await H.cookieFor(x.other.id));
  assert.notEqual(r.status, 200); assert.equal(room(x), null);
  await H.doIt(x, c.bot, JSON.stringify({ classId: x.B.id }));
  assert.equal(room(x).classId, x.B.id);
  await endAll(x);
});

test('the room opens in the class\'s Hub with no setup layer; the Hub\'s own layer makes the chat step aside', async () => {
  const x = await H.world();
  const was = { homeroom: config.homeroom, users: config.homeroomUsers };
  config.homeroom = true; config.homeroomUsers = [...(config.homeroomUsers || []), x.teacher.username.toLowerCase()];
  try {
    const c = await H.ask(x, 'hostLive', {});
    const done = await H.doIt(x, c.bot);
    const open = done.change.links.find(l => l.primary);
    assert.equal(open.href, `/class/${x.A.id}/hub?live=room`, JSON.stringify(done.change.links));
    assert.ok(done.change.lines.some(l => /open in its Hub/.test(l)) && done.change.lines.some(l => /Live pill/.test(l)), JSON.stringify(done.change.lines));
    const hub = await H.get(open.href, x.tc);
    assert.equal(hub.status, 200);
    await endAll(x);
  } finally { config.homeroom = was.homeroom; config.homeroomUsers = was.users; }
  // The Hub: ?live=room opens the room's host room and never the setup layer (liveHref, /live?...) for it; the chat's
  // 'oomba:live' does the same; opening the layer (the Hub's own Host live) sends 'oomba:yield' first, and the chat
  // minimizes; on a phone the bubble stays out of the layer's way.
  const hr = fs.readFileSync('public/js/homeroom.js', 'utf8'), lg = fs.readFileSync('public/js/homeroom-livegame.js', 'utf8');
  const cj = fs.readFileSync('public/js/companion.js', 'utf8'), css = fs.readFileSync('public/css/companion.css', 'utf8');
  assert.match(hr, /if \(lv === ROOM_ONLY\) LGH\.room\(\); else LGH\.openSoon\(liveHref\(lv, D\.classId\)\);/);
  assert.match(hr, /addEventListener\('oomba:live'/);
  assert.match(lg, /function show\(\) \{[^}]*document\.dispatchEvent\(new CustomEvent\('oomba:yield'/);   // (in a window, on a narrow screen only: the window sits beside the chat)
  assert.match(cj, /addEventListener\('oomba:yield', \(\) => \{ if \(chat\.state\(\)\.mode === 'open' && !docked\(\)\) chat\.setMode\('min'/);
  assert.match(css, /body\.hr-liveopen #oc-root>\.oc-bubble/);
  // The chat's activity cards: Open in Hub's Host live is the chat's own setup card, never the Hub's setup layer.
  const ca = fs.readFileSync('public/js/companion-assign.js', 'utf8');
  assert.match(ca, /h === 'live' && item\.turn \? `data-c="act" data-act="hostLiveCard"/);
  assert.match(cj, /noHand: liveOnly \|\| !!c\.noHand, turn: x\.id \}/);
});

test('Host live on an activity card: the setup card at once, for that activity; one that cannot be played live says so', async () => {
  const x = await H.world();
  H.standIn(() => 'Here are some.');
  await H.say(x, 'Find me something', { type: 'class', classId: x.A.id });
  const bb = await games.getGameBySlug('brain-board'), plain = await findAsync(
    await games.listVisible(x.teacher, { official: true, limit: 80 }),
    async g => !['brain-board', 'question-battle', 'quest-race', 'would-you-rather-live', 'atlas-quest-live', 'tug-of-math', 'doodle-hoot'].includes(g.slug) && !(await LSU.chatPicks(x.teacher, x.A, g.id)).length
  );
  assert.ok(bb && plain);
  // (the answer's cards, as the chat keeps them)
  const row = await qa.get("SELECT id, turns FROM oomba_chats WHERE owner_id=? AND surface='companion'", x.teacher.id), turns = JSON.parse(row.turns), last = turns.at(-1);
  last.note = { ...(last.note || {}), cards: [{ kind: 'game', id: bb.slug, title: bb.title, gameId: bb.id, host: `/live?game=${bb.id}` }, { kind: 'game', id: plain.slug, title: plain.title, host: `/live?game=${plain.id}` }] };
  await qa.run('UPDATE oomba_chats SET turns=? WHERE id=?', JSON.stringify(turns), row.id);
  // Not one of that answer's cards: nothing.
  let r = await H.act(x, last.id, 'hostLiveCard', `someone-else|${x.A.id}|en`);
  assert.equal(r.status, 404);
  r = await H.act(x, last.id, 'hostLiveCard', `${bb.id}|${x.A.id}|en`);
  assert.equal(r.status, 200, await r.clone().text());
  const card = (await H.lastBot(x)).note.action;
  assert.equal(card.action, 'hostLive'); assert.equal(card.form.named, true);
  assert.deepEqual(card.form.picks.map(p => p.v), ['mode:board']);
  assert.match(card.title, /Room 12 Owls/);
  assert.equal(room(x), null, 'nothing before Open the room');
  // An activity that cannot be played live (the old card's host link): one plain line, no card.
  r = await H.act(x, last.id, 'hostLiveCard', `${plain.id}||en`);
  assert.equal(r.status, 200);
  const said = await H.lastBot(x);
  assert.match(said.text, /can.t be hosted live from the chat/);
  assert.ok(!said.note || !said.note.action);
});
