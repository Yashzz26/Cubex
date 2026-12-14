import CubeController from '../cube/CubeController.js';
import solutionManager from '../solver/SolutionManager.js';
import CubeState, { SUPPORTED_CUBE_SIZES } from '../cube/CubeState.js';
import MoveTranslator from '../solver/MoveTranslator.js';
import { getInverseMove } from '../utils/math.js';
import ManualNetState from '../manual/ManualNetState.js';
import storageManager from '../storage/StorageManager.js';
import ScrambleGenerator from '../practice/ScrambleGenerator.js';
import { COLORS, COLOR_HEX } from '../utils/constants.js';

const DEFAULT_CUBE_SIZE = 3;
const FACE_LABELS = { U: 'Up', L: 'Left', F: 'Front', R: 'Right', B: 'Back', D: 'Down' };
const FACE_TURN_DEFS = [
  { face: 'U', label: 'Up', color: COLOR_HEX.white },
  { face: 'R', label: 'Right', color: COLOR_HEX.red },
  { face: 'F', label: 'Front', color: COLOR_HEX.green },
  { face: 'D', label: 'Down', color: COLOR_HEX.yellow },
  { face: 'L', label: 'Left', color: COLOR_HEX.orange },
  { face: 'B', label: 'Back', color: COLOR_HEX.blue }
];
const EMPTY_MOVE_LIST = 'Scramble the cube to see the moves';

class SolverPage {
  constructor() {
    this.name = 'SolverPage';
    this.cubeController = null;
    this.size = DEFAULT_CUBE_SIZE;
    
    // Playback state variables
    this.solution = null;
    this.currentIndex = 0;
    this.isPlaying = false;
    this.eduMode = true;
  }

  render() {
    const sizes = SUPPORTED_CUBE_SIZES.map(size => `
      <label class="solver-size">
        <input type="radio" name="cube-size" value="${size}" ${size === DEFAULT_CUBE_SIZE ? 'checked' : ''}>
        <span class="solver-size-label">
          ${size}×${size}<span class="solver-size-check" aria-hidden="true">✓</span>
        </span>
      </label>
    `).join('');

    const faceTurns = FACE_TURN_DEFS.map(({ face, label, color }) => `
      <div class="solver-turn-pair" role="group" aria-label="${label} face turns">
        <button type="button" class="solver-turn-btn" data-move="${face}" aria-label="Turn ${label} face clockwise (${face})">
          <span class="solver-turn-dot" style="--face-color: ${color}" aria-hidden="true"></span>
          <span>${face}</span>
        </button>
        <button type="button" class="solver-turn-btn" data-move="${face}'" aria-label="Turn ${label} face counterclockwise (${face}')">
          <span class="solver-turn-dot" style="--face-color: ${color}" aria-hidden="true"></span>
          <span>${face}'</span>
        </button>
      </div>
    `).join('');

    return `
      <div class="solver-workspace">
        <header class="solver-setup">
          <h2>Visual Solver</h2>
          <fieldset class="solver-size-fieldset">
            <legend>Cube size</legend>
            <div class="solver-size-options">${sizes}</div>
          </fieldset>
        </header>

        <div id="solver-cube-canvas" class="solver-cube-area" role="region" aria-label="3×3 cube"></div>

        <section class="solver-controls" aria-label="Cube controls">
          <div class="solver-status">
            <p id="cube-status-text" role="status">Solved</p>
            <button id="test-scramble-btn" type="button">Scramble</button>
            <button id="reset-cube-btn" type="button" hidden disabled>Reset</button>
          </div>
          <div id="solver-face-turns" class="solver-face-turns" hidden>
            <h3>Face turns</h3>
            <div class="solver-turn-grid">${faceTurns}</div>
          </div>
          <div id="solver-playback">
            <div class="solver-playback-options">
              <label for="speed-select">Speed</label>
              <select id="speed-select">
                <option value="0.5">0.5×</option>
                <option value="1.0" selected>1×</option>
                <option value="1.5">1.5×</option>
                <option value="2.0">2×</option>
              </select>
              <label class="solver-edu-toggle"><input type="checkbox" id="edu-toggle" checked> Show instructions</label>
            </div>
            <div class="solver-playback-buttons">
              <button id="restart-btn" type="button" aria-label="Restart" title="Restart" disabled><i class="bx bx-reset" aria-hidden="true"></i></button>
              <button id="prev-btn" type="button" aria-label="Previous move" title="Previous move" disabled><i class="bx bx-chevron-left" aria-hidden="true"></i></button>
              <button id="play-pause-btn" type="button" aria-label="Play" title="Play" disabled><i class="bx bx-play" aria-hidden="true"></i></button>
              <button id="next-btn" type="button" aria-label="Next move" title="Next move" disabled><i class="bx bx-chevron-right" aria-hidden="true"></i></button>
            </div>
          </div>
        </section>

        <section class="solver-moves" aria-label="Move sequence">
          <div class="solver-moves-header">
            <h3>Moves</h3>
            <span id="move-count-indicator">0 moves</span>
          </div>
          <div id="move-sequence-container" class="solver-move-list">Scramble the cube to see the moves</div>
          <div id="instruction-panel" class="solver-instructions" hidden>
            <h3>Instruction</h3>
            <p id="instruction-text"></p>
          </div>
        </section>
      </div>
    `;
  }

  mount() {
    this.cubeCanvas = document.getElementById('solver-cube-canvas');
    this.sizeInputs = [...document.querySelectorAll('input[name="cube-size"]')];
    this.sizeInputs.forEach(input => {
      input.addEventListener('change', () => this._switchSize(Number(input.value)));
    });

    // Bind DOM controls
    this.scrambleBtn = document.getElementById('test-scramble-btn');
    this.resetCubeBtn = document.getElementById('reset-cube-btn');
    this.faceTurnsPanel = document.getElementById('solver-face-turns');
    this.playPauseBtn = document.getElementById('play-pause-btn');
    this.prevBtn = document.getElementById('prev-btn');
    this.nextBtn = document.getElementById('next-btn');
    this.restartBtn = document.getElementById('restart-btn');
    this.speedSelect = document.getElementById('speed-select');
    this.eduToggle = document.getElementById('edu-toggle');

    // Event Bindings
    if (this.scrambleBtn) {
      this.scrambleBtn.addEventListener('click', () => this._applyTestScramble());
    }

    if (this.resetCubeBtn) {
      this.resetCubeBtn.addEventListener('click', () => this._resetFreeCube());
    }

    if (this.faceTurnsPanel) {
      this.faceTurnsPanel.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-move]');
        if (button) this._applyFaceTurn(button.dataset.move);
      });
    }

    if (this.playPauseBtn) {
      this.playPauseBtn.addEventListener('click', () => this._togglePlayPause());
    }

    if (this.prevBtn) {
      this.prevBtn.addEventListener('click', () => this._stepBackward());
    }

    if (this.nextBtn) {
      this.nextBtn.addEventListener('click', () => this._stepForward());
    }

    if (this.restartBtn) {
      this.restartBtn.addEventListener('click', () => this._restart());
    }

    if (this.speedSelect) {
      this.speedSelect.addEventListener('change', (e) => {
        this.cubeController?.setSpeed(Number(e.target.value));
      });
    }

    if (this.eduToggle) {
      this.eduToggle.addEventListener('change', (e) => {
        this.eduMode = e.target.checked;
        this._updateUI();
      });
    }

    this._renderSize();

    console.log('SolverPage mounted');

    // Check if ManualPage handed off a pending cube state to solve
    this._checkPendingState();
  }

  _switchSize(size) {
    if (size === this.size || !SUPPORTED_CUBE_SIZES.includes(size)) return;

    const controller = this.cubeController;
    const hasWork = controller && (controller.isBusy() || !controller.getState().isSolved() || this.currentIndex > 0);
    if (hasWork && !window.confirm('Switch size and reset the current cube and playback position?')) {
      const current = this.sizeInputs.find(input => Number(input.value) === this.size);
      current.checked = true;
      current.focus();
      return;
    }

    controller?.dispose();
    this.cubeController = null;
    this.size = size;
    this.solution = null;
    this.currentIndex = 0;
    this.isPlaying = false;
    this._renderSize();
  }

  _renderSize() {
    const isSolverSize = this.size === DEFAULT_CUBE_SIZE;
    const is2x2 = this.size === 2;
    const is3DRenderedSize = is2x2 || isSolverSize;
    this.cubeCanvas.replaceChildren();
    this.cubeCanvas.setAttribute('aria-label', `${this.size}×${this.size} cube`);
    this.scrambleBtn.hidden = !isSolverSize;
    this.scrambleBtn.disabled = !isSolverSize;
    if (this.resetCubeBtn) this.resetCubeBtn.hidden = !is2x2;
    if (this.faceTurnsPanel) this.faceTurnsPanel.hidden = !is2x2;
    document.getElementById('solver-playback').hidden = !isSolverSize;
    const moves = document.querySelector('.solver-moves');
    moves.hidden = !isSolverSize;
    document.getElementById('move-count-indicator').textContent = '0 moves';
    document.getElementById('move-sequence-container').textContent = EMPTY_MOVE_LIST;

    if (is3DRenderedSize) {
      this.cubeController = new CubeController(this.cubeCanvas, {
        size: this.size,
        autoRotate: false,
        enableZoom: true,
        enablePan: false,
        cameraPos: [4.2, 4.2, 6.2]
      });
      this.cubeController.setSpeed(Number(this.speedSelect.value));
    } else {
      this._renderStickerPreview(new CubeState(null, this.size));
    }
    this._updateUI();
  }

  _renderStickerPreview(state) {
    const faces = Object.entries(FACE_LABELS).map(([face, label]) => `
      <div class="solver-preview-face" data-face="${face}" aria-label="${label} face">
        ${state.faces[face].map(color =>
          `<span class="solver-preview-sticker" style="--sticker-color: ${COLOR_HEX[COLORS[color]]}" aria-hidden="true"></span>`
        ).join('')}
      </div>
    `).join('');

    this.cubeCanvas.innerHTML = `
      <figure class="solver-preview">
        <div class="solver-cube-net" style="--face-size: ${state.size}" role="img" aria-label="Solved ${state.size}×${state.size} sticker layout">${faces}</div>
        <figcaption>3D playback is available for 3×3</figcaption>
      </figure>
    `;
  }

  _applyFaceTurn(move) {
    const controller = this.cubeController;
    if (!controller || this.size !== 2 || !move) return;

    controller.applyMoves(move, () => {
      if (this.cubeController !== controller) return;
      this._updateUI();
    });
    this._updateUI();
  }

  _resetFreeCube() {
    const controller = this.cubeController;
    if (!controller || controller.isBusy() || this.size !== 2) return;

    controller.loadState(new CubeState(null, 2));
    this._updateUI();
  }

  _setStatus(status) {
    const element = document.getElementById('cube-status-text');
    if (element) element.textContent = status;
  }

  /**
   * If ManualPage saved a pending state to localStorage, load and solve it.
   * @private
   */
  async _checkPendingState() {
    const controller = this.cubeController;
    if (!controller) return;
    const pending = storageManager.getItem('pending_state');
    if (pending) {
      storageManager.removeItem('pending_state');
      try {
        const netState = new ManualNetState();
        netState.fromJSON(pending);
        const cubeState = netState.toCubeState();
        controller.loadState(cubeState);
        const sol = await solutionManager.generateSolution(cubeState);
        if (this.cubeController !== controller) return;
        this._loadSolution(sol);
      } catch (err) {
        console.error('Failed to load pending manual state into solver:', err);
      }
    }

    if (this.cubeController !== controller) return;

    // Check for a solution replayed from History page
    const replay = storageManager.getItem('replay_solution');
    if (replay) {
      storageManager.removeItem('replay_solution');
      try {
        // Load the initial visual state from saved face colors
        if (replay.initialState) {
          this.cubeController.loadState(CubeState.fromSavedFaces(replay.initialState));
        }
        // Load solution directly (already solved, no re-solving needed)
        this._loadSolution(replay);
      } catch (err) {
        console.error('Failed to replay solution from history:', err);
      }
    }
  }

  /**
   * Scrambles the cube with a test move and triggers solution generation.
   * @private
   */
  _applyTestScramble() {
    const controller = this.cubeController;
    if (!controller || controller.isBusy()) return;

    this.solution = null;
    this.currentIndex = 0;
    this._pause();
    document.getElementById('move-count-indicator').textContent = '0 moves';
    document.getElementById('move-sequence-container').textContent = EMPTY_MOVE_LIST;
    controller.loadState();

    this.scrambleBtn.disabled = true;
    this._setStatus('Scrambling…');
    controller.applyMoves(ScrambleGenerator.generate(6), async () => {
      if (this.cubeController !== controller) return;

      try {
        this._setStatus('Calculating solution…');
        const solution = await solutionManager.generateSolution(controller.getState());
        if (this.cubeController !== controller) return;

        this._loadSolution(solution);
        this._play();
      } catch (error) {
        console.error('Failed to generate solution:', error);
        if (this.cubeController === controller) this._setStatus('Solution failed');
      } finally {
        if (this.cubeController === controller) this.scrambleBtn.disabled = false;
      }
    });
  }

  /**
   * Load generated solution object into the playback player.
   * @private
   */
  _loadSolution(sol) {
    this.solution = sol;
    this.currentIndex = 0;
    this.isPlaying = false;

    const moveList = document.getElementById('move-sequence-container');
    document.getElementById('move-count-indicator').textContent = `${sol.moveCount} moves`;
    if (sol.moves.length === 0) {
      moveList.textContent = 'The cube is already solved';
    } else {
      moveList.innerHTML = sol.moves
        .map((move, index) => `<span class="move-token" id="move-token-${index}">${move}</span>`)
        .join('');
    }

    this._updateUI();
  }

  /**
   * Toggle between playing auto-slides and pausing.
   * @private
   */
  _togglePlayPause() {
    if (this.isPlaying) {
      this._pause();
    } else {
      this._play();
    }
  }

  _play() {
    if (!this.solution || this.currentIndex >= this.solution.moves.length) return;
    this.isPlaying = true;
    this._updateUI();
    this._playNext();
  }

  _pause() {
    this.isPlaying = false;
    this._updateUI();
  }

  /**
   * Drives the one-by-one auto-rotation loop.
   * @private
   */
  _playNext() {
    if (!this.isPlaying || !this.solution || this.currentIndex >= this.solution.moves.length) {
      // Bug 1: Guard against null solution before accessing .moves.length
      if (this.solution && this.currentIndex >= this.solution.moves.length) {
        this.isPlaying = false;
        this._updateUI();
      }
      return;
    }

    // Guard: controller may have been disposed during async callbacks
    if (!this.cubeController) return;
    if (this.cubeController.isBusy()) return;

    this._applyPlaybackMove(this.solution.moves[this.currentIndex], 1);
  }

  /**
   * Step forward a single move.
   * @private
   */
  _stepForward() {
    if (!this.solution || this.currentIndex >= this.solution.moves.length || !this.cubeController || this.cubeController.isBusy()) return;
    this._pause();

    this._applyPlaybackMove(this.solution.moves[this.currentIndex], 1);
  }

  /**
   * Step backward a single move using inverse notation.
   * @private
   */
  _stepBackward() {
    if (!this.solution || this.currentIndex <= 0 || !this.cubeController || this.cubeController.isBusy()) return;
    this._pause();

    const move = this.solution.moves[this.currentIndex - 1];
    this._applyPlaybackMove(getInverseMove(move), -1);
  }

  _applyPlaybackMove(move, indexChange) {
    const controller = this.cubeController;
    controller.applyMoves(move, () => {
      if (this.cubeController !== controller) return;
      this.currentIndex += indexChange;
      this._updateUI();
      this._playNext();
    });
  }

  /**
   * Reset player to initial scrambled position.
   * @private
   */
  _restart() {
    if (!this.solution || this.cubeController.isBusy()) return;
    this._pause();

    this.currentIndex = 0;

    // Load initial scrambled state
    this.cubeController.loadState(CubeState.fromSavedFaces(this.solution.initialState));

    this._updateUI();
  }

  /**
   * Synchronize DOM display elements with active state parameters.
   * @private
   */
  _updateUI() {
    const moveCount = this.solution?.moves.length ?? 0;
    const atEnd = this.currentIndex === moveCount;
    if (this.playPauseBtn) {
      const action = this.isPlaying ? 'Pause' : 'Play';
      this.playPauseBtn.innerHTML = `<i class="bx bx-${action.toLowerCase()}" aria-hidden="true"></i>`;
      this.playPauseBtn.setAttribute('aria-label', action);
      this.playPauseBtn.title = action;
      this.playPauseBtn.disabled = atEnd;
    }
    if (this.prevBtn) this.prevBtn.disabled = this.currentIndex === 0;
    if (this.nextBtn) this.nextBtn.disabled = atEnd;
    if (this.restartBtn) this.restartBtn.disabled = moveCount === 0;

    const is2x2Busy = this.size === 2 && (this.cubeController?.isBusy() ?? false);
    const is2x2Solved = this.size === 2 && (this.cubeController?.getState().isSolved() ?? true);
    if (this.resetCubeBtn) {
      this.resetCubeBtn.disabled = this.size !== 2 || is2x2Busy || is2x2Solved;
    }

    const statusText = this.size === 2
      ? is2x2Busy
        ? 'Turning…'
        : is2x2Solved
          ? 'Solved'
          : 'Modified'
      : this.size !== DEFAULT_CUBE_SIZE
        ? 'Solved preview'
        : atEnd
          ? 'Solved'
          : 'Solution ready';
    this._setStatus(statusText);

    this.solution?.moves.forEach((_, index) => {
      const token = document.getElementById(`move-token-${index}`);
      token?.classList.toggle('is-current', index === this.currentIndex);
      token?.classList.toggle('is-complete', index < this.currentIndex);
      if (index === this.currentIndex) token?.setAttribute('aria-current', 'step');
      else token?.removeAttribute('aria-current');
    });

    const instructions = document.getElementById('instruction-panel');
    const instruction = document.getElementById('instruction-text');
    if (instructions && instruction) {
      instructions.hidden = !this.solution || !this.eduMode;
      if (!instructions.hidden) {
        const move = this.solution.moves[this.currentIndex];
        instruction.textContent = atEnd
          ? 'Cube solved'
          : `${move} · ${MoveTranslator.translate(move)}`;
      }
    }
  }

  destroy() {
    if (this.cubeController) {
      this.cubeController.dispose();
      this.cubeController = null;
      console.log('SolverPage resources cleaned up');
    }

    // Null remaining state so stale closures referencing 'this' are safe
    this.solution    = null;
    this.isPlaying   = false;
  }
}

export default SolverPage;
