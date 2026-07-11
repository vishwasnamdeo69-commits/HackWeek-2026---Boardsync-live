# BoardSync

**Real-Time Collaborative Whiteboard** — Phase 2: Live Collaboration

BoardSync is a collaborative whiteboard in the spirit of Excalidraw Live and FigJam. **Phase 1** shipped a polished, fully local whiteboard plus the server/connection scaffolding. **Phase 2** (this update) turns that foundation into a real multiplayer whiteboard: strokes, cursors, and clears now sync live across every connected browser.

---

## ✅ Features completed in Phase 1

**Drawing**
- Smooth freehand drawing with Pen and Eraser tools
- Mouse, touch, and stylus support via the Pointer Events API
- Quadratic-curve interpolation for gap-free, continuous strokes
- 5 brush sizes (2 / 4 / 8 / 12 / 16px) with a live preview dot
- 6 preset colors plus a custom color picker
- Local undo / redo (up to 100 strokes)
- Clear canvas, with a confirmation toast

**Canvas**
- Responsive, full-workspace canvas that recenters and rescales
- High-DPI (Retina) scaling via `devicePixelRatio`
- Redraws cleanly on window resize

**Interface**
- Sticky, blurred-glass navbar with logo, connection status, and an online-user placeholder
- Floating glassmorphic toolbar with a signature sliding "active tool" pill
- Live status bar showing current tool, brush size, cursor coordinates, and canvas dimensions
- Toast notification system
- Dark-first, minimal visual language (Inter type, soft shadows, large spacing)

**Connectivity**
- Express server serving the static client
- Socket.IO connection established end-to-end: connect → server acknowledgment → live online-count → disconnect
- Connection state reflected in the navbar in real time
- **No stroke data is sent over the socket** — this phase only proves the transport

**Accessibility**
- Full keyboard shortcuts (see below)
- Visible focus states on every interactive element
- ARIA labels on toolbar controls and live regions for status/toasts
- `prefers-reduced-motion` respected throughout

**Responsiveness**
- Desktop, tablet, and mobile layouts
- Touch-friendly hit targets on coarse pointers

---

## ✅ Features completed in Phase 2

**Real-time drawing**
- Every stroke drawn by one browser appears live in every other connected browser
- Remote strokes render pixel-identical to local ones — same color, brush size, and smooth quadratic-curve interpolation, including eraser compositing
- Works with any number of simultaneous users (tested with 2–5 browser windows)

**User identity**
- Every connection is assigned a unique `userId` and a cursor color from a fixed 8-color palette (round-robin), stored in server-side connection state

**Live remote cursors**
- Every connected user's pointer appears as a colored dot + label, layered over the canvas
- Cursor position updates are throttled client-side (~20/sec) and interpolated with a CSS transition for smooth perceived movement
- A user's cursor disappears immediately when they disconnect

**Shared clear**
- Clearing now opens a confirmation modal ("This clears the canvas for everyone connected")
- On confirm, the clear is sent to the server and broadcast to **all** clients, including the one who requested it — no client clears optimistically, so everyone's board always matches
- Clients that didn't trigger the clear see a "Board cleared by another user" toast

**Connection recovery**
- If the connection drops, the navbar shows "Reconnecting…" and Socket.IO's built-in reconnection logic keeps retrying
- On reconnect, the client automatically re-syncs the board — no manual refresh needed, no crash

**Late-joiner sync**
- New connections request the current board (`sync:request` → `sync:response`) right after connecting and render it immediately
- The server only stores finalized strokes (from `stroke:end`), not every intermediate point, keeping the sync payload small

**Performance**
- Pointer movement is throttled before hitting the network (40ms for strokes, 50ms for cursors) — every point is still drawn locally in full, only the network traffic is throttled
- The server caps in-memory board history at 400 strokes (oldest evicted first) to keep memory flat during long sessions
- Local undo/redo continues to only ever touch a user's own strokes, never a collaborator's

---

## ⌨️ Keyboard shortcuts

| Shortcut | Action |
|---|---|
| `P` | Pen tool |
| `E` | Eraser tool |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Shift + Z` or `Ctrl/Cmd + Y` | Redo |
| `Shift + Delete/Backspace` | Open clear-canvas confirmation |
| `Escape` | Close the clear-canvas confirmation modal |

---

## 📁 Folder structure

```
BoardSync/
├── server/
│   ├── server.js        # Express app + HTTP server + Socket.IO bootstrap
│   └── socket.js         # Connection lifecycle + real-time relay (strokes, cursors, clear, sync)
│
├── public/
│   ├── index.html        # Navbar → Canvas → Toolbar → Status bar shell
│   ├── css/
│   │   ├── variables.css     # Design tokens (color, type, spacing, shadow, motion)
│   │   ├── base.css          # Reset + global typography + focus states
│   │   ├── layout.css        # Structural positioning
│   │   ├── components.css    # Navbar, buttons, canvas, toolbar, toasts
│   │   ├── animations.css    # Keyframes + reduced-motion overrides
│   │   └── responsive.css    # Tablet / mobile breakpoints
│   └── js/
│       ├── app.js            # Composition root — wires everything together
│       ├── canvas.js         # CanvasManager: sizing, pointer input, undo/redo, remote strokes
│       ├── renderer.js       # Pure drawing functions (stroke → pixels)
│       ├── toolbar.js        # ToolbarController: tool/color/size UI + shortcuts
│       ├── socket-client.js  # Phase 2 — owns the Socket.IO connection end-to-end
│       ├── cursors.js        # Phase 2 — CursorManager: renders remote user cursors
│       ├── state.js          # Centralized observable store
│       ├── constants.js      # Shared enums (tools, sizes, socket event names, user colors)
│       └── utils.js          # Pure helper functions
│
├── package.json
├── LICENSE
└── README.md
```

---

## 🧱 Tech stack

**Frontend:** HTML5, CSS3, vanilla JavaScript (ES Modules), Canvas API — no frameworks.
**Backend:** Node.js, Express, Socket.IO.

---

## 🚀 Setup

```bash
npm install
```

## ▶️ Running the server

```bash
npm start
```

Then open **http://localhost:3000** in your browser. The server listens on `PORT` (defaults to `3000`).

---

## 🏗️ Architecture overview

### Canvas rendering
`canvas.js` (`CanvasManager`) owns the `<canvas>` element's lifecycle: it sizes the bitmap against `devicePixelRatio` for crisp Retina output, listens for Pointer Events, and maintains the local `strokes` / `redoStack` arrays. It never draws pixels itself — every draw call is delegated to `renderer.js`, which exposes pure functions (`drawStroke`, `drawIncrementalSegment`, `redrawAll`, `clearCanvas`) that take a canvas context and stroke data and have no knowledge of input handling. This split means Phase 2 can swap in remote strokes without touching rendering code, and the renderer could be unit-tested in isolation.

Freehand smoothing uses quadratic Bézier curves through the midpoints of consecutive pointer samples — the standard technique for turning discrete `pointermove` events into a continuous line with no visible segments or gaps.

### Socket.IO connection architecture
`server/socket.js` registers a single `connection` handler that acknowledges the client (`connection:ack`), assigns it a `userId` + cursor color, tracks an in-memory online count, and broadcasts `presence:update` on connect/disconnect. As of Phase 2, the same handler also relays drawing and presence events — see below. `public/js/socket-client.js` is the sole client-side module that touches `socket.io`; every other module (canvas, cursors, toolbar) stays network-agnostic and is driven through plain JS function hooks (`onLocalStrokeStart`, `onLocalCursorMove`, etc.) that socket-client.js wires up.

### Real-time architecture (Phase 2)

**Socket event flow**

| Event | Direction | Payload | Purpose |
|---|---|---|---|
| `connection:ack` | server → client (self) | `{ id, userId, color, onlineCount, serverTime }` | Assigns identity on connect |
| `sync:request` | client → server | *(none)* | "Send me the current board" |
| `sync:response` | server → client (self) | `{ strokes, onlineCount }` | Late-joiner / reconnect board snapshot |
| `presence:update` | server → all clients | `{ onlineCount }` | Online user count |
| `stroke:start` | client → server → others | `{ strokeId, userId, tool, color, size, points, timestamp }` | A new stroke began |
| `stroke:point` | client → server → others | `{ strokeId, point }` | Live in-progress point (throttled) |
| `stroke:end` | client → server → others | `{ strokeId, userId, tool, color, size, points, timestamp }` | Finalized stroke, full point list |
| `cursor:update` | client → server → others | `{ x, y }` in / `{ userId, color, x, y }` out | Live pointer position (throttled) |
| `clear` | client → server → **all** clients | `{ userId }` | Shared board clear |
| `user:left` | server → all clients | `{ userId }` | Lets clients drop a stale cursor immediately |

**Stroke synchronization.** `stroke:start` and `stroke:point` are pure relays — the server forwards them to every *other* client (`socket.broadcast.emit`, which excludes the sender) purely for live visual feedback; nothing is persisted. `stroke:end` carries the complete point list and is the one event the server stores, keyed by `strokeId` in an in-memory `Map`. Sending the full list on `stroke:end` — rather than relying solely on the accumulated `stroke:point` events — makes every finished stroke self-contained: a client that missed a point mid-draw (or missed `stroke:start` entirely) still ends up with a pixel-identical stroke once `stroke:end` arrives, because `CanvasManager.endRemoteStroke()` always redraws from that event's own `points` array. This is also what makes the local user never see a duplicate of their own stroke: the server only ever broadcasts to *other* sockets, so the sender's own emitted events never come back to them.

**Board synchronization (late joiners).** Rather than pushing the whole board to every new connection unprompted, the client explicitly asks for it: right after receiving `connection:ack`, `socket-client.js` emits `sync:request`, and the server replies with `sync:response` containing every currently-stored stroke. `CanvasManager.loadStrokes()` replaces the local board with that snapshot in one redraw. The same request/response pair fires again automatically after a reconnect, since a fresh `connect` → `connection:ack` cycle happens whenever Socket.IO re-establishes the session — no special-cased "was this a reconnect?" logic was needed.

**Remote cursors.** `cursors.js`'s `CursorManager` renders each user's pointer as a DOM element (colored dot + label) positioned absolutely over the canvas, rather than drawing cursors onto the canvas bitmap itself — this keeps cursors from ever being "baked in" or interfering with eraser compositing. Positions arrive throttled (~20/sec) from the server and movement between updates is smoothed with a short CSS `transition: transform`, so cursors glide rather than jump. On `user:left`, the corresponding element is removed immediately.

**Shared clear.** The client never clears its own canvas optimistically. Pressing "Clear canvas" opens a confirmation modal; on confirm, the client only emits `clear` — the actual `CanvasManager.clear()` call happens inside the `clear` event handler, which fires for **every** client (the server uses `io.emit`, not `socket.broadcast.emit`, specifically so the requester goes through the same code path as everyone else). This guarantees there's never a moment where the initiator's board and everyone else's disagree.

**Connection recovery.** Socket.IO's client reconnects automatically by default. `socket-client.js` listens to the underlying Manager's `reconnect_attempt` / `reconnect` / `reconnect_failed` events purely to keep the navbar's connection pill honest ("Reconnecting…" → "Connected"); no manual retry logic was needed, and drawing/cursor state is naturally restored via the sync flow described above once the socket reconnects.

**Performance.** Every pointer sample is still drawn locally at full resolution — throttling only affects what goes out over the network (`STROKE_POINT_THROTTLE_MS = 40`, `CURSOR_THROTTLE_MS = 50` in `constants.js`), which keeps local drawing smooth while capping outbound event volume regardless of how fast the mouse moves. Server-side, `boardStrokes` is capped at 400 entries with oldest-first eviction so memory stays flat across long sessions instead of growing without bound.

### State management
`state.js` is a minimal observable store: a single `state` object, a `setState(partial)` that merges and notifies, and `subscribe(listener)` for reactive rendering. `toolbar.js` and `app.js` both subscribe to re-render whenever tool, color, brush size, connection, or canvas-size fields change, so the DOM never falls out of sync with state. This is deliberately framework-free but follows the same one-way-data-flow shape a future React/Vue port (or Phase 2's multiplayer state) could adopt without a rewrite.

### Design system
Every color, font, spacing value, radius, shadow, and animation timing is defined once in `variables.css` as CSS custom properties. The other stylesheets only ever reference tokens — never raw hex codes or magic numbers — which keeps the dark, glassmorphic aesthetic consistent and makes a future theme change (e.g., a light mode) a one-file edit.

---

## 🧪 Testing Phase 1 (single browser)

1. Run `npm install && npm start`.
2. Open `http://localhost:3000` — the navbar should show "Connecting…" then flip to "Connected" with a green pulsing dot.
3. Draw with the mouse (or touch on a tablet/phone) — strokes should be smooth with no gaps.
4. Switch to the Eraser (`E` key or toolbar button) and erase part of a stroke.
5. Change brush color (preset swatch or custom picker) and size (slider) — the preview dot updates live.
6. Draw a few strokes, then `Ctrl/Cmd+Z` to undo and `Ctrl/Cmd+Shift+Z` to redo.
7. Resize the browser window / rotate a mobile device — canvas recenters, toolbar remains usable, status bar adapts.
8. Tab through the UI with keyboard only — every control should show a visible focus ring.

## 🧪 Testing Phase 2 (real-time collaboration — use two or more browser windows)

1. Run `npm install && npm start`, then open `http://localhost:3000` in **Browser A** and **Browser B** side by side (a third window is a good extra check).
2. Both navbars should show "Connected" and an online count that includes every open window (e.g. "2 online").
3. **Draw in Browser A** — the stroke should appear in Browser B (and C) live, with matching color/size/smoothing, while it's still being drawn (not just after lift-off).
4. **Draw in Browser B** at the same time — both users should be able to draw simultaneously with no strokes disappearing or overwriting each other.
5. Move the mouse over the canvas in Browser A without drawing — a colored dot with a label should glide smoothly across Browser B's canvas at the same position.
6. In Browser A, click **Clear canvas** — a confirmation modal should appear. Confirm it: both Browser A and Browser B should clear at the same time. Browser A sees "Board cleared"; Browser B sees "Board cleared by another user".
7. Open a **third browser window** after A and B already have drawings on the board — it should show the existing drawings immediately on load (late-joiner sync), without needing to refresh.
8. Stop the server (`Ctrl+C` in the terminal) while both browsers are open — both navbars should show "Reconnecting…". Restart the server (`npm start`) — both should reconnect, show "Connected" again, and a "Board synced" toast, with drawings intact.
9. Close Browser B — its cursor should disappear from Browser A within about a second.
10. Open the browser dev console in both windows throughout the above — there should be no errors.

---

## ⚠️ Known limitations (Phase 2)

- **No persistence.** The board lives entirely in server memory — restarting the server clears it for everyone (existing clients will resync to an empty board).
- **No rooms.** Everyone who opens the app connects to the same single board; there's no way to create or join a separate session yet.
- **Undo/redo isn't synchronized.** Each user's undo/redo only affects strokes *they* drew, and only for the current session — it intentionally never rewinds a collaborator's work.
- **No auth/accounts.** Users are anonymous, identified only by a per-connection `userId` (the socket id) that changes every time they reconnect.
- **Board history caps at 400 strokes** in server memory (oldest evicted first) — appropriate for a working session, not indefinite persistence.
- **Redo after reconnect is reset.** Since a reconnect re-syncs the whole board as "remote" strokes, a user's local redo stack from before the drop is cleared (their strokes are still on the board — just no longer personally undoable).

## 🗺️ Roadmap — what Phase 3 will build

- Board/session rooms with shareable links, so multiple independent boards can run at once
- Persistence (save/load boards to a database instead of in-memory)
- Accounts/auth and named users, replacing anonymous per-connection identity
- Synchronized undo/redo (operational transform or CRDT-based conflict resolution)
- Multi-user avatars in the navbar (replacing the online-count-only placeholder)
- Voice chat and file/image uploads onto the board
- Infinite/pannable canvas

---

## 📄 License

MIT — see [LICENSE](./LICENSE).
