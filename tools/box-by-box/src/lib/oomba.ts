// Arithmetic Lab: everything that talks to the platform (the BRB SDK in the game frame) and to the Oomba Kit (its sounds
// and effects), in one place. Every call is optional: outside a game frame (or in an old one) it quietly does nothing.
//
// A teacher's activities live in their own game save. Sharing one saves it on Oomba as a question set of one item (the
// problems and the support, never the title), and the link opens it: /play/arithmetic-lab?chapter=s-xxxxxxxxxx&lock=1

import type { Item } from './logic';
import { t } from './i18n.ts';

type SavedSet = { id: string; items?: readonly unknown[]; mine?: boolean; missing?: boolean };
type Brb = {
	questionSet?: SavedSet | null;
	saveQuestionSet?: (items: Item[], id?: string | null, opts?: { title?: string }) => Promise<{ id?: string; error?: string }> | null;
	canListSets?: boolean;
	mySets?: () => Promise<{ sets?: MySet[]; error?: string }> | null;
	deleteQuestionSet?: (id: string) => Promise<{ ok?: boolean; error?: string }> | null;
	renameQuestionSet?: (id: string, title: string) => Promise<{ ok?: boolean; title?: string; error?: string }> | null;
	duplicateQuestionSet?: (id: string) => Promise<{ id?: string; set?: MySet | null; error?: string }> | null;
	findQuestionSet?: (code: string) => Promise<{ id?: string; items?: readonly unknown[]; error?: string }> | null;
	storage?: { get: (k: string) => unknown; set: (k: string, v: unknown) => void };
	user?: { isGuest?: boolean };
	canAssign?: boolean;
	asStudent?: boolean;
	assign?: (query: string) => boolean;
	gameUrl?: string | null;
	copy?: (what: string | Blob) => Promise<boolean> | null;
	gameOver?: (o: { won: boolean; score?: number; label?: string }) => void;
	setProgress?: (o: { done: number; total: number; score: number; label?: string }) => boolean;
	leaveGuard?: (ask: (() => Promise<boolean>) | null) => boolean;
	params?: { mode?: string };
	aiVoiceCheck?: (lines: string[], o?: { lang?: string }) => Promise<boolean> | null;
	speak?: (text: string, o: Record<string, unknown>) => boolean;
	stopSpeaking?: () => void;
	canPrint?: boolean;
	print?: (doc: unknown) => Promise<{ ok?: boolean; error?: string }> | null;
};
type Kit = {
	sfx?: (name: string, o?: Record<string, unknown>) => void;
	juice?: { confetti?: () => void; pop?: (el: Element) => void; shake?: (trauma: number, el?: Element) => void };
};
const brb = (): Brb | null => (typeof window !== 'undefined' ? ((window as unknown as { BRB?: Brb }).BRB ?? null) : null);
const kit = (): Kit | null => (typeof window !== 'undefined' ? ((window as unknown as { Oomba?: Kit }).Oomba ?? null) : null);
export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// --- the player's own save ---

export function load(key: string): unknown {
	try {
		return brb()?.storage?.get(key) ?? null;
	} catch {
		return null;
	}
}
export function store(key: string, value: unknown) {
	try {
		brb()?.storage?.set(key, value);
	} catch {
		/* not kept */
	}
}

// --- question sets ---

/** The activity this game was opened with (a student link, or a lesson): its item, 'missing', or null. */
export function openedSet(): { id: string; item: unknown; mine: boolean } | 'missing' | null {
	try {
		const s = brb()?.questionSet;
		if (!s || typeof s !== 'object') return null;
		if (s.missing || !Array.isArray(s.items) || !s.items.length) return 'missing';
		// a plain copy (the SDK's is frozen)
		return { id: String(s.id), item: JSON.parse(JSON.stringify(s.items[0])), mine: s.mine === true };
	} catch {
		return 'missing';
	}
}
/** The student link for a saved activity, or '' in a preview of the game (no published game, so no links). */
export function setLink(id: string | undefined): string {
	const base = brb()?.gameUrl;
	return base && id ? `${base}?chapter=${id}&lock=1` : '';
}
export const isPreview = () => !brb()?.gameUrl;
/** A saved activity's class code, as a teacher shows it and a student types it: "C5EXP 1CM9H". */
export const classCode = (id: string) => {
	const c = id.replace(/^s-/, '').toUpperCase();
	return `${c.slice(0, 5)} ${c.slice(5)}`;
};
/** The activity a student's class code opens (its set id and item), or why not: 'short', 'none', 'offline', 'preview'. */
export async function findSet(code: string): Promise<{ id: string; item: unknown } | { error: string }> {
	const t = code.toLowerCase().replace(/[^a-z0-9]/g, '');
	if (t.length !== 10) return { error: 'short' };
	try {
		const f = brb()?.findQuestionSet;
		if (!f) return { error: 'preview' };
		const r = await f(t);
		if (r && r.id && Array.isArray(r.items) && r.items.length) return { id: r.id, item: JSON.parse(JSON.stringify(r.items[0])) };
		return { error: r?.error === 'offline' ? 'offline' : 'none' };
	} catch {
		return { error: 'offline' };
	}
}
export const isGuest = () => brb()?.user?.isGuest === true;
/** The student path only (BRB.asStudent: a signed-in student, or the game opened from a student's lesson step or Hub
 *  handout): no "Who's playing?" chooser and no way to the teacher's screens (docs/sdk.md "Who's playing"). */
export const studentOnly = () => {
	try {
		return brb()?.asStudent === true;
	} catch {
		return false;
	}
};
/** Save the activity's item (a new set, or the teacher's own one again under the same id) with its title (its name in
 *  the teacher's My worksheets; '' leaves the name as it is): its id, or why not. */
export async function saveSet(item: Item, id: string | undefined, title = ''): Promise<{ id?: string; error?: string }> {
	try {
		if (isPreview()) return { error: 'preview' };
		if (isGuest()) return { error: 'guest' };
		const f = brb()?.saveQuestionSet;
		if (!f) return { error: 'preview' };
		const r = await f([item], id ?? null, title.trim() ? { title: title.trim().slice(0, 60) } : undefined);
		return r && (r.id || r.error) ? r : { error: 'offline' };
	} catch {
		return { error: 'offline' };
	}
}
export const SAVE_ERRORS: Record<string, string> = Object.fromEntries(['guest', 'preview', 'bad', 'full', 'notYours', 'offline'].map((k) => [k, t(`ui.save.${k}`)]));

// --- My worksheets: the teacher's own saved activities on Oomba (school staff: BRB.canListSets) ---

/** One saved activity as the server lists it: its id and class code, its name ('' when it has none), the server's
 *  English label, how many problems, when it last changed, and its item. */
export type MySet = { id: string; code: string; title: string; label: string; n: number; updated: number; items: unknown[] };
export const canListSets = () => brb()?.canListSets === true && typeof brb()?.mySets === 'function';
type Answer = { error?: string } & Record<string, unknown>;
async function ask<T extends Answer>(fn: (() => Promise<T> | null | undefined) | undefined): Promise<T | { error: string }> {
	try {
		const p = fn?.();
		if (!p) return { error: 'offline' };
		return (await p) ?? { error: 'offline' };
	} catch {
		return { error: 'offline' };
	}
}
export const listSets = () => ask(() => brb()?.mySets?.() as Promise<{ sets?: MySet[]; error?: string }> | null);
export const deleteSet = (id: string) => ask(() => brb()?.deleteQuestionSet?.(id) as Promise<{ ok?: boolean; error?: string }> | null);
export const renameSet = (id: string, title: string) => ask(() => brb()?.renameQuestionSet?.(id, title) as Promise<{ ok?: boolean; title?: string; error?: string }> | null);
export const duplicateSet = (id: string) => ask(() => brb()?.duplicateQuestionSet?.(id) as Promise<{ id?: string; set?: MySet | null; error?: string }> | null);

// --- assigning to a class (teachers) ---

export const canAssign = () => brb()?.canAssign === true && !!brb()?.assign;
/** Opened from an Assign button before there was anything to assign (/play/arithmetic-lab?mode=assign): straight to
 *  making an activity, then Save and assign. */
export const assignFirst = () => {
	try {
		return brb()?.params?.mode === 'assign' && canAssign() && !brb()?.questionSet;
	} catch {
		return false;
	}
};
/** Opened from an Assign button: whether Your activities opens with the New activity menu open. Only the first time
 *  (kept in the game save): coming back to the list, a reload, or Back from the Assign page leave it closed (audit 4:
 *  it opened by itself again on every reload). */
let assignMenuAsked = false;
export function firstAssignMenu(): boolean {
	if (assignMenuAsked || !assignFirst()) return false;
	assignMenuAsked = true;
	if (load(ASSIGN_MENU_KEY) === true) return false;
	store(ASSIGN_MENU_KEY, true);
	return true;
}
const ASSIGN_MENU_KEY = 'box-by-box-assign-menu-v1';
export function assign(setId: string): boolean {
	try {
		return brb()?.assign?.(`chapter=${setId}&lock=1`) === true;
	} catch {
		return false;
	}
}

/** Copy through the play page (the frame can't use the clipboard). */
export async function copy(what: string | Blob): Promise<boolean> {
	try {
		const c = brb()?.copy;
		return c ? (await c(what)) === true : false;
	} catch {
		return false;
	}
}

// --- printing a worksheet (the play page prints: the frame can't) ---

export const canPrint = () => brb()?.canPrint === true && typeof brb()?.print === 'function';
/** Print an activity's problems as a worksheet (key: and its answer key, school staff only; the server checks). The
 *  doc is the activity's item's numbers and fixed words. -> 'ok', or why not: 'key', 'bad', 'tap', 'offline'. */
export async function printSheet(doc: Record<string, unknown>): Promise<string> {
	try {
		const p = brb()?.print?.(doc);
		if (!p) return 'offline';
		const r = await p;
		return r && r.ok ? 'ok' : (r?.error ?? 'offline');
	} catch {
		return 'offline';
	}
}

// --- reading a step aloud (the speaker button) ---
// The platform's AI voice only, as the Oomba Kit's how-to cards do: the button shows once BRB.aiVoiceCheck says every
// line gets the AI voice, and BRB.speak({ ai: 'only' }) never falls back to the device's voice. Nothing is read by itself.

/** Will the AI voice read all these lines? (false outside a frame with AI voices, or when it can't tell) */
export async function voiceReady(lines: string[], lang: string): Promise<boolean> {
	try {
		const b = brb();
		if (!b?.aiVoiceCheck || !b.speak || !lines.length) return false;
		return (await b.aiVoiceCheck(lines, { lang })) === true;
	} catch {
		return false;
	}
}
/** Read the lines one after another with the AI voice only; done(true) after the last, done(false) when one isn't read
 *  (nothing is read by the device instead). -> stop(), or null when nothing started. */
export function readAloud(lines: string[], lang: string, done: (ok: boolean) => void): (() => void) | null {
	const b = brb();
	if (!b?.speak || !lines.length) return null;
	let over = false;
	const end = (ok: boolean) => {
		if (over) return;
		over = true;
		if (!ok) stopReading();
		done(ok);
	};
	for (let i = 0; i < lines.length; i++) {
		let ok = false;
		try {
			ok = !!b.speak(lines[i], { lang, ai: 'only', queue: i > 0, onend: i === lines.length - 1 ? () => end(true) : null, onfail: () => end(false) });
		} catch {
			ok = false;
		}
		if (!ok) {
			end(false);
			return null;
		}
	}
	return () => {
		if (over) return;
		over = true;
		stopReading();
	};
}
export function stopReading() {
	try {
		brb()?.stopSpeaking?.();
	} catch {
		/* fine */
	}
}

// --- sounds, effects and the finish ---

function sound(name: string) {
	try {
		kit()?.sfx?.(name, { caption: false });
	} catch {
		/* no sound */
	}
}
export function right(el?: Element | null) {
	sound('correct');
	try {
		if (el && !reducedMotion()) kit()?.juice?.pop?.(el);
	} catch {
		/* fine */
	}
}
export function wrong(el?: Element | null) {
	sound('wrong');
	try {
		if (el && !reducedMotion()) kit()?.juice?.shake?.(0.25, el);
	} catch {
		/* fine */
	}
}
export const tap = () => sound('pop');
/** While a set is under way, the play page asks this before it leaves (its Back links, the browser's Back, Homeroom's
 *  layer: BRB.leaveGuard, audit 5): ask() puts "Leave this set?" in the game's own dialog, true to leave. null: nothing
 *  under way any more. */
export function guardLeave(ask: (() => Promise<boolean>) | null) {
	try {
		brb()?.leaveGuard?.(ask);
	} catch {
		/* an older page */
	}
}
const fixesLabel = (fixes: number) => (fixes > 0 ? { label: `fixes:${Math.min(fixes, 9999)}` } : {});
/** A problem settled (right, or its answer shown): done of total so far, the score so far, for a lesson step
 *  (BRB.setProgress: the class's progress page shows it, started from the first one, and the step is done once every
 *  problem is, See the score pressed or not). Outside a lesson the page keeps nothing. */
export function progress(done: number, total: number, score: number, fixes = 0) {
	try {
		brb()?.setProgress?.({ done, total, score, ...fixesLabel(fixes) });
	} catch {
		/* an older page */
	}
}
/** The end of a run through the set: the cheer and the confetti, and the finish for a lesson step (once per run).
 *  fixes: the steps the student got wrong and put right on the way (a wrong count in Count up; never a digit typed
 *  wrong in Guided, owner 30 Nov): they don't change the score, so they go with it as its label ("fixes:2"; the
 *  class's progress page reads it as "2 step fixes"). */
export function finished(score: number, fixes = 0) {
	sound('win');
	try {
		if (!reducedMotion()) kit()?.juice?.confetti?.();
	} catch {
		/* fine */
	}
	try {
		brb()?.gameOver?.({ won: true, score, ...fixesLabel(fixes) });
	} catch {
		/* no page */
	}
}
