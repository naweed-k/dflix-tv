/* Screen stack. push() shows a new screen and hides (but keeps) the one below, so Back
 * returns instantly to the same place, scroll and focus included.
 * A screen is { name, el, firstFocus(), onKey(action, event) -> true if handled,
 *               onShow(), destroy() }; all but name and el are optional. */

export function createRouter(container, focus) {
  var stack = [];

  function top() {
    return stack.length ? stack[stack.length - 1] : null;
  }

  function enter(screen, target) {
    screen.el.style.display = '';
    focus.setRoot(screen.el);
    if (screen.onShow) screen.onShow();
    if (!target || !screen.el.contains(target)) target = screen.firstFocus ? screen.firstFocus() : null;
    focus.focus(target);
  }

  return {
    top: top,
    depth: function () { return stack.length; },

    push: function (screen) {
      var below = top();
      if (below) {
        below.lastFocus = focus.current();
        below.el.style.display = 'none';
      }
      stack.push(screen);
      container.appendChild(screen.el);
      enter(screen, null);
    },

    // Returns false on the first screen, so the caller can let the TV handle Back.
    back: function () {
      if (stack.length <= 1) return false;
      var gone = stack.pop();
      if (gone.el.parentNode) gone.el.parentNode.removeChild(gone.el);
      if (gone.destroy) gone.destroy();
      var now = top();
      enter(now, now.lastFocus);
      return true;
    },

    // For screens that finish loading later: focus el if the screen is on top and nothing
    // in it has focus yet.
    focusIfIdle: function (screen, el) {
      if (top() === screen && !focus.current()) focus.focus(el);
    }
  };
}
