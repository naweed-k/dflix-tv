/* TV checks: one table to photograph, answering the open questions before Phase 3 (key speed,
 * Home load time, saved data across a restart, how the last run ended, the helper on the TV,
 * the audio-language trick, the screensaver). Buttons run the checks that need a press.
 * ctx.checks comes from src/app.js: {version, launch, moves, marks, previousRun, helper,
 * commit, audioUrl(mode)}. Results stay in ctx.checks.results while the app runs. */

import { h, clear } from '../ui/dom.js';
import { log } from '../ui/log.js';

var AUDIO_MODES = [
  ['original', 'Original'],
  ['first', 'Japanese first'],
  ['default', 'Japanese default'],
  ['both', 'Japanese first + default']
];
var SCREENSAVER_FILE = 358000; // MP4 H.264, from Phase 0

function ms(n) {
  return Math.round(n) + ' ms';
}

function two(n) {
  return (n < 10 ? '0' : '') + n;
}

export function clock(seconds) {
  var s = Math.max(0, Math.floor(seconds || 0));
  return Math.floor(s / 60) + ':' + two(s % 60);
}

function dateText(t) {
  var d = new Date(t);
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' +
    two(d.getHours()) + ':' + two(d.getMinutes());
}

function probeText(name, r) {
  if (!r) return name + ': no answer';
  if (r.ok) return name + ': ok, ' + r.status + ', ' + r.bytes + ' bytes in ' + ms(r.ms);
  return name + ': failed' + (r.status ? ', ' + r.status : '') + ', ' + r.bytes + ' bytes' +
    (r.error ? ', ' + r.error : '') + (typeof r.ms === 'number' ? ' (' + ms(r.ms) + ')' : '');
}

/* The table: [{name, value}], every value a readable string, even with nothing measured. */
export function checkRows(state) {
  var s = state || {};
  var rows = [];
  function add(name, value) { rows.push({ name: name, value: value }); }

  add('Build', (s.version || 'unknown version') + ', build ' + (s.build || 'unknown'));

  var m = s.moves;
  if (m && m.count) {
    add('Key speed', 'avg ' + ms(m.avg) + ', worst ' + ms(m.worst) + ' over ' + m.count + ' moves' +
      (m.heldCount ? '; held keys: avg ' + ms(m.heldAvg) + ' over ' + m.heldCount : '; no held keys yet'));
  } else {
    add('Key speed', 'not measured yet (move around Home, hold an arrow too)');
  }

  if (s.home) {
    var d = s.home.detail || {};
    add('Home load', (s.home.ms / 1000).toFixed(1) + ' s' +
      (typeof s.home.pageMs === 'number' ? ' (' + (s.home.pageMs / 1000).toFixed(1) + ' s since the page started)' : '') +
      ', ' + (d.rows || 0) + ' rows, ' + (d.cards || 0) + ' cards');
  } else {
    add('Home load', 'not measured yet');
  }

  var l = s.launch;
  if (l && l.kept) add('Saved data', 'launch ' + l.count + ', kept since ' + dateText(l.firstMs));
  else if (l) add('Saved data', 'launch ' + l.count + ': nothing saved before (restart the TV, open again)');
  else add('Saved data', 'not measured yet');

  var prev = s.previousRun || [];
  add('Last run ended with', prev.length ? prev.slice(-3).join('  |  ') : 'no earlier run saved');

  var hs = s.helper || {};
  if (hs.status) {
    add('Helper', 'node ' + (hs.status.node || 'unknown') + ', helper ' +
      (hs.status.helper ? hs.status.helper.slice(0, 7) : 'not loaded') +
      (hs.status.loadError ? ', ' + hs.status.loadError : ''));
  } else {
    add('Helper', hs.error || 'not reachable');
  }

  var p = s.probe || {};
  if (p.running) add('Helper probe', 'probing… (up to 40 s)');
  else if (p.result) add('Helper probe', probeText('TV certificates', p.result.default) + '; ' +
    probeText('bundled ISRG Root X1', p.result.bundled));
  else if (p.error) add('Helper probe', p.error);
  else add('Helper probe', 'not measured yet (press Probe helper)');

  var audio = s.audio || {};
  var done = AUDIO_MODES.filter(function (am) { return audio[am[0]]; });
  add('Audio test', done.length ? done.map(function (am) { return am[1] + ': ' + audio[am[0]]; }).join('  |  ')
    : 'not measured yet (play each version and listen)');

  add('Screensaver', s.screensaver || 'not run yet (play it for 20 minutes, watch the TV)');
  return rows;
}

function trackList(video) {
  var list = video.audioTracks;
  if (!list) return 'audioTracks missing';
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var t = list[i];
    out.push((t.language || '?') + (t.label ? ' "' + t.label + '"' : '') + (t.enabled ? ' (on)' : ''));
  }
  return out.length ? out.join(', ') : 'no audio tracks listed';
}

function audioBytes(video) {
  var n = video.webkitAudioDecodedByteCount;
  if (typeof n !== 'number') return 'decoded audio n/a';
  return 'decoded audio ' + (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB');
}

export function checksScreen(ctx) {
  var checks = ctx.checks;
  var results = checks.results = checks.results || {
    helper: {}, probe: {}, audio: {}, screensaver: null
  };
  var table = h('table.checks-table');
  var overlay = null; // the open video, if any
  var alive = true;

  function state() {
    return {
      version: checks.version,
      build: ctx.build,
      launch: checks.launch,
      moves: checks.moves.summary(),
      home: checks.marks.get('home'),
      previousRun: checks.previousRun,
      helper: results.helper,
      probe: results.probe,
      audio: results.audio,
      screensaver: results.screensaver
    };
  }

  function refresh() {
    if (!alive) return;
    clear(table);
    checkRows(state()).forEach(function (r) {
      table.appendChild(h('tr', null, [h('th', { text: r.name }), h('td', { text: r.value })]));
    });
  }

  function askHelper() {
    return checks.helper.status().then(function (st) {
      results.helper = { status: st };
    }, function (e) {
      results.helper = { error: e.message };
    }).then(refresh);
  }

  function probe() {
    if (results.probe.running) return;
    results.probe = { running: true };
    refresh();
    checks.helper.probe().then(function (r) {
      results.probe = { result: r };
      log('helper probe: ' + JSON.stringify(r));
    }, function (e) {
      results.probe = { error: e.message };
      log('helper probe failed: ' + e.message);
    }).then(askHelper);
  }

  /* A full-screen video. The line under it is prompt + describe(video, secondsOpen); Back
   * closes it and passes describe's last line (or the error) to onClose. */
  function openVideo(src, loop, prompt, describe, onClose) {
    var video = h('video', { autoplay: true });
    video.loop = loop;
    var text = h('div.checks-info');
    var box = h('div.checks-video', null, [video, text]);
    var started = Date.now();
    var error = null;
    function line() {
      return error ? 'error: ' + error : describe(video, (Date.now() - started) / 1000);
    }
    function update() { text.textContent = prompt + ' · ' + line() + '   (Back to close)'; }
    video.addEventListener('error', function () {
      var e = video.error;
      error = 'MediaError ' + (e ? e.code : '?') + (e && e.message ? ' ' + e.message : '');
      log('video error (' + src + '): ' + error);
      update();
    });
    var timer = setInterval(update, 1000);
    el.appendChild(box);
    video.src = src;
    update();
    overlay = {
      close: function () {
        clearInterval(timer);
        var last = line();
        video.pause();
        video.removeAttribute('src');
        video.load();
        if (box.parentNode) box.parentNode.removeChild(box);
        overlay = null;
        onClose(last);
        refresh();
      }
    };
  }

  function playAudio(mode, label) {
    var src = checks.audioUrl(mode);
    log('audio test ' + label + ': ' + src);
    openVideo(src, false, label + ' · listen: English or Japanese?', function (video) {
      return 'tracks: ' + trackList(video) + ' · ' + audioBytes(video) + ' · ' +
        clock(video.currentTime || 0) + ' played';
    }, function (last) {
      results.audio[mode] = last;
      log('audio test ' + label + ' closed: ' + last);
    });
  }

  function screensaver() {
    log('screensaver test started');
    openVideo(ctx.client.streamUrl(SCREENSAVER_FILE), true,
      'Screensaver test: does the TV dim or start its screensaver?', function (video, sec) {
        return 'ran ' + clock(sec);
      }, function (last) {
        results.screensaver = last;
        log('screensaver test closed: ' + last);
      });
  }

  var buttons = [h('div.btn', { text: 'Probe helper', select: probe })]
    .concat(AUDIO_MODES.map(function (am) {
      return h('div.btn', { text: am[1], select: function () { playAudio(am[0], am[1]); } });
    }))
    .concat([h('div.btn', { text: 'Screensaver test', select: screensaver })]);

  var el = h('div.screen.checks-screen', null, [
    h('div.topbar', null, [
      h('div.brand', null, ['TV checks']),
      h('div.build', { text: 'photograph this table' })
    ]),
    h('div.checks-buttons', null, buttons),
    table
  ]);

  refresh();
  return {
    name: 'checks',
    el: el,
    firstFocus: function () { return buttons[0]; },
    onShow: function () { refresh(); askHelper(); },
    onKey: function (action) {
      if (!overlay) return false;
      if (action === 'back') overlay.close();
      return true; // the video is full screen: no moving focus behind it
    },
    destroy: function () {
      if (overlay) overlay.close();
      alive = false;
    }
  };
}
