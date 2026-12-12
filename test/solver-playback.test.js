import assert from 'node:assert/strict';
import test from 'node:test';
import CubeState from '../src/cube/CubeState.js';
import SolverPage from '../src/pages/SolverPage.js';

function playbackAt(index) {
  const page = new SolverPage();
  const moves = ["U'", "R'", "F'"];
  const initialState = new CubeState();
  initialState.applyMoves('F R U');
  const displayedState = initialState.clone();
  displayedState.applyMoves(moves.slice(0, index));
  page.solution = { moves };
  page.currentIndex = index;
  page._updateUI = () => {};

  let pendingMove;
  page.cubeController = {
    animationQueue: {},
    isBusy: () => pendingMove !== undefined,
    applyMoves: move => { pendingMove = move; },
    syncVisuals() {}
  };

  return {
    page,
    displayedState,
    initialState,
    finishMove(expectedMove) {
      assert.equal(pendingMove, expectedMove);
      displayedState.applyMove(pendingMove);
      pendingMove = undefined;
      page.cubeController.animationQueue.onQueueComplete();
    }
  };
}

test('play resumes after an in-flight forward step', () => {
  const { page, displayedState, finishMove } = playbackAt(0);
  page._stepForward();
  page._play();

  finishMove("U'");
  assert.equal(page.currentIndex, 1);
  finishMove("R'");
  finishMove("F'");
  assert.equal(page.currentIndex, 3);
  assert.equal(page.isPlaying, false);
  assert.ok(displayedState.isSolved());
});

test('a backward step updates the index at completion and can resume play', () => {
  const { page, displayedState, initialState, finishMove } = playbackAt(1);
  page._stepBackward();
  assert.equal(page.currentIndex, 1);
  page._play();

  finishMove('U');
  assert.equal(page.currentIndex, 0);
  assert.equal(displayedState.serialize(), initialState.serialize());
  finishMove("U'");
  assert.equal(page.currentIndex, 1);
});
