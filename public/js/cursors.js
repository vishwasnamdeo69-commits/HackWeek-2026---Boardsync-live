/**
 * BoardSync — Cursor Manager (Phase 2)
 * --------------------------------------
 * Renders every other connected user's pointer as a small colored dot
 * with a label, layered directly over the canvas. Kept as DOM elements
 * (not canvas-drawn) so cursors never get baked into the drawing
 * surface or interfere with eraser compositing, and so their movement
 * can ride on a cheap CSS transition instead of a manual animation
 * loop.
 *
 * This module only renders — it has no Socket.IO knowledge. Positions
 * arrive as plain `{ userId, color, x, y }` objects from socket-client.js.
 */

export class CursorManager {
  constructor(layerEl) {
    this.layer = layerEl;
    this.cursors = new Map(); // userId -> DOM element
  }

  /**
   * Creates (on first sight) or moves (thereafter) a remote user's
   * cursor. `x`/`y` are in the same coordinate space as stroke points,
   * which matches the cursor layer's dimensions 1:1.
   */
  update({ userId, color, x, y }) {
    if (userId == null || typeof x !== 'number' || typeof y !== 'number') return;

    let el = this.cursors.get(userId);
    if (!el) {
      el = this._createCursorEl(userId);
      this.layer.appendChild(el);
      this.cursors.set(userId, el);
    }

    if (color) el.style.setProperty('--cursor-color', color);
    el.style.transform = `translate(${x}px, ${y}px)`;
  }

  remove(userId) {
    const el = this.cursors.get(userId);
    if (!el) return;
    el.remove();
    this.cursors.delete(userId);
  }

  /** Removes every remote cursor — used on disconnect. */
  clear() {
    this.cursors.forEach((el) => el.remove());
    this.cursors.clear();
  }

  _createCursorEl(userId) {
    const el = document.createElement('div');
    el.className = 'remote-cursor';
    el.dataset.userId = userId;

    const dot = document.createElement('span');
    dot.className = 'remote-cursor__dot';

    const label = document.createElement('span');
    label.className = 'remote-cursor__label';
    label.textContent = this._labelFor(userId);

    el.append(dot, label);
    return el;
  }

  _labelFor(userId) {
    const shortId = String(userId).replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase();
    return `Guest ${shortId || '····'}`;
  }
}
