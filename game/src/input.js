// input.js — keyboard and mouse flight controls. Arrows / WASD pitch and bank,
// Shift/Ctrl or W/S throttle, mouse drag steers, Space drops water, C swaps
// chase/cockpit, 1/2 answer the divert-or-push call, Enter confirms, R restarts.

export function createInput(canvas) {
  const keys = new Set();
  const pressed = new Set();
  let mouseSteer = null;
  let dragging = false;

  window.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault();
    if (!keys.has(key)) pressed.add(key);
    keys.add(key);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    mouseSteer = { x: event.clientX, y: event.clientY };
  });
  window.addEventListener('pointermove', (event) => {
    if (dragging) mouseSteer = { x: event.clientX, y: event.clientY };
  });
  window.addEventListener('pointerup', () => { dragging = false; mouseSteer = null; });

  const down = (...names) => names.some((n) => keys.has(n));

  return {
    /** Continuous flight controls for this frame, each in -1..1. */
    controls(width, height) {
      let pitch = (down('arrowup', 'i') ? 1 : 0) - (down('arrowdown', 'k') ? 1 : 0);
      let roll = (down('arrowright', 'd') ? 1 : 0) - (down('arrowleft', 'a') ? 1 : 0);
      let throttleDelta = (down('w', 'shift') ? 1 : 0) - (down('s', 'control') ? 1 : 0);
      if (mouseSteer) {
        roll += Math.max(-1, Math.min(1, (mouseSteer.x - width / 2) / (width * 0.32)));
        pitch += Math.max(-1, Math.min(1, (height / 2 - mouseSteer.y) / (height * 0.3)));
      }
      return {
        pitch: Math.max(-1, Math.min(1, pitch)),
        roll: Math.max(-1, Math.min(1, roll)),
        throttleDelta,
      };
    },
    /** One-shot key presses since the last frame (space, c, 1, 2, enter, r, h). */
    takePressed() {
      const out = new Set(pressed);
      pressed.clear();
      return out;
    },
    isDown: down,
  };
}
