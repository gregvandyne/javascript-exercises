// A database write that a caller can't wait for (an event listener, a stream's send, a progress callback that must stay
// sync): it runs now, in the background, and a failure is logged, never thrown (an unhandled rejection would stop the
// server). On SQLite the statement still runs at once, in order; PR 2e's race audit lists every use. Returns a promise
// that settles when fn has (it never rejects), for a caller that waits later (the Builder's reply parts, before done).
import { log } from '../services/log.js';

export function background(what, fn) {
  const failed = e => { log('error', `${what} failed`, { error: e && e.message }); };
  try { return Promise.resolve(fn()).then(() => {}, failed); } catch (e) { failed(e); return Promise.resolve(); }
}
