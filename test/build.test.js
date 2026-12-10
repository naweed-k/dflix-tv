/* The bundler (scripts/build.js) and the committed bundle. TizenBrew loads dist/app.js
 * straight from GitHub, so it must match src/: run `npm run build` and commit both. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { build, transformModule, OUT } from '../scripts/build.js';

var ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function lf(s) { return s.replace(/\r\n/g, '\n'); }

test('the committed dist/app.js matches a fresh build of src/ (else run npm run build)', function () {
  var committed = lf(fs.readFileSync(path.join(ROOT, OUT), 'utf8'));
  assert.ok(committed === build(), 'dist/app.js is stale: run npm run build and commit it');
});

test('package.json appEntry is the bundle', function () {
  var pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.appEntry, OUT);
});

test('imports become reads from the bundled module, exports are collected', function () {
  var m = transformModule('src/ui/a.js', [
    'import { x, y as z } from \'../dflix/b.js\';',
    'export var ONE = 1;',
    'export function f() { return x + z; }',
    'export async function g() {}',
    'export class C {}',
    'var local = 2;'
  ].join('\r\n'));
  assert.deepEqual(m.deps, ['src/dflix/b.js']);
  assert.deepEqual(m.exports, ['ONE', 'f', 'g', 'C']);
  assert.match(m.body, /^var x = __modules\["src\/dflix\/b\.js"\]\.x; var z = __modules\["src\/dflix\/b\.js"\]\.y;$/m);
  assert.match(m.body, /^var ONE = 1;$/m);
  assert.ok(m.body.indexOf('export') < 0);
  assert.ok(m.body.indexOf('\r') < 0);
});

test('unsupported module syntax fails the build, not the TV', function () {
  assert.throws(function () { transformModule('a.js', 'export default 1;'); }, /a\.js:1: unsupported export/);
  assert.throws(function () { transformModule('a.js', 'export { a };'); }, /unsupported export/);
  assert.throws(function () { transformModule('a.js', 'import * as m from \'./m.js\';'); }, /unsupported import/);
  assert.throws(function () { transformModule('a.js', 'import x from \'./m.js\';'); }, /unsupported import/);
});

function fakeRepo(files) {
  return function (f) {
    if (!(f in files)) throw new Error('no such file ' + f);
    return files[f];
  };
}

test('modules run in dependency order and share exports', function () {
  var text = build(fakeRepo({
    'src/app.js': 'import { b } from \'./b.js\';\nimport { a } from \'./a.js\';\nwindow.out = a + b;',
    'src/a.js': 'export var a = 1;',
    'src/b.js': 'import { a } from \'./a.js\';\nexport var b = a + 10;'
  }));
  assert.ok(text.indexOf('src/a.js') < text.indexOf('src/b.js'));
  var win = {};
  win.window = win;
  vm.runInNewContext(text, win);
  assert.equal(win.out, 12);
});

test('a misspelled import or a cycle fails the build', function () {
  assert.throws(function () {
    build(fakeRepo({ 'src/app.js': 'import { nope } from \'./a.js\';', 'src/a.js': 'export var a = 1;' }));
  }, /src\/app\.js:1: src\/a\.js does not export nope/);
  assert.throws(function () {
    build(fakeRepo({ 'src/app.js': 'import { a } from \'./a.js\';', 'src/a.js': 'import { b } from \'./b.js\';\nexport var a = 1;', 'src/b.js': 'import { a } from \'./a.js\';\nexport var b = 1;' }));
  }, /import cycle/);
});

test('the real bundle loads without errors and does nothing inside an iframe', function () {
  var text = lf(fs.readFileSync(path.join(ROOT, OUT), 'utf8'));
  var win = { top: {} };
  win.window = win;
  vm.runInNewContext(text, win);
  assert.equal(win.__dflixApp, undefined);
});
