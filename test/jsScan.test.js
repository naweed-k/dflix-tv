/* Proves the ES2017 scanner (test/jsScan.js) catches each banned feature in ordinary code and
 * ignores the same text inside comments, strings, template text and regexes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { scan, blankOut } from './jsScan.js';

function whats(src, kind) {
  return scan(src, kind || 'module').map(function (p) { return p.what; });
}

var BANNED = [
  ['var a = b?.c;', 'optional chaining'],
  ['var a = b ?? 1;', 'nullish coalescing'],
  ['a ||= 1;', 'logical assignment'],
  ['try { f(); } catch { }', 'catch without'],
  ['class A { #x = 1; }', 'private class field'],
  ['async function f() { for await (var x of y) {} }', 'for await'],
  ['async function* g() {}', 'async generator'],
  ['var a = { ...b };', 'object spread'],
  ['import(\'./x.js\');', 'dynamic import'],
  ['var u = import.meta.url;', 'import.meta'],
  ['var n = 1_000;', 'numeric separator'],
  ['var n = 10n;', 'BigInt'],
  ['class A { static { init(); } }', 'static block'],
  ['var a = [[1]].flat();', 'newer than ES2017'],
  ['var a = list.at(-1);', 'newer than ES2017'],
  ['var o = Object.fromEntries(x);', 'newer than Chromium 76'],
  ['var g = globalThis;', 'newer than Chromium 76'],
  ['fetch(\'/api/audio/\' + id);', 'broken audio endpoint'],
  ['class A {\n  count = 0;\n  go() { return 1; }\n}', 'class field'],
  ['class A {\n  go() { return 1; }\n  static handler = () => {};\n}', 'class field']
];

BANNED.forEach(function (c) {
  test('catches ' + c[1] + ': ' + c[0].split('\n').join(' '), function () {
    var found = whats(c[0]);
    assert.ok(found.some(function (w) { return w.indexOf(c[1]) >= 0; }),
      'expected "' + c[1] + '", got ' + JSON.stringify(found));
  });
});

/* The TV helper (service.js, helper/) runs on TizenBrew's Node, possibly v4.4.3: ES5 only. */
var ES5_BANNED = [
  ['let a = 1;', 'let or const'],
  ['const a = 1;', 'let or const'],
  ['list.map((x) => x);', 'arrow function'],
  ['var s = `a${b}`;', 'template string'],
  ['class A {}', 'class'],
  ['async function f() {}', 'async'],
  ['f(...args);', 'spread'],
  ['function f(a = 1) {}', 'default parameter'],
  ['var { a } = b;', 'destructuring'],
  ['var u = new URL(x);', 'URL'],
  ['if (list.includes(x)) {}', 'newer than Node 4'],
  ['var o = Object.entries(x);', 'newer than Node 4'],
  ['module.exports = require(\'node:http\');', 'node: prefix']
];

ES5_BANNED.forEach(function (c) {
  test('es5 mode catches ' + c[1] + ': ' + c[0], function () {
    var found = whats(c[0], 'es5');
    assert.ok(found.some(function (w) { return w.indexOf(c[1]) >= 0; }),
      'expected "' + c[1] + '", got ' + JSON.stringify(found));
  });
});

test('es5 mode passes plain ES5 and ignores the same words in strings and comments', function () {
  var src = '// let const => class async\nvar a = \'let const => \\\'x\\\' class\';\n' +
    'var http = require(\'http\');\nmodule.exports.handle = function (req, res) { return a > 1; };\n';
  assert.deepEqual(whats(src, 'es5'), []);
});

test('es5 rules apply to es5 files only', function () {
  assert.deepEqual(whats('const a = (x) => x;', 'module'), []);
});

test('import/export is banned in classic scripts only', function () {
  var src = 'import { a } from \'./a.js\';\nexport var b = 1;\n';
  assert.deepEqual(whats(src, 'module'), []);
  assert.ok(whats(src, 'classic').some(function (w) { return /classic script/.test(w); }));
});

test('ignores the same text in comments, strings, templates and regexes', function () {
  var src = [
    '// a?.b and a ?? b and #x and [].flat()',
    '/* catch { } and { ...x } and 1_000 */',
    'var s = "a?.b ?? c #x { ...y }";',
    'var t = \'globalThis .at( 10n\';',
    'var u = `text a?.b ${ x + 1 } more ?? text ${ y } #z`;',
    'var r = /a?.b|#x|\\/??/g;',
    'var q = x / 2 / y;',
    'class A extends B {',
    '  constructor() { super(); this.n = 0; }',
    '  get size() { return this.n; }',
    '  static make() { return new A(); }',
    '  async load() { var o = { a: 1 }; return o; }',
    '}'
  ].join('\n');
  assert.deepEqual(scan(src, 'classic'), []);
});

test('keeps line numbers', function () {
  var p = scan('var a = 1;\n// x?.y\nvar b = c?.d;\n', 'module');
  assert.equal(p.length, 1);
  assert.equal(p[0].line, 3);
  assert.equal(p[0].text, 'var b = c?.d;');
});

test('the audio check sees strings but not comments', function () {
  assert.deepEqual(whats('// never call /api/audio/1\nvar a = 1;'), []);
  assert.equal(blankOut('var a = "/api/audio";').noComments, 'var a = "/api/audio";');
});
