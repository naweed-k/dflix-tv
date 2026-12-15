/* Home: a top bar (Search, TV checks, Log), Continue Watching when dflix has entries, then dflix's own
 * home rows (Recently Added, Trending Now, Movies...). Artwork loads only for the rows near
 * the focus, since each poster is about 77 KB. */

import { h, clear, loadImages } from '../ui/dom.js';
import { posterCard, cardRow } from '../ui/cards.js';
import { log } from '../ui/log.js';

// How many rows below the focused one get their artwork loaded.
var PRELOAD_ROWS = 2;

/* The Continue Watching entries as cards data: dflix's /api/continue entry is
 * {title:{id, title, posterPath...}, file:{id...}, percent}. Entries without a title id are
 * dropped (the shape is from dflix's site code and not yet seen live). */
export function continueItems(entries) {
  return (entries || []).filter(function (e) {
    return e && e.title && typeof e.title.id === 'number';
  }).map(function (e) {
    return {
      title: e.title,
      fileId: e.file && typeof e.file.id === 'number' ? e.file.id : null,
      percent: typeof e.percent === 'number' ? e.percent : null
    };
  });
}

export function homeScreen(ctx) {
  var rowsBox = h('div.rows');
  var status = h('div.note', { text: 'Loading…' });
  var searchBtn = h('div.btn', { text: 'Search', select: function () { ctx.openSearch(); } });
  var el = h('div.screen.home', { data: { scroll: 'y' } }, [
    h('div.topbar', null, [
      h('div.brand', null, ['DFLIX ', h('b', { text: 'TV' })]),
      searchBtn,
      h('div.build', { text: 'build ' + ctx.build }),
      h('div.btn.small', { text: 'TV checks', select: function () { ctx.openChecks(); } }),
      h('div.btn.small', { text: 'Log', select: function () { ctx.openLog(); } })
    ]),
    status,
    rowsBox
  ]);
  var rowEls = [];
  var screen;

  function loadNear(index) {
    for (var i = Math.max(0, index - 1); i <= index + PRELOAD_ROWS && i < rowEls.length; i++) loadImages(rowEls[i]);
  }

  function addRow(label, cards) {
    var index = rowEls.length;
    cards.forEach(function (c) {
      var prev = c.dflixFocus;
      c.dflixFocus = function (node) { loadNear(index); if (prev) prev(node); };
    });
    var row = cardRow(label, cards);
    rowEls.push(row);
    rowsBox.appendChild(row);
  }

  function load() {
    clear(rowsBox);
    rowEls = [];
    status.className = 'note';
    status.textContent = 'Loading…';
    status.style.display = '';
    var cont = ctx.client.continueWatching().catch(function (e) {
      log('continue watching failed: ' + e.message);
      return [];
    });
    return Promise.all([ctx.client.homeRails(), cont]).then(function (res) {
      var rails = res[0];
      var items = continueItems(res[1]);
      if (items.length) {
        addRow('Continue Watching', items.map(function (it) {
          return posterCard(ctx, it.title, { progress: it.percent });
        }));
      }
      rails.forEach(function (r) {
        addRow(r.label, r.titles.map(function (t) { return posterCard(ctx, t); }));
      });
      status.style.display = 'none';
      loadNear(0);
      if (ctx.checks && !ctx.checks.marks.get('home')) {
        ctx.checks.marks.mark('home', { rows: rowEls.length, cards: rowsBox.querySelectorAll('.card').length });
      }
      log('home: ' + rails.length + ' rows' + (items.length ? ', ' + items.length + ' to continue' : ''));
      var first = rowsBox.querySelector('.card');
      ctx.router.focusIfIdle(screen, first);
      if (ctx.focus.current() === searchBtn && first) ctx.focus.focus(first);
    }).catch(function (e) {
      log('home failed: ' + e.message);
      status.className = 'note error';
      clear(status);
      status.appendChild(document.createTextNode('Could not load dflix: ' + e.message + ' '));
      var retry = h('div.btn', { text: 'Retry', select: load });
      status.appendChild(retry);
      if (ctx.router.top() === screen) ctx.focus.focus(retry);
    });
  }

  screen = {
    name: 'home',
    el: el,
    firstFocus: function () { return rowsBox.querySelector('.card') || searchBtn; }
  };
  load();
  return screen;
}
