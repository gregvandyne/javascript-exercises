// The steps of the problem being worked, one entry each, so the step-back button returns to the step before. The game
// frame can't use the browser's own history (it is sandboxed, and its Back belongs to the play page), so this keeps a
// stack of the same { step, p } states the components used to push, and tells them when it moves back.

export type StepState = { step?: string; p?: number } | null;

const stack: StepState[] = [null];
let at = 0;
const listeners = new Set<(s: StepState) => void>();

export const stepHistory = {
  get state(): StepState {
    return stack[at];
  },
  /** Can the step-back button go anywhere (an entry before this one, for the same problem)? */
  canBack(p: number): boolean {
    return at > 0 && (stack[at - 1]?.p ?? 0) === p;
  },
  push(s: StepState) {
    stack.splice(at + 1);
    stack.push(s);
    at = stack.length - 1;
  },
  replace(s: StepState) {
    stack[at] = s;
  },
  /** Move n entries (negative: back); listeners hear about it after this call returns, as a popstate would come. */
  go(n: number) {
    const to = Math.max(0, Math.min(stack.length - 1, at + n));
    if (to === at) return;
    at = to;
    const s = stack[at];
    queueMicrotask(() => listeners.forEach((f) => f(s)));
  },
  back() {
    this.go(-1);
  },
  /** Listen for moves (as onpopstate); returns the way to stop. */
  listen(f: (s: StepState) => void): () => void {
    listeners.add(f);
    return () => listeners.delete(f);
  },
  /** A new run through a set starts with nothing to go back to. */
  reset() {
    stack.length = 0;
    stack.push(null);
    at = 0;
  },
};
