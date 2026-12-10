import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseWatchPage, parseTitlePage, parseRails, readFlightRows, groupBySeason, fileIdFromHref,
  DflixParseError
} from '../src/dflix/pageParser.js';
import { fixture, needs } from './helpers.js';

// --- Watch pages (saved 2026-12-11) ----------------------------------------------------

test('watch page, first episode of a show', needs('watch-14349-breaking-bad.html'), function () {
  var w = parseWatchPage(fixture('watch-14349-breaking-bad.html'));
  assert.equal(w.titleId, 14349);
  assert.equal(w.titleName, 'Breaking Bad');
  assert.equal(w.fileId, 134871);
  assert.equal(w.fileExt, 'mkv');
  assert.equal(w.poster, '/api/image/backdrop/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg');
  assert.equal(w.resumeAt, null);
  assert.deepEqual(w.subtitles, [{ id: 68134, src: '/api/subtitles/68134', lang: 'en', label: 'English' }]);
  assert.equal(w.nextEpisode.fileId, 134872);
  assert.equal(w.nextEpisode.titleId, 14349);
  assert.equal(w.nextEpisode.heading, "S01E02 · Cat's in the Bag...");
  assert.equal(w.episodes.length, 62);
  assert.deepEqual(
    [w.episodes[0].id, w.episodes[0].season, w.episodes[0].episode, w.episodes[0].episodeTitle],
    [134871, 1, 1, 'Pilot']);
});

test('watch page, season finale points to next season', needs('watch-14349-e134877-season-finale.html'), function () {
  var w = parseWatchPage(fixture('watch-14349-e134877-season-finale.html'));
  assert.equal(w.fileId, 134877);
  assert.equal(w.nextEpisode.fileId, 134878);
  assert.match(w.nextEpisode.heading, /^S02E01/);
});

test('watch page, last episode has no next episode', needs('watch-14349-e134932-last.html'), function () {
  var w = parseWatchPage(fixture('watch-14349-e134932-last.html'));
  assert.equal(w.fileId, 134932);
  assert.equal(w.nextEpisode, null);
  assert.equal(w.episodes.length, 62);
});

test('watch page, movie', needs('watch-2198-interstellar.html'), function () {
  var w = parseWatchPage(fixture('watch-2198-interstellar.html'));
  assert.equal(w.titleId, 2198);
  assert.equal(w.fileId, 2202);
  assert.equal(w.fileExt, 'mp4');
  assert.equal(w.nextEpisode, null);
  assert.deepEqual(w.subtitles, []);
  assert.deepEqual(w.episodes, []);
});

test('watch page, the two-audio-track anime', needs('watch-30825-galaxy.html'), function () {
  var w = parseWatchPage(fixture('watch-30825-galaxy.html'));
  assert.equal(w.fileId, 289359);
  assert.equal(w.episodes.length, 12);
  assert.equal(w.nextEpisode.fileId, 289360);
});

test('watch page rails', needs('watch-2198-interstellar.html'), function () {
  var labels = parseRails(fixture('watch-2198-interstellar.html')).map(function (r) { return r.label; });
  assert.ok(labels.indexOf('Recommended') >= 0);
  assert.ok(labels.indexOf('More like this') >= 0);
});

// --- Title pages -------------------------------------------------------------------------

test('title page, show', needs('title-14349-breaking-bad.html'), function () {
  var t = parseTitlePage(fixture('title-14349-breaking-bad.html'));
  assert.equal(t.id, 14349);
  assert.equal(t.kind, 'tv');
  assert.equal(t.title, 'Breaking Bad');
  assert.equal(t.year, 2008);
  assert.deepEqual(t.genres, ['Drama', 'Crime']);
  assert.match(t.overview, /chemistry teacher/);
  assert.equal(t.files.length, 62);
  assert.deepEqual(
    t.seasons.map(function (s) { return [s.season, s.episodes.length]; }),
    [[1, 7], [2, 13], [3, 13], [4, 13], [5, 16]]);
  assert.equal(t.seasons[4].episodes[15].id, 134932);
});

test('title page, movie', needs('title-2198-interstellar.html'), function () {
  var t = parseTitlePage(fixture('title-2198-interstellar.html'));
  assert.equal(t.kind, 'movie');
  assert.equal(t.runtime, 169);
  assert.equal(t.files.length, 1);
  assert.equal(t.files[0].id, 2202);
  assert.equal(t.files[0].season, null);
  assert.deepEqual(t.seasons, []);
});

test('a watch page is not mistaken for a title page', needs('watch-2198-interstellar.html'), function () {
  assert.throws(function () { parseTitlePage(fixture('watch-2198-interstellar.html')); }, DflixParseError);
});

// --- Home page -------------------------------------------------------------------------------

test('home page rows', needs('home.html'), function () {
  var rails = parseRails(fixture('home.html'));
  var byLabel = {};
  rails.forEach(function (r) { byLabel[r.label] = r; });
  assert.equal(rails[0].label, 'Recently Added');
  assert.equal(byLabel['Trending Now'].titles.length, 20);
  assert.ok(byLabel['Shows in Hindi']);
  var t = byLabel['Trending Now'].titles[0];
  assert.equal(typeof t.id, 'number');
  assert.ok(Array.isArray(t.genres));
});

// --- Without fixtures: the parser finds data by shape, wherever it sits ---------------------

function page(rows) {
  // Builds a minimal page the way Next.js does: rows joined by newlines, split across pushes.
  var text = rows.join('\n') + '\n';
  var half = Math.floor(text.length / 2);
  return '<script>self.__next_f.push([0])</script>' +
    '<script>self.__next_f.push([1,' + JSON.stringify(text.slice(0, half)) + '])</script>' +
    '<script>self.__next_f.push([1,' + JSON.stringify(text.slice(half)) + '])</script>';
}

test('finds the player props in a rearranged layout', function () {
  var player = { titleId: 5, titleName: 'X', fileId: 9, fileExt: 'mp4', poster: null, transcodeMode: 'audio',
    nextEpisode: { href: '/watch/5?e=10', heading: 'S01E02 · Two', subheading: 'X', thumb: null },
    subtitles: [], resumeAt: 312 };
  var eps = [
    { id: 10, titleId: 5, season: 1, episode: 2, episodeTitle: 'Two' },
    { id: 9, titleId: 5, season: 1, episode: 1, episodeTitle: 'One </script> & "quotes"' }
  ];
  var html = page([
    '1:"$Sreact.fragment"',
    '2:I[123,["a"],"Thing"]',
    ':HL["/x.css","style"]',
    'a:["$","main",null,{"deep":{"deeper":[' + JSON.stringify({ props: player }) + ']}}]',
    'b:' + JSON.stringify({ list: { items: eps } })
  ]);
  var w = parseWatchPage(html);
  assert.equal(w.fileId, 9);
  assert.equal(w.resumeAt, 312);
  assert.equal(w.nextEpisode.fileId, 10);
  assert.equal(w.episodes.length, 2);
  assert.equal(w.episodes[1].episodeTitle, 'One </script> & "quotes"');
});

test('episodes of another title are not taken', function () {
  var html = page([
    '1:' + JSON.stringify({ titleId: 5, fileId: 9, transcodeMode: 'audio' }),
    '2:' + JSON.stringify([{ id: 77, titleId: 6, season: 1, episode: 1 }])
  ]);
  assert.deepEqual(parseWatchPage(html).episodes, []);
});

test('a page without player data throws a clear error', function () {
  assert.throws(function () { parseWatchPage('<html><body>Maintenance</body></html>'); },
    /watch page: player data not found/);
});

test('rows that are not JSON are skipped', function () {
  var rows = readFlightRows(page(['1:I[1,["x"],"Y"]', '2:{"ok":true}', 'zz:{"bad"}', '3:{broken']));
  assert.deepEqual(rows, [{ id: '2', value: { ok: true } }]);
});

test('groupBySeason sorts seasons and episodes', function () {
  var seasons = groupBySeason([
    { id: 3, season: 2, episode: 1 }, { id: 2, season: 1, episode: 2 },
    { id: 1, season: 1, episode: 1 }, { id: 9, season: null, episode: null }
  ]);
  assert.deepEqual(seasons.map(function (s) {
    return [s.season, s.episodes.map(function (e) { return e.id; })];
  }), [[1, [1, 2]], [2, [3]]]);
});

test('fileIdFromHref', function () {
  assert.equal(fileIdFromHref('/watch/14349?e=134872'), 134872);
  assert.equal(fileIdFromHref('/watch/14349'), null);
});
