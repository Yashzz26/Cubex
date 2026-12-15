import { DEFAULT_SOLVED_STATE, SUPPORTED_CUBE_SIZES } from '../utils/constants.js';
import { parseMove, parseMoveSequence } from './MoveNotation.js';

export { SUPPORTED_CUBE_SIZES };

const FACE_ORDER = ['U', 'R', 'F', 'D', 'L', 'B'];
const AXIS_POSITIVE_FACE = { x: 'R', y: 'U', z: 'F' };
const AXIS_NEGATIVE_FACE = { x: 'L', y: 'D', z: 'B' };

const EDGE_INDEX = {
  top: (offset, size, _last, depth = 0) => depth * size + offset,
  bottom: (offset, size, last, depth = 0) => (last - depth) * size + offset,
  left: (offset, size, _last, depth = 0) => offset * size + depth,
  right: (offset, size, last, depth = 0) => offset * size + (last - depth)
};

// Each strip supplies the next one in the cycle. The third entry reverses its index order.
const CLOCKWISE_STRIPS = {
  U: [['F', 'top'], ['L', 'top'], ['B', 'top'], ['R', 'top']],
  D: [['F', 'bottom'], ['R', 'bottom'], ['B', 'bottom'], ['L', 'bottom']],
  F: [['U', 'bottom'], ['R', 'left'], ['D', 'top', true], ['L', 'right', true]],
  B: [['U', 'top'], ['L', 'left', true], ['D', 'bottom', true], ['R', 'right']],
  L: [['U', 'left'], ['F', 'left'], ['D', 'left'], ['B', 'right', true]],
  R: [['U', 'right'], ['B', 'left', true], ['D', 'right'], ['F', 'right']]
};

class CubeState {
  /**
   * Initialize a solved cube or copy the supplied sticker faces.
   * The default size for a fresh cube is 3; saved faces imply their size.
   */
  constructor(initialState = null, size = initialState ? Math.sqrt(initialState.U?.length) : 3) {
    if (!SUPPORTED_CUBE_SIZES.includes(size)) {
      throw new RangeError('Cube size must be 2, 3, 4, or 5');
    }
    this.size = size;
    this.faces = {};
    const stickersPerFace = size * size;
    for (const face of FACE_ORDER) {
      if (initialState) {
        const stickers = initialState[face];
        if (!Array.isArray(stickers) || stickers.length !== stickersPerFace) {
          throw new RangeError(`Face ${face} must have ${stickersPerFace} stickers`);
        }
        this.faces[face] = [...stickers];
      } else {
        this.faces[face] = Array(stickersPerFace).fill(DEFAULT_SOLVED_STATE[face][0]);
      }
    }
  }

  /**
   * Restore saved solution faces. Older scramble records store face symbols instead of sticker colors.
   */
  static fromSavedFaces(faces) {
    const state = new CubeState(faces);
    if (state.size === 3 && FACE_ORDER.every(face => state.faces[face][4] === face)) {
      for (const face of FACE_ORDER) {
        state.faces[face] = state.faces[face].map(symbol => DEFAULT_SOLVED_STATE[symbol]?.[4] ?? symbol);
      }
    }
    return state;
  }

  /**
   * Apply a single move (e.g. "R", "U'", "F2", "Rw", "2R'", "M") to the logical state.
   * @param {string|Object} move - Single move notation or canonical move object.
   */
  applyMove(move) {
    if (move === null || move === undefined || move === '') return;
    const canonicalMove = parseMove(move, this.size);
    this._executeCanonicalMove(canonicalMove);
  }

  /**
   * Apply a sequence of space-separated moves or canonical move objects atomically.
   * @param {string|Array} moveInput - Space-separated moves or array of moves.
   */
  applyMoves(moveInput) {
    const canonicalMoves = parseMoveSequence(moveInput, this.size);
    if (canonicalMoves.length === 0) return;

    const staged = this.clone();
    canonicalMoves.forEach(move => staged._executeCanonicalMove(move));
    this.faces = staged.faces;
  }

  /**
   * Serializes the sticker colors in face order U, R, F, D, L, B.
   * @returns {string} The sticker string for the current size.
   */
  serialize() {
    return FACE_ORDER.map(face => this.faces[face].join('')).join('');
  }

  /**
   * Restores the sticker colors from a string created by serialize().
   * @param {string} str - A string with six faces of size squared.
   */
  deserialize(str) {
    const stickersPerFace = this.size * this.size;
    if (typeof str !== 'string' || str.length !== FACE_ORDER.length * stickersPerFace) {
      console.error(`Invalid sticker string length for a ${this.size}×${this.size} cube`);
      return;
    }
    FACE_ORDER.forEach((face, index) => {
      const start = index * stickersPerFace;
      this.faces[face] = str.slice(start, start + stickersPerFace).split('');
    });
  }

  /**
   * Checks if the Rubik's Cube is in a fully solved state.
   * @returns {boolean} True if all faces are solved.
   */
  isSolved() {
    for (const face in this.faces) {
      const stickers = this.faces[face];
      const primaryColor = stickers[0];
      if (stickers.some(s => s !== primaryColor)) {
        return false;
      }
    }
    return true;
  }

  /**
   * Clones this CubeState instance.
   * @returns {CubeState} A new cloned CubeState instance.
   */
  clone() {
    return new CubeState(this.faces, this.size);
  }

  /**
   * Atomically execute a canonical multi-layer or single-layer move.
   * @private
   */
  _executeCanonicalMove(canonicalMove) {
    const { axis, layerIndices, signedQuarterTurns } = canonicalMove;
    const positiveTurns = (((-signedQuarterTurns) % 4) + 4) % 4;
    if (positiveTurns === 0) return;

    const nextFaces = {};
    for (const face of FACE_ORDER) {
      nextFaces[face] = [...this.faces[face]];
    }

    for (const layerIndex of layerIndices) {
      for (let turn = 0; turn < positiveTurns; turn++) {
        this._rotateLayerPositiveQuarter(nextFaces, axis, layerIndex);
      }
    }

    this.faces = nextFaces;
  }

  /**
   * Rotate one face sticker grid clockwise in place.
   * @private
   */
  _rotateFaceGridClockwise(stickers) {
    const size = this.size;
    const last = size - 1;
    const previous = [...stickers];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        stickers[col * size + last - row] = previous[row * size + col];
      }
    }
  }

  /**
   * Rotate one slice layer by one positive-face (R/U/F) clockwise quarter turn.
   * @private
   */
  _rotateLayerPositiveQuarter(faces, axis, layerIndex) {
    const size = this.size;
    const last = size - 1;
    const positiveFace = AXIS_POSITIVE_FACE[axis];
    const negativeFace = AXIS_NEGATIVE_FACE[axis];
    const depth = last - layerIndex;

    if (layerIndex === last) {
      this._rotateFaceGridClockwise(faces[positiveFace]);
    }
    if (layerIndex === 0) {
      // One positive-face clockwise turn on the opposite face is one counter-clockwise turn on that face.
      for (let i = 0; i < 3; i++) {
        this._rotateFaceGridClockwise(faces[negativeFace]);
      }
    }

    const strips = CLOCKWISE_STRIPS[positiveFace].map(([side, edge, reversed]) => ({
      stickers: faces[side],
      indices: Array.from({ length: size }, (_, offset) =>
        EDGE_INDEX[edge](reversed ? last - offset : offset, size, last, depth))
    }));
    const values = strips.map(strip => strip.indices.map(index => strip.stickers[index]));
    strips.forEach((strip, index) => {
      const incoming = values[(index + strips.length - 1) % strips.length];
      strip.indices.forEach((sticker, offset) => { strip.stickers[sticker] = incoming[offset]; });
    });
  }
}

export default CubeState;
