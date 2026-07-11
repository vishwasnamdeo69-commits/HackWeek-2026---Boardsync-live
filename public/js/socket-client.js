/**
 * BoardSync — Socket Client (Phase 2)
 * --------------------------------------
 * Owns the Socket.IO connection end-to-end and is the ONLY module that
 * talks to `socket.io`. Everything else (canvas.js, cursors.js, app.js)
 * stays network-agnostic and is driven through plain function hooks —
 * this file is the seam between "local app" and "collaboration".
 *
 * Responsibilities:
 *   - Connection lifecycle: connect / disconnect / reconnect
 *   - Stroke synchronization: stroke:start / stroke:point / stroke:end
 *   - Cursor synchronization: cursor:update
 *   - Shared clear: clear
 *   - Late-joiner / reconnect board sync: sync:request / sync:response
 *
 * Explicitly NOT handled here (by design, per Phase 2 scope): rooms,
 * authentication, persistence, voice/file features.
 */

import { getState, setState } from './state.js';
import { CONNECTION_STATES, SOCKET_EVENTS } from './constants.js';

export function initSocketClient({ canvasManager, cursorManager, showToast }) {
  if (typeof io !== 'function') {
    console.warn('[BoardSync] Socket.IO client not found — collaboration disabled.');
    setState({ connectionState: CONNECTION_STATES.DISCONNECTED });
    return null;
  }

  const socket = io();

  // ---------------------------------------------------------------
  // Connection lifecycle
  // ---------------------------------------------------------------

  socket.on(SOCKET_EVENTS.CONNECT, () => {
    setState({ connectionState: CONNECTION_STATES.CONNECTED });
  });

  socket.on(SOCKET_EVENTS.CONNECTION_ACK, (payload) => {
    setState({
      userId: payload.userId,
      userColor: payload.color,
      onlineCount: payload.onlineCount ?? getState().onlineCount,
      syncStatus: 'syncing',
    });

    // Lightweight late-joiner / (re)connect sync: ask the server for
    // the strokes currently on the board rather than have it push the
    // whole board unprompted on every connection event.
    socket.emit(SOCKET_EVENTS.SYNC_REQUEST);
  });

  socket.on(SOCKET_EVENTS.SYNC_RESPONSE, (payload) => {
    canvasManager.loadStrokes(payload.strokes || []);
    setState({
      onlineCount: payload.onlineCount ?? getState().onlineCount,
      syncStatus: 'synced',
    });
    showToast('Board synced', 'success');
  });

  socket.on(SOCKET_EVENTS.PRESENCE_UPDATE, (payload) => {
    setState({ onlineCount: payload.onlineCount ?? getState().onlineCount });
  });

  socket.on(SOCKET_EVENTS.DISCONNECT, () => {
    setState({ connectionState: CONNECTION_STATES.DISCONNECTED, syncStatus: 'idle' });
    cursorManager.clear();
    showToast('Disconnected from server', 'danger');
  });

  socket.on('connect_error', () => {
    setState({ connectionState: CONNECTION_STATES.DISCONNECTED });
  });

  // The underlying Manager (`socket.io`) emits the reconnection
  // lifecycle. Socket.IO's client reconnects automatically by
  // default — this just keeps the navbar honest about it.
  socket.io.on('reconnect_attempt', () => {
    setState({ connectionState: CONNECTION_STATES.RECONNECTING });
  });

  socket.io.on('reconnect', () => {
    // `connect` + `connection:ack` will fire again right after this,
    // which re-triggers sync:request automatically — no extra code
    // needed here to restore collaboration.
    showToast('Reconnected — syncing board…', 'info');
  });

  socket.io.on('reconnect_failed', () => {
    setState({ connectionState: CONNECTION_STATES.DISCONNECTED });
    showToast("Couldn't reconnect — check your connection", 'danger');
  });

  // ---------------------------------------------------------------
  // Stroke synchronization
  // ---------------------------------------------------------------

  canvasManager.onLocalStrokeStart = (payload) => socket.emit(SOCKET_EVENTS.STROKE_START, payload);
  canvasManager.onLocalStrokePoint = (payload) => socket.emit(SOCKET_EVENTS.STROKE_POINT, payload);
  canvasManager.onLocalStrokeEnd = (payload) => socket.emit(SOCKET_EVENTS.STROKE_END, payload);

  // The server never echoes these back to the sender (it uses
  // socket.broadcast.emit), so no local userId check is needed here —
  // every event received is guaranteed to be from someone else.
  socket.on(SOCKET_EVENTS.STROKE_START, (payload) => canvasManager.beginRemoteStroke(payload));
  socket.on(SOCKET_EVENTS.STROKE_POINT, (payload) => canvasManager.appendRemotePoint(payload.strokeId, payload.point));
  socket.on(SOCKET_EVENTS.STROKE_END, (payload) => canvasManager.endRemoteStroke(payload));

  // ---------------------------------------------------------------
  // Cursor synchronization
  // ---------------------------------------------------------------

  canvasManager.onLocalCursorMove = (point) => socket.emit(SOCKET_EVENTS.CURSOR_UPDATE, point);

  socket.on(SOCKET_EVENTS.CURSOR_UPDATE, (payload) => {
    cursorManager.update(payload);
    setState({
      remoteUsers: { ...getState().remoteUsers, [payload.userId]: { color: payload.color } },
    });
  });

  socket.on(SOCKET_EVENTS.USER_LEFT, (payload) => {
    cursorManager.remove(payload.userId);
    const remoteUsers = { ...getState().remoteUsers };
    delete remoteUsers[payload.userId];
    setState({ remoteUsers });
  });

  // ---------------------------------------------------------------
  // Shared clear
  // ---------------------------------------------------------------

  // The server is the single source of truth for clearing: this client
  // does NOT clear its own canvas optimistically. It waits for the
  // same `clear` broadcast every other client receives, so there is
  // never a moment where clients disagree about what's on the board.
  socket.on(SOCKET_EVENTS.CLEAR, (payload) => {
    canvasManager.clear();
    const clearedBySelf = payload?.userId && payload.userId === getState().userId;
    showToast(
      clearedBySelf ? 'Board cleared' : 'Board cleared by another user',
      clearedBySelf ? 'success' : 'info'
    );
  });

  return {
    /** Called by the app after the user confirms the clear modal. */
    requestClear: () => socket.emit(SOCKET_EVENTS.CLEAR),
  };
}
