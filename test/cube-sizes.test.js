import assert from 'node:assert/strict';
import test from 'node:test';
import Cube from 'cubejs';
import CubeState, { SUPPORTED_CUBE_SIZES } from '../src/cube/CubeState.js';
import CubeStateConverter from '../src/solver/CubeStateConverter.js';

const moves = "F2 U' R D L2 B R2 D' F U";
const inverse = "U' F' D R2 B' L2 D' R' U F2";

for (const size of SUPPORTED_CUBE_SIZES) {
  test(`${size}×${size} stickers round-trip and outer turns preserve every position`, () => {
    const cube = new CubeState(null, size);
    const faceArea = size * size;
    let sticker = 0;
    for (const face of Object.values(cube.faces)) {
      assert.equal(face.length, faceArea);
      for (let index = 0; index < face.length; index++) {
        face[index] = String.fromCharCode(0x100 + sticker++);
      }
    }

    const initial = cube.serialize();
    assert.equal(initial.length, 6 * faceArea);
    cube.applyMoves(moves);
    assert.notEqual(cube.serialize(), initial);
    assert.deepEqual([...cube.serialize()].sort(), [...initial].sort());

    const restored = new CubeState(null, size);
    restored.deserialize(cube.serialize());
    assert.deepEqual(restored.faces, cube.faces);
    assert.equal(cube.clone().size, size);
    restored.applyMoves(inverse);
    assert.equal(restored.serialize(), initial);

    for (const face of Object.keys(cube.faces)) {
      restored.applyMoves(Array(4).fill(face));
      assert.equal(restored.serialize(), initial);
    }
  });
}

test('3×3 face-turn orientation matches cubejs after every move', () => {
  const reference = new Cube();
  const cube = new CubeState();
  for (const move of moves.split(' ')) {
    reference.move(move);
    cube.applyMove(move);
    assert.equal(CubeStateConverter.toFaceletString(cube), reference.asString(), move);
  }
});
