/* The PC test server's edited copies (scripts/tvtest.js): path parsing, splitting a byte range
 * between the edited header and dflix, and one run of the real handler against a fake dflix. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Readable } from 'node:stream';
import { FIXTURES, needs } from './helpers.js';
import { parseTvTestPath, splitRange, createTvTestHandler, HEAD_BYTES } from '../scripts/tvtest.js';
import { readTracks, audioTracks, patchAudio } from '../src/mkv/tracks.js';

test('parseTvTestPath accepts the four modes and nothing else', function () {
  ['original', 'first', 'default', 'both'].forEach(function (mode) {
    assert.deepEqual(parseTvTestPath('/tvtest/audio/' + mode + '/289359'), { mode: mode, fileId: 289359 });
  });
  assert.equal(parseTvTestPath('/tvtest/audio/evil/1'), null);
  assert.equal(parseTvTestPath('/tvtest/audio/first/abc'), null);
  assert.equal(parseTvTestPath('/tvtest/audio/first/1/extra'), null);
  assert.equal(parseTvTestPath('/api/stream/1'), null);
});

test('splitRange: no Range header means the whole file', function () {
  assert.deepEqual(splitRange(undefined, 1000, 100), { start: 0, end: 999, fromHead: [0, 99], fromUpstream: [100, 999] });
});

test('splitRange: from the start', function () {
  var r = splitRange('bytes=0-', 1000, 100);
  assert.deepEqual(r.fromHead, [0, 99]);
  assert.deepEqual(r.fromUpstream, [100, 999]);
});

test('splitRange: a seek mid-file passes straight through', function () {
  var r = splitRange('bytes=500-599', 1000, 100);
  assert.equal(r.fromHead, null);
  assert.deepEqual(r.fromUpstream, [500, 599]);
});

test('splitRange: a range across the end of the header has no gap or overlap', function () {
  var r = splitRange('bytes=50-149', 1000, 100);
  assert.deepEqual(r.fromHead, [50, 99]);
  assert.deepEqual(r.fromUpstream, [100, 149]);
});

test('splitRange: a range inside the header needs nothing from upstream', function () {
  var r = splitRange('bytes=10-20', 1000, 100);
  assert.deepEqual(r.fromHead, [10, 20]);
  assert.equal(r.fromUpstream, null);
});

test('splitRange: the end is clamped, a suffix range works, and impossible ranges are null', function () {
  assert.deepEqual(splitRange('bytes=900-5000', 1000, 100).fromUpstream, [900, 999]);
  assert.deepEqual(splitRange('bytes=-10', 1000, 100).fromUpstream, [990, 999]);
  assert.equal(splitRange('bytes=2000-', 1000, 100), null);
  assert.equal(splitRange('bytes=50-10', 1000, 100), null);
  assert.equal(splitRange('bytes=0-1,5-9', 1000, 100), null);
  assert.equal(splitRange('items=0-1', 1000, 100), null);
});

/* A fake dflix serving `file` with byte ranges, as /api/stream/{id} does. */
function fakeUpstream(file, seen) {
  return function (fileId, start, end) {
    seen.push([fileId, start, end]);
    var last = Math.min(end, file.length - 1);
    return Promise.resolve({
      status: 206,
      headers: { 'content-range': 'bytes ' + start + '-' + last + '/' + file.length },
      stream: Readable.from([Buffer.from(file.subarray(start, last + 1))])
    });
  };
}

function serve(handler) {
  return new Promise(function (resolve) {
    var server = http.createServer(handler).listen(0, '127.0.0.1', function () {
      resolve(server);
    });
  });
}

function get(server, url, range) {
  return new Promise(function (resolve, reject) {
    var headers = range ? { Range: range } : {};
    http.get({ host: '127.0.0.1', port: server.address().port, path: url, headers: headers }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () {
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) });
      });
    }).on('error', reject);
  });
}

var REAL = 'stream-289359-head.bin';
test('the handler serves the edited header joined to the rest of the file', needs(REAL), async function () {
  var head = new Uint8Array(fs.readFileSync(path.join(FIXTURES, REAL)));
  assert.equal(head.length, HEAD_BYTES);
  var tail = new Uint8Array(5000).map(function (_, i) { return (i * 7) & 0xff; });
  var file = new Uint8Array(head.length + tail.length);
  file.set(head, 0);
  file.set(tail, head.length);
  var patched = patchAudio(head, 3, 'both');
  var seen = [];
  var server = await serve(createTvTestHandler(fakeUpstream(file, seen)));
  try {
    var whole = await get(server, '/tvtest/audio/both/289359?track=3', 'bytes=0-');
    assert.equal(whole.status, 206);
    assert.equal(whole.headers['content-range'], 'bytes 0-' + (file.length - 1) + '/' + file.length);
    assert.equal(whole.headers['content-type'], 'video/x-matroska');
    assert.equal(whole.headers['accept-ranges'], 'bytes');
    assert.equal(whole.body.length, file.length);
    assert.deepEqual(audioTracks(readTracks(new Uint8Array(whole.body))).map(function (t) { return t.number; }), [3, 2]);

    var across = await get(server, '/tvtest/audio/both/289359?track=3', 'bytes=262000-262300');
    var want = Buffer.concat([Buffer.from(patched.subarray(262000)), Buffer.from(tail.subarray(0, 157))]);
    assert.ok(across.body.equals(want), 'patched bytes then upstream bytes, no gap or overlap');

    var mid = await get(server, '/tvtest/audio/both/289359?track=3', 'bytes=263000-263999');
    assert.ok(mid.body.equals(Buffer.from(file.subarray(263000, 264000))), 'a seek mid-file is byte-identical');

    var orig = await get(server, '/tvtest/audio/original/289359?track=3', 'bytes=0-262143');
    assert.ok(orig.body.equals(Buffer.from(head)), 'original is unchanged');

    var noRoom = await get(server, '/tvtest/audio/first/289359?track=9', 'bytes=0-');
    assert.equal(noRoom.status, 409);
    assert.match(noRoom.body.toString(), /no audio track 9/);

    var beyond = await get(server, '/tvtest/audio/both/289359?track=3', 'bytes=999999-');
    assert.equal(beyond.status, 416);

    var bad = await get(server, '/tvtest/audio/both/289359', 'bytes=0-');
    assert.equal(bad.status, 400);

    seen.forEach(function (s) { assert.equal(s[0], 289359); });
  } finally {
    server.close();
  }
});

test('the handler answers 422 when the file has no readable Tracks', async function () {
  var file = new Uint8Array(HEAD_BYTES + 10); // all zeros: not an MKV
  var server = await serve(createTvTestHandler(fakeUpstream(file, [])));
  try {
    var r = await get(server, '/tvtest/audio/first/1?track=2', 'bytes=0-');
    assert.equal(r.status, 422);
  } finally {
    server.close();
  }
});

function request(server, method, url, range) {
  return new Promise(function (resolve, reject) {
    var req = http.request({ host: '127.0.0.1', port: server.address().port, path: url, method: method,
      headers: range ? { Range: range } : {} }, function (res) {
      var chunks = [];
      res.on('data', function (c) { chunks.push(c); });
      res.on('end', function () { resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }); });
    });
    req.on('error', reject);
    req.end();
  });
}

test('HEAD gets the same headers and no body', needs(REAL), async function () {
  var head = new Uint8Array(fs.readFileSync(path.join(FIXTURES, REAL)));
  var file = new Uint8Array(head.length + 1000);
  file.set(head, 0);
  var seen = [];
  var server = await serve(createTvTestHandler(fakeUpstream(file, seen)));
  try {
    var r = await request(server, 'HEAD', '/tvtest/audio/both/289359?track=3', 'bytes=0-');
    assert.equal(r.status, 206);
    assert.equal(r.headers['content-range'], 'bytes 0-' + (file.length - 1) + '/' + file.length);
    assert.equal(r.headers['content-length'], String(file.length));
    assert.equal(r.body.length, 0);
    assert.equal(seen.length, 1, 'only the header was fetched from dflix');
    assert.equal((await request(server, 'POST', '/tvtest/audio/both/289359?track=3')).status, 405);
  } finally {
    server.close();
  }
});

test('when the TV cancels a request, the dflix stream is closed too', needs(REAL), async function () {
  var head = new Uint8Array(fs.readFileSync(path.join(FIXTURES, REAL)));
  var upstreams = [];
  var open = function (fileId, start, end) {
    if (start === 0) {
      return Promise.resolve({ status: 206, headers: { 'content-range': 'bytes 0-262143/100000000' },
        stream: Readable.from([Buffer.from(head)]) });
    }
    // A long body that keeps coming until someone stops it.
    var s = new Readable({ read: function () { this.push(Buffer.alloc(16384, 1)); } });
    upstreams.push(s);
    return Promise.resolve({ status: 206, headers: { 'content-range': 'bytes ' + start + '-' + end + '/100000000' }, stream: s });
  };
  var server = await serve(createTvTestHandler(open));
  try {
    await new Promise(function (resolve, reject) {
      var req = http.get({ host: '127.0.0.1', port: server.address().port,
        path: '/tvtest/audio/both/289359?track=3', headers: { Range: 'bytes=5000000-' } }, function (res) {
        res.once('data', function () { req.destroy(); resolve(); });
      });
      req.on('error', function () { /* the abort itself */ });
      setTimeout(function () { reject(new Error('no data')); }, 3000);
    });
    await new Promise(function (r) { setTimeout(r, 200); });
    assert.equal(upstreams.length, 1);
    assert.equal(upstreams[0].destroyed, true, 'the dflix stream was closed');
  } finally {
    server.close();
  }
});
