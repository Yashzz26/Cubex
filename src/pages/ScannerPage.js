import CameraManager, { CAMERA_ERROR_CODES, CAMERA_STATES } from '../scanner/CameraManager.js';
import FrameProcessor from '../scanner/FrameProcessor.js';
import GridSampler, { summarizeSampleQuality } from '../scanner/GridSampler.js';
import ColorClassifier from '../scanner/ColorClassifier.js';
import ScanSession from '../scanner/ScanSession.js';
import {
  DEFAULT_CELL_INSET,
  DEFAULT_GRID_SIZE,
  DEFAULT_REGION_SCALE,
  DEFAULT_SCAN_REGION,
  MAX_REGION_SCALE,
  MIN_REGION_SCALE,
  buildScanRegion,
  computeNormalizedGrid,
  computeStickerGrid,
  normalizeGridSize
} from '../scanner/StickerGridMapper.js';
import storageManager from '../storage/StorageManager.js';
import router from '../core/Router.js';
import { SCAN_ORDER, SUPPORTED_CUBE_SIZES } from '../utils/constants.js';

export const SCANNER_DEFAULT_REGION = DEFAULT_SCAN_REGION;
const DEFAULT_FALLBACK_VIEWPORT_PX = 400;

const COLOR_HEX_MAP = Object.freeze({
  W: '#ffffff',
  Y: '#ffcc00',
  R: '#ff3b30',
  O: '#ff9500',
  B: '#0066d6',
  G: '#34c759'
});

const COLOR_INK_MAP = Object.freeze({
  W: '#1d2024',
  Y: '#1d2024',
  R: '#1d2024',
  O: '#1d2024',
  B: '#ffffff',
  G: '#1d2024'
});

const COLOR_LABEL = Object.freeze({
  W: 'White',
  Y: 'Yellow',
  R: 'Red',
  O: 'Orange',
  B: 'Blue',
  G: 'Green'
});

const FACE_LABEL = Object.freeze({
  F: 'Front',
  R: 'Right',
  B: 'Back',
  L: 'Left',
  U: 'Up',
  D: 'Down'
});

const FACE_CENTER_COLOR = Object.freeze({
  F: { code: 'G', name: 'Green center' },
  R: { code: 'R', name: 'Red center' },
  B: { code: 'B', name: 'Blue center' },
  L: { code: 'O', name: 'Orange center' },
  U: { code: 'W', name: 'White center' },
  D: { code: 'Y', name: 'Yellow center' }
});

const SCANNER_ICONS = Object.freeze({
  camera: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>',
  cameraOff: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="2" y1="2" x2="22" y2="22"/><path d="M7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16"/><path d="M22 16.5V9a2 2 0 0 0-2-2h-3l-2.5-3h-5l-.8.9"/></svg>',
  stop: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
  mirror: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18"/><path d="m8 7-5 5 5 5V7z"/><path d="m16 7 5 5-5 5V7z"/></svg>',
  back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
  refresh: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  check: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>',
  grid: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/><path d="M15 3v18"/></svg>'
});

/**
 * Normalize cube size to a supported dimension.
 * @param {number} size
 * @returns {number}
 */
export function normalizeScannerSize(size) {
  return normalizeGridSize(size);
}

/**
 * Compute normalized [0..1] grid cell coordinates reserved inside the active
 * capture region for downstream N×N color sampling.
 * @param {number} [size=3]
 * @param {{ x?: number, y?: number, width?: number, height?: number, scale?: number, offsetX?: number, offsetY?: number }} [region]
 * @returns {{ size: number, cellCount: number, region: { x: number, y: number, width: number, height: number }, inset: number, cells: Array<object> }}
 */
export function getReservedOverlaySpec(size = DEFAULT_GRID_SIZE, region = SCANNER_DEFAULT_REGION) {
  const normalized = computeNormalizedGrid(size, region, DEFAULT_CELL_INSET);
  return {
    size: normalized.size,
    cellCount: normalized.cellCount,
    region: normalized.region,
    inset: normalized.inset,
    cells: normalized.cells
  };
}

function formatRegionAttr(region) {
  return [region.x, region.y, region.width, region.height]
    .map((n) => String(Number(n.toFixed(4))))
    .join(',');
}

class ScannerPage {
  constructor(options = {}) {
    this.name = 'ScannerPage';

    // Scanner modules
    this.cameraManager = options.cameraManager || new CameraManager();
    this.frameProcessor = null;
    this.gridSampler = null;
    this.scanSession = new ScanSession();

    // Off-DOM canvas for pixel sampling
    this.offscreenCanvas = null;

    // UI and lifecycle state
    // States: IDLE | REQUESTING | LIVE | CAPTURED | STOPPED | ERROR | UNSUPPORTED
    this.state = 'IDLE';
    this.cubeSize = DEFAULT_GRID_SIZE;
    this.mirrorPreview = false;
    this._mirrorUserOverridden = false;
    this.scanRegion = buildScanRegion({ scale: DEFAULT_REGION_SCALE });
    this.debugOverlay = false;
    this.currentGridSpec = null;

    // Current captured face data
    this.capturedColors = null;
    this.capturedSamples = null;
    this.correctionIndex = null;

    // Lifecycle cleanup guards
    this._abortController = null;
    this._unsubscribeCamera = null;
    this._destroyed = false;
    this.sizeInputs = [];
  }

  render() {
    const sizeOptions = SUPPORTED_CUBE_SIZES.map((size) => `
      <label class="scanner-size">
        <input type="radio" name="scanner-cube-size" value="${size}" ${size === this.cubeSize ? 'checked' : ''}>
        <span class="scanner-size-label">
          ${size}×${size}<span class="scanner-size-check" aria-hidden="true">✓</span>
        </span>
      </label>
    `).join('');

    const spec = getReservedOverlaySpec(this.cubeSize, this.scanRegion);
    const regionAttr = formatRegionAttr(spec.region);
    const regionPercent = Math.round(this.scanRegion.scale * 100);

    return `
      <div class="scanner-workspace" id="scanner-workspace" data-viewport-orientation="landscape">
        <header class="scanner-setup">
          <div class="scanner-header-row">
            <h2>Camera Scanner</h2>
            <a href="#/manual" id="manual-entry-link" class="scanner-manual-link">
              ${SCANNER_ICONS.grid}
              <span>Manual input</span>
            </a>
          </div>
          <fieldset class="scanner-size-fieldset">
            <legend>Cube size</legend>
            <div class="scanner-size-options">${sizeOptions}</div>
          </fieldset>
          <p id="scanner-size-note" class="scanner-size-note" hidden></p>
        </header>

        <section class="scanner-stage" aria-label="Camera viewfinder">
          <div id="scanner-progress-wrap" class="scanner-progress-wrap" hidden>
            <div class="scanner-progress-header">
              <span id="progress-label" class="scanner-progress-count">Face 1 of 6</span>
              <span class="scanner-face-chip">
                <span id="face-swatch-dot" class="scanner-face-swatch" style="background: #34c759;" aria-hidden="true"></span>
                <span id="face-name-label">Front face</span>
              </span>
            </div>
            <div class="scanner-progress-track">
              <div id="progress-fill" class="scanner-progress-fill"></div>
            </div>
            <p id="face-hint" class="scanner-face-hint">Align the Green center sticker inside the center cell.</p>
          </div>

          <div id="state-idle" class="scanner-state-panel" data-lifecycle="idle">
            <div class="scanner-state-icon">${SCANNER_ICONS.camera}</div>
            <h3 id="idle-heading">Ready to scan</h3>
            <p id="idle-copy" class="scanner-state-copy">Your camera stays on this device. Capture all 6 faces one by one or switch to manual entry anytime.</p>
          </div>

          <div id="state-requesting" class="scanner-state-panel" hidden>
            <div class="scanner-spinner" aria-hidden="true"></div>
            <h3>Starting camera</h3>
            <p class="scanner-state-copy">Allow camera access in your browser prompt to open the live viewfinder.</p>
            <button id="cancel-request-btn" type="button">Cancel request</button>
          </div>

          <div id="state-error" class="scanner-state-panel is-error" hidden>
            <div class="scanner-state-icon">${SCANNER_ICONS.cameraOff}</div>
            <h3 id="error-heading">Camera unavailable</h3>
            <p id="error-message" class="scanner-state-copy">Camera permission was denied</p>
            <p id="error-guidance" class="scanner-state-guidance" hidden></p>
            <div class="scanner-actions-grid" style="width: 100%; max-width: 300px;">
              <button id="retry-btn" type="button">
                ${SCANNER_ICONS.refresh}
                <span>Try again</span>
              </button>
              <a href="#/manual" class="scanner-manual-link">
                ${SCANNER_ICONS.grid}
                <span>Manual input</span>
              </a>
            </div>
          </div>

          <div id="state-live" class="scanner-live-wrap" hidden>
            <div id="video-container"
                 class="scanner-viewport"
                 data-live="false"
                 data-mirrored="false"
                 data-debug="false"
                 data-video-orientation="square"
                 data-region="${regionAttr}">
              <video id="scanner-video" class="scanner-video" autoplay playsinline muted></video>
              <div class="scanner-center-guide" aria-hidden="true"></div>
              <div id="scan-grid-overlay"
                   class="scanner-grid-overlay"
                   data-size="${spec.size}"
                   data-cell-count="${spec.cellCount}"
                   data-region="${regionAttr}"
                   style="left: ${(spec.region.x * 100).toFixed(2)}%; top: ${(spec.region.y * 100).toFixed(2)}%; width: ${(spec.region.width * 100).toFixed(2)}%; height: ${(spec.region.height * 100).toFixed(2)}%; grid-template-columns: repeat(${spec.size}, minmax(0, 1fr)); grid-template-rows: repeat(${spec.size}, minmax(0, 1fr));">
                ${this._renderOverlayCellsMarkup(spec)}
              </div>
              <div id="scan-bracket-tl" class="scanner-bracket scanner-bracket-tl" aria-hidden="true"></div>
              <div id="scan-bracket-tr" class="scanner-bracket scanner-bracket-tr" aria-hidden="true"></div>
              <div id="scan-bracket-bl" class="scanner-bracket scanner-bracket-bl" aria-hidden="true"></div>
              <div id="scan-bracket-br" class="scanner-bracket scanner-bracket-br" aria-hidden="true"></div>
              <div id="scan-debug-readout" class="scanner-debug-readout" hidden></div>
            </div>
          </div>

          <div id="state-captured" class="scanner-captured-panel" hidden>
            <div class="scanner-captured-header">
              <h3>Review detected face</h3>
              <p class="scanner-state-copy">Select any sticker cell to correct its color before confirming</p>
              <p id="sample-quality-summary" class="scanner-quality-summary" role="status" aria-live="polite" hidden></p>
            </div>

            <div id="preview-grid" class="scanner-preview-grid" role="group" aria-label="Detected ${this.cubeSize}×${this.cubeSize} stickers" data-size="${this.cubeSize}">
              ${this._renderPreviewCellsMarkup(this.cubeSize)}
            </div>

            <div id="correction-palette" class="scanner-correction-palette" hidden>
              <p class="scanner-size-note">Choose sticker color</p>
              <div class="scanner-swatch-row">
                ${['W', 'Y', 'R', 'O', 'B', 'G'].map((code) => `
                  <button type="button"
                          class="correction-swatch"
                          data-color="${code}"
                          aria-label="${COLOR_LABEL[code]}"
                          title="${COLOR_LABEL[code]}"
                          style="background: ${COLOR_HEX_MAP[code]}; color: ${COLOR_INK_MAP[code]};">
                    ${code}
                  </button>
                `).join('')}
              </div>
            </div>

            <div class="scanner-captured-actions">
              <button id="rescan-btn" type="button">
                ${SCANNER_ICONS.refresh}
                <span>Re-scan</span>
              </button>
              <button id="confirm-btn" type="button" class="scanner-primary-btn">
                ${SCANNER_ICONS.check}
                <span>Confirm face</span>
              </button>
            </div>
          </div>
        </section>

        <section class="scanner-controls" aria-label="Scanner controls">
          <div class="scanner-panel">
            <div class="scanner-status-row">
              <div class="scanner-status-indicator">
                <span id="scanner-status-dot" class="scanner-status-dot" data-state="idle" aria-hidden="true"></span>
                <p id="scanner-status-text" role="status" aria-live="polite">Camera idle</p>
              </div>
              <span id="scan-region-tag" class="scanner-region-tag">${spec.size}×${spec.size} · ${spec.cellCount} cells</span>
            </div>

            <div class="scanner-actions-grid">
              <button id="start-btn" type="button" class="scanner-primary-btn">
                ${SCANNER_ICONS.camera}
                <span>Start camera</span>
              </button>
              <button id="stop-btn" type="button" hidden>
                ${SCANNER_ICONS.stop}
                <span>Stop camera</span>
              </button>
              <button id="capture-btn" type="button" class="scanner-primary-btn" disabled hidden>
                ${SCANNER_ICONS.camera}
                <span>Capture face</span>
              </button>
              <button id="back-btn" type="button" hidden>
                ${SCANNER_ICONS.back}
                <span>Previous face</span>
              </button>
            </div>
          </div>

          <div class="scanner-panel scanner-control-group">
            <h3>Camera settings</h3>
            <div class="scanner-field">
              <label for="camera-device-select">Video source</label>
              <select id="camera-device-select" disabled>
                <option value="">Start camera to list devices</option>
              </select>
            </div>
            <div class="scanner-field">
              <div class="scanner-range-header">
                <label for="scan-region-scale">Scan area</label>
                <span id="scan-region-scale-value" class="scanner-range-value">${regionPercent}%</span>
              </div>
              <div class="scanner-range-row">
                <input id="scan-region-scale"
                       class="scanner-range"
                       type="range"
                       min="${Math.round(MIN_REGION_SCALE * 100)}"
                       max="${Math.round(MAX_REGION_SCALE * 100)}"
                       step="1"
                       value="${regionPercent}">
                <button id="scan-region-reset-btn" type="button" class="scanner-compact-btn">Reset</button>
              </div>
            </div>
            <div class="scanner-toggle-row">
              <button id="mirror-toggle-btn" type="button" class="scanner-toggle-btn" aria-pressed="false">
                ${SCANNER_ICONS.mirror}
                <span>Mirror preview</span>
              </button>
              <button id="debug-overlay-toggle-btn" type="button" class="scanner-toggle-btn" aria-pressed="false">
                ${SCANNER_ICONS.grid}
                <span>Grid debug</span>
              </button>
            </div>
          </div>
        </section>
      </div>
    `;
  }

  _renderPreviewCellsMarkup(size) {
    const count = size * size;
    return Array.from({ length: count }, (_, i) => `
      <button type="button"
              class="preview-sticker"
              data-index="${i}"
              id="preview-sticker-${i}"
              aria-label="Sticker ${i + 1}"></button>
    `).join('');
  }

  _bindPreviewCellListeners() {
    const { signal } = this._abortController || {};
    document.querySelectorAll('.preview-sticker').forEach((el) => {
      el.addEventListener('click', () => this._selectStickerForCorrection(parseInt(el.dataset.index, 10)), signal ? { signal } : undefined);
    });
  }

  _renderOverlayCellsMarkup(spec) {
    const insetPct = (spec.inset * 100).toFixed(2);
    return spec.cells.map((cell) => `
      <div class="scanner-grid-cell${cell.isCenter ? ' is-center' : ''}"
           data-index="${cell.index}"
           data-row="${cell.row}"
           data-col="${cell.col}"
           data-region="${formatRegionAttr(cell)}">
        <span class="scanner-sample-window" style="inset: ${insetPct}%;" aria-hidden="true"></span>
        <span class="scanner-cell-debug-index" aria-hidden="true">${cell.index}</span>
      </div>
    `).join('');
  }

  mount() {
    this._abortController?.abort();
    this._abortController = new AbortController();
    const { signal } = this._abortController;
    this._destroyed = false;

    this._unsubscribeCamera?.();
    this._unsubscribeCamera = this.cameraManager.onStateChange((snap) => {
      this._handleCameraStateChange(snap);
    });

    this.sizeInputs = [...document.querySelectorAll('input[name="scanner-cube-size"]')];
    this.sizeInputs.forEach((input) => {
      input.addEventListener('change', () => this._switchSize(Number(input.value)), { signal });
    });

    const startBtn = document.getElementById('start-btn');
    const stopBtn = document.getElementById('stop-btn');
    const cancelRequestBtn = document.getElementById('cancel-request-btn');
    const retryBtn = document.getElementById('retry-btn');
    const captureBtn = document.getElementById('capture-btn');
    const backBtn = document.getElementById('back-btn');
    const rescanBtn = document.getElementById('rescan-btn');
    const confirmBtn = document.getElementById('confirm-btn');
    const deviceSelect = document.getElementById('camera-device-select');
    const mirrorBtn = document.getElementById('mirror-toggle-btn');
    const debugBtn = document.getElementById('debug-overlay-toggle-btn');
    const regionScaleInput = document.getElementById('scan-region-scale');
    const regionResetBtn = document.getElementById('scan-region-reset-btn');
    const videoEl = document.getElementById('scanner-video');

    startBtn?.addEventListener('click', () => this._startCamera(), { signal });
    stopBtn?.addEventListener('click', () => this._stopCamera(), { signal });
    cancelRequestBtn?.addEventListener('click', () => this._stopCamera(), { signal });
    retryBtn?.addEventListener('click', () => this._startCamera(), { signal });
    captureBtn?.addEventListener('click', () => this._captureFrame(), { signal });
    backBtn?.addEventListener('click', () => this._goBack(), { signal });
    rescanBtn?.addEventListener('click', () => this._rescan(), { signal });
    confirmBtn?.addEventListener('click', () => this._confirmFace(), { signal });
    mirrorBtn?.addEventListener('click', () => this._toggleMirror(), { signal });
    debugBtn?.addEventListener('click', () => this._toggleDebugOverlay(), { signal });
    regionScaleInput?.addEventListener('input', (ev) => this._setScanRegionScale(Number(ev.target.value) / 100), { signal });
    regionResetBtn?.addEventListener('click', () => this._resetScanRegion(), { signal });
    deviceSelect?.addEventListener('change', (ev) => this._switchDevice(ev.target.value), { signal });
    videoEl?.addEventListener('loadedmetadata', () => this._syncViewportOrientation(), { signal });
    videoEl?.addEventListener('resize', () => this._syncViewportOrientation(), { signal });

    this._bindPreviewCellListeners();
    document.querySelectorAll('.correction-swatch').forEach((el) => {
      el.addEventListener('click', () => this._applyCorrection(el.dataset.color), { signal });
    });

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => this._syncViewportOrientation(), { signal });
      window.addEventListener('orientationchange', () => this._syncViewportOrientation(), { signal });
      window.screen?.orientation?.addEventListener?.('change', () => this._syncViewportOrientation(), { signal });
      window.addEventListener('pagehide', () => this.cameraManager.stop(), { signal });
    }

    this._syncSizeUI();
    this._syncDebugUI();
    this._syncViewportOrientation();

    const availability = this.cameraManager.getAvailability();
    if (!availability.supported || !availability.secure) {
      this._setState('UNSUPPORTED');
      this._showError(
        availability.message || 'Your browser does not support camera access.',
        availability.guidance || 'Use HTTPS or localhost, or switch to Manual Input.'
      );
      return;
    }

    this.offscreenCanvas = document.createElement('canvas');
    this.offscreenCanvas.width = 640;
    this.offscreenCanvas.height = 640;

    const restored = this.scanSession.restore();
    this._updateProgress();
    if (restored && this.scanSession.currentFaceIndex > 0) {
      this._startCamera();
    } else {
      this._setState('IDLE');
    }
  }

  async _startCamera(deviceId = null) {
    if (this._destroyed) return;
    this._setState('REQUESTING');
    const videoEl = document.getElementById('scanner-video');
    if (!videoEl) return;

    try {
      this.frameProcessor = new FrameProcessor(videoEl, this.offscreenCanvas);
      this.gridSampler = new GridSampler(this.frameProcessor);
      await this.cameraManager.start(videoEl, deviceId ? { deviceId } : {});
      if (this._destroyed) return;

      this._syncViewportOrientation();
      this._setState('LIVE');
      this._updateProgress();
      this._syncControls();
    } catch (err) {
      if (this._destroyed || err?.code === CAMERA_ERROR_CODES.ABORTED) return;
      this._showError(
        err?.message || 'Unable to start camera.',
        err?.guidance || 'Check camera permissions and retry, or continue with Manual Input.'
      );
    }
  }

  _stopCamera() {
    this.capturedColors = null;
    this.capturedSamples = null;
    this.correctionIndex = null;
    this.cameraManager.stop();
    if (this._destroyed) return;
    this._setState('STOPPED');
  }

  async _switchDevice(deviceId) {
    if (!deviceId || this._destroyed) return;
    const videoEl = document.getElementById('scanner-video');
    if (!videoEl) return;
    this._mirrorUserOverridden = false;
    await this._startCamera(deviceId);
  }

  _toggleMirror() {
    this._mirrorUserOverridden = true;
    this.mirrorPreview = !this.mirrorPreview;
    this._syncMirrorUI();
    this._recomputeGridMapping();
  }

  _toggleDebugOverlay() {
    this.debugOverlay = !this.debugOverlay;
    this._syncDebugUI();
    this._recomputeGridMapping();
  }

  _setScanRegionScale(scale) {
    if (!Number.isFinite(scale)) return;
    this.scanRegion = buildScanRegion({ scale });
    this._syncSizeUI();
    this._recomputeGridMapping();
  }

  _resetScanRegion() {
    this.scanRegion = buildScanRegion({ scale: DEFAULT_REGION_SCALE });
    this._syncSizeUI();
    this._recomputeGridMapping();
  }

  getGridSpec() {
    return this.currentGridSpec;
  }

  _switchSize(nextSize) {
    const safeSize = normalizeScannerSize(nextSize);
    if (safeSize === this.cubeSize) return;

    if (this._hasCapturedProgress()) {
      const confirmed = typeof window === 'undefined' || typeof window.confirm !== 'function'
        ? true
        : window.confirm('Switching cube size will reset the current scan progress. Continue?');
      if (!confirmed) {
        const previousInput = this.sizeInputs.find((input) => Number(input.value) === this.cubeSize);
        if (previousInput) {
          previousInput.checked = true;
          previousInput.focus?.();
        }
        return;
      }
      this.scanSession.reset();
      this.capturedColors = null;
      this.capturedSamples = null;
      this.correctionIndex = null;
      if (this.state === 'CAPTURED' && this.cameraManager.isReady()) {
        this._setState('LIVE');
      }
    }

    this.cubeSize = safeSize;
    this._syncSizeUI();
    this._updateProgress();
    this._syncControls();
  }

  _hasCapturedProgress() {
    if (Array.isArray(this.capturedColors)) return true;
    if (this.scanSession.currentFaceIndex > 0) return true;
    return SCAN_ORDER.some((face) => Array.isArray(this.scanSession.faceResults[face]));
  }

  _captureFrame() {
    if (!this.canCapture()) return;
    const frameStatus = this.frameProcessor.captureFrame({ force: true });
    if (!frameStatus || frameStatus.ok === false) {
      const statusText = document.getElementById('scanner-status-text');
      if (statusText) {
        statusText.textContent = frameStatus?.reason === 'zero_size_frame'
          ? 'Waiting for video frame'
          : 'Unable to read camera frame';
      }
      return;
    }

    const gridSpec = this._recomputeGridMapping();
    const samples = typeof this.gridSampler.sampleWithMetadata === 'function'
      ? this.gridSampler.sampleWithMetadata({
          gridSpec,
          size: this.cubeSize,
          mirrored: this.mirrorPreview,
          region: this.scanRegion
        })
      : this.gridSampler.sample();

    this.capturedSamples = samples;
    this.capturedColors = samples.map((sample) => {
      if (sample && sample.valid === false) return '?';
      return ColorClassifier.classify(sample.r, sample.g, sample.b);
    });

    this._setState('CAPTURED');
    this._renderPreviewGrid(this.capturedColors, this.capturedSamples);
  }

  /**
   * Capture requires active READY stream and non-zero video metadata (when mounted).
   * Supports all four sizes (2×2, 3×3, 4×4, 5×5) via StickerGridMapper + robust median extraction.
   * @returns {boolean}
   */
  canCapture() {
    if (!this.cameraManager.isReady() || !this.frameProcessor || !this.gridSampler) return false;
    if (typeof document !== 'undefined') {
      const videoEl = document.getElementById('scanner-video');
      if (videoEl && Number(videoEl.videoWidth) <= 0) return false;
    }
    return true;
  }

  _rescan() {
    this.capturedColors = null;
    this.capturedSamples = null;
    this.correctionIndex = null;
    this._setState(this.cameraManager.isReady() ? 'LIVE' : 'IDLE');
  }

  _confirmFace() {
    const faceCode = this.scanSession.getCurrentFace();
    if (!faceCode || !this.capturedColors) return;
    if (this.capturedColors.includes('?')) return;

    this.scanSession.setFace(faceCode, this.capturedColors);
    this.scanSession.advance();
    this.capturedColors = null;
    this.capturedSamples = null;
    this.correctionIndex = null;

    if (this.scanSession.isComplete()) {
      this._complete();
    } else {
      this._setState('LIVE');
      this._updateProgress();
    }
  }

  _goBack() {
    this.scanSession.goBack();
    this.capturedColors = null;
    this.capturedSamples = null;
    this.correctionIndex = null;
    this._setState(this.cameraManager.isReady() ? 'LIVE' : 'IDLE');
    this._updateProgress();
  }

  _complete() {
    const size = this.cubeSize;
    this.cameraManager.stop();
    if (size === DEFAULT_GRID_SIZE) {
      const stateJSON = this.scanSession.toManualNetStateJSON();
      storageManager.setItem('pending_state', stateJSON);
      this.scanSession.reset();
      router.navigate('solver');
      return;
    }
    this.scanSession.reset();
    this._setState('STOPPED');
    const idleHeading = document.getElementById('idle-heading');
    const idleCopy = document.getElementById('idle-copy');
    if (idleHeading) idleHeading.textContent = `${size}×${size} faces captured`;
    if (idleCopy) idleCopy.textContent = `All 6 ${size}×${size} faces passed extraction. Solver handoff is currently enabled for 3×3 cubes.`;
  }

  _selectStickerForCorrection(index) {
    this.correctionIndex = index;
    document.querySelectorAll('.preview-sticker').forEach((el, i) => {
      el.dataset.selected = i === index ? 'true' : 'false';
    });
    const palette = document.getElementById('correction-palette');
    if (palette) palette.hidden = false;
  }

  _applyCorrection(colorCode) {
    if (this.correctionIndex === null || !this.capturedColors) return;
    this.capturedColors[this.correctionIndex] = colorCode;
    if (this.capturedSamples?.[this.correctionIndex]) {
      this.capturedSamples[this.correctionIndex] = {
        ...this.capturedSamples[this.correctionIndex],
        valid: true,
        quality: 'good',
        reason: null
      };
    }
    const el = document.getElementById(`preview-sticker-${this.correctionIndex}`);
    if (el) {
      el.style.backgroundColor = COLOR_HEX_MAP[colorCode] ?? '#444';
      el.style.color = COLOR_INK_MAP[colorCode] ?? '#1d2024';
      el.textContent = colorCode;
      el.classList.remove('is-rejected');
      el.dataset.quality = 'manual';
      el.setAttribute('aria-label', `Sticker ${this.correctionIndex + 1}: ${COLOR_LABEL[colorCode] || colorCode} (edited)`);
    }
    this.correctionIndex = null;
    document.querySelectorAll('.preview-sticker').forEach((s) => {
      s.dataset.selected = 'false';
    });
    const palette = document.getElementById('correction-palette');
    if (palette) palette.hidden = true;
    this._syncQualitySummary();
  }

  _handleCameraStateChange(snapshot) {
    if (this._destroyed || typeof document === 'undefined') return;

    if (!this._mirrorUserOverridden && snapshot.streamMetadata?.facingMode) {
      this.mirrorPreview = snapshot.streamMetadata.facingMode === 'user';
      this._syncMirrorUI();
    }

    this._syncDeviceSelect(snapshot);
    this._syncStatusBanner(snapshot);
    this._syncControls();
  }

  _syncDeviceSelect(snapshot) {
    const select = document.getElementById('camera-device-select');
    if (!select) return;
    const devices = snapshot.devices || [];

    if (devices.length === 0) {
      select.replaceChildren();
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = snapshot.ready ? 'Default camera active' : 'Start camera to list devices';
      select.appendChild(opt);
      select.disabled = true;
      return;
    }

    select.replaceChildren();
    devices.forEach((device, idx) => {
      const opt = document.createElement('option');
      opt.value = device.deviceId;
      opt.textContent = device.label || `Camera ${idx + 1}`;
      opt.selected = device.deviceId === snapshot.activeDeviceId;
      select.appendChild(opt);
    });
    select.disabled = devices.length <= 1 || snapshot.state === CAMERA_STATES.REQUESTING;
  }

  _syncStatusBanner(snapshot) {
    const dot = document.getElementById('scanner-status-dot');
    const textEl = document.getElementById('scanner-status-text');
    if (!dot || !textEl) return;

    dot.dataset.state = snapshot.state || CAMERA_STATES.IDLE;
    const labels = {
      [CAMERA_STATES.IDLE]: 'Camera idle',
      [CAMERA_STATES.REQUESTING]: 'Requesting camera access',
      [CAMERA_STATES.READY]: 'Camera ready',
      [CAMERA_STATES.STOPPED]: 'Camera stopped',
      [CAMERA_STATES.ERROR]: 'Camera unavailable'
    };
    textEl.textContent = labels[snapshot.state] || 'Camera idle';
  }

  _syncMirrorUI() {
    const video = document.getElementById('scanner-video');
    const container = document.getElementById('video-container');
    const btn = document.getElementById('mirror-toggle-btn');

    if (video) {
      video.classList.toggle('is-mirrored', this.mirrorPreview);
    }
    if (container) {
      container.dataset.mirrored = this.mirrorPreview ? 'true' : 'false';
    }
    if (btn) {
      btn.setAttribute('aria-pressed', this.mirrorPreview ? 'true' : 'false');
    }
  }

  _syncDebugUI() {
    const container = document.getElementById('video-container');
    const btn = document.getElementById('debug-overlay-toggle-btn');
    const readout = document.getElementById('scan-debug-readout');

    if (container) {
      container.dataset.debug = this.debugOverlay ? 'true' : 'false';
    }
    if (btn) {
      btn.setAttribute('aria-pressed', this.debugOverlay ? 'true' : 'false');
    }
    if (readout) {
      readout.hidden = !this.debugOverlay;
    }
  }

  _syncSizeUI() {
    const spec = getReservedOverlaySpec(this.cubeSize, this.scanRegion);
    const regionAttr = formatRegionAttr(spec.region);
    const regionPercent = Math.round(this.scanRegion.scale * 100);
    const regionTag = document.getElementById('scan-region-tag');
    const sizeNote = document.getElementById('scanner-size-note');
    const overlay = document.getElementById('scan-grid-overlay');
    const container = document.getElementById('video-container');
    const rangeInput = document.getElementById('scan-region-scale');
    const rangeValue = document.getElementById('scan-region-scale-value');

    if (regionTag) {
      regionTag.textContent = `${spec.size}×${spec.size} · ${spec.cellCount} cells`;
    }
    if (sizeNote) {
      const showNote = spec.size !== DEFAULT_GRID_SIZE;
      sizeNote.hidden = !showNote;
      sizeNote.textContent = showNote
        ? `${spec.size}×${spec.size} sampling active. Solver handoff is currently enabled for 3×3.`
        : '';
    }
    const previewGrid = document.getElementById('preview-grid');
    if (previewGrid) {
      previewGrid.dataset.size = String(spec.size);
      previewGrid.setAttribute('aria-label', `Detected ${spec.size}×${spec.size} stickers`);
      previewGrid.style.gridTemplateColumns = `repeat(${spec.size}, minmax(0, 1fr))`;
      previewGrid.innerHTML = this._renderPreviewCellsMarkup(spec.size);
      this._bindPreviewCellListeners();
    }
    if (rangeInput) {
      rangeInput.value = String(regionPercent);
    }
    if (rangeValue) {
      rangeValue.textContent = `${regionPercent}%`;
    }
    if (container) {
      container.dataset.region = regionAttr;
    }
    if (overlay) {
      overlay.dataset.size = String(spec.size);
      overlay.dataset.cellCount = String(spec.cellCount);
      overlay.dataset.region = regionAttr;
      overlay.style.left = `${(spec.region.x * 100).toFixed(2)}%`;
      overlay.style.top = `${(spec.region.y * 100).toFixed(2)}%`;
      overlay.style.width = `${(spec.region.width * 100).toFixed(2)}%`;
      overlay.style.height = `${(spec.region.height * 100).toFixed(2)}%`;
      overlay.style.gridTemplateColumns = `repeat(${spec.size}, minmax(0, 1fr))`;
      overlay.style.gridTemplateRows = `repeat(${spec.size}, minmax(0, 1fr))`;
      overlay.innerHTML = this._renderOverlayCellsMarkup(spec);
    }
    this._syncBracketsUI(spec.region);
    this._recomputeGridMapping();
  }

  _syncBracketsUI(region) {
    const pad = 0.025;
    const leftPct = `${(Math.max(0.01, region.x - pad) * 100).toFixed(2)}%`;
    const topPct = `${(Math.max(0.01, region.y - pad) * 100).toFixed(2)}%`;
    const rightPct = `${(Math.max(0.01, 1 - (region.x + region.width) - pad) * 100).toFixed(2)}%`;
    const bottomPct = `${(Math.max(0.01, 1 - (region.y + region.height) - pad) * 100).toFixed(2)}%`;

    const tl = document.getElementById('scan-bracket-tl');
    const tr = document.getElementById('scan-bracket-tr');
    const bl = document.getElementById('scan-bracket-bl');
    const br = document.getElementById('scan-bracket-br');

    if (tl) { tl.style.top = topPct; tl.style.left = leftPct; }
    if (tr) { tr.style.top = topPct; tr.style.right = rightPct; }
    if (bl) { bl.style.bottom = bottomPct; bl.style.left = leftPct; }
    if (br) { br.style.bottom = bottomPct; br.style.right = rightPct; }
  }

  _recomputeGridMapping() {
    if (typeof document === 'undefined') return null;
    const container = document.getElementById('video-container');
    const video = document.getElementById('scanner-video');
    const sourceWidth = Number(video?.videoWidth) || 0;
    const sourceHeight = Number(video?.videoHeight) || 0;
    const viewportWidth = Number(container?.clientWidth) || DEFAULT_FALLBACK_VIEWPORT_PX;
    const viewportHeight = Number(container?.clientHeight) || DEFAULT_FALLBACK_VIEWPORT_PX;

    this.currentGridSpec = computeStickerGrid({
      size: this.cubeSize,
      sourceWidth,
      sourceHeight,
      viewportWidth,
      viewportHeight,
      fit: 'cover',
      mirrored: this.mirrorPreview,
      region: this.scanRegion,
      inset: DEFAULT_CELL_INSET
    });

    const readout = document.getElementById('scan-debug-readout');
    if (readout) {
      if (this.currentGridSpec.valid) {
        const crop = this.currentGridSpec.transform.visibleSource;
        const mirrorLabel = this.mirrorPreview ? 'mirrored' : 'normal';
        readout.textContent = `${sourceWidth}×${sourceHeight} · crop ${Math.round(crop.width)}×${Math.round(crop.height)} · ${mirrorLabel} · inset ${Math.round(DEFAULT_CELL_INSET * 100)}%`;
      } else {
        readout.textContent = `${this.cubeSize}×${this.cubeSize} (${this.cubeSize * this.cubeSize} cells) · waiting for video frame`;
      }
    }

    return this.currentGridSpec;
  }

  _syncViewportOrientation() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const workspace = document.getElementById('scanner-workspace');
    if (workspace) {
      workspace.dataset.viewportOrientation = window.innerHeight > window.innerWidth ? 'portrait' : 'landscape';
    }

    const container = document.getElementById('video-container');
    const video = document.getElementById('scanner-video');
    if (container && video && video.videoWidth > 0 && video.videoHeight > 0) {
      if (video.videoHeight > video.videoWidth) container.dataset.videoOrientation = 'portrait';
      else if (video.videoWidth > video.videoHeight) container.dataset.videoOrientation = 'landscape';
      else container.dataset.videoOrientation = 'square';
    }
    this._recomputeGridMapping();
  }

  _syncControls() {
    const startBtn = document.getElementById('start-btn');
    const stopBtn = document.getElementById('stop-btn');
    const captureBtn = document.getElementById('capture-btn');
    const backBtn = document.getElementById('back-btn');

    const camState = this.cameraManager.getState();
    const hasReadyCamera = this.cameraManager.isReady();
    const isLive = this.state === 'LIVE' && hasReadyCamera;
    const isRequesting = this.state === 'REQUESTING' || camState === CAMERA_STATES.REQUESTING;
    const isErrorState = this.state === 'ERROR' || this.state === 'UNSUPPORTED';
    const showStart = !hasReadyCamera && !isRequesting && !isErrorState;

    if (startBtn) {
      startBtn.hidden = !showStart;
      startBtn.disabled = this.state === 'UNSUPPORTED';
    }
    if (stopBtn) {
      stopBtn.hidden = !(hasReadyCamera || isRequesting);
    }
    if (captureBtn) {
      captureBtn.hidden = !isLive;
      captureBtn.disabled = !this.canCapture();
    }
    if (backBtn) {
      backBtn.hidden = !isLive || this.scanSession.currentFaceIndex <= 0;
    }
  }

  _setState(newState) {
    this.state = newState;

    const panels = {
      'state-idle': newState === 'IDLE' || newState === 'STOPPED',
      'state-requesting': newState === 'REQUESTING',
      'state-error': newState === 'ERROR' || newState === 'UNSUPPORTED',
      'state-live': newState === 'LIVE',
      'state-captured': newState === 'CAPTURED'
    };

    for (const [id, visible] of Object.entries(panels)) {
      const el = document.getElementById(id);
      if (el) el.hidden = !visible;
    }

    const idleEl = document.getElementById('state-idle');
    const idleHeading = document.getElementById('idle-heading');
    const idleCopy = document.getElementById('idle-copy');
    if (idleEl && idleHeading && idleCopy) {
      const isStopped = newState === 'STOPPED';
      idleEl.dataset.lifecycle = isStopped ? 'stopped' : 'idle';
      idleHeading.textContent = isStopped ? 'Camera stopped' : 'Ready to scan';
      idleCopy.textContent = isStopped
        ? 'Camera tracks were released. Choose Start camera to resume or use Manual input.'
        : 'Your camera stays on this device. Capture all 6 faces one by one or switch to manual entry anytime.';
    }

    const videoContainer = document.getElementById('video-container');
    if (videoContainer) {
      videoContainer.dataset.live = newState === 'LIVE' ? 'true' : 'false';
    }

    const progressWrap = document.getElementById('scanner-progress-wrap');
    if (progressWrap) {
      progressWrap.hidden = !(newState === 'LIVE' || newState === 'CAPTURED');
    }

    const palette = document.getElementById('correction-palette');
    if (palette && newState === 'CAPTURED') {
      palette.hidden = true;
    }

    if (newState === 'IDLE' || newState === 'STOPPED') {
      this._syncStatusBanner(this.cameraManager.getSnapshot());
    }

    this._syncControls();
  }

  _showError(message, guidance = '') {
    this._setState(this.cameraManager.isSupported() ? 'ERROR' : 'UNSUPPORTED');
    const msgEl = document.getElementById('error-message');
    const guidanceEl = document.getElementById('error-guidance');
    const retryBtn = document.getElementById('retry-btn');

    if (msgEl) msgEl.textContent = message;
    if (guidanceEl) {
      guidanceEl.hidden = !guidance;
      guidanceEl.textContent = guidance || '';
    }
    if (retryBtn) {
      retryBtn.hidden = !this.cameraManager.isSupported();
    }
    this._syncStatusBanner({
      ...this.cameraManager.getSnapshot(),
      state: CAMERA_STATES.ERROR
    });
  }

  _updateProgress() {
    const { current, total } = this.scanSession.getProgress();
    const face = this.scanSession.getCurrentFace();
    const label = FACE_LABEL[face] ?? '';
    const center = FACE_CENTER_COLOR[face];

    const progressLabel = document.getElementById('progress-label');
    const faceNameLabel = document.getElementById('face-name-label');
    const faceSwatchDot = document.getElementById('face-swatch-dot');
    const progressFill = document.getElementById('progress-fill');
    const faceHint = document.getElementById('face-hint');

    if (progressLabel) progressLabel.textContent = `Face ${current} of ${total}`;
    if (faceNameLabel) faceNameLabel.textContent = `${label} face`;
    if (faceSwatchDot && center) {
      faceSwatchDot.style.backgroundColor = COLOR_HEX_MAP[center.code] || '#ffffff';
    }
    if (progressFill) progressFill.style.width = `${((current - 1) / total) * 100}%`;
    if (faceHint) {
      if (this.cubeSize % 2 === 1 && center) {
        faceHint.innerHTML = `Align the <strong>${center.name}</strong> sticker inside the center cell.`;
      } else {
        faceHint.textContent = `Center the ${label.toLowerCase()} face inside the ${this.cubeSize}×${this.cubeSize} guide.`;
      }
    }
  }

  _syncQualitySummary() {
    const summaryEl = document.getElementById('sample-quality-summary');
    const confirmBtn = document.getElementById('confirm-btn');
    const samples = this.capturedSamples;
    const hasUnresolved = Array.isArray(this.capturedColors) && this.capturedColors.includes('?');

    if (confirmBtn) {
      confirmBtn.disabled = hasUnresolved;
    }
    if (!summaryEl) return;

    if (!Array.isArray(samples) || samples.length === 0) {
      summaryEl.hidden = true;
      summaryEl.textContent = '';
      return;
    }

    const summary = summarizeSampleQuality(samples);
    summaryEl.hidden = false;
    summaryEl.dataset.quality = summary.quality;
    if (summary.rejectedCells > 0) {
      const reasons = [];
      if (summary.glareCells > 0) reasons.push(`${summary.glareCells} glare`);
      if (summary.shadowCells > 0) reasons.push(`${summary.shadowCells} shadow`);
      if (summary.insufficientCells > 0) reasons.push(`${summary.insufficientCells} low sample`);
      summaryEl.textContent = `${summary.validCells} of ${summary.totalCells} sampled · ${summary.rejectedCells} need review (${reasons.join(', ')})`;
    } else if (summary.poorCells > 0 || summary.fairCells > 0) {
      summaryEl.textContent = `${summary.goodCells} of ${summary.totalCells} good · ${summary.fairCells + summary.poorCells} uneven`;
    } else {
      summaryEl.textContent = `${summary.goodCells} of ${summary.totalCells} samples good`;
    }
  }

  _renderPreviewGrid(colors, samples = null) {
    const previewGrid = document.getElementById('preview-grid');
    if (previewGrid) {
      previewGrid.dataset.size = String(this.cubeSize);
      previewGrid.style.gridTemplateColumns = `repeat(${this.cubeSize}, minmax(0, 1fr))`;
    }

    colors.forEach((code, i) => {
      const el = document.getElementById(`preview-sticker-${i}`);
      if (!el) return;
      const sample = samples?.[i];
      const rejected = code === '?' || sample?.valid === false;

      if (rejected) {
        const reason = sample?.reason || 'low sample';
        el.style.backgroundColor = '#f5f6f7';
        el.style.color = '#b42318';
        el.textContent = '?';
        el.classList.add('is-rejected');
        el.dataset.quality = 'rejected';
        el.setAttribute('aria-label', `Sticker ${i + 1}: Needs review (${reason}). Select to set color.`);
      } else {
        el.style.backgroundColor = COLOR_HEX_MAP[code] ?? '#444';
        el.style.color = COLOR_INK_MAP[code] ?? '#1d2024';
        el.textContent = code;
        el.classList.remove('is-rejected');
        el.dataset.quality = sample?.quality || 'good';
        const rgbNote = sample?.rgb ? ` (RGB ${sample.rgb.r}, ${sample.rgb.g}, ${sample.rgb.b})` : '';
        el.setAttribute('aria-label', `Sticker ${i + 1}: ${COLOR_LABEL[code] || code}${rgbNote}`);
      }
      el.dataset.selected = 'false';
    });

    this._syncQualitySummary();
  }

  destroy() {
    this._destroyed = true;
    this._abortController?.abort();
    this._abortController = null;
    this._unsubscribeCamera?.();
    this._unsubscribeCamera = null;
    this.cameraManager.dispose();
    this.offscreenCanvas = null;
    this.frameProcessor = null;
    this.gridSampler = null;
    this.sizeInputs = [];
  }
}

export default ScannerPage;
