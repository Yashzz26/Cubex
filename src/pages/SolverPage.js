import CubeController from '../cube/CubeController.js';
import solutionManager from '../solver/SolutionManager.js';
import CubeState, { SUPPORTED_CUBE_SIZES } from '../cube/CubeState.js';
import { getSupportedTurnModes, parseMove } from '../cube/MoveNotation.js';
import MoveTranslator from '../solver/MoveTranslator.js';
import { getInverseMove } from '../utils/math.js';
import ManualNetState from '../manual/ManualNetState.js';
import storageManager from '../storage/StorageManager.js';
import ScrambleGenerator from '../practice/ScrambleGenerator.js';
import { COLOR_HEX } from '../utils/constants.js';

const DEFAULT_CUBE_SIZE = 3;
const INTERACTIVE_TURN_SIZES = new Set([2, 4, 5]);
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
const PLAYBACK_ICONS = {
  restart: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
  prev: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
  play: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
  pause: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>',
  next: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>'
};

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
    this.turnLayerMode = 'outer';
    this.lastMove = '';
    this.activeScramble = null;
    this._copyFeedbackTimer = null;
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
            <div class="solver-status-meta">
              <p id="cube-status-text" role="status">Solved</p>
              <span id="cube-last-move" class="solver-last-move" hidden></span>
            </div>
            <button id="test-scramble-btn" type="button">Scramble</button>
            <button id="reset-cube-btn" type="button" hidden disabled>Reset</button>
          </div>
          <div id="solver-scramble-panel" class="solver-scramble-panel">
            <div class="solver-scramble-header">
              <h3>Scramble</h3>
              <span class="solver-scramble-note">Non-official random-move</span>
            </div>
            <p id="solver-scramble-text" class="solver-scramble-text" aria-label="Generated scramble"></p>
            <div class="solver-scramble-actions">
              <button id="regenerate-scramble-btn" type="button">Regenerate</button>
              <button id="copy-scramble-btn" type="button">Copy</button>
              <button id="apply-scramble-btn" type="button">Apply</button>
            </div>
            <p id="solver-scramble-feedback" class="solver-scramble-feedback" role="status" aria-live="polite" hidden></p>
          </div>
          <div id="solver-face-turns" class="solver-face-turns" hidden>
            <fieldset id="solver-layer-fieldset" class="solver-layer-fieldset" hidden>
              <legend>Turn layer</legend>
              <div id="solver-layer-options" class="solver-layer-options"></div>
            </fieldset>
            <h3>Face turns</h3>
            <div id="solver-turn-grid" class="solver-turn-grid"></div>
            <p id="solver-shortcut-hint" class="solver-shortcut-hint"></p>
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
              <button id="restart-btn" type="button" aria-label="Restart" title="Restart" disabled>${PLAYBACK_ICONS.restart}</button>
              <button id="prev-btn" type="button" aria-label="Previous move" title="Previous move" disabled>${PLAYBACK_ICONS.prev}</button>
              <button id="play-pause-btn" type="button" aria-label="Play" title="Play" disabled>${PLAYBACK_ICONS.play}</button>
              <button id="next-btn" type="button" aria-label="Next move" title="Next move" disabled>${PLAYBACK_ICONS.next}</button>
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
    this._abortController?.abort();
    this._abortController = new AbortController();
    const { signal } = this._abortController;

    this.cubeCanvas = document.getElementById('solver-cube-canvas');
    this.sizeInputs = [...document.querySelectorAll('input[name="cube-size"]')];
    this.sizeInputs.forEach(input => {
      input.addEventListener('change', () => this._switchSize(Number(input.value)), { signal });
    });

    // Bind DOM controls
    this.scrambleBtn = document.getElementById('test-scramble-btn');
    this.resetCubeBtn = document.getElementById('reset-cube-btn');
    this.scramblePanel = document.getElementById('solver-scramble-panel');
    this.scrambleTextEl = document.getElementById('solver-scramble-text');
    this.regenerateScrambleBtn = document.getElementById('regenerate-scramble-btn');
    this.copyScrambleBtn = document.getElementById('copy-scramble-btn');
    this.applyScrambleBtn = document.getElementById('apply-scramble-btn');
    this.scrambleFeedbackEl = document.getElementById('solver-scramble-feedback');
    this.faceTurnsPanel = document.getElementById('solver-face-turns');
    this.layerFieldset = document.getElementById('solver-layer-fieldset');
    this.layerOptions = document.getElementById('solver-layer-options');
    this.turnGrid = document.getElementById('solver-turn-grid');
    this.shortcutHint = document.getElementById('solver-shortcut-hint');
    this.lastMoveBadge = document.getElementById('cube-last-move');
    this.playPauseBtn = document.getElementById('play-pause-btn');
    this.prevBtn = document.getElementById('prev-btn');
    this.nextBtn = document.getElementById('next-btn');
    this.restartBtn = document.getElementById('restart-btn');
    this.speedSelect = document.getElementById('speed-select');
    this.eduToggle = document.getElementById('edu-toggle');

    // Event Bindings
    if (this.scrambleBtn) {
      this.scrambleBtn.addEventListener('click', () => this._applyTestScramble(), { signal });
    }

    if (this.resetCubeBtn) {
      this.resetCubeBtn.addEventListener('click', () => this._resetFreeCube(), { signal });
    }

    if (this.regenerateScrambleBtn) {
      this.regenerateScrambleBtn.addEventListener('click', () => this._regenerateScramble(), { signal });
    }

    if (this.copyScrambleBtn) {
      this.copyScrambleBtn.addEventListener('click', () => this._copyScramble(), { signal });
    }

    if (this.applyScrambleBtn) {
      this.applyScrambleBtn.addEventListener('click', () => this._applyDisplayedScramble(), { signal });
    }

    if (this.layerOptions) {
      this.layerOptions.addEventListener('change', (event) => {
        const input = event.target.closest('input[name="turn-layer-mode"]');
        if (input) this._setTurnLayerMode(input.value);
      }, { signal });
    }

    if (this.faceTurnsPanel) {
      this.faceTurnsPanel.addEventListener('click', (event) => {
        const button = event.target.closest('button[data-move]');
        if (button) this._applyFaceTurn(button.dataset.move);
      }, { signal });
    }

    document.addEventListener('keydown', (event) => this._handleKeyDown(event), { signal });

    if (this.playPauseBtn) {
      this.playPauseBtn.addEventListener('click', () => this._togglePlayPause(), { signal });
    }

    if (this.prevBtn) {
      this.prevBtn.addEventListener('click', () => this._stepBackward(), { signal });
    }

    if (this.nextBtn) {
      this.nextBtn.addEventListener('click', () => this._stepForward(), { signal });
    }

    if (this.restartBtn) {
      this.restartBtn.addEventListener('click', () => this._restart(), { signal });
    }

    if (this.speedSelect) {
      this.speedSelect.addEventListener('change', (e) => {
        this.cubeController?.setSpeed(Number(e.target.value));
      }, { signal });
    }

    if (this.eduToggle) {
      this.eduToggle.addEventListener('change', (e) => {
        this.eduMode = e.target.checked;
        this._updateUI();
      }, { signal });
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
    this.turnLayerMode = 'outer';
    this.lastMove = '';
    this._renderSize();
  }

  _renderSize() {
    const isSolverSize = this.size === DEFAULT_CUBE_SIZE;
    const isInteractiveTurnSize = INTERACTIVE_TURN_SIZES.has(this.size);
    this.cubeCanvas.replaceChildren();
    this.cubeCanvas.setAttribute('aria-label', `${this.size}×${this.size} cube`);
    this.scrambleBtn.hidden = !isSolverSize;
    this.scrambleBtn.disabled = !isSolverSize;
    if (this.resetCubeBtn) this.resetCubeBtn.hidden = !isInteractiveTurnSize;
    if (this.faceTurnsPanel) {
      this.faceTurnsPanel.hidden = !isInteractiveTurnSize;
      if (isInteractiveTurnSize) {
        this._renderTurnControls();
      }
    }
    document.getElementById('solver-playback').hidden = !isSolverSize;
    const moves = document.querySelector('.solver-moves');
    moves.hidden = !isSolverSize;
    document.getElementById('move-count-indicator').textContent = '0 moves';
    document.getElementById('move-sequence-container').textContent = EMPTY_MOVE_LIST;

    this.cubeController = new CubeController(this.cubeCanvas, {
      size: this.size,
      autoRotate: false,
      enableZoom: true,
      enablePan: false
    });
    this.cubeController.setSpeed(Number(this.speedSelect.value));
    this._regenerateScramble();
    this._updateUI();
  }

  _regenerateScramble() {
    this.activeScramble = ScrambleGenerator.createScramble(this.size);
    if (this.scrambleTextEl) {
      this.scrambleTextEl.textContent = this.activeScramble.notation;
      this.scrambleTextEl.dataset.size = String(this.size);
    }
    this._setScrambleFeedback('');
  }

  _setScrambleFeedback(message) {
    if (this._copyFeedbackTimer) {
      clearTimeout(this._copyFeedbackTimer);
      this._copyFeedbackTimer = null;
    }
    if (!this.scrambleFeedbackEl) return;
    this.scrambleFeedbackEl.hidden = !message;
    this.scrambleFeedbackEl.textContent = message;
  }

  async _copyScramble() {
    const text = this.scrambleTextEl?.textContent || this.activeScramble?.notation || '';
    if (!text) return;

    let copied = false;
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {}
    }

    if (!copied && typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        copied = document.execCommand('copy');
      } catch {}
      textarea.remove();
    }

    this._setScrambleFeedback(copied ? 'Copied scramble to clipboard' : 'Clipboard copy unavailable');
    this._copyFeedbackTimer = setTimeout(() => this._setScrambleFeedback(''), 2000);
  }

  _applyDisplayedScramble() {
    const controller = this.cubeController;
    if (!controller || controller.isBusy()) return;

    const validation = ScrambleGenerator.validateScramble(this.activeScramble, this.size);
    if (!validation.valid) {
      this._setScrambleFeedback(validation.error);
      return;
    }

    this.solution = null;
    this.currentIndex = 0;
    this.isPlaying = false;
    this.lastMove = '';
    this._setScrambleFeedback('');

    const isSolverSize = this.size === DEFAULT_CUBE_SIZE;
    if (isSolverSize) {
      const moveCountEl = document.getElementById('move-count-indicator');
      const moveListEl = document.getElementById('move-sequence-container');
      if (moveCountEl) moveCountEl.textContent = '0 moves';
      if (moveListEl) moveListEl.textContent = EMPTY_MOVE_LIST;
    }

    controller.loadState(new CubeState(null, this.size));
    const prefersReducedMotion = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      const targetState = new CubeState(null, this.size);
      targetState.applyMoves(validation.moves);
      controller.loadState(targetState);
      this._updateUI();
      return;
    }

    const baseSpeed = Number(this.speedSelect?.value || 1);
    controller.setSpeed?.(Math.max(baseSpeed, 5));
    this._updateUI();

    controller.applyMoves(validation.moves, () => {
      if (this.cubeController !== controller) return;
      controller.setSpeed?.(baseSpeed);
      this._updateUI();
    });
    this._updateUI();
  }

  _setTurnLayerMode(modeId) {
    const modes = getSupportedTurnModes(this.size);
    const target = modes.find(mode => mode.id === modeId);
    if (!target) return;
    this.turnLayerMode = target.id;
    this._renderTurnControls();
  }

  _renderTurnControls() {
    if (!this.turnGrid) return;

    const modes = getSupportedTurnModes(this.size);
    const activeMode = modes.find(mode => mode.id === this.turnLayerMode) ?? modes[0];
    this.turnLayerMode = activeMode.id;

    if (this.layerFieldset && this.layerOptions) {
      const showLayerModes = modes.length > 1;
      this.layerFieldset.hidden = !showLayerModes;
      this.layerOptions.innerHTML = showLayerModes
        ? modes.map(mode => `
            <label class="solver-layer-option">
              <input type="radio" name="turn-layer-mode" value="${mode.id}" ${mode.id === activeMode.id ? 'checked' : ''}>
              <span class="solver-layer-label">${mode.label}</span>
            </label>
          `).join('')
        : '';
    }

    this.turnGrid.innerHTML = FACE_TURN_DEFS.map(({ face, label, color }) => {
      const cwMove = activeMode.buildMove(face, false);
      const ccwMove = activeMode.buildMove(face, true);
      return `
        <div class="solver-turn-pair" role="group" aria-label="${label} ${activeMode.label} turns">
          <button type="button" class="solver-turn-btn" data-move="${cwMove}" aria-label="${MoveTranslator.translate(cwMove, this.size)} (${cwMove})">
            <span class="solver-turn-dot" style="--face-color: ${color}" aria-hidden="true"></span>
            <span>${cwMove}</span>
          </button>
          <button type="button" class="solver-turn-btn" data-move="${ccwMove}" aria-label="${MoveTranslator.translate(ccwMove, this.size)} (${ccwMove})">
            <span class="solver-turn-dot" style="--face-color: ${color}" aria-hidden="true"></span>
            <span>${ccwMove}</span>
          </button>
        </div>
      `;
    }).join('');

    if (this.shortcutHint) {
      const layerKeys = modes.length > 1
        ? ` · <span class="solver-shortcut-group"><kbd>1</kbd>–<kbd>${modes.length}</kbd> layer</span> · <span class="solver-shortcut-group"><kbd>W</kbd> wide</span>`
        : '';
      this.shortcutHint.innerHTML = `<span class="solver-shortcut-group">Keys: <kbd>U</kbd> <kbd>R</kbd> <kbd>F</kbd> <kbd>D</kbd> <kbd>L</kbd> <kbd>B</kbd></span> · <span class="solver-shortcut-group"><kbd>Shift</kbd> prime</span>${layerKeys}`;
    }
  }

  _handleKeyDown(event) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;

    const target = event.target;
    if (target?.closest?.('select, textarea, [contenteditable]')) return;
    if (target?.tagName === 'INPUT' && target.type !== 'radio') return;

    if (INTERACTIVE_TURN_SIZES.has(this.size)) {
      const modes = getSupportedTurnModes(this.size);
      const digit = Number(event.key);
      if (modes.length > 1 && digit >= 1 && digit <= modes.length) {
        event.preventDefault();
        this._setTurnLayerMode(modes[digit - 1].id);
        return;
      }

      const keyLower = event.key.toLowerCase();
      if (modes.length > 1 && keyLower === 'w') {
        event.preventDefault();
        this._setTurnLayerMode(this.turnLayerMode === 'wide' ? 'outer' : 'wide');
        return;
      }

      const face = event.key.toUpperCase();
      if (FACE_LABELS[face]) {
        event.preventDefault();
        const activeMode = modes.find(mode => mode.id === this.turnLayerMode) ?? modes[0];
        this._applyFaceTurn(activeMode.buildMove(face, event.shiftKey));
      }
      return;
    }

    if (this.size === DEFAULT_CUBE_SIZE && this.solution) {
      if (target?.closest?.('button, input, a')) return;
      if (event.key === ' ') {
        event.preventDefault();
        this._togglePlayPause();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        this._stepForward();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        this._stepBackward();
      }
    }
  }

  _applyFaceTurn(move) {
    const controller = this.cubeController;
    if (!controller || !INTERACTIVE_TURN_SIZES.has(this.size) || !move) return;

    const canonical = parseMove(move, this.size);
    this.lastMove = canonical.token;

    controller.applyMoves(canonical.token, () => {
      if (this.cubeController !== controller) return;
      this._updateUI();
    });
    this._updateUI();
  }

  _resetFreeCube() {
    const controller = this.cubeController;
    if (!controller || controller.isBusy() || !INTERACTIVE_TURN_SIZES.has(this.size)) return;

    this.lastMove = '';
    controller.loadState(new CubeState(null, this.size));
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
      this.playPauseBtn.innerHTML = this.isPlaying ? PLAYBACK_ICONS.pause : PLAYBACK_ICONS.play;
      this.playPauseBtn.setAttribute('aria-label', action);
      this.playPauseBtn.title = action;
      this.playPauseBtn.disabled = atEnd;
    }
    if (this.prevBtn) this.prevBtn.disabled = this.currentIndex === 0;
    if (this.nextBtn) this.nextBtn.disabled = atEnd;
    if (this.restartBtn) this.restartBtn.disabled = moveCount === 0;

    const isInteractiveSize = INTERACTIVE_TURN_SIZES.has(this.size);
    const isInteractiveBusy = isInteractiveSize && (this.cubeController?.isBusy() ?? false);
    const isInteractiveSolved = isInteractiveSize && (this.cubeController?.getState().isSolved() ?? true);
    if (this.resetCubeBtn) {
      this.resetCubeBtn.disabled = !isInteractiveSize || isInteractiveBusy || isInteractiveSolved;
    }
    if (this.applyScrambleBtn) {
      this.applyScrambleBtn.disabled = !this.activeScramble || (this.cubeController?.isBusy() ?? false);
    }

    const statusText = isInteractiveSize
      ? isInteractiveBusy
        ? 'Turning…'
        : isInteractiveSolved
          ? 'Solved'
          : 'Modified'
      : atEnd
        ? 'Solved'
        : 'Solution ready';
    this._setStatus(statusText);

    if (this.lastMoveBadge) {
      const showLastMove = isInteractiveSize && Boolean(this.lastMove);
      this.lastMoveBadge.hidden = !showLastMove;
      this.lastMoveBadge.textContent = showLastMove ? `Last: ${this.lastMove}` : '';
    }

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
    this._abortController?.abort();
    this._abortController = null;

    if (this.cubeController) {
      this.cubeController.dispose();
      this.cubeController = null;
      console.log('SolverPage resources cleaned up');
    }

    this.cubeCanvas?.replaceChildren();
    this.cubeCanvas = null;
    this.sizeInputs = [];
    if (this._copyFeedbackTimer) {
      clearTimeout(this._copyFeedbackTimer);
      this._copyFeedbackTimer = null;
    }
    this.activeScramble = null;
    this.scrambleBtn = null;
    this.resetCubeBtn = null;
    this.scramblePanel = null;
    this.scrambleTextEl = null;
    this.regenerateScrambleBtn = null;
    this.copyScrambleBtn = null;
    this.applyScrambleBtn = null;
    this.scrambleFeedbackEl = null;
    this.faceTurnsPanel = null;
    this.layerFieldset = null;
    this.layerOptions = null;
    this.turnGrid = null;
    this.shortcutHint = null;
    this.lastMoveBadge = null;
    this.playPauseBtn = null;
    this.prevBtn = null;
    this.nextBtn = null;
    this.restartBtn = null;
    this.speedSelect = null;
    this.eduToggle = null;

    // Null remaining state so stale closures referencing 'this' are safe
    this.solution    = null;
    this.isPlaying   = false;
  }
}

export default SolverPage;
