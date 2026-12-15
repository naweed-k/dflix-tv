/* The TV checks round's recorders: kept log, launch counter, move timing, marks, and the
 * helper client (src/ui/log.js, src/checks/recorders.js, src/platform/helper.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { log, keepLog, previousRun } from '../src/ui/log.js';
import { countLaunch, createMoveStats, createMarks } from '../src/checks/recorders.js';
import { commitFromScriptUrl, createHelperClient } from '../src/platform/helper.js';
import { fatalText } from '../src/ui/fatal.js';

function fakeStorage() {
  var data = {};
  return {
    getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem: function (k, v) { data[k] = String(v); },
    data: data
  };
}

var throwing = {
  getItem: function () { throw new Error('SecurityError'); },
  setItem: function () { throw new Error('QuotaExceededError'); }
};

test('countLaunch counts across runs', function () {
  var s = fakeStorage();
  var a = countLaunch(s, 1000);
  var b = countLaunch(s, 2000);
  var c = countLaunch(s, 3000);
  assert.deepEqual([a.count, b.count, c.count], [1, 2, 3]);
  assert.deepEqual([a.kept, b.kept, c.kept], [false, true, true]);
  assert.equal(c.firstMs, 1000);
});

test('countLaunch survives throwing or missing storage', function () {
  assert.deepEqual(countLaunch(throwing, 5), { count: 1, firstMs: 5, kept: false });
  assert.deepEqual(countLaunch(null, 6), { count: 1, firstMs: 6, kept: false });
});

test('countLaunch starts again from garbage', function () {
  var s = fakeStorage();
  s.setItem('dflixtv.launches', 'not json');
  assert.deepEqual(countLaunch(s, 7), { count: 1, firstMs: 7, kept: false });
});

test('keepLog keeps the last 50 lines for the next run', function () {
  var s = fakeStorage();
  assert.deepEqual(previousRun(s), [], 'nothing saved yet');
  keepLog(s);
  for (var i = 1; i <= 60; i++) log('line ' + i);
  var saved = previousRun(s);
  assert.equal(saved.length, 50);
  assert.match(saved[49], /line 60$/);
  assert.match(saved[0], /line 11$/);
});

test('keepLog and previousRun survive throwing or missing storage', function () {
  assert.deepEqual(previousRun(throwing), []);
  assert.deepEqual(previousRun(null), []);
  keepLog(throwing);
  assert.doesNotThrow(function () { log('still logging'); });
  keepLog(null);
  assert.doesNotThrow(function () { log('still logging'); });
});

test('createMoveStats', function () {
  var m = createMoveStats();
  assert.deepEqual(m.summary(), { count: 0, avg: null, worst: null, heldCount: 0, heldAvg: null });
  m.record(10, false);
  m.record(30, false);
  m.record(50, true);
  var s = m.summary();
  assert.equal(s.count, 3);
  assert.equal(s.worst, 50);
  assert.equal(s.heldCount, 1);
  assert.equal(s.avg, 30);
  assert.equal(s.heldAvg, 50);
});

test('createMarks times from its own start and from the page start', function () {
  var now = 100;
  var marks = createMarks(function () { return now; }, function () { return now + 3000; });
  assert.equal(marks.get('home'), null);
  now = 2500;
  marks.mark('home', { rows: 24 });
  // pageMs: since the page began loading, so it includes the loader fetching the app.
  assert.deepEqual(marks.get('home'), { ms: 2400, pageMs: 5500, detail: { rows: 24 } });
});

test('commitFromScriptUrl', function () {
  var sha = '0123456789abcdef0123456789abcdef01234567';
  assert.equal(commitFromScriptUrl('https://cdn.jsdelivr.net/gh/naweed-k/dflix-tv@' + sha + '/dist/app.js'), sha);
  assert.equal(commitFromScriptUrl('https://cdn.jsdelivr.net/gh/naweed-k/dflix-tv@main/dist/app.js'), null);
  assert.equal(commitFromScriptUrl('http://localhost:8765/app.js'), null);
  assert.equal(commitFromScriptUrl('dev'), null);
  assert.equal(commitFromScriptUrl(undefined), null);
  assert.equal(commitFromScriptUrl('https://cdn.jsdelivr.net/gh/someone-else/dflix-tv@' + sha + '/dist/app.js'), null);
});

function reply(status, body) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status: status,
    json: function () { return Promise.resolve(body); },
    text: function () { return Promise.resolve(typeof body === 'string' ? body : JSON.stringify(body)); }
  });
}

test('createHelperClient calls the helper on 127.0.0.1:8097', async function () {
  var asked = [];
  var client = createHelperClient(function (url) {
    asked.push(url);
    return reply(200, { stub: 1, helper: null });
  });
  assert.deepEqual(await client.status(), { stub: 1, helper: null });
  await client.load('abc');
  await client.probe();
  assert.deepEqual(asked, [
    'http://127.0.0.1:8097/status',
    'http://127.0.0.1:8097/load?sha=abc',
    'http://127.0.0.1:8097/probe'
  ]);
});

test('createHelperClient rejects with helper not reachable when fetch rejects', async function () {
  var client = createHelperClient(function () { return Promise.reject(new TypeError('Failed to fetch')); });
  await assert.rejects(client.status(), /helper not reachable/);
});

test('createHelperClient rejects with the answer when the helper says no', async function () {
  var client = createHelperClient(function () { return reply(400, 'sha must be a full 40-character commit'); });
  await assert.rejects(client.load('x'), /400.*sha must be/);
});

test('fatalText says what failed, where, and the last log lines', function () {
  var e = new Error('performance.now is not a function');
  e.stack = 'TypeError: performance.now is not a function\n' +
    '    at defaultClock (https://cdn.jsdelivr.net/gh/naweed-k/dflix-tv@abc/dist/app.js:1520:40)\n' +
    '    at start (https://cdn.jsdelivr.net/gh/naweed-k/dflix-tv@abc/dist/app.js:1990:5)';
  var lines = [];
  for (var i = 1; i <= 12; i++) lines.push('line ' + i);
  var text = fatalText(e, lines);
  assert.match(text, /could not start/);
  assert.match(text, /performance\.now is not a function/);
  assert.match(text, /app\.js:1520:40/);
  assert.match(text, /line 12/);
  assert.match(text, /line 5\b/);
  assert.ok(!/line 4\b/.test(text), 'only the last 8 log lines');
});

test('fatalText copes with things that are not Errors', function () {
  ['boom', null, undefined, { message: 'odd' }].forEach(function (e) {
    var text = fatalText(e, []);
    assert.match(text, /could not start/);
    assert.ok(!/undefined/.test(text), text);
  });
  assert.match(fatalText('boom', []), /boom/);
});
