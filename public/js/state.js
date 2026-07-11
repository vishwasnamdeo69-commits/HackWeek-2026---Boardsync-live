/**
 * BoardSync — Centralized State
 * ------------------------------
 * A minimal observable store. Every module that needs to read or react
 * to shared state (toolbar, canvas, app shell) goes through this single
 * instance rather than passing values around ad hoc. This is the seam
 * Phase 2 will extend with multiplayer/session data — new fields can be
 * added to `state` and broadcast without other modules changing how
 * they subscribe.
 */

import { TOOLS, DEFAULT_COLOR, BRUSH_SIZES, DEFAULT_BRUSH_INDEX, CONNECTION_STATES } from './constants.js';

const state = {
  // --- Tool state ---
  currentTool: TOOLS.PEN,
  brushColor: DEFAULT_COLOR,
  brushSizeIndex: DEFAULT_BRUSH_INDEX,

  // --- Drawing state ---
  isDrawing: false,
  canUndo: false,
  canRedo: false,

  // --- Connection state ---
  connectionState: CONNECTION_STATES.CONNECTING,
  onlineCount: 1,

  // --- Canvas state ---
  canvasWidth: 0,
  canvasHeight: 0,

  // --- Multiplayer state (Phase 2) ---
  userId: null,           // this client's own id, assigned by the server
  userColor: null,        // this client's own cursor color, assigned by the server
  remoteUsers: {},        // userId -> { color } for every other user seen so far
  syncStatus: 'idle',     // 'idle' | 'syncing' | 'synced' — board sync with server

  // --- Future placeholder (Phase 3+) ---
  // roomId: null,
};

const listeners = new Set();

function getState() {
  return state;
}

function setState(partial) {
  Object.assign(state, partial);
  listeners.forEach((listener) => listener(state));
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getBrushSize() {
  return BRUSH_SIZES[state.brushSizeIndex];
}

export { getState, setState, subscribe, getBrushSize };
