/* npm run serve: try the app in desktop Chrome before it goes to the TV.
 * Open http://localhost:8765/dev.html. The page loads /app.js, rebuilt from src/ on every
 * request (so a reload picks up edits), and every other path is passed through to
 * https://dflix.live, so the app talks to the real dflix as it does on the TV, without
 * cross-origin problems. Home network only, like dflix itself. Listens on this PC only.
 *
 * npm run serve:tv (--lan): for the TV checks round. Also listens on the home network, so the
 * TV can load http://<this PC>:8765/tvtest/audio/<mode>/<fileId>?track=<n>, an MKV with its
 * header edited (scripts/tvtest.js). Other machines get only /tvtest/; the dev page and the
 * dflix pass-through stay this-PC-only. Windows may ask to allow Node on private networks. */
import http from 'node:http';
import https from 'node:https';
import { build } from './build.js';
import { createTvTestHandler } from './tvtest.js';

var PORT = Number(process.env.PORT) || 8765;
var LAN = process.argv.indexOf('--lan') >= 0;
var tvTest = LAN ? createTvTestHandler() : null;

function fromThisPc(req) {
  var a = req.socket.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}
var DFLIX = 'dflix.live';

var DEV_PAGE = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>DFLIX TV dev</title>' +
  '<meta name="viewport" content="width=device-width"></head><body><pre>dev page</pre>' +
  '<script>window.__dflixBuild = "dev";</script><script src="/app.js"></script></body></html>';

function passThrough(req, res) {
  var headers = Object.assign({}, req.headers, { host: DFLIX });
  delete headers.referer;
  delete headers.origin;
  delete headers['accept-encoding'];
  var up = https.request({ host: DFLIX, path: req.url, method: req.method, headers: headers }, function (r) {
    var out = Object.assign({}, r.headers);
    if (out.location) out.location = out.location.replace('https://' + DFLIX, '');
    res.writeHead(r.statusCode, out);
    r.pipe(res);
  });
  up.on('error', function (e) {
    res.writeHead(502, { 'Content-Type': 'text/plain' });
    res.end('dflix unreachable: ' + e.message);
  });
  req.pipe(up);
}

http.createServer(function (req, res) {
  var path = req.url.split('?')[0];
  if (tvTest && path.indexOf('/tvtest/') === 0) {
    tvTest(req, res);
    return;
  }
  if (!fromThisPc(req)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('only /tvtest/ is served to other machines\n');
    return;
  }
  if (path === '/dev.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(DEV_PAGE);
    return;
  }
  if (path === '/app.js') {
    try {
      var text = build();
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(text);
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('build failed: ' + e.message);
      console.log('build failed: ' + e.message);
    }
    return;
  }
  passThrough(req, res);
}).listen(PORT, LAN ? '0.0.0.0' : '127.0.0.1', function () {
  console.log('open http://localhost:' + PORT + '/dev.html');
  if (LAN) console.log('LAN mode: the TV can load http://<this PC>:' + PORT + '/tvtest/audio/<mode>/<fileId>?track=<n>');
});
