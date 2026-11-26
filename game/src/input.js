// Keyboard and mouse input for Coral Run. The game canvas is 1280x800
// internally and scaled by CSS, so mouse coordinates are mapped back into
// game space before hit-testing the on-screen buttons. Keys are bound
// through the settings (remappable); A/D and W/S stay as fixed alternates.
import { ALT_BINDINGS } from './settings.js';

export const GAME_W = 1280;
export const GAME_H = 800;

/** Keep a pointer coordinate inside the game area (clicks outside the canvas edge can map out of range). */
function clampToGame(value, max) {
  return value < 0 ? 0 : value > max ? max : value;
}

export function createInput(canvas, bindings) {
  const input = {
    keys: new Set(),
    pressed: new Set(),
    clicks: [],
    mouse: { x: 0, y: 0 },
    bindings: bindings || {},
    capture: null,

    attach() {
      window.addEventListener('keydown', (event) => {
        if (event.repeat) return;
        // Remap capture: the next key goes to the settings screen, not the game.
        if (this.capture) {
          const fn = this.capture;
          this.capture = null;
          event.preventDefault();
          fn(event.code);
          return;
        }
        this.keys.add(event.code);
        this.pressed.add(event.code);
        if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(event.code)) {
          event.preventDefault();
        }
      });
      window.addEventListener('keyup', (event) => {
        this.keys.delete(event.code);
      });
      window.addEventListener('blur', () => {
        this.keys.clear();
      });
      canvas.addEventListener('pointerdown', (event) => {
        const rect = canvas.getBoundingClientRect();
        const x = clampToGame(((event.clientX - rect.left) / rect.width) * GAME_W, GAME_W);
        const y = clampToGame(((event.clientY - rect.top) / rect.height) * GAME_H, GAME_H);
        this.clicks.push({ x, y });
        this.mouse.x = x;
        this.mouse.y = y;
      });
      canvas.addEventListener('pointermove', (event) => {
        const rect = canvas.getBoundingClientRect();
        this.mouse.x = clampToGame(((event.clientX - rect.left) / rect.width) * GAME_W, GAME_W);
        this.mouse.y = clampToGame(((event.clientY - rect.top) / rect.height) * GAME_H, GAME_H);
      });
      // A button must not stay highlighted after the pointer leaves.
      canvas.addEventListener('pointerleave', () => {
        this.mouse.x = -1;
        this.mouse.y = -1;
      });
    },

    /** Replace the key bindings (after a remap or a settings load). */
    setBindings(bindings) {
      this.bindings = bindings || {};
    },

    /** Call `fn(code)` with the next key pressed (for remapping). */
    waitKey(fn) {
      this.capture = fn;
    },

    /** Stop waiting for a remap key. */
    cancelWaitKey() {
      this.capture = null;
    },

    down(code) {
      return this.keys.has(code);
    },

    /** True once, on the frame the key went down. */
    hit(code) {
      return this.pressed.has(code);
    },

    /** True once, when any of the codes went down. */
    hitAny(codes) {
      for (let i = 0; i < codes.length; i += 1) {
        if (this.pressed.has(codes[i])) return true;
      }
      return false;
    },

    bound(action) {
      return this.bindings[action] || '';
    },

    downAction(action) {
      const primary = this.bindings[action];
      if (primary && this.keys.has(primary)) return true;
      const alts = ALT_BINDINGS[action] || [];
      for (let i = 0; i < alts.length; i += 1) {
        if (this.keys.has(alts[i])) return true;
      }
      return false;
    },

    /** Steer axis: -1 left, +1 right, from the bound keys or A/D. */
    steer() {
      let value = 0;
      if (this.downAction('steerLeft')) value -= 1;
      if (this.downAction('steerRight')) value += 1;
      return value;
    },

    /** Pitch axis: +1 climbs, -1 descends, from the bound keys or W/S. */
    pitch() {
      let value = 0;
      if (this.downAction('pitchUp')) value += 1;
      if (this.downAction('pitchDown')) value -= 1;
      return value;
    },

    /** Throttle change per second: bound keys (or + / -). */
    throttleDelta() {
      let value = 0;
      if (this.downAction('thrUp')) value += 0.45;
      if (this.downAction('thrDown')) value -= 0.45;
      return value;
    },

    /** Drain the click queue (each click is consumed once). */
    takeClicks() {
      const out = this.clicks;
      this.clicks = [];
      return out;
    },

    /** Clear one-frame edge state; call at the end of every frame. */
    endFrame() {
      this.pressed.clear();
    },
  };
  return input;
}

/** True when a click point falls inside a button rect. */
export function clickedIn(clicks, button) {
  for (let i = 0; i < clicks.length; i += 1) {
    const c = clicks[i];
    if (c.x >= button.x && c.x <= button.x + button.w && c.y >= button.y && c.y <= button.y + button.h) {
      return true;
    }
  }
  return false;
}
