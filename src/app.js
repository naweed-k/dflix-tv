/* DFLIX TV app entry. scripts/build.js bundles this and everything it imports into
 * dist/app.js, which the loader injects (package.json "appEntry").
 *
 * The only TizenBrew-specific part of the app is in this file: running once in the top
 * frame (TizenBrew injects into every frame) and the move to /robots.txt. Screens and the
 * data layer don't know about TizenBrew, so they can move to a .wgt later (Route B).
 * Plain ES2017 (Chromium 76). */

import { createDflixClient } from './dflix/client.js';
import { h } from './ui/dom.js';
import { CSS } from './ui/styles.js';
import { createFocus } from './ui/focus.js';
import { createRouter } from './ui/router.js';
import { keyAction } from './ui/keys.js';
import { log } from './ui/log.js';
import { homeScreen } from './screens/home.js';
import { titleScreen, episodeCode } from './screens/title.js';
import { searchScreen } from './screens/search.js';
import { logScreen } from './screens/log.js';

var VERSION = 'phase2';

// The app runs on dflix.live/robots.txt: a plain text page, so dflix's own web app never
// loads underneath. A TV still on an older module setting starts on the home page instead;
// moving there re-runs the loader on the new page (TizenBrew injects on every page load).
var HOME_PATH = '/robots.txt';

function start() {
  if (location.hostname === 'dflix.live' && location.pathname !== HOME_PATH) {
    location.replace(HOME_PATH);
    return;
  }
  if (!document.body) { setTimeout(start, 50); return; }

  window.addEventListener('error', function (e) {
    log('error: ' + e.message + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : ''));
  });
  window.addEventListener('unhandledrejection', function (e) {
    log('unhandled: ' + (e.reason && e.reason.message ? e.reason.message : String(e.reason)));
  });

  // Take over the page: the text of robots.txt goes, our app comes in.
  document.title = 'DFLIX TV';
  while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
  var style = document.createElement('style');
  style.textContent = CSS;
  (document.head || document.documentElement).appendChild(style);
  var root = h('div', { id: 'dflix-app' });
  var toastEl = h('div.toast');
  document.body.appendChild(root);
  document.body.appendChild(toastEl);

  var focus = createFocus();
  var router = createRouter(root, focus);
  var toastTimer = null;

  var ctx = {
    build: window.__dflixBuild || 'dev',
    client: createDflixClient({
      sendBeacon: navigator.sendBeacon ? navigator.sendBeacon.bind(navigator) : null
    }),
    focus: focus,
    router: router,
    toast: function (text) {
      toastEl.textContent = text;
      toastEl.classList.add('on');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toastEl.classList.remove('on'); }, 3000);
    },
    openTitle: function (summary) { router.push(titleScreen(ctx, summary)); },
    openSearch: function () { router.push(searchScreen(ctx)); },
    openLog: function () { router.push(logScreen(ctx)); },
    // Phase 3 replaces this with the player.
    play: function (title, file) {
      var what = (title ? title.title : '') + (file && episodeCode(file) ? ' ' + episodeCode(file) : '');
      log('play requested: ' + what + ' (file ' + (file ? file.id : '?') + ')');
      ctx.toast('The player comes in Phase 3. (' + what + ')');
    }
  };

  window.addEventListener('keydown', function (e) {
    var action = keyAction(e.keyCode);
    var screen = router.top();
    if (screen && screen.onKey && screen.onKey(action, e)) {
      e.preventDefault();
      return;
    }
    if (!action) return;
    if (action === 'back') {
      // On the first screen, Back is left to the TV (it closes the app).
      if (router.back()) e.preventDefault();
      return;
    }
    e.preventDefault();
    if (action === 'ok') focus.select();
    else if (action === 'up' || action === 'down' || action === 'left' || action === 'right') focus.move(action);
  }, true);

  router.push(homeScreen(ctx));
  log('DFLIX TV ' + VERSION + ', build ' + ctx.build + ', on ' + location.pathname);
}

// TizenBrew injects into every frame, and may inject twice: run once, in the top frame.
if (window.top === window && !window.__dflixApp) {
  window.__dflixApp = true;
  start();
}
