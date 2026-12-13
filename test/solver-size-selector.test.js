import assert from 'node:assert/strict';
import test from 'node:test';
import CubeState from '../src/cube/CubeState.js';
import SolverPage from '../src/pages/SolverPage.js';

test('canceling a size switch preserves the cube and restores the selected radio', t => {
  const page = new SolverPage();
  const state = new CubeState();
  state.applyMove('R');
  let disposed = false;
  let focused = false;
  page.cubeController = {
    isBusy: () => false,
    getState: () => state,
    dispose() { disposed = true; }
  };
  page.sizeInputs = [{ value: '3', checked: false, focus() { focused = true; } }];
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { confirm: () => false }
  });
  t.after(() => {
    if (previousWindow) Object.defineProperty(globalThis, 'window', previousWindow);
    else delete globalThis.window;
  });

  page._switchSize(4);

  assert.equal(page.size, 3);
  assert.equal(page.cubeController.getState(), state);
  assert.equal(disposed, false);
  assert.ok(page.sizeInputs[0].checked);
  assert.ok(focused);
});
