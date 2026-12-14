import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import CubeModel from '../src/cube/CubeModel.js';
import CubeState from '../src/cube/CubeState.js';
import RotationEngine from '../src/cube/RotationEngine.js';
import { getInverseMove, getInverseSequence } from '../src/utils/math.js';

function createSceneStub() {
  return {
    onUpdateCallbacks: [],
    registerUpdate(callback) {
      this.onUpdateCallbacks.push(callback);
    }
  };
}

function runRotationSync(engine, scene, move) {
  let completed = false;
  engine.rotateLayer(move, () => {
    completed = true;
  }, 1000);

  const originalNow = performance.now.bind(performance);
  let tick = originalNow() + 5000;
  performance.now = () => tick;
  try {
    let guard = 0;
    while (!completed && scene.onUpdateCallbacks.length > 0 && guard++ < 10) {
      tick += 1000;
      const callbacks = [...scene.onUpdateCallbacks];
      callbacks.forEach(cb => cb());
    }
  } finally {
    performance.now = originalNow;
  }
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
      result[face][index] = child.material.color.getHex();
    }
  }
  return result;
}

const FACES = ['U', 'R', 'F', 'D', 'L', 'B'];

test('2×2 four quarter turns restore both logical state and 3D cubie stickers for every face', () => {
  for (const face of FACES) {
    for (const move of [face, `${face}'`]) {
      const model = new CubeModel(2);
      const state = new CubeState(null, 2);
      const scene = createSceneStub();
      const engine = new RotationEngine(model, scene);
      const initialStickers = read3DStickers(model);
      const initialSerialized = state.serialize();

      for (let turn = 1; turn <= 4; turn++) {
        state.applyMove(move);
        runRotationSync(engine, scene, move);
        model.syncFromLogicalState(state);

        for (const cubie of model.cubies) {
          assert.ok(Math.abs(Math.abs(cubie.position.x) - 0.5 * model.spacing) < 1e-6);
          assert.ok(Math.abs(Math.abs(cubie.position.y) - 0.5 * model.spacing) < 1e-6);
          assert.ok(Math.abs(Math.abs(cubie.position.z) - 0.5 * model.spacing) < 1e-6);
        }

        if (turn < 4) {
          assert.equal(state.isSolved(), false, `${move} turn ${turn} should not be solved`);
        }
      }

      assert.equal(state.serialize(), initialSerialized, `${move}×4 should restore logical state`);
      assert.deepEqual(read3DStickers(model), initialStickers, `${move}×4 should restore 3D stickers`);
      model.dispose();
    }
  }
});

test('2×2 face turn followed by inverse move and inverted sequences restore solved state', () => {
  const model = new CubeModel(2);
  const state = new CubeState(null, 2);
  const scene = createSceneStub();
  const engine = new RotationEngine(model, scene);
  const initialStickers = read3DStickers(model);

  for (const face of FACES) {
    const inverse = getInverseMove(face);
    state.applyMoves([face, inverse]);
    runRotationSync(engine, scene, face);
    runRotationSync(engine, scene, inverse);
    model.syncFromLogicalState(state);
    assert.ok(state.isSolved(), `${face} ${inverse} should restore solved state`);
    assert.deepEqual(read3DStickers(model), initialStickers);
  }

  const sequence = ['R', 'U', "F'", 'L2', 'D', "B'"];
  const undo = getInverseSequence(sequence);
  for (const move of [...sequence, ...undo]) {
    state.applyMove(move);
    runRotationSync(engine, scene, move);
  }
  model.syncFromLogicalState(state);
  assert.ok(state.isSolved(), 'Sequence followed by its inverse should solve 2×2');
  assert.deepEqual(read3DStickers(model), initialStickers);
  model.dispose();
});

test('3×3 four quarter turns still restore state with size-aware RotationEngine', () => {
  const model = new CubeModel(3);
  const state = new CubeState(null, 3);
  const scene = createSceneStub();
  const engine = new RotationEngine(model, scene);
  const initialStickers = read3DStickers(model);

  for (let i = 0; i < 4; i++) {
    state.applyMove('R');
    runRotationSync(engine, scene, 'R');
  }
  model.syncFromLogicalState(state);
  assert.ok(state.isSolved());
  assert.deepEqual(read3DStickers(model), initialStickers);
  model.dispose();
});

test('2×2 turn + inverse keeps 3D cubie colors aligned even before syncFromLogicalState', () => {
  const model = new CubeModel(2);
  const state = new CubeState(null, 2);
  const scene = createSceneStub();
  const engine = new RotationEngine(model, scene);
  const initialStickers = read3DStickers(model);

  state.applyMove('R');
  runRotationSync(engine, scene, 'R');
  // Without calling syncFromLogicalState, physical 3D rotation must match logical state colors
  const rotated3D = read3DStickers(model);
  for (const [face, codes] of Object.entries(state.faces)) {
    codes.forEach((code, idx) => {
      assert.equal(rotated3D[face][idx], model.stickerMaterials[code].color.getHex(), `${face}[${idx}] after R`);
    });
  }

  for (let i = 0; i < 3; i++) {
    state.applyMove('R');
    runRotationSync(engine, scene, 'R');
  }
  assert.ok(state.isSolved());
  assert.deepEqual(read3DStickers(model), initialStickers);
  model.dispose();
});
