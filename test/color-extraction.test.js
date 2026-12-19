import assert from 'node:assert/strict';
import os from 'node:os';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import FrameProcessor, { extractRegionSample } from '../src/scanner/FrameProcessor.js';
import GridSampler, { sampleGridFromFrame, summarizeSampleQuality } from '../src/scanner/GridSampler.js';
import { computeStickerGrid } from '../src/scanner/StickerGridMapper.js';
import { LABELED_CUBE_RGB, createSyntheticFaceFrame } from './fixtures/scanner-fixtures.js';

function assertRgbClose(actual, expected, tolerance = 2, label = '') {
  assert.ok(actual.valid, `${label} should be valid (got reason: ${actual.reason})`);
  for (const ch of ['r', 'g', 'b']) {
    const diff = Math.abs(actual[ch] - expected[ch]);
    assert.ok(diff <= tolerance, `${label}.${ch}: expected ${expected[ch]}, got ${actual[ch]} (diff ${diff})`);
  }
}

test('sampleGridFromFrame extracts labeled RGB values across 2×2, 3×3, 4×4, and 5×5 including matte white', () => {
  for (const size of [2, 3, 4, 5]) {
    const fixture = createSyntheticFaceFrame({
      size,
      width: 1280,
      height: 720,
      viewportWidth: 400,
      viewportHeight: 400,
      fit: 'cover',
      mirrored: size % 2 === 0
    });

    const samples = sampleGridFromFrame(fixture.data, fixture.width, fixture.height, fixture.gridSpec);
    assert.equal(samples.length, size * size);

    for (let i = 0; i < samples.length; i++) {
      assertRgbClose(samples[i], fixture.expectedRgb[i], 1, `size ${size} cell ${i} (${fixture.labels[i]})`);
      assert.equal(samples[i].quality, 'good');
    }

    const summary = summarizeSampleQuality(samples);
    assert.equal(summary.ready, true);
    assert.equal(summary.validCells, size * size);
    assert.equal(summary.rejectedCells, 0);
  }
});

test('robust median rejects border contamination and partial glare while flagging full glare, shadow, and insufficient samples', () => {
  // Border contamination around cell edges must not affect inset median sample
  const borderFixture = createSyntheticFaceFrame({
    size: 3,
    width: 720,
    height: 720,
    borderPx: 18,
    borderRgb: { r: 8, g: 8, b: 8 },
    glareFractionByCell: { 1: 0.35 }, // 35% blown-out white glare inside sampling window
    glareCells: [4], // 100% pure glare
    shadowCells: [7] // 100% deep shadow
  });

  const samples = sampleGridFromFrame(borderFixture.data, borderFixture.width, borderFixture.height, borderFixture.gridSpec);

  // Clean bordered cell matches exact RGB
  assertRgbClose(samples[0], borderFixture.expectedRgb[0], 1, 'bordered cell 0');

  // Partial glare cell recovers true RGB and reports glare flag
  assertRgbClose(samples[1], borderFixture.expectedRgb[1], 1, 'partial glare cell 1');
  assert.ok(samples[1].stats.glareRejected > 0);
  assert.ok(samples[1].flags.includes('glare'));

  // Full glare cell rejected cleanly with explicit reason
  assert.equal(samples[4].valid, false);
  assert.equal(samples[4].quality, 'rejected');
  assert.equal(samples[4].reason, 'glare');
  assert.equal(samples[4].rgb, null);

  // Full deep shadow cell rejected cleanly
  assert.equal(samples[7].valid, false);
  assert.equal(samples[7].quality, 'rejected');
  assert.equal(samples[7].reason, 'shadow');

  const summary = summarizeSampleQuality(samples);
  assert.equal(summary.ready, false);
  assert.equal(summary.glareCells, 1);
  assert.equal(summary.shadowCells, 1);
  assert.equal(summary.rejectedCells, 2);

  // Insufficient samples test: small valid fraction below minValidRatio
  const sparseW = 20;
  const sparseH = 20;
  const sparseData = new Uint8ClampedArray(sparseW * sparseH * 4).fill(255);
  // Paint only a tiny 2×2 green dot in the corner
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 2; x++) {
      const idx = (y * sparseW + x) * 4;
      sparseData[idx] = LABELED_CUBE_RGB.G.r;
      sparseData[idx + 1] = LABELED_CUBE_RGB.G.g;
      sparseData[idx + 2] = LABELED_CUBE_RGB.G.b;
    }
  }
  const sparseSample = extractRegionSample(sparseData, sparseW, sparseH, { x: 0, y: 0, width: 20, height: 20 });
  assert.equal(sparseSample.valid, false);
  assert.equal(sparseSample.quality, 'rejected');
});

test('FrameProcessor throttles live captures, avoids reallocating canvas dimensions, and rejects zero-size/unavailable frames', () => {
  let fakeNow = 1000;
  let drawCalls = 0;
  let widthWrites = 0;
  let heightWrites = 0;

  const fixture = createSyntheticFaceFrame({ size: 3, width: 640, height: 480 });
  let canvasW = 0;
  let canvasH = 0;

  const fakeCanvas = {
    get width() { return canvasW; },
    set width(v) { widthWrites += 1; canvasW = v; },
    get height() { return canvasH; },
    set height(v) { heightWrites += 1; canvasH = v; },
    getContext: () => ({
      drawImage() { drawCalls += 1; },
      getImageData: () => ({ data: fixture.data })
    })
  };

  const video = { videoWidth: 0, videoHeight: 0 };
  const processor = new FrameProcessor(video, fakeCanvas, {
    throttleMs: 100,
    now: () => fakeNow
  });

  // Zero-size frame rejected cleanly
  const zeroResult = processor.captureFrame();
  assert.equal(zeroResult.ok, false);
  assert.equal(zeroResult.reason, 'zero_size_frame');
  assert.equal(processor.getCachedFrame(), null);

  // Unavailable video element rejected cleanly
  const unavailableProcessor = new FrameProcessor(null, fakeCanvas);
  assert.equal(unavailableProcessor.captureFrame().reason, 'unavailable_frame');

  // First valid capture succeeds and sets canvas size once
  video.videoWidth = 640;
  video.videoHeight = 480;
  const first = processor.captureFrame();
  assert.equal(first.ok, true);
  assert.equal(first.throttled, false);
  assert.equal(drawCalls, 1);
  assert.equal(widthWrites, 1);
  assert.equal(heightWrites, 1);

  // Immediate repeat within throttle window reuses cached frame without redraw
  fakeNow = 1040;
  const throttled = processor.captureFrame();
  assert.equal(throttled.ok, true);
  assert.equal(throttled.throttled, true);
  assert.equal(drawCalls, 1);

  // After throttle window passes, frame recaptures without resizing canvas
  fakeNow = 1120;
  const refreshed = processor.captureFrame();
  assert.equal(refreshed.ok, true);
  assert.equal(refreshed.throttled, false);
  assert.equal(drawCalls, 2);
  assert.equal(widthWrites, 1);
  assert.equal(heightWrites, 1);

  // Forced capture bypasses throttle
  fakeNow = 1125;
  const forced = processor.captureFrame({ force: true });
  assert.equal(forced.throttled, false);
  assert.equal(drawCalls, 3);

  const sampler = new GridSampler(processor);
  const gridSpec = computeStickerGrid({
    size: 3,
    sourceWidth: 640,
    sourceHeight: 480,
    viewportWidth: 400,
    viewportHeight: 400
  });
  const result = sampler.sampleWithMetadata({ gridSpec });
  assert.equal(result.length, 9);
});

test('color extraction benchmark stays well under real-time budget at 1280×720', () => {
  const fixture5 = createSyntheticFaceFrame({ size: 5, width: 1280, height: 720 });
  const scratch = { r: new Uint8Array(81), g: new Uint8Array(81), b: new Uint8Array(81) };
  const iterations = 200;

  // Warmup
  sampleGridFromFrame(fixture5.data, fixture5.width, fixture5.height, fixture5.gridSpec, {}, scratch);

  const t0 = performance.now();
  for (let i = 0; i < iterations; i++) {
    sampleGridFromFrame(fixture5.data, fixture5.width, fixture5.height, fixture5.gridSpec, {}, scratch);
  }
  const totalMs = performance.now() - t0;
  const avgMs = totalMs / iterations;
  const cpuModel = os.cpus()?.[0]?.model ?? 'unknown CPU';

  // Log measured benchmark evidence
  console.log(`[benchmark] 5×5 (25 cells) @ 1280×720: ${avgMs.toFixed(4)} ms/frame over ${iterations} frames on ${cpuModel} (Node ${process.version})`);
  assert.ok(avgMs < 5, `Expected <5ms/frame for 5×5 median extraction, got ${avgMs.toFixed(3)}ms`);
});
