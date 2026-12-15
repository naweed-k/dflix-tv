/* What the TV shows when the app fails before its first screen appears. The TV has no console,
 * and the on-screen log lives on a screen that may never appear, so the error goes straight on
 * screen, in big text. Inline styles, so it shows even if our CSS never loaded. Plain ES2017. */

var KEEP_LINES = 8;

/* The text to show: what failed, where (file:line:column from the stack), and the last log lines. */
export function fatalText(error, lines) {
  var message = error && error.message ? error.message
    : (error === null || error === undefined ? 'unknown error' : String(error));
  var where = '';
  var stack = error && typeof error.stack === 'string' ? error.stack : '';
  var m = /([\w.-]+\.js:\d+:\d+)/.exec(stack);
  if (m) where = '\nat ' + m[1];
  var last = (lines || []).slice(-KEEP_LINES);
  return 'DFLIX TV could not start.\n\n' + message + where +
    (last.length ? '\n\nLast log lines:\n' + last.join('\n') : '');
}

export function showFatal(container, error, lines) {
  while (container.firstChild) container.removeChild(container.firstChild);
  var box = document.createElement('pre');
  box.style.cssText = 'position:absolute;left:5%;right:5%;top:6%;margin:0;color:#ff8a80;' +
    'font:28px/1.4 Consolas,monospace;white-space:pre-wrap;word-break:break-word';
  box.textContent = fatalText(error, lines);
  container.appendChild(box);
}

/* "Starting DFLIX TV…", shown as soon as the app takes over the page. */
export function bootNote() {
  var el = document.createElement('div');
  el.style.cssText = 'position:absolute;left:5%;top:6%;color:#9a9ca6;font:32px Arial,sans-serif';
  el.textContent = 'Starting DFLIX TV…';
  return el;
}
