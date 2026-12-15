/* DFLIX TV app entry. scripts/build.js bundles this and everything it imports into
 * dist/app.js, which the loader injects (package.json "appEntry").
 *
 * The only TizenBrew-specific parts of the app are this file (running once in the top frame,
 * since TizenBrew injects into every frame; the move to /robots.txt; the TV checks set-up)
 * and src/platform/. Screens and the data layer don't know about TizenBrew, so they can move
 * to a .wgt later (Route B).
 * Plain ES2017 (Chromium 76). */

import { createDflixClient } from './dflix/client.js';
import { h } from './ui/dom.js';
import { CSS } from './ui/styles.js';
import { createFocus } from './ui/focus.js';
import { createRouter } from './ui/router.js';
import { keyAction } from './ui/keys.js';
import { log, logLines, keepLog, previousRun } from './ui/log.js';
import { showFatal, bootNote } from './ui/fatal.js';
import { homeScreen } from './screens/home.js';
import { titleScreen, episodeCode } from './screens/title.js';
import { searchScreen } from './screens/search.js';
import { logScreen } from './screens/log.js';
import { checksScreen } from './screens/checks.js';
import { countLaunch, createMoveStats, createMarks } from './checks/recorders.js';
import { commitFromScriptUrl, createHelperClient } from './platform/helper.js';

var VERSION = 'phase2-checks';

// The URL this script was loaded from: .../dflix-tv@<commit>/dist/app.js on the TV. Only
// readable while the bundle first runs, so it is captured here, not in start().
var SCRIPT_SRC = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : '';

// TV checks round: the PC serves header-edited copies of A Galaxy Next Door (fileId 289359;
// audio 2 English, 3 Japanese) with npm run serve:tv (scripts/tvtest.js).
var PC_TEST_SERVER = 'http://192.168.0.103:8765';

function storageOrNull() {
  try {
    return window.localStorage || null;
  } catch (e) {
    return null; // disabled: the app runs without saved data
  }
}

function setUpChecks() {
  var storage = storageOrNull();
  var previous = previousRun(storage); // read before this run's lines replace it
  keepLog(storage);
  var commit = commitFromScriptUrl(SCRIPT_SRC);
  var helper = createHelperClient(function (url) { return fetch(url, { cache: 'no-store' }); });
  if (commit) {
    helper.load(commit).then(function (st) {
      log('helper: node ' + st.node + ', helper ' + (st.helper ? st.helper.slice(0, 7) : 'none') +
        (st.loadError ? ', ' + st.loadError : ''));
    }, function (e) {
      log(e.message);
    });
  } else {
    log('helper: not asked to load (no commit in the script URL: ' + (SCRIPT_SRC || 'none') + ')');
  }
  return {
    version: VERSION,
    launch: countLaunch(storage, Date.now()),
    moves: createMoveStats(),
    marks: createMarks(),
    previousRun: previous,
    helper: helper,
    commit: commit,
    audioUrl: function (mode) {
      return PC_TEST_SERVER + '/tvtest/audio/' + mode + '/289359?track=3';
    }
  };
}

// The app runs on dflix.live/robots.txt: a plain text page, so dflix's own web app never
// loads underneath. A TV still on an older module setting starts on the home page instead;
// moving there re-runs the loader on the new page (TizenBrew injects on every page load).
var HOME_PATH = '/robots.txt';

// Until the first screen is up, an error goes straight on screen (the log isn't visible yet).
var started = false;
var fatalBox = null;

function start() {
  if (location.hostname === 'dflix.live' && location.pathname !== HOME_PATH) {
    location.replace(HOME_PATH);
    return;
  }
  if (!document.body) { setTimeout(start, 50); return; }

  window.addEventListener('error', function (e) {
    log('error: ' + e.message + (e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : ''));
    if (!started && fatalBox) showFatal(fatalBox, e.error || e.message, logLines());
  });
  window.addEventListener('unhandledrejection', function (e) {
    log('unhandled: ' + (e.reason && e.reason.message ? e.reason.message : String(e.reason)));
    if (!started && fatalBox) showFatal(fatalBox, e.reason, logLines());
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
  var boot = bootNote();
  root.appendChild(boot);
  fatalBox = root;

  try {
    runApp(root, toastEl);
    started = true;
  } catch (e) {
    log('start failed: ' + (e && e.message ? e.message : String(e)));
    showFatal(root, e, logLines());
    return;
  }
  if (boot.parentNode) boot.parentNode.removeChild(boot);
}

/* Everything after the page take-over. start() shows any error from here on screen. */
function runApp(root, toastEl) {
  var checks = setUpChecks();
  var focus = createFocus();
  var router = createRouter(root, focus);
  var toastTimer = null;

  var ctx = {
    build: window.__dflixBuild || 'dev',
    checks: checks,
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
    openChecks: function () { router.push(checksScreen(ctx)); },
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
      else log('Back on Home: handed to the TV');
      return;
    }
    e.preventDefault();
    if (action === 'ok') focus.select();
    else if (action === 'up' || action === 'down' || action === 'left' || action === 'right') {
      // Key speed: from the key to the frame after the move is painted. Not counted on the
      // checks screen itself, where closing a test video can delay the next frame.
      var t0 = performance.now();
      var held = e.repeat;
      var timed = !screen || screen.name !== 'checks';
      focus.move(action);
      if (timed) {
        requestAnimationFrame(function () {
          setTimeout(function () { checks.moves.record(performance.now() - t0, held); }, 0);
        });
      }
    }
  }, true);

  router.push(homeScreen(ctx));
  log('DFLIX TV ' + VERSION + ', build ' + ctx.build + ', on ' + location.pathname +
    ', launch ' + checks.launch.count + (checks.launch.kept ? '' : ' (no saved data found)'));
}

// TizenBrew injects into every frame, and may inject twice: run once, in the top frame.
if (window.top === window && !window.__dflixApp) {
  window.__dflixApp = true;
  start();
}
