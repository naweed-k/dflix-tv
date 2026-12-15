/* A small JavaScript scanner for the "runs on the TV" checks (test/es2017.test.js).
 * The TV runs Chromium 76, and CLAUDE.md allows ES2017 only. Node itself accepts newer syntax,
 * so these checks look for newer features by pattern. To avoid false alarms, the patterns
 * run on the code with comments, string contents and regex contents blanked out first.
 * It is not a full parser: it can miss unusual code, but test/jsScan.test.js proves it
 * catches each rule below in ordinary code. Line numbers are kept (newlines are never blanked). */

var REGEX_AFTER_WORD = ['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete',
  'void', 'throw', 'instanceof', 'yield', 'await'];

/* Returns { code, noComments }: `code` has comments, strings, template text and regexes
 * blanked; `noComments` only has comments blanked (strings kept, for URL checks). */
export function blankOut(src) {
  var code = src.split('');
  var noComments = src.split('');
  var n = src.length;
  var i = 0;
  var braceDepth = 0;
  var templates = []; // brace depth at each open ${ ... }
  var lastSig = '';   // last significant code character ('a' for a word or number)
  var lastWord = '';

  function blank(arr, a, b) {
    for (var k = a; k < b && k < n; k++) if (arr[k] !== '\n') arr[k] = ' ';
  }
  function scanTemplateText(from) {
    // From just after ` or }, up to the closing ` or the next ${.
    var j = from;
    while (j < n && src[j] !== '`' && !(src[j] === '$' && src[j + 1] === '{')) {
      if (src[j] === '\\') j++;
      j++;
    }
    blank(code, from, j);
    if (src[j] === '$') { templates.push(braceDepth); return j + 2; }
    lastSig = 'a'; lastWord = '';
    return j + 1;
  }
  function regexAllowed() {
    if (REGEX_AFTER_WORD.indexOf(lastWord) >= 0) return true;
    return !(lastSig === 'a' || lastSig === ')' || lastSig === ']');
  }

  if (src.slice(0, 2) === '#!') { i = src.indexOf('\n'); if (i < 0) i = n; blank(code, 0, i); }

  while (i < n) {
    var c = src[i];
    var d = src[i + 1];
    var j;
    if (c === '/' && d === '/') {
      j = src.indexOf('\n', i); if (j < 0) j = n;
      blank(code, i, j); blank(noComments, i, j); i = j; continue;
    }
    if (c === '/' && d === '*') {
      j = src.indexOf('*/', i + 2); j = j < 0 ? n : j + 2;
      blank(code, i, j); blank(noComments, i, j); i = j; continue;
    }
    if (c === '"' || c === '\'') {
      j = i + 1;
      while (j < n && src[j] !== c && src[j] !== '\n') { if (src[j] === '\\') j++; j++; }
      blank(code, i + 1, j); i = j + 1; lastSig = 'a'; lastWord = ''; continue;
    }
    if (c === '`') { i = scanTemplateText(i + 1); continue; }
    if (c === '}' && templates.length && templates[templates.length - 1] === braceDepth) {
      templates.pop(); i = scanTemplateText(i + 1); continue;
    }
    if (c === '/' && regexAllowed()) {
      j = i + 1;
      var inClass = false;
      while (j < n && src[j] !== '\n') {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === '[') inClass = true;
        else if (src[j] === ']') inClass = false;
        else if (src[j] === '/' && !inClass) break;
        j++;
      }
      blank(code, i + 1, j);
      j++;
      while (j < n && /[a-z]/.test(src[j])) j++;
      i = j; lastSig = 'a'; lastWord = ''; continue;
    }
    if (/[A-Za-z_$0-9]/.test(c)) {
      j = i;
      while (j < n && /[A-Za-z_$0-9]/.test(src[j])) j++;
      lastWord = src.slice(i, j); lastSig = 'a'; i = j; continue;
    }
    if (c === '{') braceDepth++;
    else if (c === '}') braceDepth--;
    if (!/\s/.test(c)) { lastSig = c; lastWord = ''; }
    i++;
  }
  return { code: code.join(''), noComments: noComments.join('') };
}

// Syntax newer than ES2017. Checked against `code` (comments, strings, regexes blanked).
export var SYNTAX_RULES = [
  [/\?\.(?!\d)/, 'optional chaining ?.'],
  [/\?\?/, 'nullish coalescing ??'],
  [/(\|\||&&)=/, 'logical assignment ||= or &&='],
  [/\bcatch\s*\{/, 'catch without (e)'],
  [/#[A-Za-z_$]/, 'a private class field or method'],
  [/\bfor\s+await\b/, 'for await (ES2018)'],
  [/\basync\s*(function\s*)?\*/, 'an async generator (ES2018)'],
  [/\{\s*\.\.\./, 'object spread or rest {...} (ES2018)'],
  [/\bimport\s*\(/, 'dynamic import()'],
  [/\bimport\.meta\b/, 'import.meta'],
  [/\b\d[\d_]*_\d/, 'a numeric separator 1_000'],
  [/\b\d+n\b/, 'a BigInt literal'],
  [/\bstatic\s*\{/, 'a static block']
];

// Built-ins missing from, or newer than, what CLAUDE.md allows. Checked against `code`.
export var API_RULES = [
  [/\.(flat|flatMap|matchAll|replaceAll|at|findLast|findLastIndex)\(/, 'a method newer than ES2017'],
  [/Object\.(fromEntries|hasOwn)|globalThis|randomUUID|structuredClone|Promise\.any|AbortSignal\.timeout/,
    'an API newer than Chromium 76']
];

// Checked against `noComments`, so it also finds the path inside strings.
export var URL_RULES = [
  [/\/api\/audio/, 'dflix\'s broken audio endpoint']
];

// Rules for a classic script (what TizenBrew injects): no ES module syntax at all.
export var CLASSIC_RULES = [
  [/(^|[;}\n])\s*(import|export)\b/, 'ES module import/export in a classic script']
];

/* Rules for the TV helper (service.js, helper/), which runs on TizenBrew's Node: possibly
 * v4.4.3, so ES5 syntax and only the built-ins Node 4 has. Checked against `code`. */
export var ES5_RULES = [
  [/\b(let|const)\b/, 'let or const'],
  [/=>/, 'arrow function'],
  [/`/, 'template string'],
  [/\bclass\b/, 'class'],
  [/\b(async|await)\b/, 'async or await'],
  [/\.\.\./, 'spread or rest ...'],
  [/\bfunction\b[^(]*\([^)]*[^=!<>]=(?!=)/, 'default parameter'],
  [/\b(var|let|const)\s*[[{]/, 'destructuring'],
  [/\bnew\s+URL\b|\bURLSearchParams\b/, 'URL or URLSearchParams (Node 7+)'],
  [/\.(includes|padStart|padEnd)\(|Object\.(entries|values|getOwnPropertyDescriptors)\b/,
    'a built-in newer than Node 4']
];
// Checked against `noComments`: require('node:x') needs Node 14.18+.
export var ES5_STRING_RULES = [
  [/require\(\s*['"]node:/, 'require with a node: prefix']
];

/* Finds class fields (ES2022), which plain patterns can't see: inside each class body,
 * with nested {...} removed, a member followed by `=` or `;` is a field, not a method. */
function classFieldProblem(code) {
  var re = /\bclass\b[^{]*\{/g;
  var m;
  while ((m = re.exec(code))) {
    var start = m.index + m[0].length;
    var depth = 1;
    var body = '';
    for (var k = start; k < code.length && depth > 0; k++) {
      var ch = code[k];
      if (ch === '{') depth++;
      else if (ch === '}') depth--;
      if (depth === 1 && ch !== '}') body += ch;
      else if (ch === '\n') body += '\n';
    }
    var f = /(^|[;}\n])\s*(static\s+)?[A-Za-z_$][\w$]*\s*(=(?!=)|;)/.exec(body);
    if (f) return { index: start + f.index + f[1].length, what: 'a class field' };
  }
  return null;
}

/* Scans one file. kind is 'module' (src/ until Phase 2 bundles it), 'classic', or 'es5' (the
 * TV helper: a CommonJS script, so no import/export either).
 * Returns a list of problems: [{ what, line, text }]. */
export function scan(src, kind) {
  var b = blankOut(src);
  var lines = src.split('\n');
  var problems = [];
  function add(index, what) {
    var line = src.slice(0, index).split('\n').length;
    problems.push({ what: what, line: line, text: lines[line - 1].trim() });
  }
  function apply(rules, text) {
    rules.forEach(function (r) {
      var m = r[0].exec(text);
      if (m) add(m.index, r[1]);
    });
  }
  apply(SYNTAX_RULES, b.code);
  apply(API_RULES, b.code);
  apply(URL_RULES, b.noComments);
  if (kind === 'classic' || kind === 'es5') apply(CLASSIC_RULES, b.code);
  if (kind === 'es5') {
    apply(ES5_RULES, b.code);
    apply(ES5_STRING_RULES, b.noComments);
  }
  var field = classFieldProblem(b.code);
  if (field) add(field.index, field.what);
  return problems;
}
