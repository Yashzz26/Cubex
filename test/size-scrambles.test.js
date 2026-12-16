import assert from 'node:assert/strict';
import test from 'node:test';
import CubeState, { SUPPORTED_CUBE_SIZES } from '../src/cube/CubeState.js';
import { parseMove, parseMoveSequence } from '../src/cube/MoveNotation.js';
import ScrambleGenerator, { DEFAULT_SCRAMBLE_LENGTHS } from '../src/practice/ScrambleGenerator.js';
import SolverPage from '../src/pages/SolverPage.js';
import { getInverseSequence } from '../src/utils/math.js';

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('generates 100 reproducible seeded scrambles per size, executes every token, and inverse restores solved state', () => {
  for (const size of SUPPORTED_CUBE_SIZES) {
    const sawWide = { count: 0 };

    for (let i = 0; i < 100; i++) {
      const seed = size * 1000 + i + 1;
      const scrambleA = ScrambleGenerator.generateForSize(size, { random: createSeededRandom(seed) });
      const scrambleB = ScrambleGenerator.generateForSize(size, { random: createSeededRandom(seed) });
      assert.equal(scrambleA, scrambleB, `Seed ${seed} must be reproducible`);

      const tokens = ScrambleGenerator.parse(scrambleA, size);
      assert.equal(tokens.length, DEFAULT_SCRAMBLE_LENGTHS[size]);

      const parsed = parseMoveSequence(tokens, size);
      assert.equal(parsed.length, tokens.length);

      for (let idx = 0; idx < parsed.length; idx++) {
        const cur = parsed[idx];
        if (cur.kind === 'wide') sawWide.count += 1;

        if (idx > 0) {
          const prev = parsed[idx - 1];
          assert.notEqual(cur.face, prev.face, `Size ${size}: adjacent same face ${prev.token} ${cur.token}`);
          if (size === 2) {
            assert.notEqual(cur.axis, prev.axis, `2×2 must avoid consecutive same-axis ${prev.token} ${cur.token}`);
          } else if (cur.axis === prev.axis) {
            const prevLayers = new Set(prev.layerIndices);
            assert.equal(
              cur.layerIndices.some(layer => prevLayers.has(layer)),
              false,
              `Size ${size}: overlapping same-axis ${prev.token} ${cur.token}`
            );
          }
        }
        if (idx > 1) {
          const prev = parsed[idx - 1];
          const prev2 = parsed[idx - 2];
          assert.equal(
            cur.axis === prev.axis && cur.axis === prev2.axis,
            false,
            `Size ${size}: 3-in-a-row same-axis ${prev2.token} ${prev.token} ${cur.token}`
          );
        }
      }

      const state = new CubeState(null, size);
      ScrambleGenerator.applyToState(state, scrambleA);
      const undo = getInverseSequence(tokens, size);
      state.applyMoves(undo);
      assert.ok(state.isSolved(), `Size ${size} seed ${seed}: scramble + inverse must restore solved`);
    }

    if (size >= 4) {
      assert.ok(sawWide.count > 0, `Size ${size} scrambles must include wide turns`);
    } else {
      assert.equal(sawWide.count, 0, `Size ${size} scrambles must not emit wide turns`);
    }
  }
});

test('configurable lengths, non-official labeling, and mismatched size rejection work cleanly', () => {
  assert.equal(ScrambleGenerator.generate(0), '');
  assert.equal(ScrambleGenerator.generate({ size: 4, length: 12, random: createSeededRandom(42) }).split(' ').length, 12);

  const rec4 = ScrambleGenerator.createScramble(4, { random: createSeededRandom(99) });
  assert.equal(rec4.size, 4);
  assert.equal(rec4.official, false);
  assert.match(rec4.label, /Non-official/i);

  // Mismatched structured scramble records are rejected even if tokens overlap
  const rec2 = ScrambleGenerator.createScramble(2, { random: createSeededRandom(7) });
  assert.equal(ScrambleGenerator.validateScramble(rec2, 3).valid, false);
  assert.throws(() => ScrambleGenerator.applyToState(new CubeState(null, 3), rec2), /does not match/);

  // Token-level mismatch rejection (4x4 wide tokens rejected on 2x2; 3Rw rejected on 3x3)
  assert.equal(ScrambleGenerator.validateScramble("Rw U2 F'", 2).valid, false);
  assert.equal(ScrambleGenerator.validateScramble('3Rw U R', 3).valid, false);
  assert.throws(() => ScrambleGenerator.applyToState(new CubeState(null, 2), 'Rw U'), RangeError);
  assert.throws(() => ScrambleGenerator.applyToState(new CubeState(null, 3), '3Rw U'), RangeError);

  // Move pool tokens must all parse cleanly for their size
  for (const size of SUPPORTED_CUBE_SIZES) {
    for (const token of ScrambleGenerator.getMovePool(size)) {
      assert.equal(parseMove(token, size).token, token);
    }
  }
});

test('SolverPage regenerate, copy, and apply controls stay synchronized and reject size mismatch', async t => {
  const page = new SolverPage();
  page.size = 4;

  const scrambleTextEl = { textContent: '', dataset: {} };
  const scrambleFeedbackEl = { textContent: '', hidden: true };
  page.scrambleTextEl = scrambleTextEl;
  page.scrambleFeedbackEl = scrambleFeedbackEl;
  page._updateUI = () => {};

  const state = new CubeState(null, 4);
  let appliedTokens = null;
  page.cubeController = {
    isBusy: () => false,
    getState: () => state,
    loadState(next = new CubeState(null, 4)) { state.faces = next.clone().faces; },
    applyMoves(moves, cb) {
      appliedTokens = moves;
      state.applyMoves(moves);
      cb?.();
    }
  };

  let copiedText = '';
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        async writeText(text) { copiedText = text; }
      }
    }
  });
  t.after(() => {
    if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav);
    else delete globalThis.navigator;
    if (page._copyFeedbackTimer) clearTimeout(page._copyFeedbackTimer);
  });

  page._regenerateScramble();
  const displayed = scrambleTextEl.textContent;
  assert.equal(scrambleTextEl.dataset.size, '4');
  assert.equal(displayed, page.activeScramble.notation);

  await page._copyScramble();
  assert.equal(copiedText, displayed);
  assert.equal(scrambleFeedbackEl.hidden, false);

  page._applyDisplayedScramble();
  assert.equal(appliedTokens.join(' '), copiedText);
  assert.equal(state.isSolved(), false);

  // Mismatched scramble record must be refused without changing cube state
  const beforeMismatch = state.serialize();
  page.activeScramble = ScrambleGenerator.createScramble(2, { random: createSeededRandom(5) });
  page._applyDisplayedScramble();
  assert.equal(state.serialize(), beforeMismatch);
  assert.match(scrambleFeedbackEl.textContent, /does not match/);
});
