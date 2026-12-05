// Work that must run once, however many ask for it at once (the race audit, PR 2e; docs/plans/db-async-rmw.md): an
// AI answer that is then cached, where two asks at once would each call the AI. The work never runs inside a
// transaction (it calls the network); instead a claim row says who is doing it.
//
//   await once(key, fn, { ttl })   runs fn once for every caller asking with this key at the same time:
//     - in this process, callers that arrive while it runs share its promise (and its result);
//     - across instances, a row in `claims` (INSERT ... ON CONFLICT DO UPDATE ... WHERE until < now: one statement)
//       says who runs it; another instance waits until the row goes (or its ttl passes, a crashed holder), then runs fn
//       itself, which by then finds the work done (fn re-reads its cache first).
//   await claim(key, ttl) / release(key)   the claim row alone (true when this call got it).
//   await exclusive(key, fn, { ttl })      runs fn while holding the claim, waiting (polling) for it first: one at a
//     time across instances, every caller's fn runs (a mutex, where once() shares one run). For work that calls the
//     network and must not interleave with the same work on another instance (a Stripe subscription's sync: fetch,
//     then write). A holder that went quiet past its ttl is passed over (as once()).
import { q, now } from '../db.js';

/** Take the claim on key for ttl ms. -> true when this call got it (none held, or the holder's ttl passed). */
export async function claim(key, ttl = 120e3) {
  const t = now();
  return (await q.run('INSERT INTO claims(key, until) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET until=excluded.until WHERE claims.until < ?', key, t + ttl, t)).changes === 1;
}
export async function release(key) { await q.run('DELETE FROM claims WHERE key=?', key); }

const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function exclusive(key, fn, { ttl = 120e3, poll = 100 } = {}) {
  const until = Date.now() + ttl;
  let got;
  while (!(got = await claim(key, ttl))) {
    if (Date.now() > until) break;
    await sleep(poll);
  }
  try { return await fn(); } finally { if (got) await release(key); }
}

const running = new Map();
export function once(key, fn, { ttl = 120e3, poll = 250 } = {}) {
  if (running.has(key)) return running.get(key);
  const p = (async () => {
    const until = Date.now() + ttl;
    let got;
    while (!(got = await claim(key, ttl))) {
      if (Date.now() > until) break;   // the holder went quiet past its ttl: run it anyway
      await sleep(poll);
    }
    try { return await fn(); } finally { if (got) await release(key); }
  })().finally(() => { running.delete(key); });
  running.set(key, p);
  return p;
}
