/**
 * BoardSync — Canvas Manager
 * ---------------------------
 * Owns the <canvas> element: sizing/DPI scaling, pointer input capture,
 * and the unified stroke list. Drawing itself is delegated to
 * renderer.js so this file stays focused on input + lifecycle.
 *
 * Phase 2: `this.strokes` now holds both locally-drawn and
 * remote (other users') strokes, each tagged `isLocal`, so a single
 * redraw/resize path renders everyone's work identically. Local
 * undo/redo only ever touches `isLocal: true` entries — remote history
 * is never rewound by another client's Ctrl+Z.
 *
 * Networking itself is NOT handled here. Instead this file exposes a
 * small set of hooks (`onLocalStrokeStart/Point/End`, `onLocalCursorMove`)
 * that `socket-client.js` wires up to Socket.IO, plus a matching set of
 * `beginRemoteStroke` / `appendRemotePoint` / `endRemoteStroke` /
 * `loadStrokes` methods that `socket-client.js` calls when events arrive
 * from other users. That separation keeps this module network-agnostic.
 */

import { getState, setState, getBrushSize } from './state.js';
import { TOOLS, DEFAULT_COLOR, REMOTE_STROKE_CAP, STROKE_POINT_THROTTLE_MS, CURSOR_THROTTLE_MS } from './constants.js';
import { getDevicePixelRatio, generateId, throttle } from './utils.js';
import { configureContext, drawStroke, drawIncrementalSegment, redrawAll, clearCanvas } from './renderer.js';

export class CanvasManager {
  constructor(canvasEl, frameEl) {
    this.canvas = canvasEl;
    this.frame = frameEl;
    this.ctx = canvasEl.getContext('2d');

    this.strokes = [];       // committed strokes — local AND remote (source of truth for rendering)
    this.redoStack = [];     // local-only strokes available to redo
    this.activeStroke = null;

    this.pendingRemoteStrokes = new Map(); // strokeId -> in-progress remote stroke

    this.cssWidth = 0;
    this.cssHeight = 0;

    this.onPointerPosition = null;  // status bar coordinate feed

    // Phase 2 networking hooks — wired up by socket-client.js. Left as
    // no-ops here so CanvasManager works standalone if collaboration
    // is ever disabled.
    this.onLocalStrokeStart = null;
    this.onLocalStrokePoint = null;
    this.onLocalStrokeEnd = null;
    this.onLocalCursorMove = null;

    this._handleResize = throttle(this._resize.bind(this), 120);
    this._emitStrokePoint = throttle((payload) => this.onLocalStrokePoint?.(payload), STROKE_POINT_THROTTLE_MS);
    this._emitCursor = throttle((point) => this.onLocalCursorMove?.(point), CURSOR_THROTTLE_MS);
  }

  init() {
    configureContext(this.ctx);
    this._resize();

    window.addEventListener('resize', this._handleResize);
    if (window.ResizeObserver) {
      this._resizeObserver = new ResizeObserver(this._handleResize);
      this._resizeObserver.observe(this.frame);
    }

    this.canvas.addEventListener('pointerdown', this._onPointerDown.bind(this));
    this.canvas.addEventListener('pointermove', this._onPointerMove.bind(this));
    window.addEventListener('pointerup', this._onPointerUp.bind(this));
    window.addEventListener('pointercancel', this._onPointerUp.bind(this));
  }

  // ---------------------------------------------------------------
  // Sizing
  // ---------------------------------------------------------------

  _resize() {
    const rect = this.frame.getBoundingClientRect();
    // Leave breathing room so the canvas reads as a distinct "sheet"
    // rather than filling the entire workspace edge-to-edge.
    const width = Math.max(320, Math.floor(rect.width * 0.94));
    const height = Math.max(240, Math.floor(rect.height * 0.9));
    const dpr = getDevicePixelRatio();

    this.cssWidth = width;
    this.cssHeight = height;

    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.canvas.width = Math.floor(width * dpr);
    this.canvas.height = Math.floor(height * dpr);

    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    configureContext(this.ctx);

    redrawAll(this.ctx, this.strokes, width, height);

    setState({ canvasWidth: width, canvasHeight: height });
  }

  // ---------------------------------------------------------------
  // Pointer input
  // ---------------------------------------------------------------

  _getLocalPoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
      pressure: event.pressure && event.pressure > 0 ? event.pressure : 0.5,
    };
  }

  _onPointerDown(event) {
    if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') return;

    this.canvas.setPointerCapture(event.pointerId);
    const point = this._getLocalPoint(event);
    const { currentTool, brushColor, userId } = getState();

    this.activeStroke = {
      id: generateId(),
      tool: currentTool,
      color: brushColor,
      size: getBrushSize(),
      points: [point],
      isLocal: true,
    };

    this.redoStack = []; // starting a new stroke invalidates redo history
    setState({ isDrawing: true, canRedo: false });

    this.onLocalStrokeStart?.({
      strokeId: this.activeStroke.id,
      userId,
      tool: this.activeStroke.tool,
      color: this.activeStroke.color,
      size: this.activeStroke.size,
      points: [point],
      timestamp: Date.now(),
    });

    event.preventDefault();
  }

  _onPointerMove(event) {
    const point = this._getLocalPoint(event);
    if (this.onPointerPosition) this.onPointerPosition(point);

    // Cursor position is broadcast regardless of whether the user is
    // actively drawing, so collaborators can see where everyone is.
    this._emitCursor(point);

    if (!this.activeStroke) return;

    this.activeStroke.points.push(point);
    drawIncrementalSegment(this.ctx, this.activeStroke);
    this._emitStrokePoint({ strokeId: this.activeStroke.id, point });
    event.preventDefault();
  }

  _onPointerUp() {
    if (!this.activeStroke) return;

    const stroke = this.activeStroke;
    this.activeStroke = null;

    this.strokes.push(stroke);
    if (this.strokes.length > REMOTE_STROKE_CAP) this.strokes.shift();

    setState({ isDrawing: false, canUndo: true });

    // Send the final, complete point list on stroke:end. This makes
    // every stroke self-contained on the wire — a remote client can
    // render it correctly even if an intermediate stroke:point event
    // was dropped, and the server can store it as-is for late joiners.
    this.onLocalStrokeEnd?.({
      strokeId: stroke.id,
      userId: getState().userId,
      tool: stroke.tool,
      color: stroke.color,
      size: stroke.size,
      points: stroke.points,
      timestamp: Date.now(),
    });
  }

  // ---------------------------------------------------------------
  // Undo / redo / clear
  // ---------------------------------------------------------------

  _hasLocalStrokes() {
    return this.strokes.some((stroke) => stroke.isLocal);
  }

  /**
   * Undo only ever removes the most recent LOCAL stroke, searching
   * backwards past any remote strokes drawn in between. This keeps
   * Ctrl+Z a personal action — one collaborator undoing their own
   * mark never erases someone else's.
   */
  undo() {
    for (let i = this.strokes.length - 1; i >= 0; i--) {
      if (this.strokes[i].isLocal) {
        const [stroke] = this.strokes.splice(i, 1);
        this.redoStack.push(stroke);
        redrawAll(this.ctx, this.strokes, this.cssWidth, this.cssHeight);
        setState({ canUndo: this._hasLocalStrokes(), canRedo: true });
        return;
      }
    }
  }

  redo() {
    if (this.redoStack.length === 0) return;
    const stroke = this.redoStack.pop();
    this.strokes.push(stroke);
    redrawAll(this.ctx, this.strokes, this.cssWidth, this.cssHeight);
    setState({ canUndo: true, canRedo: this.redoStack.length > 0 });
  }

  /**
   * Clears the board. Used both when this client clears (after the
   * server confirms via the shared `clear` broadcast) and when another
   * user's clear arrives — same code path, so every client always ends
   * up in an identical state rather than trusting local optimism.
   */
  clear() {
    this.strokes = [];
    this.redoStack = [];
    this.pendingRemoteStrokes.clear();
    clearCanvas(this.ctx, this.cssWidth, this.cssHeight);
    setState({ canUndo: false, canRedo: false });
  }

  // ---------------------------------------------------------------
  // Remote strokes (Phase 2)
  // ---------------------------------------------------------------

  /**
   * Begins tracking a stroke started by another user. Draws an
   * immediate starting dot so remote drawing feels instant rather
   * than waiting for a second point.
   */
  beginRemoteStroke(payload) {
    if (!payload?.strokeId) return;

    const stroke = {
      id: payload.strokeId,
      tool: payload.tool || TOOLS.PEN,
      color: payload.color || DEFAULT_COLOR,
      size: payload.size || getBrushSize(),
      points: payload.points ? [...payload.points] : [],
      isLocal: false,
    };
    this.pendingRemoteStrokes.set(payload.strokeId, stroke);

    if (stroke.points.length === 1) {
      drawStroke(this.ctx, stroke);
    }
  }

  /**
   * Appends one live point to an in-progress remote stroke. If the
   * matching stroke:start was missed (dropped packet, event ordering),
   * this silently no-ops — the stroke will still render correctly and
   * completely once stroke:end arrives with the full point list.
   */
  appendRemotePoint(strokeId, point) {
    const stroke = this.pendingRemoteStrokes.get(strokeId);
    if (!stroke || !point) return;
    stroke.points.push(point);
    drawIncrementalSegment(this.ctx, stroke);
  }

  /**
   * Finalizes a remote stroke. The payload's own `points` array is
   * treated as the source of truth and redrawn in full — this
   * guarantees the remote stroke ends up pixel-identical to how it
   * would look locally, even if some intermediate points were never
   * received, and even if stroke:start was missed entirely.
   */
  endRemoteStroke(payload) {
    if (!payload?.strokeId) return;

    const pending = this.pendingRemoteStrokes.get(payload.strokeId);
    const stroke = {
      id: payload.strokeId,
      tool: payload.tool || pending?.tool || TOOLS.PEN,
      color: payload.color || pending?.color || DEFAULT_COLOR,
      size: payload.size || pending?.size || getBrushSize(),
      points: payload.points && payload.points.length ? payload.points : (pending?.points || []),
      isLocal: false,
    };

    this.pendingRemoteStrokes.delete(payload.strokeId);
    if (stroke.points.length === 0) return;

    drawStroke(this.ctx, stroke);
    this.strokes.push(stroke);
    if (this.strokes.length > REMOTE_STROKE_CAP) this.strokes.shift();
  }

  /**
   * Replaces the entire board with a snapshot from the server — the
   * late-joiner / reconnect sync path. Local undo history is reset
   * since it only ever applied to strokes drawn in a session that no
   * longer exists from the server's point of view.
   */
  loadStrokes(strokes = []) {
    this.strokes = strokes.map((stroke) => ({ ...stroke, isLocal: false }));
    this.redoStack = [];
    this.pendingRemoteStrokes.clear();
    redrawAll(this.ctx, this.strokes, this.cssWidth, this.cssHeight);
    setState({ canUndo: false, canRedo: false });
  }
}
