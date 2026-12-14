/* Focus engine: arrow keys only, no pointer.
 *
 * Every element with the "focusable" class can take focus. An arrow key moves to the nearest
 * focusable in that direction, measured on screen (pickNext, a pure function, tested in
 * test/focus.test.js). Two extras, set with attributes on a container:
 * - data-group: the container remembers its last focused item; coming back into the group
 *   returns there (so each row keeps its place);
 * - data-trap="x": left/right never leave the group (the end of a row is the end).
 * Containers with data-scroll="x" or "y" are scrolled to keep the focused item in view.
 * Plain ES2017 (Chromium 76). */

import { log } from './log.js';

function cx(r) { return (r.left + r.right) / 2; }
function cy(r) { return (r.top + r.bottom) / 2; }

// Gap between two ranges on one axis; 0 when they overlap.
function gap(a1, a2, b1, b2) {
  if (b2 < a1) return a1 - b2;
  if (b1 > a2) return b1 - a2;
  return 0;
}

/* from: {rect, group, trap}; cands: [{rect, group}]; dir: 'up'|'down'|'left'|'right'.
 * rect is {left, top, right, bottom}. Returns the index of the best candidate, or -1.
 * Score: distance along the direction, plus three times the sideways gap (so items in line
 * win), plus a little of the sideways centre offset (to break ties).
 * Left/right first look only at items on the same line (overlapping vertically), however
 * far: Left from Log reaches Search across the screen instead of dropping into the row
 * below. Only when nothing is on the line does it take the best item elsewhere. Up/down
 * don't do this, so they never skip a row. */
export function pickNext(from, cands, dir) {
  var f = from.rect;
  var horizontal = dir === 'left' || dir === 'right';
  var best = -1;
  var bestScore = Infinity;
  var bestInLine = -1;
  var bestInLineScore = Infinity;
  for (var i = 0; i < cands.length; i++) {
    var c = cands[i].rect;
    if (horizontal && from.trap === 'x' && cands[i].group !== from.group) continue;
    var ahead, along, side, offset;
    if (dir === 'right') { ahead = cx(c) > cx(f) + 1 && c.left >= f.left + 1; along = c.left - f.right; }
    else if (dir === 'left') { ahead = cx(c) < cx(f) - 1 && c.right <= f.right - 1; along = f.left - c.right; }
    else if (dir === 'down') { ahead = cy(c) > cy(f) + 1 && c.top >= f.top + 1; along = c.top - f.bottom; }
    else { ahead = cy(c) < cy(f) - 1 && c.bottom <= f.bottom - 1; along = f.top - c.bottom; }
    if (!ahead) continue;
    if (horizontal) {
      side = gap(f.top, f.bottom, c.top, c.bottom);
      offset = Math.abs(cy(c) - cy(f));
    } else {
      side = gap(f.left, f.right, c.left, c.right);
      offset = Math.abs(cx(c) - cx(f));
    }
    var score = Math.max(0, along) + side * 3 + offset * 0.05;
    if (score < bestScore) { bestScore = score; best = i; }
    if (horizontal && side === 0 && score < bestInLineScore) { bestInLineScore = score; bestInLine = i; }
  }
  return bestInLine >= 0 ? bestInLine : best;
}

function closestAttr(el, attr, stop) {
  while (el && el !== stop && el.nodeType === 1) {
    if (el.hasAttribute(attr)) return el;
    el = el.parentNode;
  }
  return null;
}

function rectOf(el) {
  var r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
}

/* Scrolls each data-scroll ancestor (innermost first) just enough to show el, with a margin.
 * stop is the screen element: it is the last one checked (screens scroll vertically). */
export function ensureVisible(el, stop) {
  var node = el.parentNode;
  while (node && node.nodeType === 1) {
    var axis = node.getAttribute('data-scroll');
    if (axis) {
      var r = el.getBoundingClientRect();
      var box = node.getBoundingClientRect();
      if (axis === 'x') {
        var padX = Math.min(120, box.width * 0.15);
        if (r.left < box.left + padX) node.scrollLeft -= (box.left + padX) - r.left;
        else if (r.right > box.right - padX) node.scrollLeft += r.right - (box.right - padX);
      } else {
        var padY = Math.min(200, box.height * 0.2);
        if (r.top < box.top + padY) node.scrollTop -= (box.top + padY) - r.top;
        else if (r.bottom > box.bottom - padY) node.scrollTop += r.bottom - (box.bottom - padY);
      }
    }
    if (node === stop) break;
    node = node.parentNode;
  }
}

/* The focus state for the whole app. setRoot(screenEl) limits focus to the visible screen. */
export function createFocus() {
  var root = null;
  var current = null;
  var memory = typeof WeakMap === 'function' ? new WeakMap() : null;

  function focusables() {
    if (!root) return [];
    var list = root.querySelectorAll('.focusable');
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (el.classList.contains('disabled')) continue;
      var r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) out.push(el);
    }
    return out;
  }

  function set(el) {
    if (!el) return null;
    if (current && current !== el) current.classList.remove('focused');
    current = el;
    el.classList.add('focused');
    var group = closestAttr(el, 'data-group', root);
    if (group && memory) memory.set(group, el);
    ensureVisible(el, root);
    if (el.dflixFocus) {
      try { el.dflixFocus(el); } catch (e) { log('focus handler failed: ' + (e && e.message)); }
    }
    return el;
  }

  function move(dir) {
    if (!current || !root || !root.contains(current)) return set(first());
    var list = focusables();
    var fromGroup = closestAttr(current, 'data-group', root);
    var from = {
      rect: rectOf(current),
      group: fromGroup,
      trap: fromGroup ? fromGroup.getAttribute('data-trap') : null
    };
    var cands = [];
    var els = [];
    list.forEach(function (el) {
      if (el === current) return;
      els.push(el);
      cands.push({ rect: rectOf(el), group: closestAttr(el, 'data-group', root) });
    });
    var i = pickNext(from, cands, dir);
    if (i < 0) return null;
    var target = els[i];
    // Entering another group: go back to where that group was left, if it is still there.
    var group = cands[i].group;
    if (group && group !== fromGroup && memory) {
      var remembered = memory.get(group);
      if (remembered && remembered !== target && group.contains(remembered) && list.indexOf(remembered) >= 0) {
        target = remembered;
      }
    }
    return set(target);
  }

  function first() {
    var list = focusables();
    return list.length ? list[0] : null;
  }

  return {
    setRoot: function (el) { root = el; },
    current: function () { return current && root && root.contains(current) ? current : null; },
    focus: function (el) { return set(el || first()); },
    move: move,
    select: function () {
      if (current && current.dflixSelect && root && root.contains(current)) current.dflixSelect(current);
    },
    // Forget a group's remembered item (when its content is replaced).
    forget: function (group) { if (memory) memory.delete(group); }
  };
}
