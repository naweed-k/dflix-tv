/* The focus engine's choice of where an arrow key goes (pickNext), on made-up layouts, and
 * the engine itself (createFocus) on a small stand-in page. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { pickNext, createFocus } from '../src/ui/focus.js';

function r(left, top, w, hgt) {
  return { left: left, top: top, right: left + w, bottom: top + hgt };
}

/* A home-like layout: a top bar with two buttons, then rows of 100x150 cards 20 apart.
 * Row 1 starts at x=60, row 2 is scrolled so its cards start at x=10. */
var bar = [{ rect: r(60, 10, 120, 40), group: 'bar' }, { rect: r(200, 10, 80, 40), group: 'bar' }];
function row(y, x0, n, group) {
  var out = [];
  for (var i = 0; i < n; i++) out.push({ rect: r(x0 + i * 120, y, 100, 150), group: group });
  return out;
}
var row1 = row(100, 60, 8, 'row1');
var row2 = row(300, 10, 8, 'row2');
var all = bar.concat(row1, row2);

function from(item, trap) {
  return { rect: item.rect, group: item.group, trap: trap || null };
}
function go(item, dir, trap) {
  var cands = all.filter(function (c) { return c !== item; });
  var i = pickNext(from(item, trap), cands, dir);
  return i < 0 ? null : cands[i];
}

test('right and left move along a row', function () {
  assert.equal(go(row1[2], 'right', 'x'), row1[3]);
  assert.equal(go(row1[2], 'left', 'x'), row1[1]);
});

test('the end of a trapped row is the end, not a jump to the next row', function () {
  assert.equal(go(row1[7], 'right', 'x'), null);
  assert.equal(go(row1[0], 'left', 'x'), null);
});

test('down goes to the card below that lines up best', function () {
  // row1[2] spans 300..400; row2[2] spans 250..350 and row2[3] 370..470: [2] overlaps more.
  assert.equal(go(row1[2], 'down', 'x'), row2[2]);
  assert.equal(go(row2[2], 'up', 'x'), row1[2]);
});

test('down never skips a row', function () {
  assert.ok(row2.indexOf(go(row1[5], 'down', 'x')) >= 0);
});

test('up from the first row reaches the top bar; up from the bar finds nothing', function () {
  assert.equal(go(row1[0], 'up', 'x'), bar[0]);
  assert.equal(go(row1[1], 'up', 'x'), bar[1]);
  assert.equal(go(bar[0], 'up'), null);
});

test('down from the top bar goes into the first row', function () {
  assert.ok(row1.indexOf(go(bar[0], 'down')) >= 0);
});

test('left/right go to the item on the same line, however far, not into the row below', function () {
  // Home at 1920 wide: Search at the left, Log at the right, the first row just below.
  var search = { rect: r(60, 10, 120, 40), group: 'bar' };
  var logBtn = { rect: r(1780, 10, 80, 40), group: 'bar' };
  var cards = row(100, 60, 15, 'row1');
  var items = [search, logBtn].concat(cards);
  function move(item, dir) {
    var cands = items.filter(function (c) { return c !== item; });
    var i = pickNext(from(item), cands, dir);
    return i < 0 ? null : cands[i];
  }
  assert.equal(move(logBtn, 'left'), search);
  assert.equal(move(search, 'right'), logBtn);
  assert.ok(cards.indexOf(move(search, 'down')) >= 0, 'down still goes into the row');
  assert.ok(cards.indexOf(move(logBtn, 'down')) >= 0);
});

test('left/right never leave the line: with nothing on it, focus stays', function () {
  // Home: Search in the top bar, the first row's first card below and to its left.
  var search = { rect: r(250, 10, 120, 40), group: 'bar' };
  var card = { rect: r(50, 100, 100, 150), group: 'row1' };
  assert.equal(pickNext(from(search), [card], 'left'), -1);
});

test('up/down only reach items wholly above or below, not ones beside a tall item', function () {
  // Search: a 3x3 keyboard on the left, a tall result card on the right, level with its top.
  var keys = [];
  for (var y = 0; y < 3; y++) for (var x = 0; x < 3; x++) keys.push({ rect: r(x * 50, 20 + y * 50, 45, 45), group: 'keys' });
  var card = { rect: r(400, 0, 100, 150), group: 'results' };
  assert.equal(pickNext(from(card), keys, 'up'), -1, 'nothing is above the top row of results');
  var below = { rect: r(400, 200, 100, 150), group: 'results' };
  assert.equal(pickNext(from(card), keys.concat([below]), 'down'), keys.length, 'down goes to the card below');
});

test('a grid: keyboard keys move by one in each direction', function () {
  var keys = [];
  for (var y = 0; y < 3; y++) for (var x = 0; x < 3; x++) keys.push({ rect: r(x * 50, y * 50, 45, 45), group: 'keys' });
  function k(item, dir) {
    var c = keys.filter(function (o) { return o !== item; });
    var i = pickNext(from(item), c, dir);
    return i < 0 ? null : keys.indexOf(c[i]);
  }
  assert.equal(k(keys[4], 'up'), 1);
  assert.equal(k(keys[4], 'down'), 7);
  assert.equal(k(keys[4], 'left'), 3);
  assert.equal(k(keys[4], 'right'), 5);
  assert.equal(k(keys[0], 'left'), null);
  assert.equal(k(keys[8], 'down'), null);
});

test('no candidates gives -1', function () {
  assert.equal(pickNext(from(row1[0]), [], 'down'), -1);
});

/* A stand-in for the few DOM features createFocus uses (no DOM in Node). */
function node(parent, attrs, rect, focusable) {
  var classes = {};
  if (focusable) classes.focusable = true;
  var n = {
    nodeType: 1,
    parentNode: parent || null,
    kids: [],
    classList: {
      add: function (c) { classes[c] = true; },
      remove: function (c) { delete classes[c]; },
      contains: function (c) { return !!classes[c]; }
    },
    hasAttribute: function (a) { return !!attrs && a in attrs; },
    getAttribute: function (a) { return attrs && a in attrs ? attrs[a] : null; },
    getBoundingClientRect: function () {
      var b = rect || r(0, 0, 0, 0);
      return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.right - b.left, height: b.bottom - b.top };
    },
    contains: function (o) { for (var x = o; x; x = x.parentNode) if (x === n) return true; return false; },
    querySelectorAll: function () {
      var out = [];
      (function walk(k) { k.kids.forEach(function (c) { if (c.classList.contains('focusable')) out.push(c); walk(c); }); })(n);
      return out;
    }
  };
  if (parent) parent.kids.push(n);
  return n;
}

test('down from a season tab enters the episodes at episode 1, unless the row has a place', function () {
  // Four season tabs above six episodes; the fourth tab sits over the fourth episode.
  var root = node(null, {});
  var tabsRow = node(root, { 'data-group': 'seasons', 'data-trap': 'x' });
  var epsRow = node(root, { 'data-group': 'episodes', 'data-trap': 'x', 'data-enter': 'first' });
  var tabs = [0, 1, 2, 3].map(function (i) { return node(tabsRow, null, r(i * 150, 0, 120, 40), true); });
  var eps = [0, 1, 2, 3, 4, 5].map(function (i) { return node(epsRow, null, r(i * 150, 100, 140, 100), true); });
  var focus = createFocus();
  focus.setRoot(root);
  focus.focus(tabs[3]);
  assert.equal(focus.move('down'), eps[0], 'a fresh episodes row starts at episode 1');
  focus.move('right');
  focus.move('right');
  focus.move('up');
  assert.equal(focus.move('down'), eps[2], 'coming back to the same row returns to its place');
});
