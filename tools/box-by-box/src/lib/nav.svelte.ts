// Which screen is showing. In an Oomba game frame there is one page, so the screens are switched here (no browser
// history: the in-game buttons go back).

import type { Kind, Numbers, Playable } from './logic';
import type { Method } from './methods';
import { studentOnly } from './oomba';

export type View =
	| { name: 'start' }
	| { name: 'student' }
	| { name: 'home' }
	| { name: 'sheets' }
	| { name: 'edit'; id: string }
	| { name: 'play'; activity: Playable; title: string; from: 'link' | 'editor' | 'code' | 'practice'; practice?: { kind: Kind; hard: 'easy' | 'medium' | 'hard'; numbers?: Numbers; method?: Method }; id?: string; setId?: string; mine?: boolean; item?: unknown }
	| { name: 'invalid' }
	| { name: 'about' };

/** The chooser and the teacher's screens (their activities, My worksheets, the editor): never shown on the student
 *  path (BRB.asStudent: a signed-in student, or a lesson step or Hub handout), where the student's own screen stands in. */
const TEACHER_VIEWS = new Set(['start', 'home', 'sheets', 'edit']);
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
