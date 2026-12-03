// Fraction Lab: everything that talks to the platform (the BRB SDK in the game frame) and to the Oomba Kit, in one
// place. Every call is optional: outside a game frame (or in an old one) it quietly does nothing.
//
// A teacher's activities live in their own game save. Sharing one saves it on Oomba as a question set of one item (the
// activity's compact form without its title, lib/activity.ts toItem), and the link opens it:
// /play/fraction-lab?chapter=s-xxxxxxxxxx&lock=1

type SavedSet = { id: string; items?: readonly unknown[]; mine?: boolean; missing?: boolean };
type Brb = {
  questionSet?: SavedSet | null;
  saveQuestionSet?: (items: unknown[], id?: string | null, opts?: { title?: string }) => Promise<{ id?: string; error?: string }> | null;
  findQuestionSet?: (code: string) => Promise<{ id?: string; items?: readonly unknown[]; error?: string }> | null;
  canSaveSet?: boolean;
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
  canWriteClues?: boolean;
  draftFractions?: (ask: string, opts: { kind: 'whole' | 'multiply'; count: number }) => Promise<Drafted> | null;
};
/** What the AI made (BRB.draftFractions): problems the game's rules allow, or an error code. */
export type Drafted = { title?: string; problems?: unknown[][]; food?: string; error?: string };
type Kit = { juice?: { confetti?: () => void } };
const brb = (): Brb | null => (typeof window !== 'undefined' ? ((window as unknown as { BRB?: Brb }).BRB ?? null) : null);
const kit = (): Kit | null => (typeof window !== 'undefined' ? ((window as unknown as { Oomba?: Kit }).Oomba ?? null) : null);
export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// --- the player's own save (it follows them to any device) ---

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
export const isGuest = () => brb()?.user?.isGuest === true;
/** May this viewer save activities on Oomba at all? (false for a family grown-up: BRB.canSaveSet) */
export const canSave = () => brb()?.canSaveSet !== false;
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
/** The student path only (BRB.asStudent: a signed-in student, or the game opened from a student's lesson step or Hub
 *  handout): no "Who's playing?" chooser and no way to the teacher's screens (docs/sdk.md "Who's playing"). */
export const studentOnly = () => {
  try {
    return brb()?.asStudent === true;
  } catch {
    return false;
  }
};
/** Why a save did not go through, in words for the teacher. */
export const SAVE_ERRORS: Record<string, string> = {
  guest: 'Sign in to save activities and share them with students.',
  preview: 'Links work once the game is published. Try it out here meanwhile.',
  bad: 'Something in this activity can’t be saved. Check its problems.',
  full: 'You have 200 saved activities, the most there can be. Delete one you don’t need first.',
  notYours: 'This activity belongs to someone else, so it was saved as a new one.',
  notAllowed: 'Saving activities isn’t open to this account.',
  offline: 'It didn’t save. Check the connection and try again.',
};
/** Save the activity's item (a new set, or the teacher's own one again under the same id) with its title (its name in
 *  the teacher's list; '' leaves the name as it is): its id, or why not. */
export async function saveSet(item: unknown, id: string | undefined, title = ''): Promise<{ id?: string; error?: string }> {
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

// --- assigning to a class (teachers) ---

export const canAssign = () => brb()?.canAssign === true && !!brb()?.assign;
/** Opened from an Assign button before there was anything to assign (/play/fraction-lab?mode=assign): straight to the
 *  teacher's activities, to make one and assign it. */
export const assignFirst = () => {
  try {
    return brb()?.params?.mode === 'assign' && canAssign() && !brb()?.questionSet;
  } catch {
    return false;
  }
};
export function assign(setId: string): boolean {
  try {
    return brb()?.assign?.(`chapter=${setId}&lock=1`) === true;
  } catch {
    return false;
  }
}

/** Copy through the play page (the frame can't use the clipboard). */
export async function copy(what: string): Promise<boolean> {
  try {
    const c = brb()?.copy;
    return c ? (await c(what)) === true : false;
  } catch {
    return false;
  }
}

// --- the finish ---

/** While a set is under way, the play page asks this before it leaves (BRB.leaveGuard): ask() returns true to leave.
 *  null: nothing under way any more. */
export function guardLeave(ask: (() => Promise<boolean>) | null) {
  try {
    brb()?.leaveGuard?.(ask);
  } catch {
    /* an older page */
  }
}
/** A problem done: done of total so far, for a lesson step (BRB.setProgress: the class's progress page shows it). Every
 *  problem is worked through to its answer, so the score is how many are done (1 point a problem, as Arithmetic Lab). */
export function progress(done: number, total: number) {
  try {
    brb()?.setProgress?.({ done, total, score: done });
  } catch {
    /* an older page */
  }
}
/** The end of a run through the set: the finish for a lesson step (once per run), and the kit's confetti when the
 *  game's own isn't showing. */
export function finished(total: number) {
  try {
    brb()?.gameOver?.({ won: true, score: total });
  } catch {
    /* no page */
  }
}
export function kitConfetti() {
  try {
    if (!reducedMotion()) kit()?.juice?.confetti?.();
  } catch {
    /* fine */
  }
}

// --- problems made with AI (BRB.draftFractions) ---

/** A grown-up who may host, with the AI on: the editor shows "Make problems with AI". */
export const canDraft = () => brb()?.canWriteClues === true && typeof brb()?.draftFractions === 'function';

export const DRAFT_ERRORS: Record<string, string> = {
  notAllowed: 'Making problems with AI isn’t open to this account.',
  aiOff: 'The AI is resting right now. Try again in a little while.',
  aiFailed: 'The AI couldn’t make problems this time. Try again, or say it another way.',
  ask: 'Say what you’d like in a shorter line.',
  askBad: 'Please reword your request.',
  offline: 'That didn’t go through. Check your connection and try again.',
};

/** The teacher's line (their own words, sent as data) -> problems the game's rules allow, or an error code. */
export async function draftProblems(ask: string, kind: 'whole' | 'multiply', count: number): Promise<Drafted> {
  const p = brb()?.draftFractions?.(ask, { kind, count })
  if (!p) return { error: 'notAllowed' }
  try {
    return await p
  } catch {
    return { error: 'offline' }
  }
}
