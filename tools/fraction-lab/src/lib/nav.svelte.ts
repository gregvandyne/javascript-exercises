// Which screen is showing. In an Oomba game frame there is one page, so the screens are switched here instead of by
// address (no browser history: the in-game buttons go back).

import type { Activity } from './activity.ts';
import { studentOnly } from './oomba.ts';

export type View =
  | { name: 'start' }
  | { name: 'student' }
  | { name: 'home' }
  | { name: 'edit'; id: string }
  /** from: 'link' (a student link, a class code or a lesson), 'editor' (the teacher's Try it). */
  | { name: 'play'; activity: Activity; from: 'link' | 'code' | 'editor'; setId?: string; mine?: boolean }
  | { name: 'invalid' };

/** The chooser and the teacher's screens: never shown on the student path (BRB.asStudent), where the student's own
 *  screen (a class code) stands in. */
const TEACHER_VIEWS = new Set(['start', 'home', 'edit']);
/** The first screen: Who's playing?, or on the student path the student's own screen. */
export const firstView = (): View => (studentOnly() ? { name: 'student' } : { name: 'start' });
const allowed = (view: View): View => (studentOnly() && TEACHER_VIEWS.has(view.name) ? { name: 'student' } : view);

export const nav = $state<{ view: View; back: View[] }>({ view: firstView(), back: [] });

/** Show another screen; Back returns to this one. */
export function go(view: View) {
  nav.back.push(nav.view);
  nav.view = allowed(view);
  window.scrollTo(0, 0);
}
/** The screen before (the first screen when there is none). */
export function goBack() {
  nav.view = allowed(nav.back.pop() ?? firstView());
  window.scrollTo(0, 0);
}
/** Show a screen with nothing to go back to. */
export function show(view: View) {
  nav.back = [];
  nav.view = allowed(view);
  window.scrollTo(0, 0);
}
