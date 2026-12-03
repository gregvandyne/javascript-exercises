// Hub windows (docs/plans/hub-teacher-area.md; docs/decisions.md "Hub: windows (3 Dec 2026)"), behind HUB_WINDOWS (off by
// default). On, a class's teachers get the Hub's movable windows (public/js/hub-windows.js): for now a board file's Open
// big opens in one. HUB_WINDOWS_USERS narrows it to the teachers named there while it is tried out (empty or '*': every
// teacher). Off, nothing on the Hub changes: the page sends no flag, loads no window code and no window styles.
import { config } from '../config.js';

/** Is HUB_WINDOWS on at all? */
export const hubWindowsOn = () => !!config.hubWindows;

/** Does this account get the Hub's windows? (The Hub's own gate decides who reaches the Hub; this only narrows it.) */
export function hubWindowsFor(u) {
  if (!hubWindowsOn() || !u || u.is_guest || u.banned) return false;
  const list = config.hubWindowsUsers || [];
  return !list.length || list.includes('*') || list.includes(String(u.username || '').toLowerCase());
}
