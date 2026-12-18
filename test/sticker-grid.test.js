import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_CELL_INSET,
  DEFAULT_REGION_SCALE,
  MAX_REGION_SCALE,
  MIN_REGION_SCALE,
  buildScanRegion,
  computeObjectFitTransform,
  computeStickerGrid,
  mapSourcePointToViewport,
  mapViewportPointToSource
} from '../src/scanner/StickerGridMapper.js';

function approx(actual, expected, eps = 1e-4, label = '') {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${label ? `${label}: ` : ''}expected ${expected}, got ${actual} (diff ${Math.abs(actual - expected)})`
  );
}

test('computeStickerGrid returns 4/9/16/25 cells with inset sampling windows strictly inside bounds', () => {
  for (const size of [2, 3, 4, 5]) {
    const grid = computeStickerGrid({
      size,
      sourceWidth: 1280,
      sourceHeight: 720,
      viewportWidth: 400,
      viewportHeight: 400,
      fit: 'cover',
      mirrored: false
    });

    assert.equal(grid.valid, true);
    assert.equal(grid.size, size);
    assert.equal(grid.cellCount, size * size);
    assert.equal(grid.cells.length, size * size);
    assert.equal(grid.cells.filter((c) => c.isCenter).length, size % 2 === 1 ? 1 : 0);

    for (let i = 0; i < grid.cells.length; i++) {
      const cell = grid.cells[i];
      assert.equal(cell.index, i);
      assert.equal(cell.row, Math.floor(i / size));
      assert.equal(cell.col, i % size);
      assert.equal(cell.source.inBounds, true);
      assert.equal(cell.sample.inBounds, true);

      // Source bounds
      assert.ok(cell.source.x >= 0 && cell.source.x + cell.source.width <= 1280.0001);
      assert.ok(cell.source.y >= 0 && cell.source.y + cell.source.height <= 720.0001);

      // Sample window is strictly inset from cell borders
      assert.ok(cell.sample.x > cell.source.x);
      assert.ok(cell.sample.y > cell.source.y);
      assert.ok(cell.sample.x + cell.sample.width < cell.source.x + cell.source.width);
      assert.ok(cell.sample.y + cell.sample.height < cell.source.y + cell.source.height);
      approx(cell.sample.width / cell.source.width, 1 - DEFAULT_CELL_INSET * 2, 1e-3, `size ${size} sample width ratio`);
    }
  }
});

test('portrait and landscape object-fit cover/contain/fill crop mappings are exact', () => {
  // Landscape 1280x720 inside square 400x400 with cover -> crops 280px off each horizontal edge
  const landscapeCover = computeObjectFitTransform({
    sourceWidth: 1280,
    sourceHeight: 720,
    viewportWidth: 400,
    viewportHeight: 400,
    fit: 'cover'
  });
  assert.equal(landscapeCover.valid, true);
  approx(landscapeCover.visibleSource.x, 280, 1e-4, 'landscape cover cropX');
  approx(landscapeCover.visibleSource.y, 0, 1e-4, 'landscape cover cropY');
  approx(landscapeCover.visibleSource.width, 720, 1e-4, 'landscape cover visibleW');
  approx(landscapeCover.visibleSource.height, 720, 1e-4, 'landscape cover visibleH');

  // Portrait 720x1280 inside square 400x400 with cover -> crops 280px off top & bottom
  const portraitCover = computeObjectFitTransform({
    sourceWidth: 720,
    sourceHeight: 1280,
    viewportWidth: 400,
    viewportHeight: 400,
    fit: 'cover'
  });
  approx(portraitCover.visibleSource.x, 0, 1e-4, 'portrait cover cropX');
  approx(portraitCover.visibleSource.y, 280, 1e-4, 'portrait cover cropY');
  approx(portraitCover.visibleSource.width, 720, 1e-4, 'portrait cover visibleW');
  approx(portraitCover.visibleSource.height, 720, 1e-4, 'portrait cover visibleH');

  // Portrait 720x1280 inside landscape 640x360 with contain -> pillarboxed horizontally
  const portraitContain = computeObjectFitTransform({
    sourceWidth: 720,
    sourceHeight: 1280,
    viewportWidth: 640,
    viewportHeight: 360,
    fit: 'contain'
  });
  approx(portraitContain.renderedViewport.height, 360, 1e-4, 'contain height');
  approx(portraitContain.renderedViewport.width, 202.5, 1e-4, 'contain width');
  approx(portraitContain.renderedViewport.x, 218.75, 1e-4, 'contain offsetX');
  // Point in left letterbox is flagged out-of-bounds
  const letterboxPt = mapViewportPointToSource(10, 180, portraitContain);
  assert.equal(letterboxPt.inBounds, false);
  assert.equal(letterboxPt.x, 0);

  // Fill stretches across full source without crop
  const fill = computeObjectFitTransform({
    sourceWidth: 1280,
    sourceHeight: 720,
    viewportWidth: 400,
    viewportHeight: 400,
    fit: 'fill'
  });
  approx(fill.visibleSource.width, 1280);
  approx(fill.visibleSource.height, 720);
  const midFill = mapViewportPointToSource(200, 200, fill);
  approx(midFill.x, 640);
  approx(midFill.y, 360);
});

test('mirror transform maps a synthetic numbered N×N grid so visual order matches user preview', () => {
  const sourceW = 720;
  const sourceH = 720;
  const viewportW = 360;
  const viewportH = 360;
  const region = buildScanRegion({ scale: 0.75 });

  // Build synthetic numbered grid lookup: cell id = row*3 + col in unmirrored source region
  const start = sourceW * region.x;
  const span = sourceW * region.width;
  const cellSpan = span / 3;
  const readSyntheticId = (sx, sy) => {
    const col = Math.floor((sx - start) / cellSpan);
    const row = Math.floor((sy - start) / cellSpan);
    return row * 3 + col;
  };

  const unmirrored = computeStickerGrid({
    size: 3,
    sourceWidth: sourceW,
    sourceHeight: sourceH,
    viewportWidth: viewportW,
    viewportHeight: viewportH,
    fit: 'cover',
    mirrored: false,
    region
  });
  const mirrored = computeStickerGrid({
    size: 3,
    sourceWidth: sourceW,
    sourceHeight: sourceH,
    viewportWidth: viewportW,
    viewportHeight: viewportH,
    fit: 'cover',
    mirrored: true,
    region
  });

  const unmirroredIds = unmirrored.cells.map((c) => readSyntheticId(c.sample.cx, c.sample.cy));
  const mirroredIds = mirrored.cells.map((c) => readSyntheticId(c.sample.cx, c.sample.cy));

  assert.deepEqual(unmirroredIds, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(mirroredIds, [2, 1, 0, 5, 4, 3, 8, 7, 6]);

  // Verify round-trip inverse mapping from source back to viewport pixel center
  for (const cell of mirrored.cells) {
    const back = mapSourcePointToViewport(cell.sample.cx, cell.sample.cy, mirrored.transform);
    approx(back.x, cell.viewportPx.cx, 1e-3, `mirror round-trip x cell ${cell.index}`);
    approx(back.y, cell.viewportPx.cy, 1e-3, `mirror round-trip y cell ${cell.index}`);
    assert.equal(back.inViewport, true);
  }
});

test('buildScanRegion clamps scale/offsets and computeStickerGrid rejects zero or invalid dimensions', () => {
  const tooSmall = buildScanRegion({ scale: 0.1, offsetX: -5, offsetY: 5 });
  assert.equal(tooSmall.scale, MIN_REGION_SCALE);
  assert.equal(tooSmall.x, 0);
  approx(tooSmall.y + tooSmall.height, 1, 1e-6);

  const tooLarge = buildScanRegion({ scale: 1.5, offsetX: 0.5, offsetY: -0.5 });
  assert.equal(tooLarge.scale, MAX_REGION_SCALE);
  assert.ok(tooLarge.x >= 0 && tooLarge.x + tooLarge.width <= 1.00001);
  assert.ok(tooLarge.y >= 0 && tooLarge.y + tooLarge.height <= 1.00001);

  const def = buildScanRegion();
  assert.equal(def.scale, DEFAULT_REGION_SCALE);

  for (const bad of [
    { sourceWidth: 0, sourceHeight: 720, viewportWidth: 400, viewportHeight: 400 },
    { sourceWidth: 1280, sourceHeight: 0, viewportWidth: 400, viewportHeight: 400 },
    { sourceWidth: 1280, sourceHeight: 720, viewportWidth: 0, viewportHeight: 400 },
    { sourceWidth: NaN, sourceHeight: 720, viewportWidth: 400, viewportHeight: 400 }
  ]) {
    const grid = computeStickerGrid({ size: 3, ...bad });
    assert.equal(grid.valid, false);
    assert.equal(grid.cells.length, 0);
  }
});
