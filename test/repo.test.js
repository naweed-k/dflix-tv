/* Repo rules from CLAUDE.md. The repo is public and TizenBrew loads it straight from GitHub
 * through jsDelivr, so: a valid mods manifest, the shipped files not gitignored, no git tags,
 * planning docs and fixtures never committed, and no secrets or hard-coded ntfy topic. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

var ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
var pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function git(args) {
  var r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  if (r.error) throw r.error;
  return r;
}
function lines(text) {
  return text.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
}
function isIgnored(p) {
  return git(['check-ignore', '-q', '--no-index', p]).status === 0;
}

// Key names TizenBrew passes to tizen.tvinputdevice.registerKey (Tizen TV key list).
var TV_KEYS = ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop', 'MediaFastForward',
  'MediaRewind', 'MediaTrackNext', 'MediaTrackPrevious', 'MediaRecord', 'ColorF0Red', 'ColorF1Green',
  'ColorF2Yellow', 'ColorF3Blue', 'Info', 'Caption', 'ChannelUp', 'ChannelDown', 'ChannelList',
  'PreviousChannel', 'VolumeUp', 'VolumeDown', 'VolumeMute', 'Exit', 'Menu', 'Tools', 'Source',
  'Guide', 'E-Manual', 'Search', 'Extra', 'PictureSize', '3D', 'Teletext', 'MTS', 'Minus',
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

// --- TizenBrew manifest ------------------------------------------------------------------

test('package.json is a TizenBrew mods module', function () {
  assert.equal(pkg.packageType, 'mods');
  assert.equal(typeof pkg.appName, 'string');
  assert.ok(pkg.appName.length > 0, 'appName is empty');
  assert.equal(pkg.main, 'loader.js', 'main must stay the pinned loader');
  assert.equal(typeof pkg.appEntry, 'string', 'the loader needs appEntry');
});

test('websiteURL is on https://dflix.live', function () {
  assert.match(pkg.websiteURL, /^https:\/\/dflix\.live\//);
});

test('websiteURL is /robots.txt, so dflix\'s own app does not run underneath', function () {
  assert.equal(pkg.websiteURL, 'https://dflix.live/robots.txt');
});

test('keys are Tizen TV key names', function () {
  assert.ok(Array.isArray(pkg.keys));
  pkg.keys.forEach(function (k) {
    assert.ok(TV_KEYS.indexOf(k) >= 0, 'unknown key name: ' + k);
  });
});

test('main and appEntry exist and are not gitignored (jsDelivr serves only committed files)', function () {
  [pkg.main, pkg.appEntry].forEach(function (f) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), f + ' does not exist');
    assert.ok(!isIgnored(f), f + ' is gitignored, so TizenBrew could never load it');
  });
});

test('package.json serviceFile and helperEntry exist and are not gitignored', function () {
  assert.equal(pkg.serviceFile, 'service.js', 'serviceFile is the pinned helper stub');
  assert.equal(typeof pkg.helperEntry, 'string', 'the stub needs helperEntry');
  [pkg.serviceFile, pkg.helperEntry].forEach(function (f) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), f + ' does not exist');
    assert.ok(!isIgnored(f), f + ' is gitignored, so the TV could never load it');
  });
});

test('no git tags (jsDelivr may serve a tag instead of main)', function () {
  assert.deepEqual(lines(git(['tag', '--list']).stdout), []);
});

// --- Public repo: what must never be committed --------------------------------------------

// Files that would be committed: tracked ones plus new ones not ignored.
var committable = lines(git(['ls-files']).stdout)
  .concat(lines(git(['ls-files', '--others', '--exclude-standard']).stdout))
  .filter(function (f) { return fs.existsSync(path.join(ROOT, f)); });

test('planning docs, fixtures and node_modules are gitignored', function () {
  ['CLAUDE.md', 'DFLIX TV app plan.md', 'notes-plan.md', 'docs/planning/x.md',
    'fixtures/home.html', 'node_modules/x/index.js'].forEach(function (p) {
    assert.ok(isIgnored(p), p + ' is not gitignored');
  });
});

test('nothing private is committed or about to be', function () {
  var bad = committable.filter(function (f) {
    return /^(CLAUDE\.md|fixtures\/|docs\/planning\/|node_modules\/)|plan[^/]*\.md$|(^|\/)\.env/i.test(f);
  });
  assert.deepEqual(bad, []);
});

var SECRETS = [
  [/sk-ant-[A-Za-z0-9_-]{10,}/, 'an Anthropic API key'],
  [/\bsk-[A-Za-z0-9]{20,}/, 'an OpenAI-style API key'],
  [/AIza[0-9A-Za-z_-]{35}/, 'a Google API key'],
  [/\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,})/, 'a GitHub token'],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/, 'a Slack token'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
  // The topic must be made at runtime: 'https://ntfy.sh/' + topic is fine, a literal is not.
  [/ntfy\.sh\/[A-Za-z0-9_-]{4,}/, 'a hard-coded ntfy topic']
];

test('the secret patterns catch samples (built in pieces so this file stays clean)', function () {
  var x = 'aB3dE5gH7jK9mN1pQ3sT5vW7yZ9bC1dE3fG5';
  var samples = ['sk-' + 'ant-api03-' + x, 'sk-' + x, 'AI' + 'za' + x.slice(0, 35), 'gh' + 'p_' + x,
    'xo' + 'xb-' + x, '-----BEGIN ' + 'RSA PRIVATE KEY-----', 'https://' + 'ntfy.sh/' + 'dflix-tv-a8f3k2'];
  samples.forEach(function (s, i) {
    assert.ok(SECRETS[i][0].test(s), SECRETS[i][1] + ' not caught');
  });
  assert.ok(!SECRETS[6][0].test('new EventSource(\'https://ntfy.sh/\' + topic + \'/sse\')'),
    'a topic made at runtime must not be flagged');
});

test('no secrets or hard-coded ntfy topic in committable files', function () {
  var found = [];
  committable.forEach(function (f) {
    if (f === 'package-lock.json' || !/\.(js|mjs|cjs|json|md|html|css|txt|yml|yaml)$/.test(f)) return;
    var text = fs.readFileSync(path.join(ROOT, f), 'utf8');
    SECRETS.forEach(function (s) {
      var m = s[0].exec(text);
      if (m) found.push(f + ' line ' + text.slice(0, m.index).split('\n').length + ': ' + s[1]);
    });
  });
  assert.deepEqual(found, []);
});
