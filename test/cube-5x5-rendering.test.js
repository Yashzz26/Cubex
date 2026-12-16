import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import CubeModel, { getCubeGeometrySpec } from '../src/cube/CubeModel.js';
import CubeState from '../src/cube/CubeState.js';
import RotationEngine from '../src/cube/RotationEngine.js';
import { getCameraFraming } from '../src/cube/CubeScene.js';
import { getSupportedTurnModes } from '../src/cube/MoveNotation.js';
import { getInverseSequence } from '../src/utils/math.js';
import { COLOR_HEX, COLORS } from '../src/utils/constants.js';
import SolverPage from '../src/pages/SolverPage.js';

const FACE_NORMALS = {
  U: new THREE.Vector3(0, 1, 0),
  D: new THREE.Vector3(0, -1, 0),
  R: new THREE.Vector3(1, 0, 0),
  L: new THREE.Vector3(-1, 0, 0),
  F: new THREE.Vector3(0, 0, 1),
  B: new THREE.Vector3(0, 0, -1)
};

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

function collectStickers(model) {
  const byFace = { U: new Map(), R: new Map(), F: new Map(), D: new Map(), L: new Map(), B: new Map() };
  const stickerCoords = new Set();
  const stickerNormals = [];
  const stickerPos = new THREE.Vector3();
  const worldQuat = new THREE.Quaternion();
  const localNormal = new THREE.Vector3(0, 0, 1);

  model.getGroup().updateMatrixWorld(true);

  for (const cubie of model.cubies) {
    for (const child of cubie.children) {
      if (!child.userData.isSticker) continue;

      child.getWorldPosition(stickerPos);
      model.getGroup().worldToLocal(stickerPos);
      stickerCoords.add(`${stickerPos.x.toFixed(4)},${stickerPos.y.toFixed(4)},${stickerPos.z.toFixed(4)}`);

      child.getWorldQuaternion(worldQuat);
      const worldNormal = localNormal.clone().applyQuaternion(worldQuat).normalize();
      const { face, index } = model._getFaceAndIndexFromWorldPos(stickerPos);
      byFace[face].set(index, child.material);
      stickerNormals.push({ face, index, worldNormal });
    }
  }

  return { byFace, stickerCoords, stickerNormals };
}

test('5×5 model generates 98 shell cubies, 150 unique outward stickers (25 per face), and odd-size center roles', () => {
  const model = new CubeModel(5);
  assert.equal(model.cubies.length, 98);

  const spec = getCubeGeometrySpec(5);
  assert.ok(spec.cubieSize < spec.spacing);
  assert.ok(spec.stickerSize < spec.cubieSize);
  assert.ok(spec.stickerOffset > spec.cubieSize / 2);

  const validCoords = new Set([-2, -1, 0, 1, 2]);
  const cubieCoords = new Set();
  const centerRoles = { fixed: 0, 't-center': 0, 'x-center': 0 };

  for (const cubie of model.cubies) {
    const gx = Math.round(cubie.position.x / model.spacing);
    const gy = Math.round(cubie.position.y / model.spacing);
    const gz = Math.round(cubie.position.z / model.spacing);
    assert.ok(validCoords.has(gx) && validCoords.has(gy) && validCoords.has(gz));
    const isInterior = Math.abs(gx) <= 1 && Math.abs(gy) <= 1 && Math.abs(gz) <= 1;
    assert.equal(isInterior, false, 'Interior 3×3×3 core must not be emitted');
    cubieCoords.add(`${gx},${gy},${gz}`);
    if (cubie.userData.centerRole) {
      centerRoles[cubie.userData.centerRole] += 1;
    }
  }

  assert.equal(cubieCoords.size, 98);
  assert.deepEqual(model.getPieceBreakdown(), {
    corner: 8,
    wing: 24,
    edge: 12,
    center: 54,
    fixedCenter: 6
  });
  assert.deepEqual(centerRoles, { fixed: 6, 't-center': 24, 'x-center': 24 });

  const { byFace, stickerCoords, stickerNormals } = collectStickers(model);
  assert.equal(stickerCoords.size, 150);

  const expected = { U: 'W', D: 'Y', L: 'O', R: 'R', F: 'G', B: 'B' };
  for (const [face, colorCode] of Object.entries(expected)) {
    assert.equal(byFace[face].size, 25, `${face} must have 25 stickers`);
    const expectedHex = new THREE.Color(COLOR_HEX[COLORS[colorCode]]).getHex();
    for (let index = 0; index < 25; index++) {
      const mat = byFace[face].get(index);
      assert.ok(mat, `Missing sticker ${face}[${index}]`);
      assert.equal(mat.color.getHex(), expectedHex, `${face}[${index}]`);
    }
  }

  for (const { face, index, worldNormal } of stickerNormals) {
    const dot = worldNormal.dot(FACE_NORMALS[face]);
    assert.ok(dot > 0.999, `${face}[${index}] outward normal mismatch`);
  }

  model.dispose();
  assert.equal(model.cubies.length, 0);
  assert.equal(model.geometries.length, 0);
});

test('5×5 inner, wide, and slice turns keep 3D stickers synchronized and inverse restores solved state', () => {
  const model = new CubeModel(5);
  const state = new CubeState(null, 5);
  const scene = createSceneStub();
  const engine = new RotationEngine(model, scene);

  const sequence = ['Rw', "3Uw'", '4Fw', '2R', "3L'", 'M', "E'", 'S2'];
  const undo = getInverseSequence(sequence, 5);

  for (const move of [...sequence, ...undo]) {
    state.applyMove(move);
    runRotationSync(engine, scene, move);

    const { byFace } = collectStickers(model);
    for (const [face, codes] of Object.entries(state.faces)) {
      codes.forEach((code, idx) => {
        const expectedHex = new THREE.Color(COLOR_HEX[COLORS[code]]).getHex();
        assert.equal(byFace[face].get(idx).color.getHex(), expectedHex, `5×5 ${move}: ${face}[${idx}]`);
      });
    }
  }
  assert.ok(state.isSolved());
  model.dispose();
});

test('5×5 framing, supported turn modes, and SolverPage resource ownership on route exit', () => {
  const f4 = getCameraFraming(4, 1.25);
  const f5 = getCameraFraming(5, 1.25);
  const f5Portrait = getCameraFraming(5, 0.72);
  assert.ok(f5.distance > f4.distance);
  assert.ok(f5Portrait.distance > f5.distance);
  assert.ok(f5.minDistance > f5.cubeSpan);

  assert.deepEqual(
    getSupportedTurnModes(5).map(m => m.id),
    ['outer', 'wide', 'inner', 'wide3', 'inner3', 'wide4']
  );

  const page = new SolverPage();
  let disposed = false;
  page.size = 5;
  page._abortController = new AbortController();
  page.cubeController = {
    dispose() { disposed = true; }
  };
  page.cubeCanvas = { replaceChildren() {} };

  page.destroy();
  assert.equal(disposed, true);
  assert.equal(page.cubeController, null);
  assert.equal(page._abortController, null);
  assert.equal(page.cubeCanvas, null);
});
