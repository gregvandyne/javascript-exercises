#!/usr/bin/env node
// The codemod of docs/plans/zero-downtime-deploys.md PR 2c/2d: moves a batch of files from the synchronous database API
// (`q.get/all/run`, `tx(fn)` of server/db.js) to the async one (`await qa.get/all/run`, `await txa(async fn)`), then
// follows every function that became async to its callers, in every file of server/, scripts/ and tests/, adding
// `await` and `async` until nothing else changes.
//
//   node scripts/db-async-codemod.js server/services/a.js server/services/b.js     a dry run: what would change
//   node scripts/db-async-codemod.js --write <files...>                            write the changes
//
// It never guesses. A place where an `await` can't simply be added stops the run (nothing is written) and is printed
// with its file and line, to be fixed by hand or left out of the batch:
// - a callback of filter/some/every/find/findIndex/sort/reduce/forEach/flatMap, or of any function not known to await
//   what it is given (the known ones: Express routes, node:test, timers, then/catch/finally, txa);
// - a callback of the sync `tx` (outside the batch), a Promise executor, a getter, setter or constructor, a generator;
// - a method (of a class or an object): `this.m()` and `obj.m()` can't be followed;
// - an async function used as a value (passed or stored) rather than called;
// - `assert.throws`/`doesNotThrow` around code that became async (it must become `assert.rejects`).
// A `.map(cb)` whose callback becomes async is rewritten to `await Promise.all(list.map(async cb))`, which keeps the
// order and waits for every item.
//
// Only functions this run changed from sync to async are followed: a function that was already async keeps its callers
// as they are (some of them start it on purpose without waiting).
//
// It also prints, for the batch, each function that reads and then writes outside a transaction (a read-modify-write):
// atomic today on SQLite's one connection, not after the move, so each goes on PR 2e's race-audit list.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jscodeshift from 'jscodeshift';

const j = jscodeshift.withParser('babylon');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB = path.join(ROOT, 'server/db.js');
// An array callback that becomes async: the call is rewritten to the helper of server/db/each.js that awaits it.
const EACH = { forEach: 'forEachAsync', filter: 'filterAsync', some: 'someAsync', every: 'everyAsync', find: 'findAsync', findIndex: 'findIndexAsync', flatMap: 'flatMapAsync', reduce: 'reduceAsync' };

// Method registries: objects whose methods a known caller calls by name (`a.run(...)`), so those calls can be followed.
// A method of that name, in an object of a `defs` file, may become async; each `.name(...)` call in a `callers` file is
// then awaited (an await on a method that stayed sync is harmless).
const PROTOCOLS = [
  { defs: ['server/services/companion-actions/'], methods: ['plan', 'run', 'check', 'view', 'doneView', 'undo', 'asg', 'tap'], callers: ['server/services/companion-actions/index.js'] },
  // The Oomba chat engine's surfaces (defineSurface) and the apply() an answer or a job returns, run by the engine.
  { defs: ['server/services/companion.js', 'server/services/companion-build.js', 'server/services/companion-tools.js', 'server/services/storybook.js', 'server/services/oomba-jobs.js'],
    methods: ['apply', 'meta', 'undo', 'limits', 'may', 'context', 'clean', 'check', 'land', 'quote', 'prune'], callers: ['server/services/oomba-chat.js', 'server/services/oomba-jobs.js', 'server/services/companion.js'] },
  // My library's kinds (SPECS) and the teachers' tool pages (TOOL_PAGES): tables of functions their own file calls.
  { defs: ['server/services/my-library.js'], methods: ['rows', 'item', 'can'], callers: ['server/services/my-library.js'] },
  { defs: ['server/routes/teachers.js'], methods: ['can', 'show'], callers: ['server/routes/teachers.js'] },
  // The chat actions' whichClass(u, ctx, ref, { fit }): fit is called bare by shared.js.
  { defs: ['server/services/companion-actions/'], methods: ['fit'], callers: ['server/services/companion-actions/shared.js'] },
  // The Builder's tools (builder/tools.js toolbox): what the providers and the agent ask of them.
  { defs: ['server/builder/tools.js'], methods: ['current', 'game', 'flushDraft'], callers: ['server/builder/agent.js', 'server/builder/claude.js', 'server/builder/mock.js', 'server/builder/mock-kit2.js',
    'tests/unit/builder-kit2.test.js', 'tests/unit/builder-audit5.test.js', 'tests/unit/companion-build-audit4.test.js', 'tests/unit/builder-canvas.test.js', 'tests/unit/art2d.test.js', 'tests/unit/art2d-friends.test.js'] },
  // The library rows' context (routes/studio.js, game-shelf's ctx): status and chips per row.
  { defs: ['server/routes/studio.js'], methods: ['status', 'chips'], callers: ['server/routes/game-shelf.js'] },
  // figures.js _sheet: the worksheet's own writers, lent to figures-chat.js (as S).
  { defs: ['server/services/figures.js'], methods: ['storeItem', 'rewrite', 'touch', 'resubject'], callers: ['server/services/figures-chat.js'] },
  // assignGame's restore(classLessonId) (Homeroom's own lessons), called by lessons.js assignAgain.
  { defs: ['server/services/homeroom-handouts.js', 'server/services/homeroom-lessons.js'], methods: ['restore'], callers: ['server/services/lessons.js'] },
  // the integrations chip (views/integrations.js): each app's available() and status()
  { defs: ['server/routes/gclassroom.js'], methods: ['available', 'status'], callers: ['server/views/integrations.js'] },
  // the Builder providers' ctx (agent.js): between, settle and cost
  { defs: ['server/builder/agent.js'], methods: ['between', 'settle', 'cost'], callers: ['server/builder/claude.js', 'server/builder/mock.js', 'server/builder/mock-kit2.js'] },
  // the upgrade routes (services/upgrade.js attachUpgrades awaits each handle)
  { defs: ['server/services/classlive-socket.js', 'server/services/stt-live.js', 'server/services/manip-socket.js'], methods: ['handle'], callers: ['server/services/upgrade.js'] },
  // the class sign-in grid's googleOf (services/homeroom-signin.js nameGrid)
  { defs: ['server/routes/homeroom-signin.js'], methods: ['googleOf'], callers: ['server/services/homeroom-signin.js'] },
  // classlive-sessions.js io: what the live modules call back (end, voted)
  { defs: ['server/services/classlive-sessions.js'], methods: ['end', 'voted'], callers: ['server/services/classlive-doodle.js', 'server/services/classlive-tug.js', 'server/services/classlive-quiz.js'] },
  // the class sign-in page's Google hooks (routes/homeroom-signin.js sets them, routes/google.js calls them)
  { defs: ['server/routes/homeroom-signin.js'], methods: ['classFor', 'mark'], callers: ['server/routes/google.js'] },
  // routes/lessons.js classLessonsPanel's { pane, phone }, called by the game shelf (its own line is marked).
  { defs: ['server/routes/lessons.js', 'server/routes/schools.js'], methods: ['pane', 'phone'], callers: ['server/routes/game-shelf.js'] },
];
// Hook registries: `register(fn)` keeps fn in a list that its file calls in a `for (const h of list) h(...)` loop. A
// callback given to one may become async: the loop's call is then awaited, and followed up from there.
const HOOKS = [
  ['server/services/schools.js', 'onClassLeave', 'classLeaveHooks'], ['server/services/schools.js', 'onAccountMerge', 'mergeHooks'],
  ['server/services/lessons.js', 'onPlayFrame', 'frames'], ['server/services/lessons.js', 'onLessonWait', 'waits'], ['server/services/lessons.js', 'onStoryOpen', 'storyOpens'],
  ['server/services/homeroom.js', 'onLive', 'liveHooks'],
  ['server/auth.js', 'onSignIn', 'signInListeners'], ['server/auth.js', 'onFirstSignIn', 'firstSignInListeners'],
  ['server/services/billing.js', 'registerSyncHook', 'syncHooks'],
  ['server/services/school-requests.js', 'onRequestDone', 'doneHooks'],
  // one function, not a list: `let deskHook = null; onDesk(fn) { deskHook = fn }`, called as deskHook(...)
  ['server/services/homeroom-share.js', 'onDesk', 'deskHook'],
  ['server/services/homeroom.js', 'onHelper', 'helperHooks'], ['server/services/schools.js', 'onStaffJoin', 'staffHooks'],
  ['server/services/progress.js', 'onExcused', 'excusedHooks'], ['server/services/lessons.js', 'onLessonNote', 'notes'],
  ['server/services/grammar-lab.js', 'onGrammarChange', 'changeHandlers'], ['server/services/homeroom-watch.js', 'onShared', 'sharedHook'],
  ['server/services/ai-budget.js', 'registerPaidBudget', 'paidSources'], ['server/services/courses.js', 'onPendingWin', 'pendingHandlers'],
  ['server/services/billing.js', 'registerOwnerKind', 'ownerKinds'],
  ['server/standards/official-tags.js', 'useSetCodes', 'SET_CODES'],
  ['server/services/lessons.js', 'onStoryResults', 'storyPages'], ['server/services/standards-ccss.js', 'registerRubricSource', 'rubricSources'],
  ['server/views/layout.js', 'onEveryPage', 'everyPage'], ['server/views/layout.js', 'setViewShell', 'viewShell'],
].map(([file, register, list]) => ({ file, register, list }));
// Functions that already await (or keep the promise of) the callback they are given.
const AWAITS_CALLBACK = [['server/services/jobs.js', 'register'], ['server/routes/auth.js', 'setMePlanPanels'], ['server/routes/admin.js', 'gameAct'],
  ['server/services/companion.js', 'later'], ['server/services/classlive-sessions.js', 'setTimer'], ['server/db/background.js', 'background']];
// Wrappers that return what the function they wrap returns (a promise passes through): `const x = wrap(..., fn)` is
// followed as fn.
const TRANSPARENT = [['server/services/nudges.js', 'safe']];
// Functions that return what the callback they are given returns (`withLocale(code, () => f())`): the callback is made
// async and the call itself awaited.
const PASSTHROUGH = [['server/i18n/index.js', 'withLocale']];
const ARRAY_UNSAFE = new Set(['filter', 'some', 'every', 'find', 'findIndex', 'findLast', 'findLastIndex', 'sort', 'toSorted', 'reduce', 'reduceRight', 'forEach', 'flatMap']);
const ROUTER = new Set(['get', 'post', 'put', 'patch', 'delete', 'use', 'all', 'head', 'options']);
const TEST_FNS = new Set(['test', 'it', 'describe', 'before', 'after', 'beforeEach', 'afterEach', 'suite']);
const TIMERS = new Set(['setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask']);
const NOCATCH = '__noCatchBinding__';
const PROMISE_CB = new Set(['then', 'catch', 'finally']);
const LISTEN = new Set(['on', 'once', 'addEventListener', 'addListener', 'handleUpgrade']);

/** Every .js file the move can reach. */
export function listFiles(root = ROOT) {
  const out = [];
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name === 'fixtures' || e.name.startsWith('.')) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.js') || e.name.endsWith('.mjs')) out.push(p);
    }
  };
  for (const d of ['server', 'scripts', 'tests']) if (fs.existsSync(path.join(root, d))) walk(path.join(root, d));
  return out;
}

/** Is node an argument of an Express route or app.use call (Express 5 awaits a handler or middleware)? */
const routeArg = (call, node) => call && call.type === 'CallExpression' && call.arguments.includes(node) && call.callee.type === 'MemberExpression'
  && !call.callee.computed && ROUTER.has(call.callee.property.name) && /^(router|app|r|api)$/i.test(call.callee.object.name || '');
/** fn of `wrap(..., fn)` when wrap is a TRANSPARENT wrapper of file rel, else null. */
const unwrap = (rel, init) => (init && init.type === 'CallExpression' && init.callee.type === 'Identifier' && TRANSPARENT.some(([f, n]) => f === rel && n === init.callee.name)
  && init.arguments.length && ['FunctionExpression', 'ArrowFunctionExpression'].includes(init.arguments[init.arguments.length - 1].type) ? init.arguments[init.arguments.length - 1] : null);
const isFn = n => n && ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression', 'ObjectMethod', 'ClassMethod', 'ClassPrivateMethod'].includes(n.type);
const lineOf = p => (p.node.loc ? p.node.loc.start.line : 0);
const nameOfCallee = c => (c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && !c.computed ? `${nameOfCallee(c.object)}.${c.property.name}` : '');

/**
 * Run the move. files: every file (absolute); batch: the files whose own db calls move; read(file) -> source.
 * -> { changed: Map<file, source>, problems: [{ file, line, why }], rmw: [{ file, line, fn }], flipped: [names] }
 */
export function run({ files, batch, seeds = [], read = f => fs.readFileSync(f, 'utf8'), db = DB }) {
  const asts = new Map();
  const fnLine = new WeakMap(); // a function's line as parsed (a changed node can lose its loc)
  const ast = f => {
    if (!asts.has(f)) {
      let root = null;
      try { root = j(read(f)); } catch (e) { root = null; }
      // ast-types' scope can't read `catch {}` (no binding): a stand-in name while the run looks, taken out on write.
      if (root) root.find(j.Function).forEach(p => { const l = p.node.loc || (p.node.id && p.node.id.loc) || p.node.body.loc; if (l) fnLine.set(p.node, l.start.line); });
      if (root) root.find(j.CatchClause, { param: null }).forEach(p => { p.node.param = j.identifier(NOCATCH); });
      asts.set(f, root);
    }
    return asts.get(f);
  };
  const touched = new Set();
  const problems = [];
  const rmw = [];
  const flipped = new Set();  // function nodes changed from sync to async by this run
  const flippedNames = [];
  let fresh = new Set();      // names made async since the last round (only files that mention one are looked at)
  const text = new Map();
  const textOf = f => { if (!text.has(f)) { try { text.set(f, read(f)); } catch { text.set(f, ''); } } return text.get(f); };
  const fileOfNode = new Map();
  const helpers = new Map(); // file -> names it needs from server/db/each.js
  let curFile = null; // the file makeAsync is working in (callbackOk reads it) // function node -> its file
  // Which batch file each change comes from (a function reached from two gets both): a stop names its batch files, so a
  // run can leave those out and move the rest (--drop-stopped).
  let origin = new Set();
  const originOf = new Map(); // function node -> Set of batch files
  const markOrigin = n => { const o = originOf.get(n) || new Set(); for (const x of origin) o.add(x); originOf.set(n, o); };
  // A line marked `// db-async: awaited` stores functions in a table whose caller awaits what it calls, or holds a
  // method or callback whose callers await it (fixed by hand):
  // a function that became async may be used as a value there.
  const marked = (file, p) => { const l = p && p.node.loc ? p.node.loc.start.line : 0; return l > 0 && /db-async: awaited/.test(textOf(file).split('\n')[l - 1] || ''); };
  const say = (file, p, why) => /used as a value/.test(why) && marked(file, p) ? null : problems.push({ file: path.relative(ROOT, file), line: p ? lineOf(p) : 0, why, from: [...origin].map(f => path.relative(ROOT, f)) });
  const resolve = (from, spec) => (spec.startsWith('.') ? path.resolve(path.dirname(from), spec) : null);

  /** The module a binding was imported from, and the name there: { file, name } (name '*' for a namespace). */
  function importOf(file, idPath) {
    const parent = idPath.parent && idPath.parent.node;
    if (!parent) return null;
    if (parent.type === 'ImportSpecifier' || parent.type === 'ImportDefaultSpecifier' || parent.type === 'ImportNamespaceSpecifier') {
      const decl = idPath.parent.parent.node;
      const src = resolve(file, decl.source.value);
      if (!src) return null;
      const name = parent.type === 'ImportSpecifier' ? (parent.imported.name || parent.imported.value) : parent.type === 'ImportDefaultSpecifier' ? 'default' : '*';
      return { file: src, name };
    }
    // const { a, b: c } = await import('./x.js')   and   const X = await import('./x.js')
    let p = idPath.parent;
    let prop = null;
    if (p.node.type === 'ObjectProperty' || p.node.type === 'Property') { prop = p.node.key.name || p.node.key.value; p = p.parent; }
    if (p.node.type === 'ObjectPattern') p = p.parent;
    if (p.node.type !== 'VariableDeclarator') return null;
    let init = p.node.init;
    if (init && init.type === 'AwaitExpression') init = init.argument;
    if (!init || !(init.type === 'ImportExpression' || (init.type === 'CallExpression' && init.callee.type === 'Import'))) return null;
    const arg = init.type === 'ImportExpression' ? init.source : init.arguments[0];
    if (!arg || typeof arg.value !== 'string') return null;
    const src = resolve(file, arg.value);
    if (!src) return null;
    return { file: src, name: p.node.id.type === 'ObjectPattern' ? prop : '*' };
  }

  /** The binding (an Identifier path) of `name` seen from path p, or null. */
  function bindingOf(p, name) {
    const s = p.scope && p.scope.lookup(name);
    if (!s) return null;
    const b = s.getBindings()[name];
    return b && b.length ? b[0] : null;
  }

  /** The function node a binding names, in its own file: a declaration or `const f = function/arrow`. */
  function fnOfBinding(idPath, file = curFile) {
    const parent = idPath.parent && idPath.parent.node;
    if (!parent) return null;
    if ((parent.type === 'FunctionDeclaration') && parent.id === idPath.node) return parent;
    if (parent.type === 'VariableDeclarator' && parent.id === idPath.node && isFn(parent.init)) return parent.init;
    if (parent.type === 'VariableDeclarator' && parent.id === idPath.node && file && unwrap(path.relative(ROOT, file), parent.init)) return unwrap(path.relative(ROOT, file), parent.init);
    // an alias: `const get = row`, `const hostedLive = P.hostedLive`, `const g = imported`
    const init = parent.type === 'VariableDeclarator' && parent.id === idPath.node ? parent.init : null;
    if (init && init.type === 'Identifier' && init.name !== idPath.node.name) {
      const b = bindingOf(idPath, init.name);
      if (b && b !== idPath) { const own = fnOfBinding(b, file); if (own) return own; const imp = file && importOf(file, b); if (imp && imp.name !== '*') return exportedFn(imp.file, imp.name); }
    }
    if (init && init.type === 'MemberExpression' && !init.computed && init.object.type === 'Identifier' && file) {
      const b = bindingOf(idPath, init.object.name), imp = b && importOf(file, b);
      if (imp && imp.name === '*') return exportedFn(imp.file, init.property.name);
    }
    return null;
  }

  /** A module's top-level function node for an export name, or null. */
  const exportCache = new Map();
  function exportedFn(file, name) {
    const key = `${file}\0${name}`;
    if (exportCache.has(key)) return exportCache.get(key);
    exportCache.set(key, null);
    const root = ast(file);
    let found = null;
    if (root) {
      const top = root.find(j.Program).get('body');
      const local = {};
      top.each(p => {
        let n = p.node;
        const exported = n.type === 'ExportNamedDeclaration';
        if (exported && n.declaration) n = n.declaration;
        if (n.type === 'FunctionDeclaration' && n.id) local[n.id.name] = n;
        if (n.type === 'VariableDeclaration') for (const d of n.declarations) if (d.id.type === 'Identifier' && (isFn(d.init) || unwrap(path.relative(ROOT, file), d.init))) local[d.id.name] = isFn(d.init) ? d.init : unwrap(path.relative(ROOT, file), d.init);
        if (n.type === 'VariableDeclaration') for (const d of n.declarations) if (d.id.type === 'Identifier' && d.init && d.init.type === 'Identifier' && local[d.init.name]) local[d.id.name] = local[d.init.name]; // an alias
      });
      top.each(p => {
        const n = p.node;
        if (found) return;
        if (n.type === 'ExportNamedDeclaration' && n.declaration) {
          const d = n.declaration;
          if (d.type === 'FunctionDeclaration' && d.id && d.id.name === name) found = d;
          if (d.type === 'VariableDeclaration') for (const v of d.declarations) if (v.id.type === 'Identifier' && v.id.name === name && (isFn(v.init) || unwrap(path.relative(ROOT, file), v.init))) found = isFn(v.init) ? v.init : unwrap(path.relative(ROOT, file), v.init);
          if (d.type === 'VariableDeclaration' && !found) for (const v of d.declarations) if (v.id.type === 'Identifier' && v.id.name === name && v.init && v.init.type === 'Identifier' && local[v.init.name]) found = local[v.init.name];
        } else if (n.type === 'ExportNamedDeclaration' && n.specifiers) {
          for (const s of n.specifiers) {
            const exp = s.exported.name || s.exported.value;
            if (exp !== name) continue;
            if (n.source) { const src = resolve(file, n.source.value); found = src ? exportedFn(src, s.local.name) : null; }
            else found = local[s.local.name] || null;
          }
        } else if (n.type === 'ExportDefaultDeclaration' && name === 'default' && isFn(n.declaration)) found = n.declaration;
      });
    }
    exportCache.set(key, found);
    return found;
  }

  /** The function a call goes to, if this run made it async: its node, else null. */
  function flippedTarget(file, callPath) {
    const c = callPath.node.callee;
    if (c.type === 'MemberExpression' && !c.computed && c.object.type !== 'ThisExpression') {
      const rel = path.relative(ROOT, file);
      for (const [i, pr] of PROTOCOLS.entries()) {
        if (!pr.callers.includes(rel)) continue;
        const pn = protoNodes.get(`${i}\0${c.property.name}`);
        if (pn) return pn;
      }
    }
    if (c.type === 'Identifier') {
      const b = bindingOf(callPath, c.name);
      if (!b) return null;
      // for (const h of list) h(...): a hook registry's loop
      const decl = b.parent && b.parent.parent && b.parent.parent.node;
      const loop = b.parent && b.parent.parent && b.parent.parent.parent && b.parent.parent.parent.node;
      const over = loop && loop.type === 'ForOfStatement' && (loop.right.type === 'Identifier' ? loop.right.name : loop.right.type === 'CallExpression' && loop.right.callee.type === 'MemberExpression' && loop.right.callee.object.type === 'Identifier' && ['values', 'slice'].includes(loop.right.callee.property.name) ? loop.right.callee.object.name : null);
      if (decl && decl.type === 'VariableDeclaration' && over) {
        const rel = path.relative(ROOT, file);
        const h = HOOKS.findIndex(x => x.file === rel && x.list === over);
        if (h >= 0) { const pn = protoNodes.get(`hook\0${h}`); return pn || null; }
      }
      // a one-function hook called by its variable (HOOKS)
      const hk = HOOKS.findIndex(x => x.file === path.relative(ROOT, file) && x.list === c.name);
      if (hk >= 0 && b.parent && b.parent.node.type === 'VariableDeclarator') { const pn = protoNodes.get(`hook\0${hk}`); if (pn) return pn; }
      // `const f = list.get(key)` (or `list().get(key)`, maybe after a guard): one function of a keyed hook registry
      if (b.parent && b.parent.node.type === 'VariableDeclarator' && b.parent.node.init) {
        const rel = path.relative(ROOT, file);
        const got = j(b.parent.node.init).find(j.CallExpression, { callee: { type: 'MemberExpression', property: { name: 'get' } } }).nodes()
          .concat(b.parent.node.init.type === 'CallExpression' ? [b.parent.node.init] : [])
          .map(x => x.callee.type === 'MemberExpression' && x.callee.property.name === 'get' ? x.callee.object : null).filter(Boolean)
          .map(o => o.type === 'Identifier' ? o.name : o.type === 'CallExpression' && o.callee.type === 'Identifier' ? o.callee.name : null);
        const hg = HOOKS.findIndex(x => x.file === rel && got.includes(x.list));
        if (hg >= 0) { const pn = protoNodes.get(`hook\0${hg}`); if (pn) return pn; }
      }
      const own = fnOfBinding(b, file);
      if (own) return flipped.has(own) ? own : null;
      // apply() where apply is a parameter or a destructured field: a registry method called bare
      if (!importOf(file, b)) {
        const rel = path.relative(ROOT, file);
        for (const [i, pr] of PROTOCOLS.entries()) if (pr.callers.includes(rel) && protoNodes.has(`${i}\0${c.name}`)) return protoNodes.get(`${i}\0${c.name}`);
      }
      const imp = importOf(file, b);
      if (imp && imp.name !== '*') { const f = exportedFn(imp.file, imp.name); return f && flipped.has(f) ? f : null; }
      return null;
    }
    if (c.type === 'MemberExpression' && !c.computed && c.object.type === 'Identifier') {
      const b = bindingOf(callPath, c.object.name);
      const imp = b && importOf(file, b);
      if (imp && imp.name === '*') { const f = exportedFn(imp.file, c.property.name); return f && flipped.has(f) ? f : null; }
    }
    return null;
  }

  /** The function a call goes to, as { file, name } (relative file), when it is a function of a module or this file. */
  function registrarOf(callPath) {
    const c = callPath.node.callee;
    const f = curFile;
    if (!f) return null;
    if (c.type === 'Identifier') {
      const b = bindingOf(callPath, c.name);
      if (!b) return null;
      const imp = importOf(f, b);
      if (imp && imp.name !== '*') return { file: path.relative(ROOT, imp.file), name: imp.name };
      if (fnOfBinding(b)) return { file: path.relative(ROOT, f), name: c.name };
      return null;
    }
    if (c.type === 'MemberExpression' && !c.computed && c.object.type === 'Identifier') {
      const b = bindingOf(callPath, c.object.name);
      const imp = b && importOf(f, b);
      if (imp && imp.name === '*') return { file: path.relative(ROOT, imp.file), name: c.property.name };
    }
    return null;
  }

  /** A function passed by name to a hook registry (its loop is then awaited) or to a function that awaits it. */
  function passedToRegistry(file, ip) {
    const call = ip.parent.node;
    if (call.type !== 'CallExpression' || !call.arguments.includes(ip.node)) return false;
    curFile = file;
    const reg = registrarOf(ip.parent);
    if (!reg) return false;
    if (AWAITS_CALLBACK.some(([f, n]) => f === reg.file && n === reg.name)) return true;
    const h = HOOKS.findIndex(x => x.file === reg.file && x.register === reg.name);
    if (h < 0) return false;
    const key = `hook\0${h}`;
    if (!protoNodes.has(key)) protoNodes.set(key, {});
    flipped.add(protoNodes.get(key)); markOrigin(protoNodes.get(key));
    fresh.add(HOOKS[h].list);
    return true;
  }

  /** 'index\0name' when fnPath is a registry method (PROTOCOLS) of its file, else null. */
  function protocolOf(file, fnPath) {
    const rel = path.relative(ROOT, file);
    const n = fnPath.node;
    let key = null;
    if (n.type === 'ObjectMethod' && !n.computed && n.kind === 'method') key = n.key.name || n.key.value;
    else if (fnPath.parent && ['ObjectProperty', 'Property'].includes(fnPath.parent.node.type) && fnPath.parent.node.value === n && !fnPath.parent.node.computed) key = fnPath.parent.node.key.name || fnPath.parent.node.key.value;
    // hooks.key = fn
    else if (fnPath.parent && fnPath.parent.node.type === 'AssignmentExpression' && fnPath.parent.node.right === n && fnPath.parent.node.left.type === 'MemberExpression' && !fnPath.parent.node.left.computed) key = fnPath.parent.node.left.property.name;
    if (!key) return null;
    const i = PROTOCOLS.findIndex(pr => pr.defs.some(d => rel.startsWith(d)) && pr.methods.includes(key));
    return i < 0 ? null : `${i}\0${key}`;
  }
  const protoNodes = new Map(); // 'index\0name' -> a stand-in node, flipped once any method of that name is
  const markOriginTo = (to, from) => { const o = originOf.get(to) || new Set(); for (const x of originOf.get(from) || []) o.add(x); originOf.set(to, o); };

  /** The nearest enclosing function path, or null at the top level. */
  const enclosing = p => { let x = p.parent; while (x && !isFn(x.node)) x = x.parent; return x; };

  /** Is `name` (called at callPath) a local async function that awaits what it is given at argument i? */
  function awaitsArg(callPath, name, i) {
    const b = bindingOf(callPath, name);
    const fn = b && fnOfBinding(b);
    let param = fn && fn.params[i]; // awaited anywhere inside (an async function it returns counts)
    if (param && param.type === 'AssignmentPattern') param = param.left;
    if (!param || param.type !== 'Identifier') return false;
    return j(fn.body).find(j.AwaitExpression, { argument: { type: 'CallExpression', callee: { type: 'Identifier', name: param.name } } }).size() > 0;
  }

  /** Is fnPath (a callback) passed to something known to await or keep what it returns? */
  function callbackOk(fnPath) {
    let call = fnPath.parent && fnPath.parent.node;
    if (call && call.type === 'AwaitExpression') call = call.argument; // its call was awaited earlier in this pass
    if (!call || call.type !== 'CallExpression' || !call.arguments.includes(fnPath.node)) return null; // not a callback
    const c = call.callee;
    const name = nameOfCallee(c);
    const last = c.type === 'MemberExpression' && !c.computed ? c.property.name : c.type === 'Identifier' ? c.name : '';
    if (c.type === 'MemberExpression' && ROUTER.has(last) && /^(router|app|r|api)$/i.test(nameOfCallee(c.object))) return 'ok';
    if (TEST_FNS.has(name) || TEST_FNS.has(last) && /^(t|test|it|describe|ctx)\b/.test(name)) return 'ok';
    if (TIMERS.has(name) || PROMISE_CB.has(last) || name === 'txa' || last === 'txa') return 'ok';
    const reg = registrarOf(fnPath.parent);
    if (reg && TRANSPARENT.some(([f, n]) => f === reg.file && n === reg.name)) return 'wrap';
    if (reg && AWAITS_CALLBACK.some(([f, n]) => f === reg.file && n === reg.name)) return 'ok';
    if (reg && PASSTHROUGH.some(([f, n]) => f === reg.file && n === reg.name)) return 'passthrough';
    const hook = reg && HOOKS.findIndex(h => h.file === reg.file && h.register === reg.name);
    if (reg && hook >= 0) return `hook:${hook}`;
    if (last === 'map' || (name === 'Array.from' && call.arguments[1] === fnPath.node)) return 'map';
    // an event listener: what it returns is dropped, as a sync throw there was
    if (c.type === 'MemberExpression' && LISTEN.has(last)) return 'ok';
    if (last === 'dryRun' && c.type === 'MemberExpression' && call.arguments[0] === fnPath.node) return 'dryRun';
    if (Object.hasOwn(EACH, last) && c.type === 'MemberExpression' && call.arguments[0] === fnPath.node) return 'each';
    if (c.type === 'Identifier' && awaitsArg(fnPath.parent, c.name, call.arguments.indexOf(fnPath.node))) return 'ok';
    if (ARRAY_UNSAFE.has(last)) return `a .${last}() callback`;
    if (name === 'tx' || last === 'tx') return 'a sync tx() callback';
    if ((name === 'assert.throws' || name === 'assert.doesNotThrow') && call.arguments[0] === fnPath.node) return 'rejects';
    return `a callback of ${name || 'a call'}()`;
  }

  /** Make the function at fnPath async (its file is `file`); false when it can't be. */
  function makeAsync(file, fnPath, why) {
    curFile = file;
    const n = fnPath.node;
    if (n.async) return true;
    if (n.generator) { say(file, fnPath, `${why}: inside a generator`); return false; }
    if (n.kind === 'get' || n.kind === 'set' || n.kind === 'constructor') { say(file, fnPath, `${why}: inside a ${n.kind}`); return false; }
    // `// db-async: awaited` on the function's line: whoever calls it awaits it (checked by hand)
    if (marked(file, fnPath)) { n.async = true; flipped.add(n); markOrigin(n); touched.add(file); return true; }
    const proto = protocolOf(file, fnPath);
    if (proto) {
      n.async = true;
      flipped.add(n); markOrigin(n);
      if (!protoNodes.has(proto)) protoNodes.set(proto, {});
      const pn = protoNodes.get(proto);
      flipped.add(pn); markOriginTo(pn, n);
      fresh.add(proto.split('\0')[1]);
      touched.add(file);
      return true;
    }
    if (n.type === 'ObjectMethod' || n.type === 'ClassMethod' || n.type === 'ClassPrivateMethod' || (fnPath.parent && ['ObjectProperty', 'Property', 'ClassProperty'].includes(fnPath.parent.node.type))) {
      say(file, fnPath, `${why}: inside a method (its callers can't be followed)`); return false;
    }
    const cb = callbackOk(fnPath);
    if (cb === 'map') {
      // list.map(cb)  ->  await Promise.all(list.map(async cb))
      const mapPath = fnPath.parent;
      const outer = enclosing(mapPath);
      if (outer && !makeAsync(file, outer, why)) return false;
      n.async = true;
      mapPath.replace(j.awaitExpression(j.callExpression(j.memberExpression(j.identifier('Promise'), j.identifier('all')), [mapPath.node])));
      touched.add(file);
      return true;
    }
    if (cb === 'wrap') {
      // const x = safe('name', fn): fn is x; x's callers are followed
      n.async = true;
      flipped.add(n); markOrigin(n);
      const decl = fnPath.parent.parent && fnPath.parent.parent.node;
      if (decl && decl.type === 'VariableDeclarator' && decl.id.type === 'Identifier') { fresh.add(decl.id.name); flippedNames.push(`${path.relative(ROOT, file)}: ${decl.id.name}`); }
      touched.add(file);
      return true;
    }
    if (cb && cb.startsWith('hook:')) {
      const h = +cb.slice(5);
      n.async = true;
      flipped.add(n); markOrigin(n);
      const key = `hook\0${h}`;
      if (!protoNodes.has(key)) protoNodes.set(key, {});
      const pn = protoNodes.get(key);
      flipped.add(pn); markOriginTo(pn, n);
      fresh.add(HOOKS[h].list);
      touched.add(file);
      return true;
    }
    if (cb === 'passthrough') {
      n.async = true;
      touched.add(file);
      awaitCall(file, fnPath.parent, why);
      return true;
    }
    if (cb === 'rejects') {
      // assert.throws(() => f())  ->  await assert.rejects(async () => f())
      const callPath = fnPath.parent;
      const m = callPath.node.callee;
      m.property = j.identifier(m.property.name === 'throws' ? 'rejects' : 'doesNotReject');
      n.async = true;
      touched.add(file);
      awaitCall(file, callPath, why);
      return true;
    }
    if (cb === 'dryRun') {
      // VC.dryRun(cb)  ->  await VC.dryRunAsync(async cb)
      const callPath = fnPath.parent;
      callPath.node.callee.property = j.identifier('dryRunAsync');
      n.async = true;
      flipped.add(n); markOrigin(n);
      touched.add(file);
      awaitCall(file, callPath, why);
      return true;
    }
    if (cb === 'each') {
      // list.filter(cb, ...)  ->  await filterAsync(list, async cb, ...)
      const callPath = fnPath.parent;
      const outer = enclosing(callPath);
      if (outer && !makeAsync(file, outer, why)) return false;
      const method = callPath.node.callee.property.name;
      n.async = true;
      flipped.add(n); markOrigin(n);
      callPath.replace(j.awaitExpression(j.callExpression(j.identifier(EACH[method]), [callPath.node.callee.object, ...callPath.node.arguments])));
      if (!helpers.has(file)) helpers.set(file, new Set());
      helpers.get(file).add(EACH[method]);
      touched.add(file);
      return true;
    }
    // A sync transaction of a file outside the batch: that file has to move too (its other calls in the transaction with it).
    if ((cb === 'a sync tx() callback' || cb === 'a callback of db.transaction()') && !batch.includes(file)) {
      problems.push({ file: path.relative(ROOT, file), line: lineOf(fnPath), why: `${why}: inside a sync transaction of a file outside the batch`, from: [...origin].map(f => path.relative(ROOT, f)), pull: file });
      return false;
    }
    if (cb && cb !== 'ok') { say(file, fnPath, `${why}: inside ${cb}`); return false; }
    // (() => { ... })(): the call itself is awaited.
    if (cb === null && fnPath.parent.node.type === 'CallExpression' && fnPath.parent.node.callee === n) {
      n.async = true;
      flipped.add(n); markOrigin(n);
      touched.add(file);
      return awaitCall(file, fnPath.parent, why) || true;
    }
    if (cb === null) {
      // A named function (declared, or a const) is followed to its callers; anything else used as a value is a problem.
      const parent = fnPath.parent.node;
      // in a test, `new Promise(r => ...)`: the executor may be async (a failure there fails the test run loudly)
      if (parent.type === 'NewExpression' && parent.callee.type === 'Identifier' && parent.callee.name === 'Promise' && path.relative(ROOT, file).startsWith('tests/')) { n.async = true; touched.add(file); return true; }
      // `u => (path, opts) => call(...)`: the inner function already returns what an async function returns
      if (parent.type === 'ArrowFunctionExpression' && parent.body === n && n.body.type === 'CallExpression' && n.body.callee.type === 'Identifier') {
        const b = bindingOf(fnPath, n.body.callee.name), own = b && fnOfBinding(b, file), imp = b && !own && importOf(file, b);
        const callee = own || (imp && imp.name !== '*' ? exportedFn(imp.file, imp.name) : null);
        if (callee && callee.async) { n.async = true; touched.add(file); return true; }
      }
      const named = n.type === 'FunctionDeclaration' || (parent.type === 'VariableDeclarator' && parent.init === n && parent.id.type === 'Identifier');
      if (!named && parent.type !== 'ExportDefaultDeclaration') { say(file, fnPath, `${why}: inside a function used as a value (${parent.type})`); return false; }
      if (n.type === 'FunctionDeclaration' && n.id || parent.type === 'VariableDeclarator') {
        flippedNames.push(`${path.relative(ROOT, file)}: ${n.id ? n.id.name : parent.id.name}`);
        fresh.add(n.id ? n.id.name : parent.id.name);
        // a named function a registry calls by name (PROTOCOLS): its callers there are followed too
        const nm = n.id ? n.id.name : parent.id.name, rel = path.relative(ROOT, file);
        for (const [i, pr] of PROTOCOLS.entries()) {
          if (!pr.defs.some(d => rel.startsWith(d)) || !pr.methods.includes(nm)) continue;
          const key = `${i}\0${nm}`;
          if (!protoNodes.has(key)) protoNodes.set(key, {});
          flipped.add(protoNodes.get(key)); markOrigin(protoNodes.get(key));
        }
        // Any use of it that isn't a call (passed, stored, exported as a value elsewhere) can't be followed.
        const name = n.id ? n.id.name : parent.id.name;
        const declScope = (n.type === 'FunctionDeclaration' ? fnPath.parent : fnPath.parent.parent.parent).scope || fnPath.scope;
        ast(file).find(j.Identifier, { name }).forEach(ip => {
          const pn = ip.parent.node;
          if (ip.node === n.id || (pn.type === 'VariableDeclarator' && pn.id === ip.node)) return;
          if (pn.type === 'CallExpression' && pn.callee === ip.node) return;
          if (pn.type === 'MemberExpression' && pn.property === ip.node && !pn.computed) return;
          if (routeArg(pn, ip.node)) return;
          if (passedToRegistry(file, ip)) return;
          if (['ExportSpecifier', 'ObjectProperty', 'Property'].includes(pn.type) && pn.key === ip.node && pn.value !== ip.node) return;
          if (pn.type === 'ExportSpecifier') return;
          const s = ip.scope && ip.scope.lookup(name);
          if (s && declScope && s !== declScope && s !== declScope.lookup(name)) return;
          if (pn.type === 'ImportSpecifier') return;
          if (valueUse(file, ip)) return;
          say(file, ip, `${name} became async but is used as a value here (${pn.type})`);
        });
      }
    }
    n.async = true;
    flipped.add(n); markOrigin(n);
    fileOfNode.set(n, file);
    touched.add(file);
    return true;
  }

  /** A use of a function that became async, other than a call, that can be followed (vp: the value's path). */
  function valueUse(file, vp) {
    const pn = vp.parent.node, v = vp.node;
    // only checked for being there: `f ? f() : x`, `f && f()`, `typeof f`, `void f`, `!f`
    if ((pn.type === 'ConditionalExpression' || pn.type === 'IfStatement') && pn.test === v) return true;
    if (pn.type === 'LogicalExpression' && pn.left === v) return true;
    if (pn.type === 'UnaryExpression' && ['typeof', 'void', '!'].includes(pn.operator)) return true;
    // a timer: what it returns is dropped, as a sync throw there was
    if (pn.type === 'CallExpression' && pn.arguments.includes(v) && TIMERS.has(nameOfCallee(pn.callee))) return true;
    // a test hook (`test.beforeEach(reset)`): the runner awaits it
    if (pn.type === 'CallExpression' && pn.arguments.includes(v)) {
      const name = nameOfCallee(pn.callee), last = name.split('.').pop();
      if (TEST_FNS.has(name) || (TEST_FNS.has(last) && /^(t|test|it|describe|ctx)\b/.test(name))) return true;
    }
    // list.map(f) -> await Promise.all(list.map(f)); list.filter(f) -> await filterAsync(list, f)
    if (pn.type === 'CallExpression' && pn.arguments[0] === v && pn.callee.type === 'MemberExpression' && !pn.callee.computed) {
      const m = pn.callee.property.name;
      if (m === 'map' || Object.hasOwn(EACH, m)) {
        const callPath = vp.parent, outer = enclosing(callPath);
        if (outer && !makeAsync(file, outer, `a function passed to .${m}()`)) return true; // the stop is said there
        if (m === 'map') callPath.replace(j.awaitExpression(j.callExpression(j.memberExpression(j.identifier('Promise'), j.identifier('all')), [callPath.node])));
        else {
          callPath.replace(j.awaitExpression(j.callExpression(j.identifier(EACH[m]), [pn.callee.object, ...pn.arguments])));
          if (!helpers.has(file)) helpers.set(file, new Set());
          helpers.get(file).add(EACH[m]);
        }
        touched.add(file);
        return true;
      }
    }
    // passed to a function that awaits it (a local one, AWAITS_CALLBACK) or to a hook registry
    if (pn.type === 'CallExpression' && pn.arguments.includes(v) && pn.callee.type === 'Identifier' && awaitsArg(vp.parent, pn.callee.name, pn.arguments.indexOf(v))) return true;
    if (pn.type === 'CallExpression' && pn.arguments.includes(v) && passedToRegistry(file, vp)) return true;
    // passed to a plain function of ours (`team.inboxRow(u, t, chat.present)`): its calls of that parameter are awaited
    if (pn.type === 'CallExpression' && pn.arguments.includes(v)) {
      const i = pn.arguments.indexOf(v), c = pn.callee;
      let target = null, tfile = null;
      if (c.type === 'Identifier') {
        const b = bindingOf(vp.parent, c.name);
        const own = b && fnOfBinding(b, file);
        if (own) { target = own; tfile = file; } else { const imp = b && importOf(file, b); if (imp && imp.name !== '*') { target = exportedFn(imp.file, imp.name); tfile = imp.file; } }
      } else if (c.type === 'MemberExpression' && !c.computed && c.object.type === 'Identifier') {
        const b = bindingOf(vp.parent, c.object.name), imp = b && importOf(file, b);
        if (imp && imp.name === '*') { target = exportedFn(imp.file, c.property.name); tfile = imp.file; }
      }
      const param = target && target.params[i] && (target.params[i].type === 'Identifier' ? target.params[i] : target.params[i].type === 'AssignmentPattern' && target.params[i].left.type === 'Identifier' ? target.params[i].left : null);
      if (param && tfile) {
        const fnp = ast(tfile).find(j.Function).filter(p => p.node === target).paths()[0];
        if (fnp) {
          const calls = j(fnp).find(j.CallExpression, { callee: { type: 'Identifier', name: param.name } }).filter(p => bindingOf(p, param.name) && bindingOf(p, param.name).node === param).paths();
          const saved = curFile;
          for (const cp of calls) awaitCall(tfile, cp, `a call of ${param.name}() (given a function that became async)`);
          curFile = saved;
          return true;
        }
      }
    }
    // const get = row: the alias is followed like row
    if (pn.type === 'VariableDeclarator' && pn.init === v && pn.id.type === 'Identifier') { fresh.add(pn.id.name); return true; }
    // { undo: f } in a registry's table (PROTOCOLS): its callers await every function of that name
    if ((pn.type === 'ObjectProperty' || pn.type === 'Property') && pn.value === v && !pn.computed) {
      const key = pn.key.name || pn.key.value, rel = path.relative(ROOT, file);
      const i = PROTOCOLS.findIndex(pr => pr.defs.some(d => rel.startsWith(d)) && pr.methods.includes(key));
      // a test's fixture (`return { lesson }`, `env = { state }`): its own `x.lesson(...)` calls are awaited
      const at = i >= 0 ? i : rel.startsWith('tests/') ? PROTOCOLS.push({ defs: [rel], methods: [key], callers: [rel] }) - 1 : -1;
      if (at >= 0) {
        const k = `${at}\0${key}`;
        if (!protoNodes.has(k)) protoNodes.set(k, {});
        flipped.add(protoNodes.get(k)); markOrigin(protoNodes.get(k));
        fresh.add(key);
        return true;
      }
    }
    return false;
  }
  const movedDefaults = new WeakMap(); // function -> defaults moved into its body so far
  /** Wrap a call in await, making its function async. */
  function awaitCall(file, callPath, why) {
    if (callPath.parent.node.type === 'AwaitExpression') return false;
    const fn = enclosing(callPath);
    // A default parameter can't await: `(a, b = f(a))` becomes `(a, b) { if (b === undefined) b = await f(a); ...`, and a
    // default inside a destructured parameter (`{ n = f(u) } = {}`) moves the same way (`{ n } = {}`, then the if).
    if (fn) {
      let x = callPath, ap = null;
      while (x && x.parent && x !== fn) {
        if (x.parent.node.type === 'AssignmentPattern' && x.parent.node.right === x.node) ap = x.parent;
        if (x.parent === fn) break;
        x = x.parent;
      }
      if (x && x.parent === fn && fn.node.params.includes(x.node)) {
        if (!ap || ap.node.left.type !== 'Identifier') { say(file, callPath, `${why}: in a default parameter`); return false; }
        if (!makeAsync(file, fn, why)) return false;
        if (fn.node.body.type !== 'BlockStatement') fn.node.body = j.blockStatement([j.returnStatement(fn.node.body)]);
        callPath.replace(j.awaitExpression(callPath.node));
        const name = ap.node.left.name;
        const init = j.ifStatement(j.binaryExpression('===', j.identifier(name), j.identifier('undefined')),
          j.expressionStatement(j.assignmentExpression('=', j.identifier(name), ap.node.right)));
        ap.replace(j.identifier(name));
        const k = movedDefaults.get(fn.node) || 0;
        fn.node.body.body.splice(k, 0, init);
        movedDefaults.set(fn.node, k + 1);
        touched.add(file);
        return true;
      }
    }
    if (fn && !makeAsync(file, fn, why)) return false;
    callPath.replace(j.awaitExpression(callPath.node));
    touched.add(file);
    return true;
  }

  // 0. Seeds: a function of a module that isn't moved as a whole (server/db.js's audit, setting) made async, its own
  // `q.` calls (a local q) moved, and followed like the rest.
  for (const { file, name } of seeds) {
    origin = new Set([file]);
    const fn = exportedFn(file, name);
    const root = ast(file);
    const fp = fn && root.find(j.Function).filter(p => p.node === fn).paths()[0];
    if (!fp) { problems.push({ file: path.relative(ROOT, file), line: 0, why: `seed ${name}: no exported function`, from: [file] }); continue; }
    j(fp).find(j.CallExpression).filter(p => {
      const c = p.node.callee;
      return c.type === 'MemberExpression' && !c.computed && c.object.type === 'Identifier' && c.object.name === 'q' && ['get', 'all', 'run'].includes(c.property.name);
    }).forEach(p => { p.node.callee.object = j.identifier('qa'); awaitCall(file, p, 'a database call'); });
    makeAsync(file, fp, `seed ${name}`);
  }

  // 1. The batch's own database calls.
  for (const file of batch) {
    origin = new Set([file]);
    const root = ast(file);
    if (!root) { problems.push({ file: path.relative(ROOT, file), line: 0, why: 'could not parse' }); continue; }
    const names = { q: null, tx: null, db: null };
    let dbImport = null;
    root.find(j.ImportDeclaration).forEach(p => {
      if (resolve(file, p.node.source.value) !== db) return;
      dbImport = p;
      for (const s of p.node.specifiers) if (s.type === 'ImportSpecifier' && (s.imported.name === 'q' || s.imported.name === 'tx' || s.imported.name === 'db')) names[s.imported.name] = s.local.name;
    });
    // or, in the tests: const { q, tx } = await import('../../server/db.js')
    let dbPattern = null;
    if (!dbImport) root.find(j.VariableDeclarator).forEach(p => {
      let init = p.node.init;
      if (init && init.type === 'AwaitExpression') init = init.argument;
      const arg = init && (init.type === 'ImportExpression' ? init.source : init.type === 'CallExpression' && init.callee.type === 'Import' ? init.arguments[0] : null);
      if (!arg || typeof arg.value !== 'string' || resolve(file, arg.value) !== db || p.node.id.type !== 'ObjectPattern') return;
      dbPattern = p.node.id;
      for (const pr of dbPattern.properties) {
        const k = pr.key && (pr.key.name || pr.key.value);
        if (['q', 'tx', 'db'].includes(k) && pr.value && pr.value.type === 'Identifier') names[k] = pr.value.name;
      }
    });
    if (!dbImport && !dbPattern) { problems.push({ file: path.relative(ROOT, file), line: 0, why: 'no import of server/db.js', from: [path.relative(ROOT, file)] }); continue; }
    /** Is this binding (an Identifier path) the db.js import's? */
    const fromDb = b => b && b.parent && (b.parent.node.type === 'ImportSpecifier' || (dbPattern && dbPattern.properties.includes(b.parent.node)));
    // db.transaction(fn)() and db.transaction(fn).immediate(): the driver's own transaction, run where it is written.
    if (names.db) {
      root.find(j.CallExpression).filter(p => {
        if (p.node.arguments.length) return false;
        let c = p.node.callee;
        if (c.type === 'MemberExpression' && !c.computed && c.property.name === 'immediate') c = c.object;
        return c.type === 'CallExpression' && c.callee.type === 'MemberExpression' && !c.callee.computed && c.callee.object.type === 'Identifier'
          && c.callee.object.name === names.db && c.callee.property.name === 'transaction';
      }).forEach(p => {
        let c = p.node.callee;
        if (c.type === 'MemberExpression') c = c.object;
        const arg = c.arguments[0];
        if (!isFn(arg)) { say(file, p, 'db.transaction() of a function that is not written inline'); return; }
        arg.async = true;
        flipped.add(arg); markOrigin(arg);
        p.replace(j.callExpression(j.identifier('txa'), [arg]));
        awaitCall(file, p, 'a transaction');
      });
    }
    if (names.tx) {
      root.find(j.CallExpression, { callee: { type: 'Identifier', name: names.tx } }).forEach(p => {
        const b = bindingOf(p, names.tx);
        if (!fromDb(b)) return;
        const arg = p.node.arguments[0];
        if (!isFn(arg)) { say(file, p, 'tx() of a function that is not written inline'); return; }
        p.node.callee = j.identifier('txa');
        arg.async = true;
        flipped.add(arg); markOrigin(arg);
        awaitCall(file, p, 'a transaction');
      });
    }
    if (names.q) {
      root.find(j.CallExpression).filter(p => {
        const c = p.node.callee;
        return c.type === 'MemberExpression' && !c.computed && c.object.type === 'Identifier' && c.object.name === names.q && ['get', 'all', 'run'].includes(c.property.name);
      }).forEach(p => {
        const b = bindingOf(p, names.q);
        if (!fromDb(b)) return;
        p.node.callee.object = j.identifier('qa');
        awaitCall(file, p, 'a database call');
      });
    }
    // The import: add qa/txa, drop q/tx when nothing uses them any more.
    const spec = dbImport ? dbImport.node.specifiers : dbPattern.properties;
    const has = n => (dbImport ? spec.some(s => s.type === 'ImportSpecifier' && (s.local || s.imported).name === n) : spec.some(pr => pr.key && pr.key.name === n));
    const used = n => root.find(j.Identifier, { name: n }).filter(p => {
      const pn = p.parent.node;
      if (pn.type === 'ImportSpecifier') return false;
      if (dbPattern && dbPattern.properties.includes(pn)) return false; // the import's own pattern
      if (pn.type === 'MemberExpression' && pn.property === p.node && !pn.computed) return false; // x.q
      if (['ObjectProperty', 'Property'].includes(pn.type) && pn.key === p.node && !pn.computed && !pn.shorthand) return false; // { q: 1 }
      return true;
    }).size() > 0;
    const shorthand = n => { const pr = j.objectProperty(j.identifier(n), j.identifier(n)); pr.shorthand = true; return pr; };
    for (const n of ['qa', 'txa']) if (!has(n) && used(n)) spec.push(dbImport ? j.importSpecifier(j.identifier(n), j.identifier(n)) : shorthand(n));
    for (const [orig, local] of Object.entries(names)) {
      if (!local || used(local)) continue;
      if (dbImport) dbImport.node.specifiers = dbImport.node.specifiers.filter(s => !(s.type === 'ImportSpecifier' && s.imported.name === orig));
      else dbPattern.properties = dbPattern.properties.filter(pr => !(pr.key && pr.key.name === orig));
    }
    touched.add(file);

    // The read-modify-write list for 2e: a function (not a transaction's own) that reads, then writes, outside one
    // transaction. A call of a function of this file that reads (or writes) counts as a read (or a write), so
    // `const list = storedOf(id); write(id, [...list, x])` is found too.
    const sqlOf = cp => {
      const sql = cp.node.arguments[0];
      return sql && (sql.type === 'StringLiteral' || sql.type === 'Literal' ? String(sql.value) : sql.type === 'TemplateLiteral' ? sql.quasis.map(x => x.value.raw).join('?') : '');
    };
    const nameOfFn = fp => (fp.node.id ? fp.node.id.name : fp.parent.node.type === 'VariableDeclarator' && fp.parent.node.id.type === 'Identifier' ? fp.parent.node.id.name : null);
    const fns = root.find(j.Function).paths();
    const ops = new Map(); // fn path -> ['r' | 'w' | name of a local function], in order
    for (const fp of fns) {
      const list = [];
      j(fp).find(j.CallExpression).forEach(cp => {
        if (enclosing(cp) !== fp) return;
        const c = cp.node.callee;
        if (c.type === 'MemberExpression' && !c.computed && c.object.type === 'Identifier' && c.object.name === 'qa') {
          if (/^\s*(SELECT|WITH)/i.test(sqlOf(cp))) list.push('r');
          else if (/^\s*(UPDATE|INSERT|DELETE|REPLACE)/i.test(sqlOf(cp))) list.push('w');
        } else if (c.type === 'Identifier' && c.name === 'txa') list.push('w');
        else if (c.type === 'Identifier') list.push(c.name);
      });
      ops.set(fp, list);
    }
    const kind = {}; // local function name -> { r, w }
    for (let changedK = true, i = 0; changedK && i < 20; i++) {
      changedK = false;
      for (const fp of fns) {
        const n = nameOfFn(fp);
        if (!n) continue;
        const k = kind[n] || { r: false, w: false };
        for (const o of ops.get(fp)) {
          const r = o === 'r' || (kind[o] && kind[o].r), w = o === 'w' || (kind[o] && kind[o].w);
          if (r && !k.r) { k.r = true; changedK = true; }
          if (w && !k.w) { k.w = true; changedK = true; }
        }
        kind[n] = k;
      }
    }
    for (const fp of fns) {
      if (fp.parent.node.type === 'CallExpression' && nameOfCallee(fp.parent.node.callee) === 'txa') continue;
      let read = false, hit = false;
      for (const o of ops.get(fp)) {
        const k = o === 'r' ? { r: true } : o === 'w' ? { w: true } : kind[o] || {};
        if (k.w && read) hit = true;
        if (k.r) read = true;
      }
      if (hit) rmw.push({ file: path.relative(ROOT, file), line: fnLine.get(fp.node) || lineOf(fp), fn: nameOfFn(fp) || '(anonymous)' });
    }
  }

  // 2. Follow every function made async to its callers, everywhere, until nothing changes. A use that isn't a call
  // (the function passed or stored as a value) can't be followed and stops the run.
  for (let round = 0; round < 100 && fresh.size; round++) {
    const names = fresh;
    fresh = new Set();
    const re = new RegExp(`\\b(${[...names].join('|')})\\b`);
    for (const file of files) {
      if (!re.test(textOf(file))) continue;
      const root = ast(file);
      if (!root) continue;
      root.find(j.CallExpression).forEach(p => {
        if (!p.node || p.node.type !== 'CallExpression') return; // replaced earlier in this pass
        if (p.parent.node.type === 'AwaitExpression') return;
        const c = p.node.callee;
        const last = c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && !c.computed ? c.property.name : '';
        if (!last) return;
        const target = flippedTarget(file, p);
        if (target) { origin = originOf.get(target) || new Set(); awaitCall(file, p, `a call of ${nameOfCallee(c)}()`); }
      });
      if (batch.includes(file)) continue;
      root.find(j.Identifier).filter(ip => names.has(ip.node.name)).forEach(ip => {
        const pn = ip.parent.node;
        if (pn.type === 'CallExpression' && pn.callee === ip.node) return;
        if (['ImportSpecifier', 'ExportSpecifier', 'ImportDefaultSpecifier'].includes(pn.type)) return;
        if (routeArg(pn, ip.node)) return;
        if (passedToRegistry(file, ip)) return;
        if (pn.type === 'MemberExpression' && pn.property === ip.node && !pn.computed) {
          const gp = ip.parent.parent.node;
          if (gp.type === 'CallExpression' && gp.callee === pn) return;
          if (pn.object.type !== 'Identifier') return;
          const b = bindingOf(ip.parent, pn.object.name);
          const imp = b && importOf(file, b);
          if (!imp || imp.name !== '*') return;
          const f = exportedFn(imp.file, ip.node.name);
          if (f && flipped.has(f)) { origin = originOf.get(f) || new Set(); if (!valueUse(file, ip.parent)) say(file, ip, `${ip.node.name} became async but is used as a value here`); }
          return;
        }
        if ((pn.type === 'ObjectProperty' || pn.type === 'Property') && pn.key === ip.node && !pn.computed && pn.value !== ip.node) return;
        if (pn.type === 'VariableDeclarator' && pn.id === ip.node) return;
        if (pn.type === 'FunctionDeclaration' && pn.id === ip.node) return;
        const b = bindingOf(ip, ip.node.name);
        const imp = b && importOf(file, b);
        if (!imp || imp.name === '*') return;
        const f = exportedFn(imp.file, imp.name);
        if (f && flipped.has(f) && b.node !== ip.node) origin = originOf.get(f) || new Set();
        if (f && flipped.has(f) && b.node !== ip.node && !valueUse(file, ip)) say(file, ip, `${ip.node.name} became async but is used as a value here (${pn.type})`);
      });
    }
  }

  for (const [f, names] of helpers) {
    const root = ast(f);
    let rel = path.relative(path.dirname(f), path.join(path.dirname(db), 'db/each.js')).split(path.sep).join('/');
    if (!rel.startsWith('.')) rel = `./${rel}`;
    const have = root.find(j.ImportDeclaration).filter(p => p.node.source.value === rel);
    const add = [...names].filter(n => !have.size() || !have.get().node.specifiers.some(s => s.local && s.local.name === n));
    if (!add.length) continue;
    if (have.size()) for (const n of add) have.get().node.specifiers.push(j.importSpecifier(j.identifier(n), j.identifier(n)));
    else {
      const decl = j.importDeclaration(add.sort().map(n => j.importSpecifier(j.identifier(n), j.identifier(n))), j.literal(rel));
      const imports = root.find(j.ImportDeclaration);
      if (imports.size()) imports.at(imports.size() - 1).insertAfter(decl);
      else root.get().node.program.body.unshift(decl);
    }
  }
  // server/index.js loads its modules as an object of dynamic imports (`mods = { a: await import(...) }`), which the
  // run doesn't follow: a call there of a function made async here is listed to fix by hand.
  const unfollowed = [];
  const INDEX = path.join(path.dirname(db), 'index.js');
  const madeAsync = new Set(flippedNames.map(x => x.split(': ')[1]));
  if (files.includes(INDEX) && ast(INDEX)) {
    ast(INDEX).find(j.CallExpression).forEach(p => {
      const c = p.node.callee;
      const name = c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && !c.computed ? c.property.name : '';
      if (madeAsync.has(name) && p.parent.node.type !== 'AwaitExpression') unfollowed.push({ file: 'server/index.js', line: lineOf(p), fn: name });
    });
  }
  const changed = new Map();
  for (const f of touched) ast(f).find(j.CatchClause, { param: { name: NOCATCH } }).forEach(p => { p.node.param = null; });
  for (const f of touched) changed.set(f, ast(f).toSource({ quote: 'single', reuseWhitespace: true }));
  const uniq = (arr, key) => [...new Map(arr.map(x => [key(x), x])).values()];
  return { changed, problems: uniq(problems, x => `${x.file}:${x.line}:${x.why}`), rmw, flipped: flippedNames, unfollowed };
}

async function main() {
  const args = process.argv.slice(2);
  const write = args.includes('--write');
  const drop = args.includes('--drop-stopped');
  let batch = args.filter(a => !a.startsWith('--')).map(a => path.resolve(a));
  const seeds = args.filter(a => a.startsWith('--seed=')).flatMap(a => { const [f, names] = a.slice(7).split(':'); return names.split(',').map(name => ({ file: path.resolve(f), name })); });
  if (!batch.length && !seeds.length) { console.error('usage: node scripts/db-async-codemod.js [--write] [--drop-stopped] <files...>'); process.exit(2); }
  for (const f of batch) if (!fs.existsSync(f)) { console.error(`no such file: ${f}`); process.exit(2); }
  const files = listFiles();
  let r = run({ files, batch, seeds });
  // --drop-stopped: leave out every batch file a stop comes from, and run again, until a run has no stop.
  const dropped = [];
  // A stop inside a sync transaction of a file outside the batch: that file joins the batch (with --drop-stopped).
  for (let i = 0; drop && i < 20; i++) {
    const pull = [...new Set(r.problems.filter(p => p.pull).map(p => p.pull))].filter(f => !batch.includes(f) && f !== DB);
    if (!pull.length) break;
    batch = [...batch, ...pull];
    console.error(`pulled in ${pull.length} file(s) with a sync transaction: ${pull.map(f => path.relative(ROOT, f)).join(', ')}`);
    r = run({ files, batch, seeds });
  }
  while (drop && r.problems.length) {
    const out = new Map();
    for (const p of r.problems) for (const f of (p.from && p.from.length ? p.from : [p.file])) if (!out.has(f)) out.set(f, `${p.file}:${p.line} ${p.why}`);
    if (!out.size) break;
    for (const [f, why] of out) dropped.push({ f, why });
    batch = batch.filter(f => !out.has(path.relative(ROOT, f)));
    console.error(`left out ${out.size} file(s), ${batch.length} left`);
    if (!batch.length && !seeds.length) break;
    r = run({ files, batch, seeds });
  }
  const { changed, problems, rmw, flipped, unfollowed } = r;
  if (unfollowed.length) {
    console.log('Calls in server/index.js of a function made async here (not followed: await them by hand):');
    for (const x of unfollowed) console.log(`  ${x.file}:${x.line} ${x.fn}()`);
  }
  if (dropped.length) {
    console.log(`Left out (${dropped.length}), each with its first stop:`);
    for (const d of dropped) console.log(`  ${d.f}  <-  ${d.why}`);
  }
  console.log(`Batch moved (${batch.length}):`);
  for (const f of batch) console.log(`  ${path.relative(ROOT, f)}`);
  console.log(`Functions made async (${flipped.length}):`);
  for (const f of flipped) console.log(`  ${f}`);
  console.log(`Files changed (${changed.size}):`);
  for (const f of changed.keys()) console.log(`  ${path.relative(ROOT, f)}`);
  if (rmw.length) {
    console.log('Read-modify-write outside a transaction (for the PR 2e race audit):');
    for (const x of rmw) console.log(`  ${x.file}:${x.line} ${x.fn}`);
  }
  if (problems.length) {
    console.log(`Stopped: ${problems.length} place(s) need a hand (nothing written):`);
    for (const p of problems) console.log(`  ${p.file}:${p.line} ${p.why}${(p.from || []).length ? `  (from ${p.from.join(', ')})` : ''}`);
    process.exit(1);
  }
  if (!write) { console.log('Dry run: --write to write.'); return; }
  for (const [f, src] of changed) fs.writeFileSync(f, src);
  console.log('Written.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
