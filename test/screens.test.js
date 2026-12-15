/* The screens' pure helpers: what they show and how they read dflix's data. The screens
 * themselves are checked in desktop Chrome and on the TV (no DOM in Node). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { editQuery, KEYS } from '../src/screens/search.js';
import { continueItems } from '../src/screens/home.js';
import { titleMeta, defaultFile, episodeCode, orderSeasons, seasonLabel } from '../src/screens/title.js';
import { runtimeText } from '../src/ui/cards.js';
import { keyAction } from '../src/ui/keys.js';
import { checkRows } from '../src/screens/checks.js';
import { parseTitlePage } from '../src/dflix/pageParser.js';
import { fixture, needs } from './helpers.js';

test('search keyboard edits the query', function () {
  assert.equal(editQuery('', 'b'), 'b');
  assert.equal(editQuery('br', 'E'), 'bre');
  assert.equal(editQuery('', 'space'), '', 'no leading space');
  assert.equal(editQuery('a ', 'space'), 'a ', 'no double space');
  assert.equal(editQuery('ab', 'delete'), 'a');
  assert.equal(editQuery('', 'delete'), '');
  assert.equal(editQuery('abc', 'clear'), '');
  assert.equal(editQuery('x'.repeat(40), 'a').length, 40, 'capped at 40');
  assert.equal(KEYS.length, 39);
});

test('continue watching keeps entries with a title id', function () {
  var items = continueItems([
    { title: { id: 5, title: 'A' }, file: { id: 9 }, percent: 42 },
    { title: null, file: { id: 1 } },
    { title: { id: 6, title: 'B' } }
  ]);
  assert.deepEqual(items, [
    { title: { id: 5, title: 'A' }, fileId: 9, percent: 42 },
    { title: { id: 6, title: 'B' }, fileId: null, percent: null }
  ]);
  assert.deepEqual(continueItems(undefined), []);
});

test('title meta line, show', needs('title-14349-breaking-bad.html'), function () {
  var t = parseTitlePage(fixture('title-14349-breaking-bad.html'));
  assert.deepEqual(titleMeta(t), ['2008', '★ 8.9', 'TV-MA', '5 seasons', 'Drama, Crime']);
  var f = defaultFile(t);
  assert.equal(f.id, 134871);
  assert.equal(episodeCode(f), 'S1 E1');
});

test('title meta line, movie', needs('title-2198-interstellar.html'), function () {
  var t = parseTitlePage(fixture('title-2198-interstellar.html'));
  var meta = titleMeta(t);
  assert.equal(meta[0], '2014');
  assert.ok(meta.indexOf('2h 49m') >= 0);
  assert.equal(defaultFile(t).id, 2202);
  assert.equal(episodeCode(defaultFile(t)), '');
});

/* Like Bleach and One Piece on dflix (2026-12-15): specials are season 0, and dflix's
 * numbering of them doesn't start at 1. */
function ep(season, episode) { return { id: season * 100 + episode, season: season, episode: episode }; }
var withSpecials = {
  kind: 'tv',
  seasons: [
    { season: 0, episodes: [ep(0, 8), ep(0, 9)] },
    { season: 1, episodes: [ep(1, 1), ep(1, 2)] },
    { season: 2, episodes: [ep(2, 1)] }
  ]
};
withSpecials.files = [].concat.apply([], withSpecials.seasons.map(function (s) { return s.episodes; }));

test('specials (season 0) come last and Play starts at S1 E1', function () {
  assert.deepEqual(orderSeasons(withSpecials.seasons).map(function (s) { return s.season; }), [1, 2, 0]);
  assert.equal(episodeCode(defaultFile(withSpecials)), 'S1 E1');
  assert.equal(seasonLabel(0), 'Specials');
  assert.equal(seasonLabel(3), 'Season 3');
  assert.deepEqual(titleMeta(withSpecials), ['2 seasons'], 'specials are not counted as a season');
});

test('a show with only specials plays its first special', function () {
  var t = { kind: 'tv', seasons: [withSpecials.seasons[0]], files: withSpecials.seasons[0].episodes };
  assert.equal(episodeCode(defaultFile(t)), 'S0 E8');
  assert.deepEqual(titleMeta(t), []);
});

test('a title without files has nothing to play', function () {
  assert.equal(defaultFile({ files: [], seasons: [] }), null);
  assert.deepEqual(titleMeta({ title: 'X' }), []);
});

test('runtime text', function () {
  assert.equal(runtimeText(169), '2h 49m');
  assert.equal(runtimeText(120), '2h');
  assert.equal(runtimeText(45), '45m');
  assert.equal(runtimeText(null), '');
});

test('remote keys seen on this TV map to actions', function () {
  assert.equal(keyAction(37), 'left');
  assert.equal(keyAction(13), 'ok');
  assert.equal(keyAction(10009), 'back');
  assert.equal(keyAction(10252), 'playpause');
  assert.equal(keyAction(65), null);
});

var CHECK_NAMES = ['Build', 'Key speed', 'Home load', 'Saved data', 'Last run ended with', 'Helper',
  'Helper probe', 'Audio test', 'Screensaver'];

test('checkRows shows each check', function () {
  var rows = checkRows({
    version: 'phase2-checks',
    build: 'abc1234',
    launch: { count: 2, firstMs: Date.UTC(2026, 11, 15, 10, 0), kept: true },
    moves: { count: 3, avg: 30, worst: 50, heldCount: 1, heldAvg: 50 },
    home: { ms: 2400, pageMs: 5100, detail: { rows: 24, cards: 480 } },
    previousRun: ['21:00:01 home: 24 rows', '21:00:09 Back on Home: handed to the TV'],
    helper: { status: { node: 'v4.4.3', helper: 'abcdef0123456789abcdef0123456789abcdef01', loadError: null } },
    probe: { result: {
      default: { ok: false, status: null, bytes: 0, ms: 120, error: 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY' },
      bundled: { ok: true, status: 206, bytes: 65536, ms: 340, error: null }
    } },
    audio: { original: 'tracks: en (on), ja · audio 1.2 MB · 0:20', both: 'error: MediaError 4' },
    screensaver: 'ran 20:05'
  });
  assert.deepEqual(rows.map(function (r) { return r.name; }), CHECK_NAMES);
  function value(name) { return rows.filter(function (r) { return r.name === name; })[0].value; }
  assert.match(value('Build'), /phase2-checks.*abc1234/);
  assert.match(value('Key speed'), /30 ms.*50 ms.*3 moves/);
  assert.match(value('Home load'), /2\.4 s.*24 rows.*480 cards/);
  assert.match(value('Home load'), /5\.1 s since the page started/);
  assert.match(value('Saved data'), /launch 2/);
  assert.match(value('Saved data'), /kept/);
  assert.match(value('Last run ended with'), /Back on Home: handed to the TV/);
  assert.match(value('Helper'), /v4\.4\.3.*abcdef0/);
  assert.match(value('Helper probe'), /UNABLE_TO_GET_ISSUER_CERT_LOCALLY/);
  assert.match(value('Helper probe'), /206.*65536/);
  assert.match(value('Audio test'), /Original: tracks: en \(on\), ja/);
  assert.match(value('Audio test'), /Japanese first \+ default: error: MediaError 4/);
  assert.match(value('Screensaver'), /20:05/);
});

test('checkRows says what is missing', function () {
  var rows = checkRows({});
  assert.deepEqual(rows.map(function (r) { return r.name; }), CHECK_NAMES);
  rows.forEach(function (r) {
    assert.equal(typeof r.value, 'string', r.name);
    assert.ok(r.value.length > 0, r.name);
    assert.ok(!/undefined|null|NaN/.test(r.value), r.name + ': ' + r.value);
  });
  function value(name) { return rows.filter(function (r) { return r.name === name; })[0].value; }
  assert.match(value('Key speed'), /not measured yet/);
  assert.match(value('Home load'), /not measured yet/);
  assert.match(value('Helper'), /not reachable/);
  assert.match(value('Helper probe'), /not measured yet/);
});

test('checkRows: a first launch and an unreachable helper', function () {
  var rows = checkRows({
    launch: { count: 1, firstMs: 0, kept: false },
    helper: { error: 'helper not reachable (Failed to fetch)' },
    probe: { running: true }
  });
  function value(name) { return rows.filter(function (r) { return r.name === name; })[0].value; }
  assert.match(value('Saved data'), /launch 1/);
  assert.ok(!/kept since/.test(value('Saved data')));
  assert.match(value('Helper'), /not reachable \(Failed to fetch\)/);
  assert.match(value('Helper probe'), /probing/);
});
