/**
 * FrameProcessor — captures video frames into a reusable canvas + ImageData buffer,
 * throttles repeated live reads, and extracts robust median RGB samples with
 * glare/shadow/insufficient-sample rejection and zero per-frame allocations.
 */

export const DEFAULT_MIN_LUMA = 20;
export const DEFAULT_MAX_LUMA = 248;
export const DEFAULT_CLIP_CHANNEL = 252;
export const DEFAULT_MIN_SAMPLES = 9;
export const DEFAULT_MIN_VALID_RATIO = 0.25;
export const DEFAULT_MAX_GRID_SAMPLES = 81; // 9×9 deterministic sample grid per cell
export const DEFAULT_THROTTLE_MS = 100;

function computeLuma(r, g, b) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function isGlarePixel(r, g, b, maxLuma, clipChannel) {
  const luma = computeLuma(r, g, b);
  return luma > maxLuma || (r >= clipChannel && g >= clipChannel && b >= clipChannel);
}

function isShadowPixel(r, g, b, minLuma) {
  return computeLuma(r, g, b) < minLuma;
}

function sortedMedian(sortedBuf, length) {
  const mid = length >> 1;
  if (length & 1) return sortedBuf[mid];
  return Math.round((sortedBuf[mid - 1] + sortedBuf[mid]) / 2);
}

function sortedIqr(sortedBuf, length) {
  if (length < 4) return 0;
  const q1 = sortedBuf[Math.floor((length - 1) * 0.25)];
  const q3 = sortedBuf[Math.floor((length - 1) * 0.75)];
  return q3 - q1;
}

function ensureScratch(scratch, minCapacity) {
  const capacity = Math.max(minCapacity, DEFAULT_MAX_GRID_SAMPLES);
  if (
    scratch &&
    scratch.r instanceof Uint8Array &&
    scratch.g instanceof Uint8Array &&
    scratch.b instanceof Uint8Array &&
    scratch.r.length >= capacity
  ) {
    return scratch;
  }
  return {
    r: new Uint8Array(capacity),
    g: new Uint8Array(capacity),
    b: new Uint8Array(capacity)
  };
}

/**
 * Extract a robust median RGB sample and quality metadata from an RGBA buffer.
 * Pure function: does not touch DOM or allocate per-call buffers when `scratch` is supplied.
 *
 * @param {Uint8ClampedArray|Uint8Array} data - RGBA pixel bytes
 * @param {number} frameWidth
 * @param {number} frameHeight
 * @param {{ x: number, y: number, width: number, height: number }} rect - Sampling window in frame pixels
 * @param {object} [options]
 * @param {{ r: Uint8Array, g: Uint8Array, b: Uint8Array }} [scratch]
 * @returns {object}
 */
export function extractRegionSample(data, frameWidth, frameHeight, rect, options = {}, scratch = null) {
  const minLuma = options.minLuma ?? DEFAULT_MIN_LUMA;
  const maxLuma = options.maxLuma ?? DEFAULT_MAX_LUMA;
  const clipChannel = options.clipChannel ?? DEFAULT_CLIP_CHANNEL;
  const minSamples = options.minSamples ?? DEFAULT_MIN_SAMPLES;
  const minValidRatio = options.minValidRatio ?? DEFAULT_MIN_VALID_RATIO;
  const maxGridSamples = Math.max(1, options.maxGridSamples ?? DEFAULT_MAX_GRID_SAMPLES);

  const reject = (reason, flags = [], stats = null) => ({
    valid: false,
    quality: 'rejected',
    reason,
    flags,
    r: null,
    g: null,
    b: null,
    rgb: null,
    stats: stats || {
      totalSamples: 0,
      validSamples: 0,
      glareRejected: 0,
      shadowRejected: 0,
      validRatio: 0,
      spread: 0
    }
  });

  if (
    !data ||
    !Number.isFinite(frameWidth) ||
    !Number.isFinite(frameHeight) ||
    frameWidth <= 0 ||
    frameHeight <= 0 ||
    data.length < frameWidth * frameHeight * 4
  ) {
    return reject('zero_size_frame', ['unavailable_frame']);
  }

  if (
    !rect ||
    !Number.isFinite(rect.x) ||
    !Number.isFinite(rect.y) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width <= 0 ||
    rect.height <= 0
  ) {
    return reject('invalid_region', ['invalid_region']);
  }

  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(frameWidth, Math.ceil(rect.x + rect.width));
  const y1 = Math.min(frameHeight, Math.ceil(rect.y + rect.height));
  const spanW = x1 - x0;
  const spanH = y1 - y0;

  if (spanW <= 0 || spanH <= 0) {
    return reject('invalid_region', ['out_of_bounds']);
  }

  const gridSide = Math.max(1, Math.min(Math.floor(Math.sqrt(maxGridSamples)), Math.max(spanW, spanH)));
  const cols = Math.min(spanW, gridSide);
  const rows = Math.min(spanH, gridSide);
  const totalSamples = cols * rows;
  const bufs = ensureScratch(scratch, totalSamples);

  let validCount = 0;
  let glareRejected = 0;
  let shadowRejected = 0;

  for (let row = 0; row < rows; row++) {
    const py = Math.min(frameHeight - 1, Math.floor(y0 + ((row + 0.5) / rows) * spanH));
    const rowOffset = py * frameWidth;

    for (let col = 0; col < cols; col++) {
      const px = Math.min(frameWidth - 1, Math.floor(x0 + ((col + 0.5) / cols) * spanW));
      const idx = (rowOffset + px) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      if (isGlarePixel(r, g, b, maxLuma, clipChannel)) {
        glareRejected += 1;
        continue;
      }
      if (isShadowPixel(r, g, b, minLuma)) {
        shadowRejected += 1;
        continue;
      }

      bufs.r[validCount] = r;
      bufs.g[validCount] = g;
      bufs.b[validCount] = b;
      validCount += 1;
    }
  }

  const validRatio = totalSamples > 0 ? validCount / totalSamples : 0;
  const effectiveMinSamples = Math.min(minSamples, totalSamples);

  if (validCount === 0 || validCount < effectiveMinSamples || validRatio < minValidRatio) {
    const flags = [];
    if (glareRejected > 0) flags.push('glare');
    if (shadowRejected > 0) flags.push('shadow');
    flags.push('insufficient_samples');

    let reason = 'insufficient_samples';
    if (glareRejected > shadowRejected && glareRejected >= totalSamples * 0.5) {
      reason = 'glare';
    } else if (shadowRejected > glareRejected && shadowRejected >= totalSamples * 0.5) {
      reason = 'shadow';
    }

    return reject(reason, flags, {
      totalSamples,
      validSamples: validCount,
      glareRejected,
      shadowRejected,
      validRatio,
      spread: 0
    });
  }

  // In-place sort on reusable TypedArray subarrays (zero allocations)
  const rSlice = bufs.r.subarray(0, validCount);
  const gSlice = bufs.g.subarray(0, validCount);
  const bSlice = bufs.b.subarray(0, validCount);
  rSlice.sort();
  gSlice.sort();
  bSlice.sort();

  const r = sortedMedian(rSlice, validCount);
  const g = sortedMedian(gSlice, validCount);
  const b = sortedMedian(bSlice, validCount);
  const spread = Math.max(
    sortedIqr(rSlice, validCount),
    sortedIqr(gSlice, validCount),
    sortedIqr(bSlice, validCount)
  );

  const flags = [];
  if (glareRejected > 0) flags.push('glare');
  if (shadowRejected > 0) flags.push('shadow');
  if (validRatio < 0.8) flags.push('low_sample_ratio');
  if (spread > 30) flags.push('high_variance');

  let quality = 'good';
  if (validRatio < 0.5 || spread > 60) {
    quality = 'poor';
  } else if (validRatio < 0.8 || spread > 30) {
    quality = 'fair';
  }

  return {
    valid: true,
    quality,
    reason: null,
    flags,
    r,
    g,
    b,
    rgb: { r, g, b },
    stats: {
      totalSamples,
      validSamples: validCount,
      glareRejected,
      shadowRejected,
      validRatio,
      spread
    }
  };
}

class FrameProcessor {
  /**
   * @param {HTMLVideoElement} videoElement
   * @param {HTMLCanvasElement} canvasElement
   * @param {object} [options]
   */
  constructor(videoElement, canvasElement, options = {}) {
    this.video = videoElement;
    this.canvas = canvasElement;
    this.ctx = canvasElement?.getContext?.('2d', { willReadFrequently: true }) ?? null;
    this.throttleMs = options.throttleMs ?? DEFAULT_THROTTLE_MS;
    this.sampleOptions = {
      minLuma: options.minLuma ?? DEFAULT_MIN_LUMA,
      maxLuma: options.maxLuma ?? DEFAULT_MAX_LUMA,
      clipChannel: options.clipChannel ?? DEFAULT_CLIP_CHANNEL,
      minSamples: options.minSamples ?? DEFAULT_MIN_SAMPLES,
      minValidRatio: options.minValidRatio ?? DEFAULT_MIN_VALID_RATIO,
      maxGridSamples: options.maxGridSamples ?? DEFAULT_MAX_GRID_SAMPLES
    };
    this._now = options.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));

    this._lastCaptureAt = -Infinity;
    this._frameImageData = null;
    this._frameWidth = 0;
    this._frameHeight = 0;
    this._scratch = ensureScratch(null, this.sampleOptions.maxGridSamples);
  }

  /**
   * Draw the current video frame into the reusable canvas buffer and cache ImageData once.
   * Respects throttleMs unless `{ force: true }` is passed.
   * @param {{ force?: boolean }} [options]
   * @returns {{ ok: boolean, throttled: boolean, reason: string|null, width: number, height: number, timestamp: number }}
   */
  captureFrame(options = {}) {
    const timestamp = this._now();
    const force = Boolean(options.force);
    const { video, canvas, ctx } = this;

    if (!force && this.throttleMs > 0 && (timestamp - this._lastCaptureAt) < this.throttleMs && this._frameImageData) {
      return {
        ok: true,
        throttled: true,
        reason: null,
        width: this._frameWidth,
        height: this._frameHeight,
        timestamp: this._lastCaptureAt
      };
    }

    if (!video || !canvas || !ctx) {
      return { ok: false, throttled: false, reason: 'unavailable_frame', width: 0, height: 0, timestamp };
    }

    const vw = Number(video.videoWidth) || 0;
    const vh = Number(video.videoHeight) || 0;
    if (vw <= 0 || vh <= 0) {
      this._frameImageData = null;
      this._frameWidth = 0;
      this._frameHeight = 0;
      return { ok: false, throttled: false, reason: 'zero_size_frame', width: 0, height: 0, timestamp };
    }

    // Only resize the backing canvas when source dimensions change to avoid reallocation
    if (canvas.width !== vw) canvas.width = vw;
    if (canvas.height !== vh) canvas.height = vh;

    try {
      ctx.drawImage(video, 0, 0, vw, vh);
      this._frameImageData = ctx.getImageData(0, 0, vw, vh);
      this._frameWidth = vw;
      this._frameHeight = vh;
      this._lastCaptureAt = timestamp;
      return { ok: true, throttled: false, reason: null, width: vw, height: vh, timestamp };
    } catch {
      this._frameImageData = null;
      this._frameWidth = 0;
      this._frameHeight = 0;
      return { ok: false, throttled: false, reason: 'unavailable_frame', width: 0, height: 0, timestamp };
    }
  }

  /**
   * Access the currently cached RGBA frame buffer without copying.
   * @returns {{ data: Uint8ClampedArray, width: number, height: number } | null}
   */
  getCachedFrame() {
    if (!this._frameImageData || this._frameWidth <= 0 || this._frameHeight <= 0) {
      return null;
    }
    return {
      data: this._frameImageData.data,
      width: this._frameWidth,
      height: this._frameHeight
    };
  }

  /**
   * Sample a rectangular region in source-frame coordinates using robust median extraction.
   * @param {{ x: number, y: number, width: number, height: number }} rect
   * @param {object} [options]
   * @returns {object}
   */
  sampleRegion(rect, options = {}) {
    const frame = this.getCachedFrame();
    if (!frame) {
      return extractRegionSample(null, 0, 0, rect, { ...this.sampleOptions, ...options }, this._scratch);
    }
    return extractRegionSample(
      frame.data,
      frame.width,
      frame.height,
      rect,
      { ...this.sampleOptions, ...options },
      this._scratch
    );
  }

  /**
   * Backwards-compatible square center sampler around (cx, cy).
   * @param {number} cx
   * @param {number} cy
   * @param {number} [radius=8]
   * @returns {{ r: number, g: number, b: number, valid: boolean, quality: string, flags: string[], stats: object }}
   */
  getPixelAt(cx, cy, radius = 8) {
    const rect = {
      x: cx - radius,
      y: cy - radius,
      width: radius * 2,
      height: radius * 2
    };
    const result = this.sampleRegion(rect);
    if (result.valid) return result;
    return {
      ...result,
      r: 128,
      g: 128,
      b: 128
    };
  }
}

export default FrameProcessor;
