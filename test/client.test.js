import test from 'node:test';
import assert from 'node:assert/strict';
import { createDflixClient, getSessionId, newSessionId, DflixError, SESSION_KEY } from '../src/dflix/client.js';
import { fixture, needs } from './helpers.js';

/* A fake fetch: answers from a table of path -> {status, body} and records every call.
 * No test here talks to the real dflix. */
function fakeFetch(routes) {
  var calls = [];
  function f(url, init) {
    calls.push({ url: url, init: init || {} });
    var path = url.replace(/^https?:\/\/[^/]+/, '');
    var route = routes[path];
    if (!route) return Promise.resolve(new Response('not found', { status: 404 }));
    if (route === 'hang') {
      return new Promise(function (resolve, reject) {
        init.signal.addEventListener('abort', function () {
          var e = new Error('aborted');
          e.name = 'AbortError';
          reject(e);
        });
      });
    }
    var body = typeof route.body === 'string' ? route.body : JSON.stringify(route.body);
    return Promise.resolve(new Response(body, { status: route.status || 200 }));
  }
  f.calls = calls;
  return f;
}

test('browse builds dflix\'s query and returns items, page and hasMore', async function () {
  var f = fakeFetch({
    '/api/browse?kind=tv&page=2&sort=added&order=desc': { body: { items: [{ id: 1 }], page: 2, hasMore: true } }
  });
  var c = createDflixClient({ fetch: f });
  var r = await c.browse({ kind: 'tv', page: 2, sort: 'added:desc' });
  assert.deepEqual(r, { items: [{ id: 1 }], page: 2, hasMore: true });
});

test('browse anime uses anime=1, defaults to kind=all page 1', async function () {
  var f = fakeFetch({ '/api/browse?kind=all&page=1&anime=1': { body: { items: [], hasMore: false } } });
  var r = await createDflixClient({ fetch: f }).browse({ anime: true });
  assert.deepEqual(r, { items: [], page: 1, hasMore: false });
});

test('browse with saved data', needs('api-browse-tv-p1.json'), async function () {
  var f = fakeFetch({ '/api/browse?kind=tv&page=1': { body: fixture('api-browse-tv-p1.json') } });
  var r = await createDflixClient({ fetch: f }).browse({ kind: 'tv' });
  assert.equal(r.items.length, 60);
  assert.equal(r.hasMore, true);
  assert.equal(r.items[0].kind, 'tv');
});

test('search encodes the query and asks for a limit', async function () {
  var f = fakeFetch({ '/api/search?q=breaking%20bad&limit=20': { body: { results: [{ id: 14349 }] } } });
  var c = createDflixClient({ fetch: f });
  assert.deepEqual(await c.search('  breaking bad '), [{ id: 14349 }]);
  assert.deepEqual(await c.search('   '), []);
  assert.equal(f.calls.length, 1, 'an empty search makes no request');
});

test('title() and watch() fetch and parse the pages',
  needs('title-14349-breaking-bad.html', 'watch-14349-e134877-season-finale.html'), async function () {
    var f = fakeFetch({
      '/title/14349': { body: fixture('title-14349-breaking-bad.html') },
      '/watch/14349?e=134877': { body: fixture('watch-14349-e134877-season-finale.html') }
    });
    var c = createDflixClient({ fetch: f });
    var t = await c.title(14349);
    assert.equal(t.seasons.length, 5);
    assert.equal(t.rails[0].label, 'More like this');
    assert.equal(t.rails[0].titles.length, 30);
    assert.equal((await c.watch(14349, 134877)).nextEpisode.fileId, 134878);
  });

test('homeRails fetches the home page', needs('home.html'), async function () {
  var f = fakeFetch({ '/': { body: fixture('home.html') } });
  var rails = await createDflixClient({ fetch: f }).homeRails();
  assert.equal(rails[1].label, 'Trending Now');
});

test('continueWatching and titleInfo', async function () {
  var f = fakeFetch({
    '/api/continue': { body: { entries: [] } },
    '/api/title-info/14349': { body: { seasons: 5, episodes: 62 } }
  });
  var c = createDflixClient({ fetch: f });
  assert.deepEqual(await c.continueWatching(), []);
  assert.deepEqual(await c.titleInfo(14349), { seasons: 5, episodes: 62 });
});

test('saveProgress sends whole seconds like dflix\'s site', async function () {
  var f = fakeFetch({ '/api/progress': { body: '' } });
  var c = createDflixClient({ fetch: f });
  assert.equal(await c.saveProgress(134871, 95.8, 2700.4), true);
  assert.equal(await c.saveProgress(134871, 12.2, NaN), true);
  assert.equal(await c.saveProgress(134871, 0, 2700), false);
  assert.equal(f.calls.length, 2, 'position 0 is not sent');
  var init = f.calls[0].init;
  assert.equal(init.method, 'POST');
  assert.equal(init.headers['Content-Type'], 'application/json');
  assert.equal(init.keepalive, true);
  assert.deepEqual(JSON.parse(init.body), { fileId: 134871, position: 95, duration: 2700 });
  assert.deepEqual(JSON.parse(f.calls[1].init.body), { fileId: 134871, position: 12, duration: null });
});

test('saveProgress uses sendBeacon when leaving', async function () {
  var sent = [];
  var c = createDflixClient({
    fetch: fakeFetch({}),
    sendBeacon: function (url, blob) { sent.push([url, blob]); return true; }
  });
  assert.equal(await c.saveProgress(7, 30, 60, true), true);
  assert.equal(sent[0][0], '/api/progress');
  assert.deepEqual(JSON.parse(await sent[0][1].text()), { fileId: 7, position: 30, duration: 60 });
});

test('heartbeat body', async function () {
  var f = fakeFetch({ '/api/heartbeat': { body: '' } });
  await createDflixClient({ fetch: f }).heartbeat('sid-1', 14349, 134871);
  assert.deepEqual(JSON.parse(f.calls[0].init.body), { sessionId: 'sid-1', titleId: 14349, fileId: 134871 });
});

test('HTTP errors become DflixError with the status', async function () {
  var c = createDflixClient({ fetch: fakeFetch({ '/api/title-info/1': { status: 500, body: 'boom' } }) });
  await assert.rejects(c.titleInfo(1), function (e) {
    return e instanceof DflixError && e.status === 500 && /HTTP 500/.test(e.message);
  });
});

test('a hanging request times out', async function () {
  var c = createDflixClient({ fetch: fakeFetch({ '/api/continue': 'hang' }), timeoutMs: 50 });
  await assert.rejects(c.continueWatching(), function (e) {
    return e instanceof DflixError && e.status === 0 && /timed out/.test(e.message);
  });
});

test('network failures become DflixError', async function () {
  var c = createDflixClient({ fetch: function () { return Promise.reject(new TypeError('Failed to fetch')); } });
  await assert.rejects(c.titleInfo(1), /network error: \/api\/title-info\/1 \(Failed to fetch\)/);
});

test('URLs, with and without a base', function () {
  var local = createDflixClient();
  assert.equal(local.streamUrl(358000), '/api/stream/358000');
  assert.equal(local.subtitleUrl(68134), '/api/subtitles/68134');
  assert.equal(local.imageUrl('poster', '/abc.jpg'), '/api/image/poster/abc.jpg');
  assert.equal(local.imageUrl('backdrop', '/api/image/backdrop/x.jpg'), '/api/image/backdrop/x.jpg');
  assert.equal(local.imageUrl('still', null), null);
  var remote = createDflixClient({ baseUrl: 'https://dflix.live' });
  assert.equal(remote.streamUrl(1), 'https://dflix.live/api/stream/1');
});

test('session id is kept in storage under dflix\'s key', function () {
  var store = {};
  var storage = {
    getItem: function (k) { return store[k] || null; },
    setItem: function (k, v) { store[k] = v; }
  };
  var a = getSessionId(storage);
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(store[SESSION_KEY], a);
  assert.equal(getSessionId(storage), a);
  assert.notEqual(newSessionId(), newSessionId());
});
