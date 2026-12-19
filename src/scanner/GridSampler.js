import { extractRegionSample } from './FrameProcessor.js';
import { DEFAULT_CELL_INSET, computeStickerGrid } from './StickerGridMapper.js';

/**
 * Pure batch sampler: extract robust median RGB + quality metadata for every cell
 * in a StickerGridMapper spec from a raw RGBA frame buffer.
 *
 * @param {Uint8ClampedArray|Uint8Array} data
 * @param {number} frameWidth
 * @param {number} frameHeight
 * @param {object} gridSpec
 * @param {object} [options]
 * @param {{ r: Uint8Array, g: Uint8Array, b: Uint8Array }} [scratch]
 * @returns {Array<object>}
 */
export function sampleGridFromFrame(data, frameWidth, frameHeight, gridSpec, options = {}, scratch = null) {
  if (!gridSpec || !gridSpec.valid || !Array.isArray(gridSpec.cells) || gridSpec.cells.length === 0) {
    return [];
  }

  const sharedScratch = scratch || {
    r: new Uint8Array(options.maxGridSamples ?? 81),
    g: new Uint8Array(options.maxGridSamples ?? 81),
    b: new Uint8Array(options.maxGridSamples ?? 81)
  };

  const results = new Array(gridSpec.cells.length);
  for (let i = 0; i < gridSpec.cells.length; i++) {
    const cell = gridSpec.cells[i];
    const extracted = extractRegionSample(data, frameWidth, frameHeight, cell.sample, options, sharedScratch);
    results[i] = {
      index: cell.index,
      row: cell.row,
      col: cell.col,
      isCenter: cell.isCenter,
      ...extracted
    };
  }
  return results;
}

/**
 * Summarize quality and rejection reasons across a face's cell samples.
 * @param {Array<object>} samples
 * @returns {object}
 */
export function summarizeSampleQuality(samples) {
  if (!Array.isArray(samples) || samples.length === 0) {
    return {
      totalCells: 0,
      validCells: 0,
      rejectedCells: 0,
      glareCells: 0,
      shadowCells: 0,
      insufficientCells: 0,
      poorCells: 0,
      fairCells: 0,
      goodCells: 0,
      quality: 'rejected',
      ready: false
    };
  }

  let validCells = 0;
  let rejectedCells = 0;
  let glareCells = 0;
  let shadowCells = 0;
  let insufficientCells = 0;
  let poorCells = 0;
  let fairCells = 0;
  let goodCells = 0;

  for (const s of samples) {
    if (!s?.valid) {
      rejectedCells += 1;
      if (s?.reason === 'glare') glareCells += 1;
      else if (s?.reason === 'shadow') shadowCells += 1;
      else insufficientCells += 1;
      continue;
    }

    validCells += 1;
    if (s.quality === 'good') goodCells += 1;
    else if (s.quality === 'fair') fairCells += 1;
    else poorCells += 1;
  }

  let quality = 'good';
  if (rejectedCells > 0) quality = 'rejected';
  else if (poorCells > 0) quality = 'poor';
  else if (fairCells > 0) quality = 'fair';

  return {
    totalCells: samples.length,
    validCells,
    rejectedCells,
    glareCells,
    shadowCells,
    insufficientCells,
    poorCells,
    fairCells,
    goodCells,
    quality,
    ready: rejectedCells === 0 && validCells === samples.length
  };
}

/**
 * GridSampler — extracts robust median RGB samples and quality metadata across
 * dynamic N×N (2×2–5×5) grids mapped via StickerGridMapper.
 */
class GridSampler {
  /**
   * @param {FrameProcessor} frameProcessor
   */
  constructor(frameProcessor) {
    this.frameProcessor = frameProcessor;
  }

  /**
   * Sample all cells for the provided grid spec (or derive a default 3×3 spec from canvas size).
   * Returns cell metadata objects including median `{ r, g, b }`, `valid`, `quality`, `flags`, and `stats`.
   * @param {{ gridSpec?: object, size?: number, viewportWidth?: number, viewportHeight?: number, fit?: 'cover'|'contain'|'fill', mirrored?: boolean, region?: object, inset?: number }} [options]
   * @returns {Array<object>}
   */
  sampleWithMetadata(options = {}) {
    const frame = this.frameProcessor?.getCachedFrame?.();
    if (!frame) return [];

    const gridSpec = options.gridSpec?.valid
      ? options.gridSpec
      : computeStickerGrid({
          size: options.size ?? 3,
          sourceWidth: frame.width,
          sourceHeight: frame.height,
          viewportWidth: options.viewportWidth ?? frame.width,
          viewportHeight: options.viewportHeight ?? frame.height,
          fit: options.fit ?? 'cover',
          mirrored: options.mirrored ?? false,
          region: options.region,
          inset: options.inset ?? DEFAULT_CELL_INSET
        });

    return sampleGridFromFrame(
      frame.data,
      frame.width,
      frame.height,
      gridSpec,
      this.frameProcessor.sampleOptions,
      this.frameProcessor._scratch
    );
  }

  /**
   * Convenience wrapper returning the cell sample metadata array (preserving row-major order).
   * @param {object} [options]
   * @returns {Array<object>}
   */
  sample(options = {}) {
    return this.sampleWithMetadata(options);
  }
}

export default GridSampler;
