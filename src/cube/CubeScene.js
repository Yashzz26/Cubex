import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { getCubeGeometrySpec } from './CubeModel.js';

const DEFAULT_CAMERA_DIRECTION = [4.2, 4.2, 6.2];

/**
 * Derive responsive camera distance, position, and OrbitControls bounds from cube size and aspect.
 * @param {number} size
 * @param {number} aspect
 * @param {number} fovDeg
 */
export function getCameraFraming(size = 3, aspect = 1, fovDeg = 45) {
  const { cubeSpan } = getCubeGeometrySpec(size);
  const boundingRadius = (cubeSpan / 2) * Math.sqrt(3);
  const halfFovRad = THREE.MathUtils.degToRad(fovDeg / 2);
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
  const effectiveHalfTan = Math.tan(halfFovRad) * Math.min(1, Math.max(0.45, safeAspect));
  const densityMargin = 1.32 + (size - 2) * 0.05;
  const distance = (boundingRadius / effectiveHalfTan) * densityMargin;

  const [dx, dy, dz] = DEFAULT_CAMERA_DIRECTION;
  const dirLen = Math.hypot(dx, dy, dz);
  const cameraPos = [
    (dx / dirLen) * distance,
    (dy / dirLen) * distance,
    (dz / dirLen) * distance
  ];

  return {
    cameraPos,
    distance,
    minDistance: Math.max(3, cubeSpan * 1.15),
    maxDistance: Math.max(12, distance * 1.65),
    cubeSpan
  };
}

class CubeScene {
  /**
   * Initializes the Three.js WebGL workspace.
   * @param {HTMLElement} container - DOM element to mount the canvas.
   * @param {Object} options - Custom scene configurations.
   */
  constructor(container, options = {}) {
    this.container = container;
    this.size = options.size ?? 3;
    this._hasCustomCameraPos = Array.isArray(options.cameraPos);

    this.width  = this.container.clientWidth  || 400;
    this.height = this.container.clientHeight || 400;
    // Clamp to at least 1px to prevent Infinity/NaN camera aspect on hidden containers
    if (this.width  <= 0) this.width  = 400;
    if (this.height <= 0) this.height = 400;

    const framing = getCameraFraming(this.size, this.width / this.height, 45);
    this.options = {
      autoRotate: false,
      enableZoom: true,
      enablePan: false,
      cameraPos: framing.cameraPos,
      minDistance: framing.minDistance,
      maxDistance: framing.maxDistance,
      ...options
    };

    // 1. Create Scene
    this.scene = new THREE.Scene();
    this.scene.background = null; // Transparent so it blends with CSS container background

    // 2. Set up Camera
    this.camera = new THREE.PerspectiveCamera(45, this.width / this.height, 0.1, 100);
    this.camera.position.set(...this.options.cameraPos);

    // 3. Set up Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setSize(this.width, this.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.domElement.style.touchAction = 'none';
    this.container.appendChild(this.renderer.domElement);

    // 4. Set up Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.enableZoom = this.options.enableZoom;
    this.controls.enablePan = this.options.enablePan;
    this.controls.minDistance = this.options.minDistance;
    this.controls.maxDistance = this.options.maxDistance;

    // 5. Configure Lighting
    this._setupLights();

    // 6. Bind Event Listeners
    this.resizeHandler = () => this.onResize();
    window.addEventListener('resize', this.resizeHandler);

    this.animationFrameId = null;
    this.onUpdateCallbacks = [];

    // 7. Start Render Loop
    this.animate();
  }

  /**
   * Set up a multi-light rig to showcase glossy plastic textures.
   * @private
   */
  _setupLights() {
    // Soft Ambient Light for base illumination
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    this.scene.add(ambientLight);

    // Directional Key Light (Top-Right-Front)
    this.keyLight = new THREE.DirectionalLight(0xffffff, 0.9);
    this.keyLight.position.set(5, 8, 5);
    this.scene.add(this.keyLight);

    // Directional Fill Light (Bottom-Left-Back)
    this.fillLight = new THREE.DirectionalLight(0xffffff, 0.4);
    this.fillLight.position.set(-5, -3, -5);
    this.scene.add(this.fillLight);
  }

  /**
   * Register a callback to execute on each frame update.
   */
  registerUpdate(callback) {
    if (typeof callback === 'function') {
      this.onUpdateCallbacks.push(callback);
    }
  }

  /**
   * Main rendering loop.
   */
  animate() {
    this.animationFrameId = requestAnimationFrame(() => this.animate());

    // Update orbit controls
    this.controls.update();

    // Run custom update callbacks
    this.onUpdateCallbacks.forEach(callback => callback());

    // Render scene
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Resize camera aspect and WebGL canvas dimensions.
   */
  onResize() {
    if (!this.container || !this.renderer) return;

    const newWidth  = this.container.clientWidth;
    const newHeight = this.container.clientHeight;

    // BUG D: Skip resize if container has zero dimensions (hidden tab, not-yet-laid-out).
    // Setting camera.aspect = width/height when height===0 produces Infinity which
    // permanently corrupts the 3D projection matrix.
    if (newWidth <= 0 || newHeight <= 0) return;

    this.width  = newWidth;
    this.height = newHeight;

    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();

    if (!this._hasCustomCameraPos) {
      const framing = getCameraFraming(this.size, this.camera.aspect, this.camera.fov);
      if (this.controls) {
        this.controls.minDistance = framing.minDistance;
        this.controls.maxDistance = framing.maxDistance;
      }
      if (this.camera.position.length() < framing.distance) {
        this.camera.position.setLength(framing.distance);
      }
    }

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.width, this.height);
  }

  /**
   * Clean up all objects, events, and WebGL contexts.
   */
  dispose() {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    if (this.resizeHandler) {
      window.removeEventListener('resize', this.resizeHandler);
      this.resizeHandler = null;
    }

    if (this.controls) {
      this.controls.dispose();
      this.controls = null;
    }

    if (this.scene) {
      this.scene.clear();
      this.scene = null;
    }

    if (this.renderer) {
      if (this.renderer.domElement && this.renderer.domElement.parentNode) {
        this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
      }
      this.renderer.dispose();
      this.renderer.forceContextLoss?.();
      this.renderer = null;
    }

    this.keyLight = null;
    this.fillLight = null;
    this.camera = null;
    this.container = null;
    this.onUpdateCallbacks = [];
  }
}

export default CubeScene;
