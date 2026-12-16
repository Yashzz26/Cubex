import * as THREE from 'three';
import { COLOR_HEX } from '../utils/constants.js';
import { SUPPORTED_CUBE_SIZES } from './CubeState.js';

const BASE_CUBE_SPAN = 3.03;

/**
 * Derive cubie/sticker geometry dimensions and gaps from cube size while keeping 3×3 exact.
 * @param {number} size
 * @returns {Object}
 */
export function getCubeGeometrySpec(size) {
  if (!SUPPORTED_CUBE_SIZES.includes(size)) {
    throw new RangeError('Cube size must be 2, 3, 4, or 5');
  }

  const spacing = BASE_CUBE_SPAN / size;
  const scale = spacing / 1.01;
  const cubieSize = 0.98 * scale;
  const cubieGap = spacing - cubieSize;
  const stickerSize = 0.80 * scale;
  const stickerGap = spacing - stickerSize;
  const stickerRadius = 0.15 * scale;
  const stickerOffset = cubieSize / 2 + Math.max(0.001, 0.001 * scale);
  const halfOffset = (size - 1) / 2;
  const cubeSpan = (size - 1) * spacing + cubieSize;

  return {
    size,
    spacing,
    scale,
    cubieSize,
    cubieGap,
    stickerSize,
    stickerGap,
    stickerRadius,
    stickerOffset,
    halfOffset,
    cubeSpan
  };
}

/**
 * Classify a cubie by grid indices without assuming fixed center pieces exist on even sizes.
 * @param {number} ix
 * @param {number} iy
 * @param {number} iz
 * @param {number} size
 * @returns {{ pieceType: string, isFixedCenter: boolean }}
 */
export function classifyCubiePosition(ix, iy, iz, size) {
  const last = size - 1;
  const boundaryCount =
    Number(ix === 0 || ix === last) +
    Number(iy === 0 || iy === last) +
    Number(iz === 0 || iz === last);

  if (boundaryCount === 3) {
    return { pieceType: 'corner', isFixedCenter: false };
  }

  if (boundaryCount === 2) {
    if (size % 2 === 1) {
      const mid = (size - 1) / 2;
      const isMiddleEdge =
        (ix === mid && (iy === 0 || iy === last) && (iz === 0 || iz === last)) ||
        (iy === mid && (ix === 0 || ix === last) && (iz === 0 || iz === last)) ||
        (iz === mid && (ix === 0 || ix === last) && (iy === 0 || iy === last));
      return { pieceType: isMiddleEdge ? 'edge' : 'wing', isFixedCenter: false };
    }
    return { pieceType: 'wing', isFixedCenter: false };
  }

  if (boundaryCount === 1) {
    if (size % 2 === 1) {
      const mid = (size - 1) / 2;
      const midCount = Number(ix === mid) + Number(iy === mid) + Number(iz === mid);
      const isFixedCenter = midCount === 2;
      const centerRole = midCount === 2 ? 'fixed' : midCount === 1 ? 't-center' : 'x-center';
      return { pieceType: 'center', isFixedCenter, centerRole };
    }
    return { pieceType: 'center', isFixedCenter: false, centerRole: 'oblique' };
  }

  return { pieceType: 'core', isFixedCenter: false, centerRole: null };
}

class CubeModel {
  constructor(size = 3) {
    const spec = getCubeGeometrySpec(size);

    this.size = size;
    this.group = new THREE.Group();
    this.cubies = [];
    this.geometries = [];

    // Keep overall cube footprint consistent across sizes while preserving 3x3 dimensions.
    this.geometrySpec = spec;
    this.spacing = spec.spacing;
    this.cubieGap = spec.cubieGap;
    this.cubieSize = spec.cubieSize;
    this.stickerGap = spec.stickerGap;
    this.stickerSize = spec.stickerSize;
    this.stickerRadius = spec.stickerRadius;
    this.stickerOffset = spec.stickerOffset;
    this.halfOffset = spec.halfOffset;
    this.cubeSpan = spec.cubeSpan;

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
      { face: 'U', test: (_, iy) => iy === last, color: 'W', pos: [0, this.stickerOffset, 0], rot: [-Math.PI / 2, 0, 0], normal: [0, 1, 0] },
      { face: 'D', test: (_, iy) => iy === 0, color: 'Y', pos: [0, -this.stickerOffset, 0], rot: [Math.PI / 2, 0, 0], normal: [0, -1, 0] },
      { face: 'L', test: (ix) => ix === 0, color: 'O', pos: [-this.stickerOffset, 0, 0], rot: [0, -Math.PI / 2, 0], normal: [-1, 0, 0] },
      { face: 'R', test: (ix) => ix === last, color: 'R', pos: [this.stickerOffset, 0, 0], rot: [0, Math.PI / 2, 0], normal: [1, 0, 0] },
      { face: 'F', test: (_, __, iz) => iz === last, color: 'G', pos: [0, 0, this.stickerOffset], rot: [0, 0, 0], normal: [0, 0, 1] },
      { face: 'B', test: (_, __, iz) => iz === 0, color: 'B', pos: [0, 0, -this.stickerOffset], rot: [0, Math.PI, 0], normal: [0, 0, -1] }
    ];

    for (let ix = 0; ix < this.size; ix++) {
      for (let iy = 0; iy < this.size; iy++) {
        for (let iz = 0; iz < this.size; iz++) {
          if (ix > 0 && ix < last && iy > 0 && iy < last && iz > 0 && iz < last) continue;

          const x = ix - this.halfOffset;
          const y = iy - this.halfOffset;
          const z = iz - this.halfOffset;
          const { pieceType, isFixedCenter, centerRole } = classifyCubiePosition(ix, iy, iz, this.size);

          const cubie = new THREE.Group();
          cubie.position.set(x * this.spacing, y * this.spacing, z * this.spacing);
          cubie.userData = {
            initialPos: { x, y, z },
            gridPos: { ix, iy, iz },
            pieceType,
            isFixedCenter,
            ...(centerRole ? { centerRole } : {})
          };

          const coreMesh = new THREE.Mesh(coreGeo, this.coreMaterial);
          cubie.add(coreMesh);

          for (const spec of stickerFaces) {
            if (!spec.test(ix, iy, iz)) continue;
            const sticker = new THREE.Mesh(stickerGeo, this.stickerMaterials[spec.color]);
            sticker.position.set(...spec.pos);
            sticker.rotation.set(...spec.rot);
            sticker.userData = {
              isSticker: true,
              initialFace: spec.face,
              outwardNormal: [...spec.normal]
            };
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
    if (!cubeState || cubeState.size !== this.size || this.cubies.length === 0) return;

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
   * Count shell cubie roles for diagnostics and verification.
   * @returns {{ corner: number, wing: number, edge: number, center: number, fixedCenter: number }}
   */
  getPieceBreakdown() {
    const counts = { corner: 0, wing: 0, edge: 0, center: 0, fixedCenter: 0 };
    for (const cubie of this.cubies) {
      const { pieceType, isFixedCenter } = cubie.userData || {};
      if (pieceType && counts[pieceType] !== undefined) {
        counts[pieceType] += 1;
      }
      if (isFixedCenter) {
        counts.fixedCenter += 1;
      }
    }
    return counts;
  }

  /**
   * Dispose shared geometries, materials, and cubie references.
   */
  dispose() {
    this.geometries.forEach(geo => geo.dispose());
    this.geometries = [];
    this.coreMaterial?.dispose();
    this.coreMaterial = null;
    Object.values(this.stickerMaterials).forEach(mat => mat.dispose());
    this.stickerMaterials = {};
    this.group.clear();
    this.cubies = [];
  }

  /**
   * Retrieve the base group container.
   */
  getGroup() {
    return this.group;
  }
}

export default CubeModel;
