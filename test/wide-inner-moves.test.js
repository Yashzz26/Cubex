import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import Cube from 'cubejs';
import CubeModel from '../src/cube/CubeModel.js';
import CubeState from '../src/cube/CubeState.js';
import RotationEngine from '../src/cube/RotationEngine.js';
import AnimationQueue from '../src/cube/AnimationQueue.js';
import MoveParser from '../src/solver/MoveParser.js';
import MoveTranslator from '../src/solver/MoveTranslator.js';
import SolverPage from '../src/pages/SolverPage.js';
import {
  getSupportedTurnModes,
  invertCanonicalMove,
  parseMove,
  parseMoveSequence,
  serializeMove,
  serializeMoves
} from '../src/cube/MoveNotation.js';
import { getInverseMove, getInverseSequence } from '../src/utils/math.js';

function createSceneStub() {
  return {
    onUpdateCallbacks: [],
    registerUpdate(callback) {
      this.onUpdateCallbacks.push(callback);
    }
  };
}

function flushScene(scene, isDone) {
  const originalNow = performance.now.bind(performance);
  let tick = originalNow() + 5000;
  performance.now = () => tick;
  try {
    let guard = 0;
    while (!isDone() && scene.onUpdateCallbacks.length > 0 && guard++ < 50) {
      tick += 1000;
      const callbacks = [...scene.onUpdateCallbacks];
      callbacks.forEach(cb => cb());
    }
  } finally {
    performance.now = originalNow;
  }
}

function runRotationSync(engine, scene, move) {
  let completed = false;
  engine.rotateLayer(move, () => {
    completed = true;
  }, 1000);
  flushScene(scene, () => completed);
  assert.ok(completed, `Expected move ${move} to complete`);
}

function read3DStickers(model) {
  const result = { U: [], R: [], F: [], D: [], L: [], B: [] };
  const stickerPos = new THREE.Vector3();
  model.getGroup().updateMatrixWorld(true);

  for (const cubie of model.cubies) {
    for (const child of cubie.children) {
      if (!child.userData.isSticker) continue;
      child.getWorldPosition(stickerPos);
      model.getGroup().worldToLocal(stickerPos);
      const { face, index } = model._getFaceAndIndexFromWorldPos(stickerPos);
      result[face][index] = child.material;
    }
  }
  return result;
}

/**
 * Independent 3D coordinate fixture oracle that rotates individual sticker positions
 * around the canonical axis for a given layer index set and maps back to face indices.
 */
function simulateMoveByCoordinates(size, state, canonicalMove) {
  const model = new CubeModel(size);
  const { axis, layerIndices, signedQuarterTurns } = canonicalMove;
  const halfOffset = (size - 1) / 2;
  const spacing = model.spacing;
  const targetLayers = new Set(layerIndices);

  const axisVec = new THREE.Vector3(
    axis === 'x' ? 1 : 0,
    axis === 'y' ? 1 : 0,
    axis === 'z' ? 1 : 0
  );
  const quat = new THREE.Quaternion().setFromAxisAngle(axisVec, signedQuarterTurns * (Math.PI / 2));

  const next = new CubeState(state.faces, size);
  const stickerPos = new THREE.Vector3();
  const cubiePos = new THREE.Vector3();

  model.getGroup().updateMatrixWorld(true);
  for (const cubie of model.cubies) {
    cubiePos.copy(cubie.position);
    const layerIdx = Math.round(cubiePos[axis] / spacing + halfOffset);
    const shouldRotate = targetLayers.has(layerIdx);

    for (const child of cubie.children) {
      if (!child.userData.isSticker) continue;
      child.getWorldPosition(stickerPos);
      model.getGroup().worldToLocal(stickerPos);

      const src = model._getFaceAndIndexFromWorldPos(stickerPos);
      const stickerColor = state.faces[src.face][src.index];
      if (!shouldRotate) continue;

      const rotatedPos = stickerPos.clone().applyQuaternion(quat);
      const dst = model._getFaceAndIndexFromWorldPos(rotatedPos);
      next.faces[dst.face][dst.index] = stickerColor;
    }
  }

  model.dispose();
  return next;
}

test('canonical move parsing validates widths, rejects ambiguous tokens, and serializes cleanly', () => {
  const rw4 = parseMove('2Rw', 4);
  assert.equal(rw4.token, 'Rw');
  assert.equal(rw4.axis, 'x');
  assert.deepEqual(rw4.layerIndices, [2, 3]);
  assert.equal(rw4.signedQuarterTurns, -1);
  assert.equal(rw4.width, 2);

  const uw3 = parseMove("3Uw'", 4);
  assert.equal(uw3.token, "3Uw'");
  assert.equal(uw3.axis, 'y');
  assert.deepEqual(uw3.layerIndices, [1, 2, 3]);
  assert.equal(uw3.signedQuarterTurns, 1);

  const innerR = parseMove('2R2', 4);
  assert.equal(innerR.token, '2R2');
  assert.equal(innerR.axis, 'x');
  assert.deepEqual(innerR.layerIndices, [2]);
  assert.equal(innerR.signedQuarterTurns, -2);

  const m3 = parseMove('M', 3);
  assert.equal(m3.axis, 'x');
  assert.deepEqual(m3.layerIndices, [1]);
  assert.equal(m3.signedQuarterTurns, 1);

  assert.equal(serializeMove(rw4, 4), 'Rw');
  assert.equal(serializeMoves('2Rw 3Uw\' 2R2', 4), "Rw 3Uw' 2R2");
  assert.equal(invertCanonicalMove(rw4).token, "Rw'");
  assert.equal(getInverseMove('Rw'), "Rw'");
  assert.equal(getInverseMove("3Rw'"), '3Rw');
  assert.equal(getInverseMove('2R2'), '2R2');

  // Ambiguous lowercase and invalid width/depth/even-slice tokens must be rejected
  for (const bad of ['r', 'u', 'f', 'l', 'd', 'b', 'm', 'rw', 'x', 'y', 'z', 'Mw', "R2'", "R''", '1R', '1Rw']) {
    assert.throws(() => parseMove(bad, 4), `Expected rejection for "${bad}"`);
    assert.equal(MoveParser.isValidMove(bad, 4), false);
  }
  for (const evenSlice of ['M', "M'", 'M2', 'E', 'S']) {
    assert.throws(() => parseMove(evenSlice, 2), /even 2×2/);
    assert.throws(() => parseMove(evenSlice, 4), /even 4×4/);
  }
  assert.throws(() => parseMove('Rw', 2), /width between 2 and 1/);
  assert.throws(() => parseMove('2R', 2), /depth between 2 and 1/);
  assert.throws(() => parseMove('3Rw', 3), /width between 2 and 2/);
  assert.throws(() => parseMove('4Rw', 4), /width between 2 and 3/);
  assert.throws(() => parseMove('4R', 4), /depth between 2 and 3/);
  assert.throws(() => parseMove('5Rw', 5), /width between 2 and 4/);

  assert.deepEqual(MoveParser.parseStrict("2Rw U' 2F2", 4), ['Rw', "U'", '2F2']);
  assert.throws(() => MoveParser.parseStrict('R M', 4));
});

test('every axis and legal width/depth matches independent 3D coordinate fixtures across sizes 2–5', () => {
  const sampleMovesBySize = {
    2: ['U', "D'", 'L2', 'R', "F'", 'B2'],
    3: ['R', "U'", 'F2', 'L', "D'", 'B', 'Rw', "Uw'", 'Fw2', 'Lw', "Dw'", 'Bw', 'M', "M'", 'E', "E'", 'S', 'S2', '2R', "2U'"],
    4: [
      'R', "U'", 'F2', 'L', "D'", 'B',
      'Rw', "Uw'", 'Fw2', 'Lw', "Dw'", 'Bw',
      '3Rw', "3Uw'", '3Fw2', '3Lw', "3Dw'", '3Bw',
      '2R', "2R'", '2R2', '3R', '2L', "2U'", '3U', '2D', '2F2', '3F', '2B'
    ],
    5: ['R', 'Rw', '3Rw', '4Rw', '2R', '3R', '4R', 'M', "E'", 'S2', 'Uw', '3Uw', '4Uw', '2F', '3D']
  };

  for (const [sizeStr, moves] of Object.entries(sampleMovesBySize)) {
    const size = Number(sizeStr);
    // Start from an asymmetric scrambled state with unique stickers per face position
    const baseState = new CubeState(null, size);
    const total = 6 * size * size;
    const faceOrder = ['U', 'R', 'F', 'D', 'L', 'B'];
    let idx = 0;
    for (const face of faceOrder) {
      for (let i = 0; i < size * size; i++) {
        baseState.faces[face][i] = String.fromCharCode(0x200 + (idx++ % total));
      }
    }

    for (const moveToken of moves) {
      const canonical = parseMove(moveToken, size);
      const expected = simulateMoveByCoordinates(size, baseState, canonical);
      const actual = baseState.clone();
      actual.applyMove(moveToken);
      assert.equal(actual.serialize(), expected.serialize(), `Size ${size} move ${moveToken}`);
    }
  }
});

test('four-turn, inverse, disjoint layer commutation, and atomic error rejection hold on wide/inner moves', () => {
  const testCases = [
    { size: 3, seq: ['Rw', "M'", 'Uw2', 'S', "E'", '2F'] },
    { size: 4, seq: ['Rw', "2U'", '3Fw', "2L2", "Bw'", '3Rw', 'D', '2R'] },
    { size: 5, seq: ['4Rw', "3Uw'", '2F', 'M', "E'", '3Lw2', '4Dw'] }
  ];

  for (const { size, seq } of testCases) {
    for (const move of seq) {
      const state = new CubeState(null, size);
      const repeat = move.endsWith('2') ? 2 : 4;
      for (let i = 0; i < repeat; i++) {
        state.applyMove(move);
        if (i < repeat - 1) {
          assert.equal(state.isSolved(), false, `${size}×${size} ${move} step ${i + 1} should not be solved`);
        }
      }
      assert.ok(state.isSolved(), `${size}×${size} ${move} × ${repeat} must restore solved state`);
    }

    const mixed = new CubeState(null, size);
    const undo = getInverseSequence(seq, size);
    mixed.applyMoves([...seq, ...undo]);
    assert.ok(mixed.isSolved(), `${size}×${size} sequence + inverse must restore solved state`);
  }

  // Disjoint layer commutation on 4x4
  const commutePairs = [
    ['R', "2R'"],
    ['R', 'L'],
    ['2U', "D'"],
    ['Rw', 'L'],
    ['2F', '3F']
  ];
  for (const [a, b] of commutePairs) {
    const s1 = new CubeState(null, 4);
    s1.applyMoves([a, b]);
    const s2 = new CubeState(null, 4);
    s2.applyMoves([b, a]);
    assert.equal(s1.serialize(), s2.serialize(), `Disjoint moves ${a} and ${b} must commute`);
  }

  // Atomic failure: invalid token in sequence leaves state unmodified
  const atomic = new CubeState(null, 4);
  const snapshot = atomic.serialize();
  assert.throws(() => atomic.applyMoves(['Rw', 'M', '2U']));
  assert.equal(atomic.serialize(), snapshot);
});

test('3D RotationEngine + AnimationQueue keep stickers aligned after wide, inner, and rapid queued moves', () => {
  const model = new CubeModel(4);
  const state = new CubeState(null, 4);
  const scene = createSceneStub();
  const engine = new RotationEngine(model, scene);
  const queue = new AnimationQueue(engine);

  const mixed = ['Rw', "2U'", '3Fw', '2L2', "Bw'", "3Rw'"];
  const undo = getInverseSequence(mixed, 4);

  for (const move of [...mixed, ...undo]) {
    state.applyMove(move);
    runRotationSync(engine, scene, move);

    const rendered = read3DStickers(model);
    for (const [face, codes] of Object.entries(state.faces)) {
      codes.forEach((code, idx) => {
        assert.equal(rendered[face][idx], model.stickerMaterials[code], `4×4 ${move}: ${face}[${idx}]`);
      });
    }
  }
  assert.ok(state.isSolved());

  // Rapid multi-move queueing without intermediate sync
  let queueDoneCount = 0;
  queue.onQueueComplete = () => { queueDoneCount += 1; };
  const rapidSeq = ['Rw', "2U'", '3Fw'];
  state.applyMoves(rapidSeq);
  queue.add('Rw');
  queue.add("2U'");
  queue.add('3Fw');
  flushScene(scene, () => !queue.isBusy());
  assert.equal(queueDoneCount, 1);

  const rapidRendered = read3DStickers(model);
  for (const [face, codes] of Object.entries(state.faces)) {
    codes.forEach((code, idx) => {
      assert.equal(rapidRendered[face][idx], model.stickerMaterials[code], `Rapid ${face}[${idx}]`);
    });
  }

  model.dispose();
});

test('3×3 wide and slice moves retain cubejs parity', () => {
  const reference = new Cube();
  const cube = new CubeState(null, 3);
  const pairs = [
    ['R', 'R'],
    ["U'", "U'"],
    ['M', 'M'],
    ["E'", "E'"],
    ['S2', 'S2'],
    ['Rw', "R M'"],
    ["Uw'", "U' E"],
    ['Fw', 'F S'],
    ['2R', "M'"]
  ];

  const faceOrder = ['U', 'R', 'F', 'D', 'L', 'B'];
  const colorToFace = { W: 'U', R: 'R', G: 'F', Y: 'D', O: 'L', B: 'B' };

  for (const [cubexMove, cubejsMove] of pairs) {
    cube.applyMove(cubexMove);
    reference.move(cubejsMove);
    const actualFacelets = faceOrder
      .map(face => cube.faces[face].map(color => colorToFace[color]).join(''))
      .join('');
    assert.equal(actualFacelets, reference.asString(), `3×3 parity mismatch at ${cubexMove}`);
  }
});

test('SolverPage size-aware turn modes, MoveTranslator, and keyboard shortcuts behave safely', () => {
  assert.deepEqual(getSupportedTurnModes(2).map(m => m.id), ['outer']);
  assert.deepEqual(getSupportedTurnModes(4).map(m => m.id), ['outer', 'wide', 'inner', 'wide3']);
  assert.equal(MoveTranslator.translate('Rw', 4), 'Rotate the outer 2 right (Right) layers clockwise');
  assert.equal(MoveTranslator.translate("2U'", 4), 'Rotate inner top (Up) layer 2 counterclockwise');
  assert.equal(MoveTranslator.translate('M', 3), 'Rotate the middle vertical (M) slice clockwise');

  const page = new SolverPage();
  page.size = 4;
  page.turnLayerMode = 'wide';
  const applied = [];
  page.cubeController = {
    isBusy: () => false,
    getState: () => new CubeState(null, 4),
    applyMoves(move) { applied.push(move); }
  };
  page._updateUI = () => {};
  page._renderTurnControls = () => {};

  let prevented = false;
  page._handleKeyDown({
    key: 'r',
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    defaultPrevented: false,
    target: { closest: () => null, tagName: 'BODY' },
    preventDefault() { prevented = true; }
  });
  assert.equal(prevented, true);
  assert.deepEqual(applied, ['Rw']);

  // Ctrl+R browser reload shortcut must never be intercepted
  page._handleKeyDown({
    key: 'r',
    shiftKey: false,
    ctrlKey: true,
    metaKey: false,
    altKey: false,
    defaultPrevented: false,
    target: { closest: () => null, tagName: 'BODY' },
    preventDefault() { throw new Error('Should not prevent Ctrl+R'); }
  });

  // Switching to inner mode via key '3' then Shift+U produces 2U'
  page._handleKeyDown({
    key: '3',
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    defaultPrevented: false,
    target: { closest: () => null, tagName: 'BODY' },
    preventDefault() {}
  });
  assert.equal(page.turnLayerMode, 'inner');
  page._handleKeyDown({
    key: 'U',
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    defaultPrevented: false,
    target: { closest: () => null, tagName: 'BODY' },
    preventDefault() {}
  });
  assert.deepEqual(applied, ['Rw', "2U'"]);
});
