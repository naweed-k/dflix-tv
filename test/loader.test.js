/* loader.js is pinned on the TV: if it breaks, the module has to be re-added. These tests run it
 * in a sandbox with a fake page and a fake network (no real requests) and check each path:
 * newest commit found, GitHub failing, the fallback failing too, iframes and double injection. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

var ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
var LOADER = fs.readFileSync(path.join(ROOT, 'loader.js'), 'utf8');
var GITHUB = 'https://api.github.com/repos/naweed-k/dflix-tv/commits/main';
var CDN = 'https://cdn.jsdelivr.net/gh/naweed-k/dflix-tv@';
var SHA = '0123456789abcdef0123456789abcdef01234567';

function response(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status: status,
    text: function () { return Promise.resolve(body); },
    json: function () { return Promise.resolve(JSON.parse(body)); }
  };
}

/* A fake page: records added elements, and answers fetch from a url -> [status, body] table. */
function fakePage(routes, opts) {
  opts = opts || {};
  var added = [];
  var fetched = [];
  function element(tag) {
    return { tagName: tag, style: {}, textContent: '', src: '' };
  }
  var page = {
    document: {
      head: { appendChild: function (el) { added.push(el); } },
      body: { appendChild: function (el) { added.push(el); } },
      documentElement: {},
      createElement: element
    },
    fetch: function (url) {
      fetched.push(url);
      var r = routes[url];
      if (!r) return Promise.reject(new TypeError('Failed to fetch'));
      return Promise.resolve(response(r[0], r[1]));
    },
    setTimeout: setTimeout
  };
  page.window = page;
  page.top = opts.iframe ? {} : page;
  vm.createContext(page);
  return {
    page: page,
    added: added,
    fetched: fetched,
    run: function () { vm.runInContext(LOADER, page, { filename: 'loader.js' }); }
  };
}

function settle() {
  return new Promise(function (resolve) { setTimeout(resolve, 20); });
}

function scripts(p) {
  return p.added.filter(function (el) { return el.tagName === 'script'; }).map(function (el) { return el.src; });
}
function notices(p) {
  return p.added.filter(function (el) { return el.tagName === 'div'; }).map(function (el) { return el.textContent; });
}

test('loads appEntry from the newest commit on main', async function () {
  var routes = {};
  routes[GITHUB] = [200, SHA + '\n'];
  routes[CDN + SHA + '/package.json'] = [200, JSON.stringify({ appEntry: 'dist/app.js' })];
  var p = fakePage(routes);
  p.run();
  await settle();
  assert.deepEqual(scripts(p), [CDN + SHA + '/dist/app.js']);
  assert.equal(p.page.__dflixBuild, '0123456');
  assert.deepEqual(notices(p), []);
});

test('falls back to @main when GitHub fails', async function () {
  var routes = {};
  routes[GITHUB] = [403, 'rate limited'];
  routes[CDN + 'main/package.json'] = [200, JSON.stringify({ appEntry: 'dist/app.js' })];
  var p = fakePage(routes);
  p.run();
  await settle();
  assert.deepEqual(scripts(p), [CDN + 'main/dist/app.js']);
  assert.match(p.page.__dflixBuild, /^main \(fallback: GitHub HTTP 403\)$/);
});

test('falls back to @main when GitHub sends something that is not a commit id', async function () {
  var routes = {};
  routes[GITHUB] = [200, '<html>captive portal</html>'];
  routes[CDN + 'main/package.json'] = [200, JSON.stringify({ appEntry: 'a.js' })];
  var p = fakePage(routes);
  p.run();
  await settle();
  assert.deepEqual(scripts(p), [CDN + 'main/a.js']);
  assert.match(p.page.__dflixBuild, /unexpected commit id/);
});

test('falls back to @main when the commit\'s package.json has no appEntry', async function () {
  var routes = {};
  routes[GITHUB] = [200, SHA];
  routes[CDN + SHA + '/package.json'] = [200, JSON.stringify({ main: 'loader.js' })];
  routes[CDN + 'main/package.json'] = [200, JSON.stringify({ appEntry: 'a.js' })];
  var p = fakePage(routes);
  p.run();
  await settle();
  assert.deepEqual(scripts(p), [CDN + 'main/a.js']);
});

test('shows an on-screen notice when nothing can be loaded', async function () {
  var p = fakePage({});
  p.run();
  await settle();
  assert.deepEqual(scripts(p), []);
  var n = notices(p);
  assert.equal(n.length, 1);
  assert.match(n[0], /^DFLIX TV loader: /);
});

test('does nothing inside an iframe', async function () {
  var p = fakePage({}, { iframe: true });
  p.run();
  await settle();
  assert.deepEqual(p.fetched, []);
  assert.deepEqual(p.added, []);
});

test('runs once when injected twice into the same page', async function () {
  var routes = {};
  routes[GITHUB] = [200, SHA];
  routes[CDN + SHA + '/package.json'] = [200, JSON.stringify({ appEntry: 'a.js' })];
  var p = fakePage(routes);
  p.run();
  p.run();
  await settle();
  assert.equal(p.fetched.filter(function (u) { return u === GITHUB; }).length, 1);
  assert.equal(scripts(p).length, 1);
});

test('the appEntry in this repo\'s package.json would load', function () {
  var pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(typeof pkg.appEntry, 'string');
  assert.ok(fs.existsSync(path.join(ROOT, pkg.appEntry)), pkg.appEntry + ' does not exist');
});
