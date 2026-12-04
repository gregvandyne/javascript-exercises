// Keeping bots off the sign-up forms (docs/decisions.md "Sign-up: bot checks (4 Dec 2026)"), with two checks a person
// never notices:
//   - a signed form token: every sign-up form carries a hidden "sg" (when the page was made, signed with the session
//     secret, auth.js sign). A sign-up with no token, a bad one, one sent under MIN_MS after the page was made, or one
//     older than MAX_MS is refused: a script posting straight to the API has none, and a bot filling the form at once
//     is too fast. A person whose page sat open for a day reloads it.
//   - a honeypot: a "website" field people cannot see or reach with Tab (class sr-hp, as the school-request form has had
//     since it began). A bot that fills every field fills it too.
// Every refusal is logged (signup.refused, with which check and which form, never the address or what was typed), so
// how many bots there are can be read from the logs. The per-address caps (services/ratelimit.js SIGNUP) stay as they
// were. On in production unless SIGNUP_GUARD=0 (an emergency switch); off in development and the tests unless
// SIGNUP_GUARD=1 (tests/unit/signup-guard.test.js). Google sign-up is not here: Google's own sign-in is the check.
import { html } from '../views/html.js';
import { config } from '../config.js';
import { sign } from '../auth.js';
import { log } from './log.js';

export const MIN_MS = 3000;
export const MAX_MS = 24 * 3600e3;
const mac = at => sign(`signup-form:v1:${at}`).slice(0, 32);

/** A fresh form token: "<made at, ms>.<signature>". */
export const formToken = (at = Date.now()) => `${at}.${mac(at)}`;

/**
 * Why this sign-up looks like a bot, or null: 'honeypot' (the hidden field was filled), 'token' (no token, a bad one,
 * or one too old), 'fast' (sent under MIN_MS after the page was made). body: the form's fields.
 */
export function botReason(body, now = Date.now()) {
  const b = body && typeof body === 'object' ? body : {};
  if (String(b.website || '').trim()) return 'honeypot';
  const m = /^(\d{12,14})\.([A-Za-z0-9_-]{32})$/.exec(String(b.sg || ''));
  if (!m || mac(Number(m[1])) !== m[2]) return 'token';
  const age = now - Number(m[1]);
  if (age > MAX_MS || age < -60e3) return 'token';
  if (age < MIN_MS) return 'fast';
  return null;
}

/** The two hidden fields every sign-up form carries (inside its <form>). */
export const guardFields = () => html`<input type="hidden" name="sg" value="${formToken()}"><div class="sr-hp" aria-hidden="true"><label for="sg-website">Website</label><input id="sg-website" name="website" tabindex="-1" autocomplete="off"></div>`;

/**
 * The check, for a sign-up API: true when it may go on; otherwise the reply is sent (400, "reload the page and try
 * again": a person who meets it does just that) and the refusal logged. form: which form, for the log.
 */
export function signupAllowed(req, res, form) {
  if (!config.signupGuard) return true;
  const why = botReason(req.body);
  if (!why) return true;
  log('info', 'signup.refused', { why, form });
  res.status(400).json({ error: req.t('auth.api.reloadSignup') });
  return false;
}
