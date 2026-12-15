/* The MKV header reader and same-size editor (src/mkv/tracks.js). Synthetic headers are built
 * with a tiny EBML writer below; the real one is the first 256 KB of A Galaxy Next Door
 * (fileId 289359), saved locally as fixtures/stream-289359-head.bin. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { FIXTURES, needs } from './helpers.js';
import { readTracks, audioTracks, patchAudio } from '../src/mkv/tracks.js';

/* EBML element: id bytes, then the size as a vint of the smallest width, then the payload. */
function size(n) {
  if (n < 0x7f) return [0x80 | n];
  if (n < 0x3fff) return [0x40 | (n >> 8), n & 0xff];
  throw new Error('test builder: too big');
}
function el(id, payload) {
  return id.concat(size(payload.length), payload);
}
function str(s) {
  return Array.from(s).map(function (c) { return c.charCodeAt(0); });
}
function cat() {
  return [].concat.apply([], arguments);
}

var EBML = el([0x1a, 0x45, 0xdf, 0xa3], el([0x42, 0x82], str('matroska')));
var SEGMENT_UNKNOWN = [0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
var INFO = el([0x15, 0x49, 0xa9, 0x66], el([0x2a, 0xd7, 0xb1], [0x0f, 0x42, 0x40]));

function entry(number, type, codec, lang, flagDefault) {
  var kids = cat(el([0xd7], [number]), el([0x83], [type]), el([0x86], str(codec)));
  if (lang) kids = kids.concat(el([0x22, 0xb5, 0x9c], str(lang)));
  if (flagDefault !== undefined) kids = kids.concat(el([0x88], [flagDefault]));
  if (type === 2) kids = kids.concat(el([0xe1], el([0x9f], [2]))); // Audio master: Channels 2
  return el([0xae], kids);
}

var TRACKS = el([0x16, 0x54, 0xae, 0x6b], cat(
  entry(1, 1, 'V_MPEG4/ISO/AVC', 'und', 1),
  entry(2, 2, 'A_AAC', 'en'),           // no FlagDefault: default by the rules
  entry(3, 2, 'A_AAC', 'jpn', 0)
));
var VOID = el([0xec], new Array(100).fill(0));
var CLUSTER = el([0x1f, 0x43, 0xb6, 0x75], cat(el([0xe7], [0]), new Array(40).fill(0x55)));

function header(withVoid) {
  return Uint8Array.from(cat(EBML, SEGMENT_UNKNOWN, INFO, TRACKS, withVoid ? VOID : [], CLUSTER));
}

function same(a, b, from, to) {
  return Buffer.from(a.subarray(from, to)).equals(Buffer.from(b.subarray(from, to)));
}

test('readTracks finds entries, languages and the Void', function () {
  var info = readTracks(header(true));
  assert.ok(info);
  assert.deepEqual(info.entries.map(function (e) { return e.number; }), [1, 2, 3]);
  var audio = info.entries.filter(function (e) { return e.type === 2; });
  assert.deepEqual(audio.map(function (e) { return e.language; }), ['en', 'jpn']);
  assert.deepEqual(audio.map(function (e) { return e.flagDefault; }), [null, 0]);
  assert.equal(audio[0].codec, 'A_AAC');
  assert.ok(info.voidAfter);
  assert.equal(info.voidAfter.start, info.end);
});

test('patchAudio first puts the chosen audio entry first', function () {
  var input = header(true);
  var before = readTracks(input);
  var out = patchAudio(input, 3, 'first');
  assert.equal(out.length, input.length);
  assert.deepEqual(audioTracks(readTracks(out)).map(function (t) { return t.number; }), [3, 2]);
  assert.ok(same(input, out, before.voidAfter.start, input.length), 'Void and everything after unchanged');
  assert.ok(same(input, out, 0, before.start), 'everything before Tracks unchanged');
});

test('patchAudio default flips flags using Void bytes', function () {
  var input = header(true);
  var before = readTracks(input);
  var out = patchAudio(input, 3, 'default');
  assert.equal(out.length, input.length);
  var after = readTracks(out);
  assert.deepEqual(after.entries.map(function (e) { return e.number; }), [1, 2, 3]);
  var audio = audioTracks(after);
  assert.deepEqual(audio.map(function (t) { return [t.language, t.isDefault]; }), [['en', false], ['jpn', true]]);
  var oldVoid = before.voidAfter.end - before.voidAfter.start;
  assert.equal(after.voidAfter.end - after.voidAfter.start, oldVoid - 3);
  assert.equal(after.voidAfter.end, before.voidAfter.end);
  assert.ok(same(input, out, before.voidAfter.end, input.length), 'bytes after the old Void end unchanged');
});

test('patchAudio both', function () {
  var out = patchAudio(header(true), 3, 'both');
  var audio = audioTracks(readTracks(out));
  assert.deepEqual(audio.map(function (t) { return t.number; }), [3, 2]);
  assert.deepEqual(audio.filter(function (t) { return t.isDefault; }).map(function (t) { return t.language; }), ['jpn']);
});

test('patchAudio refuses when no Void follows Tracks', function () {
  assert.throws(function () { patchAudio(header(false), 3, 'default'); }, /no room/);
});

test('patchAudio refuses an unknown track number', function () {
  assert.throws(function () { patchAudio(header(true), 9, 'first'); }, /no audio track 9/);
});

test('patchAudio refuses an unknown mode', function () {
  assert.throws(function () { patchAudio(header(true), 3, 'evil'); }, /mode/);
});

test('readTracks returns null when Tracks is cut off', function () {
  var full = header(true);
  var info = readTracks(full);
  var cut = full.subarray(0, info.start + 20);
  assert.equal(readTracks(cut), null);
  assert.throws(function () { patchAudio(cut, 3, 'first'); }, /Tracks/);
});

test('readTracks returns null for something that is not an MKV', function () {
  assert.equal(readTracks(Uint8Array.from(str('<html>not a video</html>'))), null);
});

var REAL = 'stream-289359-head.bin';
test('the real file: A Galaxy Next Door, every mode keeps the size and the rest of the file', needs(REAL), function () {
  var input = new Uint8Array(fs.readFileSync(path.join(FIXTURES, REAL)));
  var info = readTracks(input);
  assert.deepEqual(audioTracks(info).map(function (t) {
    return { number: t.number, language: t.language, isDefault: t.isDefault };
  }), [
    { number: 2, language: 'en', isDefault: true },
    { number: 3, language: 'ja', isDefault: false } // LanguageBCP47 'ja' wins over Language 'jpn'
  ]);
  ['first', 'default', 'both'].forEach(function (mode) {
    var out = patchAudio(input, 3, mode);
    assert.equal(out.length, input.length, mode);
    assert.ok(same(input, out, info.voidAfter.end, input.length), mode + ': rest of the file unchanged');
    var audio = audioTracks(readTracks(out));
    if (mode !== 'default') assert.equal(audio[0].number, 3, mode);
    if (mode !== 'first') {
      assert.deepEqual(audio.filter(function (t) { return t.isDefault; }).map(function (t) { return t.number; }), [3], mode);
    }
  });
});
