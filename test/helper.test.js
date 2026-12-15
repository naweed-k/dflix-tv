/* The TV helper: service.js (pinned stub, TizenBrew serviceFile) and helper/main.js (loaded by
 * the stub from jsDelivr at the app's own commit). The stub runs in a vm sandbox shaped like
 * TizenBrew's (require and module, no `global`), with a fake listen and a fake network. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

var ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
var STUB = fs.readFileSync(path.join(ROOT, 'service.js'), 'utf8');
var HELPER = fs.readFileSync(path.join(ROOT, 'helper', 'main.js'), 'utf8');
var CDN = 'https://cdn.jsdelivr.net/gh/naweed-k/dflix-tv@';
var SHA_A = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
var SHA_B = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

function helperCode(answer) {
  return 'module.exports.handle = function (req, res, url) {\n' +
    '  if (url.pathname !== "/probe") return false;\n' +
    '  res.writeHead(200, {"Content-Type": "text/plain"});\n' +
    '  res.end(' + JSON.stringify(answer) + ');\n' +
    '  return true;\n' +
    '};\n';
}

/* Runs the stub with a fake network: routes maps url -> text (200) or an Error (rejects). */
function startStub(routes) {
  var handler = null;
  var fetched = [];
  var io = {
    listen: function (h) { handler = h; },
    get: function (url) {
      fetched.push(url);
      var r = routes[url];
      if (r instanceof Error) return Promise.reject(r);
      if (r === undefined) return Promise.resolve({ status: 404, text: 'Not found' });
      return Promise.resolve({ status: 200, text: r });
    }
  };
  var sandbox = {
    require: createRequire(import.meta.url),
    module: { exports: {} },
    process: { version: 'v4.4.3' },
    __dflixHelperTest: io
  };
  vm.createContext(sandbox);
  vm.runInContext(STUB, sandbox, { filename: 'service.js' });
  assert.ok(handler, 'the stub listens at start');
  function call(url, origin) {
    return new Promise(function (resolve) {
      var res = {
        status: null, headers: null, body: '',
        writeHead: function (s, h) { this.status = s; this.headers = h || {}; },
        write: function (t) { this.body += t; },
        end: function (t) {
          if (t) this.body += t;
          resolve({ status: this.status, headers: this.headers, text: this.body });
        }
      };
      var headers = origin === null ? {} : { origin: origin || 'https://dflix.live' };
      handler({ method: 'GET', url: url, headers: headers }, res);
    });
  }
  function status() {
    return call('/status').then(function (r) { return JSON.parse(r.text); });
  }
  return { call: call, status: status, fetched: fetched };
}

function routesFor(sha, answer) {
  var r = {};
  r[CDN + sha + '/package.json'] = JSON.stringify({ name: 'dflix-tv', helperEntry: 'helper/main.js' });
  r[CDN + sha + '/helper/main.js'] = helperCode(answer);
  return r;
}

test('status before load', async function () {
  var stub = startStub({});
  var r = await stub.call('/status');
  assert.equal(r.status, 200);
  assert.equal(r.headers['Access-Control-Allow-Origin'], '*');
  assert.equal(r.headers['Cache-Control'], 'no-store');
  var s = JSON.parse(r.text);
  assert.equal(s.stub, 1);
  assert.equal(s.helper, null);
  assert.equal(s.loadError, null);
  assert.equal(typeof s.node, 'string');
  assert.equal(typeof s.uptimeSec, 'number');
});

test('load with a bad sha', async function () {
  var stub = startStub({});
  var r = await stub.call('/load?sha=main');
  assert.equal(r.status, 400);
  r = await stub.call('/load?sha=' + SHA_A + '/../../evil');
  assert.equal(r.status, 400);
  var s = await stub.status();
  assert.equal(s.helper, null);
  assert.equal(s.loadError, null);
  assert.deepEqual(stub.fetched, []);
});

test('load fetches package.json and helperEntry at that sha and serves its routes', async function () {
  var stub = startStub(routesFor(SHA_A, 'probe A'));
  assert.equal((await stub.call('/probe')).status, 404, 'nothing loaded yet');
  var r = await stub.call('/load?sha=' + SHA_A);
  assert.equal(r.status, 200);
  var s = JSON.parse(r.text);
  assert.equal(s.helper, SHA_A);
  assert.equal(s.loadError, null);
  assert.deepEqual(stub.fetched, [CDN + SHA_A + '/package.json', CDN + SHA_A + '/helper/main.js']);
  var p = await stub.call('/probe');
  assert.equal(p.status, 200);
  assert.equal(p.text, 'probe A');
  assert.equal((await stub.call('/nothing-here')).status, 404);
});

test('loading the same sha again does not download it again', async function () {
  var stub = startStub(routesFor(SHA_A, 'probe A'));
  await stub.call('/load?sha=' + SHA_A);
  await stub.call('/load?sha=' + SHA_A);
  assert.equal(stub.fetched.length, 2);
});

test('failed load keeps the previous code', async function () {
  var routes = routesFor(SHA_A, 'probe A');
  routes[CDN + SHA_B + '/package.json'] = new Error('download failed');
  var stub = startStub(routes);
  await stub.call('/load?sha=' + SHA_A);
  var r = await stub.call('/load?sha=' + SHA_B);
  var s = JSON.parse(r.text);
  assert.equal(s.helper, SHA_A);
  assert.match(s.loadError, /bbbbbbb|failed/);
  assert.equal((await stub.call('/probe')).text, 'probe A');
});

test('helper code that throws, or has no handle, is refused and the previous code stays', async function () {
  var routes = routesFor(SHA_A, 'probe A');
  routes[CDN + SHA_B + '/package.json'] = JSON.stringify({ helperEntry: 'helper/main.js' });
  routes[CDN + SHA_B + '/helper/main.js'] = 'throw new Error("broken helper");';
  var stub = startStub(routes);
  await stub.call('/load?sha=' + SHA_A);
  var s = JSON.parse((await stub.call('/load?sha=' + SHA_B)).text);
  assert.equal(s.helper, SHA_A);
  assert.match(s.loadError, /broken helper/);

  routes[CDN + SHA_B + '/helper/main.js'] = 'module.exports.other = 1;';
  s = JSON.parse((await stub.call('/load?sha=' + SHA_B)).text);
  assert.equal(s.helper, SHA_A);
  assert.match(s.loadError, /handle/);
});

test('a helperEntry outside the repo folder is refused', async function () {
  var routes = {};
  routes[CDN + SHA_A + '/package.json'] = JSON.stringify({ helperEntry: '../../evil/x@1/x.js' });
  var stub = startStub(routes);
  var s = JSON.parse((await stub.call('/load?sha=' + SHA_A)).text);
  assert.equal(s.helper, null);
  assert.match(s.loadError, /helperEntry/);
  assert.equal(stub.fetched.length, 1);
});

test('the stub only fetches from jsDelivr for this repo', async function () {
  var routes = routesFor(SHA_A, 'a');
  routes[CDN + SHA_B + '/package.json'] = new Error('failed');
  var stub = startStub(routes);
  await stub.call('/load?sha=' + SHA_A);
  await stub.call('/load?sha=' + SHA_B);
  await stub.call('/load?sha=xyz');
  assert.ok(stub.fetched.length > 0);
  stub.fetched.forEach(function (u) { assert.ok(u.indexOf(CDN) === 0, u); });
  assert.ok(STUB.indexOf("'127.0.0.1'") >= 0, 'the stub listens on 127.0.0.1 only');
  assert.ok(STUB.indexOf('8097') >= 0);
});

test('the real helper/main.js loads through the stub and exposes handle', async function () {
  var routes = {};
  routes[CDN + SHA_A + '/package.json'] = JSON.stringify({ helperEntry: 'helper/main.js' });
  routes[CDN + SHA_A + '/helper/main.js'] = HELPER;
  var stub = startStub(routes);
  var s = JSON.parse((await stub.call('/load?sha=' + SHA_A)).text);
  assert.equal(s.loadError, null);
  assert.equal(s.helper, SHA_A);
});

test('helper/main.js probes only dflix.live', function () {
  var hosts = [];
  var re = /https?:\/\/([^/'"\s]+)/g;
  var m;
  while ((m = re.exec(HELPER))) hosts.push(m[1]);
  assert.ok(hosts.length > 0);
  hosts.forEach(function (h) { assert.equal(h, 'dflix.live'); });
  assert.ok(HELPER.indexOf('/api/audio') < 0);
  assert.match(HELPER, /-----BEGIN CERTIFICATE-----/);
});

test('only the app on https://dflix.live may use the helper', async function () {
  var stub = startStub(routesFor(SHA_A, 'probe A'));
  // An <img> or <script> on another page sends no Origin; a fetch from another page sends its own.
  var noOrigin = await stub.call('/load?sha=' + SHA_A, null);
  assert.equal(noOrigin.status, 403);
  var other = await stub.call('/load?sha=' + SHA_A, 'https://www.youtube.com');
  assert.equal(other.status, 403);
  var lookalike = await stub.call('/load?sha=' + SHA_A, 'https://dflix.live.evil.example');
  assert.equal(lookalike.status, 403);
  assert.deepEqual(stub.fetched, [], 'nothing downloaded for a refused request');
  assert.equal((await stub.call('/status', null)).status, 403);
  var ok = await stub.call('/load?sha=' + SHA_A);
  assert.equal(ok.status, 200);
  assert.equal((await stub.call('/probe', 'https://www.youtube.com')).status, 403, 'helper routes too');
  assert.equal((await stub.call('/probe')).text, 'probe A');
});
