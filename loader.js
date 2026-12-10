/* DFLIX TV loader.
 * TizenBrew injects this file. It is meant to be pinned (add the module as
 * naweed-k/dflix-tv@<commit>) and to change rarely. On every page load it asks
 * GitHub for the newest commit on main, reads "appEntry" from that commit's
 * package.json, and loads that file from jsDelivr at that exact commit, so an
 * update only needs the app reopened. Plain ES2017 for Chromium 76.
 */
(function () {
  'use strict';

  // TizenBrew injects into every execution context, iframes included.
  if (window.top !== window) return;
  if (window.__dflixLoader) return;
  window.__dflixLoader = true;

  var REPO = 'naweed-k/dflix-tv';
  var CDN = 'https://cdn.jsdelivr.net/gh/' + REPO + '@';

  function notice(text) {
    var add = function () {
      if (!document.body) { setTimeout(add, 100); return; }
      var el = document.createElement('div');
      el.textContent = 'DFLIX TV loader: ' + text;
      el.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483647;padding:12px 20px;' +
        'background:#5a1010;color:#fff;font:20px Arial,sans-serif';
      document.body.appendChild(el);
    };
    add();
  }

  function injectScript(src) {
    var parent = document.head || document.documentElement;
    if (!parent) { setTimeout(function () { injectScript(src); }, 50); return; }
    var s = document.createElement('script');
    s.src = src;
    s.onerror = function () { notice('could not load ' + src); };
    parent.appendChild(s);
  }

  function loadAt(ref) {
    return fetch(CDN + ref + '/package.json')
      .then(function (res) {
        if (!res.ok) throw new Error('package.json HTTP ' + res.status);
        return res.json();
      })
      .then(function (pkg) {
        if (!pkg.appEntry) throw new Error('no appEntry in package.json');
        injectScript(CDN + ref + '/' + pkg.appEntry);
      });
  }

  fetch('https://api.github.com/repos/' + REPO + '/commits/main', {
    headers: { Accept: 'application/vnd.github.sha' }
  })
    .then(function (res) {
      if (!res.ok) throw new Error('GitHub HTTP ' + res.status);
      return res.text();
    })
    .then(function (sha) {
      sha = sha.trim();
      if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('unexpected commit id');
      window.__dflixBuild = sha.slice(0, 7);
      return loadAt(sha);
    })
    .catch(function (e) {
      // GitHub unreachable or rate-limited: use the branch copy, which may lag behind.
      window.__dflixBuild = 'main (fallback: ' + e.message + ')';
      return loadAt('main').catch(function (e2) { notice(e2.message); });
    });
})();
