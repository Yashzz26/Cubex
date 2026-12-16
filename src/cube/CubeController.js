import CubeScene from './CubeScene.js';
import CubeModel from './CubeModel.js';
import RotationEngine from './RotationEngine.js';
import AnimationQueue from './AnimationQueue.js';
import CubeState from './CubeState.js';
import { parseMoveSequence } from './MoveNotation.js';

class CubeController {
  /**
   * Orchestrates the 3D scene and Rubik's cube model interaction.
   * @param {HTMLElement} container - Target DOM container to mount the canvas.
   * @param {Object} options - Configurations for scene and behavior.
   */
  constructor(container, options = {}) {
    this.container = container;
    this.options = {
      size: 3,
      autoRotate: false,
      autoRotateSpeed: 0.005,
      ...options
    };
    this.size = this.options.size;

    // 1. Initialize Scene
    this.cubeScene = new CubeScene(this.container, { ...this.options, size: this.size });

    // 2. Initialize Cube Model
    this.cubeModel = new CubeModel(this.size);

    // 3. Add model to scene
    this.cubeScene.scene.add(this.cubeModel.getGroup());

    // 4. Initialize Logical Cube State
    this.cubeState = new CubeState(null, this.size);

    // 5. Initialize Rotation and Animation Queue
    this.rotationEngine = new RotationEngine(this.cubeModel, this.cubeScene);
    this.animationQueue = new AnimationQueue(this.rotationEngine);

    this.moveCompletionCallbacks = [];
    this.animationQueue.onQueueComplete = () => {
      this.syncVisuals();

      const callbacks = this.moveCompletionCallbacks;
      this.moveCompletionCallbacks = [];
      callbacks.forEach(callback => callback());
    };

    // 7. Bind update hooks for auto-rotation
    if (this.options.autoRotate) {
      this.cubeScene.registerUpdate(() => this._handleAutoRotation());
    }

    // Expose controller globally in dev mode for testing
    if (import.meta.env.DEV) {
      window.cubeController = this;
    }
  }

  /**
   * Slowly rotate the entire Rubik's cube on update.
   * @private
   */
  _handleAutoRotation() {
    if (!this.cubeModel || this.rotationEngine.isAnimating) return;
    const group = this.cubeModel.getGroup();
    group.rotation.y += this.options.autoRotateSpeed;
    group.rotation.x += this.options.autoRotateSpeed * 0.4;
  }

  /**
   * Apply a sequence of moves (e.g. "R U R' U'") to both logical and visual representations.
   * @param {string|string[]} moveInput - Space-separated move notation or an array of moves.
   * @param {Function} [onComplete] - Called after the queue drains and stickers are synchronized.
   */
  applyMoves(moveInput, onComplete) {
    const canonicalMoves = parseMoveSequence(moveInput, this.size);
    if (canonicalMoves.length === 0) return;
    const moves = canonicalMoves.map(move => move.token);

    // Apply moves to logical representation immediately
    this.cubeState.applyMoves(canonicalMoves);

    if (onComplete) this.moveCompletionCallbacks.push(onComplete);
    this.animationQueue.add(moves);
  }

  /**
   * Instantly synchronizes the visual 3D sticker colors with the logical state.
   */
  syncVisuals() {
    if (this.cubeModel && this.cubeState) {
      this.cubeModel.syncFromLogicalState(this.cubeState);
    }
  }

  /** Return a logical snapshot independent of future moves or rendering. */
  getState() {
    return this.cubeState.clone();
  }

  /** Replace the cube with a copy of the supplied state, or reset it to solved. */
  loadState(cubeState = new CubeState(null, this.size)) {
    this.cubeState = cubeState.clone();
    this.syncVisuals();
  }

  /**
   * Set the playback animation speed.
   * @param {number} speed - The multiplier (1.0 default)
   */
  setSpeed(speed) {
    this.animationQueue.setSpeed(speed);
  }

  /**
   * Check if any move animations are actively running.
   * @returns {boolean}
   */
  isBusy() {
    return this.animationQueue.isBusy();
  }

  /**
   * Pause move execution.
   */
  pause() {
    this.animationQueue.pause();
  }

  /**
   * Resume move execution.
   */
  resume() {
    this.animationQueue.resume();
  }

  /**
   * Clear all pending animations in the queue.
   */
  clearQueue() {
    this.moveCompletionCallbacks = [];
    this.animationQueue.clear();
  }

  /**
   * Trigger canvas resizing.
   */
  resize() {
    if (this.cubeScene) {
      this.cubeScene.onResize();
    }
  }

  /**
   * Tear down all resources cleanly.
   */
  dispose() {
    if (this.animationQueue) {
      this.animationQueue.onMoveStart = null;
      this.animationQueue.onMoveComplete = null;
      this.animationQueue.onQueueComplete = null;
      this.clearQueue();
      this.animationQueue.rotationEngine = null;
      this.animationQueue = null;
    }
    if (this.rotationEngine) {
      this.rotationEngine.isAnimating = false;
      this.rotationEngine.cubeModel = null;
      this.rotationEngine.cubeScene = null;
      this.rotationEngine = null;
    }
    if (this.cubeScene) {
      this.cubeScene.dispose();
      this.cubeScene = null;
    }
    this.cubeModel?.dispose();
    this.cubeModel = null;
    this.cubeState = null;
    this.container = null;

    if (window.cubeController === this) {
      delete window.cubeController;
    }
  }
}

export default CubeController;
