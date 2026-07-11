/**
 * BoardSync — App Bootstrap
 * ---------------------------
 * Composition root. Instantiates the canvas + toolbar + cursor layer,
 * opens the Socket.IO connection via socket-client.js, and keeps the
 * navbar/status bar/modal in sync with centralized state. No drawing
 * or networking *logic* lives here — this file only wires already-built
 * modules together.
 *
 * Phase 2: real-time collaboration is live. Strokes, cursors, and
 * clears now sync across every connected browser via socket-client.js;
 * this file's job is unchanged in spirit — compose modules, reflect
 * state into the DOM — just with more modules to compose.
 */

import { getState, setState, subscribe } from './state.js';
import { CONNECTION_STATES, TOAST_DURATION_MS } from './constants.js';
import { formatCoords, formatDims } from './utils.js';
import { CanvasManager } from './canvas.js';
import { ToolbarController } from './toolbar.js';
import { CursorManager } from './cursors.js';
import { initSocketClient } from './socket-client.js';

// ---------------------------------------------------------------
// DOM references
// ---------------------------------------------------------------

const boardEl = document.getElementById('board');
const canvasFrameEl = document.getElementById('canvasFrame');
const cursorLayerEl = document.getElementById('cursorLayer');

const connectionStatusEl = document.getElementById('connectionStatus');
const connectionLabelEl = document.getElementById('connectionLabel');
const onlineCountEl = document.getElementById('onlineCount');

const statusCoordsEl = document.getElementById('statusCoords');
const statusDimsEl = document.getElementById('statusDims');
const statusZoomEl = document.getElementById('statusZoom');

const toastStackEl = document.getElementById('toastStack');

const clearModalEl = document.getElementById('clearModal');
const clearModalCancelBtn = document.getElementById('clearModalCancel');
const clearModalConfirmBtn = document.getElementById('clearModalConfirm');

// ---------------------------------------------------------------
// Toast system
// ---------------------------------------------------------------

function showToast(message, variant = 'info') {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.setAttribute('role', 'status');

  const dot = document.createElement('span');
  dot.className = 'toast__dot';
  if (variant === 'success') dot.style.background = 'var(--color-success)';
  if (variant === 'danger') dot.style.background = 'var(--color-danger)';

  const text = document.createElement('span');
  text.textContent = message;

  toast.append(dot, text);
  toastStackEl.appendChild(toast);

  const remove = () => {
    toast.dataset.leaving = 'true';
    toast.addEventListener('animationend', () => toast.remove(), { once: true });
  };

  setTimeout(remove, TOAST_DURATION_MS);
}

// ---------------------------------------------------------------
// Canvas + cursors + toolbar
// ---------------------------------------------------------------

const canvasManager = new CanvasManager(boardEl, canvasFrameEl);
canvasManager.init();

canvasManager.onPointerPosition = (point) => {
  statusCoordsEl.textContent = formatCoords(point.x, point.y);
};

const cursorManager = new CursorManager(cursorLayerEl);

// Stroke broadcasting, cursor broadcasting, and remote-event handling
// are all wired onto canvasManager/cursorManager inside initSocketClient
// (see below) — CanvasManager itself stays network-agnostic.

const toolbarController = new ToolbarController({
  canvasManager,
  onRequestClear: () => openClearModal(),
  onToast: showToast,
});
toolbarController.init();

// ---------------------------------------------------------------
// Clear-board confirmation modal (Phase 2)
// ---------------------------------------------------------------

function openClearModal() {
  clearModalEl.hidden = false;
  clearModalConfirmBtn.focus();
}

function closeClearModal() {
  clearModalEl.hidden = true;
  toolbarController.clearBtn.focus();
}

clearModalCancelBtn.addEventListener('click', closeClearModal);

clearModalEl.addEventListener('click', (event) => {
  if (event.target === clearModalEl) closeClearModal();
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !clearModalEl.hidden) closeClearModal();
});

clearModalConfirmBtn.addEventListener('click', () => {
  closeClearModal();
  // Ask the server to clear — every client (including this one)
  // applies the clear only once the server broadcasts it back. See
  // socket-client.js's `clear` handler for why this client doesn't
  // clear itself optimistically here.
  socketClient?.requestClear();
});

// ---------------------------------------------------------------
// Status bar: canvas dimensions + zoom (Phase 1 has no zoom yet,
// so this is a fixed placeholder future phases can wire up).
// ---------------------------------------------------------------

function renderCanvasDims(state) {
  statusDimsEl.textContent = formatDims(state.canvasWidth, state.canvasHeight);
  statusZoomEl.textContent = '100%';
}

subscribe(renderCanvasDims);
renderCanvasDims(getState());

// ---------------------------------------------------------------
// Socket.IO connection architecture
// ---------------------------------------------------------------

function renderConnectionState(state) {
  connectionStatusEl.dataset.state = state.connectionState;

  const labels = {
    [CONNECTION_STATES.CONNECTING]: 'Connecting…',
    [CONNECTION_STATES.CONNECTED]: 'Connected',
    [CONNECTION_STATES.RECONNECTING]: 'Reconnecting…',
    [CONNECTION_STATES.DISCONNECTED]: 'Offline',
  };
  connectionLabelEl.textContent = labels[state.connectionState];

  const count = state.onlineCount;
  onlineCountEl.textContent = `${count} online`;
}

subscribe(renderConnectionState);
renderConnectionState(getState());

// ---------------------------------------------------------------
// Socket.IO — real-time collaboration (Phase 2)
// ---------------------------------------------------------------
// All connection lifecycle, stroke sync, cursor sync, shared clear,
// and board sync logic lives in socket-client.js. This call is the
// entire integration point: it wires its hooks onto canvasManager and
// cursorManager and hands back a small API (currently just
// `requestClear`) for the parts of the UI that need to talk back out.

const socketClient = initSocketClient({ canvasManager, cursorManager, showToast });

// ---------------------------------------------------------------
// Reduced-motion-aware first-load toast
// ---------------------------------------------------------------

window.addEventListener('load', () => {
  document.body.classList.add('is-ready');
});
