/**
 * BoardSync — Socket.IO Connection Architecture
 * ----------------------------------------------
 * Phase 1 established the connection lifecycle (connect → acknowledge
 * → disconnect). Phase 2 extends the same `io.on('connection', ...)`
 * handler to relay real-time drawing between clients:
 *
 *   - stroke:start / stroke:point / stroke:end  — freehand drawing
 *   - cursor:update                              — live pointer positions
 *   - clear                                      — shared board clear
 *   - sync:request / sync:response               — late-joiner board sync
 *
 * Deliberately still NOT implemented (out of Phase 2 scope): auth,
 * rooms, persistent storage, and undo/redo synchronization — see the
 * README's "Known limitations" section.
 *
 * Design notes:
 *   - The server holds the current board as an in-memory Map of
 *     finalized strokes, keyed by strokeId. Only stroke:end payloads
 *     (which carry the complete point list) are stored — stroke:start
 *     and stroke:point are relayed live but never persisted, since the
 *     final stroke:end already contains everything needed to redraw.
 *   - Strokes and cursor updates use `socket.broadcast.emit`, which
 *     excludes the sender, so a client never receives its own stroke
 *     or cursor back and never double-renders it.
 *   - `clear` uses `io.emit` (includes the sender) so every client —
 *     including the one that requested it — clears through the exact
 *     same code path. There is no optimistic local clear on the client.
 */

const USER_COLORS = [
  '#8B7CF6', // violet
  '#5B8DEF', // blue
  '#34D399', // green
  '#FBBF24', // amber
  '#F87171', // red
  '#F472B6', // pink
  '#22D3EE', // cyan
  '#FB923C', // orange
];

// Bounds how many finalized strokes the server keeps in memory for
// late-joiner sync. Oldest strokes are evicted first (Map preserves
// insertion order), which keeps memory flat during long sessions
// rather than growing forever.
const MAX_BOARD_STROKES = 400;

let onlineCount = 0;
let colorCursor = 0;

/** userId -> { color } — lets us stamp broadcasts with the sender's identity. */
const users = new Map();

/** strokeId -> finalized stroke payload — the current board's source of truth. */
const boardStrokes = new Map();

function nextColor() {
  const color = USER_COLORS[colorCursor % USER_COLORS.length];
  colorCursor += 1;
  return color;
}

function addStrokeToBoard(stroke) {
  if (!stroke || !stroke.strokeId) return;
  boardStrokes.set(stroke.strokeId, stroke);

  if (boardStrokes.size > MAX_BOARD_STROKES) {
    const oldestKey = boardStrokes.keys().next().value;
    boardStrokes.delete(oldestKey);
  }
}

function registerSocketHandlers(io) {
  io.on('connection', (socket) => {
    onlineCount += 1;

    // Every connection gets a stable identity for the rest of its
    // session: a userId (the socket id is already unique and
    // per-connection, so it doubles as the user id) and a cursor
    // color assigned round-robin from a fixed palette.
    const userId = socket.id;
    const color = nextColor();
    users.set(socket.id, { userId, color });

    console.log(`[socket] client connected  (${userId}) color=${color} — online: ${onlineCount}`);

    // Let the newly connected client know the handshake succeeded,
    // including its assigned identity. Board contents are NOT pushed
    // here — the client explicitly asks for them via sync:request,
    // keeping this event small and the sync strategy explicit.
    socket.emit('connection:ack', {
      id: socket.id,
      userId,
      color,
      onlineCount,
      serverTime: Date.now(),
    });
    io.emit('presence:update', { onlineCount });

    // ---------------- Late-joiner / reconnect board sync ----------------
    socket.on('sync:request', () => {
      socket.emit('sync:response', {
        strokes: Array.from(boardStrokes.values()),
        onlineCount,
      });
    });

    // ---------------- Stroke synchronization ----------------
    // stroke:start / stroke:point are pure relays — nothing to persist,
    // they're just live drawing feedback for everyone else.
    socket.on('stroke:start', (payload) => {
      if (!payload || !payload.strokeId) return;
      socket.broadcast.emit('stroke:start', { ...payload, userId });
    });

    socket.on('stroke:point', (payload) => {
      if (!payload || !payload.strokeId || !payload.point) return;
      socket.broadcast.emit('stroke:point', payload);
    });

    socket.on('stroke:end', (payload) => {
      if (!payload || !payload.strokeId) return;
      const stroke = { ...payload, userId };
      addStrokeToBoard(stroke);
      socket.broadcast.emit('stroke:end', stroke);
    });

    // ---------------- Cursor synchronization ----------------
    socket.on('cursor:update', (point) => {
      if (!point || typeof point.x !== 'number' || typeof point.y !== 'number') return;
      socket.broadcast.emit('cursor:update', { userId, color, x: point.x, y: point.y });
    });

    // ---------------- Shared clear ----------------
    socket.on('clear', () => {
      boardStrokes.clear();
      io.emit('clear', { userId });
      console.log(`[socket] board cleared by ${userId}`);
    });

    // ---------------- Disconnect ----------------
    socket.on('disconnect', (reason) => {
      onlineCount = Math.max(0, onlineCount - 1);
      users.delete(socket.id);

      console.log(`[socket] client disconnected (${userId}) — reason: ${reason} — online: ${onlineCount}`);

      io.emit('presence:update', { onlineCount });
      // Lets every remaining client immediately drop this user's
      // cursor rather than leaving a stale dot on screen.
      io.emit('user:left', { userId });
    });
  });
}

module.exports = registerSocketHandlers;
