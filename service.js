/* DFLIX TV helper stub: TizenBrew's serviceFile, run on the TV's Node (possibly v4.4.3: ES5).
 * Pinned like loader.js: TizenBrew loads this file from the commit the module was added at, and
 * keeps it running, so it changes rarely. All real work is in helper/, loaded on request:
 *
 *   GET /status           {stub, node, helper (commit or null), loadError, uptimeSec}
 *   GET /load?sha=<40 hex> download package.json's helperEntry at that commit of this repo from
 *                         jsDelivr and run it; on any failure keep the previous code and set
 *                         loadError. Answers with the status.
 *   anything else         the loaded helper's handle(req, res, url), else 404.
 *
 * Listens on 127.0.0.1 only, and downloads only from cdn.jsdelivr.net/gh/naweed-k/dflix-tv@<sha>.
 * Answers only requests with Origin: https://dflix.live, which the browser adds to the app's own
 * fetches and other pages can't fake; an <img> or another site's page is refused. (GitHub, and
 * so jsDelivr, can serve a fork's commit under this repo's name, so the sha alone isn't enough.)
 * TizenBrew runs this in a vm sandbox with require and module but no `global`. Tests set the
 * sandbox variable __dflixHelperTest = {listen(handler), get(url) -> Promise of {status, text}}
 * in place of the real network. */
(function () {
  var PORT = 8097;
  var HOST = '127.0.0.1';
  var CDN = 'https://cdn.jsdelivr.net/gh/naweed-k/dflix-tv@';
  var APP_ORIGIN = 'https://dflix.live';
  var url = require('url');
  var started = Date.now();
  var current = null; // the loaded helper's module.exports
  var currentSha = null;
  var loadError = null;

  function realIo() {
    var http = require('http');
    var https = require('https');
    return {
      listen: function (handler) {
        http.createServer(handler).listen(PORT, HOST);
      },
      get: function (address) {
        return new Promise(function (resolve, reject) {
          var req = https.get(address, function (res) {
            var text = '';
            res.setEncoding('utf8');
            res.on('data', function (c) { text += c; });
            res.on('end', function () { resolve({ status: res.statusCode, text: text }); });
            res.on('error', reject);
          });
          req.on('error', reject);
          req.setTimeout(20000, function () { req.abort(); reject(new Error('timed out: ' + address)); });
        });
      }
    };
  }

  var io = typeof __dflixHelperTest !== 'undefined' ? __dflixHelperTest : realIo();

  function send(res, status, body) {
    var json = typeof body !== 'string';
    res.writeHead(status, {
      'Content-Type': json ? 'application/json' : 'text/plain; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store'
    });
    res.end(json ? JSON.stringify(body) : body);
  }

  function status() {
    return {
      stub: 1,
      node: typeof process !== 'undefined' ? process.version : null,
      helper: currentSha,
      loadError: loadError,
      uptimeSec: Math.round((Date.now() - started) / 1000)
    };
  }

  function fetchText(address) {
    return io.get(address).then(function (r) {
      if (r.status !== 200) throw new Error(address + ' answered ' + r.status);
      return r.text;
    });
  }

  function load(sha) {
    var base = CDN + sha + '/';
    return fetchText(base + 'package.json').then(function (text) {
      var entry = JSON.parse(text).helperEntry;
      if (typeof entry !== 'string' || !/^[A-Za-z0-9_\-\/]+\.js$/.test(entry) ||
          entry.charAt(0) === '/' || entry.indexOf('..') >= 0) {
        throw new Error('package.json has no usable helperEntry');
      }
      return fetchText(base + entry);
    }).then(function (code) {
      var mod = { exports: {} };
      new Function('require', 'module', 'exports', code)(require, mod, mod.exports);
      if (typeof mod.exports.handle !== 'function') throw new Error('the helper has no handle()');
      current = mod.exports;
      currentSha = sha;
      loadError = null;
    }).catch(function (e) {
      loadError = 'load ' + sha.slice(0, 7) + ' failed: ' + (e && e.message ? e.message : String(e));
    });
  }

  io.listen(function (req, res) {
    if (!req.headers || req.headers.origin !== APP_ORIGIN) {
      return send(res, 403, 'only the DFLIX TV app may use this helper');
    }
    var u = url.parse(req.url, true);
    if (u.pathname === '/status') return send(res, 200, status());
    if (u.pathname === '/load') {
      var sha = String(u.query.sha || '');
      if (!/^[0-9a-f]{40}$/.test(sha)) return send(res, 400, 'sha must be a full 40-character commit');
      if (sha === currentSha) {
        loadError = null;
        return send(res, 200, status());
      }
      return load(sha).then(function () { send(res, 200, status()); });
    }
    if (current) {
      try {
        if (current.handle(req, res, u)) return undefined;
      } catch (e) {
        return send(res, 500, 'helper failed: ' + (e && e.message ? e.message : String(e)));
      }
    }
    return send(res, 404, 'not found');
  });
})();
