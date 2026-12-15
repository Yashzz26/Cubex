import * as THREE from 'three';
import { parseMove } from './MoveNotation.js';

// Easing function for smooth premium animation feel
const easeInOutCubic = (t) => {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};

class RotationEngine {
  /**
   * Initializes the rotation engine for a specific cube model.
   * @param {CubeModel} cubeModel - The model containing the cubies.
   * @param {CubeScene} cubeScene - The active Three.js rendering scene.
   */
  constructor(cubeModel, cubeScene) {
    this.cubeModel = cubeModel;
    this.cubeScene = cubeScene;
    this.isAnimating = false;
    this.defaultDuration = 350; // Milliseconds per 90-degree turn
  }

  /**
   * Performs an animated rotation on one or more layers described by canonical move notation.
   * @param {string|Object} move - Standard, wide, inner-layer, or slice move notation.
   * @param {Function} onComplete - Callback executed when the animation finishes.
   * @param {number} speedMultiplier - Speed scaling factor.
   */
  rotateLayer(move, onComplete, speedMultiplier = 1) {
    if (this.isAnimating) return;
    this.isAnimating = true;

    const size = this.cubeModel.size ?? 3;
    let parsedMove;
    try {
      parsedMove = parseMove(move, size);
    } catch (error) {
      console.error(`Invalid move notation received (${move}):`, error.message);
      this.isAnimating = false;
      if (onComplete) onComplete();
      return;
    }

    const { axis, layerIndices, signedQuarterTurns } = parsedMove;
    const spacing = this.cubeModel.spacing ?? 1.01;
    const halfOffset = this.cubeModel.halfOffset ?? (size - 1) / 2;
    const last = size - 1;
    const targetLayers = new Set(layerIndices);
    const getGridIndex = (pos) => Math.max(0, Math.min(last, Math.round(pos[axis] / spacing + halfOffset)));

    const targetAngle = signedQuarterTurns * (Math.PI / 2);
    const prefersReducedMotion = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let duration = prefersReducedMotion ? 0 : this.defaultDuration / speedMultiplier;
    if (Math.abs(signedQuarterTurns) === 2) {
      duration = duration * 1.4; // Double turns take slightly longer but not double
    }

    // 1. Gather all cubies belonging to the canonical layer indices
    const modelGroup = this.cubeModel.getGroup();
    const activeCubies = this.cubeModel.cubies.filter(cubie => targetLayers.has(getGridIndex(cubie.position)));

    if (activeCubies.length === 0) {
      console.warn(`No cubies found on the layer for move: ${move}`);
      this.isAnimating = false;
      if (onComplete) onComplete();
      return;
    }

    // 2. Create temporary rotation group
    const tempGroup = new THREE.Group();
    modelGroup.add(tempGroup);

    // 3. Attach cubies preserving their world transforms
    activeCubies.forEach(cubie => {
      tempGroup.attach(cubie);
    });

    // 4. Configure animation timing variables
    const startTime = performance.now();
    
    // 5. Register animation callback in the rendering scene
    const updateCallback = () => {
      const elapsed = performance.now() - startTime;
      const progress = duration <= 0 ? 1 : Math.min(elapsed / duration, 1);
      const easedProgress = easeInOutCubic(progress);
      
      const currentAngle = easedProgress * targetAngle;

      // Apply rotation on target axis
      if (axis === 'x') tempGroup.rotation.x = currentAngle;
      if (axis === 'y') tempGroup.rotation.y = currentAngle;
      if (axis === 'z') tempGroup.rotation.z = currentAngle;

      if (progress >= 1) {
        // Remove callback first to prevent double firing
        const idx = this.cubeScene.onUpdateCallbacks.indexOf(updateCallback);
        if (idx !== -1) {
          this.cubeScene.onUpdateCallbacks.splice(idx, 1);
        }

        // Snap to exact target rotation to clean visual alignment
        if (axis === 'x') tempGroup.rotation.x = targetAngle;
        if (axis === 'y') tempGroup.rotation.y = targetAngle;
        if (axis === 'z') tempGroup.rotation.z = targetAngle;
        tempGroup.updateMatrixWorld();

        // 6. Detach cubies and perform coordinate snapping
        // Use a copied array because we mutate attachments inside loop
        const cubiesToDetach = [...tempGroup.children];
        cubiesToDetach.forEach(cubie => {
          modelGroup.attach(cubie);

          if (typeof this.cubeModel.snapPosition === 'function') {
            this.cubeModel.snapPosition(cubie.position);
          } else {
            cubie.position.x = Math.round(cubie.position.x / spacing) * spacing;
            cubie.position.y = Math.round(cubie.position.y / spacing) * spacing;
            cubie.position.z = Math.round(cubie.position.z / spacing) * spacing;
          }

          // Rotation matrix snapping (prevents accumulated floating point errors)
          cubie.updateMatrixWorld();
          const rotMatrix = new THREE.Matrix4();
          rotMatrix.extractRotation(cubie.matrix);
          
          const elements = rotMatrix.elements;
          for (let i = 0; i < elements.length; i++) {
            // Skip translation column and scale-check boundaries
            if (i === 3 || i === 7 || i === 11 || i >= 12) continue;
            elements[i] = Math.round(elements[i]);
          }

          cubie.quaternion.setFromRotationMatrix(rotMatrix);
          cubie.updateMatrix();
        });

        // 7. Cleanup temp group
        modelGroup.remove(tempGroup);
        
        this.isAnimating = false;
        if (onComplete) onComplete();
      }
    };

    this.cubeScene.registerUpdate(updateCallback);
  }
}

export default RotationEngine;
