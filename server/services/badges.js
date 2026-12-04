// Numbers shown on the nav tabs. Friends tab = pending friend requests + unread chat messages. Me = a grown-up's link
// request waiting for the child's answer (services/family.js).
import { qa } from '../db.js';
import { pendingCount, familiesOn } from './family.js';
import { unseenAsks } from './sparks.js';
import { noFriendsAccount } from './schools.js';
import { incomingCount } from './friends.js';
export async function navBadges(user) {
  if (!user) return { friends: 0 };
  const me = familiesOn() ? await pendingCount(user) : 0;
  // Staff have no friends: a request row that should not exist never lights a badge (services/friends.js ends it).
  const reqs = (await noFriendsAccount(user)) ? 0 : await incomingCount(user.id);   // never counts a request from a staff account
  const unread = (await qa.get("SELECT COUNT(*) n FROM chat_messages WHERE to_id=? AND read_at IS NULL AND status='ok'", user.id)).n;
  // The platform admin: games waiting for a person on the team (the review queue).
  const review = user.role === 'admin' ? (await qa.get("SELECT COUNT(*) n FROM games WHERE pending_version_id IS NOT NULL AND status<>'deleted'")).n : 0;
  // A grown-up: their children's "Ask my grown-up" not seen yet (the Family tab).
  const asks = familiesOn() && user.account_type === 'grownup' ? await unseenAsks(user.id) : 0;
  return { friends: reqs + unread, requests: reqs, unread, me, review, asks };
}

/** Where a "new messages" link takes this person: straight into the thread when every unread message is from one
 *  person (a friend, or the Oomba team), else the chat inbox. So a badge is one tap from what lit it. */
export async function unreadHref(user) {
  if (!user) return '/chat';
  const from = await qa.all("SELECT DISTINCT u.username FROM chat_messages m JOIN users u ON u.id=m.from_id WHERE m.to_id=? AND m.read_at IS NULL AND m.status='ok' LIMIT 2", user.id);
  return from.length === 1 ? `/chat/${encodeURIComponent(from[0].username)}` : '/chat';
}
