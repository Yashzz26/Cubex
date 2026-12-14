import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import CubeModel from '../src/cube/CubeModel.js';
import CubeState from '../src/cube/CubeState.js';
import { COLOR_HEX, COLORS } from '../src/utils/constants.js';

function collectStickersByFace(model) {
  const byFace = { U: new Map(), R: new Map(), F: new Map(), D: new Map(), L: new Map(), B: new Map() };
  const stickerPos = new THREE.Vector3();
  model.getGroup().updateMatrixWorld(true);

  for (const cubie of model.cubies) {
    for (const child of cubie.children) {
      if (!child.userData.isSticker) continue;
      child.getWorldPosition(stickerPos);
      model.getGroup().worldToLocal(stickerPos);
      const { face, index } = model._getFaceAndIndexFromWorldPos(stickerPos);
      byFace[face].set(index, child.material);
    }
  }
  return byFace;
}

test('2×2 model generates 8 cubies and 4 stickers per face with correct solved colors', () => {
  const model = new CubeModel(2);
  assert.equal(model.cubies.length, 8);

  const byFace = collectStickersByFace(model);
  const expected = { U: 'W', D: 'Y', L: 'O', R: 'R', F: 'G', B: 'B' };

  for (const [face, colorCode] of Object.entries(expected)) {
    assert.equal(byFace[face].size, 4, `${face} should have 4 unique sticker positions`);
    const expectedColor = new THREE.Color(COLOR_HEX[COLORS[colorCode]]).getHex();
    for (let index = 0; index < 4; index++) {
      const material = byFace[face].get(index);
      assert.ok(material, `Missing sticker ${face}[${index}]`);
      assert.equal(material.color.getHex(), expectedColor, `${face}[${index}] color mismatch`);
    }
  }
  model.dispose();
});

test('2×2 model syncs sticker materials accurately from a scrambled CubeState', () => {
  const model = new CubeModel(2);
  const state = new CubeState(null, 2);
  state.applyMoves("R U F' L2 D B'");

  model.syncFromLogicalState(state);
  const byFace = collectStickersByFace(model);

  for (const [face, stickers] of Object.entries(state.faces)) {
    stickers.forEach((colorCode, index) => {
      const expectedHex = new THREE.Color(COLOR_HEX[COLORS[colorCode]]).getHex();
      assert.equal(byFace[face].get(index).color.getHex(), expectedHex, `${face}[${index}]`);
    });
  }
  model.dispose();
});

test('3×3 model keeps 26 cubies and 9 stickers per face with original dimensions', () => {
  const model = new CubeModel(3);
  assert.equal(model.cubies.length, 26);
  assert.equal(model.spacing, 1.01);
  assert.equal(model.cubieSize, 0.98);

  const byFace = collectStickersByFace(model);
  for (const face of Object.keys(byFace)) {
    assert.equal(byFace[face].size, 9);
  }
  model.dispose();
});
