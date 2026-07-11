/**
 * BoardSync — Renderer
 * ---------------------
 * Pure drawing logic, decoupled from input handling. canvas.js owns
 * pointer events and stroke bookkeeping; this module only knows how to
 * turn a stroke (an array of points + style) into pixels.
 *
 * Smoothing strategy: consecutive points are connected with quadratic
 * Bézier curves through their midpoints, which is the standard trick
 * for turning discrete pointer samples into a continuous, gap-free
 * freehand line (used by most whiteboard tools).
 */

import { midPoint } from './utils.js';
import { TOOLS, ERASER_SIZE_MULTIPLIER } from './constants.js';

export function configureContext(ctx) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

function applyStrokeStyle(ctx, stroke) {
  ctx.lineWidth = stroke.tool === TOOLS.ERASER
    ? stroke.size * ERASER_SIZE_MULTIPLIER
    : stroke.size;

  if (stroke.tool === TOOLS.ERASER) {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = stroke.color;
  }
}

/**
 * Draws a full stroke from scratch (used on redraw / undo / redo / resize).
 */
export function drawStroke(ctx, stroke) {
  const { points } = stroke;
  if (!points || points.length === 0) return;

  applyStrokeStyle(ctx, stroke);

  if (points.length === 1) {
    // A single click/tap with no movement — draw a dot.
    ctx.beginPath();
    ctx.arc(points[0].x, points[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);

  for (let i = 1; i < points.length - 1; i++) {
    const mid = midPoint(points[i], points[i + 1]);
    ctx.quadraticCurveTo(points[i].x, points[i].y, mid.x, mid.y);
  }

  // Final segment to the last recorded point.
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

/**
 * Draws only the newest segment of an in-progress stroke, for smooth
 * live rendering without redrawing the whole stroke on every pointer
 * move event.
 */
export function drawIncrementalSegment(ctx, stroke) {
  const { points } = stroke;
  const n = points.length;
  if (n < 2) return;

  applyStrokeStyle(ctx, stroke);

  if (n === 2) {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    ctx.lineTo(points[1].x, points[1].y);
    ctx.stroke();
    return;
  }

  const p0 = points[n - 3];
  const p1 = points[n - 2];
  const p2 = points[n - 1];
  const startMid = midPoint(p0, p1);
  const endMid = midPoint(p1, p2);

  ctx.beginPath();
  ctx.moveTo(startMid.x, startMid.y);
  ctx.quadraticCurveTo(p1.x, p1.y, endMid.x, endMid.y);
  ctx.stroke();
}

export function clearCanvas(ctx, width, height) {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, width, height);
  ctx.restore();
}

/**
 * Full redraw from a list of strokes — the source of truth for what
 * the board should look like at any given moment (used after resize
 * and after undo/redo mutate the stroke list).
 */
export function redrawAll(ctx, strokes, width, height) {
  clearCanvas(ctx, width, height);
  configureContext(ctx);
  strokes.forEach((stroke) => drawStroke(ctx, stroke));
  ctx.globalCompositeOperation = 'source-over';
}
