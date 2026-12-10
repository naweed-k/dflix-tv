/* Log: the on-screen log, newest at the bottom. Up and Down scroll it. */

import { h } from '../ui/dom.js';
import { logLines, onLog } from '../ui/log.js';

export function logScreen(ctx) {
  var box = h('div.log', { text: logLines().join('\n') });
  var alive = true;
  onLog(function (line) {
    if (!alive) return;
    box.appendChild(document.createTextNode('\n' + line));
    box.scrollTop = box.scrollHeight;
  });
  var el = h('div.screen.log-screen', null, [
    h('div.topbar', null, [
      h('div.brand', null, ['Log']),
      h('div.build', { text: 'build ' + ctx.build + ' · ' + location.pathname + ' · ' + navigator.userAgent.replace(/^.*(Chrome\/[\d.]+).*$/, '$1') })
    ]),
    box
  ]);
  return {
    name: 'log',
    el: el,
    onShow: function () { box.scrollTop = box.scrollHeight; },
    onKey: function (action) {
      if (action === 'up') { box.scrollTop -= 200; return true; }
      if (action === 'down') { box.scrollTop += 200; return true; }
      return false;
    },
    destroy: function () { alive = false; }
  };
}
