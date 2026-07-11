/**
 * BoardSync — Utilities
 * Small, pure helper functions with no DOM or state coupling.
 */

export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

export function getDevicePixelRatio() {
  return window.devicePixelRatio || 1;
}

export function midPoint(a, b) {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  };
}

export function distance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function generateId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Returns a throttled version of `fn` that runs at most once per
 * `limitMs`, always firing on the trailing edge with the latest args.
 * Used to cap resize/pointermove work without dropping the final event.
 */
export function throttle(fn, limitMs) {
  let waiting = false;
  let pendingArgs = null;

  return function throttled(...args) {
    if (waiting) {
      pendingArgs = args;
      return;
    }
    waiting = true;
    fn.apply(this, args);
    setTimeout(() => {
      waiting = false;
      if (pendingArgs) {
        const next = pendingArgs;
        pendingArgs = null;
        throttled.apply(this, next);
      }
    }, limitMs);
  };
}

export function formatCoords(x, y) {
  return `x: ${Math.round(x)}, y: ${Math.round(y)}`;
}

export function formatDims(w, h) {
  return `${Math.round(w)} × ${Math.round(h)}`;
}
