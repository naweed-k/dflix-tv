/* Search: an on-screen keyboard (arrow keys and Enter) on the left, results on the right.
 * Results update shortly after each key. In desktop Chrome, typing on the keyboard also
 * works. Voice search comes in Phase 4. */

import { h, clear, loadImages } from '../ui/dom.js';
import { posterCard } from '../ui/cards.js';
import { log } from '../ui/log.js';

export var KEYS = 'abcdefghijklmnopqrstuvwxyz1234567890'.split('').concat(['space', 'delete', 'clear']);
var KEY_LABELS = { space: 'Space', delete: 'Delete', clear: 'Clear' };
var MAX_LENGTH = 40;
var WAIT_MS = 400;
var LIMIT = 30;

/* The query after pressing one key: a letter or digit, 'space', 'delete' or 'clear'.
 * No leading or double spaces. */
export function editQuery(q, key) {
  if (key === 'clear') return '';
  if (key === 'delete') return q.slice(0, -1);
  if (key === 'space') return q && q.charAt(q.length - 1) !== ' ' && q.length < MAX_LENGTH ? q + ' ' : q;
  if (typeof key === 'string' && key.length === 1 && q.length < MAX_LENGTH) return q + key.toLowerCase();
  return q;
}

export function searchScreen(ctx) {
  var query = '';
  var timer = null;
  var asked = 0; // number of the latest request, so a slow older answer is ignored
  var queryEl = h('div.query');
  var grid = h('div.results-grid', { data: { group: 'results' } });
  var note = h('div.note', { style: 'margin-left:0.6rem' });
  var results = h('div.results', { data: { scroll: 'y' } }, [note, grid]);

  var keys = KEYS.map(function (k) {
    return h('div.key' + (KEY_LABELS[k] ? '.wide' : ''), {
      text: KEY_LABELS[k] || k,
      select: function () { press(k); }
    });
  });

  var el = h('div.screen.search-screen', null, [
    h('div.topbar', null, [h('div.brand', null, ['Search'])]),
    h('div.search', null, [
      h('div.kbd-side', null, [queryEl, h('div.kbd', { data: { group: 'keys' } }, keys)]),
      results
    ])
  ]);

  function showQuery() {
    clear(queryEl);
    if (query) queryEl.appendChild(document.createTextNode(query));
    else queryEl.appendChild(h('span.ph', { text: 'Type a title' }));
  }

  function showNote(text, isError) {
    note.textContent = text;
    note.className = 'note' + (isError ? ' error' : '');
    note.style.display = text ? '' : 'none';
  }

  function run() {
    var q = query.trim();
    var n = ++asked;
    if (!q) {
      clear(grid);
      ctx.focus.forget(grid);
      showNote('Results appear here as you type.');
      return;
    }
    showNote('Searching…');
    ctx.client.search(q, LIMIT).then(function (list) {
      if (n !== asked) return;
      clear(grid);
      ctx.focus.forget(grid);
      results.scrollTop = 0;
      list.forEach(function (t) { grid.appendChild(posterCard(ctx, t)); });
      loadImages(grid);
      showNote(list.length ? '' : 'Nothing found for "' + q + '".');
    }).catch(function (e) {
      if (n !== asked) return;
      log('search failed: ' + e.message);
      showNote('Search failed: ' + e.message, true);
    });
  }

  function press(k) {
    var next = editQuery(query, k);
    if (next === query) return;
    query = next;
    showQuery();
    clearTimeout(timer);
    timer = setTimeout(run, WAIT_MS);
  }

  showQuery();
  showNote('Results appear here as you type.');

  return {
    name: 'search',
    el: el,
    firstFocus: function () { return keys[0]; },
    // Desktop: typed letters and Backspace edit the query (the TV remote has no letters).
    onKey: function (action, e) {
      if (e.key && e.key.length === 1 && /[a-z0-9 ]/i.test(e.key)) {
        press(e.key === ' ' ? 'space' : e.key);
        return true;
      }
      if (e.keyCode === 8 && query) { press('delete'); return true; }
      return false;
    },
    destroy: function () { clearTimeout(timer); asked++; }
  };
}
