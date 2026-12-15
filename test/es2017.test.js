/* Guards the rules in CLAUDE.md for every file that runs on the TV: it runs on Chromium 76, so
 * only ES2017 features, TizenBrew injects classic scripts (no import/export), and the app must
 * never call dflix's broken audio endpoint. The scanner is in test/jsScan.js and is itself
 * tested in test/jsScan.test.js. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scan } from './jsScan.js';

var ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

function jsFiles(dir) {
  var out = [];
  if (!fs.existsSync(dir)) return out;
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (d) {
    var p = path.join(dir, d.name);
    if (d.isDirectory()) out = out.concat(jsFiles(p));
    else if (d.name.endsWith('.js')) out.push(p);
  });
  return out;
}

/* Everything shipped to the TV, with how it is loaded:
 * - src/: ES modules for now (Phase 2 bundles them into one classic script);
 * - loader.js, phase0/, and package.json's appEntry: injected as classic scripts;
 * - service.js and helper/: the TV helper on TizenBrew's Node, ES5 (kind 'es5'). */
var pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
var shipped = {};
jsFiles(path.join(ROOT, 'src')).forEach(function (f) { shipped[f] = 'module'; });
[path.join(ROOT, pkg.main), path.join(ROOT, pkg.appEntry)]
  .concat(jsFiles(path.join(ROOT, 'phase0')))
  .forEach(function (f) { shipped[f] = 'classic'; });
// The TV helper runs on TizenBrew's Node (possibly v4.4.3): ES5 CommonJS.
[path.join(ROOT, 'service.js')].concat(jsFiles(path.join(ROOT, 'helper')))
  .forEach(function (f) { shipped[f] = 'es5'; });

Object.keys(shipped).forEach(function (file) {
  var kind = shipped[file];
  var name = path.relative(ROOT, file).split(path.sep).join('/');

  test('ES2017 only (' + kind + '): ' + name, function () {
    var code = fs.readFileSync(file, 'utf8');
    var problems = scan(code, kind);
    if (problems.length) {
      assert.fail(problems.map(function (p) {
        return p.what + ' at line ' + p.line + ': ' + p.text;
      }).join('\n'));
    }
  });

  test('valid syntax (' + kind + '): ' + name, function () {
    var code = fs.readFileSync(file, 'utf8');
    if (kind === 'classic' || kind === 'es5') {
      // Compiles without running it.
      assert.doesNotThrow(function () { new vm.Script(code, { filename: name }); });
    } else {
      var r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
    }
  });
});
