import assert from 'node:assert/strict';
import test from 'node:test';
import { CAMERA_STATES } from '../src/scanner/CameraManager.js';

function createDomHarness() {
  const mem = new Map();
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const prevDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');

  const elements = new Map();

  function makeEl(id, tag = 'div') {
    const listeners = new Map();
    const classSet = new Set();
    const el = {
      id,
      tagName: tag.toUpperCase(),
      value: '',
      checked: false,
      hidden: false,
      disabled: false,
      textContent: '',
      innerHTML: '',
      videoWidth: 0,
      videoHeight: 0,
      children: [],
      dataset: {},
      style: {},
      attributes: new Map(),
      classList: {
        toggle(cls, force) {
          if (force === undefined) {
            if (classSet.has(cls)) classSet.delete(cls);
            else classSet.add(cls);
          } else if (force) {
            classSet.add(cls);
          } else {
            classSet.delete(cls);
          }
        },
        contains(cls) {
          return classSet.has(cls);
        }
      },
      addEventListener(type, fn) {
        listeners.set(type, fn);
      },
      dispatch(type, ev = { target: el }) {
        listeners.get(type)?.(ev);
      },
      setAttribute(name, val) {
        this.attributes.set(name, String(val));
      },
      getAttribute(name) {
        return this.attributes.get(name) ?? null;
      },
      appendChild(child) {
        this.children.push(child);
      },
      replaceChildren() {
        this.children = [];
      },
      focus() {
        this.focused = true;
      },
      getContext() {
        return { drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(16) }) };
      }
    };
    elements.set(id, el);
    return el;
  }

  const sizeRadios = [2, 3, 4, 5].map((s) => {
    const r = makeEl(`size-${s}`, 'input');
    r.value = String(s);
    r.checked = s === 3;
    return r;
  });

  const ids = [
    ['scanner-workspace', 'div'],
    ['manual-entry-link', 'a'],
    ['scanner-size-note', 'p'],
    ['scanner-status-dot', 'span'],
    ['scanner-status-text', 'p'],
    ['scan-region-tag', 'span'],
    ['start-btn', 'button'],
    ['stop-btn', 'button'],
    ['capture-btn', 'button'],
    ['back-btn', 'button'],
    ['camera-device-select', 'select'],
    ['scan-region-scale', 'input'],
    ['scan-region-scale-value', 'span'],
    ['scan-region-reset-btn', 'button'],
    ['mirror-toggle-btn', 'button'],
    ['debug-overlay-toggle-btn', 'button'],
    ['scanner-progress-wrap', 'div'],
    ['progress-label', 'span'],
    ['face-swatch-dot', 'span'],
    ['face-name-label', 'span'],
    ['progress-fill', 'div'],
    ['face-hint', 'p'],
    ['state-idle', 'div'],
    ['idle-heading', 'h3'],
    ['idle-copy', 'p'],
    ['state-requesting', 'div'],
    ['cancel-request-btn', 'button'],
    ['state-error', 'div'],
    ['error-message', 'p'],
    ['error-guidance', 'p'],
    ['retry-btn', 'button'],
    ['state-live', 'div'],
    ['video-container', 'div'],
    ['scanner-video', 'video'],
    ['scan-grid-overlay', 'div'],
    ['scan-bracket-tl', 'div'],
    ['scan-bracket-tr', 'div'],
    ['scan-bracket-bl', 'div'],
    ['scan-bracket-br', 'div'],
    ['scan-debug-readout', 'div'],
    ['state-captured', 'div'],
    ['sample-quality-summary', 'p'],
    ['preview-grid', 'div'],
    ['correction-palette', 'div'],
    ['rescan-btn', 'button'],
    ['confirm-btn', 'button']
  ];
  for (const [id, tag] of ids) makeEl(id, tag);

  let confirmResult = true;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: k => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: k => mem.delete(k),
      key: i => [...mem.keys()][i] ?? null,
      get length() { return mem.size; }
    }
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      innerWidth: 1280,
      innerHeight: 800,
      isSecureContext: true,
      location: { protocol: 'http:', hostname: 'localhost', hash: '#/scanner' },
      confirm: () => confirmResult,
      addEventListener() {},
      removeEventListener() {}
    }
  });
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      getElementById: id => elements.get(id) ?? null,
      createElement: tag => makeEl(`created-${Math.random()}`, tag),
      querySelectorAll: sel => (sel === 'input[name="scanner-cube-size"]' ? sizeRadios : [])
    }
  });

  return {
    elements,
    sizeRadios,
    setConfirm(val) { confirmResult = val; },
    restore() {
      if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow);
      else delete globalThis.window;
      if (prevStorage) Object.defineProperty(globalThis, 'localStorage', prevStorage);
      else delete globalThis.localStorage;
      if (prevDocument) Object.defineProperty(globalThis, 'document', prevDocument);
      else delete globalThis.document;
    }
  };
}

test('getReservedOverlaySpec reserves 4/9/16/25 normalized grid cells inside the centered 75% region', async (t) => {
  const dom = createDomHarness();
  t.after(() => dom.restore());
  const { getReservedOverlaySpec } = await import('../src/pages/ScannerPage.js');

  for (const size of [2, 3, 4, 5]) {
    const spec = getReservedOverlaySpec(size);
    assert.equal(spec.size, size);
    assert.equal(spec.cellCount, size * size);
    assert.equal(spec.cells.length, size * size);
    assert.equal(spec.region.x, 0.125);
    assert.equal(spec.region.width, 0.75);

    const centerCells = spec.cells.filter(c => c.isCenter);
    assert.equal(centerCells.length, size % 2 === 1 ? 1 : 0);

    for (const cell of spec.cells) {
      assert.ok(cell.x >= 0.125 && cell.x + cell.width <= 0.875001);
      assert.ok(cell.y >= 0.125 && cell.y + cell.height <= 0.875001);
    }
  }
});

test('ScannerPage renders size controls, mirror toggle, device switcher, status transitions, and capture readiness guard', async (t) => {
  const dom = createDomHarness();
  t.after(() => dom.restore());

  const { default: ScannerPage } = await import('../src/pages/ScannerPage.js');

  let stateListener = null;
  let camState = CAMERA_STATES.IDLE;
  let camReady = false;
  let stopCalls = 0;
  let startCalls = [];

  const mockCamera = {
    getAvailability: () => ({ supported: true, secure: true, code: null, message: '', guidance: '' }),
    isSupported: () => true,
    isReady: () => camReady,
    getState: () => camState,
    onStateChange(fn) {
      stateListener = fn;
      return () => { stateListener = null; };
    },
    getSnapshot() {
      return {
        state: camState,
        ready: camReady,
        error: null,
        devices: [
          { deviceId: 'cam-1', label: 'Back Camera' },
          { deviceId: 'cam-2', label: 'Front Camera' }
        ],
        activeDeviceId: 'cam-1',
        streamMetadata: { deviceId: 'cam-1', facingMode: 'user' }
      };
    },
    async start(videoEl, opts = {}) {
      startCalls.push(opts);
      camState = CAMERA_STATES.REQUESTING;
      stateListener?.(this.getSnapshot());
      camState = CAMERA_STATES.READY;
      camReady = true;
      videoEl.videoWidth = 1280;
      videoEl.videoHeight = 720;
      stateListener?.(this.getSnapshot());
      return this.getSnapshot();
    },
    stop() {
      stopCalls += 1;
      camState = CAMERA_STATES.STOPPED;
      camReady = false;
      stateListener?.(this.getSnapshot());
    },
    dispose() {
      this.stop();
    }
  };

  const page = new ScannerPage({ cameraManager: mockCamera });
  const html = page.render();
  assert.ok(html.includes('href="#/manual"'));
  assert.ok(html.includes('camera-device-select'));
  assert.ok(html.includes('mirror-toggle-btn'));
  assert.ok(html.includes('0.125,0.125,0.75,0.75'));

  page.mount();
  assert.equal(page.state, 'IDLE');
  assert.equal(page.canCapture(), false);

  // Switch cube size cleanly to 4x4 before scan progress
  dom.sizeRadios[2].checked = true;
  page._switchSize(4);
  assert.equal(page.cubeSize, 4);
  assert.equal(dom.elements.get('scan-region-tag').textContent, '4×4 · 16 cells');
  assert.equal(dom.elements.get('scanner-size-note').hidden, false);

  // Back to 3x3 for capture test
  page._switchSize(3);
  assert.equal(dom.elements.get('scanner-size-note').hidden, true);

  // Start camera -> transitions into LIVE with mirrored front-camera auto hint + device list
  await page._startCamera();
  assert.equal(page.state, 'LIVE');
  assert.equal(page.canCapture(), true);
  assert.equal(dom.elements.get('scanner-status-text').textContent, 'Camera ready');
  assert.equal(dom.elements.get('camera-device-select').children.length, 2);
  assert.equal(dom.elements.get('camera-device-select').disabled, false);
  assert.equal(page.mirrorPreview, true);
  assert.equal(dom.elements.get('scanner-video').classList.contains('is-mirrored'), true);
  assert.equal(dom.elements.get('video-container').dataset.videoOrientation, 'landscape');

  // Manual mirror toggle overrides cleanly and updates mapped grid coordinates
  page._toggleMirror();
  assert.equal(page.mirrorPreview, false);
  assert.equal(dom.elements.get('mirror-toggle-btn').getAttribute('aria-pressed'), 'false');
  assert.equal(page.getGridSpec().mirrored, false);

  // Adjustable scan region slider and reset update overlay bounds and grid spec
  page._setScanRegionScale(0.6);
  assert.equal(dom.elements.get('scan-region-scale-value').textContent, '60%');
  assert.equal(page.getGridSpec().region.width, 0.6);
  assert.ok(dom.elements.get('scan-debug-readout').textContent.includes('1280×720'));

  page._toggleDebugOverlay();
  assert.equal(dom.elements.get('video-container').dataset.debug, 'true');
  assert.equal(dom.elements.get('debug-overlay-toggle-btn').getAttribute('aria-pressed'), 'true');
  assert.equal(dom.elements.get('scan-debug-readout').hidden, false);

  page._resetScanRegion();
  assert.equal(dom.elements.get('scan-region-scale-value').textContent, '75%');
  assert.equal(page.getGridSpec().region.width, 0.75);

  // Mid-scan size switch cancel restores radio focus cleanly
  page.scanSession.setFace('F', Array(9).fill('G'));
  page.scanSession.advance();
  dom.setConfirm(false);
  dom.sizeRadios[0].checked = true;
  page._switchSize(2);
  assert.equal(page.cubeSize, 3);
  assert.equal(dom.sizeRadios[1].checked, true);
  assert.equal(dom.sizeRadios[1].focused, true);

  // Device dropdown switch invokes switchDevice/start with chosen deviceId
  await page._switchDevice('cam-2');
  assert.equal(startCalls.at(-1).deviceId, 'cam-2');

  // Error state surfaces message + actionable guidance
  page._showError('Camera busy.', 'Close other apps and try again.');
  assert.equal(page.state, 'ERROR');
  assert.equal(dom.elements.get('error-message').textContent, 'Camera busy.');
  assert.equal(dom.elements.get('error-guidance').textContent, 'Close other apps and try again.');
  assert.equal(dom.elements.get('error-guidance').hidden, false);

  // Stopping transitions explicitly to STOPPED and blocks capture
  page._stopCamera();
  assert.equal(page.state, 'STOPPED');
  assert.equal(page.canCapture(), false);
  assert.equal(dom.elements.get('idle-heading').textContent, 'Camera stopped');
  assert.ok(stopCalls >= 1);

  // Multi-size capture is enabled for 4x4/5x5 when ready, and rejected samples block confirm until fixed
  page.scanSession.reset();
  page._switchSize(4);
  await page._startCamera();
  assert.equal(page.canCapture(), true);
  const sampleStub = Array.from({ length: 16 }, (_, i) => (
    i === 0
      ? { index: 0, valid: false, quality: 'rejected', reason: 'glare', r: null, g: null, b: null, rgb: null }
      : { index: i, valid: true, quality: 'good', reason: null, r: 44, g: 172, b: 86, rgb: { r: 44, g: 172, b: 86 } }
  ));
  page.frameProcessor = { captureFrame: () => ({ ok: true, throttled: false, reason: null, width: 1280, height: 720 }) };
  page.gridSampler = { sampleWithMetadata: () => sampleStub };
  page._captureFrame();
  assert.equal(page.state, 'CAPTURED');
  assert.equal(page.capturedColors.length, 16);
  assert.equal(page.capturedColors[0], '?');
  assert.equal(dom.elements.get('confirm-btn').disabled, true);
  assert.ok(dom.elements.get('sample-quality-summary').textContent.includes('1 glare'));
  page._confirmFace();
  assert.equal(page.state, 'CAPTURED'); // blocked until rejected cell is overridden
  page._selectStickerForCorrection(0);
  page._applyCorrection('G');
  assert.equal(dom.elements.get('confirm-btn').disabled, false);

  page.destroy();
});
