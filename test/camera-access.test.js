import assert from 'node:assert/strict';
import test from 'node:test';
import CameraManager, {
  CAMERA_ERROR_CODES,
  CAMERA_STATES,
  buildConstraintFallbacks,
  checkSecureCameraContext
} from '../src/scanner/CameraManager.js';

function createMockTrack(settings = {}, label = 'Integrated Camera') {
  const listeners = new Map();
  return {
    kind: 'video',
    label,
    readyState: 'live',
    stoppedCount: 0,
    stop() {
      this.stoppedCount += 1;
      this.readyState = 'ended';
    },
    getSettings() {
      return { ...settings };
    },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    removeEventListener(type) {
      listeners.delete(type);
    },
    emitEnded() {
      this.readyState = 'ended';
      listeners.get('ended')?.();
    }
  };
}

function createMockStream(track) {
  const tracks = Array.isArray(track) ? track : [track];
  return {
    getTracks: () => tracks,
    getVideoTracks: () => tracks
  };
}

function createMockVideo({ autoMetadata = true, playError = null } = {}) {
  return {
    readyState: autoMetadata ? 1 : 0,
    videoWidth: 640,
    videoHeight: 480,
    srcObject: null,
    onloadedmetadata: null,
    paused: false,
    playCalls: 0,
    pause() {
      this.paused = true;
    },
    async play() {
      this.playCalls += 1;
      if (playError) throw playError;
    },
    triggerMetadata() {
      this.readyState = 2;
      this.onloadedmetadata?.();
    }
  };
}

test('CameraManager enforces explicit idle/requesting/ready/stopped/error lifecycle and enumerates devices', async () => {
  const requestedConstraints = [];
  const transitions = [];
  const rearTrack = createMockTrack({ deviceId: 'rear-1', facingMode: 'environment', width: 1280, height: 720 }, 'Back Camera');
  const rearStream = createMockStream(rearTrack);

  const mockNav = {
    mediaDevices: {
      async getUserMedia(constraints) {
        requestedConstraints.push(constraints);
        return rearStream;
      },
      async enumerateDevices() {
        return [
          { kind: 'audioinput', deviceId: 'mic-1', label: 'Mic' },
          { kind: 'videoinput', deviceId: 'front-1', label: 'Front Camera', groupId: 'g1' },
          { kind: 'videoinput', deviceId: 'rear-1', label: 'Back Camera', groupId: 'g2' }
        ];
      }
    }
  };
  const mockWin = { isSecureContext: true, location: { protocol: 'https:', hostname: 'cubex.example' } };

  const manager = new CameraManager({
    navigatorObj: mockNav,
    windowObj: mockWin,
    onStateChange: (snap) => transitions.push(snap.state)
  });

  assert.equal(manager.getState(), CAMERA_STATES.IDLE);
  assert.equal(manager.isReady(), false);

  const video = createMockVideo();
  const snapshot = await manager.start(video);

  assert.deepEqual(transitions, [CAMERA_STATES.REQUESTING, CAMERA_STATES.READY]);
  assert.equal(manager.isReady(), true);
  assert.equal(snapshot.activeDeviceId, 'rear-1');
  assert.equal(snapshot.streamMetadata.facingMode, 'environment');
  assert.equal(snapshot.devices.length, 2);
  assert.equal(requestedConstraints[0].video.facingMode.ideal, 'environment');

  manager.stop();
  assert.equal(manager.getState(), CAMERA_STATES.STOPPED);
  assert.equal(manager.isReady(), false);
  assert.equal(rearTrack.stoppedCount, 1);
  assert.equal(video.srcObject, null);
  assert.deepEqual(transitions, [CAMERA_STATES.REQUESTING, CAMERA_STATES.READY, CAMERA_STATES.STOPPED]);
});

test('CameraManager falls back on OverconstrainedError and switches camera devices cleanly', async () => {
  const seenConstraints = [];
  const trackA = createMockTrack({ deviceId: 'cam-a', facingMode: 'environment' }, 'Back Camera');
  const trackB = createMockTrack({ deviceId: 'cam-b', facingMode: 'user' }, 'Front Camera');

  let callCount = 0;
  const mockNav = {
    mediaDevices: {
      async getUserMedia(constraints) {
        seenConstraints.push(constraints);
        callCount += 1;
        if (callCount === 1) {
          const err = new Error('Resolution unsupported');
          err.name = 'OverconstrainedError';
          throw err;
        }
        return constraints.video?.deviceId ? createMockStream(trackB) : createMockStream(trackA);
      },
      async enumerateDevices() {
        return [
          { kind: 'videoinput', deviceId: 'cam-a', label: 'Back Camera' },
          { kind: 'videoinput', deviceId: 'cam-b', label: 'Front Camera' }
        ];
      }
    }
  };
  const manager = new CameraManager({
    navigatorObj: mockNav,
    windowObj: { isSecureContext: true, location: { protocol: 'http:', hostname: 'localhost' } }
  });

  const video = createMockVideo();
  await manager.start(video);
  assert.equal(seenConstraints.length, 2);
  assert.equal(seenConstraints[1].video.facingMode.ideal, 'environment');
  assert.equal(manager.getSnapshot().activeDeviceId, 'cam-a');

  const switched = await manager.switchDevice('cam-b', video);
  assert.equal(trackA.stoppedCount, 1);
  assert.equal(switched.activeDeviceId, 'cam-b');
  assert.equal(switched.streamMetadata.facingMode, 'user');

  // External track end transitions cleanly into error state and clears references
  trackB.emitEnded();
  assert.equal(manager.getState(), CAMERA_STATES.ERROR);
  assert.equal(manager.isReady(), false);
  assert.equal(video.srcObject, null);
});

test('CameraManager handles insecure contexts, unsupported APIs, permission denial, busy camera, missing hardware, and timeouts', async () => {
  assert.equal(
    checkSecureCameraContext({ isSecureContext: false, location: { protocol: 'http:', hostname: '192.168.1.25' } }).secure,
    false
  );
  assert.equal(
    checkSecureCameraContext({ isSecureContext: true, location: { protocol: 'http:', hostname: 'localhost' } }).secure,
    true
  );

  const insecureManager = new CameraManager({
    navigatorObj: { mediaDevices: { getUserMedia: async () => null } },
    windowObj: { isSecureContext: false, location: { protocol: 'http:', hostname: '192.168.1.25' } }
  });
  assert.equal(insecureManager.isSupported(), false);
  await assert.rejects(
    () => insecureManager.start(createMockVideo()),
    err => err.code === CAMERA_ERROR_CODES.INSECURE_CONTEXT
  );
  assert.equal(insecureManager.getState(), CAMERA_STATES.ERROR);

  const unsupportedManager = new CameraManager({
    navigatorObj: {},
    windowObj: { isSecureContext: true }
  });
  assert.equal(unsupportedManager.isSupported(), false);
  await assert.rejects(
    () => unsupportedManager.start(createMockVideo()),
    err => err.code === CAMERA_ERROR_CODES.UNSUPPORTED
  );

  for (const [domName, expectedCode] of [
    ['NotAllowedError', CAMERA_ERROR_CODES.PERMISSION_DENIED],
    ['NotReadableError', CAMERA_ERROR_CODES.BUSY],
    ['NotFoundError', CAMERA_ERROR_CODES.NOT_FOUND]
  ]) {
    const manager = new CameraManager({
      navigatorObj: {
        mediaDevices: {
          async getUserMedia() {
            const err = new Error(domName);
            err.name = domName;
            throw err;
          }
        }
      },
      windowObj: { isSecureContext: true }
    });
    await assert.rejects(
      () => manager.start(createMockVideo()),
      err => err.code === expectedCode
    );
    assert.equal(manager.getState(), CAMERA_STATES.ERROR);
    assert.equal(manager.isReady(), false);
  }

  // Request timeout rejects cleanly and stops any late-resolving tracks
  let resolveSlow;
  const timedOutTrack = createMockTrack({ deviceId: 'slow' });
  const timeoutManager = new CameraManager({
    navigatorObj: {
      mediaDevices: {
        getUserMedia: () => new Promise(r => { resolveSlow = r; })
      }
    },
    windowObj: { isSecureContext: true },
    requestTimeoutMs: 25
  });
  await assert.rejects(
    () => timeoutManager.start(createMockVideo()),
    err => err.code === CAMERA_ERROR_CODES.TIMEOUT
  );
  assert.equal(timeoutManager.getState(), CAMERA_STATES.ERROR);
  resolveSlow(createMockStream(timedOutTrack));
  await new Promise(r => setTimeout(r, 15));
  assert.equal(timedOutTrack.stoppedCount, 1);
});

test('CameraManager stops delayed streams after stop() or replacement and ScannerPage blocks capture until ready', async (t) => {
  let resolveFirst;
  let resolveSecond;
  let callIndex = 0;

  const lateTrack = createMockTrack({ deviceId: 'late' });
  const freshTrack = createMockTrack({ deviceId: 'fresh' });

  const mockNav = {
    mediaDevices: {
      getUserMedia() {
        callIndex += 1;
        if (callIndex === 1) {
          return new Promise(resolve => { resolveFirst = resolve; });
        }
        return new Promise(resolve => { resolveSecond = resolve; });
      },
      enumerateDevices: async () => []
    }
  };
  const manager = new CameraManager({
    navigatorObj: mockNav,
    windowObj: { isSecureContext: true },
    requestTimeoutMs: 5000
  });

  // Case 1: Delayed permission resolves AFTER stop() / route exit
  const video1 = createMockVideo();
  const pendingStart = manager.start(video1);
  assert.equal(manager.getState(), CAMERA_STATES.REQUESTING);
  assert.equal(manager.isReady(), false);

  manager.stop();
  assert.equal(manager.getState(), CAMERA_STATES.STOPPED);

  await assert.rejects(() => pendingStart, err => err.code === CAMERA_ERROR_CODES.ABORTED);
  resolveFirst(createMockStream(lateTrack));
  await new Promise(r => setTimeout(r, 10));

  assert.equal(lateTrack.stoppedCount, 1);
  assert.equal(video1.srcObject, null);
  assert.equal(manager.getState(), CAMERA_STATES.STOPPED);

  // Case 2: Replacement cancels earlier pending getUserMedia cleanly
  callIndex = 0;
  let resolvePendingOne;
  let resolvePendingTwo;
  mockNav.mediaDevices.getUserMedia = () => {
    callIndex += 1;
    return callIndex === 1
      ? new Promise(r => { resolvePendingOne = r; })
      : new Promise(r => { resolvePendingTwo = r; });
  };
  const staleTrack = createMockTrack({ deviceId: 'stale' });
  const video2 = createMockVideo();

  const firstAttempt = manager.start(video2);
  const secondAttempt = manager.start(video2, { deviceId: 'fresh' });

  await assert.rejects(() => firstAttempt, err => err.code === CAMERA_ERROR_CODES.ABORTED);
  resolvePendingOne(createMockStream(staleTrack));
  resolvePendingTwo(createMockStream(freshTrack));
  await secondAttempt;

  assert.equal(staleTrack.stoppedCount, 1);
  assert.equal(freshTrack.stoppedCount, 0);
  assert.equal(manager.isReady(), true);

  // Case 3: ScannerPage blocks capture until ready & stops all tracks on destroy
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const prevStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const mem = new Map();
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
      isSecureContext: true,
      location: { protocol: 'http:', hostname: 'localhost', hash: '#/scanner' },
      addEventListener() {},
      removeEventListener() {}
    }
  });
  t.after(() => {
    if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow);
    else delete globalThis.window;
    if (prevStorage) Object.defineProperty(globalThis, 'localStorage', prevStorage);
    else delete globalThis.localStorage;
  });

  const { default: ScannerPage } = await import('../src/pages/ScannerPage.js');
  const page = new ScannerPage();
  let sampled = false;
  page.frameProcessor = { captureFrame() { sampled = true; } };
  page.gridSampler = { sample: () => [] };
  page._captureFrame();
  assert.equal(sampled, false);

  const attachedTrack = createMockTrack({ deviceId: 'attached' });
  page.cameraManager.stream = createMockStream(attachedTrack);
  page.cameraManager.state = CAMERA_STATES.READY;
  page.destroy();
  assert.equal(attachedTrack.stoppedCount, 1);
  assert.equal(page.cameraManager.getState(), CAMERA_STATES.STOPPED);

  assert.equal(buildConstraintFallbacks().length, 3);
  assert.equal(buildConstraintFallbacks({ deviceId: 'abc' })[0].video.deviceId.exact, 'abc');
});
