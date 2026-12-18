import { SUPPORTED_CUBE_SIZES } from '../utils/constants.js';

export const DEFAULT_GRID_SIZE = 3;
export const MIN_REGION_SCALE = 0.45;
export const MAX_REGION_SCALE = 0.9;
export const DEFAULT_REGION_SCALE = 0.75;
export const DEFAULT_CELL_INSET = 0.18;
export const MAX_CELL_INSET = 0.4;

export const DEFAULT_SCAN_REGION = Object.freeze({
  x: 0.125,
  y: 0.125,
  width: 0.75,
  height: 0.75
});

const SUPPORTED_FIT_MODES = new Set(['cover', 'contain', 'fill']);

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function isPositiveFinite(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/**
 * Normalize cube size to one of the supported dimensions (2, 3, 4, 5).
 * @param {number} size
 * @returns {number}
 */
export function normalizeGridSize(size) {
  const numeric = Number(size);
  return SUPPORTED_CUBE_SIZES.includes(numeric) ? numeric : DEFAULT_GRID_SIZE;
}

/**
 * Build a clamped normalized [0..1] square or rectangular scan region inside the viewport.
 * Accepts either explicit { x, y, width, height } or { scale, offsetX, offsetY }.
 * @param {object} [options]
 * @returns {{ x: number, y: number, width: number, height: number, scale: number, offsetX: number, offsetY: number }}
 */
export function buildScanRegion(options = {}) {
  const hasExplicitRect = (
    options.width !== undefined ||
    options.height !== undefined ||
    options.x !== undefined ||
    options.y !== undefined
  );

  if (hasExplicitRect && options.scale === undefined) {
    const rawW = Number.isFinite(Number(options.width)) ? Number(options.width) : DEFAULT_SCAN_REGION.width;
    const rawH = Number.isFinite(Number(options.height)) ? Number(options.height) : DEFAULT_SCAN_REGION.height;
    const width = clamp(rawW, MIN_REGION_SCALE, 1);
    const height = clamp(rawH, MIN_REGION_SCALE, 1);
    const defaultX = (1 - width) / 2;
    const defaultY = (1 - height) / 2;
    const rawX = Number.isFinite(Number(options.x)) ? Number(options.x) : defaultX;
    const rawY = Number.isFinite(Number(options.y)) ? Number(options.y) : defaultY;
    const x = clamp(rawX, 0, 1 - width);
    const y = clamp(rawY, 0, 1 - height);
    return {
      x,
      y,
      width,
      height,
      scale: clamp(Math.min(width, height), MIN_REGION_SCALE, MAX_REGION_SCALE),
      offsetX: x - defaultX,
      offsetY: y - defaultY
    };
  }

  const rawScale = Number.isFinite(Number(options.scale)) ? Number(options.scale) : DEFAULT_REGION_SCALE;
  const scale = clamp(rawScale, MIN_REGION_SCALE, MAX_REGION_SCALE);
  const maxOffset = (1 - scale) / 2;
  const rawOffsetX = Number.isFinite(Number(options.offsetX)) ? Number(options.offsetX) : 0;
  const rawOffsetY = Number.isFinite(Number(options.offsetY)) ? Number(options.offsetY) : 0;
  const offsetX = clamp(rawOffsetX, -maxOffset, maxOffset);
  const offsetY = clamp(rawOffsetY, -maxOffset, maxOffset);
  const x = (1 - scale) / 2 + offsetX;
  const y = (1 - scale) / 2 + offsetY;

  return {
    x,
    y,
    width: scale,
    height: scale,
    scale,
    offsetX,
    offsetY
  };
}

/**
 * Compute how a source video frame maps to a rendered viewport element under CSS object-fit.
 * Returned crop/offset coordinates are expressed cleanly in source pixels and viewport pixels.
 * @param {{ sourceWidth: number, sourceHeight: number, viewportWidth: number, viewportHeight: number, fit?: 'cover'|'contain'|'fill', mirrored?: boolean }} params
 * @returns {object}
 */
export function computeObjectFitTransform(params = {}) {
  const sourceWidth = Number(params.sourceWidth);
  const sourceHeight = Number(params.sourceHeight);
  const viewportWidth = Number(params.viewportWidth);
  const viewportHeight = Number(params.viewportHeight);
  const fit = SUPPORTED_FIT_MODES.has(params.fit) ? params.fit : 'cover';
  const mirrored = Boolean(params.mirrored);

  if (
    !isPositiveFinite(sourceWidth) ||
    !isPositiveFinite(sourceHeight) ||
    !isPositiveFinite(viewportWidth) ||
    !isPositiveFinite(viewportHeight)
  ) {
    return {
      valid: false,
      reason: 'invalid_dimensions',
      sourceWidth: Number.isFinite(sourceWidth) ? sourceWidth : 0,
      sourceHeight: Number.isFinite(sourceHeight) ? sourceHeight : 0,
      viewportWidth: Number.isFinite(viewportWidth) ? viewportWidth : 0,
      viewportHeight: Number.isFinite(viewportHeight) ? viewportHeight : 0,
      fit,
      mirrored,
      scaleX: 0,
      scaleY: 0,
      visibleSource: { x: 0, y: 0, width: 0, height: 0 },
      renderedViewport: { x: 0, y: 0, width: 0, height: 0 }
    };
  }

  if (fit === 'fill') {
    return {
      valid: true,
      reason: null,
      sourceWidth,
      sourceHeight,
      viewportWidth,
      viewportHeight,
      fit,
      mirrored,
      scaleX: viewportWidth / sourceWidth,
      scaleY: viewportHeight / sourceHeight,
      visibleSource: { x: 0, y: 0, width: sourceWidth, height: sourceHeight },
      renderedViewport: { x: 0, y: 0, width: viewportWidth, height: viewportHeight }
    };
  }

  const ratioX = viewportWidth / sourceWidth;
  const ratioY = viewportHeight / sourceHeight;
  const scale = fit === 'cover' ? Math.max(ratioX, ratioY) : Math.min(ratioX, ratioY);

  if (fit === 'cover') {
    const visibleW = viewportWidth / scale;
    const visibleH = viewportHeight / scale;
    const cropX = (sourceWidth - visibleW) / 2;
    const cropY = (sourceHeight - visibleH) / 2;
    return {
      valid: true,
      reason: null,
      sourceWidth,
      sourceHeight,
      viewportWidth,
      viewportHeight,
      fit,
      mirrored,
      scaleX: scale,
      scaleY: scale,
      visibleSource: { x: cropX, y: cropY, width: visibleW, height: visibleH },
      renderedViewport: { x: 0, y: 0, width: viewportWidth, height: viewportHeight }
    };
  }

  // contain
  const renderW = sourceWidth * scale;
  const renderH = sourceHeight * scale;
  const offsetX = (viewportWidth - renderW) / 2;
  const offsetY = (viewportHeight - renderH) / 2;
  return {
    valid: true,
    reason: null,
    sourceWidth,
    sourceHeight,
    viewportWidth,
    viewportHeight,
    fit,
    mirrored,
    scaleX: scale,
    scaleY: scale,
    visibleSource: { x: 0, y: 0, width: sourceWidth, height: sourceHeight },
    renderedViewport: { x: offsetX, y: offsetY, width: renderW, height: renderH }
  };
}

/**
 * Convert a viewport pixel point (vx, vy) into source-video pixel coordinates,
 * accounting for object-fit crop/letterbox and optional horizontal mirroring.
 * @param {number} vx
 * @param {number} vy
 * @param {object} transform
 * @returns {{ x: number, y: number, rawX: number, rawY: number, inBounds: boolean }}
 */
export function mapViewportPointToSource(vx, vy, transform) {
  if (!transform || !transform.valid) {
    return { x: 0, y: 0, rawX: 0, rawY: 0, inBounds: false };
  }

  const effectiveX = transform.mirrored ? (transform.viewportWidth - vx) : vx;
  const { visibleSource, renderedViewport, scaleX, scaleY, sourceWidth, sourceHeight } = transform;

  const rawX = visibleSource.x + (effectiveX - renderedViewport.x) / scaleX;
  const rawY = visibleSource.y + (vy - renderedViewport.y) / scaleY;
  const eps = 1e-6;
  const inBounds = (
    rawX >= -eps &&
    rawX <= sourceWidth + eps &&
    rawY >= -eps &&
    rawY <= sourceHeight + eps
  );

  return {
    x: clamp(rawX, 0, sourceWidth),
    y: clamp(rawY, 0, sourceHeight),
    rawX,
    rawY,
    inBounds
  };
}

/**
 * Inverse mapping: convert a source-video pixel point (sx, sy) back into viewport pixel coordinates.
 * @param {number} sx
 * @param {number} sy
 * @param {object} transform
 * @returns {{ x: number, y: number, inViewport: boolean }}
 */
export function mapSourcePointToViewport(sx, sy, transform) {
  if (!transform || !transform.valid) {
    return { x: 0, y: 0, inViewport: false };
  }

  const { visibleSource, renderedViewport, scaleX, scaleY, viewportWidth, viewportHeight, mirrored } = transform;
  const unmirroredX = renderedViewport.x + (sx - visibleSource.x) * scaleX;
  const x = mirrored ? (viewportWidth - unmirroredX) : unmirroredX;
  const y = renderedViewport.y + (sy - visibleSource.y) * scaleY;
  const eps = 1e-6;
  const inViewport = (
    x >= -eps &&
    x <= viewportWidth + eps &&
    y >= -eps &&
    y <= viewportHeight + eps
  );

  return { x, y, inViewport };
}

function mapViewportRectToSource(rectPx, transform) {
  const p0 = mapViewportPointToSource(rectPx.x, rectPx.y, transform);
  const p1 = mapViewportPointToSource(rectPx.x + rectPx.width, rectPx.y + rectPx.height, transform);

  const minX = Math.min(p0.x, p1.x);
  const maxX = Math.max(p0.x, p1.x);
  const minY = Math.min(p0.y, p1.y);
  const maxY = Math.max(p0.y, p1.y);
  const width = Math.max(0, maxX - minX);
  const height = Math.max(0, maxY - minY);

  return {
    x: minX,
    y: minY,
    width,
    height,
    cx: minX + width / 2,
    cy: minY + height / 2,
    inBounds: p0.inBounds && p1.inBounds && width > 0 && height > 0
  };
}

/**
 * Compute normalized [0..1] grid cell definitions inside a viewport region.
 * @param {number} [size=3]
 * @param {object} [regionInput]
 * @param {number} [inset=DEFAULT_CELL_INSET]
 * @returns {{ size: number, cellCount: number, region: object, inset: number, cells: Array<object> }}
 */
export function computeNormalizedGrid(size = DEFAULT_GRID_SIZE, regionInput = DEFAULT_SCAN_REGION, inset = DEFAULT_CELL_INSET) {
  const safeSize = normalizeGridSize(size);
  const region = buildScanRegion(regionInput);
  const safeInset = clamp(Number.isFinite(Number(inset)) ? Number(inset) : DEFAULT_CELL_INSET, 0, MAX_CELL_INSET);
  const cellW = region.width / safeSize;
  const cellH = region.height / safeSize;
  const hasFixedCenter = safeSize % 2 === 1;
  const centerIdx = Math.floor((safeSize * safeSize) / 2);
  const cells = [];

  for (let row = 0; row < safeSize; row++) {
    for (let col = 0; col < safeSize; col++) {
      const index = row * safeSize + col;
      const x = region.x + col * cellW;
      const y = region.y + row * cellH;
      const insetX = cellW * safeInset;
      const insetY = cellH * safeInset;

      cells.push({
        index,
        row,
        col,
        x,
        y,
        width: cellW,
        height: cellH,
        cx: x + cellW / 2,
        cy: y + cellH / 2,
        isCenter: hasFixedCenter && index === centerIdx,
        sampleViewport: {
          x: x + insetX,
          y: y + insetY,
          width: cellW - insetX * 2,
          height: cellH - insetY * 2
        }
      });
    }
  }

  return {
    size: safeSize,
    cellCount: safeSize * safeSize,
    region,
    inset: safeInset,
    cells
  };
}

/**
 * Compute full N×N sticker sampling cells mapped into source-video pixel coordinates,
 * accounting for object-fit cropping/letterboxing, preview mirroring, and per-cell inset margins.
 * @param {{ size?: number, sourceWidth: number, sourceHeight: number, viewportWidth: number, viewportHeight: number, fit?: 'cover'|'contain'|'fill', mirrored?: boolean, region?: object, inset?: number }} params
 * @returns {object}
 */
export function computeStickerGrid(params = {}) {
  const normalized = computeNormalizedGrid(params.size, params.region, params.inset);
  const transform = computeObjectFitTransform({
    sourceWidth: params.sourceWidth,
    sourceHeight: params.sourceHeight,
    viewportWidth: params.viewportWidth,
    viewportHeight: params.viewportHeight,
    fit: params.fit ?? 'cover',
    mirrored: params.mirrored ?? false
  });

  if (!transform.valid) {
    return {
      valid: false,
      reason: transform.reason,
      size: normalized.size,
      cellCount: normalized.cellCount,
      region: normalized.region,
      inset: normalized.inset,
      fit: transform.fit,
      mirrored: transform.mirrored,
      transform,
      cells: []
    };
  }

  const vw = transform.viewportWidth;
  const vh = transform.viewportHeight;

  const cells = normalized.cells.map((cell) => {
    const viewportPx = {
      x: cell.x * vw,
      y: cell.y * vh,
      width: cell.width * vw,
      height: cell.height * vh,
      cx: cell.cx * vw,
      cy: cell.cy * vh
    };

    const sampleViewportPx = {
      x: cell.sampleViewport.x * vw,
      y: cell.sampleViewport.y * vh,
      width: cell.sampleViewport.width * vw,
      height: cell.sampleViewport.height * vh
    };

    const source = mapViewportRectToSource(viewportPx, transform);
    const sample = mapViewportRectToSource(sampleViewportPx, transform);

    return {
      index: cell.index,
      row: cell.row,
      col: cell.col,
      isCenter: cell.isCenter,
      viewport: {
        x: cell.x,
        y: cell.y,
        width: cell.width,
        height: cell.height,
        cx: cell.cx,
        cy: cell.cy
      },
      viewportPx,
      sampleViewport: cell.sampleViewport,
      source,
      sample
    };
  });

  return {
    valid: true,
    reason: null,
    size: normalized.size,
    cellCount: normalized.cellCount,
    region: normalized.region,
    inset: normalized.inset,
    fit: transform.fit,
    mirrored: transform.mirrored,
    transform,
    cells
  };
}

export default {
  DEFAULT_GRID_SIZE,
  MIN_REGION_SCALE,
  MAX_REGION_SCALE,
  DEFAULT_REGION_SCALE,
  DEFAULT_CELL_INSET,
  MAX_CELL_INSET,
  DEFAULT_SCAN_REGION,
  normalizeGridSize,
  buildScanRegion,
  computeObjectFitTransform,
  mapViewportPointToSource,
  mapSourcePointToViewport,
  computeNormalizedGrid,
  computeStickerGrid
};
