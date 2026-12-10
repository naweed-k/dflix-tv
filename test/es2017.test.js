/* Guards the rules in CLAUDE.md for everything under src/: it runs on Chromium 76, so only
 * ES2017 features, and the app must never call dflix's broken audio endpoint. A plain text
 * scan, so it can flag a false alarm inside a comment or string; reword it if so. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

var SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

var FORBIDDEN = [
  [/\?\.(?!\d)/, 'optional chaining ?.'],
  [/\?\?/, 'nullish coalescing ??'],
  [/catch\s*\{/, 'catch without (e)'],
  [/\.(flat|flatMap|matchAll|replaceAll|at)\(/, 'a method newer than ES2017'],
  [/Object\.fromEntries|globalThis|randomUUID|structuredClone/, 'an API newer than Chromium 76'],
  [/^\s*(static\s+)?#[A-Za-z_$]/m, 'a private class field'],
  [/\/api\/audio/, 'dflix\'s broken audio endpoint']
];

function jsFiles(dir) {
  var out = [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (d) {
    var p = path.join(dir, d.name);
    if (d.isDirectory()) out = out.concat(jsFiles(p));
    else if (d.name.endsWith('.js')) out.push(p);
  });
  return out;
}

jsFiles(SRC).forEach(function (file) {
  test('ES2017 only: ' + path.relative(SRC, file), function () {
    var code = fs.readFileSync(file, 'utf8');
    FORBIDDEN.forEach(function (rule) {
      var m = rule[0].exec(code);
      if (m) {
        var line = code.slice(0, m.index).split('\n').length;
        assert.fail(rule[1] + ' at line ' + line + ': ' + code.split('\n')[line - 1].trim());
      }
    });
  });
});
