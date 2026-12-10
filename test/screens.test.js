/* The screens' pure helpers: what they show and how they read dflix's data. The screens
 * themselves are checked in desktop Chrome and on the TV (no DOM in Node). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { editQuery, KEYS } from '../src/screens/search.js';
import { continueItems } from '../src/screens/home.js';
import { titleMeta, defaultFile, episodeCode } from '../src/screens/title.js';
import { runtimeText } from '../src/ui/cards.js';
import { keyAction } from '../src/ui/keys.js';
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
