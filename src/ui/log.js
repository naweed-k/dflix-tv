/* The on-screen log. The TV shows no console (CLAUDE.md), so everything worth knowing goes
 * here; the Log screen shows it. Keeps the last 300 lines. With keepLog(storage), the last
 * KEEP lines are also saved, so the next launch can show how this one ended (previousRun). */

var MAX = 300;
var KEEP = 50;
var KEY = 'dflixtv.log';
var lines = [];
var listeners = [];
var kept = null; // the storage lines are saved to, once keepLog is called

function stamp() {
  var d = new Date();
  function two(n) { return (n < 10 ? '0' : '') + n; }
  return two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds());
}

export function log(message) {
  var line = stamp() + ' ' + message;
  lines.push(line);
  if (lines.length > MAX) lines.shift();
  if (kept) {
    try { kept.setItem(KEY, JSON.stringify(lines.slice(-KEEP))); } catch (e) { /* full or disabled */ }
  }
  listeners.forEach(function (fn) {
    try { fn(line); } catch (e) { /* a broken listener must not break logging */ }
  });
}

export function logLines() {
  return lines.slice();
}

export function onLog(fn) {
  listeners.push(fn);
}

/* From now on, every log line also saves the last KEEP lines to storage (may be null). */
export function keepLog(storage) {
  kept = storage || null;
}

/* The lines the previous run saved. Read it before this run logs anything after keepLog. */
export function previousRun(storage) {
  try {
    var saved = storage ? JSON.parse(storage.getItem(KEY) || '[]') : [];
    return Array.isArray(saved) ? saved.map(String) : [];
  } catch (e) {
    return [];
  }
}
