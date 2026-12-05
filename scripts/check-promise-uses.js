#!/usr/bin/env node
// Fails where the promise of an async function is used as if it were its value (docs/plans/zero-downtime-deploys.md
// PR 2d; docs/decisions.md "Zero-downtime deploys: 2d, the rest of the server on the async API"). When a function
// starts awaiting the database it becomes async, and a caller that only tests its value keeps "working": a promise is
// truthy, so `if (mayUse(u))` or `req.user && companionFor(u)` lets everyone through, `!isStaff(u)` is always false,
// `${count(id)}` prints [object Promise] and `{ n: total(id) }` sends {}.
//
//   node scripts/check-promise-uses.js [file ...]      default: server, scripts, tests (not fixtures); exit 1 on a find
//
// A find is a call of an async function (declared `async` at the top of its module, or imported from one: named,
// namespace, `await import()`, re-exported) whose promise is a condition (if, while, ?:, a loop's test), an operand
// (!, &&/|| on the left, ??, comparisons, arithmetic), read (`.x`, destructured, spread), in a template or an object, an
// argument (except of Promise.all/allSettled/race/any, assert.rejects and the like), or, through ?: or ||/&&, assigned
// mixed with plain values (`const ok = u && may(u)`). Fine: awaited, returned, yielded, an arrow's body, a statement of
// its own (started without waiting: scripts/check-awaits.js checks the database's own calls), assigned as it is
// (`const p = f()`), .then/.catch/.finally, an array element. An async function passed to an array method other than
// map (filter, some, find, sort, forEach, reduce...) is a find too: that method never waits. A line with
// `// promise-use: ok` is skipped (say why next to it).
//
// It reads with @babel/parser (installed with jscodeshift, a dev dependency).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OPTS = { sourceType: 'module', plugins: ['jsx', 'topLevelAwait', 'importAttributes'], errorRecovery: true, allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true };
// Functions given a promise on purpose: Promise's own, assert.rejects, and helpers that take one by design (db/background.js
// background, blobstore's quietly, health's settle, a test's err(promise, code)).
const TAKES_PROMISE = new Set(['all', 'allSettled', 'race', 'any', 'resolve', 'rejects', 'doesNotReject', 'background', 'quietly', 'settle', 'err']);
const NOT_WAITING = /^(filter|some|every|find|findIndex|findLast|findLastIndex|sort|toSorted|reduce|reduceRight|forEach|flatMap)$/;
const isFn = n => !!n && /^(FunctionExpression|ArrowFunctionExpression)$/.test(n.type);
const SKIP_KEYS = new Set(['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments', 'comments', 'tokens']);
const kids = n => Object.keys(n).filter(k => !SKIP_KEYS.has(k)).flatMap(k => (Array.isArray(n[k]) ? n[k] : [n[k]])).filter(v => v && typeof v.type === 'string');

export function listFiles(root = ROOT) {
  const walk = d => (fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []).flatMap(e => (e.name === 'node_modules' || e.name.startsWith('.') || e.name === 'fixtures' ? []
    : e.isDirectory() ? walk(path.join(d, e.name)) : /\.m?js$/.test(e.name) ? [path.join(d, e.name)] : []));
  return ['server', 'scripts', 'tests'].flatMap(d => walk(path.join(root, d)));
}

/** Finds in `files` (absolute paths); `read` reads a file (tests pass sources held in memory). */
export function check(files, { read = f => fs.readFileSync(f, 'utf8'), exists = f => fs.existsSync(f), root = ROOT } = {}) {
  const asts = new Map();
  const astOf = f => {
    if (!asts.has(f)) { let a = null; try { a = parse(read(f), OPTS); } catch { a = null; } asts.set(f, a); }
    return asts.get(f);
  };
  const resolve = (from, spec) => {
    if (typeof spec !== 'string' || !/^\.\.?\//.test(spec)) return null;
    const p = path.resolve(path.dirname(from), spec);
    return exists(p) ? p : exists(`${p}.js`) ? `${p}.js` : null;
  };
  // A module's async functions: { local: names declared async at its top, exp: names it exports that are async }.
  const mods = new Map();
  const modOf = f => {
    if (mods.has(f)) return mods.get(f);
    const m = { local: new Set(), exp: new Set(), re: [] };
    mods.set(f, m);
    const a = astOf(f);
    if (!a) return m;
    for (const st of a.program.body) {
      const exported = st.type === 'ExportNamedDeclaration';
      const d = exported ? st.declaration : st.type === 'ExportDefaultDeclaration' ? null : st;
      if (d && d.type === 'FunctionDeclaration' && d.id && d.async && !d.generator) { m.local.add(d.id.name); if (exported) m.exp.add(d.id.name); }
      if (d && d.type === 'VariableDeclaration') for (const v of d.declarations) if (v.id.type === 'Identifier' && isFn(v.init) && v.init.async && !v.init.generator) { m.local.add(v.id.name); if (exported) m.exp.add(v.id.name); }
      if (exported && !st.declaration) for (const s of st.specifiers) if (s.local && s.exported) m.re.push({ local: s.local.name, as: s.exported.name || s.exported.value, from: st.source ? st.source.value : null });
    }
    for (const r of m.re) if (!r.from && m.local.has(r.local)) m.exp.add(r.as);
    return m;
  };
  const exportsAsync = (f, name, depth = 0) => {
    const m = modOf(f);
    if (m.exp.has(name)) return true;
    if (depth > 6) return false;
    return m.re.some(r => r.as === name && r.from && (() => { const t = resolve(f, r.from); return t && exportsAsync(t, r.local, depth + 1); })());
  };

  const finds = [];
  for (const f of files) {
    const a = astOf(f);
    if (!a) continue;
    const me = modOf(f);
    const named = new Set(), ns = new Map();
    for (const st of a.program.body) {
      if (st.type !== 'ImportDeclaration') continue;
      const t = resolve(f, st.source.value);
      if (!t) continue;
      for (const s of st.specifiers) {
        if (s.type === 'ImportNamespaceSpecifier') ns.set(s.local.name, t);
        if (s.type === 'ImportSpecifier' && exportsAsync(t, s.imported.name || s.imported.value)) named.add(s.local.name);
      }
    }
    // const { a } = await import('./x.js') / const X = await import('./x.js'), anywhere
    const dyn = n => {
      if (n.type === 'VariableDeclarator' && n.init && n.init.type === 'AwaitExpression' && n.init.argument && n.init.argument.type === 'CallExpression'
        && n.init.argument.callee.type === 'Import' && n.init.argument.arguments[0] && n.init.argument.arguments[0].type === 'StringLiteral') {
        const t = resolve(f, n.init.argument.arguments[0].value);
        if (t && n.id.type === 'Identifier') ns.set(n.id.name, t);
        if (t && n.id.type === 'ObjectPattern') for (const p of n.id.properties) if (p.type === 'ObjectProperty' && p.key.type === 'Identifier' && p.value.type === 'Identifier' && exportsAsync(t, p.key.name)) named.add(p.value.name);
      }
      for (const k of kids(n)) dyn(k);
    };
    dyn(a.program);
    const lines = read(f).split('\n');
    // Names a function declares (params and declarations in its body, not in nested functions): they shadow the
    // module's own.
    const declared = fn => {
      const out = new Set();
      const pat = p => { if (!p) return; if (p.type === 'Identifier') out.add(p.name); else if (p.type === 'ObjectPattern') p.properties.forEach(x => pat(x.type === 'RestElement' ? x.argument : x.value)); else if (p.type === 'ArrayPattern') p.elements.forEach(pat); else if (p.type === 'AssignmentPattern') pat(p.left); else if (p.type === 'RestElement') pat(p.argument); };
      (fn.params || []).forEach(pat);
      const body = n => {
        if (n.type === 'VariableDeclarator') pat(n.id);
        if (n.type === 'FunctionDeclaration' && n.id) out.add(n.id.name);
        if (n.type === 'CatchClause') pat(n.param);
        for (const k of kids(n)) if (!/Function/.test(k.type)) body(k);
      };
      if (fn.body) body(fn.body);
      return out;
    };
    const scopes = [];
    const shadowed = name => scopes.some(s => s.has(name));
    const asyncCallee = c => {
      if (!c) return null;
      if (c.type === 'Identifier' && !shadowed(c.name) && (named.has(c.name) || me.local.has(c.name))) return c.name;
      if ((c.type === 'MemberExpression' || c.type === 'OptionalMemberExpression') && !c.computed && c.object.type === 'Identifier' && !shadowed(c.object.name)
        && ns.has(c.object.name) && exportsAsync(ns.get(c.object.name), c.property.name)) return `${c.object.name}.${c.property.name}`;
      return null;
    };
    // A local sync arrow whose body is a call of an async function (`const mk = name => createUser(...)`) returns its
    // promise: its own callers are checked as an async function's.
    const tops = a.program.body.flatMap(st => (st.type === 'VariableDeclaration' ? st.declarations : st.type === 'ExportNamedDeclaration' && st.declaration && st.declaration.type === 'VariableDeclaration' ? st.declaration.declarations : []));
    for (let more = true; more;) {
      more = false;
      for (const d of tops) {
        if (d.id.type !== 'Identifier' || me.local.has(d.id.name) || !d.init || d.init.type !== 'ArrowFunctionExpression' || d.init.async) continue;
        if (d.init.body.type === 'CallExpression' && asyncCallee(d.init.body.callee)) { me.local.add(d.id.name); more = true; }
      }
    }
    const say = (n, what) => { const line = n.loc.start.line; if (!/promise-use: ok/.test(lines[line - 1] || '')) finds.push({ file: path.relative(root, f), line, what }); };
    const walk = (n, parents) => {
      const fn = /Function|ObjectMethod|ClassMethod/.test(n.type);
      if (fn) scopes.push(declared(n));
      const p0 = parents[parents.length - 1];
      // an async function handed to an array method that won't wait for it
      if (p0 && p0.type === 'CallExpression' && p0.arguments.includes(n) && (n.type === 'Identifier' || n.type === 'MemberExpression')) {
        const name = asyncCallee(n), c = p0.callee;
        if (name && c.type === 'MemberExpression' && !c.computed && NOT_WAITING.test(c.property.name)) say(n, `${name} passed to ${c.property.name}(), which won't wait for it`);
      }
      const name = (n.type === 'CallExpression' || n.type === 'OptionalCallExpression') && asyncCallee(n.callee);
      if (name) {
        let child = n, i = parents.length - 1, p = parents[i], mixed = false;
        for (;;) {
          if (!p) break;
          if (p.type === 'ConditionalExpression' && p.test !== child) mixed = true;
          else if (p.type === 'LogicalExpression' && p.right === child) mixed = true;
          else if (!(p.type === 'SequenceExpression' && p.expressions[p.expressions.length - 1] === child) && p.type !== 'ParenthesizedExpression') break;
          child = p; p = parents[--i];
        }
        let ok = !p || ['AwaitExpression', 'ReturnStatement', 'YieldExpression', 'ExpressionStatement', 'ArrayExpression'].includes(p.type)
          || (p.type === 'UnaryExpression' && p.operator === 'void')
          || (p.type === 'ArrowFunctionExpression' && p.body === child)
          || ((p.type === 'MemberExpression' || p.type === 'OptionalMemberExpression') && p.object === child && !p.computed && ['then', 'catch', 'finally'].includes(p.property.name));
        if ((p && p.type === 'VariableDeclarator' && p.init === child && p.id.type === 'Identifier') || (p && p.type === 'AssignmentExpression' && p.right === child && !/Pattern/.test(p.left.type))) ok = !mixed;
        // `u => !!u && isStaff(u)` (or `return u && isStaff(u)`) in a function that isn't async: it returns a promise or a
        // plain value, and its callers, not knowing it may be a promise, test it as a value.
        if (mixed && p && (p.type === 'ReturnStatement' || (p.type === 'ArrowFunctionExpression' && p.body === child))) {
          const own = p.type === 'ArrowFunctionExpression' ? p : [...parents].reverse().find(x => /Function|ObjectMethod|ClassMethod/.test(x.type));
          if (own && !own.async) { ok = false; p = { type: 'a sync function\'s value' }; }
        }
        if (p && (p.type === 'CallExpression' || p.type === 'NewExpression') && p.arguments.includes(child)) {
          const c = p.callee, cn = c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && !c.computed ? c.property.name : '';
          ok = TAKES_PROMISE.has(cn) || (c.type === 'Identifier' && c.name === 'Promise');
        }
        if (!ok) say(n, `${name}() is a promise here (${p.type}${p.operator ? ` ${p.operator}` : ''}${mixed ? ', mixed with plain values' : ''}): await it`);
      }
      const next = [...parents, n];
      for (const k of kids(n)) walk(k, next);
      if (fn) scopes.pop();
    };
    walk(a.program, []);
  }
  return finds;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const files = args.length ? args.map(a => path.resolve(a)) : listFiles();
  const finds = check(files);
  for (const x of finds) console.log(`${x.file}:${x.line}  ${x.what}`);
  if (finds.length) { console.error(`check-promise-uses: ${finds.length} place(s) use a promise as a value`); process.exit(1); }
  console.log('check-promise-uses: no promise used as a value');
}
