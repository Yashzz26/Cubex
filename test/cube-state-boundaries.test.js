import assert from 'node:assert/strict';
import test from 'node:test';
import CubeState from '../src/cube/CubeState.js';
import CubeStateConverter from '../src/solver/CubeStateConverter.js';
import solver from '../src/solver/Solver.js';
import solutionManager from '../src/solver/SolutionManager.js';
import solveHistory from '../src/storage/SolveHistory.js';

test('restores both legacy face symbols and current sticker colors from saved solutions', () => {
  const scrambled = new CubeState();
  scrambled.applyMoves("F2 U' R D L2 B");
  const legacy = new CubeState();
  legacy.deserialize(CubeStateConverter.toFaceletString(scrambled));

  assert.equal(CubeState.fromSavedFaces(legacy.faces).serialize(), scrambled.serialize());
  assert.equal(CubeState.fromSavedFaces(scrambled.faces).serialize(), scrambled.serialize());
  assert.equal(legacy.faces.U[4], 'U');
});

test('the solver saves the original sticker colors and its moves solve that snapshot', async t => {
  const storage = new Map();
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value)
    }
  });
  t.after(() => {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else delete globalThis.localStorage;
  });

  const cube = new CubeState();
  cube.applyMoves("F2 U' R D L2 B");
  const startingState = cube.serialize();
  const solutionPromise = solutionManager.generateSolution(cube);
  cube.applyMove('U');
  const solution = await solutionPromise;

  const recorded = CubeState.fromSavedFaces(solveHistory.getById(solution.id).initialState);
  assert.equal(recorded.serialize(), startingState);
  assert.ok(solution.moves.length > 0);
  recorded.applyMoves(solution.moves);
  assert.equal(recorded.serialize(), new CubeState().serialize());

  t.mock.method(solver, 'solve', () => 'U');
  t.mock.method(console, 'error', () => {});
  await assert.rejects(solutionManager.generateSolution(cube), /moves do not solve/);
  assert.equal(solveHistory.count(), 1);
});
