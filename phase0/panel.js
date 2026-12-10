/* DFLIX TV, Phase 0 platform test panel.
 * TizenBrew injects this into dflix.live. Plain ES2017 for Chromium 76, no build step.
 * Throwaway: the real app replaces it after Phase 0.
 */
(function () {
  'use strict';

  var VERSION = 'phase0 v4';

  // TizenBrew injects into every execution context, iframes included.
  if (window.top !== window) return;
  if (window.__dflixPhase0) return;
  window.__dflixPhase0 = true;

  // Picked from the PC on 2026-12-10 by reading each file's first 256 KB.
  var FILES = [
    { id: 358000, title: '1492: Conquest of Paradise', kind: 'MP4 H.264' },
    { id: 269919, title: "A Good Girl's Guide to Murder", kind: 'MKV HEVC + AAC' },
    { id: 87979, title: '15 August', kind: 'MKV H.264 + 2x AC3' },
    { id: 362517, title: 'Adbhut', kind: 'MKV H.264 + E-AC3' },
    { id: 289359, title: 'A Galaxy Next Door', kind: 'MKV HEVC + 2x AAC' },
    { id: 351432, title: 'A Little Princess', kind: 'MKV H.264 + FLAC (expect silence)' }
  ];

  // Listen test: untimed track-switch check, started 10 minutes in (dialogue).
  // A Galaxy Next Door: track 1 is English, track 2 Japanese (read from its header).
  var LISTEN = [
    { id: 289359, question: 'A Galaxy Next Door should start in JAPANESE (track 2). LEFT/RIGHT restarts in the other language. Does the language follow the track?', tracks: true }
  ];

  var KEY_NAMES = ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaStop',
    'MediaFastForward', 'MediaRewind', 'MediaTrackNext', 'MediaTrackPrevious'];

  // ---------- saved results (localStorage is per origin, so it survives reloads) ----------

  var STORE = 'dflixPhase0';
  var R = loadResults();

  function freshResults() {
    return { files: {}, contexts: {}, keysSeen: {}, keyReg: '', ntfy: { received: 0, last: '' }, screensaver: null };
  }
  function loadResults() {
    try {
      var r = JSON.parse(localStorage.getItem(STORE));
      return r && r.files ? r : freshResults();
    } catch (e) {
      return freshResults();
    }
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(R)); } catch (e) { log('Could not save: ' + e.message); }
  }

  // ---------- small helpers ----------

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function stamp() { return new Date().toTimeString().slice(0, 8); }
  function secs(t0) { return ((Date.now() - t0) / 1000).toFixed(1) + ' s'; }
  function sleep(ms) { return new Promise(function (res) { setTimeout(res, ms); }); }
  function kb(n) { return typeof n === 'number' ? Math.round(n / 1024) + ' KB' : 'n/a'; }
  function errText(v) {
    if (!v.error) return '';
    return 'code ' + v.error.code + (v.error.message ? ': ' + v.error.message : '');
  }
  function onPlainAddress() { return location.pathname === '/robots.txt'; }

  // Resolves with the first of the named events, or 'timeout'.
  function waitFor(el, names, ms) {
    return new Promise(function (resolve) {
      var finished = false;
      var handlers = {};
      var timer = setTimeout(function () { finish('timeout'); }, ms);
      function finish(name) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        names.forEach(function (n) { el.removeEventListener(n, handlers[n]); });
        resolve(name);
      }
      names.forEach(function (n) {
        handlers[n] = function () { finish(n); };
        el.addEventListener(n, handlers[n]);
      });
    });
  }

  // ---------- on-screen log (the TV shows no console) ----------

  var logLines = [];
  function log(msg) {
    logLines.push(stamp() + '  ' + msg);
    if (logLines.length > 9) logLines.shift();
    var el = document.getElementById('p0-log');
    if (el) el.innerHTML = logLines.map(esc).join('<br>');
  }
  window.addEventListener('error', function (e) {
    log('JS error: ' + e.message + (e.lineno ? ' (line ' + e.lineno + ')' : ''));
  });
  window.addEventListener('unhandledrejection', function (e) {
    log('Promise error: ' + (e.reason && e.reason.message ? e.reason.message : e.reason));
  });

  // ---------- questions answered with UP / DOWN ----------

  var pending = null;
  var statusText = 'Press OK on the first line to start.';

  function setStatus(text) {
    statusText = text;
    renderPrompt();
  }
  // ms = 0 waits for an answer forever; otherwise '?' after ms.
  function ask(text, ms) {
    return new Promise(function (resolve) {
      var q = { text: text, finish: null };
      var timer = ms ? setTimeout(function () { q.finish('?'); }, ms) : null;
      q.finish = function (answer) {
        if (pending !== q) return;
        pending = null;
        if (timer) clearTimeout(timer);
        renderPrompt();
        resolve(answer);
      };
      pending = q;
      renderPrompt();
    });
  }

  // ---------- playback tests ----------

  var video = null;
  var busy = false;

  function stopVideo() {
    video.pause();
    video.removeAttribute('src');
    video.load();
  }

  async function testFile(f) {
    var r = { when: stamp() };
    R.files[f.id] = r;
    render();
    setStatus('Testing ' + f.title + ' (' + f.kind + ')');
    var v = video;
    var t0 = Date.now();
    v.src = '/api/stream/' + f.id;
    var first = waitFor(v, ['canplay', 'error'], 30000);
    var p = v.play();
    if (p && p.catch) p.catch(function (e) { log('play(): ' + e.name + ' ' + e.message); });
    var ev = await first;
    if (ev !== 'canplay') {
      r.load = ev === 'error' ? 'error ' + errText(v) : 'no (nothing after 30 s)';
      finishFile();
      return;
    }
    r.load = 'yes, ' + secs(t0);
    r.picture = v.videoWidth ? v.videoWidth + 'x' + v.videoHeight : 'no size';

    var answer = ask('Can you hear sound from ' + f.title + '?', 25000);
    await sleep(8000);
    r.decoded = kb(v.webkitAudioDecodedByteCount);
    r.frames = typeof v.webkitDecodedFrameCount === 'number' ? v.webkitDecodedFrameCount : 'n/a';
    r.sound = await answer;
    save();
    render();

    var tracks = v.audioTracks;
    if (!tracks) {
      r.tracks = 'no API';
    } else {
      r.tracks = String(tracks.length);
      if (tracks.length > 1) {
        var i;
        for (i = 0; i < tracks.length; i++) tracks[i].enabled = (i === 1);
        await sleep(1500);
        if (v.error) log('After track switch: ' + errText(v));
        r.trackSwitch = await ask('Switched to audio track 2. Did the language or sound change?', 25000);
        for (i = 0; i < tracks.length; i++) tracks[i].enabled = (i === 0);
      }
    }
    save();
    render();

    if (isFinite(v.duration) && v.duration > 60) {
      var target = Math.floor(v.duration / 2);
      var ts = Date.now();
      v.currentTime = target;
      var s = await waitFor(v, ['seeked', 'error'], 25000);
      var took = secs(ts);
      await sleep(3000);
      if (s === 'seeked' && v.currentTime > target + 0.5) r.seek = 'yes, ' + took;
      else if (s === 'error') r.seek = 'error ' + errText(v);
      else r.seek = 'no (' + s + ', at ' + v.currentTime.toFixed(0) + ' s)';
    } else {
      r.seek = 'no duration';
    }
    finishFile();
  }

  function finishFile() {
    stopVideo();
    save();
    render();
  }

  async function runAll() {
    if (busy) return;
    busy = true;
    for (var i = 0; i < FILES.length; i++) {
      try {
        await testFile(FILES[i]);
      } catch (e) {
        log('Test error: ' + e.message);
      }
    }
    busy = false;
    setStatus('Playback tests done. Photograph this screen.');
  }

  // Listen test. Switching audioTracks mid-play had no effect on the TV (v3),
  // so this picks the track BEFORE playback starts: load the file, wait for
  // its metadata, enable only the chosen track, seek, then play. LEFT/RIGHT
  // restarts the file at the same moment on the other track.
  var listenTrack = -1;
  var listenId = 0;
  var restarting = false;

  async function playOnTrack(id, index, at) {
    var v = video;
    v.pause();
    v.src = '/api/stream/' + id;
    var ev = await waitFor(v, ['loadedmetadata', 'error'], 30000);
    if (ev !== 'loadedmetadata') {
      log('Track restart failed: ' + ev + ' ' + errText(v));
      return false;
    }
    var tracks = v.audioTracks;
    var n = tracks ? tracks.length : 0;
    listenTrack = n ? (index + n) % n : -1;
    for (var i = 0; i < n; i++) tracks[i].enabled = (i === listenTrack);
    if (at && isFinite(v.duration) && v.duration > at + 30) v.currentTime = at;
    var p = v.play();
    if (p && p.catch) p.catch(function (e) { log('play(): ' + e.name); });
    log('Started on audio track ' + (listenTrack + 1) + ' of ' + n + ' at ' + Math.round(at || 0) + ' s');
    if (pending) {
      pending.note = 'Now on audio track ' + (listenTrack + 1) + ' of ' + n +
        ', chosen before playing. LEFT/RIGHT restarts on the other track.';
      renderPrompt();
    }
    return true;
  }

  async function switchByRestart(delta) {
    if (restarting || listenTrack < 0) return;
    restarting = true;
    try {
      await playOnTrack(listenId, listenTrack + delta, video.currentTime);
    } finally {
      restarting = false;
    }
  }

  async function runListen() {
    if (busy) return;
    busy = true;
    for (var n = 0; n < LISTEN.length; n++) {
      var item = LISTEN[n];
      var r = R.files[item.id] || {};
      R.files[item.id] = r;
      setStatus('Loading ' + item.question);
      listenId = item.id;
      var answer = ask(item.question, 0);
      // Start on track 2 (Japanese) so the very first sound answers the question.
      if (!(await playOnTrack(item.id, 1, 600))) {
        pending.finish('failed to load');
      }
      var a = await answer;
      r.trackSwitch = a + ' (before play)';
      listenTrack = -1;
      listenId = 0;
      stopVideo();
      save();
      render();
    }
    busy = false;
    setStatus('Listen test done. Photograph this screen.');
  }

  async function runScreensaver() {
    if (busy) return;
    busy = true;
    var r = { start: stamp(), pauses: 0, hidden: 0 };
    R.screensaver = r;
    var v = video;
    function onPause() { r.pauses++; }
    function onVis() { if (document.hidden) r.hidden++; }
    v.addEventListener('pause', onPause);
    document.addEventListener('visibilitychange', onVis);
    v.src = '/api/stream/' + FILES[0].id;
    var p = v.play();
    if (p && p.catch) p.catch(function (e) { log('play(): ' + e.name); });
    var end = Date.now() + 20 * 60 * 1000;
    var last = 0;
    var stalls = 0;
    while (Date.now() < end) {
      setStatus('Screensaver test: ' + Math.ceil((end - Date.now()) / 60000) + ' min left. Watch whether the screen dims.');
      await sleep(15000);
      if (v.currentTime <= last + 1) stalls++;
      last = v.currentTime;
    }
    v.removeEventListener('pause', onPause);
    document.removeEventListener('visibilitychange', onVis);
    r.played = Math.round(last / 60) + ' min';
    r.stalls = stalls;
    save();
    r.dimmed = await ask('Did the screen dim or a screensaver appear during the test?', 0);
    stopVideo();
    busy = false;
    save();
    render();
    setStatus('Screensaver test done.');
  }

  function switchAddress() {
    if (busy) return;
    location.href = onPlainAddress() ? '/' : '/robots.txt';
  }

  async function clearAll() {
    if (busy) return;
    var a = await ask('Clear all saved results?', 15000);
    if (a !== 'yes') return;
    R = freshResults();
    save();
    recordContext();
    registerKeys();
    render();
  }

  // ---------- page context, device APIs, keys, ntfy ----------

  function recordContext() {
    var ctx = {
      at: stamp(),
      dflixApp: document.querySelector('script[src*="/_next/"]') ? 'yes' : 'no',
      tizen: typeof window.tizen,
      webapis: typeof window.webapis,
      api: 'checking'
    };
    R.contexts[location.pathname] = ctx;
    fetch('/api/title-info/30825')
      .then(function (res) { return res.json(); })
      .then(function (j) { ctx.api = 'ok (' + j.seasons + ' season, ' + j.episodes + ' episodes)'; })
      .catch(function (e) { ctx.api = 'failed: ' + e.message; })
      .then(function () { save(); render(); });
  }

  function registerKeys() {
    try {
      if (window.tizen && window.tizen.tvinputdevice) {
        var ok = 0;
        KEY_NAMES.forEach(function (k) {
          try { window.tizen.tvinputdevice.registerKey(k); ok++; } catch (e) { /* key not on this TV */ }
        });
        R.keyReg = 'yes, ' + ok + ' of ' + KEY_NAMES.length + ' via tizen API';
      } else {
        R.keyReg = 'no tizen API here (TizenBrew registers from package.json)';
      }
    } catch (e) {
      R.keyReg = 'error: ' + e.message;
    }
  }

  var ntfyStatus = 'not started';
  var topic = '';
  function startNtfy() {
    topic = localStorage.getItem('dflixTopic') || '';
    if (!topic) {
      var bytes = new Uint8Array(5);
      window.crypto.getRandomValues(bytes);
      topic = 'dflix-' + Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
      localStorage.setItem('dflixTopic', topic);
    }
    try {
      var es = new EventSource('https://ntfy.sh/' + topic + '/sse');
      ntfyStatus = 'connecting';
      es.onopen = function () { ntfyStatus = 'connected'; renderNtfy(); };
      es.onerror = function () { ntfyStatus = 'error, retrying'; renderNtfy(); };
      es.onmessage = function (ev) {
        var m;
        try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (m.event !== 'message') return;
        R.ntfy.received++;
        R.ntfy.last = stamp() + ' ' + (m.message || '');
        log('ntfy: ' + (m.message || ''));
        save();
        renderNtfy();
        render();
      };
    } catch (e) {
      ntfyStatus = 'failed: ' + e.message;
    }
  }

  // ---------- keys ----------

  var MENU = [
    { label: function () { return 'Run the 6 playback tests'; }, run: runAll },
    { label: function () { return 'Listen test: switch English / Japanese, no time limit'; }, run: runListen },
    { label: function () { return 'Start the 20-minute screensaver test'; }, run: runScreensaver },
    { label: function () { return onPlainAddress() ? 'Reload on the dflix home page' : 'Reload on a plain dflix address (/robots.txt)'; }, run: switchAddress },
    { label: function () { return 'Clear all saved results'; }, run: clearAll }
  ];
  var menuIndex = 0;

  function onKey(e) {
    var code = e.keyCode;
    R.keysSeen[code] = e.key || '(no name)';
    save();
    renderKeys();
    if (code === 10009) return; // Back: leave it to the TV
    e.preventDefault();
    e.stopImmediatePropagation();

    if (pending) {
      if (code === 38) pending.finish('yes');
      else if (code === 40) pending.finish('no');
      else if (listenTrack >= 0 && code === 37) switchByRestart(-1);
      else if (listenTrack >= 0 && code === 39) switchByRestart(1);
      return;
    }
    if (code === 38) { menuIndex = (menuIndex + MENU.length - 1) % MENU.length; renderMenu(); }
    else if (code === 40) { menuIndex = (menuIndex + 1) % MENU.length; renderMenu(); }
    else if (code === 13) { MENU[menuIndex].run(); }
    else if (code === 10252 || code === 415 || code === 19) {
      if (video.src) { if (video.paused) video.play(); else video.pause(); }
    }
  }

  // ---------- drawing ----------

  var CSS = [
    '#dflix-p0{position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2147483647;background:#101014;color:#eee;',
    'font:1.05vw/1.35 Arial,Helvetica,sans-serif;display:grid;grid-template-columns:36vw 1fr;grid-gap:1.2vw;padding:1.2vw;box-sizing:border-box;overflow:hidden;text-align:left}',
    '#dflix-p0 *{box-sizing:border-box;margin:0;padding:0;font:inherit;color:inherit;letter-spacing:normal}',
    '#dflix-p0 video{width:100%;height:20.25vw;background:#000;display:block}',
    '#dflix-p0 h1{font-size:1.5vw;font-weight:bold;margin-bottom:.4vw}',
    '#dflix-p0 h2{font-size:1.1vw;font-weight:bold;color:#9ab;margin:.8vw 0 .3vw}',
    '#dflix-p0 .box{background:#1c1c24;padding:.6vw .8vw;margin-top:.6vw;border-radius:.3vw}',
    '#dflix-p0 .q{background:#5a4300;font-weight:bold}',
    '#dflix-p0 .menu div{padding:.3vw .6vw;border:.15vw solid transparent;border-radius:.3vw}',
    '#dflix-p0 .menu .f{border-color:#4cf;background:#123}',
    '#dflix-p0 table{border-collapse:collapse;width:100%}',
    '#dflix-p0 td,#dflix-p0 th{border:1px solid #333;padding:.25vw .4vw;vertical-align:top}',
    '#dflix-p0 th{background:#22232c;font-weight:bold}',
    '#dflix-p0 .ok{background:#16351c}',
    '#dflix-p0 .bad{background:#4a1a1a}',
    '#dflix-p0 .small{font-size:.85vw;color:#aab}',
    '#dflix-p0 #p0-log{font-family:monospace;font-size:.8vw;color:#aab}'
  ].join('');

  var root = null;

  function mount() {
    root = document.createElement('div');
    root.id = 'dflix-p0';
    root.innerHTML =
      '<style>' + CSS + '</style>' +
      '<div>' +
      '  <video id="p0-video" playsinline></video>' +
      '  <div id="p0-prompt" class="box"></div>' +
      '  <div id="p0-menu" class="box menu"></div>' +
      '  <div id="p0-ntfy" class="box"></div>' +
      '  <div class="box"><div id="p0-log"></div></div>' +
      '</div>' +
      '<div>' +
      '  <h1>DFLIX TV: Phase 0 test</h1>' +
      '  <div id="p0-env" class="small"></div>' +
      '  <div id="p0-results"></div>' +
      '</div>';
    document.body.appendChild(root);
    document.documentElement.style.overflow = 'hidden';
    video = document.getElementById('p0-video');
    ['waiting', 'stalled', 'error'].forEach(function (n) {
      video.addEventListener(n, function () { log('video ' + n + (n === 'error' ? ': ' + errText(video) : '')); });
    });
  }

  // dflix's own app may re-render the page or start its own video underneath.
  function keepOnTop() {
    if (root && !document.body.contains(root)) {
      document.body.appendChild(root);
      log('Panel was removed by the page; put it back');
    }
    var vids = document.querySelectorAll('video');
    for (var i = 0; i < vids.length; i++) {
      if (vids[i] !== video && !vids[i].paused) { vids[i].pause(); vids[i].muted = true; }
    }
  }

  function renderPrompt() {
    var el = document.getElementById('p0-prompt');
    if (!el) return;
    if (pending) {
      el.className = 'box q';
      el.innerHTML = esc(pending.text) + (pending.note ? '<br>' + esc(pending.note) : '') + '<br>UP = yes &nbsp; DOWN = no';
    } else {
      el.className = 'box';
      el.innerHTML = esc(statusText);
    }
  }

  function renderMenu() {
    var el = document.getElementById('p0-menu');
    if (!el) return;
    el.innerHTML = MENU.map(function (m, i) {
      return '<div class="' + (i === menuIndex ? 'f' : '') + '">' + esc(m.label()) + '</div>';
    }).join('') + '<div class="small">UP/DOWN to move, OK to choose. Play/Pause key pauses the video.</div>';
  }

  function renderNtfy() {
    var el = document.getElementById('p0-ntfy');
    if (!el) return;
    el.innerHTML = '<b>Phone test:</b> on your phone open <b>ntfy.sh/' + esc(topic) + '</b> and send any message.' +
      '<br>Status: ' + esc(ntfyStatus) + '. Received: ' + R.ntfy.received +
      (R.ntfy.last ? '<br>Last: ' + esc(R.ntfy.last) : '');
  }

  function renderKeys() {
    var el = document.getElementById('p0-keys');
    if (!el) return;
    var codes = Object.keys(R.keysSeen);
    el.innerHTML = codes.length
      ? codes.map(function (c) { return esc(R.keysSeen[c]) + ' (' + c + ')'; }).join(', ')
      : 'Press every button on the remote once.';
  }

  function cell(v) {
    var s = (v === undefined || v === null || v === '') ? '-' : String(v);
    var cls = /^(yes|ok)/.test(s) ? 'ok' : (/^(no|error|failed)/.test(s) ? 'bad' : '');
    return '<td class="' + cls + '">' + esc(s) + '</td>';
  }

  function render() {
    renderPrompt();
    renderMenu();
    renderNtfy();

    var env = document.getElementById('p0-env');
    if (env) {
      var chrome = (navigator.userAgent.match(/Chrome\/([\d.]+)/) || [])[1] || 'unknown';
      env.innerHTML = esc(VERSION) + ' &middot; build ' + esc(window.__dflixBuild || 'no loader') + ' &middot; page ' + esc(location.pathname) + ' &middot; Chromium ' + esc(chrome) +
        ' &middot; ' + window.innerWidth + 'x' + window.innerHeight + ' &middot; ' + stamp();
    }

    var el = document.getElementById('p0-results');
    if (!el) return;

    var rows = FILES.map(function (f) {
      var r = R.files[f.id] || {};
      return '<tr><td>' + esc(f.title) + '<br><span class="small">' + esc(f.kind) + ' &middot; ' + f.id + '</span></td>' +
        cell(r.load) + cell(r.picture) + cell(r.sound) +
        cell(r.decoded === undefined ? '' : r.decoded + ' / ' + r.frames + ' fr') +
        cell(r.seek) + cell(r.tracks) + cell(r.trackSwitch) + '</tr>';
    }).join('');

    var ctxRows = ['/', '/robots.txt'].map(function (path) {
      var c = R.contexts[path];
      if (!c) return '<tr><td>' + esc(path) + '</td>' + cell('not run yet') + cell('') + cell('') + cell('') + '</tr>';
      return '<tr><td>' + esc(path) + '</td>' + cell('yes, ' + c.at) + cell(c.api) +
        '<td>' + esc(c.dflixApp) + '</td><td>tizen: ' + esc(c.tizen) + ', webapis: ' + esc(c.webapis) + '</td></tr>';
    }).join('');

    var ss = R.screensaver;
    var ssText = !ss ? 'not run yet'
      : 'started ' + ss.start + ', played ' + (ss.played || '...') + ', stalls ' + (ss.stalls === undefined ? '...' : ss.stalls) +
        ', pauses ' + ss.pauses + ', hidden ' + ss.hidden + ', screen dimmed: ' + (ss.dimmed || '...');

    el.innerHTML =
      '<h2>Playback</h2>' +
      '<table><tr><th>File</th><th>Loads</th><th>Picture</th><th>You heard sound</th><th>Audio decoded</th>' +
      '<th>Seek to middle</th><th>Audio tracks</th><th>Track 2 works</th></tr>' + rows + '</table>' +
      '<h2>Where the script ran</h2>' +
      '<table><tr><th>Address</th><th>Script ran</th><th>dflix API</th><th>dflix app underneath</th><th>Device APIs</th></tr>' + ctxRows + '</table>' +
      '<h2>Remote keys seen</h2><div id="p0-keys" class="box"></div>' +
      '<div class="small" style="margin-top:.3vw">Key registration: ' + esc(R.keyReg) + '</div>' +
      '<h2>Screensaver (20 min)</h2><div class="box">' + esc(ssText) + '</div>';
    renderKeys();
  }

  // ---------- start ----------

  function boot() {
    if (!document.body) { setTimeout(boot, 100); return; }
    mount();
    recordContext();
    registerKeys();
    save();
    startNtfy();
    window.addEventListener('keydown', onKey, true);
    render();
    log('Panel ready (' + VERSION + ') on ' + location.pathname);
    setInterval(keepOnTop, 2000);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
