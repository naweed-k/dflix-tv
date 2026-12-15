/* npm run check: every deterministic check, grouped by phase, with one PASS/FAIL line each.
 * Unlike `npm test`, a skipped test counts as a failure here: tests skip when a fixture in
 * fixtures/ is missing, and on this PC every fixture should be present.
 * Known gaps are `todo` tests: listed, but they don't fail the run.
 * Not covered: the real dflix (npm run live-check), the PC test server against real dflix
 * (npm run serve:tv), and anything that needs the TV.
 * When a phase adds tests, add its group below. */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

var ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

var GROUPS = [
  { name: 'Repo rules (public repo, TizenBrew manifest)', files: ['test/repo.test.js'] },
  { name: 'Runs on the TV (ES2017, classic scripts)', files: ['test/jsScan.test.js', 'test/es2017.test.js'] },
  { name: 'Phase 0: platform (pinned loader)', files: ['test/loader.test.js'] },
  { name: 'Phase 1: data layer (client, page parser)', files: ['test/client.test.js', 'test/pageParser.test.js'] },
  { name: 'Phase 2: navigation (bundle, focus, screens)', files: ['test/build.test.js', 'test/focus.test.js', 'test/screens.test.js'] },
  { name: 'Phase 2b: TV checks (MKV header, PC test server, helper, recorders)',
    files: ['test/mkvTracks.test.js', 'test/tvtest.test.js', 'test/helper.test.js', 'test/checks.test.js'] }
];

// Test files not in a group still run, under "Other", so nothing is silently left out.
var grouped = [].concat.apply([], GROUPS.map(function (g) { return g.files; }));
var others = fs.readdirSync(path.join(ROOT, 'test'))
  .filter(function (f) { return /\.test\.js$/.test(f); })
  .map(function (f) { return 'test/' + f; })
  .filter(function (f) { return grouped.indexOf(f) < 0; });
if (others.length) GROUPS.push({ name: 'Other (add these to a group in scripts/check.js)', files: others });

function count(tap, label) {
  var m = new RegExp('^# ' + label + ' (\\d+)$', 'm').exec(tap);
  return m ? Number(m[1]) : 0;
}

var bad = 0;
var todos = [];
console.log('DFLIX TV checks\n');

GROUPS.forEach(function (g) {
  var missing = g.files.filter(function (f) { return !fs.existsSync(path.join(ROOT, f)); });
  var files = g.files.filter(function (f) { return missing.indexOf(f) < 0; });
  var r = spawnSync(process.execPath, ['--test', '--test-reporter=tap'].concat(files),
    { cwd: ROOT, encoding: 'utf8' });
  var tap = r.stdout || '';
  var problems = missing.map(function (f) { return 'missing test file ' + f; });

  tap.split('\n').forEach(function (line) {
    var m = /^\s*(not ok|ok) \d+ - (.*)$/.exec(line);
    if (!m) return;
    var t = /^(.*) # TODO ?(.*)$/.exec(m[2]);
    if (t) { todos.push(t[1] + (t[2] ? ' (' + t[2] + ')' : '')); return; }
    var s = /^(.*) # SKIP ?(.*)$/.exec(m[2]);
    if (s) { problems.push('skipped: ' + s[1] + (s[2] ? ' (' + s[2] + ')' : '')); return; }
    if (m[1] === 'not ok') problems.push('failed: ' + m[2]);
  });
  if (r.status !== 0 && !problems.length) {
    problems.push('the test run itself failed (exit ' + r.status + ')\n' + (r.stderr || '').trim());
  }

  var pass = count(tap, 'pass');
  var summary = pass + ' passed' +
    (count(tap, 'fail') ? ', ' + count(tap, 'fail') + ' failed' : '') +
    (count(tap, 'skipped') ? ', ' + count(tap, 'skipped') + ' skipped' : '') +
    (count(tap, 'todo') ? ', ' + count(tap, 'todo') + ' todo' : '');
  var ok = !problems.length && pass > 0;
  if (!ok) bad++;
  console.log((ok ? '  PASS  ' : '  FAIL  ') + g.name + ': ' + summary);
  problems.forEach(function (p) { console.log('          - ' + p); });
});

if (todos.length) {
  console.log('\nKnown gaps (todo, not failing):');
  todos.forEach(function (t) { console.log('  - ' + t); });
}
console.log(bad ? '\n' + bad + ' group(s) failed.' : '\nAll deterministic checks passed.');
console.log('Not covered here: the real dflix (npm run live-check) and checks on the TV.');
process.exitCode = bad ? 1 : 0;
