// "Pick a name for me" on the sign-up forms for kids (routes/onboarding.js /signup/kid, routes/family.js a child's
// account; docs/decisions.md "Usernames: no junk names (4 Dec 2026)"). A kid who types "xxxxxxx" or "111" usually just
// wants to get past the box: a ready, kind, made-up name gets them through faster. Names are a kind adjective and an
// animal (the Live nicknames' words, services/classlive-names.js) and two digits, "BraveOtter42": never a real name,
// always 16 characters or fewer, each one free and passing the username rules (services/textfilter.js cleanName).
import crypto from 'node:crypto';
import { qa } from '../db.js';
import { ADJECTIVES, ANIMALS } from './classlive-names.js';
import { cleanName } from './textfilter.js';
import { isRetiredName } from '../auth.js';

const any = list => list[crypto.randomInt(list.length)];
const draw = () => {
  const base = `${any(ADJECTIVES)}${any(ANIMALS)}`;
  const n = String(10 + crypto.randomInt(90));
  return base.length + n.length <= 16 ? base + n : base.slice(0, 16 - n.length) + n;
};
/** One name idea that passes the username rules (some numbers are on the word lists, "55" among them); not checked
 *  against taken names. */
export function nameIdea() {
  for (;;) { const v = draw(); if (cleanName(v).ok) return v; }
}
/** Up to `count` different name ideas nobody has, each passing the username rules. */
export async function nameIdeas(count = 3) {
  const out = [];
  for (let i = 0; i < count * 8 && out.length < count; i++) {
    const v = nameIdea();
    if (out.some(x => x.toLowerCase() === v.toLowerCase()) || (await isRetiredName(v))) continue;
    if (await qa.get('SELECT 1 FROM users WHERE username=? COLLATE NOCASE', v)) continue;
    out.push(v);
  }
  return out;
}
