// The race audit, billing part (docs/plans/zero-downtime-deploys.md PR 2e; docs/plans/db-async-rmw.md; the rest is in
// races.test.js): a Stripe event delivered many times at once is processed once, and a school's teacher seats given at
// once never pass the number bought. Billing is on against the fake Stripe (tests/support/fake-stripe.js); every key
// and secret here is a short fake value.
import './_setup.js';
import test from 'node:test';
import assert from 'node:assert/strict';

const { startFakeStripe } = await import('../support/fake-stripe.js');
const SECRET = 'whsec_fake_race';
const fake = await startFakeStripe({ webhookSecret: SECRET, apiKey: 'rk_test_fake' });
process.env.STRIPE_API_KEY = 'rk_test_fake';
process.env.STRIPE_WEBHOOK_SECRET = SECRET;
process.env.STRIPE_API_BASE = fake.url;
process.env.BILLING_PUBLIC = '1';
const { uid, q } = await import('../../server/db.js');
const auth = await import('../../server/auth.js');
const B = await import('../../server/services/billing.js');
const SC = await import('../../server/services/schools.js');
const TP = await import('../../server/services/teacher-plan.js');

const N = 100;
const many = (fn, n = N) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));
test.after(async () => { await fake.close(); });

test('RACE-B1 a Stripe event delivered 100 times at once is processed once', async () => {
  const families = new Set(['racefam1']);
  B.registerOwnerKind('family', id => families.has(id));
  const cus = fake.customer().id;
  await B.linkCustomer(cus, 'family', 'racefam1');
  const sub = fake.subscription({ customer: cus });
  const ev = fake.event('customer.subscription.created', sub.id);
  const out = await many(() => B.processEvent(ev));
  assert.equal(out.filter(r => r.result === 'ok').length, 1, JSON.stringify([...new Set(out.map(r => r.result))]));
  assert.equal(out.filter(r => r.result === 'duplicate').length, N - 1);
  assert.equal((await q.get('SELECT COUNT(*) n FROM billing_events WHERE event_id=?', ev.id)).n, 1);
  assert.equal((await q.get('SELECT COUNT(*) n FROM billing_subscriptions WHERE stripe_subscription_id=?', sub.id)).n, 1);
});

test('RACE-B2 teacher seats: 100 given at once to different teachers give exactly the seats bought', async () => {
  const boss = await auth.createUser({ username: `RBoss${uid(4)}`, password: 'boss-password-12', role: 'admin' });
  const s = (await SC.createSchool(boss, { name: `Race School ${uid(4)}` })).school;
  const admin = await auth.getUser((await SC.createSchoolAccount(boss, s.id, { rosterName: 'Ms Admin', role: 'admin' })).user.id);
  const SEATS = 3;
  await q.run("INSERT INTO billing_grants(id, owner_kind, owner_id, plan, seats, until, created_at) VALUES (?, 'school', ?, 'teacher', ?, ?, ?)", uid(10), s.id, SEATS, Date.now() + 30 * 86400e3, Date.now());
  const teachers = [];
  for (let i = 0; i < 20; i++) teachers.push((await SC.createSchoolAccount(boss, s.id, { rosterName: `Teach ${i}`, role: 'teacher' })).user);
  const out = await many(i => TP.assignSeat(admin, s.id, teachers[i % teachers.length].id));
  const given = await q.all('SELECT user_id FROM teacher_seats WHERE school_id=?', s.id);
  assert.equal(given.length, SEATS, 'never more seats than bought');
  assert.ok(out.filter(r => !r.ok).every(r => r.code === 'full'), JSON.stringify([...new Set(out.map(r => r.code || r.did))]));
});
