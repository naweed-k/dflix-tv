/* dflix API client. One function per dflix endpoint the app uses.
 *
 * It runs on dflix.live's own origin (the TizenBrew module), so baseUrl is '' there.
 * Node scripts pass baseUrl 'https://dflix.live'. Nothing here is TizenBrew-specific.
 *
 * Deliberately missing: dflix's audio endpoint. It redirects to 0.0.0.0:3000 (their bug).
 *
 * Plain ES2017 (Tizen 6.0 runs Chromium 76).
 */

import { parseWatchPage, parseTitlePage, parseRails } from './pageParser.js';

/* How dflix's own player reports playback, read from its script on 2026-12-11.
 * Phase 3's player follows these so dflix's stats and resume stay accurate:
 * - heartbeat: first one 2 s after a file starts, then every 20 s while the page is visible;
 * - progress: every 15 s while playing, and on pause and on end; skipped unless the
 *   position moved at least 5 s since the last report (always sent on end);
 * - resume: seek to resumeAt, unless it is within 10 s of the end. */
export var REPORTING = {
  heartbeatFirstMs: 2000,
  heartbeatEveryMs: 20000,
  progressEveryMs: 15000,
  progressMinStepSec: 5,
  resumeEndGuardSec: 10
};

// Sort choices dflix's own browse filter offers, as "field:order".
export var BROWSE_SORTS = ['title:asc', 'year:desc', 'year:asc', 'rating:desc', 'added:desc'];

// dflix's site keeps its player session id under this sessionStorage key; we share it.
export var SESSION_KEY = 'ms_live_sid';

export class DflixError extends Error {
  constructor(message, status, url) {
    super(message);
    this.name = 'DflixError';
    this.status = status || 0; // 0 means no HTTP answer (network error or timeout)
    this.url = url;
  }
}

function query(params) {
  var parts = [];
  for (var key in params) {
    if (!Object.prototype.hasOwnProperty.call(params, key)) continue;
    var value = params[key];
    if (value === undefined || value === null || value === '') continue;
    parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
  }
  return parts.length ? '?' + parts.join('&') : '';
}

/* A random id like the one dflix's site makes. The site's UUID helper is too new for
 * Chromium 76, so this builds a v4 UUID from getRandomValues. */
export function newSessionId() {
  var bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (var i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  var hex = '';
  for (var j = 0; j < 16; j++) {
    hex += (bytes[j] < 16 ? '0' : '') + bytes[j].toString(16);
    if (j === 3 || j === 5 || j === 7 || j === 9) hex += '-';
  }
  return hex;
}

/* The heartbeat session id: reused for this browser session, as dflix's site does.
 * Pass window.sessionStorage; without storage a fresh id is returned each call. */
export function getSessionId(storage) {
  try {
    var id = storage && storage.getItem(SESSION_KEY);
    if (id) return id;
    id = newSessionId();
    if (storage) storage.setItem(SESSION_KEY, id);
    return id;
  } catch (e) {
    return newSessionId();
  }
}

/* options:
 *   baseUrl    '' on dflix.live itself (default); 'https://dflix.live' from Node
 *   fetch      a fetch function (default: the global fetch); tests pass a fake
 *   timeoutMs  how long a request may take before it fails (default 15000)
 *   sendBeacon optional navigator.sendBeacon.bind(navigator), for progress saved while leaving */
export function createDflixClient(options) {
  options = options || {};
  var base = options.baseUrl || '';
  var timeoutMs = options.timeoutMs || 15000;
  var doFetch = options.fetch || function (url, init) { return fetch(url, init); };
  var sendBeacon = options.sendBeacon || null;

  // as: 'json', 'text' or 'none' (only the status matters).
  async function request(path, init, as) {
    var url = base + path;
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = null;
    var opts = Object.assign({}, init || {});
    if (controller) {
      opts.signal = controller.signal;
      timer = setTimeout(function () { controller.abort(); }, timeoutMs);
    }
    try {
      var res;
      try {
        res = await doFetch(url, opts);
      } catch (e) {
        var timedOut = e && e.name === 'AbortError';
        throw new DflixError(timedOut ? 'timed out: ' + path : 'network error: ' + path +
          ' (' + (e && e.message) + ')', 0, url);
      }
      if (!res.ok) throw new DflixError('HTTP ' + res.status + ' for ' + path, res.status, url);
      if (as === 'none') return true;
      if (as === 'text') return await res.text();
      try {
        return await res.json();
      } catch (e) {
        throw new DflixError('bad JSON from ' + path, res.status, url);
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function postJson(path, body) {
    return request(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true
    }, 'none');
  }

  return {
    /* GET /api/browse. opts: kind ('all' default, 'movie' or 'tv'), page (1 default),
     * anime (true for anime only), sort (one of BROWSE_SORTS), category, genre, year, language.
     * Returns {items:[{id, kind, title, year, posterPath, rating, quality, addedAt}], page, hasMore}.
     * dflix sends 60 items a page. */
    browse: async function (opts) {
      opts = opts || {};
      var sort = opts.sort ? String(opts.sort).split(':') : [];
      var data = await request('/api/browse' + query({
        kind: opts.kind || 'all',
        page: opts.page || 1,
        anime: opts.anime ? 1 : null,
        category: opts.category,
        genre: opts.genre,
        year: opts.year,
        language: opts.language,
        sort: sort[0],
        order: sort[1]
      }), null, 'json');
      return {
        items: Array.isArray(data.items) ? data.items : [],
        page: data.page || opts.page || 1,
        hasMore: !!data.hasMore
      };
    },

    /* GET /api/search. Without limit dflix returns a single result; its own site asks for 8.
     * Returns [{id, title, year, kind, posterPath}]. */
    search: async function (q, limit) {
      q = (q || '').trim();
      if (!q) return [];
      var data = await request('/api/search' + query({ q: q, limit: limit || 20 }), null, 'json');
      return Array.isArray(data.results) ? data.results : [];
    },

    // GET /api/title-info/{id}. Returns {seasons, episodes} (counts only).
    titleInfo: function (titleId) {
      return request('/api/title-info/' + titleId, null, 'json');
    },

    /* GET /api/continue. Returns the entries as dflix sends them; per its site's code each is
     * {title:{id, kind, title, posterPath...}, file:{id, season, episode...}, percent,
     *  isNextEpisode, positionSeconds, durationSeconds}. Not yet seen non-empty. */
    continueWatching: async function () {
      var data = await request('/api/continue', null, 'json');
      return Array.isArray(data.entries) ? data.entries : [];
    },

    // The home page's rows (Recently Added, Trending Now...). See parseRails.
    homeRails: async function () {
      return parseRails(await request('/', null, 'text'));
    },

    /* /title/{id}: details, files and seasons (see parseTitlePage), plus the page's rows
     * ("More like this") as rails, from the same download. */
    title: async function (titleId) {
      var html = await request('/title/' + titleId, null, 'text');
      var t = parseTitlePage(html);
      t.rails = parseRails(html);
      return t;
    },

    /* /watch/{titleId}?e={fileId}: player data for one file (fileId optional: dflix then
     * picks the first episode or the movie). See parseWatchPage. */
    watch: async function (titleId, fileId) {
      var path = '/watch/' + titleId + (fileId ? '?e=' + fileId : '');
      return parseWatchPage(await request(path, null, 'text'));
    },

    /* POST /api/progress {fileId, position, duration}, in whole seconds, as dflix's site sends.
     * duration is null when unknown. A position of 0 or less is not sent (resolves false).
     * leaving: true when the page is closing; then it uses sendBeacon if available. */
    saveProgress: function (fileId, position, duration, leaving) {
      if (!(position > 0) || !isFinite(position)) return Promise.resolve(false);
      var body = {
        fileId: fileId,
        position: Math.floor(position),
        duration: isFinite(duration) && duration > 0 ? Math.floor(duration) : null
      };
      if (leaving && sendBeacon) {
        var blob = new Blob([JSON.stringify(body)], { type: 'application/json' });
        return Promise.resolve(sendBeacon(base + '/api/progress', blob));
      }
      return postJson('/api/progress', body);
    },

    // POST /api/heartbeat {sessionId, titleId, fileId}. See REPORTING for when.
    heartbeat: function (sessionId, titleId, fileId) {
      return postJson('/api/heartbeat', { sessionId: sessionId, titleId: titleId, fileId: fileId });
    },

    // The video file itself (supports byte ranges).
    streamUrl: function (fileId) {
      return base + '/api/stream/' + fileId;
    },

    // A WebVTT subtitle file, by subtitle id.
    subtitleUrl: function (subtitleId) {
      return base + '/api/subtitles/' + subtitleId;
    },

    /* Artwork. kind: 'poster', 'backdrop' or 'still'; path as dflix gives it ('/abc.jpg').
     * A path that is already a full '/api/image/...' path (the player's poster) is kept. */
    imageUrl: function (kind, path) {
      if (!path) return null;
      if (path.indexOf('/api/image/') === 0) return base + path;
      return base + '/api/image/' + kind + (path.charAt(0) === '/' ? '' : '/') + path;
    }
  };
}
