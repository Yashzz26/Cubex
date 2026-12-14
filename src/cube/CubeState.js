import { DEFAULT_SOLVED_STATE } from '../utils/constants.js';

export const SUPPORTED_CUBE_SIZES = Object.freeze([2, 3, 4, 5]);

const FACE_ORDER = ['U', 'R', 'F', 'D', 'L', 'B'];
const EDGE_INDEX = {
  top: offset => offset,
  bottom: (offset, size, last) => last * size + offset,
  left: (offset, size) => offset * size,
  right: (offset, size, last) => offset * size + last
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
   * Apply a single move (e.g. "R", "U'", "F2") to the logical state.
   * @param {string} move - Single move notation.
   */
  applyMove(move) {
    if (!move || move.length === 0) return;
    
    const base = move[0];
    if (!CLOCKWISE_STRIPS[base]) return;
    const modifier = move.slice(1);
    
    let turns = 1;
    if (modifier.includes("'")) {
      turns = 3; // 3 clockwise turns is equivalent to 1 counter-clockwise turn
    } else if (modifier.includes('2')) {
      turns = 2;
    }

    for (let i = 0; i < turns; i++) {
      this._executeClockwiseMove(base);
    }
  }

  /**
   * Apply a sequence of space-separated moves (e.g. "R U R' U'").
   * @param {string|string[]} moveInput - Space-separated moves or array of moves.
   */
  applyMoves(moveInput) {
    let moves = [];
    if (Array.isArray(moveInput)) {
      moves = moveInput;
    } else if (typeof moveInput === 'string') {
      moves = moveInput.trim().split(/\s+/).filter(m => m.length > 0);
    }

    moves.forEach(m => this.applyMove(m));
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
   * Rotate one face and cycle its four adjacent strips clockwise.
   * Strip order uses the same outside-facing orientation as cubejs.
   */
  _executeClockwiseMove(face) {
    const size = this.size;
    const last = size - 1;
    const stickers = this.faces[face];
    const previous = [...stickers];
    for (let row = 0; row < size; row++) {
      for (let col = 0; col < size; col++) {
        stickers[col * size + last - row] = previous[row * size + col];
      }
    }

    const strips = CLOCKWISE_STRIPS[face].map(([side, edge, reversed]) => ({
      stickers: this.faces[side],
      indices: Array.from({ length: size }, (_, offset) =>
        EDGE_INDEX[edge](reversed ? last - offset : offset, size, last))
    }));
    const values = strips.map(strip => strip.indices.map(index => strip.stickers[index]));
    strips.forEach((strip, index) => {
      const incoming = values[(index + strips.length - 1) % strips.length];
      strip.indices.forEach((sticker, offset) => { strip.stickers[sticker] = incoming[offset]; });
    });
  }
}

export default CubeState;
