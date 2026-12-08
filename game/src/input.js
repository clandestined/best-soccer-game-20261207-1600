// Keyboard and pointer input. Held keys give a movement vector each frame; one-shot
// presses (start, pause, switch player, pass, shoot) are queued as bit flags and taken
// once by the loop, so a press between two frames is never lost or counted twice.
// Shooting is a hold-and-release: the loop reads how long the key has been held.

import { VIEW } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SWITCH = 4;
export const ACTION_PASS = 8;
export const ACTION_SHOOT = 16;
/** A mouse click: a pass toward the click, and a kickoff start on the title screen. */
export const ACTION_CLICK_PASS = 32;

const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const SWITCH = new Set(['KeyQ', 'Tab']);
const PASS = new Set(['KeyX', 'KeyJ']);
const SHOOT = new Set(['KeyZ', 'KeyK']);
const SPRINT = new Set(['ShiftLeft', 'ShiftRight', 'KeyL']);

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let shootHeld = false;
  /** Where the pointer last was, in canvas CSS pixels (converted by the caller). */
  let pointer = null;
  /** Where the pointer was when it was pressed down, in CSS pixels: a click-pass
   * aims at this point, not at wherever the pointer has wandered since. */
  let clickPoint = null;
  let pointerDown = false;

  function keyDown(event) {
    if (
      UP.has(event.code) || DOWN.has(event.code) || LEFT.has(event.code) || RIGHT.has(event.code)
      || CONFIRM.has(event.code) || PAUSE.has(event.code) || SWITCH.has(event.code)
      || PASS.has(event.code) || SHOOT.has(event.code) || SPRINT.has(event.code)
    ) {
      event.preventDefault();
    }
    if (event.repeat) return;
    keys.add(event.code);
    if (CONFIRM.has(event.code)) actions |= ACTION_CONFIRM;
    else if (PAUSE.has(event.code)) actions |= ACTION_PAUSE;
    else if (SWITCH.has(event.code)) actions |= ACTION_SWITCH;
    else if (PASS.has(event.code)) actions |= ACTION_PASS;
    else if (SHOOT.has(event.code)) {
      actions |= ACTION_SHOOT;
      shootHeld = true;
    }
  }

  function keyUp(event) {
    keys.delete(event.code);
    if (SHOOT.has(event.code)) shootHeld = false;
  }

  function pointerMove(event) {
    const rect = canvas.getBoundingClientRect();
    pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function pointerDownEvent(event) {
    pointerMove(event);
    pointerDown = true;
    // Store the click's coordinates now: a later pointer move must not steer
    // the pass the click queues. The point is consumed with the action.
    clickPoint = { x: pointer.x, y: pointer.y };
    // A click is its own action, carrying the click's coordinates with it: the
    // match aims a click-pass at this point, and a keyboard pass never reads it.
    actions |= ACTION_CLICK_PASS;
  }

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  window.addEventListener('blur', () => {
    keys.clear();
    shootHeld = false;
  });
  canvas.addEventListener('pointermove', pointerMove);
  canvas.addEventListener('pointerdown', pointerDownEvent);
  // Leaving the canvas clears the hover: a stale pointer position must not
  // keep steering the pass preview after the mouse is gone.
  canvas.addEventListener('pointerleave', () => {
    pointer = null;
  });
  canvas.addEventListener('pointerup', () => {
    pointerDown = false;
  });

  const has = (set) => {
    for (const code of set) if (keys.has(code)) return true;
    return false;
  };

  return {
    /** Normalised movement vector from WASD / arrows, {x, y} in -1..1. */
    moveVector() {
      const x = (has(RIGHT) ? 1 : 0) - (has(LEFT) ? 1 : 0);
      const y = (has(DOWN) ? 1 : 0) - (has(UP) ? 1 : 0);
      if (x === 0 && y === 0) return { x: 0, y: 0 };
      const len = Math.hypot(x, y);
      return { x: x / len, y: y / len };
    },
    sprinting() {
      return has(SPRINT);
    },
    shootHeld() {
      return shootHeld;
    },
    /** The pointer's last position in CSS pixels, or null before it ever moved.
     * A keyboard pass aims by movement or facing, never by where the pointer
     * last wandered; a click pass reads clickPointer() instead. */
    pointer() {
      return pointer;
    },
    /** The coordinates stored at the last pointerdown, in CSS pixels, or null
     * when no click is queued. Read together with an ACTION_CLICK_PASS. */
    clickPointer() {
      return clickPoint;
    },
    /** Logical pixels per CSS pixel, separately per axis: the canvas is
     * stretched to the viewport, so a non-16:9 window scales x and y
     * differently and one shared factor would misread the click's height. */
    pointerScale() {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return { x: 1, y: 1 };
      return { x: VIEW.width / rect.width, y: VIEW.height / rect.height };
    },
    pointerDown() {
      return pointerDown;
    },
    /** The one-shot presses since the last call, as ACTION_* flags. Taking a
     * click also consumes its stored coordinates: they are kept while the
     * click is still queued, dropped once it has been taken. */
    takeActions() {
      const taken = actions;
      actions = 0;
      if (!(taken & ACTION_CLICK_PASS)) clickPoint = null;
      return taken;
    },
    /** For scripted scenes and tests: press an action without a real key. */
    press(flag) {
      actions |= flag;
    },
    /** For scripted scenes: hold or release the shoot key. */
    setShootHeld(value) {
      shootHeld = value;
    },
    /** For scripted scenes: fake a movement key set. */
    setKeys(codes) {
      keys.clear();
      for (const code of codes) keys.add(code);
    },
  };
}
