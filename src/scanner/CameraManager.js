/**
 * CameraManager — manages MediaDevices.getUserMedia lifecycle, constraints
 * fallback, post-permission device enumeration, track cleanup, and explicit
 * lifecycle state transitions without logging or transmitting frame data.
 */

export const CAMERA_STATES = Object.freeze({
  IDLE: 'idle',
  REQUESTING: 'requesting',
  READY: 'ready',
  ERROR: 'error',
  STOPPED: 'stopped'
});

export const CAMERA_ERROR_CODES = Object.freeze({
  UNSUPPORTED: 'unsupported',
  INSECURE_CONTEXT: 'insecure_context',
  PERMISSION_DENIED: 'permission_denied',
  NOT_FOUND: 'not_found',
  BUSY: 'busy',
  OVERCONSTRAINED: 'overconstrained',
  TIMEOUT: 'timeout',
  PLAYBACK_BLOCKED: 'playback_blocked',
  ABORTED: 'aborted',
  UNKNOWN: 'unknown'
});

const LOCALHOST_NAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const RETRYABLE_CONSTRAINT_ERRORS = new Set([
  'OverconstrainedError',
  'ConstraintNotSatisfiedError'
]);

export class CameraError extends Error {
  /**
   * @param {string} message
   * @param {string} [code]
   * @param {string} [guidance]
   * @param {unknown} [cause]
   */
  constructor(message, code = CAMERA_ERROR_CODES.UNKNOWN, guidance = '', cause = null) {
    super(message);
    this.name = 'CameraError';
    this.code = code;
    this.guidance = guidance;
    if (cause) this.cause = cause;
  }
}

/**
 * Check whether the current window context satisfies getUserMedia security rules.
 * @param {object} [windowObj]
 * @returns {{ secure: boolean, reason: string }}
 */
export function checkSecureCameraContext(windowObj = globalThis.window) {
  if (!windowObj) {
    return { secure: true, reason: '' };
  }

  const location = windowObj.location;
  const isLocalhost = Boolean(location?.hostname && LOCALHOST_NAMES.has(location.hostname));
  const isHttps = location?.protocol === 'https:';

  if (typeof windowObj.isSecureContext === 'boolean') {
    if (windowObj.isSecureContext || isLocalhost || isHttps) {
      return { secure: true, reason: '' };
    }
    return {
      secure: false,
      reason: 'Camera access requires HTTPS or localhost.'
    };
  }

  if (location?.protocol && !isHttps && !isLocalhost) {
    return {
      secure: false,
      reason: 'Camera access requires HTTPS or localhost.'
    };
  }

  return { secure: true, reason: '' };
}

/**
 * Build prioritized getUserMedia constraints with rear-camera preference and safe fallbacks.
 * @param {{ deviceId?: string|null, facingMode?: string }} [options]
 * @returns {Array<MediaStreamConstraints>}
 */
export function buildConstraintFallbacks(options = {}) {
  const { deviceId = null, facingMode = 'environment' } = options;

  if (deviceId) {
    return [
      { video: { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
      { video: { deviceId: { exact: deviceId } }, audio: false },
      { video: { deviceId: { ideal: deviceId } }, audio: false }
    ];
  }

  return [
    { video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
    { video: { facingMode: { ideal: facingMode } }, audio: false },
    { video: true, audio: false }
  ];
}

/**
 * Map browser DOMException / Error names into typed CameraError instances.
 * @param {unknown} err
 * @returns {CameraError}
 */
export function normalizeCameraError(err) {
  if (err instanceof CameraError) return err;

  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return new CameraError(
      'Camera permission was denied.',
      CAMERA_ERROR_CODES.PERMISSION_DENIED,
      'Allow camera access in your browser site settings, then choose Try Again or use Manual Input.',
      err
    );
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return new CameraError(
      'No camera was found on this device.',
      CAMERA_ERROR_CODES.NOT_FOUND,
      'Connect a camera and retry, or recreate your cube with Manual Input.',
      err
    );
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return new CameraError(
      'Camera is already in use by another application or browser tab.',
      CAMERA_ERROR_CODES.BUSY,
      'Close other camera apps or tabs, then choose Try Again.',
      err
    );
  }
  if (RETRYABLE_CONSTRAINT_ERRORS.has(name)) {
    return new CameraError(
      'Requested camera resolution or lens is unavailable on this device.',
      CAMERA_ERROR_CODES.OVERCONSTRAINED,
      'Switch to another camera or retry with default settings.',
      err
    );
  }
  if (name === 'AbortError') {
    return new CameraError(
      'Camera startup was cancelled.',
      CAMERA_ERROR_CODES.ABORTED,
      'Start the camera again when ready.',
      err
    );
  }

  return new CameraError(
    err?.message || 'Unable to access the camera.',
    CAMERA_ERROR_CODES.UNKNOWN,
    'Retry camera access or switch to Manual Input.',
    err
  );
}

function stopStreamTracks(stream) {
  if (!stream || typeof stream.getTracks !== 'function') return;
  for (const track of stream.getTracks()) {
    try {
      track?.stop?.();
    } catch {
      // Ignore already-stopped driver errors during cleanup
    }
  }
}

function inferFacingMode(trackSettings, label = '') {
  if (trackSettings?.facingMode === 'user' || trackSettings?.facingMode === 'environment') {
    return trackSettings.facingMode;
  }
  const lower = String(label || '').toLowerCase();
  if (/\b(front|user|facetime|integrated|hd user|selfie|webcam)\b/.test(lower)) {
    return 'user';
  }
  if (/\b(back|rear|environment|world|main)\b/.test(lower)) {
    return 'environment';
  }
  return 'unknown';
}

class CameraManager {
  /**
   * @param {object} [options]
   * @param {Navigator|(() => Navigator)} [options.navigatorObj]
   * @param {Window|(() => Window)} [options.windowObj]
   * @param {number} [options.metadataTimeoutMs=8000]
   * @param {number} [options.requestTimeoutMs=15000]
   * @param {(snapshot: object) => void} [options.onStateChange]
   */
  constructor(options = {}) {
    this._getNavigator = typeof options.navigatorObj === 'function'
      ? options.navigatorObj
      : () => options.navigatorObj ?? globalThis.navigator;
    this._getWindow = typeof options.windowObj === 'function'
      ? options.windowObj
      : () => options.windowObj ?? globalThis.window;
    this.metadataTimeoutMs = options.metadataTimeoutMs ?? 8000;
    this.requestTimeoutMs = options.requestTimeoutMs ?? 15000;

    this.state = CAMERA_STATES.IDLE;
    this.stream = null;
    this.lastError = null;
    this.devices = [];
    this.activeDeviceId = null;
    this.streamMetadata = null;

    this._videoElement = null;
    this._requestId = 0;
    this._abortActiveWait = null;
    this._trackEndCleanups = [];
    this._listeners = new Set();
    if (typeof options.onStateChange === 'function') {
      this._listeners.add(options.onStateChange);
    }
  }

  /**
   * Check whether secure context and browser mediaDevices support camera capture.
   * @returns {boolean}
   */
  isSupported() {
    const availability = this.getAvailability();
    return availability.supported && availability.secure;
  }

  /**
   * Inspect secure context + MediaDevices availability without requesting permission.
   * @returns {{ supported: boolean, secure: boolean, code: string|null, message: string, guidance: string }}
   */
  getAvailability() {
    const secureCheck = checkSecureCameraContext(this._getWindow());
    if (!secureCheck.secure) {
      return {
        supported: false,
        secure: false,
        code: CAMERA_ERROR_CODES.INSECURE_CONTEXT,
        message: secureCheck.reason,
        guidance: 'Serve Cubex over HTTPS (or use localhost during development), or continue with Manual Input.'
      };
    }

    const nav = this._getNavigator();
    const hasGetUserMedia = Boolean(nav?.mediaDevices && typeof nav.mediaDevices.getUserMedia === 'function');
    if (!hasGetUserMedia) {
      return {
        supported: false,
        secure: true,
        code: CAMERA_ERROR_CODES.UNSUPPORTED,
        message: 'Camera API is unavailable in this browser context.',
        guidance: 'Use a modern HTTPS browser with camera support, or continue with Manual Input.'
      };
    }

    return {
      supported: true,
      secure: true,
      code: null,
      message: '',
      guidance: ''
    };
  }

  /**
   * Subscribe to camera lifecycle state updates.
   * @param {(snapshot: object) => void} listener
   * @returns {() => void} Unsubscribe callback
   */
  onStateChange(listener) {
    if (typeof listener !== 'function') return () => {};
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  /**
   * Current immutable lifecycle snapshot (contains no image pixels).
   * @returns {object}
   */
  getSnapshot() {
    return {
      state: this.state,
      ready: this.isReady(),
      error: this.lastError
        ? { code: this.lastError.code, message: this.lastError.message, guidance: this.lastError.guidance || '' }
        : null,
      devices: this.devices.map(device => ({ ...device })),
      activeDeviceId: this.activeDeviceId,
      streamMetadata: this.streamMetadata ? { ...this.streamMetadata } : null
    };
  }

  /**
   * Current state enum string.
   * @returns {string}
   */
  getState() {
    return this.state;
  }

  /**
   * True only when lifecycle is READY and at least one track remains live.
   * @returns {boolean}
   */
  isReady() {
    if (this.state !== CAMERA_STATES.READY || !this.stream) return false;
    const tracks = typeof this.stream.getVideoTracks === 'function'
      ? this.stream.getVideoTracks()
      : (typeof this.stream.getTracks === 'function' ? this.stream.getTracks() : []);
    if (tracks.length === 0) return true;
    return tracks.some(track => track?.readyState !== 'ended');
  }

  /**
   * Enumerate available video input devices (labels are typically populated after permission).
   * @returns {Promise<Array<{ deviceId: string, label: string, groupId: string, facingHint: string }>>}
   */
  async enumerateVideoDevices() {
    const nav = this._getNavigator();
    if (!nav?.mediaDevices || typeof nav.mediaDevices.enumerateDevices !== 'function') {
      this.devices = [];
      return [];
    }

    try {
      const rawDevices = await nav.mediaDevices.enumerateDevices();
      const videoInputs = (Array.isArray(rawDevices) ? rawDevices : []).filter(
        device => device && device.kind === 'videoinput'
      );
      this.devices = videoInputs.map((device, index) => ({
        deviceId: device.deviceId || `camera-${index + 1}`,
        label: device.label || `Camera ${index + 1}`,
        groupId: device.groupId || '',
        facingHint: inferFacingMode(null, device.label || '')
      }));
      return this.devices.map(device => ({ ...device }));
    } catch {
      return this.devices.map(device => ({ ...device }));
    }
  }

  /**
   * Request camera access, apply constraint fallbacks, and attach to a video element.
   * Supersedes any in-flight start request cleanly and stops previous stream tracks.
   * @param {HTMLVideoElement} videoElement
   * @param {{ deviceId?: string|null, facingMode?: string }} [options]
   * @returns {Promise<object>} Snapshot after reaching READY
   */
  async start(videoElement, options = {}) {
    const availability = this.getAvailability();
    if (!availability.supported || !availability.secure) {
      const err = new CameraError(availability.message, availability.code, availability.guidance);
      this._transition(CAMERA_STATES.ERROR, err);
      throw err;
    }

    if (!videoElement) {
      const err = new CameraError(
        'Camera preview surface is unavailable.',
        CAMERA_ERROR_CODES.UNKNOWN,
        'Reload the scanner view or use Manual Input.'
      );
      this._transition(CAMERA_STATES.ERROR, err);
      throw err;
    }

    const requestId = ++this._requestId;
    this._releaseMediaOnly();
    this._videoElement = videoElement;
    this._transition(CAMERA_STATES.REQUESTING, null);

    let stream;
    try {
      stream = await this._requestStreamWithFallbacks(options, requestId);
    } catch (err) {
      if (err?.code === CAMERA_ERROR_CODES.ABORTED || requestId !== this._requestId) {
        throw err instanceof CameraError
          ? err
          : new CameraError('Camera request was cancelled.', CAMERA_ERROR_CODES.ABORTED);
      }
      const typedErr = normalizeCameraError(err);
      this._transition(CAMERA_STATES.ERROR, typedErr);
      throw typedErr;
    }

    if (requestId !== this._requestId) {
      stopStreamTracks(stream);
      throw new CameraError('Camera request was cancelled.', CAMERA_ERROR_CODES.ABORTED);
    }

    this.stream = stream;
    this._bindTrackEndListeners(stream, requestId);

    try {
      await this._attachAndPlayVideo(videoElement, stream, requestId);
    } catch (err) {
      this._releaseMediaOnly();
      if (err?.code === CAMERA_ERROR_CODES.ABORTED || requestId !== this._requestId) {
        throw err instanceof CameraError
          ? err
          : new CameraError('Camera startup was cancelled.', CAMERA_ERROR_CODES.ABORTED);
      }
      const typedErr = normalizeCameraError(err);
      this._transition(CAMERA_STATES.ERROR, typedErr);
      throw typedErr;
    }

    if (requestId !== this._requestId) {
      this._releaseMediaOnly();
      throw new CameraError('Camera startup was cancelled.', CAMERA_ERROR_CODES.ABORTED);
    }

    this._captureStreamMetadata(stream, options.deviceId || null);
    await this.enumerateVideoDevices();
    if (requestId !== this._requestId) {
      this._releaseMediaOnly();
      throw new CameraError('Camera startup was cancelled.', CAMERA_ERROR_CODES.ABORTED);
    }

    this._transition(CAMERA_STATES.READY, null);
    return this.getSnapshot();
  }

  /**
   * Switch to a specific camera deviceId, stopping previous tracks cleanly first.
   * @param {string} deviceId
   * @param {HTMLVideoElement} [videoElement=this._videoElement]
   * @returns {Promise<object>}
   */
  async switchDevice(deviceId, videoElement = this._videoElement) {
    if (!deviceId) {
      throw new CameraError('Select a valid camera device.', CAMERA_ERROR_CODES.UNKNOWN);
    }
    return this.start(videoElement, { deviceId });
  }

  /**
   * Stop all camera tracks, detach video element bindings, cancel pending requests,
   * and transition explicitly to STOPPED.
   */
  stop() {
    this._requestId += 1;
    this._releaseMediaOnly();
    this.activeDeviceId = null;
    this.streamMetadata = null;
    this._transition(CAMERA_STATES.STOPPED, null);
  }

  /**
   * Alias for lifecycle cleanup on unmount.
   */
  dispose() {
    this.stop();
    this._listeners.clear();
  }

  /**
   * @private
   */
  _transition(nextState, error = null) {
    this.state = nextState;
    this.lastError = error;
    const snapshot = this.getSnapshot();
    for (const listener of [...this._listeners]) {
      try {
        listener(snapshot);
      } catch {
        // Isolate subscriber errors from camera lifecycle
      }
    }
  }

  /**
   * @private
   */
  _releaseMediaOnly() {
    if (typeof this._abortActiveWait === 'function') {
      const abort = this._abortActiveWait;
      this._abortActiveWait = null;
      abort();
    }

    while (this._trackEndCleanups.length > 0) {
      const unbind = this._trackEndCleanups.pop();
      try {
        unbind();
      } catch {}
    }

    if (this.stream) {
      stopStreamTracks(this.stream);
      this.stream = null;
    }

    if (this._videoElement) {
      this._videoElement.onloadedmetadata = null;
      try {
        this._videoElement.pause?.();
      } catch {}
      try {
        this._videoElement.srcObject = null;
      } catch {}
      this._videoElement = null;
    }
  }

  /**
   * @private
   */
  async _requestStreamWithFallbacks(options, requestId) {
    const nav = this._getNavigator();
    const candidates = buildConstraintFallbacks(options);
    let lastErr = null;

    for (let i = 0; i < candidates.length; i++) {
      if (requestId !== this._requestId) {
        throw new CameraError('Camera request was cancelled.', CAMERA_ERROR_CODES.ABORTED);
      }

      try {
        const stream = await this._getUserMediaWithTimeout(
          () => nav.mediaDevices.getUserMedia(candidates[i]),
          requestId
        );
        if (requestId !== this._requestId) {
          stopStreamTracks(stream);
          throw new CameraError('Camera request was cancelled.', CAMERA_ERROR_CODES.ABORTED);
        }
        return stream;
      } catch (err) {
        if (err?.code === CAMERA_ERROR_CODES.ABORTED || requestId !== this._requestId) {
          throw err instanceof CameraError
            ? err
            : new CameraError('Camera request was cancelled.', CAMERA_ERROR_CODES.ABORTED);
        }

        const normalized = normalizeCameraError(err);
        lastErr = normalized;
        const canRetryFallback = (
          normalized.code === CAMERA_ERROR_CODES.OVERCONSTRAINED ||
          err?.name === 'TypeError'
        ) && i < candidates.length - 1;

        if (!canRetryFallback) {
          throw normalized;
        }
      }
    }

    throw lastErr || new CameraError('No camera constraints succeeded.', CAMERA_ERROR_CODES.UNKNOWN);
  }

  /**
   * @private
   */
  _getUserMediaWithTimeout(invokeGetUserMedia, requestId) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let timeoutId = null;

      const finishReject = (err) => {
        if (settled) return;
        settled = true;
        if (timeoutId !== null) clearTimeout(timeoutId);
        this._abortActiveWait = null;
        reject(err);
      };

      this._abortActiveWait = () => {
        finishReject(new CameraError('Camera request was cancelled.', CAMERA_ERROR_CODES.ABORTED));
      };

      if (this.requestTimeoutMs > 0) {
        timeoutId = setTimeout(() => {
          finishReject(new CameraError(
            'Camera access timed out waiting for browser permission or hardware.',
            CAMERA_ERROR_CODES.TIMEOUT,
            'Allow camera access in your browser bar and choose Try Again, or switch to Manual Input.'
          ));
        }, this.requestTimeoutMs);
      }

      Promise.resolve()
        .then(() => invokeGetUserMedia())
        .then((stream) => {
          if (settled || requestId !== this._requestId) {
            stopStreamTracks(stream);
            if (!settled) {
              finishReject(new CameraError('Camera request was cancelled.', CAMERA_ERROR_CODES.ABORTED));
            }
            return;
          }
          settled = true;
          if (timeoutId !== null) clearTimeout(timeoutId);
          this._abortActiveWait = null;
          resolve(stream);
        })
        .catch((err) => {
          finishReject(err);
        });
    });
  }

  /**
   * @private
   */
  _attachAndPlayVideo(videoElement, stream, requestId) {
    videoElement.srcObject = stream;

    return new Promise((resolve, reject) => {
      let settled = false;
      let timeoutId = null;

      const cleanup = () => {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        videoElement.onloadedmetadata = null;
        this._abortActiveWait = null;
      };

      const fail = (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      const startPlayback = async () => {
        if (settled || requestId !== this._requestId) {
          fail(new CameraError('Camera startup was cancelled.', CAMERA_ERROR_CODES.ABORTED));
          return;
        }
        settled = true;
        cleanup();

        try {
          if (typeof videoElement.play === 'function') {
            await videoElement.play();
          }
          resolve();
        } catch (playErr) {
          reject(new CameraError(
            `Video playback was blocked: ${playErr?.message || 'playback failed'}`,
            CAMERA_ERROR_CODES.PLAYBACK_BLOCKED,
            'Tap Try Again or allow media playback in your browser settings.',
            playErr
          ));
        }
      };

      this._abortActiveWait = () => {
        fail(new CameraError('Camera startup was cancelled.', CAMERA_ERROR_CODES.ABORTED));
      };

      if (Number(videoElement.readyState) >= 1) {
        startPlayback();
        return;
      }

      if (this.metadataTimeoutMs > 0) {
        timeoutId = setTimeout(() => {
          fail(new CameraError(
            'Camera timed out waiting for video metadata.',
            CAMERA_ERROR_CODES.TIMEOUT,
            'Retry or switch to a different camera device.'
          ));
        }, this.metadataTimeoutMs);
      }

      videoElement.onloadedmetadata = () => {
        startPlayback();
      };
    });
  }

  /**
   * @private
   */
  _bindTrackEndListeners(stream, requestId) {
    const tracks = typeof stream?.getTracks === 'function' ? stream.getTracks() : [];
    for (const track of tracks) {
      if (!track || typeof track.addEventListener !== 'function') continue;
      const onEnded = () => {
        if (requestId !== this._requestId || this.stream !== stream) return;
        this._releaseMediaOnly();
        this.activeDeviceId = null;
        this.streamMetadata = null;
        const err = new CameraError(
          'Camera stream ended unexpectedly.',
          CAMERA_ERROR_CODES.NOT_FOUND,
          'Reconnect your camera or choose Try Again.'
        );
        this._transition(CAMERA_STATES.ERROR, err);
      };
      track.addEventListener('ended', onEnded);
      this._trackEndCleanups.push(() => track.removeEventListener('ended', onEnded));
    }
  }

  /**
   * Record non-frame hardware settings (no pixel data).
   * @private
   */
  _captureStreamMetadata(stream, requestedDeviceId) {
    const videoTracks = typeof stream?.getVideoTracks === 'function'
      ? stream.getVideoTracks()
      : (typeof stream?.getTracks === 'function' ? stream.getTracks() : []);
    const primaryTrack = videoTracks[0] || null;
    const settings = typeof primaryTrack?.getSettings === 'function' ? (primaryTrack.getSettings() || {}) : {};
    const resolvedDeviceId = settings.deviceId || requestedDeviceId || null;

    this.activeDeviceId = resolvedDeviceId;
    this.streamMetadata = {
      deviceId: resolvedDeviceId,
      label: primaryTrack?.label || '',
      facingMode: inferFacingMode(settings, primaryTrack?.label || ''),
      width: Number(settings.width) || 0,
      height: Number(settings.height) || 0,
      frameRate: Number(settings.frameRate) || 0
    };
  }
}

export default CameraManager;
