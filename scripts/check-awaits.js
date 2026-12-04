#!/usr/bin/env node
// Fails when a promise of the async database API isn't awaited (docs/plans/zero-downtime-deploys.md section 7, PR 2b;
// docs/decisions.md "Zero-downtime deploys: the async database API"). An unawaited `q.get/all/run(...)` (or
// getForUpdate/allForUpdate/lock) or `tx(...)` can fail unseen, or run after the transaction it was meant for has ended.
//
//   node scripts/check-awaits.js [path ...]     default: server, scripts, tests (not tests/fixtures); exit 1 on a find
//
// A call is fine when its value is awaited, returned, yielded, an arrow function's body, or an element or the argument
// of Promise.all/allSettled/race/any (or a test's assert.rejects/doesNotReject) that itself is (through parentheses,
// ?:, ||, && and ??). Anything else is reported:
// a call as a statement, assigned, passed to another function, in an if, in a template, in an object. The names checked
// are the ones a file imports from server/db.js or server/db/*.js (`import { q, tx as t }`, or
// `const { q } = await import(...)`), so an unrelated local `q` is never a find. A line ending in
// `// check-awaits: ignore` is skipped (say why next to it).
//
// No parser dependency: a small tokenizer (strings, templates, comments, regular expressions) and a walk back from each
// call to the start of its expression.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PUNCT = ['>>>=', '...', '===', '!==', '**=', '<<=', '>>=', '>>>', '&&=', '||=', '??=', '=>', '==', '!=', '<=', '>=',
  '&&', '||', '??', '?.', '++', '--', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**', '<<', '>>'];
const REGEX_AFTER = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw',
  'instanceof', 'yield', 'await']);
const isIdStart = c => /[A-Za-z_$#\u0080-￿]/.test(c);
const isId = c => /[\w$\u0080-￿]/.test(c);

/** Tokens: { t: 'name'|'num'|'str'|'tmpl'|'regex'|'punc', v, line }. Template substitutions come as `${` ... `}`. */
export function tokenize(src) {
  const out = [];
  const braces = []; // '{' or '${' for each open brace, to know when a `}` resumes a template
  let i = 0, line = 1;
  const n = src.length;
  const prevAllowsRegex = () => {
    const p = out[out.length - 1];
    if (!p) return true;
    if (p.t === 'name') return REGEX_AFTER.has(p.v);
    if (p.t === 'punc') return ![')', ']', '}'].includes(p.v);
    return false;
  };
  const readTemplate = () => { // at the char after ` or after the } closing a substitution
    const start = line;
    while (i < n) {
      const c = src[i];
      if (c === '\\') { if (src[i + 1] === '\n') line++; i += 2; continue; }
      if (c === '\n') line++;
      if (c === '`') { i++; out.push({ t: 'tmpl', v: '`', line: start }); return; }
      if (c === '$' && src[i + 1] === '{') { out.push({ t: 'tmpl', v: '`', line: start }); out.push({ t: 'punc', v: '${', line }); braces.push('${'); i += 2; return; }
      i++;
    }
  };
  if (src.startsWith('#!')) while (i < n && src[i] !== '\n') i++;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\f' || c === '\v' || c === ' ' || c === '﻿') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2), stop = end < 0 ? n : end + 2;
      for (let k = i; k < stop; k++) if (src[k] === '\n') line++;
      i = stop; continue;
    }
    if (c === '"' || c === "'") {
      const start = line; i++;
      while (i < n && src[i] !== c) { if (src[i] === '\\') { if (src[i + 1] === '\n') line++; i++; } else if (src[i] === '\n') break; i++; }
      i++; out.push({ t: 'str', v: c, line: start }); continue;
    }
    if (c === '`') { i++; readTemplate(); continue; }
    if (c === '/' && prevAllowsRegex()) {
      const start = line; i++;
      let cls = false;
      while (i < n && src[i] !== '\n') {
        const d = src[i];
        if (d === '\\') { i += 2; continue; }
        if (d === '[') cls = true; else if (d === ']') cls = false; else if (d === '/' && !cls) break;
        i++;
      }
      i++; while (i < n && isId(src[i])) i++;
      out.push({ t: 'regex', v: '/', line: start }); continue;
    }
    if (isIdStart(c)) { let j = i + 1; while (j < n && isId(src[j])) j++; out.push({ t: 'name', v: src.slice(i, j), line }); i = j; continue; }
    if (/\d/.test(c) || (c === '.' && /\d/.test(src[i + 1]))) { let j = i + 1; while (j < n && /[\w.]/.test(src[j])) j++; out.push({ t: 'num', v: src.slice(i, j), line }); i = j; continue; }
    if (c === '{') { braces.push('{'); out.push({ t: 'punc', v: '{', line }); i++; continue; }
    if (c === '}') {
      const b = braces.pop();
      out.push({ t: 'punc', v: '}', line }); i++;
      if (b === '${') readTemplate();
      continue;
    }
    const p = PUNCT.find(s => src.startsWith(s, i)) || c;
    out.push({ t: 'punc', v: p, line }); i += p.length;
  }
  return out;
}

/** The local names a file gives the async API: { q: Set, tx: Set }. */
export function apiNames(src) {
  const q = new Set(), tx = new Set();
  const fromDb = spec => /(^|\/)db(\.js|\/[\w.-]+\.js)$/.test(spec);
  const add = (list, sep) => {
    for (const part of list.split(',')) {
      const [name, alias] = part.split(sep).map(s => s.trim());
      if (name === 'q') q.add(alias || name);
      if (name === 'tx') tx.add(alias || name);
    }
  };
  for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g)) if (fromDb(m[2])) add(m[1], /\s+as\s+/);
  for (const m of src.matchAll(/\{([^{}]*)\}\s*=\s*await\s+import\(\s*['"]([^'"]+)['"]\s*\)/g)) if (fromDb(m[2])) add(m[1], ':');
  return { q, tx };
}

const OPEN = { ')': '(', ']': '[', '}': '{' };
const OPENERS = new Set(['(', '[', '{', '${']);
const ACCEPT = new Set(['await', 'return', 'yield', '=>']);
// Calls that await their argument themselves, when they are awaited: Promise.all(...), assert.rejects(...)
const AWAITS_ARG = { Promise: new Set(['all', 'allSettled', 'race', 'any']), assert: new Set(['rejects', 'doesNotReject']) };
const STOP_WORDS = new Set(['if', 'else', 'do', 'while', 'for', 'switch', 'with', 'throw', 'case', 'default', 'void',
  'typeof', 'delete', 'new', 'in', 'of', 'instanceof', 'export', 'extends', 'const', 'let', 'var', 'async', 'function', 'class']);
const isOperandEnd = tk => tk && (tk.t !== 'punc' || tk.v === ')' || tk.v === ']');
const isWord = tk => tk && tk.t === 'name' && !STOP_WORDS.has(tk.v) && !ACCEPT.has(tk.v);

/** Is the expression starting at token index `start` (the call's first token) awaited? */
function awaited(toks, start) {
  // op: a binary or ternary operator was crossed, so a leading `await` covers only its left side.
  let i = start - 1, comma = false, inArray = false, op = false, cur = start;
  for (;;) {
    const tk = toks[i];
    if (!tk) return false;
    const v = tk.v;
    // An operand right before the operand we stand on, with no operator between: a statement ended without a `;`.
    const next = toks[cur];
    if (!comma && isOperandEnd(tk) && next.t !== 'punc' && next.t !== 'tmpl' && !(tk.t === 'name' && (ACCEPT.has(v) || STOP_WORDS.has(v)))) return false;
    if (tk.t === 'punc' && (v === ')' || v === ']' || (v === '}' && comma))) { // skip a balanced group
      let depth = 0;
      for (; i >= 0; i--) {
        const u = toks[i];
        if (u.t !== 'punc') continue;
        if (u.v === ')' || u.v === ']' || u.v === '}') depth++;
        else if (OPENERS.has(u.v) && --depth === 0) break;
      }
      cur = i; i--; continue;
    }
    if (comma) { // inside a list: only the enclosing bracket matters
      if (tk.t === 'punc' && (v === ';' || v === '}')) return false;
      if (tk.t === 'punc' && OPENERS.has(v)) {
        const r = enclosing(toks, i, true, inArray);
        if (r !== 'group') return r;
        inArray = true; comma = false; op = false; cur = i; i--; continue; // out of an array literal
      }
      i--; continue;
    }
    if (tk.t === 'punc') {
      if (v === '=>') return !inArray;
      if (OPENERS.has(v)) {
        const r = enclosing(toks, i, false, inArray);
        if (r !== 'group') return r;
        if (v === '[') inArray = true;
        op = false; cur = i; i--; continue;
      }
      if (v === ',') { comma = true; i--; continue; }
      if (v === '.' || v === '?.') { cur = i; i--; continue; }
      if (['?', ':', '||', '&&', '??'].includes(v)) { op = true; cur = i; i--; continue; }
      return false; // ; } = and the other operators: the value is used for something else
    }
    if (ACCEPT.has(v) && tk.t === 'name') return !inArray && !(v === 'await' && op);
    if (tk.t === 'name' && STOP_WORDS.has(v)) return false;
    cur = i; i--;
  }
}

/** An enclosing open bracket at index i: true/false, or 'group' for a parenthesis or array to walk out of. */
function enclosing(toks, i, comma, inArray) {
  const tk = toks[i], before = toks[i - 1];
  if (tk.v === '(') {
    const callee = before && (before.t === 'name' || before.v === ')' || before.v === ']') && !STOP_WORDS.has(before.v) && !ACCEPT.has(before.v);
    if (callee) {
      const isCombinator = before.t === 'name' && toks[i - 2]?.v === '.' && AWAITS_ARG[toks[i - 3]?.v]?.has(before.v);
      if (!isCombinator) return false;
      if (comma && !inArray) return false; // Promise.all(a, b): only the first argument counts
      return awaited(toks, i - 3);
    }
    if (before && before.t === 'name' && STOP_WORDS.has(before.v)) return false; // if (...), while (...)
    return comma || inArray ? false : 'group'; // a grouping parenthesis
  }
  if (tk.v === '[') {
    if (isOperandEnd(before) && !(before.t === 'name' && (STOP_WORDS.has(before.v) || ACCEPT.has(before.v)))) return false; // x[...]
    return inArray ? false : 'group';
  }
  return false; // { ... } or ${ ... }
}

/** Every unawaited async-API call in a source: [{ line, call }]. */
export function checkSource(src) {
  const names = apiNames(src);
  if (!names.q.size && !names.tx.size) return [];
  const toks = tokenize(src);
  const lines = src.split('\n');
  const finds = [];
  for (let i = 0; i < toks.length; i++) {
    const tk = toks[i];
    if (tk.t !== 'name' || toks[i - 1]?.v === '.' || toks[i - 1]?.v === '?.') continue;
    let call = null;
    if (names.q.has(tk.v) && toks[i + 1]?.v === '.' && ['get', 'all', 'run', 'getForUpdate', 'allForUpdate', 'lock'].includes(toks[i + 2]?.v) && toks[i + 3]?.v === '(') call = `${tk.v}.${toks[i + 2].v}`;
    else if (names.tx.has(tk.v) && toks[i + 1]?.v === '(') call = tk.v;
    if (!call) continue;
    if (/\/\/\s*check-awaits:\s*ignore\b/.test(lines[tk.line - 1] || '')) continue;
    if (!awaited(toks, i)) finds.push({ line: tk.line, call });
  }
  return finds;
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', '.git', 'fixtures', 'vendor']);
function* files(p) {
  const st = fs.statSync(p);
  if (st.isFile()) { if (/\.(m?js)$/.test(p)) yield p; return; }
  for (const e of fs.readdirSync(p, { withFileTypes: true })) {
    if (SKIP.has(e.name) || e.name.startsWith('.')) continue;
    yield* files(path.join(p, e.name));
  }
}

/** Checks the paths (default server, scripts, tests); returns [{ file, line, call }]. */
export function checkPaths(paths = ['server', 'scripts', 'tests'].map(d => path.join(ROOT, d))) {
  const finds = [];
  for (const p of paths) for (const f of files(p)) {
    const src = fs.readFileSync(f, 'utf8');
    if (!/\b(q|tx)\b/.test(src)) continue;
    for (const x of checkSource(src)) finds.push({ file: path.relative(ROOT, f), ...x });
  }
  return finds;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const finds = checkPaths(args.length ? args.map(a => path.resolve(a)) : undefined);
  for (const f of finds) console.error(`${f.file}:${f.line}: ${f.call}(...) is not awaited (await it, return it, or put it in an awaited Promise.all)`);
  if (finds.length) { console.error(`check-awaits: ${finds.length} unawaited async database call${finds.length === 1 ? '' : 's'}`); process.exit(1); }
  console.log('check-awaits: every async database call is awaited');
}
