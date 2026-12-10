/* Remote keys to actions. Codes seen on this TV in Phase 0: arrows, Enter (13), Back (10009),
 * Play/Pause (10252). Escape and Backspace act as Back in desktop Chrome. The media keys
 * are registered through package.json "keys" (TizenBrew) and are for the Phase 3 player. */

export var KEY_ACTIONS = {
  37: 'left',
  38: 'up',
  39: 'right',
  40: 'down',
  13: 'ok',
  10009: 'back',
  27: 'back',
  8: 'back',
  10252: 'playpause',
  415: 'play',
  19: 'pause',
  413: 'stop',
  417: 'forward',
  412: 'rewind',
  10233: 'next',
  10232: 'previous'
};

export function keyAction(keyCode) {
  return KEY_ACTIONS[keyCode] || null;
}
