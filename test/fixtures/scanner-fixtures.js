/**
 * Deterministic synthetic RGBA frame fixtures for Day 07 color extraction tests.
 * Uses labeled canonical cube colors with optional borders, glare patches, shadows, and noise.
 */

import { computeStickerGrid } from '../../src/scanner/StickerGridMapper.js';

export const LABELED_CUBE_RGB = Object.freeze({
  W: { r: 232, g: 234, b: 236 }, // matte white (below glare threshold)
  Y: { r: 240, g: 204, b: 36 },
  R: { r: 212, g: 48, b: 42 },
  O: { r: 232, g: 122, b: 28 },
  B: { r: 26, g: 98, b: 196 },
  G: { r: 44, g: 172, b: 86 }
});

export const COLOR_ORDER = Object.freeze(['W', 'Y', 'R', 'O', 'B', 'G']);

function fillRect(data, frameWidth, frameHeight, rect, rgb) {
  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(frameWidth, Math.ceil(rect.x + rect.width));
  const y1 = Math.min(frameHeight, Math.ceil(rect.y + rect.height));
  for (let y = y0; y < y1; y++) {
    let offset = (y * frameWidth + x0) * 4;
    for (let x = x0; x < x1; x++) {
      data[offset] = rgb.r;
      data[offset + 1] = rgb.g;
      data[offset + 2] = rgb.b;
      data[offset + 3] = 255;
      offset += 4;
    }
  }
}

/**
 * Create a synthetic RGBA frame with N×N labeled colored sticker cells aligned to StickerGridMapper.
 * @param {object} [options]
 * @returns {{ width: number, height: number, data: Uint8ClampedArray, gridSpec: object, labels: string[], expectedRgb: Array<{ r: number, g: number, b: number }> }}
 */
export function createSyntheticFaceFrame(options = {}) {
  const size = options.size ?? 3;
  const width = options.width ?? 720;
  const height = options.height ?? 720;
  const viewportWidth = options.viewportWidth ?? 400;
  const viewportHeight = options.viewportHeight ?? 400;
  const fit = options.fit ?? 'cover';
  const mirrored = Boolean(options.mirrored);
  const bgRgb = options.bgRgb ?? { r: 16, g: 16, b: 18 };
  const borderRgb = options.borderRgb ?? { r: 10, g: 10, b: 12 };
  const borderPx = options.borderPx ?? 0;
  const glareFractionByCell = options.glareFractionByCell ?? {};
  const shadowCells = new Set(options.shadowCells ?? []);
  const glareCells = new Set(options.glareCells ?? []);
  const labels = options.labels ?? Array.from(
    { length: size * size },
    (_, i) => COLOR_ORDER[i % COLOR_ORDER.length]
  );

  const gridSpec = computeStickerGrid({
    size,
    sourceWidth: width,
    sourceHeight: height,
    viewportWidth,
    viewportHeight,
    fit,
    mirrored,
    region: options.region
  });

  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = bgRgb.r;
    data[i + 1] = bgRgb.g;
    data[i + 2] = bgRgb.b;
    data[i + 3] = 255;
  }

  const expectedRgb = labels.map((label) => ({ ...LABELED_CUBE_RGB[label] }));

  for (let i = 0; i < gridSpec.cells.length; i++) {
    const cell = gridSpec.cells[i];
    const baseRgb = shadowCells.has(i)
      ? { r: 8, g: 8, b: 8 }
      : (glareCells.has(i) ? { r: 255, g: 255, b: 255 } : expectedRgb[i]);

    // Paint cell outer border (contaminating edges outside inset sampling window)
    if (borderPx > 0) {
      fillRect(data, width, height, cell.source, borderRgb);
      fillRect(
        data,
        width,
        height,
        {
          x: cell.source.x + borderPx,
          y: cell.source.y + borderPx,
          width: Math.max(1, cell.source.width - borderPx * 2),
          height: Math.max(1, cell.source.height - borderPx * 2)
        },
        baseRgb
      );
    } else {
      fillRect(data, width, height, cell.source, baseRgb);
    }

    // Optional partial specular glare patch inside the sampling window
    const glareFrac = glareFractionByCell[i] ?? 0;
    if (glareFrac > 0) {
      fillRect(
        data,
        width,
        height,
        {
          x: cell.sample.x,
          y: cell.sample.y,
          width: cell.sample.width * Math.min(1, glareFrac),
          height: cell.sample.height
        },
        { r: 255, g: 255, b: 255 }
      );
    }
  }

  return { width, height, data, gridSpec, labels, expectedRgb };
}
