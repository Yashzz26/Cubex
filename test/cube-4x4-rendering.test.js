import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import CubeModel, { getCubeGeometrySpec } from '../src/cube/CubeModel.js';
import CubeState from '../src/cube/CubeState.js';
import RotationEngine from '../src/cube/RotationEngine.js';
import { getCameraFraming } from '../src/cube/CubeScene.js';
import { COLOR_HEX, COLORS } from '../src/utils/constants.js';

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

test('4×4 model generates 56 half-integer shell cubies, 96 unique outward stickers, and zero fixed centers', () => {
  const model = new CubeModel(4);
  assert.equal(model.cubies.length, 56);

  const spec = getCubeGeometrySpec(4);
  assert.ok(spec.cubieSize < spec.spacing, 'Cubies must have spacing gap');
  assert.ok(spec.stickerSize < spec.cubieSize, 'Stickers must stay inside cubie faces');
  assert.ok(spec.stickerOffset > spec.cubieSize / 2, 'Stickers must sit cleanly outside cubie core');

  const cubieCoords = new Set();
  const validHalfIntegers = new Set([-1.5, -0.5, 0.5, 1.5]);

  for (const cubie of model.cubies) {
    const gx = cubie.position.x / model.spacing;
    const gy = cubie.position.y / model.spacing;
    const gz = cubie.position.z / model.spacing;
    assert.ok(validHalfIntegers.has(Number(gx.toFixed(6))), `Invalid half-integer x=${gx}`);
    assert.ok(validHalfIntegers.has(Number(gy.toFixed(6))), `Invalid half-integer y=${gy}`);
    assert.ok(validHalfIntegers.has(Number(gz.toFixed(6))), `Invalid half-integer z=${gz}`);

    const isInterior = Math.abs(gx) < 1 && Math.abs(gy) < 1 && Math.abs(gz) < 1;
    assert.equal(isInterior, false, '4×4 interior 2×2×2 core must not emit shell cubies');
    cubieCoords.add(`${gx.toFixed(4)},${gy.toFixed(4)},${gz.toFixed(4)}`);
  }
  assert.equal(cubieCoords.size, 56, 'All 56 shell cubies must occupy unique coordinates');

  const breakdown = model.getPieceBreakdown();
  assert.deepEqual(breakdown, { corner: 8, wing: 24, edge: 0, center: 24, fixedCenter: 0 });

  const { byFace, stickerCoords, stickerNormals } = collectStickers(model);
  assert.equal(stickerCoords.size, 96, 'All 96 stickers must occupy unique 3D coordinates');

  const expected = { U: 'W', D: 'Y', L: 'O', R: 'R', F: 'G', B: 'B' };
  for (const [face, colorCode] of Object.entries(expected)) {
    assert.equal(byFace[face].size, 16, `${face} must have 16 stickers`);
    const expectedHex = new THREE.Color(COLOR_HEX[COLORS[colorCode]]).getHex();
    for (let index = 0; index < 16; index++) {
      const material = byFace[face].get(index);
      assert.ok(material, `Missing sticker ${face}[${index}]`);
      assert.equal(material.color.getHex(), expectedHex, `${face}[${index}] solved color mismatch`);
    }
  }

  for (const { face, index, worldNormal } of stickerNormals) {
    const dot = worldNormal.dot(FACE_NORMALS[face]);
    assert.ok(dot > 0.999, `${face}[${index}] outward normal mismatch (dot=${dot})`);
  }

  model.dispose();
  assert.equal(model.cubies.length, 0);
  assert.equal(model.geometries.length, 0);
});

test('4×4 camera framing scales with cube size and narrow portrait viewports', () => {
  const f3 = getCameraFraming(3, 1.25);
  const f4 = getCameraFraming(4, 1.25);
  const f4Narrow = getCameraFraming(4, 0.75);

  assert.ok(f4.distance > f3.distance, '4×4 framing should give slightly wider breathing room than 3×3');
  assert.ok(f4Narrow.distance > f4.distance, 'Portrait aspect must pull camera back to avoid horizontal clipping');
  assert.ok(f4.minDistance > f4.cubeSpan, 'minDistance must keep camera outside cube bounds');
});

test('4×4 outer turns keep 3D stickers aligned with logical CubeState and restore on four quarter turns', () => {
  const model = new CubeModel(4);
  const state = new CubeState(null, 4);
  const scene = createSceneStub();
  const engine = new RotationEngine(model, scene);
  const initialSerialized = state.serialize();

  const sequence = ['R', "U'", 'F2', 'L', "D'", 'B'];
  for (const move of sequence) {
    state.applyMove(move);
    runRotationSync(engine, scene, move);

    const { byFace } = collectStickers(model);
    for (const [face, codes] of Object.entries(state.faces)) {
      codes.forEach((code, index) => {
        const expectedHex = new THREE.Color(COLOR_HEX[COLORS[code]]).getHex();
        assert.equal(byFace[face].get(index).color.getHex(), expectedHex, `After ${move}: ${face}[${index}]`);
      });
    }
  }

  // Four quarter turns of any outer face restore exact state
  const freshModel = new CubeModel(4);
  const freshState = new CubeState(null, 4);
  const freshScene = createSceneStub();
  const freshEngine = new RotationEngine(freshModel, freshScene);

  for (let i = 0; i < 4; i++) {
    freshState.applyMove('R');
    runRotationSync(freshEngine, freshScene, 'R');
  }
  assert.equal(freshState.serialize(), initialSerialized);
  const { byFace: restoredStickers } = collectStickers(freshModel);
  for (const [face, codes] of Object.entries(freshState.faces)) {
    codes.forEach((code, index) => {
      assert.equal(restoredStickers[face].get(index).color.getHex(), freshModel.stickerMaterials[code].color.getHex());
    });
  }

  model.dispose();
  freshModel.dispose();
});
