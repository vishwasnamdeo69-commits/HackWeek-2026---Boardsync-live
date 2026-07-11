/**
 * BoardSync — Toolbar Controller
 * --------------------------------
 * Wires the floating toolbar DOM to centralized state and the
 * CanvasManager. Owns the sliding active-tool pill, color swatches,
 * brush size slider + live preview, undo/redo/clear buttons, and
 * keyboard shortcuts. No drawing logic lives here — this module only
 * ever calls out to `state.js` (source of truth) and `canvasManager`
 * (the thing that owns strokes).
 */

import { getState, setState, subscribe, getBrushSize } from './state.js';
import { TOOLS, BRUSH_SIZES } from './constants.js';

export class ToolbarController {
  constructor({ canvasManager, onRequestClear, onToast }) {
    this.canvasManager = canvasManager;
    this.onRequestClear = onRequestClear;
    this.onToast = onToast;

    this.toolGroup = document.getElementById('toolGroup');
    this.activePill = document.getElementById('activePill');
    this.toolButtons = Array.from(document.querySelectorAll('.tool-btn[data-tool]'));

    this.colorGroup = document.getElementById('colorGroup');
    this.colorSwatches = Array.from(document.querySelectorAll('.color-swatch[data-color]'));
    this.customColorInput = document.getElementById('customColor');
    this.customColorLabel = document.querySelector('.color-swatch--custom');

    this.brushSlider = document.getElementById('brushSize');
    this.brushPreview = document.getElementById('brushPreview');

    this.undoBtn = document.getElementById('undoBtn');
    this.redoBtn = document.getElementById('redoBtn');
    this.clearBtn = document.getElementById('clearBtn');

    this.statusTool = document.getElementById('statusTool');
    this.statusSize = document.getElementById('statusSize');
  }

  init() {
    this._bindToolButtons();
    this._bindColorControls();
    this._bindBrushSlider();
    this._bindActionButtons();
    this._bindKeyboardShortcuts();

    subscribe((state) => this._render(state));

    // Position the pill correctly once layout has settled, and again
    // on viewport resize since button positions shift on mobile.
    requestAnimationFrame(() => this._movePillToActiveTool());
    window.addEventListener('resize', () => this._movePillToActiveTool());

    this._render(getState());
  }

  // ---------------------------------------------------------------
  // Tool switching (pen / eraser)
  // ---------------------------------------------------------------

  _bindToolButtons() {
    this.toolButtons.forEach((btn) => {
      btn.addEventListener('click', () => this.setTool(btn.dataset.tool));
    });
  }

  setTool(tool) {
    if (!Object.values(TOOLS).includes(tool)) return;
    setState({ currentTool: tool });
  }

  _movePillToActiveTool() {
    const activeBtn = this.toolButtons.find((btn) => btn.dataset.tool === getState().currentTool);
    if (!activeBtn || !this.activePill) return;

    const groupRect = this.toolGroup.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    const offsetX = btnRect.left - groupRect.left;

    this.activePill.style.transform = `translateX(${offsetX}px)`;
  }

  // ---------------------------------------------------------------
  // Color picker
  // ---------------------------------------------------------------

  _bindColorControls() {
    this.colorSwatches.forEach((swatch) => {
      swatch.addEventListener('click', () => {
        setState({ brushColor: swatch.dataset.color });
      });
    });

    this.customColorInput.addEventListener('input', (event) => {
      setState({ brushColor: event.target.value });
    });
  }

  _syncColorSwatches(color) {
    let matchedPreset = false;

    this.colorSwatches.forEach((swatch) => {
      const isActive = swatch.dataset.color.toLowerCase() === color.toLowerCase();
      swatch.classList.toggle('is-active', isActive);
      swatch.setAttribute('aria-pressed', String(isActive));
      if (isActive) matchedPreset = true;
    });

    this.customColorLabel.classList.toggle('is-active', !matchedPreset);
    if (!matchedPreset) {
      this.customColorInput.value = color;
    }
  }

  // ---------------------------------------------------------------
  // Brush size
  // ---------------------------------------------------------------

  _bindBrushSlider() {
    this.brushSlider.addEventListener('input', (event) => {
      setState({ brushSizeIndex: Number(event.target.value) });
    });
  }

  _syncBrushPreview(size, color) {
    const clamped = Math.max(6, Math.min(24, size + 4));
    this.brushPreview.style.setProperty('--preview-size', `${clamped}px`);
    this.brushPreview.style.setProperty('--preview-color', color);
  }

  // ---------------------------------------------------------------
  // Undo / redo / clear
  // ---------------------------------------------------------------

  _bindActionButtons() {
    this.undoBtn.addEventListener('click', () => this.canvasManager.undo());
    this.redoBtn.addEventListener('click', () => this.canvasManager.redo());
    this.clearBtn.addEventListener('click', () => this._handleClear());
  }

  /**
   * Clearing is now a shared, confirmed action (Phase 2): the toolbar
   * only asks for confirmation. The actual clear happens once the
   * server broadcasts it back to every client — see socket-client.js —
   * so this client's own board updates the same way everyone else's does.
   */
  _handleClear() {
    if (this.canvasManager.strokes.length === 0) {
      this.onToast?.('Canvas is already empty', 'info');
      return;
    }
    this.onRequestClear?.();
  }

  // ---------------------------------------------------------------
  // Keyboard shortcuts
  // ---------------------------------------------------------------

  _bindKeyboardShortcuts() {
    window.addEventListener('keydown', (event) => {
      const target = event.target;
      const isTyping = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA');
      if (isTyping) return;

      const key = event.key.toLowerCase();
      const isMeta = event.ctrlKey || event.metaKey;

      if (isMeta && key === 'z' && event.shiftKey) {
        event.preventDefault();
        this.canvasManager.redo();
        return;
      }
      if (isMeta && key === 'z') {
        event.preventDefault();
        this.canvasManager.undo();
        return;
      }
      if (isMeta && key === 'y') {
        event.preventDefault();
        this.canvasManager.redo();
        return;
      }

      if (key === 'p') this.setTool(TOOLS.PEN);
      if (key === 'e') this.setTool(TOOLS.ERASER);
      if (key === 'delete' || key === 'backspace') {
        if (event.shiftKey) {
          event.preventDefault();
          this._handleClear();
        }
      }
    });
  }

  // ---------------------------------------------------------------
  // Render (state -> DOM)
  // ---------------------------------------------------------------

  _render(state) {
    // Tool indicator + pressed states
    this.toolButtons.forEach((btn) => {
      const isActive = btn.dataset.tool === state.currentTool;
      btn.setAttribute('aria-pressed', String(isActive));
    });
    this._movePillToActiveTool();

    // Color
    this._syncColorSwatches(state.brushColor);

    // Brush size
    const size = getBrushSize();
    this.brushSlider.value = String(state.brushSizeIndex);
    this._syncBrushPreview(size, state.brushColor);

    // Undo/redo enabled state
    this.undoBtn.disabled = !state.canUndo;
    this.redoBtn.disabled = !state.canRedo;

    // Status bar
    const toolLabel = state.currentTool === TOOLS.PEN ? 'Pen' : 'Eraser';
    this.statusTool.textContent = `Tool: ${toolLabel}`;
    this.statusSize.textContent = `Size: ${size}px`;
  }
}
