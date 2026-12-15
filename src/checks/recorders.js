/* Recorders for the TV checks screen: a launch counter (does saved data survive a TV restart?),
 * arrow-key move timing, and named time marks (Home load). Storage may be null or throw
 * (disabled, full): the app must start anyway. Plain ES2017. */

var LAUNCHES = 'dflixtv.launches';

/* Counts this launch. kept is true when an earlier launch was found in storage. */
export function countLaunch(storage, nowMs) {
  var fresh = { count: 1, firstMs: nowMs, kept: false };
  var before = null;
  try {
    before = storage ? JSON.parse(storage.getItem(LAUNCHES) || 'null') : null;
  } catch (e) {
    return fresh;
  }
  var result = fresh;
  if (before && typeof before.count === 'number' && typeof before.firstMs === 'number') {
    result = { count: before.count + 1, firstMs: before.firstMs, kept: true };
  }
  try {
    if (storage) storage.setItem(LAUNCHES, JSON.stringify({ count: result.count, firstMs: result.firstMs }));
  } catch (e) { /* can't save: the next launch will say so */ }
  return result;
}

/* Times of arrow-key moves in ms; held = the key was held down (auto-repeat). */
export function createMoveStats() {
  var all = [];
  var held = [];
  function avg(list) {
    if (!list.length) return null;
    return list.reduce(function (a, b) { return a + b; }, 0) / list.length;
  }
  return {
    record: function (ms, isHeld) {
      all.push(ms);
      if (isHeld) held.push(ms);
    },
    summary: function () {
      return {
        count: all.length,
        avg: avg(all),
        worst: all.length ? Math.max.apply(null, all) : null,
        heldCount: held.length,
        heldAvg: avg(held)
      };
    }
  };
}

function defaultClock() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/* Named marks: mark('home', {rows, cards}), get('home') -> {ms, pageMs, detail}. ms counts from
 * createMarks(); pageMs from when the page began loading (performance.now), so it also covers
 * the loader fetching the app. */
export function createMarks(clock, pageClock) {
  clock = clock || defaultClock;
  pageClock = pageClock || defaultClock;
  var start = clock();
  var marks = {};
  return {
    mark: function (name, detail) {
      marks[name] = { ms: clock() - start, pageMs: pageClock(), detail: detail === undefined ? null : detail };
    },
    get: function (name) {
      return Object.prototype.hasOwnProperty.call(marks, name) ? marks[name] : null;
    }
  };
}
