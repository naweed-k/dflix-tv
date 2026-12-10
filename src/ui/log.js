/* The on-screen log. The TV shows no console (CLAUDE.md), so everything worth knowing goes
 * here; the Log screen shows it. Keeps the last 300 lines. */

var MAX = 300;
var lines = [];
var listeners = [];

function stamp() {
  var d = new Date();
  function two(n) { return (n < 10 ? '0' : '') + n; }
  return two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds());
}

export function log(message) {
  var line = stamp() + ' ' + message;
  lines.push(line);
  if (lines.length > MAX) lines.shift();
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
