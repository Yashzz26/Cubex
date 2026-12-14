import * as THREE from 'three';
import { COLOR_HEX } from '../utils/constants.js';
import { SUPPORTED_CUBE_SIZES } from './CubeState.js';

const BASE_CUBE_SPAN = 3.03;

class CubeModel {
  constructor(size = 3) {
    if (!SUPPORTED_CUBE_SIZES.includes(size)) {
      throw new RangeError('Cube size must be 2, 3, 4, or 5');
    }

    this.size = size;
    this.group = new THREE.Group();
    this.cubies = [];
    this.geometries = [];

    // Keep overall cube footprint consistent across sizes while preserving 3x3 dimensions.
    this.spacing = BASE_CUBE_SPAN / size;
    const scale = this.spacing / 1.01;
    this.cubieSize = 0.98 * scale;
    this.stickerSize = 0.80 * scale;
    this.stickerRadius = 0.15 * scale;
    this.stickerOffset = this.cubieSize / 2 + 0.001;
    this.halfOffset = (size - 1) / 2;

    this._initMaterials();
    this._buildCube();
  }

  /**
   * Pre-initialize reusable standard materials.
   * @private
   */
  _initMaterials() {
    // Premium matte finish plastic for the core of the cubies
    this.coreMaterial = new THREE.MeshStandardMaterial({
      color: 0x111522,
      roughness: 0.75,
      metalness: 0.15
    });

    // Glossy finish for active stickers
    this.stickerMaterials = {
      W: new THREE.MeshStandardMaterial({ color: COLOR_HEX.white, roughness: 0.15, metalness: 0.05 }),
      Y: new THREE.MeshStandardMaterial({ color: COLOR_HEX.yellow, roughness: 0.15, metalness: 0.05 }),
      R: new THREE.MeshStandardMaterial({ color: COLOR_HEX.red, roughness: 0.15, metalness: 0.05 }),
      O: new THREE.MeshStandardMaterial({ color: COLOR_HEX.orange, roughness: 0.15, metalness: 0.05 }),
      B: new THREE.MeshStandardMaterial({ color: COLOR_HEX.blue, roughness: 0.15, metalness: 0.05 }),
      G: new THREE.MeshStandardMaterial({ color: COLOR_HEX.green, roughness: 0.15, metalness: 0.05 })
    };
  }

  /**
   * Helper to construct a rounded rectangle Shape for the stickers.
   * @private
   */
  _createRoundedRectShape(w, h, r) {
    const shape = new THREE.Shape();
    const x = -w / 2;
    const y = -h / 2;

    shape.moveTo(x, y + r);
    shape.lineTo(x, y + h - r);
    shape.quadraticCurveTo(x, y + h, x + r, y + h);
    shape.lineTo(x + w - r, y + h);
    shape.quadraticCurveTo(x + w, y + h, x + w, y + h - r);
    shape.lineTo(x + w, y + r);
    shape.quadraticCurveTo(x + w, y, x + w - r, y);
    shape.lineTo(x + r, y);
    shape.quadraticCurveTo(x, y, x, y + r);

    return shape;
  }

  /**
   * Construct outer cubie groups for the configured size and place them in 3D grid space.
   * @private
   */
  _buildCube() {
    const stickerGeo = new THREE.ShapeGeometry(
      this._createRoundedRectShape(this.stickerSize, this.stickerSize, this.stickerRadius)
    );
    const coreGeo = new THREE.BoxGeometry(this.cubieSize, this.cubieSize, this.cubieSize);
    this.geometries.push(stickerGeo, coreGeo);

    const last = this.size - 1;
    const stickerFaces = [
      { test: (_, iy) => iy === last, color: 'W', pos: [0, this.stickerOffset, 0], rot: [-Math.PI / 2, 0, 0] },
      { test: (_, iy) => iy === 0, color: 'Y', pos: [0, -this.stickerOffset, 0], rot: [Math.PI / 2, 0, 0] },
      { test: (ix) => ix === 0, color: 'O', pos: [-this.stickerOffset, 0, 0], rot: [0, -Math.PI / 2, 0] },
      { test: (ix) => ix === last, color: 'R', pos: [this.stickerOffset, 0, 0], rot: [0, Math.PI / 2, 0] },
      { test: (_, __, iz) => iz === last, color: 'G', pos: [0, 0, this.stickerOffset], rot: [0, 0, 0] },
      { test: (_, __, iz) => iz === 0, color: 'B', pos: [0, 0, -this.stickerOffset], rot: [0, Math.PI, 0] }
    ];

    for (let ix = 0; ix < this.size; ix++) {
      for (let iy = 0; iy < this.size; iy++) {
        for (let iz = 0; iz < this.size; iz++) {
          if (ix > 0 && ix < last && iy > 0 && iy < last && iz > 0 && iz < last) continue;

          const x = ix - this.halfOffset;
          const y = iy - this.halfOffset;
          const z = iz - this.halfOffset;

          const cubie = new THREE.Group();
          cubie.position.set(x * this.spacing, y * this.spacing, z * this.spacing);
          cubie.userData = { initialPos: { x, y, z }, gridPos: { ix, iy, iz } };

          const coreMesh = new THREE.Mesh(coreGeo, this.coreMaterial);
          cubie.add(coreMesh);

          for (const spec of stickerFaces) {
            if (!spec.test(ix, iy, iz)) continue;
            const sticker = new THREE.Mesh(stickerGeo, this.stickerMaterials[spec.color]);
            sticker.position.set(...spec.pos);
            sticker.rotation.set(...spec.rot);
            sticker.userData = { isSticker: true };
            cubie.add(sticker);
          }

          this.group.add(cubie);
          this.cubies.push(cubie);
        }
      }
    }
  }

  /**
   * Synchronize the visual 3D cube sticker materials with a logical CubeState object.
   * Uses projection formulas to determine current face + index from group-local coordinates.
   * @param {CubeState} cubeState - The logical state to read colors from.
   */
  syncFromLogicalState(cubeState) {
    if (!cubeState || cubeState.size !== this.size) return;

    this.group.updateMatrixWorld(true);
    const stickerPos = new THREE.Vector3();

    this.cubies.forEach(cubie => {
      cubie.children.forEach(child => {
        if (!child.userData.isSticker) return;

        child.getWorldPosition(stickerPos);
        this.group.worldToLocal(stickerPos);

        const { face, index } = this._getFaceAndIndexFromWorldPos(stickerPos);
        const colorCode = cubeState.faces[face][index];

        const targetMaterial = this.stickerMaterials[colorCode];
        if (targetMaterial) {
          child.material = targetMaterial;
        }
      });
    });
  }

  /**
   * Determine face character (U/D/L/R/F/B) and grid index based on group-local coordinates.
   * @private
   */
  _getFaceAndIndexFromWorldPos(localPos) {
    const size = this.size;
    const last = size - 1;
    const clampGrid = (value) => Math.max(0, Math.min(last, Math.round(value / this.spacing + this.halfOffset)));

    const ix = clampGrid(localPos.x);
    const iy = clampGrid(localPos.y);
    const iz = clampGrid(localPos.z);

    const absX = Math.abs(localPos.x);
    const absY = Math.abs(localPos.y);
    const absZ = Math.abs(localPos.z);

    if (absY > absX && absY > absZ) {
      return localPos.y > 0
        ? { face: 'U', index: iz * size + ix }
        : { face: 'D', index: (last - iz) * size + ix };
    }
    if (absX > absY && absX > absZ) {
      return localPos.x > 0
        ? { face: 'R', index: (last - iy) * size + (last - iz) }
        : { face: 'L', index: (last - iy) * size + iz };
    }
    return localPos.z > 0
      ? { face: 'F', index: (last - iy) * size + ix }
      : { face: 'B', index: (last - iy) * size + (last - ix) };
  }

  /**
   * Snap a cubie's local position to the nearest grid slot for this cube size.
   * @param {THREE.Vector3} position
   */
  snapPosition(position) {
    const last = this.size - 1;
    const snapAxis = (val) => {
      const idx = Math.max(0, Math.min(last, Math.round(val / this.spacing + this.halfOffset)));
      return (idx - this.halfOffset) * this.spacing;
    };
    position.x = snapAxis(position.x);
    position.y = snapAxis(position.y);
    position.z = snapAxis(position.z);
  }

  /**
   * Dispose shared geometries and materials.
   */
  dispose() {
    this.geometries.forEach(geo => geo.dispose());
    this.geometries = [];
    this.coreMaterial?.dispose();
    Object.values(this.stickerMaterials).forEach(mat => mat.dispose());
  }

  /**
   * Retrieve the base group container.
   */
  getGroup() {
    return this.group;
  }
}

export default CubeModel;
