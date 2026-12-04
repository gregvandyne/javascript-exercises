// The Teacher Area's cards (public/js/hub-area-list.js; docs/decisions.md "Hub: the Teacher Area (4 Dec 2026)"):
// who, progress, needs help, working now, Past due, Ready cards from My desk, and the fixed order.
import test from 'node:test';
import assert from 'node:assert/strict';
const { areaCards, searchCards, NEEDS_RULES } = await import('../../public/js/hub-area-list.js');

const NOW = Date.UTC(2026, 11, 4, 15);
const HOUR = 3600e3;
const students = [{ id: 'u1', name: 'Ava' }, { id: 'u2', name: 'Ben' }, { id: 'u3', name: 'Cy' }];
const room = { groups: [{ id: 'g1', name: 'Reds', color: '#f00' }], members: { u1: 'g1', u2: 'g1' }, students };
const ho = {
  handouts: [
    { id: 'h-old', title: 'Old game', icon: '🎮', target: 'all', at: 1, play: '/play/old' },
    { id: 'h-new', title: 'New game', icon: '🎲', target: 'all', at: 5 },
    { id: 'h-grp', title: 'Group game', icon: '🧩', target: 'group', ids: ['u1', 'u2'], at: 3 },
    { id: 'h-due', title: 'Due soon', icon: '📘', target: 'all', at: 2, due: '2026-12-05', dueBy: NOW + 24 * HOUR },
    { id: 'h-late', title: 'Was due', icon: '📕', target: 'all', at: 2, due: '2026-12-03', dueBy: NOW - 24 * HOUR },
    { id: 'h-done', title: 'Finished', icon: '✅', target: 'all', at: 4 },
    { id: 'c-1', title: 'From Overview', icon: '📄', cls: true, at: 0, students: 3 },
  ],
  desks: {
    u1: [{ id: 'h-old' }, { id: 'h-new', pct: 20 }, { id: 'h-grp' }, { id: 'h-due' }, { id: 'h-late', done: true }, { id: 'h-done', done: true }],
    u2: [{ id: 'h-old' }, { id: 'h-new' }, { id: 'h-grp' }, { id: 'h-due' }, { id: 'h-late' }, { id: 'h-done', done: true }],
    u3: [{ id: 'h-old' }, { id: 'h-new' }, { id: 'h-due' }, { id: 'h-late' }, { id: 'h-done', done: true }],
  },
  tools: [{ id: 't-1', title: 'Fraction circles', icon: '🥧', target: 'all', students: 3 }],
};

test('every assigned thing is a card, with who has it', () => {
  const cards = areaCards(ho, room, { now: NOW });
  const by = Object.fromEntries(cards.map(c => [c.id, c]));
  assert.equal(cards.length, 8);
  assert.deepEqual(by['h-grp'].who, { kind: 'group', groupId: 'g1' });
  assert.equal(by['h-grp'].students, 2);
  assert.deepEqual(by['h-old'].who, { kind: 'all' });
  assert.equal(by['t-1'].kind, 'tool');
  assert.equal(by['c-1'].kind, 'class');
  assert.equal(by['h-old'].play, '/play/old');
  assert.equal(by['h-new'].play, undefined);
});

test('states: in progress, all done, past due, assigned', () => {
  const by = Object.fromEntries(areaCards(ho, room, { now: NOW }).map(c => [c.id, c]));
  assert.equal(by['h-new'].state, 'progress');
  assert.deepEqual(by['h-new'].progress, { done: 0, started: 1, notStarted: 2 });
  assert.equal(by['h-done'].state, 'done');
  assert.equal(by['h-late'].state, 'late');
  assert.equal(by['h-due'].state, 'assigned');
  assert.equal(by['h-old'].state, 'assigned');
});

test('needs help counts students with a stuck, tries or reading reason on the card; a hand up does not', () => {
  assert.deepEqual(NEEDS_RULES, ['stuck', 'tries', 'reading']);
  const needs = [
    { id: 'u1', reasons: [{ rule: 'stuck', on: 'h-old' }, { rule: 'tries', on: 'h-old' }] },
    { id: 'u2', reasons: [{ rule: 'hand', on: 'h-old' }, { rule: 'overdue' }] },
    { id: 'u3', reasons: [{ rule: 'reading', on: 'h-old' }] },
  ];
  const by = Object.fromEntries(areaCards(ho, room, { needs, now: NOW }).map(c => [c.id, c]));
  assert.equal(by['h-old'].needs, 2);
  assert.equal(by['h-old'].state, 'needs');
  assert.equal(by['h-new'].needs, 0);
});

test('working now counts live desks on the card that are not away, and comes first', () => {
  const live = { u1: { st: 'working', on: 'h-due' }, u2: { st: 'stuck', on: 'h-due' }, u3: { st: 'away', on: 'h-due' } };
  const needs = [{ id: 'u1', reasons: [{ rule: 'stuck', on: 'h-old' }] }];
  const cards = areaCards(ho, room, { live, needs, now: NOW });
  assert.equal(cards[0].id, 'h-due');
  assert.equal(cards[0].working, 2);
  assert.equal(cards[0].state, 'live');
  assert.equal(cards[1].id, 'h-old', 'needs help next');
});

test('order: live, needs help, then due soonest, then newest; Ready cards last', () => {
  const staged = [{ id: 'm1', title: 'Saved for later', icon: '⭐' }, { id: 'm2', title: 'Counters', icon: '🧮', tool: true }];
  const ids = areaCards(ho, room, { staged, now: NOW }).map(c => c.id);
  assert.deepEqual(ids, ['h-late', 'h-due', 'h-new', 'h-done', 'h-grp', 'h-old', 't-1', 'c-1', 'm1', 'm2']);
  assert.deepEqual(ids.slice(0, 2), ['h-late', 'h-due'], 'due dates first, soonest first');
  assert.deepEqual(ids.slice(2, 5), ['h-new', 'h-done', 'h-grp'], 'then newest');
  assert.deepEqual(ids.slice(-2), ['m1', 'm2']);
  const ready = areaCards(ho, room, { staged, now: NOW }).filter(c => c.kind === 'ready');
  assert.ok(ready.every(c => c.state === 'ready' && c.who === null));
  assert.equal(ready[1].tool, true);
});

test('nothing assigned and nothing ready: no cards', () => {
  assert.deepEqual(areaCards({ handouts: [], desks: {}, tools: [] }, {}, { now: NOW }), []);
  assert.deepEqual(areaCards(null, undefined), []);
});

test('search: every word somewhere in the title, any case', () => {
  const cards = areaCards(ho, room, { now: NOW });
  assert.deepEqual(searchCards(cards, 'GAME old').map(c => c.id), ['h-old']);
  assert.equal(searchCards(cards, '  ').length, cards.length);
  assert.equal(searchCards(cards, 'zebra').length, 0);
});
