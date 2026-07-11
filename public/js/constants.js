/**
 * BoardSync — Constants
 * Shared enums and fixed values used across client modules.
 */

export const TOOLS = Object.freeze({
  PEN: 'pen',
  ERASER: 'eraser',
});

export const BRUSH_SIZES = Object.freeze([2, 4, 8, 12, 16]);
export const DEFAULT_BRUSH_INDEX = 1; // 4px
export const DEFAULT_COLOR = '#F5F5F7';
export const ERASER_SIZE_MULTIPLIER = 2.5;

export const CONNECTION_STATES = Object.freeze({
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  RECONNECTING: 'reconnecting',
  DISCONNECTED: 'disconnected',
});

// Socket.IO event names — kept centralized so every module references
// the same string literals. Implemented in full as of Phase 2.
export const SOCKET_EVENTS = Object.freeze({
  CONNECT: 'connect',
  DISCONNECT: 'disconnect',
  CONNECTION_ACK: 'connection:ack',
  PRESENCE_UPDATE: 'presence:update',
  STROKE_START: 'stroke:start',
  STROKE_POINT: 'stroke:point',
  STROKE_END: 'stroke:end',
  CURSOR_UPDATE: 'cursor:update',
  CLEAR: 'clear',
  SYNC_REQUEST: 'sync:request',
  SYNC_RESPONSE: 'sync:response',
  USER_LEFT: 'user:left',
});

export const MAX_HISTORY = 100;

export const TOAST_DURATION_MS = 2600;

// --- Phase 2: real-time collaboration tuning ---

// Palette assigned round-robin to connecting users for cursor/board
// identity. Chosen from the existing accent + semantic tokens so
// remote cursors never look visually foreign to the rest of the UI.
export const USER_COLORS = Object.freeze([
  '#8B7CF6', // violet
  '#5B8DEF', // blue
  '#34D399', // green
  '#FBBF24', // amber
  '#F87171', // red
  '#F472B6', // pink
  '#22D3EE', // cyan
  '#FB923C', // orange
]);

// How often local pointer movement is broadcast as a stroke:point or
// cursor:update event. Every point is still drawn locally in full —
// this only throttles what goes over the wire.
export const STROKE_POINT_THROTTLE_MS = 40; // ~25 updates/sec
export const CURSOR_THROTTLE_MS = 50;       // ~20 updates/sec

export const REMOTE_STROKE_CAP = MAX_HISTORY * 4;
