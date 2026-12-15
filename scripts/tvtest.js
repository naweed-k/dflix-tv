/* Edited copies of a dflix MKV for the TV checks round (npm run serve:tv).
 * GET /tvtest/audio/<original|first|default|both>/<fileId>?track=<n> serves the file with its
 * header edited by src/mkv/tracks.js so audio track n is first and/or default. Only the first
 * HEAD_BYTES change (and keep their size); every other byte comes straight from dflix's
 * /api/stream/<fileId> with byte ranges, so the TV can seek. */
import https from 'node:https';
import { readTracks, patchAudio } from '../src/mkv/tracks.js';

export var HEAD_BYTES = 262144;
var DFLIX = 'dflix.live';
var MODES = ['original', 'first', 'default', 'both'];

/* {mode, fileId} for /tvtest/audio/<mode>/<fileId>, or null. */
export function parseTvTestPath(path) {
  var m = /^\/tvtest\/audio\/([a-z]+)\/(\d+)$/.exec(path);
  if (!m || MODES.indexOf(m[1]) < 0) return null;
  return { mode: m[1], fileId: Number(m[2]) };
}

/* Splits a Range header (one range only) between the edited head (the first headLen bytes) and
 * upstream. Offsets are inclusive. A missing header means the whole file. null = unsatisfiable. */
export function splitRange(rangeHeader, total, headLen) {
  var start;
  var end;
  if (rangeHeader === undefined || rangeHeader === null || rangeHeader === '') {
    start = 0;
    end = total - 1;
  } else {
    var m = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
    if (!m || (m[1] === '' && m[2] === '')) return null;
    if (m[1] === '') { // suffix: the last n bytes
      start = Math.max(0, total - Number(m[2]));
      end = total - 1;
    } else {
      start = Number(m[1]);
      end = m[2] === '' ? total - 1 : Math.min(Number(m[2]), total - 1);
    }
  }
  if (start >= total || start > end) return null;
  var head = Math.min(headLen, total);
  return {
    start: start,
    end: end,
    fromHead: start < head ? [start, Math.min(end, head - 1)] : null,
    fromUpstream: end >= head ? [Math.max(start, head), end] : null
  };
}

/* The real upstream: bytes start..end of /api/stream/<fileId> from dflix. */
function dflixRange(fileId, start, end) {
  return new Promise(function (resolve, reject) {
    var req = https.get({
      host: DFLIX,
      path: '/api/stream/' + fileId,
      headers: { Range: 'bytes=' + start + '-' + end }
    }, function (res) {
      resolve({ status: res.statusCode, headers: res.headers, stream: res });
    });
    req.on('error', reject);
  });
}

function readAll(stream) {
  return new Promise(function (resolve, reject) {
    var chunks = [];
    stream.on('data', function (c) { chunks.push(c); });
    stream.on('end', function () { resolve(Buffer.concat(chunks)); });
    stream.on('error', reject);
  });
}

function totalFrom(contentRange) {
  var m = /\/(\d+)$/.exec(contentRange || '');
  return m ? Number(m[1]) : null;
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/* A request handler for /tvtest/ paths. openUpstream(fileId, start, end) -> Promise of
 * {status, headers, stream}; tests pass a fake one. */
export function createTvTestHandler(openUpstream) {
  openUpstream = openUpstream || dflixRange;
  var heads = new Map(); // fileId|mode|track -> Promise of {head, total}

  function patchedHead(fileId, mode, track) {
    var key = fileId + '|' + mode + '|' + track;
    if (!heads.has(key)) {
      var p = openUpstream(fileId, 0, HEAD_BYTES - 1).then(function (up) {
        if (up.status !== 206 && up.status !== 200) {
          up.stream.resume();
          throw new HttpError(502, 'dflix answered ' + up.status);
        }
        var total = totalFrom(up.headers['content-range']);
        return readAll(up.stream).then(function (buf) {
          if (total === null) total = buf.length; // a 200 means the whole file came back
          var head = new Uint8Array(buf.subarray(0, HEAD_BYTES));
          if (!readTracks(head)) throw new HttpError(422, 'no MKV Tracks in the first ' + head.length + ' bytes');
          if (mode !== 'original') {
            try {
              head = patchAudio(head, track, mode);
            } catch (e) {
              throw new HttpError(409, e.message);
            }
          }
          return { head: head, total: total };
        });
      });
      heads.set(key, p);
      p.catch(function () { heads.delete(key); }); // only successes are kept
    }
    return heads.get(key);
  }

  return function handleTvTest(req, res) {
    var url = new URL(req.url, 'http://localhost');
    var target = parseTvTestPath(url.pathname);
    var track = Number(url.searchParams.get('track'));
    function fail(status, text) {
      res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(text + '\n');
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405, 'GET or HEAD only');
    if (!target) return fail(404, 'not a /tvtest/audio/<original|first|default|both>/<fileId> path');
    if (!(track > 0) || Math.floor(track) !== track) return fail(400, 'add ?track=<audio track number>');

    patchedHead(target.fileId, target.mode, track).then(function (h) {
      var r = splitRange(req.headers.range, h.total, h.head.length);
      if (!r) {
        res.writeHead(416, { 'Content-Range': 'bytes */' + h.total });
        res.end();
        return;
      }
      res.writeHead(206, {
        'Content-Type': 'video/x-matroska',
        'Accept-Ranges': 'bytes',
        'Content-Range': 'bytes ' + r.start + '-' + r.end + '/' + h.total,
        'Content-Length': String(r.end - r.start + 1),
        'Cache-Control': 'no-store'
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      if (r.fromHead) {
        res.write(Buffer.from(h.head.subarray(r.fromHead[0], r.fromHead[1] + 1)));
      }
      if (!r.fromUpstream) {
        res.end();
        return;
      }
      openUpstream(target.fileId, r.fromUpstream[0], r.fromUpstream[1]).then(function (up) {
        var got = /^bytes (\d+)-/.exec(up.headers['content-range'] || '');
        if (up.status !== 206 || !got || Number(got[1]) !== r.fromUpstream[0]) {
          // Anything else would put the wrong bytes at this offset: cut the response instead.
          up.stream.resume();
          res.destroy();
          return;
        }
        if (res.destroyed) { // cancelled while waiting for dflix
          up.stream.destroy();
          return;
        }
        up.stream.on('error', function () { res.destroy(); });
        // The TV cancels a request on every seek: close the dflix stream with it.
        res.on('close', function () { if (!up.stream.destroyed) up.stream.destroy(); });
        up.stream.pipe(res);
      }, function () { res.destroy(); });
      req.on('close', function () { if (!res.writableEnded) res.destroy(); });
    }, function (e) {
      fail(e.status || 502, e.message);
    });
  };
}
