// Keyboard and mouse input for Coral Run. The game canvas is 1280x800
// internally and scaled by CSS, so mouse coordinates are mapped back into
// game space before hit-testing the on-screen buttons.
export const GAME_W = 1280;
export const GAME_H = 800;

/** Keep a pointer coordinate inside the game area (clicks outside the canvas edge can map out of range). */
function clampToGame(value, max) {
  return value < 0 ? 0 : value > max ? max : value;
}

export function createInput(canvas) {
  const input = {
    keys: new Set(),
    pressed: new Set(),
    clicks: [],
    mouse: { x: 0, y: 0 },

    attach() {
      window.addEventListener('keydown', (event) => {
        if (event.repeat) return;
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

    down(code) {
      return this.keys.has(code);
    },

    /** True once, on the frame the key went down. */
    hit(code) {
      return this.pressed.has(code);
    },

    /** Steer axis: -1 left, +1 right, from arrows or A/D. */
    steer() {
      let value = 0;
      if (this.down('ArrowLeft') || this.down('KeyA')) value -= 1;
      if (this.down('ArrowRight') || this.down('KeyD')) value += 1;
      return value;
    },

    /** Pitch axis: +1 climbs (Up / W), -1 descends. */
    pitch() {
      let value = 0;
      if (this.down('ArrowUp') || this.down('KeyW')) value += 1;
      if (this.down('ArrowDown') || this.down('KeyS')) value -= 1;
      return value;
    },

    /** Throttle change per second: Shift/+ up, Control/- down. */
    throttleDelta() {
      let value = 0;
      if (this.down('ShiftLeft') || this.down('ShiftRight') || this.down('Equal')) value += 0.45;
      if (this.down('ControlLeft') || this.down('ControlRight') || this.down('Minus')) value -= 0.45;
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
